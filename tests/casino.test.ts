// Casino: the cloth, the ball's run, the rules, the AI players, and people who come later.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ORDER, pays, SPOTS, spotAt, SIZE, colorOf, whoBet } from "../games/casino/assets/spots.js";
import { PUSHED, rollAngle, rollSpeed, run, runTo, slower, WHEELS } from "../games/casino/assets/physics.js";
import { CHARACTERS, faceFor, FACES, suits } from "../games/casino/people.ts";
import { betsOf } from "../games/casino/ai/agent.ts";
import type { State } from "../games/casino/rules.ts";
import { SPIN_MS } from "../games/casino/assets/table.js";
import { expectReplay, loadGame, seats, start } from "./harness.ts";

let game: Awaited<ReturnType<typeof loadGame>>;
beforeAll(async () => { game = await loadGame("casino"); });
const state = (rt: any) => rt.state as State;

describe("the cloth", () => {
  it("has every bet of a European table, each where a finger finds it, and each as fair as the others", () => {
    const kinds: Record<string, number> = {};
    for (const s of SPOTS.values()) {
      kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
      expect(spotAt(s.x, s.y)?.id, s.id).toBe(s.id);
      expect((pays(s.id) + 1) * s.n.length, s.id).toBe(36); // of 37 numbers: the house keeps one in 37 on every bet
      expect(new Set(s.n).size).toBe(s.n.length);
    }
    expect(kinds).toEqual({ number: 37, split: 60, corner: 23, street: 14, line: 11, dozen: 3, column: 3, even: 6 });
    expect(SPOTS.get("8-12")!.n).toEqual([8, 9, 11, 12]);
    expect(SPOTS.get("31-36")!.n).toEqual([31, 32, 33, 34, 35, 36]);
    expect([pays("17"), pays("17-20"), pays("dozen1"), pays("red")]).toEqual([35, 17, 2, 1]);
  });
  it("finds a bet everywhere among the numbers, mostly the number itself, and none beside the cloth", () => {
    let own = 0, all = 0;
    for (let x = 62; x < 800; x += 5) for (let y = 2; y < 448; y += 5) { const s = spotAt(x, y); expect(s, `${x},${y}`).not.toBeNull(); all++; if (s!.kind === "number") own++; }
    expect(own / all).toBeGreaterThan(0.35);
    for (const [x, y] of [[-20, 50], [SIZE.w + 20, 50], [20, 500], [SIZE.w - 10, 500]]) expect(spotAt(x!, y!)).toBeNull();
  });
});

