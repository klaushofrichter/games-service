// Seats changing hands in Chess (D-159): the board exchanges who plays a seat at any moment, for a person or an AI,
// and the game only hears onSeatChanged. These tests exchange seats at the awkward moments (in the middle of a turn or
// a draw offer; right before the end; back and forth), with the longest names the table gives, and check that the AI
// that takes a seat moves at once, names follow the new player into views and summaries, the Game Viewer can describe
// every step, and the whole game replays exactly.
import { describe, expect, it } from "vitest";
import { buildMoves } from "../apps/table-host/src/moves.ts";
import type { State as ChessState } from "../games/chess/rules.ts";
import { expectReplay, loadGame, start, type Game, type GameRuntime, type SeatInfo, type VirtualClock } from "./harness.ts";

const chess = await loadGame("chess");

/** A seeded source for the AI's own random numbers. */
function rng(seed: number) {
  let x = seed;
  return () => ((x = (x * 48271) % 2147483647) / 2147483647);
}

/** Exchange a seat as the board does: another player, a person or an AI, plays it from now on. */
function exchange(rt: GameRuntime, seat: number, name: string, kind: "human" | "ai", aiOptions?: Record<string, unknown>) {
  const now = rt.seats.find((s) => s.seat === seat)!;
  const info: SeatInfo = { seat, playerId: `${kind}-${seat}-${name}`, name, kind, edge: now.edge };
  rt.seatChanged(info, aiOptions);
}

/**
 * Plays on: every AI seat is asked for a move after every step, as the table does; when none moves, the next timer
 * fires (a person who sits still is moved on by the game's turn timer). `each` runs before every step.
 */
function playOn(rt: GameRuntime, clock: VirtualClock, random: () => number, max: number, each?: (k: number) => void) {
  for (let k = 0; k < max && !rt.over; k++) {
    each?.(k);
    if (rt.over) break;
    let moved = false;
    for (const s of rt.seats) {
      if (s.kind !== "ai") continue;
      const intent = rt.aiIntent(s.seat, random);
      if (!intent) continue;
      expect(rt.submit(s.seat, intent, "ai"), `${s.name}: ${JSON.stringify(intent)}`).toEqual({ ok: true });
      moved = true;
      break;
    }
    if (!moved && !clock.advance()) throw new Error("the game is stuck: no AI move and no timer");
  }
}

/** The Game Viewer reads the whole log with the game's describe, with no step it could not describe. */
function viewerReads(game: Game, rt: GameRuntime) {
  const list = buildMoves(rt.log, game as never);
  expect(list.note).toBeUndefined();
  expect(list.described).toBe(true);
  for (const row of list.rows) {
    expect(row.flags, `line ${row.line}`).not.toContain("error");
    expect(row.details?.["describe failed"], `line ${row.line}`).toBeUndefined();
  }
  return list;
}

/** Every name in the summary's table is the seat's player now (the platform marks seats that changed hands). */
function namesAreCurrent(rt: GameRuntime) {
  const names = rt.seats.map((s) => s.name);
  for (const row of rt.summary!.table!.rows) expect(names).toContain(row[0]);
}

// The table cuts names to twelve characters, and an AI taking over a long name becomes "Alexand (AI)" (D-148, D-171).
const LONG = "Alexandra Ma";
const LONG_AI = "Alexand (AI)";

describe("Chess: seats exchanged at any moment", () => {
  const move = (rt: GameRuntime, u: string) => {
    const st = rt.state as ChessState;
    const seat = st.seats[st.fen.split(" ")[1] === "b" ? 1 : 0];
    expect(rt.submit(seat, { name: "move", payload: { uci: u } }, "human"), u).toEqual({ ok: true });
  };

  it("the side to move goes to an AI: it moves at once; then back to a person, who plays on under their name", () => {
    const { rt } = start(chess, 2, { timeControl: "5+3", whiteSeat: "south" }, 3);
    move(rt, "e2e4");
    exchange(rt, 1, "Mia (AI)", "ai", { elo: 400 });
    const intent = rt.aiIntent(1, rng(5));
    expect(intent).toMatchObject({ name: "move" });
    expect(rt.submit(1, intent!, "ai")).toEqual({ ok: true });
    exchange(rt, 1, "Cleo", "human");
    move(rt, "d2d4");
    expect(rt.view(1)).toMatchObject({ myTurn: true, color: 1, names: { 1: "Cleo" } });
    expect(rt.aiIntent(0, rng(5))).toBeNull(); // not White's turn, whoever plays it
  });

  it("a draw offered to a seat that goes to an AI is answered at once; one the leaving player made is withdrawn", () => {
    const { rt } = start(chess, 2, {}, 3);
    move(rt, "e2e4");
    move(rt, "e7e5");
    expect(rt.submit(0, { name: "offerDraw" }, "human")).toEqual({ ok: true });
    exchange(rt, 1, "Mia (AI)", "ai", { elo: 400 });
    expect((rt.state as ChessState).drawOffer).toBe(0); // the offer stands for the newcomer to answer
    const answer = rt.aiIntent(1, rng(6));
    expect(answer?.name).toMatch(/^(accept|decline)Draw$/);
    expect(rt.submit(1, answer!, "ai")).toEqual({ ok: true });
    if (rt.over) return;
    // Black offers, then Black's seat changes hands: the newcomer did not offer anything.
    exchange(rt, 1, "Ben", "human");
    move(rt, "g1f3");
    expect(rt.submit(1, { name: "offerDraw" }, "human")).toEqual({ ok: true });
    exchange(rt, 1, LONG, "human");
    expect((rt.state as ChessState).drawOffer).toBeNull();
    expect(rt.submit(0, { name: "acceptDraw" }, "human")).toMatchObject({ ok: false, reason: "There is no draw offer to accept" });
    const texts = (rt.finish("terminated", null), viewerReads(chess, rt).rows.map((r) => r.text));
    expect(texts).toContain("Takes over the seat; the draw offer is withdrawn.");
  });

  it("Black changes hands right before mating: the result and the table name the new player; the clocks went on", () => {
    const { rt } = start(chess, 2, { timeControl: "1+0" }, 3);
    for (const u of ["f2f3", "e7e5", "g2g4"]) move(rt, u);
    exchange(rt, 1, LONG, "human");
    move(rt, "d8h4");
    expect(rt.over).toBe(true);
    expect(rt.summary!.text).toBe(`${LONG} wins with black by checkmate after two moves.`);
    namesAreCurrent(rt);
    expect(expectReplay(chess, rt)).toBe(true);
  });

  it("people start, both seats go to AI players mid-game (back and forth once), and the game plays to its end and replays", () => {
    const { rt, clock } = start(chess, 2, {}, 11);
    move(rt, "d2d4");
    move(rt, "d7d5");
    exchange(rt, 0, "Rook (AI)", "ai", { elo: 400 });
    exchange(rt, 0, "Ann", "human");
    exchange(rt, 0, LONG_AI, "ai", { elo: 400 });
    exchange(rt, 1, "Pawn (AI)", "ai", { elo: 600 });
    playOn(rt, clock, rng(7), 3000);
    expect(rt.over).toBe(true);
    namesAreCurrent(rt);
    expect(expectReplay(chess, rt)).toBe(true);
    viewerReads(chess, rt);
  }, 60000);
});
