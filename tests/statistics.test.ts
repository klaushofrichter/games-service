// The statistics window's data (D-140): awards from the game, checked by the host, and what the log tells about pace.
import { beforeAll, describe, expect, it } from "vitest";
import { leastAward, mostAward } from "../packages/sdk/src/index.ts";
import { withStatistics } from "../apps/table-host/src/stats.ts";
import type { LogRecord } from "../apps/table-host/src/runtime.ts";
import { LOG_FORMAT } from "../packages/protocol/src/index.ts";
import { loadGame, start } from "./harness.ts";
import { testHost, until } from "./helpers.ts";

const A = { id: "a", icon: "🏅", title: "A" };
const sc = (...v: number[]) => v.map((score, seat) => ({ seat, score }));

describe("award helpers", () => {
  it("most: the seats with the highest score, ties shared", () => {
    expect(mostAward(A, sc(1, 3, 3), (n) => `${n} x`)).toEqual({ ...A, seats: [1, 2], value: "3 x" });
  });
  it("most: nobody when everyone has nothing, or everyone ties", () => {
    expect(mostAward(A, sc(0, 0, 0))).toBeNull();
    expect(mostAward(A, sc(2, 2))).toBeNull();
    expect(mostAward(A, sc(5))).toBeNull();
  });
  it("least: the lowest score, unless everyone ties", () => {
    expect(leastAward(A, sc(0, 2, 1))).toEqual({ ...A, seats: [0] });
    expect(leastAward(A, sc(1, 1, 1))).toBeNull();
  });
});

const seat = (s: number, name: string, kind: "human" | "ai" = "human") => ({ seat: s, playerId: `p${s}`, name, kind, edge: "south" as const });
function log(...rest: LogRecord[]): LogRecord[] {
  return [{ t: "start", logFormat: LOG_FORMAT, at: 0, gameId: "g", version: "1", seed: 1, settings: {}, seats: [seat(0, "Ann"), seat(1, "Ben"), seat(2, "Bot", "ai")], aiOptions: {}, simulation: false }, ...rest];
}
const move = (at: number, s: number): LogRecord => ({ t: "intent", at, gt: at, seat: s, by: s === 2 ? "ai" : "human", intent: { name: "x", payload: null }, accepted: true });

describe("withStatistics", () => {
  it("keeps the game's awards that some, not all, players hold; drops unknown seats", () => {
    const out = withStatistics(
      {
        text: "t",
        highlights: {},
        awards: [
          { ...A, id: "one", seats: [1] },
          { ...A, id: "all", seats: [0, 1, 2] },
          { ...A, id: "none", seats: [] },
          { ...A, id: "ghost", seats: [7] },
          { ...A, id: "mixed", seats: [0, 7, 0] },
        ],
      },
      log(),
    )!;
    expect(out.awards!.map((a) => [a.id, a.seats])).toEqual([["one", [1]], ["mixed", [0]]]);
    expect(out.players).toEqual([{ seat: 0, name: "Ann", ai: false }, { seat: 1, name: "Ben", ai: false }, { seat: 2, name: "Bot", ai: true }]);
  });

  it("counts moves and thinking time per player, without the time the game stood paused", () => {
    const out = withStatistics(
      { text: "t", highlights: {} },
      log(
        move(1000, 0), // Ann 1 s
        move(4000, 1), // Ben 3 s
        move(4500, 2), // the AI
        { t: "pause", at: 5000, reason: "cloud" },
        { t: "resume", at: 65000, reason: "cloud" },
        move(66500, 0), // Ann 2 s (62 s minus the 60 s pause)
        move(76500, 1), // Ben 10 s
        move(77500, 0), // Ann 1 s
        move(87500, 1), // Ben 10 s
      ),
    )!;
    expect(out.play).toEqual({
      columns: ["Player", "Moves", "Time per move", "Longest move"],
      rows: [
        ["Ann", 3, "1.3 s", "2.0 s"],
        ["Ben", 3, "7.7 s", "10 s"],
        ["Bot", 1, "–", "–"],
      ],
    });
    expect(out.awards!.map((a) => [a.id, a.seats])).toEqual([["quick-draw", [0]], ["deep-thinker", [1]]]);
  });

  it("gives no pace awards with fewer than two people of at least three moves", () => {
    const out = withStatistics({ text: "t", highlights: {} }, log(move(1000, 0), move(2000, 1), move(3000, 0), move(4000, 1)))!;
    expect(out.awards).toEqual([]);
  });

  it("no summary, no statistics", () => {
    expect(withStatistics(null, log())).toBeNull();
  });
});