describe("the ball", () => {
  it("runs to the number the game drew, from any turn of the wheel, in time, on both wheels", () => {
    for (const wheel of Object.keys(WHEELS)) for (let n = 0; n < 37; n += 3) {
      const r = runTo(n, 1000 + n * 77, n, wheel)!, [th, , , rot] = r.samples.slice(-4) as [number, number, number, number], at = (((th - rot) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      expect(ORDER[Math.round(at / ((2 * Math.PI) / 37)) % 37]).toBe(n);
      expect(r.seconds * 1000).toBeLessThan(SPIN_MS - 1000);
      expect(r.seconds).toBeGreaterThan(6);
      expect(r.hops).toBeGreaterThan(1);
    }
  });
  it("lets the wheel turn once or twice after the ball, and stop", () => {
    for (const seed of [1, 2, 3]) {
      const s = run(seed, 0).samples, k = s.length - 4;
      let turn = (s[k + 3]! - s[k - 1]!) * 120, t = 0, far = 0;
      expect(turn).toBeLessThan(-0.5);
      for (; turn && t < 200; t += 1 / 60) { turn = slower(turn, 1 / 60); far -= turn / 60; }
      expect(far / 6.283).toBeGreaterThan(0.8); expect(far / 6.283).toBeLessThan(2); expect(t).toBeLessThan(15);
    }
  });
  it("stops soon when a hand has pushed the wheel, either way, and never at once", () => {
    for (const push of [PUSHED, -PUSHED, 1]) {
      let turn = push, t = 0, most = 0;
      for (; turn && t < 60; t += 1 / 60) { const was = turn; turn = slower(turn, 1 / 60, true); most = Math.max(most, Math.abs(was - turn)); }
      expect(t).toBeGreaterThan(1); expect(t).toBeLessThan(5); expect(most).toBeLessThan(0.05);
    }
  });
  it("goes on from a ball that runs already, to any number, without a jump", () => {
    for (const wheel of Object.keys(WHEELS)) for (const t of [0.5, 4, 8, 9]) for (let n = 1; n < 37; n += 5) {
      const from = { th: rollAngle(t) % 6.283, w: rollSpeed(t) }, r = runTo(n, 77 + n, n, wheel, undefined, from)!;
      expect(r, `${wheel} ${t} ${n}`).toBeTruthy();
      expect(ORDER[r.pocket]).toBe(n);
      expect(Math.abs(r.samples[0]! - from.th)).toBeLessThan(0.1);
      expect(r.seconds * 1000).toBeLessThan(SPIN_MS - 1000);
    }
  });
  it("favours no pocket", () => {
    for (const wheel of Object.keys(WHEELS)) {
      const n = Array(37).fill(0), N = 1850;
      for (let i = 0; i < N; i++) n[run(i * 101 + 3, i, wheel).pocket]++;
      expect(n.reduce((a, x) => a + (x - N / 37) ** 2 / (N / 37), 0)).toBeLessThan(70); // 36 on average; above 70 once in 1,700
    }
  });
});

describe("a round", () => {
  it("takes bets from everybody at once, spins when somebody says so, and pays what the cloth says", () => {
    const { rt, clock } = start(game, 2, { rounds: 3 }, 5), bet = (seat: number, spot: string, amount: number) => rt.submit(seat, { name: "bet", payload: { bets: [{ spot, amount }] } }, "human");
    for (const s of SPOTS.keys()) if (s !== "red" && SPOTS.get(s)!.kind === "number") expect(bet(0, s, 10).ok).toBe(true);
    expect(bet(1, "17-20", 50).ok).toBe(true);
    expect((rt.view(0) as any).points).toBe(1000 - 370);
    expect(rt.submit(0, { name: "spin", payload: null }, "human").ok).toBe(true);
    // Whoever had it spun has the same last moment as the others.
    expect(bet(0, "1", 10)).toMatchObject({ ok: true }); expect(rt.submit(0, { name: "undo", payload: null }, "human").ok).toBe(true);
    expect(rt.submit(1, { name: "spin", payload: null }, "human").ok).toBe(true);
    expect(state(rt)).toMatchObject({ phase: "bet", closing: true });
    clock.advance();
    expect(state(rt).phase).toBe("spin");
    // The phones don't tell what is coming; only the boards know, to let the ball run there.
    expect(JSON.stringify(rt.view(0))).not.toContain("seed");
    expect((rt.view(0) as any).last).toBeNull();
    const n = state(rt).spin!.n;
    clock.advance();
    expect(state(rt).phase).toBe("pay");
    const won = [17, 20].includes(n);
    expect((rt.view(0) as any).points).toBe(1000 - 370 + 360);
    expect((rt.view(1) as any).points).toBe(won ? 1000 + 17 * 50 : 950);
    expect(state(rt).log).toEqual([{ n, net: { 0: -10, 1: won ? 850 : -50 } }]);
    clock.advance();
    expect(state(rt)).toMatchObject({ phase: "bet", round: 2, bets: [] });
    expect(rt.submit(1, { name: "again", payload: null }, "human").ok).toBe(true);
    expect((rt.view(1) as any).mine).toEqual([{ seat: 1, spot: "17-20", amount: 50 }]);
  });
  it("refuses what can't be, and says why; nobody can take back another player's chips", () => {
    const { rt } = start(game, 2, { maxBet: 200 }, 6), go = (seat: number, name: string, payload: unknown = null) => rt.submit(seat, { name, payload }, "human") as any;
    const one = (spot: unknown, amount: unknown) => go(0, "bet", { bets: [{ spot, amount }] }), was = structuredClone(rt.state);
    for (const bad of [one("99", 10), one("17", 5), one("17", 10.5), one("17", 2000), one("17", 210), one(17, 10), go(0, "bet", {}), go(0, "bet", { bets: [] }), go(0, "undo"), go(0, "clear"), go(0, "again"), go(0, "cheat"), go(0, "look", { look: "neon" }), go(0, "face", { face: "me" }), go(0, "sit", { character: "roller" })]) expect(bad).toMatchObject({ ok: false, reason: expect.any(String) });
    expect(rt.state).toEqual(was);
    one("17", 100); one("red", 50);
    expect(go(1, "undo").ok).toBe(false);
    expect(go(1, "clear").ok).toBe(false);
    expect(go(0, "undo").ok).toBe(true);
    expect(state(rt).bets).toEqual([{ seat: 0, spot: "17", amount: 100 }]);
  });
  it("asks the phone about everything a finger does on the board, and leaves all as it was until then", () => {
    const { rt } = start(game, 2, { maxBet: 200 }, 6), go = (seat: number, name: string, payload: unknown = null) => rt.submit(seat, { name, payload }, "human") as any, s = () => state(rt), p = () => s().players[0]!;
    expect(go(0, "put", { to: "17", amount: 100 }).ok).toBe(true);
    expect([s().bets, p().points, s().asks]).toEqual([[], 1000, [{ id: 1, seat: 0, from: null, to: "17", amount: 100 }]]);
    // It may go on to another place, and back into the tray; more of the same is one question.
    go(0, "move", { ask: 1, to: "black" }); go(0, "put", { to: "black", amount: 50 });
    expect(s().asks).toEqual([{ id: 1, seat: 0, from: null, to: "black", amount: 150 }]);
    expect(go(1, "yes", { ask: 1 }).ok).toBe(false); // only the player whose chips they are
    expect(go(0, "yes", { ask: 1 }).ok).toBe(true);
    expect([s().bets, p().points, s().asks]).toEqual([[{ seat: 0, spot: "black", amount: 150 }], 850, []]);
    // From black to red, no: from there half of it, yes.
    go(0, "move", { from: "black", to: "red" }); expect(s().bets[0]!.spot).toBe("black"); go(0, "no");
    go(0, "move", { from: "black", to: "17", amount: 50 });
    expect(go(0, "move", { from: "black", to: "odd", amount: 110 }).ok).toBe(false); // 50 of them are on their way already
    go(0, "yes");
    expect(s().bets).toEqual([{ seat: 0, spot: "black", amount: 100 }, { seat: 0, spot: "17", amount: 50 }]);
    go(0, "move", { from: "17", to: null }); go(0, "yes");
    expect([s().bets, p().points]).toEqual([[{ seat: 0, spot: "black", amount: 100 }], 900]);
    for (const bad of [go(0, "put", { to: "black", amount: 110 }), go(0, "put", { to: "99", amount: 10 }), go(0, "put", { amount: 10 }), go(0, "move", { from: "red", to: "17" }), go(0, "move", { ask: 9, to: "17" }), go(0, "yes"), go(0, "no")]) expect(bad).toMatchObject({ ok: false, reason: expect.any(String) });
    // What was moved of a bet the phone takes back is forgotten; whoever trusts the board isn't asked.
    go(0, "move", { from: "black", to: "0" }); go(0, "clear");
    expect([s().asks, s().bets, p().points]).toEqual([[], [], 1000]);
    go(0, "trust", { on: true }); go(0, "put", { to: "0", amount: 10 });
    expect([s().asks, s().bets]).toEqual([[], [{ seat: 0, spot: "0", amount: 10 }]]);
  });
  it("takes no bets against each other: red and black, or all three dozens", () => {
    const { rt } = start(game, 2, {}, 6), go = (name: string, payload: unknown = null) => rt.submit(0, { name, payload }, "human") as any, s = () => state(rt), bet = (...spots: string[]) => go("bet", { bets: spots.map((spot) => ({ spot, amount: 50 })) });
    expect(bet("odd", "dozen1", "dozen2").ok).toBe(true);
    expect(bet("even").reason).toMatch(/^Odd and Even together/);
    expect(bet("dozen3").reason).toBe("All three dozens together can’t win.");
    expect(bet("red", "black").ok).toBe(false);
    expect(s().players[0]!.points).toBe(850);
    // By a finger: the whole bet may change sides, a second one may not, also not while the first waits for its yes.
    expect(go("put", { to: "even", amount: 10 }).ok).toBe(false);
    expect(go("move", { from: "odd", to: "even", amount: 50 }).ok).toBe(true);
    expect(go("put", { to: "odd", amount: 10 }).ok).toBe(false);
    expect(go("yes").ok).toBe(true);
    expect(s().bets.filter((b) => b.seat === 0).map((b) => b.spot).sort()).toEqual(["dozen1", "dozen2", "even"]);
    // Off one field on the phone.
    expect(go("take", { spot: "red" }).ok).toBe(false);
    expect(go("take", { spot: "dozen2" }).ok).toBe(true);
    expect([s().players[0]!.points, bet("dozen3").ok]).toEqual([900, true]);
  });
  it("lets go of everything without a yes when no more bets are taken", () => {
    const { rt, clock } = start(game, 2, {}, 6), go = (seat: number, name: string, payload: unknown = null) => rt.submit(seat, { name, payload }, "human") as any;
    go(0, "bet", { bets: [{ spot: "17", amount: 100 }] });
    go(0, "move", { from: "17", to: "18" }); go(1, "put", { to: "red", amount: 50 });
    go(0, "spin");
    expect(state(rt)).toMatchObject({ phase: "bet", closing: true });
    clock.advance();
    expect(state(rt)).toMatchObject({ phase: "spin", asks: [], bets: [{ seat: 0, spot: "17", amount: 100 }] });
    expect(state(rt).players[1]!.points).toBe(1000);
  });
  it("gives a last moment to those who still bet when somebody has the wheel spun", () => {
    const { rt, clock } = start(game, 3, {}, 7);
    rt.submit(0, { name: "bet", payload: { bets: [{ spot: "red", amount: 10 }] } }, "human");
    expect(rt.submit(0, { name: "spin", payload: null }, "human").ok).toBe(true);
    expect(state(rt)).toMatchObject({ phase: "bet", closing: true });
    expect(rt.submit(1, { name: "bet", payload: { bets: [{ spot: "black", amount: 10 }] } }, "human").ok).toBe(true);
    clock.advance();
    expect(state(rt).phase).toBe("spin");
    // Alone at the table it is the same.
    const alone = start(game, 1, {}, 7).rt;
    alone.submit(0, { name: "spin", payload: null }, "human");
    expect(state(alone)).toMatchObject({ phase: "bet", closing: true });
    // On the phone it says yes to the chips from the board, too.
    const both = start(game, 2, {}, 7).rt;
    both.submit(0, { name: "put", payload: { to: "17", amount: 100 } }, "human");
    expect((both.submit(0, { name: "yes", payload: { spin: true } }, "human") as any).ok).toBe(true);
    expect(state(both)).toMatchObject({ closing: true, asks: [], bets: [{ seat: 0, spot: "17", amount: 100 }] });
  });
  it("has a winner only if somebody is ahead of the start; else the house wins (D-584)", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const { rt, clock } = start(game, 2, { rounds: 1 }, seed);
      rt.submit(0, { name: "bet", payload: { bets: [{ spot: "red", amount: 100 }] } }, "human");
      if (seed % 2) rt.submit(1, { name: "bet", payload: { bets: [{ spot: "dozen1", amount: 50 }] } }, "human");
      rt.submit(0, { name: "spin", payload: null }, "human");
      while (!rt.over && clock.advance());
      const points = state(rt).players.map((p) => p.points), top = Math.max(...points), sum = rt.summary as any, house = 2000 - points[0]! - points[1]!;
      const winners = top > 1000 ? points.flatMap((p, i) => (p === top ? [i] : [])) : [];
      expect(sum.highlights.winners).toEqual(winners);
      expect(rt.boardView()).toMatchObject({ over: true, winners, house });
      if (winners.length) expect(sum.text).toMatch(/leaves? the table with/); else expect(sum.text).toContain(`Nobody leaves the table ahead: the house wins ${house} points.`);
      seen.add(`${winners.length > 0}`);
    }
    expect(seen.size).toBe(2);
    // Nobody bet at all: nobody won, and the house didn't either.
    const { rt, clock } = start(game, 2, { rounds: 1 }, 1);
    rt.submit(0, { name: "spin", payload: null }, "human");
    while (!rt.over && clock.advance());
    expect((rt.summary as any).text).toContain("Nobody won tonight, and the house came out even.");
  });
  it("lends points to whoever runs out, and takes them off at the end; without credit they look on", () => {
    for (const credit of [true, false]) {
      let broke = false;
      for (let seed = 1; seed < 40 && !broke; seed++) {
        const { rt, clock } = start(game, 2, { credit, startPoints: 200, maxBet: 200, rounds: 2 }, seed);
        rt.submit(0, { name: "bet", payload: { bets: [{ spot: "red", amount: 200 }] } }, "human");
        rt.submit(0, { name: "spin", payload: null }, "human"); clock.advance();
        clock.advance();
        if ((broke = (rt.view(0) as any).points === 0)) {
          clock.advance();
          const p = state(rt).players[0]!;
          expect([p.points, p.owed, p.done]).toEqual(credit ? [100, 100, false] : [0, 0, true]);
          rt.submit(0, { name: "spin", payload: null }, "human"); clock.advance();
          clock.advance();
          expect(rt.over).toBe(true);
          expect((rt.summary as any).table.rows.at(-1).slice(0, 3)).toEqual(["Ann", 0, "-200"]);
        }
      }
      expect(broke).toBe(true);
    }
  });
});

