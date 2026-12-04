// FreeCell's pace on the board (D-385): cards going home by themselves one after the other, a quarter second apart,
// each with its sound as it starts, and the win when the last has landed. Worked out in assets/pace.js; board.js plays it.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain browser module without type declarations
import { HOME_PACE, LANDED, SLIDE, schedule } from "../games/freecell/assets/pace.js";

const moved = { name: "moved", data: { from: 0, to: 8, n: 1, card: 40 } };
const home = (card: number) => ({ name: "home", data: { from: 0, card } });

describe("FreeCell: the pace of cards going home", () => {
  it("a quarter second apart, each starting about when the one before has landed", () => {
    expect(HOME_PACE).toBe(250);
    expect(HOME_PACE).toBeGreaterThanOrEqual(SLIDE);
    expect(LANDED).toBeGreaterThan(0);
    expect(LANDED).toBeLessThan(HOME_PACE);
  });

  it("a move alone: its tick at once, done when it has slid", () => {
    const s = schedule([moved]);
    expect(s.delays.size).toBe(0);
    expect(s.sounds).toEqual([{ at: 0, name: "fc-move" }]);
    expect(s.won).toBeNull();
    expect(s.end).toBe(SLIDE);
  });

  it("cards going home follow the move one after the other, each with its sound as it starts", () => {
    const s = schedule([moved, home(0), home(1), home(2)]);
    expect([...s.delays]).toEqual([
      [0, 250],
      [1, 500],
      [2, 750],
    ]);
    expect(s.home).toEqual([
      { at: 250, card: 0 },
      { at: 500, card: 1 },
      { at: 750, card: 2 },
    ]);
    expect(s.sounds).toEqual([
      { at: 0, name: "fc-move" },
      { at: 250, name: "fc-home" },
      { at: 500, name: "fc-home" },
      { at: 750, name: "fc-home" },
    ]);
    expect(s.end).toBe(750 + SLIDE);
    expect(s.won).toBeNull();
  });

  it("a deal that solves itself: 51 cards in turn, and the win only when the last has landed", () => {
    const cards = Array.from({ length: 51 }, (_, i) => i + 1);
    const s = schedule([moved, ...cards.map(home), { name: "won" }]);
    expect(s.home.map((h: { at: number }) => h.at)).toEqual(cards.map((_, i) => (i + 1) * HOME_PACE));
    expect(s.end).toBe(51 * HOME_PACE + SLIDE);
    expect(s.won).toBe(s.end + LANDED);
    expect(s.sounds.at(-1)).toEqual({ at: s.end + LANDED, name: "fc-won" });
    expect(s.sounds.filter((x: { name: string }) => x.name === "fc-home")).toHaveLength(51);
  });

  it("the last card put home by hand wins when it has slid", () => {
    const s = schedule([{ name: "moved", data: { from: 0, to: 12, n: 1, card: 51 } }, { name: "won" }]);
    expect(s.won).toBe(SLIDE + LANDED);
    expect(s.sounds).toEqual([
      { at: 0, name: "fc-move" },
      { at: SLIDE + LANDED, name: "fc-won" },
    ]);
  });

  it("an update without moves (a hint, undo's events, a new deal) schedules nothing", () => {
    for (const events of [[], undefined, [{ name: "hint", data: {} }], [{ name: "undone", data: { home: [3, 4] } }], [{ name: "dealt", data: { deal: 7 } }]]) {
      const s = schedule(events);
      expect(s.delays.size + s.sounds.length + s.home.length).toBe(0);
      expect(s.end).toBe(0);
      expect(s.won).toBeNull();
    }
  });
});