describe("the time a player had their move in front of them (D-395)", () => {
  const away = (at: number, s: number): LogRecord => ({ t: "disconnected", at, seat: s });
  const back = (at: number, s: number): LogRecord => ({ t: "reconnected", at, seat: s });
  const shown = (at: number, s: number): LogRecord => ({ t: "delivered", at, seat: s });
  /** Ann's and Ben's rows of the moves-and-time table. */
  const rows = (...r: LogRecord[]) => withStatistics({ text: "t", highlights: {} }, log(...r))!.play!.rows;

  it("leaves out the time the mover's phone was away during their turn", () => {
    // The AI moves at 1 s; Ann's phone locks at 2 s and is back at 17 s; she moves half a second later.
    expect(rows(move(1000, 2), away(2000, 0), back(17000, 0), move(17500, 0))[0]).toEqual(["Ann", 1, "1.5 s", "1.5 s"]);
  });

  it("leaves out the time the phone was away before the turn started", () => {
    // Away from 0.5 s, the AI moves at 1 s (Ann's turn), the phone is back at 16 s, she moves at once.
    expect(rows(away(500, 0), move(1000, 2), back(16000, 0), move(16500, 0))[0]).toEqual(["Ann", 1, "0.5 s", "0.5 s"]);
    // Away and back before the turn: nothing to leave out.
    expect(rows(away(100, 0), back(400, 0), move(1000, 2), move(3000, 0))[0]).toEqual(["Ann", 1, "2.0 s", "2.0 s"]);
  });

  it("starts the move when the phone got it, after the board had shown the moves before (D-143)", () => {
    // The AI moves at 1 s; the board shows it until 19 s, Ann's phone gets it then, and she moves 2 s later. Ben's phone
    // caught up earlier, which does not count for Ann.
    expect(rows(move(1000, 2), shown(5000, 1), shown(19000, 0), move(21000, 0))[0]).toEqual(["Ann", 1, "2.0 s", "2.0 s"]);
    // A phone that caught up before the previous step: the move starts at the step.
    expect(rows(shown(500, 0), move(1000, 2), move(4000, 0))[0]).toEqual(["Ann", 1, "3.0 s", "3.0 s"]);
    // After her own move, Ann's next one starts at the next step, not at her phone's older catch-up.
    expect(rows(move(1000, 2), shown(3000, 0), move(4000, 0), move(5000, 1), move(6000, 0))[0]).toEqual(["Ann", 2, "1.0 s", "1.0 s"]);
  });

  it("counts a pause and time away once where they overlap", () => {
    // The AI moves at 1 s; Ann's phone is away 2–20 s, the game pauses for the cloud 10–30 s, she moves at 31 s:
    // 1 s before she went away and 1 s after the pause.
    const r = rows(move(1000, 2), away(2000, 0), { t: "pause", at: 10000, reason: "cloud" }, back(20000, 0), { t: "resume", at: 30000, reason: "cloud" }, move(31000, 0));
    expect(r[0]).toEqual(["Ann", 1, "2.0 s", "2.0 s"]);
    // A game that waits for the player (D-119) pauses while the phone is away: the same stretch, counted once.
    const w = rows(move(1000, 2), { t: "disconnected", at: 2000, seat: 0, waiting: "x" }, { t: "pause", at: 2000, reason: "player" }, back(9000, 0), { t: "resume", at: 9000, reason: "player" }, move(9500, 0));
    expect(w[0]).toEqual(["Ann", 1, "1.5 s", "1.5 s"]);
  });

  it("AI players keep their counts; another seat's time away or phone does not touch anyone else", () => {
    const r = rows(move(1000, 0), away(1500, 1), move(4000, 2), shown(6000, 0), back(30000, 1), move(31000, 1), move(32000, 2));
    expect(r).toEqual([
      ["Ann", 1, "1.0 s", "1.0 s"],
      ["Ben", 1, "1.0 s", "1.0 s"], // 27 s since the AI moved, 26 s of it away (the AI moved while he was away)
      ["Bot", 2, "–", "–"],
    ]);
  });

  it("reads old logs without these records as before, and a seat taken over stops being away", () => {
    // No delivered, disconnected or reconnected records: the time since the previous step, without pauses.
    expect(rows(move(1000, 2), move(12000, 0), move(13000, 1))).toEqual([["Ann", 1, "11 s", "11 s"], ["Ben", 1, "1.0 s", "1.0 s"], ["Bot", 1, "–", "–"]]);
    // A phone that never came back: its seat goes to Cleo (D-159), whose moves count; no error, no endless time away.
    const out = withStatistics(
      { text: "t", highlights: {} },
      log(move(1000, 2), away(2000, 0), { t: "seatChanged", at: 9000, gt: 9000, seat: seat(0, "Cleo") }, move(12000, 0), move(13000, 2), move(14000, 0), { t: "end", at: 15000, reason: "finished", summary: null, stateHash: null }),
    )!;
    expect(out.play!.rows[0]).toEqual(["Cleo *", 2, "–", "–"]);
  });

  it("Klaus's game: 1.8 s per move, not 70 s; the pace awards still go to who stands out", () => {
    const k = klausGame();
    const s = withStatistics({ text: "t", highlights: {} }, k)!;
    expect(s.play!.rows.find((r) => r[0] === "Klaus")).toEqual(["Klaus", 5, "1.8 s", "3.0 s"]);
    // With two people, Quick Draw and Deep Thinker still go to the one who stands out.
    const two = withStatistics({ text: "t", highlights: {} }, [
      ...log(),
      ...[0, 1, 2].flatMap((i) => [move(10000 * i + 1000, 2), shown(10000 * i + 3000, 0), move(10000 * i + 4000, 0), move(10000 * i + 9000, 1)]),
    ])!;
    expect(two.play!.rows.slice(0, 2)).toEqual([["Ann", 3, "1.0 s", "1.0 s"], ["Ben", 3, "5.0 s", "5.0 s"]]);
    expect(two.awards!.map((a) => [a.id, a.seats, a.value])).toEqual([["quick-draw", [0], "1.0 s per move"], ["deep-thinker", [1], "5 s"]]);
  });
});