describe("people", () => {
  it("come in during the game, with the starting points, and bet at once", () => {
    const { rt, clock } = start(game, 2, { rounds: 2 }, 8);
    rt.seatJoined({ seat: 5, playerId: "x", name: "Klaus", kind: "human", edge: "north" });
    expect((rt.view(5) as any).points).toBe(1000);
    expect(rt.submit(5, { name: "bet", payload: { bets: [{ spot: "zero", amount: 10 }] } }, "human").ok).toBe(false);
    expect(rt.submit(5, { name: "bet", payload: { bets: [{ spot: "0", amount: 10 }] } }, "human").ok).toBe(true);
    rt.submit(1, { name: "spin", payload: null }, "human"); clock.advance();
    // While the ball runs somebody else sits down: they wait for the next round.
    rt.seatJoined({ seat: 6, playerId: "y", name: "Mia (AI)", kind: "ai", edge: "east" });
    clock.advance(); clock.advance();
    expect(state(rt).players.map((p) => [p.seat, p.done])).toEqual([[0, false], [1, false], [5, false], [6, false]]);
    expect(new Set(state(rt).players.map((p) => p.face)).size).toBe(4);
    rt.seatChanged({ seat: 0, playerId: "z", name: "Bea", kind: "human", edge: "south" });
    expect(state(rt).players[0]!.name).toBe("Bea");
    rt.submit(0, { name: "spin", payload: null }, "human");
    for (let k = 0; !rt.over && k < 40; k++) clock.advance();
    expect(expectReplay(game, rt)).toBe(true);
  });
  it("leave as AI players do, with their chips; the house keeps its count, and whoever comes next begins anew (D-586)", () => {
    const at = seats(3);
    at[1] = { ...at[1]!, name: "Mia (AI)", kind: "ai" };
    at[2] = { ...at[2]!, name: "Tom (AI)", kind: "ai" };
    const { rt, clock } = start(game, 3, { rounds: 4, resultSeconds: 0 }, 8, {}, at);
    const bet = (seat: number, by: "human" | "ai") => expect(rt.submit(seat, { name: "bet", payload: { bets: [{ spot: "red", amount: 50 }, { spot: "17", amount: 10 }] } }, by).ok).toBe(true);
    bet(0, "human"); bet(1, "ai"); bet(2, "ai");
    rt.submit(0, { name: "spin", payload: null }, "human");
    for (let k = 0; state(rt).phase !== "pay" && k < 40; k++) clock.advance();
    const house = (rt.boardView() as any).house;
    rt.seatLeft(1);
    let v = rt.boardView() as any;
    expect(v.players.map((p: any) => p.seat)).toEqual([0, 2]);
    expect(v.house).toBe(house);
    for (const list of [v.bets, v.paid, v.bill.bets]) expect(list.some((b: any) => b.seat === 1)).toBe(false);
    expect(v.last.net[1]).toBeUndefined();
    // In the middle of the bets: its chips go, and nothing of it is waited for.
    rt.submit(0, { name: "next", payload: null }, "human");
    bet(2, "ai");
    rt.seatLeft(2);
    expect(state(rt).bets).toEqual([]);
    expect(state(rt).phase).toBe("bet");
    // Somebody new on its seat has no spins behind them.
    rt.seatJoined({ seat: 1, playerId: "x", name: "Klaus", kind: "human", edge: "north" });
    v = rt.boardView() as any;
    expect(v.players[1]).toMatchObject({ name: "Klaus", points: 1000, evening: { played: 0 } });
    expect(v.log[0].net[1]).toBeUndefined();
    for (let k = 0; !rt.over && k < 40; k++) { rt.submit(0, { name: state(rt).phase === "pay" ? "next" : "spin", payload: null }, "human"); clock.advance(); }
    expect(rt.over).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  });
  it("the ball runs when the only player it waited for has left", () => {
    const { rt } = start(game, 2, { rounds: 2 }, 8, {}, seats(2).map((s) => ({ ...s, kind: "ai" as const })));
    rt.state = { ...state(rt), players: state(rt).players.map((p) => (p.seat === 0 ? { ...p, done: true } : p)) };
    rt.seatLeft(1);
    expect(state(rt).closing).toBe(true);
  });
  it("who takes over from an AI player that had placed its bets may bet in the same round", () => {
    const at = seats(2);
    at[1] = { ...at[1]!, name: "Mia (AI)", kind: "ai" };
    const { rt } = start(game, 2, { rounds: 2 }, 8, {}, at);
    rt.state = { ...state(rt), players: state(rt).players.map((p) => (p.seat === 1 ? { ...p, done: true } : p)) }; // it is ready
    rt.seatChanged({ seat: 1, playerId: "z", name: "Bea", kind: "human", edge: "north" });
    expect(rt.submit(1, { name: "bet", payload: { bets: [{ spot: "17", amount: 10 }] } }, "human")).toEqual({ ok: true });
  });
  it("have a picture in each look for every way to bet, a man and a woman", () => {
    expect(FACES.length).toBe(2 * CHARACTERS.length + 6); // six characters have a second one (D-578)
    expect(new Set(FACES).size).toBe(FACES.length);
    // Among the names the table gives, each of them sits down, in its own character and as its name suits.
    const names = "Anna Bea Ben Bob Cleo Emma Finn Ida Jack Lena Leo Lisa Max Mia Nora Noah Otto Paul Rosa Sam Sara Theo Tom Zoe".split(" ");
    const came = new Set(names.flatMap((n) => CHARACTERS.map((c) => { const f = faceFor(`${n} (AI)`, 0, [], c); expect(f.startsWith(`${c}-${suits(n, 0)}`), `${n} ${f}`).toBe(true); return f; })));
    expect([...came].sort()).toEqual([...FACES].sort());
    for (const look of ["velvet", "silver"]) for (const f of FACES) expect(existsSync(join(import.meta.dirname, `../games/casino/assets/${look}/${f}.webp`)), `${look} ${f}`).toBe(true);
  });
});

