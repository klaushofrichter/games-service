import { describe, expect, it } from "vitest";
import { newDeck } from "../packages/sdk/src/cards.ts";
import { cardSet, deckOf, DESIGNS } from "../apps/table-host/public/shared/cards.js";

describe("the card library (D-469)", () => {
  it("makes the same decks as the rules' SDK: 52, 36, 32, 24 and 20 cards, or chosen ranks", () => {
    for (const n of [52, 36, 32, 24, 20] as const) {
      expect(deckOf(n)).toHaveLength(n);
      expect(deckOf(n)).toEqual(newDeck(n));
    }
    expect(deckOf()).toEqual(newDeck());
    expect(deckOf("A23")).toEqual(newDeck("A23"));
    for (const bad of [33, "", "1", "AA"]) expect(() => deckOf(bad as never), String(bad)).toThrow();
  });
  it("draws every card of every design, each different", () => {
    for (const d of DESIGNS) {
      const set = cardSet({ designs: [d.id] }), drawn = set.cards.map((c) => set.card(c));
      expect(new Set(drawn).size).toBe(52);
      for (const m of drawn) expect(m).toContain(`gtc-${d.id} `);
    }
  });
  it("offers only what the game picked, its standard first", () => {
    const set = cardSet({ designs: ["travel", "classic"] });
    expect(set.options().map((o) => o.value)).toEqual(["travel", "classic"]);
    expect([set.design("classic"), set.design("sky"), set.design(undefined)]).toEqual(["classic", "travel", "travel"]);
    expect(set.card("Qh", { design: "sky" })).toContain("gtc-travel ");
    expect(() => cardSet({ designs: [] })).toThrow();
    expect(() => cardSet({ designs: ["nonsense"] })).toThrow();
  });
  it("takes a game's own cards and backs, in the design's frame", () => {
    const set = cardSet({ designs: ["classic", "travel"], deck: 32, extras: { joker: { name: "Joker", sign: "★", mark: "<svg></svg>", ink: "#6a2c91" } }, backs: ["lattice", { id: "mine", art: "/games/x/back.webp" }], ratio: 1.5 });
    expect(set.cards).toHaveLength(33);
    expect(set.cards.at(-1)).toBe("joker");
    for (const design of ["classic", "travel"]) expect(set.card("joker", { design })).toMatch(new RegExp(`gtc-${design} s-x".*aria-label="Joker".*--ratio:1.5;--own-ink:#6a2c91.*<svg></svg>.*★`));
    expect(set.card("back", { back: "mine" })).toContain("--art:url('/games/x/back.webp')");
    expect(set.card("back", { back: "other" })).toContain("lattice.webp");
    expect(set.backOptions().map((o) => o.value)).toEqual(["lattice", "mine"]);
    expect(cardSet({ designs: ["classic"] }).card("back")).toContain("b-classic");
    for (const bad of [[], ["none"], [{ id: "x" }]]) expect(() => cardSet({ designs: ["classic"], backs: bad })).toThrow();
    for (const taken of ["Qh", "back"]) expect(() => cardSet({ designs: ["classic"], extras: { [taken]: { name: "x" } } })).toThrow();
  });
  it("leaves out ranks or single cards, as the SDK does, and gives usual cards another look", () => {
    expect(deckOf(52, ["2", "3"])).toHaveLength(44);
    expect(deckOf(32, ["7", "Qs"])).toEqual(newDeck(32, ["7", "Qs"]));
    expect(() => deckOf(52, ["1"])).toThrow();
    const set = cardSet({ designs: ["classic"], without: ["2"], replace: { Qh: { art: "/games/x/anna.webp" }, As: { face: "/games/x/ace.webp", name: "The big ace" } } });
    expect(set.cards).toHaveLength(48);
    expect(set.card("2h")).toBe(set.card("back"));
    expect(set.card("Qh")).toMatch(/s-h".*queen of hearts.*anna\.webp.*>Q<svg/);
    expect(set.card("As")).toMatch(/gtc whole.*The big ace.*ace\.webp/);
    for (const x of ["2h", "joker"]) expect(() => cardSet({ designs: ["classic"], without: ["2"], replace: { [x]: {} } })).toThrow();
  });
  it("draws anything that is not one of the game's cards as a back, and nothing as an empty place", () => {
    const set = cardSet({ designs: ["classic"], deck: 32 });
    for (const bad of ["2h", "zz", '"><img src=x onerror=alert(1)>', "toString", 7]) expect(set.card(bad)).toBe(set.card("back"));
    expect(set.card(null)).toContain("empty");
  });
  it("reads a game's own names of cards", () => {
    const set = cardSet({ designs: ["classic"], read: (c: string) => c[1] + c[0] });
    expect(set.card("hQ")).toContain('aria-label="queen of hearts"');
  });
});