/**
 * Klaus's Copper Pipes game, as its log reads (D-395): Klaus and seven AI players, five turns for him. Each round the
 * AI players move a second apart, the board shows the last of them for half a second before his phone gets his turn,
 * and he places 1.5 s later. Once his phone was locked while the AI players moved, and he came back after five and a
 * half minutes and placed within 3 s. Before D-395 the statistics said 70 s per move, longest 342 s.
 */
function klausGame(): LogRecord[] {
  const seats = [seat(0, "Klaus"), ...[1, 2, 3, 4, 5, 6, 7].map((s) => seat(s, `AI ${s}`, "ai"))];
  const out: LogRecord[] = [{ t: "start", logFormat: LOG_FORMAT, at: 0, gameId: "copper-pipes", version: "1", seed: 1, settings: {}, seats, aiOptions: {}, simulation: false }];
  const at = (t: number, s: number): LogRecord => ({ t: "intent", at: t, gt: t, seat: s, by: s === 0 ? "human" : "ai", intent: { name: "place", payload: null }, accepted: true });
  let t = 0;
  for (let round = 0; round < 5; round++) {
    for (let s = 1; s <= 7; s++) {
      if (round === 2 && s === 5) out.push({ t: "disconnected", at: t + 500, seat: 0 }); // the phone locks
      out.push(at((t += 1000), s));
    }
    if (round === 2) {
      out.push({ t: "reconnected", at: (t += 339000), seat: 0 });
      out.push(at((t += 3000), 0));
    } else {
      out.push({ t: "delivered", at: (t += 500), seat: 0 });
      out.push(at((t += 1500), 0));
    }
  }
  return out;
}

describe("a game for one", () => {
  it("keeps the awards its player earned (D-308): there is nobody to stand out from", () => {
    const solo: LogRecord[] = [{ t: "start", logFormat: LOG_FORMAT, at: 0, gameId: "g", version: "1", seed: 1, settings: {}, seats: [seat(0, "Ann")], aiOptions: {}, simulation: false }];
    const out = withStatistics({ text: "t", highlights: {}, awards: [{ ...A, id: "earned", seats: [0] }, { ...A, id: "none", seats: [] }] }, solo)!;
    expect(out.awards!.map((a) => [a.id, a.seats])).toEqual([["earned", [0]]]);
  });
});

