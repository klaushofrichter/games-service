// Card Sling (D-189, D-439): a card lands left or right of the pile as it was aimed, and a card dragged back from the
// pile replaces one of the hand.
import { beforeAll, describe, expect, it } from "vitest";
import { expectReplay, loadGame, start } from "./harness.ts";
import { aimOf } from "../games/card-sling/rules.ts";

let game: Awaited<ReturnType<typeof loadGame>>;
beforeAll(async () => {
  game = await loadGame("card-sling");
});

describe("Card Sling: aim", () => {
  it("reads the aim from the payload: absent is the middle, numbers are clamped and rounded, the rest refused", () => {
    expect(aimOf({ id: 1 })).toBe(0);
    expect(aimOf(null)).toBe(0);
    expect(aimOf({ aim: null })).toBe(0);
    expect(aimOf({ aim: -0.4 })).toBe(-0.4);
    expect(aimOf({ aim: 0.123456 })).toBe(0.12);
    expect(aimOf({ aim: 7 })).toBe(1);
    expect(aimOf({ aim: -3 })).toBe(-1);
    expect(aimOf({ aim: -0.001 })).toBe(0);
    for (const bad of ["0.5", NaN, Infinity, true, {}, [0.5]]) expect(aimOf({ aim: bad })).toBeNull();
  });

  it("puts the aim on the pile card, and refuses a bad one without changing anything", () => {
    const { rt, state } = start(game, 2);
    const [left, right] = state().hands[0];
    expect(rt.submit(0, { name: "play", payload: { id: left.id, aim: -0.9 } }, "human")).toEqual({ ok: true });
    expect(rt.submit(0, { name: "play", payload: { id: right.id, aim: 2 } }, "human")).toEqual({ ok: true });
    expect(state().pile.map((c: any) => c.aim)).toEqual([-0.9, 1]);
    const before = JSON.stringify(state());
    const id = state().hands[0][0].id;
    const r = rt.submit(0, { name: "play", payload: { id, aim: "left" } }, "human");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(state())).toBe(before);
    expect((game.def.boardView!(rt.state) as any).pile.at(-1).aim).toBe(1);
  });

  it("AI players aim too, within −1…1", () => {
    const { rt } = start(game, 2);
    const v = { ...(game.def.view(rt.state, 1) as any), aiTurn: true, canDraw: false };
    for (const r of [0, 0.25, 0.5, 0.999]) {
      const ctx = { random: () => r, randomInt: (a: number, b: number) => a + Math.floor(r * (b - a + 1)) } as any;
      const move = game.def.ai!(v, 1, ctx, {}) as any;
      expect(move.name).toBe("play");
      expect(move.payload.aim).toBeGreaterThanOrEqual(-1);
      expect(move.payload.aim).toBeLessThanOrEqual(1);
    }
  });
});

describe("Card Sling: drag back", () => {
  it("takes a pile card into the hand in place of a random one, which goes to the pile where the taken one lay", () => {
    const { rt, state } = start(game, 2);
    const played = state().hands[0][2];
    rt.submit(1, { name: "play", payload: { id: state().hands[1][0].id, aim: 0.5 } }, "human");
    expect(rt.submit(0, { name: "play", payload: { id: played.id, aim: -0.6 } }, "human")).toEqual({ ok: true });
    const theirs = state().pile[0];
    const hand = state().hands[0].map((c: any) => c.id);
    const before = { played: state().played, pile: state().pile.length };
    // Seat 0 takes seat 1's card back from the bottom of the pile (any card shown may be taken).
    expect(rt.submit(0, { name: "take", payload: { id: theirs.id } }, "board")).toEqual({ ok: true });
    const after = state();
    expect(after.hands[0]).toHaveLength(hand.length);
    const i = after.hands[0].findIndex((c: any) => c.id === theirs.id);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(after.hands[0][i]).toEqual({ id: theirs.id, color: theirs.color, value: theirs.value }); // a plain card again
    const gaveId = hand[i];
    expect(after.hands[0].map((c: any) => c.id)).toEqual(hand.map((id: number, k: number) => (k === i ? theirs.id : id)));
    const gave = after.pile.at(-1);
    expect(gave).toMatchObject({ id: gaveId, seat: 0, aim: theirs.aim, dx: theirs.dx, dy: theirs.dy });
    expect(after.pile.some((c: any) => c.id === theirs.id)).toBe(false);
    expect(after.pile).toHaveLength(before.pile);
    expect(after.played).toBe(before.played); // not a play
  });

  it("refuses a card that is not on the pile, and leaves the state as it was", () => {
    const { rt, state } = start(game, 2);
    const before = JSON.stringify(state());
    const r = rt.submit(0, { name: "take", payload: { id: state().hands[1][0].id } }, "board");
    expect(r).toMatchObject({ ok: false });
    expect(JSON.stringify(state())).toBe(before);
    expect(rt.submit(0, { name: "take", payload: null }, "board").ok).toBe(false);
    expect(JSON.stringify(state())).toBe(before);
  });

  it("is deterministic: a game with takes replays to the same state", () => {
    const { rt, state } = start(game, 2, { plays: 10 }, 7);
    for (let i = 0; state().played < state().plays; i++) {
      const seat = i % 2;
      if (i % 3 === 2 && state().pile.length) rt.submit(seat, { name: "take", payload: { id: state().pile[0].id } }, "board");
      else rt.submit(seat, { name: "play", payload: { id: state().hands[seat][0].id, aim: ((i % 5) - 2) / 2 } }, "human");
    }
    expect(rt.over).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  });
});
