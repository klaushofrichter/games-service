// Hold'em's AI players (D-468): the hand they picture follows the rules, and what they do looks sensible to people.
import { describe, expect, it } from "vitest";
import game, { type SeatView, type State } from "../games/holdem/rules.ts";
import { think, weigh } from "../games/holdem/ai/agent.ts";
import { CHARACTERS, CHARACTER_IDS, NOBODY, type CharacterId } from "../games/holdem/ai/characters.ts";
import { CALL, FOLD, HALF, retell, Table } from "../games/holdem/ai/table.ts";
import { createRng } from "../packages/sdk/src/index.ts";

function table(n: number, seed: number, settings: Record<string, unknown> = {}) {
  const random = createRng(seed), seats = Array.from({ length: n }, (_, seat) => ({ seat, playerId: `p${seat}`, name: `P${seat}`, kind: "ai" as const, edge: "south" as const }));
  const ctx = { random, setTimer: () => {}, clearTimer: () => {}, now: () => 0, seats } as never;
  let s = game.setup(ctx, { hands: 20, startPoints: 500, smallBet: 10, turnSeconds: 0, betting: "free", ...settings }) as State;
  return {
    random,
    get s() { return s; },
    set s(x: State) { s = x; },
    view: (seat: number, character: CharacterId = "inventor") => ({ ...(game.view(s, seat) as SeatView), character }),
    do(name: string, to?: number) {
      const r = (s.phase === "handOver" ? game.onTimer!(s, "next", ctx) : game.onIntent(s, s.toAct!, { name, payload: to === undefined ? undefined : { to } }, ctx)) as { state: State; reject?: string };
      expect(r.reject).toBeUndefined();
      s = r.state;
    },
  };
}

describe("the hand as the AI players picture it", () => {
  it("agrees with the rules after every move, whatever is played", () => {
    let compared = 0;
    for (let g = 0; g < 120; g++) {
      const t = table(2 + (g % 7), g, { betting: g % 2 ? "free" : "fixed", startPoints: [100, 203, 500][g % 3] }), mine = new Table();
      while (!t.s.over) {
        const s = t.s;
        if (s.phase === "handOver") { t.do("next"); continue; }
        const seat = s.toAct!, v = t.view(seat), l = v.legal!, order = retell(v, mine, () => {}), i = mine.turn;
        expect(order[i]).toBe(seat);
        // Played on from the picture, the next one is the rules' next one as well.
        const x = t.random(), name = x < 0.2 && l.fold ? "fold" : x > 0.7 && l.raise !== null ? "raise" : l.check ? "check" : "call";
        const to = name === "raise" ? (l.free ? Math.min(l.free.max, l.free.min + Math.floor(t.random() ** 4 * l.free.max)) : v.players.find((p) => p.seat === seat)!.bet + l.raise!) : 0;
        // A big blind of a few last points asks for less than a bet: then nobody can raise, and the picture need not know.
        if (l.raise !== null || v.players.some((p) => !p.allIn && p.dealt && !p.folded && p.seat !== seat)) expect(mine.mayRaise(i)).toBe(l.raise !== null);
        mine.move(name === "fold" ? FOLD : name === "raise" ? HALF : CALL, to);
        t.do(name, l.free && name === "raise" ? to : undefined);
        if (t.s.phase !== "betting") expect(mine.turn).toBe(-1);
        else {
          const at = order[mine.turn];
          expect([at, mine.pot, mine.current, mine.street]).toEqual([t.s.toAct, Object.values(t.s.contrib).reduce((a, b) => a + b, 0), t.s.currentBet, t.s.street]);
          expect(order.map((o, k) => [mine.stack[k], mine.bet[k]])).toEqual(order.map((o) => [t.s.stacks[o], t.s.roundBet[o] ?? 0]));
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(2000);
  });
});

describe("the AI players", () => {
  /** What eight players with 50 big blinds each do with these cards when everybody before them folded: the first to speak, or the dealer. */
  const first = (cards: string[], who: CharacterId, startPoints = 500, late = false) => {
    const t = table(8, 5, { startPoints });
    if (late) while (t.s.toAct !== t.s.dealer) t.do("fold");
    const seat = t.s.toAct!;
    return { v: { ...t.view(seat, who), myCards: cards } as SeatView, seat };
  };

  it("play very good hands, throw bad ones away, and never go all in at once with many points", () => {
    for (const who of CHARACTER_IDS) {
      const random = createRng(9), move = (cards: string[], late = false) => { const { v, seat } = first(cards, who, 500, late); return think(v, seat, random); };
      const folds = (cards: string[]) => { const { v, seat } = first(cards, who); return weigh(v, seat, random, CHARACTERS[who]).moves.find((m) => m.move === FOLD)!.chance; };
      for (let k = 0; k < 4; k++) {
        // Hardly ever, not never: nobody plays the same way every time.
        expect(folds(["As", "Ah"])).toBeLessThan(0.05);
        expect(folds(["7h", "2s"])).toBeGreaterThan(0.95);
        for (const cards of [["As", "Ah"], ["Kd", "Qd"], ["5c", "5d"]]) expect(move(cards, true).payload?.to ?? 0).toBeLessThan(80);
      }
    }
  });

  it("do not call for all their points with a middling hand", () => {
    const t = table(8, 5), random = createRng(3);
    t.do("raise", 500);
    while (t.s.toAct !== t.s.dealer) t.do("fold");
    const seat = t.s.toAct!, call = (cards: string[]) => weigh({ ...t.view(seat), myCards: cards } as SeatView, seat, random, NOBODY).moves.find((m) => m.move === CALL)!.chance;
    expect(call(["As", "Ah"])).toBeGreaterThan(0.9);
    for (const cards of [["Ks", "9h"], ["8s", "7s"], ["5s", "5h"], ["Qh", "7s"]]) expect(call(cards)).toBeLessThan(0.2);
  });

  it("only see their own seat's view, and think the same with the same chance", () => {
    const { v, seat } = first(["Js", "Ts"], "countess");
    expect(v.players.every((p) => !("cards" in p))).toBe(true);
    const twice = [1, 2].map(() => { const random = createRng(4); return Array.from({ length: 6 }, () => think(structuredClone(v), seat, random)); });
    expect(twice[0]).toEqual(twice[1]);
  });

  it("last hand: far behind, a player dares what the leader does not", () => {
    const t = table(3, 8, { hands: 1 }), seat = t.s.toAct!, random = createRng(1);
    const plays = (mine: number, theirs: number) => {
      const v = t.view(seat);
      v.players = v.players.map((p) => ({ ...p, stack: p.seat === seat ? mine : theirs }));
      v.legal = { ...v.legal!, free: { min: 20, max: mine } };
      v.myCards = ["Qh", "8s"];
      return 1 - weigh(v, seat, random, NOBODY).moves.find((m) => m.move === FOLD)!.chance;
    };
    expect(plays(300, 500)).toBeGreaterThan(plays(900, 200));
  });

  it("are eight, and only the detective counts", () => {
    expect(CHARACTER_IDS.filter((c) => CHARACTERS[c as CharacterId].counts)).toEqual(["detective"]);
    expect(CHARACTER_IDS).toHaveLength(8);
  });
});