it("an AI player asks for its picture once, whichever of its character's it gets, and then bets", () => {
  const names = "Anna Bea Ben Bob Cleo Emma Finn Ida Jack Lena Leo Lisa Max Mia Nora Noah Otto Paul Rosa Sam Sara Theo Tom Zoe".split(" ");
  const got = new Set<string>();
  for (const name of names) for (const character of CHARACTERS) {
    const { rt, clock } = start(game, 2, { rounds: 1 }, 3, {}, [seats(1)[0]!, { ...seats(2, "ai")[1]!, name: `${name} (AI)` }]);
    const answer = () => game.def.ai!(rt.view(1), 1, { random: () => 0.5, randomInt: () => 1, signal: new AbortController().signal, deadline: 0 } as any, { character }) as any;
    let asked = 0;
    for (let m = answer(); m?.name === "sit" && asked < 3; m = answer()) { asked++; expect((rt.submit(1, m, "ai") as any).ok).toBe(true); }
    expect(asked, `${name}, ${character}`).toBeLessThan(2);
    while (!state(rt).players[1]!.awake && clock.advance());
    expect(answer().name, `${name}, ${character}`).toBe("plan");
    got.add(state(rt).players[1]!.face);
  }
  expect([...got].filter((f) => f.endsWith("2")).length).toBeGreaterThan(4); // (the person at the table has one of all the pictures)
});

