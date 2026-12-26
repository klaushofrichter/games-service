import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isJoker, newDeck } from "../packages/sdk/src/cards.ts";
import { cardSet, deckOf, DESIGNS, RATIOS } from "../apps/table-host/public/shared/cards.js";

describe("the card library (D-469)", () => {
  it("makes the same decks as the rules' SDK: 52, 36, 32, 24 and 20 cards, or chosen ranks", () => {
    for (const n of [52, 36, 32, 24, 20] as const) {
      expect(deckOf(n)).toHaveLength(n);
      expect(deckOf(n)).toEqual(newDeck(n));
    }
    expect(deckOf()).toEqual(newDeck());
    expect(deckOf("A23")).toEqual(newDeck("A23"));
    expect(deckOf(32, [], 3)).toEqual(newDeck(32, [], 3));
    expect(deckOf(52, [], 2).slice(-2)).toEqual(["X1", "X2"]);
    expect(newDeck(52, [], 2).filter(isJoker)).toEqual(["X1", "X2"]);
    expect(() => deckOf(52, [], 5)).toThrow();
    for (const bad of [33, "", "1", "AA"]) expect(() => deckOf(bad as never), String(bad)).toThrow();
  });
  it("draws every card of every design, each different", () => {
    for (const d of DESIGNS) {
      const set = cardSet({ designs: [d.id], jokers: 2 }), drawn = set.cards.map((c) => set.card(c));
      expect(new Set(drawn).size).toBe(54);
      for (const m of drawn) {
        expect(m).toContain(`gtc-${d.id} `);
        for (const [, file] of m.matchAll(/\/shared\/cards\/([\w-]+\.webp)/g)) expect(existsSync(new URL(`../apps/table-host/public/shared/cards/${file}`, import.meta.url)), file).toBe(true);
      }
      expect(set.card("X1")).toMatch(/aria-label="joker".*gtc-jk/);
      expect(set.card("X2")).toContain('aria-label="black joker"');
      // Its page and pictures (scripts/card-pages.py).
      for (const f of [".md", ".webp", "-large.webp"]) expect(existsSync(new URL(`../docs/cards/${d.id}${f}`, import.meta.url)), d.id + f).toBe(true);
    }
  });
  it("has the four colours of tournament cards in the designs that take them (D-481)", () => {
    const set = cardSet({ designs: ["classic", "english", "berlin", "modern"], deck: 32, ratio: 1.5 });
    for (const design of ["classic", "english", "berlin"]) for (const c of ["7s", "Qd", "Ac", "Kh"]) {
      expect(set.card(c, { design, four: true })).toMatch(new RegExp(`class="gtc gtc-${design} s-${c[1]} four"`));
      expect(set.card(c, { design })).not.toContain("four");
    }
    expect(set.card("7s", { design: "modern", four: true })).toBe(set.card("7s", { design: "modern" }));
    // The English figures carry the sign of their suit: those of spades and diamonds come from another sheet.
    expect(set.card("Ks", { design: "english", four: true })).toContain("recolored");
    for (const c of ["Kh", "Jc", "7s"]) expect(set.card(c, { design: "english", four: true })).not.toContain("recolored");
    expect(existsSync(new URL("../apps/table-host/public/shared/cards/english-four.webp", import.meta.url))).toBe(true);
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
    const set = cardSet({ designs: ["classic", "travel"], deck: 32, extras: { wild: { name: "Wild card", sign: "★", mark: "<svg></svg>", ink: "#6a2c91" } }, backs: ["lattice", { id: "mine", art: "/games/x/back.webp" }], ratio: 1.5 });
    expect(set.cards).toHaveLength(33);
    expect(set.cards.at(-1)).toBe("wild");
    for (const design of ["classic", "travel"]) expect(set.card("wild", { design })).toMatch(new RegExp(`gtc-${design} s-x".*aria-label="Wild card".*--ratio:1.5;--own-ink:#6a2c91.*<svg></svg>.*★`));
    expect(set.card("back", { back: "mine" })).toContain("--art:url('/games/x/back.webp')");
    expect(set.card("back", { back: "other" })).toContain("lattice.webp");
    expect(set.backOptions().map((o) => o.value)).toEqual(["lattice", "mine"]);
    expect(cardSet({ designs: ["classic"] }).card("back")).toContain("b-classic");
    for (const bad of [[], ["none"], [{ id: "x" }]]) expect(() => cardSet({ designs: ["classic"], backs: bad })).toThrow();
    for (const taken of ["Qh", "back", "X1"]) expect(() => cardSet({ designs: ["classic"], extras: { [taken]: { name: "x" } } })).toThrow();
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
    for (const bad of ["2h", "zz", "X1", '"><img src=x onerror=alert(1)>', "toString", 7]) expect(set.card(bad)).toBe(set.card("back"));
    expect(set.card(null)).toContain("empty");
  });
  it("has only the shapes in which every picture was looked at", () => {
    for (const ratio of RATIOS) expect(cardSet({ designs: ["classic"], ratio: ratio as 1.5 }).card("Qh")).toContain("Qh"[0]);
    for (const ratio of [1, 1.3, 1.75, "1.5"]) expect(() => cardSet({ designs: ["classic"], ratio: ratio as never })).toThrow();
  });
  it("reads a game's own names of cards", () => {
    const set = cardSet({ designs: ["classic"], read: (c: string) => c[1] + c[0] });
    expect(set.card("hQ")).toContain('aria-label="queen of hearts"');
  });
});
