import { describe, expect, it } from "vitest";
import { createRng, type Intent } from "../packages/sdk/src/index.ts";
import { loadGame, expectReplay, seats, start } from "./harness.ts";
import { COLS, ROWS, type FourInARowView } from "../games/four-in-a-row/rules.ts";

const game = await loadGame("four-in-a-row");

function runAiMove(view: FourInARowView, seat: number, seed: number, level: string): Intent | null {
  const rand = createRng(seed);
  const randomInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const res = game.def.ai!(
    view,
    seat,
    { random: rand, randomInt, signal: new AbortController().signal, deadline: Date.now() + 10000 },
    { level },
  );
  if (res instanceof Promise) throw new Error("expected synchronous AI");
  return res;
}

function rejectReason(r: { ok: true } | { ok: false; reason: string }): string {
  expect(r.ok).toBe(false);
  return r.ok ? "" : r.reason;
}

describe("Four in a Row rules", () => {
  it("detects horizontal, vertical, and diagonal four-in-a-row wins and replays identically", () => {
    // 1. Horizontal win on bottom row (cols 0, 1, 2, 3)
    {
      const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 1);
      for (const [s, c] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2], [0, 3]] as [number, number][]) {
        expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
      }
      expect(rt.over).toBe(true);
      expect(rt.summary!.highlights).toMatchObject({ winner: 0, winnerName: "Ann", isDraw: false });
      expect(rt.summary!.highlights.winCells).toEqual([35, 36, 37, 38]);
      expect(expectReplay(game, rt)).toBe(true);
    }

    // 2. Vertical win in col 3
    {
      const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 2);
      for (const [s, c] of [[0, 3], [1, 4], [0, 3], [1, 4], [0, 3], [1, 4], [0, 3]] as [number, number][]) {
        expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
      }
      expect(rt.over).toBe(true);
      expect(rt.summary!.highlights.winCells).toEqual([17, 24, 31, 38]);
      expect(expectReplay(game, rt)).toBe(true);
    }

    // 3. Ascending diagonal win: (5,0), (4,1), (3,2), (2,3)
    {
      const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 3);
      const seq: [number, number][] = [
        [0, 0], [1, 1],
        [0, 1], [1, 2],
        [0, 3], [1, 2],
        [0, 2], [1, 3],
        [0, 5], [1, 3],
        [0, 3],
      ];
      for (const [s, c] of seq) {
        expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
      }
      expect(rt.over).toBe(true);
      expect(rt.summary!.highlights.winner).toBe(0);
      expect(rt.summary!.highlights.winCells).toEqual([17, 23, 29, 35]);
      expect(expectReplay(game, rt)).toBe(true);
    }
  });

  it("handles a full-board 42-disc draw and replays identically", () => {
    const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 9);
    // Verified 0-win 7x6 filling: cols (0,1,4,5) alternate 0,1,0,1,0,1; cols (2,3,6) alternate 1,0,1,0,1,0.
    // Max horizontal run = 2, max vertical run = 1, max diagonal run = 2 -> guaranteed 42-disc draw.
    const colStart = [0, 0, 1, 1, 0, 0, 1];
    const heights = [0, 0, 0, 0, 0, 0, 0];
    let turn = 0;
    for (let move = 0; move < COLS * ROWS; move++) {
      let col = -1;
      for (let c = 0; c < COLS; c++) {
        if (heights[c] < ROWS && (colStart[c] + heights[c]) % 2 === turn && (col === -1 || heights[c] < heights[col])) {
          col = c;
        }
      }
      expect(col).toBeGreaterThanOrEqual(0);
      expect(rt.submit(turn, { name: "drop", payload: { col } }, "board").ok).toBe(true);
      heights[col]++;
      turn = turn === 0 ? 1 : 0;
    }
    expect(rt.over).toBe(true);
    expect(rt.summary!.highlights).toMatchObject({ winner: null, isDraw: true });
    expect(rt.summary!.text).toContain("draw");
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("plays a 3-game match, alternates starting player every game, and replays identically", () => {
    const { rt, clock } = start(game, 2, { games: 3, firstSeat: "south" }, 14);

    // Game 1: seat 0 begins and wins vertically in col 0
    expect((rt.view(0) as FourInARowView).myTurn).toBe(true);
    expect((rt.view(0) as FourInARowView).starter).toBe(0);
    for (const [s, c] of [[0, 0], [1, 1], [0, 0], [1, 1], [0, 0], [1, 1], [0, 0]] as [number, number][]) {
      expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
    }
    expect(rt.over).toBe(false);
    expect((rt.boardView() as any).phase).toBe("between");

    // Move during pause is rejected
    expect(rejectReason(rt.submit(1, { name: "drop", payload: { col: 3 } }, "board"))).toContain("next game");

    // Advance to Game 2: seat 1 MUST begin!
    clock.advance();
    expect((rt.view(1) as FourInARowView).myTurn).toBe(true);
    expect((rt.view(1) as FourInARowView).starter).toBe(1);
    expect((rt.boardView() as any).board.every((x: unknown) => x === null)).toBe(true);

    // Game 2: seat 1 wins vertically in col 6
    for (const [s, c] of [[1, 6], [0, 5], [1, 6], [0, 5], [1, 6], [0, 5], [1, 6]] as [number, number][]) {
      expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
    }

    // Advance to Game 3: seat 0 begins again!
    clock.advance();
    expect((rt.view(0) as FourInARowView).myTurn).toBe(true);
    expect((rt.view(0) as FourInARowView).starter).toBe(0);
    for (const [s, c] of [[0, 3], [1, 2], [0, 3], [1, 2], [0, 3], [1, 2], [0, 3]] as [number, number][]) {
      expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
    }

    expect(rt.over).toBe(true);
    expect(rt.summary!.highlights).toMatchObject({ winner: 0, winnerName: "Ann", scores: { 0: 2, 1: 1 } });
    expect(rt.summary!.table?.columns[0]).toBe("Player");
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("rejects illegal intents cleanly without mutating state, including full columns", () => {
    const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 5);
    const snap = JSON.stringify(rt.state);

    // Wrong turn
    expect(rejectReason(rt.submit(1, { name: "drop", payload: { col: 3 } }, "board"))).toMatch(/Ann's turn/);

    // Invalid columns
    for (const bad of [null, {}, { col: -1 }, { col: 7 }, { col: 2.5 }, { col: "3" }]) {
      expect(rejectReason(rt.submit(0, { name: "drop", payload: bad }, "board"))).toBeTruthy();
    }

    // Unknown intent
    expect(rejectReason(rt.submit(0, { name: "undo" }, "human"))).toContain("Unknown move");

    // Input state untouched
    expect(JSON.stringify(rt.state)).toBe(snap);

    // Fill column 0 (6 discs alternating seats, no 4 in a row)
    for (let k = 0; k < ROWS; k++) {
      expect(rt.submit(k % 2, { name: "drop", payload: { col: 0 } }, "board").ok).toBe(true);
    }
    expect(rejectReason(rt.submit(0, { name: "drop", payload: { col: 0 } }, "board"))).toContain("full");
  });

  it("drops into a random open column on turn timeout and replays cleanly", () => {
    // Set up immediate winning column at col 3 for seat 0; timeout must not always choose col 3
    const chosen = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const { rt, clock } = start(game, 2, { games: 1, firstSeat: "south", turnSeconds: 10 }, seed);
      rt.submit(0, { name: "drop", payload: { col: 0 } }, "board");
      rt.submit(1, { name: "drop", payload: { col: 6 } }, "board");
      rt.submit(0, { name: "drop", payload: { col: 1 } }, "board");
      rt.submit(1, { name: "drop", payload: { col: 6 } }, "board");
      rt.submit(0, { name: "drop", payload: { col: 2 } }, "board");
      rt.submit(1, { name: "drop", payload: { col: 6 } }, "board");
      clock.advance();
      chosen.add((rt.boardView() as any).lastMove.col);
    }
    expect(chosen.size).toBeGreaterThan(2);

    // Full game driven by timeouts finishes and replays identically
    const { rt, clock } = start(game, 2, { games: 1, firstSeat: "south", turnSeconds: 10 }, 17);
    while (!rt.over) clock.advance();
    expect(rt.over).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("updates names cleanly on mid-game seat exchange and keeps recentMoves in boardView", () => {
    const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 19);
    rt.submit(0, { name: "drop", payload: { col: 3 } }, "board");
    rt.submit(1, { name: "drop", payload: { col: 2 } }, "board");

    rt.seatChanged({ seat: 0, playerId: "p99", name: "Zara", kind: "human", edge: "south" });
    const bv = rt.boardView() as any;
    expect(bv.turnName).toBe("Zara");
    expect(bv.recentMoves).toHaveLength(2);
    expect(bv.recentMoves[1]).toMatchObject({ seat: 0, col: 3, name: "Zara" });

    for (const [s, c] of [[0, 3], [1, 2], [0, 3], [1, 2], [0, 3]] as [number, number][]) {
      expect(rt.submit(s, { name: "drop", payload: { col: c } }, "board").ok).toBe(true);
    }
    expect(rt.summary!.text).toContain("Zara wins");
    expect(rt.summary!.table!.rows[0][0]).toBe("Zara");
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("AI takes immediate wins, blocks immediate threats, runs fast, and completes full matches with exact replay", () => {
    // Immediate win & block check for medium and hard
    for (const level of ["medium", "hard"]) {
      // AI (seat 1) must block seat 0's 3-in-a-row on cols 0-1-2 -> col 3
      const { rt } = start(game, 2, { games: 1, firstSeat: "south" }, 31);
      for (const [s, c] of [[0, 0], [1, 6], [0, 1], [1, 6], [0, 2]] as [number, number][]) {
        rt.submit(s, { name: "drop", payload: { col: c } }, "board");
      }
      expect(runAiMove(rt.view(0) as FourInARowView, 0, 1, level)).toBeNull(); // not seat 0's turn
      const block = runAiMove(rt.view(1) as FourInARowView, 1, 1, level);
      expect(block).toEqual({ name: "drop", payload: { col: 3 } });

      // AI (seat 1) must take immediate vertical win in col 6
      rt.submit(1, { name: "drop", payload: { col: 6 } }, "ai");
      rt.submit(0, { name: "drop", payload: { col: 4 } }, "board");
      const winMove = runAiMove(rt.view(1) as FourInARowView, 1, 2, level);
      expect(winMove).toEqual({ name: "drop", payload: { col: 6 } });
    }

    // Hard vs Easy over 6 single games: Hard wins the clear majority and finishes quickly
    let hardWins = 0;
    const t0 = performance.now();
    for (let seed = 1; seed <= 6; seed++) {
      const { rt } = start(game, 2, { games: 1, firstSeat: seed % 2 === 0 ? "south" : "north" }, seed, {}, seats(2, "ai"));
      let step = 0;
      while (!rt.over) {
        const turn = (rt.state as any).turn as number;
        const level = turn === 0 ? "hard" : "easy";
        const move = runAiMove(rt.view(turn) as FourInARowView, turn, seed * 100 + step++, level);
        expect(move).not.toBeNull();
        expect(rt.submit(turn, move!, "ai").ok).toBe(true);
      }
      if (rt.summary!.highlights.winner === 0) hardWins++;
      expect(expectReplay(game, rt)).toBe(true);
    }
    expect(hardWins).toBeGreaterThanOrEqual(5);
    expect(performance.now() - t0).toBeLessThan(4000);

    // Full 3-game AI match replays identically
    const { rt, clock } = start(game, 2, { games: 3, firstSeat: "random" }, 55, {}, seats(2, "ai"));
    let step = 0;
    while (!rt.over) {
      if ((rt.state as any).phase === "between") {
        clock.advance();
        continue;
      }
      const turn = (rt.state as any).turn as number;
      const move = runAiMove(rt.view(turn) as FourInARowView, turn, 500 + step++, "medium");
      expect(rt.submit(turn, move!, "ai").ok).toBe(true);
    }
    expect(rt.summary).not.toBeNull();
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("describes steps clearly for the Game Viewer", () => {
    const { rt } = start(game, 2, { games: 3, firstSeat: "south" }, 1);
    const before = structuredClone(rt.state);
    rt.submit(0, { name: "drop", payload: { col: 3 } }, "board");
    const after = structuredClone(rt.state);
    const desc = game.def.describe!({
      kind: "intent",
      seat: 0,
      intent: { name: "drop", payload: { col: 3 } },
      by: "board",
      accepted: true,
      events: [{ name: "dropped", data: { seat: 0, col: 3, row: ROWS - 1, game: 1, moveId: 1 } }],
      before,
      after,
      names: { 0: "Ann", 1: "Ben" },
    });
    expect(desc).not.toBeNull();
    expect(desc!.text).toContain("column 4");
    expect(desc!.columns).toMatchObject({ game: 1, col: 4, row: 1, score: "0–0" });
    expect(COLS).toBe(7);
  });
});