describe("Coin Flip awards", () => {
  let game: Awaited<ReturnType<typeof loadGame>>;
  beforeAll(async () => {
    game = await loadGame("coin-flip");
  });
  it("calls out the sharpshooter and the fans, and leaves out what everyone shares", () => {
    const { rt } = start(game, 3, { rounds: 2, roundSeconds: 0 });
    for (const g of [["heads", "tails", "tails"], ["heads", "tails", "heads"]]) g.forEach((x, s) => rt.submit(s, { name: "guess", payload: x }, "human"));
    const awards = rt.summary!.awards!;
    const heads = rt.summary!.table!.rows.map((r) => r[2]);
    expect(awards.find((a) => a.id === "heads-fan")!.seats).toEqual(heads.map((h, s) => [h, s]).filter(([h]) => h === Math.max(...(heads as number[]))).map(([, s]) => s));
    for (const a of awards) expect(a.seats.length).toBeGreaterThan(0), expect(a.seats.length).toBeLessThan(3);
  });
});

describe("on the table", () => {
  it("the finished game's summary carries the statistics, also in the history", async () => {
    const t = await testHost();
    const ann = await t.joinDeck("Ann");
    const ben = await t.joinDeck("Ben");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
    await ann.request("lobby", "ready", { ready: true });
    await ben.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await ann.request("game", "intent", { name: "guess", payload: "heads" });
    await ben.request("game", "intent", { name: "guess", payload: "tails" });
    await until(() => t.host.table.state().phase === "finished");
    const s = t.host.table.state().summary!;
    expect(s.players!.map((p) => p.name)).toEqual(["Ann", "Ben"]);
    expect(s.play!.rows.map((r) => [r[0], r[1]])).toEqual([["Ann", 1], ["Ben", 1]]);
    await until(async () => (await t.api("GET", "/history")).body.length > 0);
    const id = (await t.api("GET", "/history")).body[0].id;
    const h = await t.ok("GET", `/history/${id}/1/statistics`);
    expect(h.players).toEqual(s.players);
    expect(h.awards).toEqual(s.awards);
    ann.close();
    ben.close();
    await t.close();
  });
});

describe("Hold'em awards", () => {
  it("counts during the game without touching earlier states, and awards the standouts", async () => {
    const game = await loadGame("holdem");
    const { rt, clock } = start(game, 3, { hands: 6, turnSeconds: 0, showdownSeconds: 2, signSeconds: "5" }, 7);
    const states: string[] = [];
    let guard = 0;
    while (!rt.over && guard++ < 2000) {
      const s = rt.state as any;
      if (s.toAct === null) {
        clock.advance(); // the sign with the bets, and the next hand after the showdown
        continue;
      }
      states.push(JSON.stringify(s.stats));
      const legal = ["raise", "call", "check", "fold"];
      const pick = guard % 7 === 0 ? "fold" : guard % 3 === 0 ? "raise" : "call";
      for (const a of [pick, ...legal]) if (rt.submit(s.toAct, { name: a }, "human").ok) break;
    }
    expect(rt.over).toBe(true);
    const sum = rt.summary!;
    expect(sum.table!.columns).toContain("Best hand");
    for (const a of sum.awards!) {
      expect(a.seats.length).toBeGreaterThan(0);
      expect(a.seats.length).toBeLessThan(3);
    }
    const peak = (rt.state as any).stats;
    const rich = sum.awards!.find((a) => a.id === "rich");
    if (rich) expect(rich.seats.every((x) => peak[x].peak === Math.max(...Object.values(peak).map((p: any) => p.peak)))).toBe(true);
    // the first recorded counters were not changed by later moves (the rules stay pure)
    expect(JSON.parse(states[0])).toEqual(Object.fromEntries([0, 1, 2].map((x) => [x, { peak: 500, biggestPot: 0, handsWon: 0, raises: 0, folds: 0, allIns: 0, bestHand: null, low: 500, rise: 0, badLuck: null, river: 0, unasked: 0, called: 0 }])));
  });
});
