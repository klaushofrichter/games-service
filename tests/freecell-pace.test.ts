// FreeCell's pace on the board (D-385, D-387): cards going home by themselves one after the other, 125 ms apart, each
// with its sound as it starts, and the win when the last has landed; an update that moves nothing leaves a run going.
// Worked out in assets/pace.js; board.js plays it.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain browser module without type declarations
import { HOME_PACE, LANDED, SLIDE, schedule, writes } from "../games/freecell/assets/pace.js";

const moved = { name: "moved", data: { from: 0, to: 8, n: 1, card: 40 } };
const home = (card: number) => ({ name: "home", data: { from: 0, card } });

describe("FreeCell: the pace of cards going home", () => {
  it("125 ms apart (twice as fast as D-385's quarter second), each starting when the one before is about halfway", () => {
    expect(HOME_PACE).toBe(125);
    expect(HOME_PACE).toBeLessThan(SLIDE);
    expect(HOME_PACE).toBeGreaterThanOrEqual(SLIDE / 2);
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
      [0, 125],
      [1, 250],
      [2, 375],
    ]);
    expect(s.home).toEqual([
      { at: 125, card: 0 },
      { at: 250, card: 1 },
      { at: 375, card: 2 },
    ]);
    expect(s.sounds).toEqual([
      { at: 0, name: "fc-move" },
      { at: 125, name: "fc-home" },
      { at: 250, name: "fc-home" },
      { at: 375, name: "fc-home" },
    ]);
    expect(s.end).toBe(375 + SLIDE);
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

  describe("which cards an update writes (D-387)", () => {
    const at = (entries: [number, string][]) => new Map(entries);
    const run = schedule([moved, home(0), home(1), home(2), { name: "won" }]);
    // the winning update gave every card its place, the cards going home their delays
    const shown = at([
      [0, "home 0"],
      [1, "home 1"],
      [2, "home 2"],
      [40, "cell 8"],
      [41, "col 3"],
    ]);

    it("the winning move writes every card, the ones going home with their delays", () => {
      const before = at([
        [0, "col 1"],
        [1, "col 2"],
        [2, "col 2"],
        [40, "col 0"],
        [41, "col 3"],
      ]);
      const w = writes(before, shown, run.delays, true);
      expect([...w]).toEqual([
        [0, 125],
        [1, 250],
        [2, 375],
        [40, 0],
        [41, 0],
      ]);
    });

    it("the table's state right after it (the game over) moves nothing and writes nothing: the run goes on", () => {
      expect(writes(shown, new Map(shown), new Map(), false).size).toBe(0);
    });

    it("a card whose place is not known (in the hand, before the first update) is written even then", () => {
      const known = new Map(shown);
      known.delete(41);
      expect([...writes(known, shown, new Map(), false)]).toEqual([[41, 0]]);
      expect([...writes(new Map(), shown, new Map(), false).keys()]).toEqual([0, 1, 2, 40, 41]);
    });

    it("an update that moves cards (Undo, another deal) writes every card: what was still to come goes at once", () => {
      const back = new Map(shown).set(0, "col 1");
      const w = writes(shown, back, new Map(), true);
      expect(w.size).toBe(5);
      expect([...w.values()].every((d) => d === 0)).toBe(true);
    });
  });
});