it("some characters go for the win on the last spin, with what it takes and no more; the leader rests, and the careful stay careful", () => {
  const { rt } = start(game, 2, { rounds: 1 }, 5), v = rt.view(0) as any;
  const at = (points: number, who: any, salt: number) => betsOf({ ...v, players: v.players.map((p: any) => (p.seat === 1 ? { ...p, points } : p)) }, 0, who, salt);
  for (const who of ["colours", "roller", "system", "follower", "lucky"] as const) for (let salt = 0; salt < 40; salt++) for (const lead of [1000, 1240, 1700, 4000, 9000]) {
    const bets = at(lead, who, salt), staked = bets.reduce((a, b) => a + b.amount, 0), spots = bets.map((b) => SPOTS.get(b.spot)!);
    // Whichever of them comes, nobody is ahead any more; and no number lies under two of them.
    for (const b of bets) expect(1000 - staked + b.amount * (pays(b.spot) + 1), `${who} ${lead} ${JSON.stringify(bets)}`).toBeGreaterThan(lead);
    expect(new Set(spots.flatMap((s) => s.n)).size).toBe(spots.reduce((a, s) => a + s.n.length, 0));
    expect(at(700, who, salt).reduce((a, b) => a + b.amount, 0)).toBe(10);
  }
  for (let salt = 0; salt < 40; salt++) expect(at(1700, "cautious", salt).reduce((a, b) => a + b.amount, 0)).toBeLessThanOrEqual(60);
});

