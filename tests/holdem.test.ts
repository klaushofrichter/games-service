// Hold'em: hand evaluation, betting rules, side pots, privacy of hole cards, AI simulation, host play.
import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bestHand, compareScores, evaluate5, newDeck, shuffle } from "../packages/sdk/src/cards.ts";
import { createRng } from "../packages/sdk/src/index.ts";
import { bestFive, chances, evaluate, gather, lineUp, toNumber } from "../games/holdem/assets/odds.js";
import { CHARACTER_IDS } from "../games/holdem/ai/characters.ts";
// @ts-expect-error plain JS
import { journeyOf } from "../games/holdem/assets/journey.js";
// @ts-expect-error plain JS
import { seatPositions } from "../apps/table-host/public/shared/board-kit.js";
import { seatEdges, type SeatLayout } from "../packages/protocol/src/index.ts";
// @ts-expect-error plain JS
import { HEAP, heapOf, heapSize, owned } from "../games/holdem/assets/chips.js";
import { blindAt, legOf, legsFor, partsOf } from "../games/holdem/journey.ts";
import { legalActions, pot, type State } from "../games/holdem/rules.ts";
import { CAST, FACES, hers, pictureFor, portraitFor } from "../games/holdem/people.ts";
import { inWords, why } from "../games/holdem/words.ts";
import { loadGame, start as begin } from "./harness.ts";
import { runSimulation } from "../apps/table-host/src/simulation.ts";
import { LogStore } from "../apps/table-host/src/logs.ts";
import { replay } from "../apps/table-host/src/runtime.ts";
import { Deck, testHost } from "./helpers.ts";

let game: Awaited<ReturnType<typeof loadGame>>;
beforeAll(async () => {
  game = await loadGame("holdem");
});

/** A game past its first sign, with folded cards kept secret unless a test says otherwise. */
function start(...[g, n, settings, seed, ai]: Parameters<typeof begin>) {
  const t = begin(g, n, { showFolded: false, ...settings }, seed, ai);
  if (t.state().sign) t.rt.submit(0, { name: "onward" }, "human");
  return t;
}
const hand = (s: string) => s.split(" ");
const beats = (a: string, b: string) => compareScores(evaluate5(hand(a)), evaluate5(hand(b)));

describe("cards", () => {
  it("has 52 distinct cards and shuffles deterministically per seed", () => {
    expect(new Set(newDeck()).size).toBe(52);
    expect(shuffle(newDeck(), createRng(3))).toEqual(shuffle(newDeck(), createRng(3)));
    expect(shuffle(newDeck(), createRng(3))).not.toEqual(shuffle(newDeck(), createRng(4)));
  });

  it("ranks the hand categories in order", () => {
    const ladder = [
      "2c 7d 9h Jc Ks", // high card
      "2c 2d 9h Jc Ks", // pair
      "2c 2d 9h 9c Ks", // two pair
      "2c 2d 2h 9c Ks", // trips
      "5c 6d 7h 8c 9s", // straight
      "2c 7c 9c Jc Kc", // flush
      "2c 2d 2h 9c 9s", // full house
      "2c 2d 2h 2s 9s", // quads
      "5h 6h 7h 8h 9h", // straight flush
    ];
    ladder.forEach((h, i) => expect(evaluate5(hand(h))[0]).toBe(i));
    for (let i = 1; i < ladder.length; i++) expect(beats(ladder[i], ladder[i - 1])).toBeGreaterThan(0);
  });

  it("handles kickers, the wheel and ties", () => {
    expect(beats("Ac Ad 9h 7c 3s", "Ah As 9d 6c 4s")).toBeGreaterThan(0); // kicker 7 beats 6
    expect(beats("Ac 2d 3h 4c 5s", "2c 3d 4h 5c 6s")).toBeLessThan(0); // wheel is the lowest straight
    expect(evaluate5(hand("Ac 2d 3h 4c 5s"))).toEqual([4, 5]);
    expect(beats("Kc Kd 9h 9c 2s", "Kh Ks 9d 9s 2c")).toBe(0);
    expect(beats("9h 9s 9c 2c 2d", "8h 8s 8c Ac Ad")).toBeGreaterThan(0); // full houses compare the trips first
  });

  it("finds the best five of seven", () => {
    const h = bestHand(hand("Ah Kh 2c 3d Qh Jh Th"));
    expect(h.name).toBe("Straight flush");
    expect(h.score).toEqual([8, 14]);
    expect(bestHand(hand("2c 2d 5h 5s 9c 9d Ks")).score).toEqual([2, 9, 5, 13]);
  });
});

// Put a hand into a fixed position for rule tests.
function fixed(st: State, patch: Partial<State>): State {
  return { ...st, ...patch } as State;
}