it("lets eight questions wait on a phone, not nine; what waits may still be moved", () => {
  const { rt } = start(game, 2, {}, 6), go = (name: string, payload: unknown = null) => rt.submit(0, { name, payload }, "human") as any, s = () => state(rt);
  go("bet", { bets: [{ spot: "red", amount: 50 }] });
  for (let n = 1; n <= 8; n++) expect(go("put", { to: String(n), amount: 10 }).ok).toBe(true);
  expect(go("put", { to: "9", amount: 10 }).reason).toMatch(/say yes on the phone/);
  expect(go("move", { from: "red", to: "odd" }).ok).toBe(false);
  expect(go("put", { to: "8", amount: 10 }).ok).toBe(true);
  expect(go("move", { ask: s().asks[0]!.id, to: "20" }).ok).toBe(true);
  expect(s().asks.length).toBe(8);
  expect([go("yes").ok, s().asks.length, go("put", { to: "9", amount: 10 }).ok]).toEqual([true, 0, true]);
});

it("the ball is the clock: it sets out, takes last bets, and only then the number is drawn", () => {
  const { rt, clock } = start(game, 2, { bettingSeconds: 20 }, 6), s = () => state(rt);
  clock.advance(); // twelve seconds later, by itself
  expect([s().phase, s().closing, s().spin]).toEqual(["bet", true, null]);
  expect((rt.submit(0, { name: "bet", payload: { bets: [{ spot: "red", amount: 50 }] } }, "human") as any).ok).toBe(true);
  rt.submit(0, { name: "put", payload: { to: "17", amount: 10 } }, "human");
  clock.advance();
  expect([s().phase, s().bets.length, s().asks.length, typeof s().spin?.n]).toEqual(["spin", 1, 0, "number"]);
});

it("every Spin does the same: the wheel's, a tray's and the phone's, also with a yes still open", () => {
  for (const [name, payload] of [["spin", null], ["yes", { spin: true }]] as const) for (const seat of [0, 1]) {
    const { rt, clock } = start(game, 2, { confirm: "yes" }, 6), s = () => state(rt), from = clock.now();
    rt.submit(seat, { name: "put", payload: { to: "17", amount: 10 } }, "human");
    expect((rt.submit(seat, { name, payload }, "human") as any).ok).toBe(true);
    expect([s().phase, s().closing, s().spin]).toEqual(["bet", true, null]); // last bets, and no number yet
    clock.advance();
    expect([s().phase, clock.now() - from]).toEqual(["spin", 8000]); // no more bets
    clock.advance();
    expect([s().phase, clock.now() - from]).toEqual(["pay", 22_000]); // the number
  }
});

it("AI players bet chip by chip, take their time, and hurry when nobody else is waited for", () => {
  let moved = 0, first = Infinity, last = 0;
  for (let seed = 1; seed < 60; seed++) {
    const { rt, clock } = start(game, 8, { rounds: 2 }, seed, {}, [...seats(1), ...seats(8, "ai").slice(1)]), t0 = clock.now();
    let most = 0;
    for (let k = 0; k < 400 && state(rt).phase === "bet"; k++) {
      const p = state(rt).players.find((x) => x.awake && !x.done);
      const m = p && (game.def.ai!(rt.view(p.seat), p.seat, { random: () => (seed * 0.37 + p.seat * 0.11) % 1, randomInt: () => 1, signal: new AbortController().signal, deadline: 0 } as any, { character: CHARACTERS[p.seat] }) as any);
      if (p && m) {
        first = Math.min(first, clock.now() - t0);
        const steps = m.payload.steps ?? [];
        moved += steps.filter((x: any) => x.from).length;
        expect((rt.submit(p.seat, m, "ai") as any).ok).toBe(true);
      } else { if (state(rt).players.every((x) => x.done || x.kind === "human")) { last = Math.max(last, clock.now() - t0); break; } clock.advance(); }
      const n = state(rt).bets.length; expect(n - most).toBeLessThan(2); most = n;
    }
    // The person is ready: the rest is quick.
    rt.submit(0, { name: "spin", payload: null }, "human");
    expect(state(rt)).toMatchObject({ phase: "bet", closing: true });
  }
  expect(first).toBeGreaterThan(1900); expect(last).toBeGreaterThan(9000); expect(last).toBeLessThan(22_000);
  expect(moved / (59 * 7)).toBeGreaterThan(0.06); expect(moved / (59 * 7)).toBeLessThan(0.7);
});

it("AI players change their minds while a person takes their time, but not all night, and never against the rules", () => {
  const early: number[] = [], late: number[] = [];
  for (let seed = 1; seed < 20; seed++) {
    const { rt, clock } = start(game, 8, { rounds: 5 }, seed, {}, [...seats(1), ...seats(8, "ai").slice(1)]), t0 = clock.now();
    let was = "", changes = 0, soon = 0, r = seed;
    for (let k = 0; k < 3000; k++) {
      const p = state(rt).players.find((x) => x.awake && !x.done);
      if (p) {
        const m = game.def.ai!(rt.view(p.seat), p.seat, { random: () => (r = (r * 16807) % 2147483647) / 2147483647, randomInt: () => 1, signal: new AbortController().signal, deadline: 0 } as any, { character: CHARACTERS[p.seat] }) as any;
        expect((rt.submit(p.seat, m, "ai") as any).ok).toBe(true);
      } else if (!clock.advance()) break;
      const now = JSON.stringify(state(rt).bets), t = clock.now() - t0;
      if (now !== was && t > 25_000) { changes++; if (t < 85_000) soon++; }
      was = now;
      for (const x of state(rt).players) expect(x.points).toBeGreaterThanOrEqual(0);
    }
    expect(state(rt).phase).toBe("bet");
    early.push(soon); late.push(changes);
  }
  const mean = (l: number[]) => l.reduce((a, b) => a + b) / l.length;
  expect(mean(early)).toBeGreaterThan(4); expect(mean(early)).toBeLessThan(12); expect(Math.max(...late)).toBeLessThan(45);
});

it("says who has bet on a field, and on a number's lines", () => {
  const bets = [["16", 10], ["16-17", 50], ["16", 20], ["red", 100], ["dozen2", 10]].map(([spot, amount], i) => ({ seat: i % 2, spot: spot as string, amount: amount as number }));
  expect(whoBet("16", bets)).toEqual([{ seat: 0, amount: 30, spot: "16", on: "", note: "" }, { seat: 1, amount: 50, spot: "16-17", on: "16 and 17", note: "" }]);
  expect(whoBet("red", bets)).toEqual([{ seat: 1, amount: 100, spot: "red", on: "", note: "" }]);
  // Chips that wait for a yes: gone from one field, on their way to the other.
  const asks = [{ seat: 1, from: "red", to: "16", amount: 60 }, { seat: 0, from: null, to: "16", amount: 10 }];
  expect(whoBet("red", bets, asks).map((b) => [b.amount, b.note])).toEqual([[40, ""], [60, "about to move"]]);
  expect(whoBet("16", bets, asks).slice(2).map((b) => [b.seat, b.amount, b.note])).toEqual([[1, 60, "from Red, waiting for a yes"], [0, 10, "waiting for a yes"]]);
  expect(whoBet("0", bets)).toEqual([]);
});