describe("betting rules", () => {
  it("deals two private cards each and posts the blinds (heads-up: dealer is the small blind)", () => {
    const { rt, state } = start(game, 2, { turnSeconds: 0, startPoints: 100, smallBet: 10 });
    const s = state() as State;
    expect(Object.values(s.holes).every((h) => h.length === 2)).toBe(true);
    expect(s.deck).toHaveLength(48);
    expect(s.contrib[s.dealer]).toBe(5);
    expect(s.toAct).toBe(s.dealer);
    expect(pot(s)).toBe(15);
    // nobody sees anyone else's cards, the board view shows none
    const other = s.seats.find((x) => x !== s.dealer)!;
    expect(JSON.stringify(rt.view(s.dealer))).not.toContain(s.holes[other][0]);
    expect(JSON.stringify(rt.boardView())).not.toContain(s.holes[other][0]);
    expect(JSON.stringify(rt.boardView())).not.toContain(s.holes[s.dealer][1]);
  });

  it("gives the big blind an option, then deals the flop", () => {
    const { rt, state } = start(game, 3, { turnSeconds: 0 });
    let s = state() as State;
    const order = [s.toAct!];
    rt.submit(s.toAct!, { name: "call" }, "human");
    order.push(state().toAct);
    rt.submit(state().toAct, { name: "call" }, "human"); // small blind completes
    s = state();
    expect(s.street).toBe(0);
    expect(legalActions(s, s.toAct!)).toMatchObject({ check: true, fold: false });
    rt.submit(s.toAct!, { name: "check" }, "human"); // big blind checks his option
    expect(state().street).toBe(1);
    expect(state().board).toHaveLength(3);
    expect(new Set(order).size).toBe(2);
  });

  it("caps betting at four bets per street and doubles the bet size on the turn", () => {
    const { rt, state } = start(game, 2, { turnSeconds: 0, startPoints: 1000, smallBet: 10 });
    for (let i = 0; i < 3; i++) expect(rt.submit(state().toAct, { name: "raise" }, "human").ok).toBe(true);
    expect(rt.submit(state().toAct, { name: "raise" }, "human")).toMatchObject({ ok: false, reason: /capped/ });
    rt.submit(state().toAct, { name: "call" }, "human");
    expect(state().street).toBe(1);
    rt.submit(state().toAct, { name: "check" }, "human");
    rt.submit(state().toAct, { name: "check" }, "human");
    expect(state().street).toBe(2);
    const before = state().stacks[state().toAct];
    rt.submit(state().toAct, { name: "bet" }, "human");
    expect(before - state().stacks[state().lastAction.seat]).toBe(20);
  });

  it("awards the pot when everyone else folds, without showing cards", () => {
    const { rt, state, clock } = start(game, 3, { turnSeconds: 0, startPoints: 200, showdownSeconds: 10 });
    rt.submit(state().toAct, { name: "fold" }, "human");
    rt.submit(state().toAct, { name: "fold" }, "human");
    const s = state() as State;
    expect(s.phase).toBe("handOver");
    expect(s.result!.byFold).toBe(true);
    expect(s.result!.shown).toEqual({});
    expect(Object.values(s.stacks).reduce((a, b) => a + b, 0)).toBe(600);
    clock.advance(); // next hand
    expect(state()).toMatchObject({ phase: "betting", hand: 2 });
  });

  it("shows down: the best hand wins, ties split", () => {
    const { rt, state } = start(game, 2, { turnSeconds: 0, startPoints: 100 });
    const base = state() as State;
    const [a, b] = base.seats;
    const common = { street: 3, currentBet: 0, roundBet: {}, bets: 0, contrib: { [a]: 20, [b]: 20 }, stacks: { [a]: 80, [b]: 80 }, inHand: [a, b], needToAct: [a, b], toAct: a } as Partial<State>;
    rt.state = fixed(base, { ...common, board: hand("2c 7d 9h Jc Ks"), holes: { [a]: hand("Ah Ad"), [b]: hand("Qh Qd") } });
    rt.submit(a, { name: "check" }, "human");
    rt.submit(b, { name: "check" }, "human");
    expect(state().result.winners).toMatchObject([{ seat: a, amount: 40, hand: "Pair", says: "a pair of aces", why: expect.stringMatching(/^beats .+'s pair of queens$/), best: expect.arrayContaining(["Ah", "Ad", "Ks", "Jc", "9h"]) }]);
    expect(state().result.shown[b]).toEqual(["Qh", "Qd"]);
    rt.state = fixed(state(), { ...common, phase: "betting", board: hand("As Ks Qs Js Ts"), holes: { [a]: hand("2h 3d"), [b]: hand("4h 5d") } });
    rt.submit(a, { name: "check" }, "human");
    rt.submit(b, { name: "check" }, "human");
    expect(state().result.winners.map((w: any) => w.amount)).toEqual([20, 20]);
  });

  it("builds side pots for all-in players", () => {
    const { rt, state } = start(game, 3, { turnSeconds: 0, startPoints: 1000 });
    const base = state() as State;
    const [a, b, c] = base.seats;
    // a is all-in for 30 with the best hand; b and c each put 100 in; c beats b.
    rt.state = fixed(base, {
      street: 3, currentBet: 0, roundBet: {}, bets: 0, toAct: b, needToAct: [b, c], inHand: [a, b, c],
      contrib: { [a]: 30, [b]: 100, [c]: 100 }, stacks: { [a]: 0, [b]: 900, [c]: 900 }, allIn: { [a]: true },
      board: hand("2c 7d 9h Jc 3s"), holes: { [a]: hand("Ah Ad"), [b]: hand("4h 5d"), [c]: hand("Kh Kd") },
    });
    rt.submit(b, { name: "check" }, "human");
    rt.submit(c, { name: "check" }, "human");
    const won = Object.fromEntries(state().result.winners.map((w: any) => [w.seat, w.amount]));
    expect(won).toEqual({ [a]: 90, [c]: 140 });
    expect(Object.values(state().stacks).reduce((x: number, y: any) => x + y, 0)).toBe(1800 + 230); // stacks plus the pot, nothing lost
  });

  it("gives back what nobody matched, and does not call it a win", () => {
    const { rt, state } = start(game, 3, { turnSeconds: 0, startPoints: 1000 });
    const base = state() as State;
    const [a, b, c] = base.seats;
    const deal = (more: object) => (rt.state = fixed(base, {
      street: 3, currentBet: 0, roundBet: {}, bets: 0, toAct: b, needToAct: [b], inHand: [a, b],
      stacks: { [a]: 0, [b]: 900, [c]: 900 }, allIn: { [a]: true },
      board: hand("5s 8s 7d 8c 7c"), holes: { [a]: hand("6d 4d"), [b]: hand("3s Kd"), [c]: hand("2h 9d") }, ...more,
    }));
    // a is all-in for 80 and wins; b had put in 100, c folded after 55.
    deal({ contrib: { [a]: 80, [b]: 100, [c]: 55 } });
    rt.submit(b, { name: "check" }, "human");
    expect(state().result.winners.map((w: any) => [w.seat, w.amount])).toEqual([[a, 215]]);
    expect(state().result.back).toEqual({ seat: b, amount: 20 });
    expect(state().stacks).toMatchObject({ [a]: 215, [b]: 920 });
    expect(state().stats[b]).toMatchObject({ handsWon: 0, biggestPot: 0 });
    // The folded player had matched ten of them: a side pot, and b wins it.
    deal({ contrib: { [a]: 80, [b]: 90, [c]: 90 } });
    rt.submit(b, { name: "check" }, "human");
    expect(state().result.winners.map((w: any) => [w.seat, w.amount])).toEqual([[a, 240], [b, 20]]);
    expect(state().result.back).toBeUndefined();
  });

  it("tells two hands of the same name apart: no equal hands, a side pot, and why", () => {
    const { rt, state } = start(game, 3, { turnSeconds: 0, startPoints: 1000 });
    const base = state() as State;
    const [a, b, c] = base.seats;
    // a is all-in for 215 with a ten beside the king and the queen; b beats c for what they put in beyond that.
    rt.state = fixed(base, {
      street: 3, currentBet: 0, roundBet: {}, bets: 0, toAct: b, needToAct: [b, c], inHand: [a, b, c],
      contrib: { [a]: 215, [b]: 300, [c]: 300 }, stacks: { [a]: 0, [b]: 700, [c]: 700 }, allIn: { [a]: true },
      board: hand("7h 2s 8d Kh 8c"), holes: { [a]: hand("Qh Tc"), [b]: hand("Qc 5d"), [c]: hand("Jh 9s") },
    });
    rt.submit(b, { name: "check" }, "human");
    rt.submit(c, { name: "check" }, "human");
    const [first, second] = state().result.winners, short = (x: number) => base.names[x].replace(/ \(AI\)$/, "");
    expect(first).toMatchObject({ seat: a, amount: 645, says: "a pair of eights", beside: "a ten", why: `${short(b)} has a pair of eights too, but a ten beside it beats a seven` });
    expect(second).toMatchObject({ seat: b, amount: 170, side: true, beside: "a seven", why: `${short(c)} has a pair of eights too, but a queen beside it beats a jack` });
    expect(first.equal ?? first.side ?? second.equal).toBeUndefined();
    // And the explanation, pot by pot.
    expect(state().result.pots).toEqual([
      { amount: 645, paid: { [a]: 215, [b]: 215, [c]: 215 }, upTo: 215, allIn: [a], can: [a, b, c], won: { [a]: 645 }, says: "a pair of eights", why: first.why },
      { amount: 170, paid: { [b]: 85, [c]: 85 }, upTo: 300, allIn: [], can: [b, c], won: { [b]: 170 }, says: "a pair of eights", why: second.why },
    ]);
  });

  it("checks or folds for a player whose time runs out", () => {
    const { rt, clock, state } = start(game, 2, { turnSeconds: 5 });
    const first = state().toAct;
    clock.advance();
    expect(rt.log.at(-1)).toMatchObject({ t: "timer", id: "turn" });
    expect(state().phase).toBe("handOver"); // the small blind faced a bet, so the timeout folded
    expect(state().result.winners[0].seat).not.toBe(first);
  });

});

describe("AI simulation", () => {
  it("never creates or loses points, finishes, and replays exactly, for 2 to 8 players", async () => {
    const logs = new LogStore(await mkdtemp(join(tmpdir(), "holdem-")));
    for (const n of [2, 3, 6, 8]) {
      const r = await runSimulation({ ...game, dir: "" }, { players: n, games: 2, seed: n * 7, settings: { hands: 15, startPoints: 300, turnSeconds: 0, betting: n % 3 ? "free" : "fixed" }, aiOptions: Array.from({ length: n }, (_, i) => ({ character: CHARACTER_IDS[(i + n) % 8] })) }, logs, "t");
      expect(r.games.every((g) => g.reason === "finished")).toBe(true);
      const { games } = await LogStore.unzip((await logs.read(r.logId))!);
      for (const log of games) {
        const end = log.at(-1) as any;
        const stacks = Object.values(end.summary.highlights.stacks) as number[];
        expect(stacks.reduce((a, b) => a + b, 0)).toBe(n * 300);
        expect(replay(game.manifest, game.def, log)).toBe(end.stateHash);
      }
    }
  });
});

describe("through the table host", () => {
  it("keeps each player's cards on their own deck until showdown", async () => {
    const t = await testHost();
    try {
      const a = await t.joinDeck("Ann");
      const b = await t.joinDeck("Ben");
      await t.ok("POST", "/game/select", { gameId: "holdem", settings: { turnSeconds: 0, hands: 1, showdownSeconds: 2 } });
      await a.request("lobby", "ready", { ready: true });
      await b.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      await a.waitView((v) => v.view.sign);
      await a.request("game", "intent", { name: "go" });
      expect((await a.waitView((v) => v.view.ready.length === 1)).view.sign).toBe(true); // Ben has not read it yet
      await b.request("game", "intent", { name: "go" });
      const va = await a.waitView((v) => v.view.myCards.length === 2);
      const vb = await b.waitView((v) => v.view.myCards.length === 2);
      const annCards: string[] = va.view.myCards;
      expect(vb.view.myCards).not.toEqual(annCards);
      // Both check/call down to the river.
      for (let i = 0; i < 20; i++) {
        const board = (await t.ok("GET", "/game/board")).view;
        if (board.phase !== "betting") break;
        const deck: Deck = board.toAct === va.seat ? a : b;
        const legal = (deck === a ? await a.waitView((v) => v.view.myTurn) : await b.waitView((v) => v.view.myTurn)).view.legal;
        await deck.request("game", "intent", { name: legal.check ? "check" : "call" });
      }
      // Before the showdown, Ben never received Ann's cards, and the board never did either.
      const shownAt = b.messages.findIndex((m) => m.ch === "game" && m.payload?.events?.some((e: any) => e.name === "showdown"));
      const before = JSON.stringify(b.messages.slice(0, shownAt));
      for (const c of annCards) expect(before).not.toContain(`"${c}"`);
      const final = await b.waitView((v) => v.view.result !== null);
      expect(final.view.result.shown[va.seat]).toEqual(annCards);
    } finally {
      await t.close();
    }
  });
});

describe("regressions from review", () => {
  it("gives the odd chip of a split pot to the first winner left of the dealer", () => {
    const { rt, state } = start(game, 3, { turnSeconds: 0, smallBet: 3 });
    const base = state() as State;
    const [a, b, c] = base.seats;
    rt.state = fixed(base, {
      dealer: a, street: 3, currentBet: 0, roundBet: {}, bets: 0, toAct: b, needToAct: [b, c], inHand: [a, b, c],
      contrib: { [a]: 3, [b]: 1, [c]: 3 }, stacks: { [a]: 100, [b]: 100, [c]: 100 },
      board: hand("As Ks Qs Js 2d"), holes: { [a]: hand("Th 3c"), [b]: hand("4c 5c"), [c]: hand("Td 3d") },
    });
    rt.submit(b, { name: "check" }, "human");
    rt.submit(c, { name: "check" }, "human");
    rt.submit(a, { name: "check" }, "human");
    const won = Object.fromEntries(state().result.winners.map((w: any) => [w.seat, w.amount]));
    // pot of 7: a (dealer) and c tie with a royal flush; b only matched 1. c sits left of the dealer.
    expect(won[c]).toBeGreaterThan(won[a]);
    expect(won[a] + won[c] + (won[b] ?? 0)).toBe(7);
  });

  it("treats a short all-in as a call that does not reopen betting", () => {
    const { rt, state } = start(game, 3, { turnSeconds: 0, smallBet: 10 });
    const s0 = state() as State;
    const [utg, sb] = [s0.toAct!, s0.seats.find((x) => x !== s0.toAct && x !== s0.dealer)!];
    rt.state = fixed(s0, { stacks: { ...s0.stacks, [sb]: 7 } });
    rt.submit(utg, { name: "call" }, "human");
    expect(state().toAct).toBe(sb);
    rt.submit(sb, { name: "raise" }, "human"); // all-in for 5 + 7 = 12, only 2 over the bet
    const s = state() as State;
    expect(s.bets).toBe(1);
    expect(s.currentBet).toBe(12);
    expect(s.needToAct).not.toContain(sb);
    expect(legalActions(s, s.toAct!)?.call).toBe(2);
    // The big blind had not acted yet: it keeps its raise. The caller who had acted may only call (D-293).
    const bb = s.toAct!;
    expect(bb).not.toBe(utg);
    expect(legalActions(s, bb)?.raise).not.toBeNull();
    rt.submit(bb, { name: "call" }, "human");
    const t = state() as State;
    expect(t.toAct).toBe(utg);
    expect(legalActions(t, utg)?.raise).toBeNull();
    expect(legalActions(t, utg)?.call).toBe(2);
    expect(rt.submit(utg, { name: "raise" }, "human").ok).toBe(false);
  });

  it("heads-up, a big blind all-in for less than the small blind ends the betting (D-293)", () => {
    const { rt, state } = start(game, 2, { turnSeconds: 0, smallBet: 10 });
    const s0 = state() as State;
    // The next hand: the dealer posts the small blind (5), the other is all-in for 3 as the big blind.
    const other = s0.seats.find((x) => x !== s0.dealer)!;
    rt.state = fixed(s0, { phase: "handOver", toAct: null, needToAct: [], stacks: { [s0.dealer]: 200, [other]: 3 } });
    rt.fireTimer("next");
    const s = state() as State;
    // Nobody can act any more: the board is dealt and the hand is shown down, nobody is asked to call 5.
    expect(s.toAct).toBeNull();
    expect(s.result).not.toBeNull();
  });

});

describe("Hold'em on the night train (D-468)", () => {
  const free = { turnSeconds: 0, betting: "free", stations: false };
  it("free bets: from the smallest raise to everything; a raise is at least the one before it", () => {
    const { rt, state } = start(game, 3, free);
    const s = state() as State, utg = s.toAct!;
    expect(legalActions(s, utg)).toMatchObject({ call: 10, raise: 20, free: { min: 20, max: 500 } });
    expect(rt.submit(utg, { name: "raise", payload: { to: 19 } }, "human")).toMatchObject({ ok: false, reason: "at least 20" });
    for (const to of [20.5, "60", 501, null]) expect(rt.submit(utg, { name: "raise", payload: { to } }, "human").ok, String(to)).toBe(false);
    expect(rt.submit(utg, { name: "raise", payload: { to: 60 } }, "human").ok).toBe(true);
    expect(state().stacks[utg]).toBe(440);
    // The raise was 50: the next goes to 110 at least. More than four raises are fine.
    expect(legalActions(state() as State, state().toAct!)!.free).toEqual({ min: 110, max: 500 });
    for (const to of [110, 160, 210, 260, 310]) expect(rt.submit(state().toAct, { name: "raise", payload: { to } }, "human").ok, String(to)).toBe(true);
  });
  it("free bets: an all-in smaller than a raise does not open the betting again", () => {
    const { rt, state } = start(game, 3, free);
    const s0 = state() as State, [utg, sb, bb] = [s0.toAct!, 0, 0].map((x, i) => (i ? s0.seats[(s0.seats.indexOf(s0.toAct!) + i) % 3] : x));
    rt.state = { ...s0, stacks: { ...s0.stacks, [sb]: 65 } };
    rt.submit(utg, { name: "raise", payload: { to: 60 } }, "human");
    expect(rt.submit(sb, { name: "raise", payload: { to: 70 } }, "human").ok).toBe(true); // all in, 10 more
    expect(state().allIn[sb]).toBe(true);
    rt.submit(bb, { name: "call" }, "human");
    expect(legalActions(state() as State, utg)).toMatchObject({ call: 10, raise: null });
  });
  it("the bets go up at the stations, evenly over the evening", () => {
    expect([1, 6, 10, 20, 40, 200].map(legsFor)).toEqual([1, 2, 3, 5, 6, 6]);
    const legs = Array.from({ length: 20 }, (_, i) => legOf(i + 1, 20, 5));
    expect(legs).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]);
    expect([0, 1, 2, 3, 4, 5].map((l) => blindAt(10, l))).toEqual([10, 20, 30, 40, 60, 80]);
    const { rt, state, clock } = start(game, 2, { turnSeconds: 0, hands: 8, showdownSeconds: 10, signSeconds: "20" });
    for (let hand = 1; hand <= 5; hand++) {
      expect(state()).toMatchObject({ hand, smallBet: hand < 5 ? 10 : 20, sign: hand === 5 });
      if (hand === 5) clock.advance(); // the sign at the station
      rt.submit(state().toAct, { name: "fold" }, "human");
      clock.advance();
    }
  });
  it("an AI player's character is set once and kept for the game; a new player brings a new one", () => {
    const { state: first } = start(game, 2, { turnSeconds: 0 });
    let s = { ...first(), faces: {} } as State;
    const ctx = { seats: [{ seat: 0, kind: "human" }, { seat: 1, kind: "ai" }] } as any, state = () => s;
    const sit = (seat: number, character: string) => { const r = game.def.onIntent(s, seat, { name: "sit", payload: { character } }, ctx) as any; if (r.state) s = r.state; return !!r.state; };
    // The game asks for it first, whoever's turn it is.
    expect(game.def.ai!(game.def.view(s, 1), 1, { random: () => 0.5 } as any, { character: "cook" })).toEqual({ name: "sit", payload: { character: "cook" } });
    expect([sit(1, "nobody"), sit(1, "cook"), sit(1, "singer"), sit(0, "singer")]).toEqual([false, true, false, false]);
    expect(state().characters).toEqual({ 1: "cook" });
    expect(state().faces[1]).toBe("cook");
    expect((game.def.boardView(state()) as any).players[1].character).toBe("cook");
    // Whatever the settings say now, it is the cook who thinks.
    const view = game.def.view(state(), 1) as any;
    expect(view.character).toBe("cook");
    expect((game.def.onSeatChanged!(state(), { seat: 1, playerId: "x", name: "Mia", kind: "human", edge: "north" }, { ...ctx, random: () => 0 } as any) as any).state).toMatchObject({ characters: {}, faces: { 1: expect.any(String) } });
  });
  it("cards stay secret after a fold unless their player shows them", () => {
    const { rt, state } = start(game, 2, { turnSeconds: 0 });
    const loser = state().toAct, winner = state().seats.find((x: number) => x !== loser);
    expect(rt.submit(winner, { name: "show" }, "human").ok).toBe(false);
    rt.submit(loser, { name: "fold" }, "human");
    const mine = state().holes[winner];
    expect(JSON.stringify(game.def.boardView(state()))).not.toContain(mine[0]);
    expect(rt.submit(winner, { name: "show" }, "human").ok).toBe(true);
    expect((game.def.boardView(state()) as any).result.shown).toEqual({ [winner]: mine });
    expect(rt.submit(winner, { name: "show" }, "human").ok).toBe(false);
  });
  it("a result can be held for a closer look, and waits when the setting says so", () => {
    const { rt, state, clock } = start(game, 2, { showdownSeconds: 10 });
    expect(rt.submit(0, { name: "pause" }, "human").ok).toBe(false);
    expect(clock.advance()).toBe(false); // no time limit by default: nothing folds by itself
    rt.submit(state().toAct, { name: "fold" }, "human");
    expect(rt.submit(1, { name: "pause" }, "human").ok).toBe(true);
    expect(clock.advance()).toBe(false);
    expect(state()).toMatchObject({ hand: 1, held: true });
    expect(rt.submit(0, { name: "next" }, "human").ok).toBe(true);
    expect(state()).toMatchObject({ hand: 1, ready: [0] });
    expect(rt.submit(0, { name: "next" }, "human").ok).toBe(false);
    expect(rt.submit(1, { name: "next" }, "human").ok).toBe(true);
    expect(state()).toMatchObject({ hand: 2, ready: [], held: false, phase: "betting" });
    // Changed during the game: a decision's limit counts at once, a result's 0 waits.
    expect(rt.submit(0, { name: "rule", payload: { turnSeconds: 121 } }, "human").ok).toBe(false);
    expect(rt.submit(0, { name: "rule", payload: { turnSeconds: 20 } }, "human").ok).toBe(true);
    expect(rt.submit(0, { name: "rule", payload: { showdownSeconds: 0 } }, "human").ok).toBe(true);
    while (state().phase === "betting" && clock.advance()); // the 20 seconds are over: a fold
    expect(state()).toMatchObject({ phase: "handOver", held: true });
    expect(clock.advance()).toBe(false);
  });
  it("a sign with the bets holds the game until somebody takes it away, or its time is up", () => {
    const { rt, state, clock } = begin(game, 2, {});
    const view = (x: number) => game.def.view(state(), x) as any;
    expect(state()).toMatchObject({ sign: true, toAct: null, hand: 1 });
    expect([view(0).myCards, view(0).legal, view(0).sign]).toEqual([[], null, true]);
    expect(clock.advance()).toBe(false);
    for (const name of ["call", "fold", "peek"]) expect(rt.submit(0, { name }, "human").ok, name).toBe(false);
    expect(rt.submit(1, { name: "go" }, "human").ok).toBe(true); // on their phone: everybody
    expect(state()).toMatchObject({ sign: true, ready: [1] });
    expect(rt.submit(0, { name: "go" }, "human").ok).toBe(true);
    expect(view(0).myCards).toHaveLength(2);
    expect(state().toAct).not.toBeNull();
    expect(rt.submit(1, { name: "go" }, "human").ok).toBe(false);
    const timed = begin(game, 2, { signSeconds: "20" });
    expect(timed.clock.advance()).toBe(true);
    expect(timed.state()).toMatchObject({ sign: false });
    // Changed while it is up: it counts at once.
    const later = begin(game, 2, {});
    expect(later.rt.submit(0, { name: "rule", payload: { signSeconds: 5 } }, "human").ok).toBe(true);
    expect(later.clock.advance()).toBe(true);
    expect(later.state().sign).toBe(false);
  });
  it("goes on when every person is ready, at once from the table's board, and never waits for AI players or somebody who left", () => {
    const seats = [{ seat: 0, kind: "human" }, { seat: 1, kind: "human" }, { seat: 2, kind: "ai" }] as any, timers: string[] = [];
    const ctx = { seats, random: () => 0.3, setTimer: (id: string) => timers.push(id), clearTimer: () => {} } as any;
    const s = begin(game, 3, {}).state() as State, does = (x: State, seat: number, name: string) => (game.def.onIntent(x, seat, { name }, ctx) as any).state as State;
    expect(does(s, 1, "go")).toMatchObject({ sign: true, ready: [1] });
    expect(does(does(s, 1, "go"), 0, "go").sign).toBe(false);
    expect(does(s, 0, "onward").sign).toBe(false);
    // Ann leaves for an AI player while only she is missing.
    const left = game.def.onSeatChanged!(does(s, 1, "go"), { seat: 0, playerId: "x", name: "Leo (AI)", kind: "ai", edge: "south" }, { ...ctx, seats: [{ seat: 0, kind: "ai" }, seats[1], seats[2]] }) as any;
    expect([left.state.ready, timers.at(-1)]).toEqual([[1], "sign"]);
    expect((game.def.onTimer!(left.state, "sign", ctx) as any).state.sign).toBe(false);
  });
  it("shows everybody's cards after a round unless the table keeps folded ones secret, and nothing before", () => {
    const { rt, state } = start(game, 3, { showFolded: true });
    const board = () => game.def.boardView(state()) as any, holes = state().holes;
    expect(board().rest).toEqual({});
    rt.submit(state().toAct, { name: "fold" }, "human");
    expect([board().rest, board().showing]).toEqual([{}, []]);
    rt.submit(state().toAct, { name: "fold" }, "human");
    expect(board().result.byFold).toBe(true);
    expect(board().rest).toEqual(holes);
    expect(board().showing.map((h: any) => h.folded)).toEqual([false, true, true]);
    expect(rt.submit(0, { name: "rule", payload: { showFolded: false } }, "human").ok).toBe(true);
    expect([board().rest, board().showing]).toEqual([{}, []]);
  });
  it("lines up a hand: the five that make it first, in their order", () => {
    const row = (s: string) => { const { five, rest } = lineUp(hand(s)); return `${five.join(" ")} | ${rest.join(" ")}`; };
    expect(row("8h 6c As 4h 5c 3c 2c")).toBe("6c 5c 4h 3c 2c | As 8h");
    expect(row("Ah 2c 3d 4h 5s Kc Kd")).toBe("5s 4h 3d 2c Ah | Kd Kc");
    expect(row("9h 9s 2c 4d Kh Jc 3s")).toBe("9s 9h Kh Jc 4d | 3s 2c");
    expect(row("3c 7c 3s 7h Ah 6s Jc")).toBe("7h 7c 3s 3c Ah | Jc 6s"); // two pair, sevens and threes
    expect(row("9h Ks")).toBe(" | Ks 9h");
  });
  it("says which cards help next in a few signs", () => {
    const n = (s: string) => hand(s).map(toNumber), says = (mine: string, board: string) => { const { suits, ranks, cards } = gather(chances(n(mine), n(board)).outs, n(`${mine} ${board}`)); return [suits.map((x) => "cdhs"[x]).join(""), ranks.map((x) => "23456789TJQKA"[x]).join(""), cards.length]; };
    expect(says("7s Ts", "2h 8h 9d")).toEqual(["", "JT76", 0]); // Klaus's hand: any jack, ten, seven or six
    expect(says("As 9s", "2s 5s Kd")).toEqual(["s", "A9", 0]); // nine spades, and a pair
    const all = Array.from({ length: 52 }, (_, i) => i), random = createRng(4);
    for (let k = 0; k < 300; k++) {
      const have = [...all].sort(() => random() - 0.5).slice(0, 5), outs = all.filter((c) => !have.includes(c) && random() < 0.4), g = gather(outs, have);
      const back = all.filter((c) => !have.includes(c) && (g.suits.includes(c & 3) || g.ranks.includes(c >> 2) || g.cards.includes(c)));
      expect(back).toEqual(outs);
    }
  });
  it("goes clockwise, from neighbor to neighbor, at every size of table", () => {
    // Clockwise seen from above, as the board places the seats.
    const angle = (p: { x: number; y: number }) => Math.atan2(p.y - 540, p.x - 960);
    for (let n = 2; n <= 8; n++) {
      const { rt, state, ctx } = start(game, n, { hands: 200 }) as any, s = () => state() as State;
      const layout = (n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : 8) as SeatLayout, at = seatPositions(seatEdges(layout));
      const round = [...Array(n).keys()].sort((a, b) => angle(at[a]) - angle(at[b])), next = (x: number) => round[(round.indexOf(x) + 1) % n];
      expect(s().seats.map((x) => (s().seats.indexOf(x) + 1 < n ? s().seats[s().seats.indexOf(x) + 1] : s().seats[0]))).toEqual(s().seats.map(next));
      const v = game.def.boardView(s()) as any, small = n === 2 ? s().dealer : next(s().dealer);
      expect(v.blinds).toEqual({ [small]: "small", [next(small)]: "big" });
      if (n > 2) for (let x = next(next(small)), k = 0; k < n - 2; k++, x = next(x)) { expect(s().toAct).toBe(x); rt.submit(x, { name: "call" }, "human"); }
      void ctx;
    }
  });
  it("whoever has no points left is out as soon as the hand is over; who lasted longer stands higher, and nobody waits for them", () => {
    const { rt, state } = start(game, 4, {});
    const base = state() as State, set = (more: Partial<State>) => (rt.state = fixed(state() as State, more)), who = () => (game.def.boardView(state()) as any).players;
    // 0 is all in: no points, but still playing.
    set({ street: 3, currentBet: 0, roundBet: {}, bets: 0, stacks: { 0: 0, 1: 300, 2: 0, 3: 1400 }, dealt: [0, 1, 3], inHand: [0, 1, 3], allIn: { 0: true }, contrib: { 0: 100, 1: 100, 3: 100 }, needToAct: [1, 3], toAct: 1, outAfter: { 2: 1 }, hand: 3, board: hand("2c 7d 9h Jc Ks"), holes: { 0: hand("3h 4d"), 1: hand("Qh Qd"), 3: hand("Ah Ad") } } as any);
    expect(who().filter((p: any) => p.out).map((p: any) => p.seat)).toEqual([2]);
    rt.submit(1, { name: "check" }, "human"); rt.submit(3, { name: "check" }, "human");
    expect(state().phase).toBe("handOver");
    expect(Object.fromEntries(who().map((p: any) => [p.seat, [p.place, p.out]]))).toEqual({ 3: [1, false], 1: [2, false], 0: [3, true], 2: [4, true] });
    expect(state().trail.at(-1)).toEqual(base.seats.map((x) => state().stacks[x]));
    // Two of the four still play: with them the next hand begins.
    expect(rt.submit(1, { name: "next" }, "human").ok).toBe(true);
    expect(state().phase).toBe("handOver");
    rt.submit(3, { name: "next" }, "human");
    expect(state()).toMatchObject({ phase: "betting", hand: 4, dealt: expect.not.arrayContaining([0, 2]) });
  });
  it("counts what the awards tell: bad luck, the last card, a last bet that was called, and pots nobody asked for", () => {
    const { rt, state } = start(game, 3, {});
    // On the river 1 catches a straight and beats the two pair of 0, who bet; 1 called.
    rt.state = fixed(state() as State, { street: 3, currentBet: 20, roundBet: { 0: 20 }, bets: 1, contrib: { 0: 60, 1: 40, 2: 20 }, dealt: [0, 1, 2], inHand: [0, 1], needToAct: [1], toAct: 1, board: hand("Kc 9d 8h 2s 6c"), holes: { 0: hand("Kh 9h"), 1: hand("7s 5d"), 2: hand("3h 4d") }, log: [{ seat: 0, street: 3, action: "bet", to: 20, pot: 100 }] } as any);
    rt.submit(1, { name: "call" }, "human");
    const st = state().stats;
    expect([st[0].badLuck?.name, st[1].river, st[1].called, st[0].river, st[1].unasked, st[2].badLuck]).toEqual(["Two pair", 1, 1, 0, 0, null]);
    rt.submit(0, { name: "onward" }, "human");
    while (state().phase === "betting") if (!rt.submit(state().toAct, { name: "fold" }, "human").ok) rt.submit(state().toAct, { name: "check" }, "human");
    expect(Object.values(state().stats as State["stats"]).reduce((n, x) => n + x.unasked, 0)).toBe(1);
  });
  it("a heap of chips is worth its points, grows with them, and stays within its place", () => {
    const worth = [1, 5, 10, 50, 100, 500];
    let last = 0, wide = 0;
    for (const points of [1, 4, 20, 55, 60, 85, 100, 150, 235, 300, 495, 500, 505, 600, 700, 1000, 1005, 1500, 2700, 4000]) {
      const chips = heapOf(points, 500), size = heapSize(points, 500);
      expect(owned(points, 500).reduce((n: number, k: number) => n + worth[k]!, 0), String(points)).toBe(points);
      expect(chips.length).toBe(owned(points, 500).length);
      expect(chips.length, String(points)).toBeLessThanOrEqual(50);
      expect(size).toBeGreaterThanOrEqual(last);
      last = size;
      expect(heapOf(points, 500)).toEqual(chips);
      for (const c of chips) { expect(Math.abs(c.x) + HEAP.chip / 2).toBeLessThanOrEqual(HEAP.wide); expect(c.y + HEAP.chip / 2).toBeLessThanOrEqual(HEAP.below); expect(c.y - HEAP.chip / 2).toBeGreaterThanOrEqual(-HEAP.above); }
      // The higher chips lie on top, and a heap twice as rich is wider.
      expect(Math.max(...chips.map((c: { k: number }) => c.k))).toBe(chips.at(-1)!.k);
      if ([100, 500, 1000, 4000].includes(points)) { const w = Math.max(...chips.map((c: { x: number }) => Math.abs(c.x))); expect(w).toBeGreaterThan(wide * 1.1); wide = w; }
    }
    expect([0, 100, 500, 1000, 2000, 4000].map((n) => owned(n, 500).length)).toEqual([0, 6, 16, 24, 32, 47]);
    expect(owned(90000, 500).length).toBeLessThanOrEqual(50);
  });
  it("tells the whole journey", () => {
    expect(partsOf(20, 5, 10)).toEqual([[1, 4, 10], [5, 8, 20], [9, 12, 30], [13, 16, 40], [17, 20, 60]].map(([from, to, bet]) => ({ from, to, bet })));
    const v = (hands: number, legs: number, leg: number) => journeyOf({ hands, journey: { leg, legs, parts: partsOf(hands, legs, 10) } });
    expect(v(20, 5, 1).says).toBe("20 hands with 4 stations, one after every 4 hands.");
    expect(v(20, 5, 1).parts[1]).toEqual({ hands: "Hands 5–8", place: "Moss Bridge", bet: 20, now: true, done: false });
    expect(v(7, 2, 0).says).toMatch(/^7 hands with one station after \d hands\.$/);
    expect(v(18, 5, 0).says).toBe("18 hands with 4 stations.");
    expect(v(2, 1, 0)).toEqual({ says: "", parts: [] });
  });
  it("lists the shown hands, the best first", () => {
    const { rt, state } = start(game, 3, {});
    const base = state() as State;
    rt.state = fixed(base, { street: 3, currentBet: 0, roundBet: {}, bets: 0, contrib: { 0: 20, 1: 20, 2: 20 }, inHand: [0, 1, 2], needToAct: [0, 1, 2], toAct: 0, board: hand("2c 7d 9h Jc Ks"), holes: { 0: hand("3h 4d"), 1: hand("Qh Qd"), 2: hand("Ah Ad") } });
    for (const x of [0, 1, 2]) rt.submit(x, { name: "check" }, "human");
    const v = game.def.boardView(state()) as any;
    expect(v.showing.map((h: any) => [h.seat, h.says])).toEqual([[2, "pair of aces"], [1, "pair of queens"], [0, "king high"]]);
    expect(v.showing[0].best).toEqual(expect.arrayContaining(["Ah", "Ad", "Ks", "Jc", "9h"]));
  });
  it("pictures: known ones, each for one player, and back to the letter", () => {
    const eight = Object.values(start(game, 8, {}).state().faces) as string[];
    expect(new Set(eight).size, "every person begins with a picture of their own").toBe(8);
    expect(eight.some((f) => Object.values(CAST).flat().includes(f)), "the characters stay with the AI players").toBe(false);
    const { rt, state } = start(game, 2, { turnSeconds: 0 });
    rt.state = { ...state(), faces: { 0: "poet", 1: "captain" } };
    expect(rt.submit(0, { name: "face", payload: { face: "aviator" } }, "human").ok).toBe(true);
    expect(rt.submit(1, { name: "face", payload: { face: "aviator" } }, "human").ok).toBe(false);
    expect(rt.submit(1, { name: "face", payload: { face: "../x" } }, "human").ok).toBe(false);
    expect(rt.submit(0, { name: "face", payload: { face: null } }, "human").ok).toBe(true);
    expect(Object.keys(state().faces)).toEqual(["1"]);
    // An AI player gives way and gets another picture.
    rt.state = { ...state(), names: { 0: "Ann", 1: "Ben (AI)" }, characters: { 1: "cook" }, faces: { 1: "cook" } };
    expect(rt.submit(0, { name: "face", payload: { face: "cook" } }, "human").ok).toBe(true);
    expect(state().faces).toMatchObject({ 0: "cook" });
    expect(state().faces[1]).toBe("colonel");
    const cast = Object.values(CAST).flat();
    expect(new Set(FACES).size).toBe(32);
    for (const f of FACES) expect(existsSync(new URL(`../games/holdem/assets/${cast.includes(f) ? "cast" : "people"}/${f}.webp`, import.meta.url)), f).toBe(true);
  });
  it("an AI player's picture suits its name and character, and nobody else has it", () => {
    // Every name the table gives (table.ts) is known: half of them women's.
    const names = [...readFileSync(new URL("../apps/table-host/src/table.ts", import.meta.url), "utf8").split("const AI_NAMES = [")[1].split("]")[0].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(names).toHaveLength(24);
    expect(names.map((n) => hers(`${n} (AI)`, 0))).toEqual(names.map((_, i) => i < 12));
    expect(names.map((n) => hers(n, 1))).toEqual(names.map((_, i) => i < 12));
    expect(pictureFor("grandmother", "Ben (AI)", 3, [])).toBe("grandfather");
    expect(pictureFor("grandmother", "Mia (AI)", 3, [])).toBe("grandmother");
    // Eight cooks called like men: eight different men.
    const taken: string[] = ["cook"];
    for (let i = 0; i < 8; i++) taken.push(pictureFor("cook", "Ben (AI)", i, taken));
    expect(new Set(taken).size).toBe(9);
    expect(taken.every((f) => FACES.indexOf(f) < 16)).toBe(true);
  });
  it("people begin with a picture that suits their name, and with any for a name nobody can tell", () => {
    const women = new Set(["author", "aviator", "dancer", "painter", "violinist", "surgeon", "mountaineer", "lady"]), random = createRng(3);
    for (const [name, w] of [["Anna", true], ["Ann", true], ["Mira K.", true], ["Klaus", false], ["Klaus X", false], ["Ben", false]] as const) {
      for (let i = 0; i < 40; i++) expect(women.has(portraitFor([], random, name)), name).toBe(w);
    }
    expect(new Set(Array.from({ length: 80 }, () => women.has(portraitFor([], random, "Zorp")))).size).toBe(2);
    // All eight that would suit are taken: another one rather than none.
    expect(women.has(portraitFor([...women], random, "Anna"))).toBe(false);
  });
  it("says why a hand won: the other hand, or the card beside it", () => {
    const v = (s: string) => bestHand(hand(s));
    expect(why(v("Ah Ad 9c 5d 2s"), v("Kh Kd 9h 5c 3s"), "Mia")).toBe("beats Mia's pair of kings");
    expect(why(v("Ah Ad Kc 5d 2s"), v("As Ac Qh 5c 3s"), "Mia")).toBe("Mia has a pair of aces too, but a king beside it beats a queen");
    expect(inWords(v("2h 3h 4h 5h 6h").score)).toBe("straight flush up to the six");
    expect(inWords(v("Th Jh Qh Kh Ah").score)).toBe("royal flush");
    expect(inWords(v("6h 6d 6c 4d 4h").score)).toBe("full house, sixes over fours");
  });
  it("the phone's chances: exact after the flop, from one's own cards and the shared ones", () => {
    const n = (s: string) => hand(s).map(toNumber);
    const c = chances(n("Ah Kh"), n("2h 7h 9c"));
    expect(c.kinds.reduce((a: number, b: number) => a + b)).toBeCloseTo(1);
    expect(c.kinds[5]).toBeCloseTo(0.35, 2); // two chances for nine hearts
    expect(c.outs).toHaveLength(15); // nine hearts, three aces, three kings
    expect(chances(n("Ah Ad"), n("As Ac 2d 3d 4d")).beats).toBeGreaterThan(0.99);
    expect(bestFive(n("Ah Ad 9c 5d 2s 3s 4c"))).toHaveLength(5);
  });
  it("the quick judge of hands agrees with the SDK's", () => {
    const rng = createRng(5) as unknown as { random(): number } | (() => number), random = typeof rng === "function" ? rng : () => rng.random();
    for (let k = 0; k < 1500; k++) {
      const d = shuffle(newDeck(), random), a = d.slice(0, 7), b = [...d.slice(7, 9), ...d.slice(2, 7)];
      expect(Math.sign(evaluate(a.map(toNumber)) - evaluate(b.map(toNumber))), `${a} / ${b}`).toBe(Math.sign(compareScores(bestHand(a).score, bestHand(b).score)));
    }
  });
});