it("asks the phone only when more than one person sits at the table, or as set", () => {
  const { rt } = start(game, 2, {}, 6, {}, [...seats(1), ...seats(2, "ai").slice(1)]), go = (name: string, payload: unknown = null) => rt.submit(0, { name, payload }, "human") as any, s = () => state(rt), put = () => { go("put", { to: "17", amount: 10 }); return [s().asks.length, s().bets.length]; };
  expect(put()).toEqual([0, 1]);
  go("confirm", { mode: "yes" }); expect(put()).toEqual([1, 1]); go("no");
  go("confirm", { mode: "no" }); expect(put()).toEqual([0, 2]);
  expect(go("confirm", { mode: "maybe" }).ok).toBe(false);
  // A second person comes: asked from then on, unless they play at a board of their own.
  go("confirm", { mode: "auto" });
  rt.seatJoined({ seat: 4, playerId: "d", name: "Dora", kind: "human" });
  expect((rt.view(0) as any).asking).toBe(true); expect(put()).toEqual([1, 2]); go("no");
  rt.submit(4, { name: "trust", payload: { on: true, remote: true } }, "human");
  expect(put()).toEqual([0, 3]);
});

it("the last spin holds the next one back while somebody reads what it brought", () => {
  const { rt, clock } = start(game, 1, { rounds: 3 }, 5), go = (name: string, payload: unknown = null) => rt.submit(0, { name, payload }, "human") as any;
  expect(go("hold").ok).toBe(false);
  go("bet", { bets: [{ spot: "red", amount: 50 }, { spot: "7", amount: 10 }] });
  go("spin"); clock.advance(); clock.advance();
  expect(state(rt).bill!.bets.length).toBe(2);
  expect(state(rt).bill!.bets.reduce((a, b) => a + b.back - b.amount, 0)).toBe(state(rt).log[0]!.net[0]);
  expect(go("hold").ok).toBe(true);
  expect([(rt.view(0) as any).wait, go("next").ok, (rt.view(0) as any).wait]).toEqual([true, true, false]);
});

it("AI players of every character play whole games that replay exactly", () => {
  for (const [n, seed] of [[1, 1], [3, 2], [8, 3]] as const) {
    const { rt, clock } = start(game, n, { rounds: 12 }, seed, {}, seats(n, "ai"));
    let k = 0;
    while (!rt.over && ++k < 4000) {
      const p = state(rt).players.find((x) => state(rt).phase === "bet" && !x.done && x.awake);
      if (!p) { clock.advance(); continue; }
      const m = game.def.ai!(rt.view(p.seat), p.seat, { random: () => 0.37, randomInt: () => 1, signal: new AbortController().signal, deadline: 0 } as any, { character: CHARACTERS[p.seat % 8] }) as any;
      expect(m, `seat ${p.seat}`).toBeTruthy();
      const r = rt.submit(p.seat, m, "ai") as any;
      expect(r.ok, `${CHARACTERS[p.seat % 8]}: ${JSON.stringify(m)} ${r.reason}`).toBe(true);
    }
    expect(rt.over).toBe(true);
    if (n === 8) { expect(new Set(state(rt).players.map((p) => p.face.split("-")[0])).size).toBe(8); expect((rt.summary as any).awards.length).toBeGreaterThan(5); }
    // Every point is explained: what one has is the start, what was lent, and all that was won and lost.
    for (const p of state(rt).players) expect(p.points).toBe(1000 + p.owed + state(rt).log.reduce((a, r) => a + (r.net[p.seat] ?? 0), 0));
    expect(state(rt).log.every((r) => colorOf(r.n))).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  }
});

describe("the music", () => {
  it("has seven pieces for each look, in a random order: each once before any comes again, and never the same twice in a row", async () => {
    vi.doMock("/shared/board-kit.js", () => ({ audio: () => null }));
    // @ts-expect-error plain browser module without type declarations
    const { TRACKS, shuffled } = await import("../games/casino/assets/music.js");
    for (const names of Object.values(TRACKS) as string[][]) {
      expect(new Set(names).size).toBe(7);
      for (const n of names) expect(existsSync(join(import.meta.dirname, "../games/casino/assets/music", `${n}.mp3`)), n).toBe(true);
      const firsts = new Set<string>();
      let last: string | null = null;
      for (let k = 0; k < 200; k++) {
        const order: string[] = shuffled(names, last);
        expect([...order].sort()).toEqual([...names].sort());
        expect(order[0]).not.toBe(last);
        firsts.add(order[0]!);
        last = order.at(-1)!;
      }
      expect(firsts.size).toBe(7);
    }
  });
});
