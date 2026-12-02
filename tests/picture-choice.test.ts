// The picture choice (D-373): a game's choice shown as cards in a window of their own. What the cards say and how the
// window's turn buttons point is worked out in picture-choice.js; the manifest checks what a game may give.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { manifestSchema } from "../packages/protocol/src/index.ts";
import { EDGES, isPictureChoice, picturePathOk, pictureCards, pictureFace, pictureSrc, sideways, turnButtons } from "../apps/table-host/public/board/picture-choice.js";
// @ts-expect-error plain browser module without type declarations
import { ROT } from "../apps/table-host/public/shared/board-kit.js";

const base = { id: "garden", name: "Garden", version: "1.0.0", sdk: "^0.1", players: { min: 1, max: 4 }, turnModel: "sequential", seatLayouts: [2, 4], edges: ["north", "south"] };
const garden = {
  key: "garden",
  type: "enum",
  label: "Garden",
  values: ["Random", "Rose Court", "Long Walk"],
  default: "Random",
  labels: { "Rose Court": "The Rose Court" },
  pictures: {
    "Rose Court": { image: "assets/gardens/rose-court.svg", detail: "1 bed · 8 × 8" },
    "Long Walk": { image: "assets/gardens/long-walk.svg", detail: "2 beds · 16 × 8" },
  },
};
const game = { id: "garden", version: "2026.12.02.1" };
const parses = (settings: unknown[]) => manifestSchema.safeParse({ ...base, settings }).success;

describe("the picture choice (D-373)", () => {
  it("is an enum with pictures", () => {
    expect(isPictureChoice(garden)).toBe(true);
    expect(isPictureChoice({ ...garden, pictures: undefined })).toBe(false);
    expect(isPictureChoice({ ...garden, type: "string" })).toBe(false);
    expect(isPictureChoice({ ...garden, pictures: {} })).toBe(true);
  });

  it("makes one card per value, in order: label, detail, the picture from the game's assets with its version", () => {
    expect(pictureCards(garden, "Long Walk", game)).toEqual([
      { value: "Random", label: "Random", detail: "", image: "", on: false },
      { value: "Rose Court", label: "The Rose Court", detail: "1 bed · 8 × 8", image: "/games/garden/assets/gardens/rose-court.svg?v=2026.12.02.1", on: false },
      { value: "Long Walk", label: "Long Walk", detail: "2 beds · 16 × 8", image: "/games/garden/assets/gardens/long-walk.svg?v=2026.12.02.1", on: true },
    ]);
    // Without the game (an older table's lobby), the cards have no pictures; a plain enum has no cards.
    expect(pictureCards(garden, "Random", null).every((c) => c.image === "")).toBe(true);
    expect(pictureCards({ ...garden, pictures: undefined }, "Random", game)).toEqual([]);
  });

  it("shows the chosen value on its button, or the first one for a value it doesn't know", () => {
    expect(pictureFace(garden, "Rose Court", game)?.label).toBe("The Rose Court");
    expect(pictureFace(garden, "Gone", game)?.value).toBe("Random");
  });

  it("loads pictures only from the game's assets folder", () => {
    expect(picturePathOk("assets/a/b-c_d.svg")).toBe(true);
    for (const bad of ["../x.svg", "assets/../rules.ts", "/etc/passwd", "https://example.com/a.png", "assets/a b.png", "board.js"]) {
      expect(picturePathOk(bad), bad).toBe(false);
      expect(pictureSrc(game, bad), bad).toBe("");
    }
  });

  it("has a turn button on each side, the one at the reader's side current, each pointing to the edge on its side", () => {
    expect(turnButtons("south")).toEqual([
      { pos: "bottom", edge: "south", current: true },
      { pos: "left", edge: "west", current: false },
      { pos: "top", edge: "north", current: false },
      { pos: "right", edge: "east", current: false },
    ]);
    // Turned to an edge, the window's bottom points there; its left side is the next edge clockwise, as the board kit
    // turns the screen (ROT): each side's button names the edge that side points to.
    for (const edge of EDGES) {
      const t = turnButtons(edge);
      expect(t[0]).toEqual({ pos: "bottom", edge, current: true });
      expect(new Set(t.map((b) => b.edge)).size).toBe(4);
      const left = t.find((b) => b.pos === "left")!.edge;
      const rot = ROT as Record<string, number>;
      expect((((rot[left] - rot[edge]) % 360) + 360) % 360).toBe(90);
    }
    expect(EDGES.map(sideways)).toEqual([false, true, false, true]);
  });

  it("is checked in the manifest: an enum, naming its own values, with pictures in assets/", () => {
    expect(parses([garden])).toBe(true);
    expect(parses([{ ...garden, pictures: {} }])).toBe(true);
    expect(parses([{ ...garden, type: "string" }])).toBe(false);
    expect(parses([{ ...garden, pictures: { Elsewhere: { detail: "?" } } }])).toBe(false);
    expect(parses([{ ...garden, pictures: { "Rose Court": { image: "../secret.svg" } } }])).toBe(false);
    expect(parses([{ ...garden, pictures: { "Rose Court": { image: "assets/../rules.ts" } } }])).toBe(false);
    expect(parses([{ ...garden, pictures: { "Rose Court": { detail: "x".repeat(81) } } }])).toBe(false);
    // AI options take the same field, with the same checks.
    expect(manifestSchema.safeParse({ ...base, ai: { supported: true, options: [{ ...garden, pictures: { Elsewhere: {} } }] } }).success).toBe(false);
    // The parsed manifest keeps it, for the board.
    expect(manifestSchema.parse({ ...base, settings: [garden] }).settings[0].pictures).toEqual(garden.pictures);
  });

  it("the test game Orchard is a valid manifest whose pictures are there", () => {
    const dir = join(import.meta.dirname, "fixtures", "picture-choice", "orchard");
    const m = manifestSchema.parse(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")));
    const orchard = m.settings.find((s) => s.key === "orchard")!;
    expect(isPictureChoice(orchard)).toBe(true);
    expect(orchard.values!.length).toBe(20);
    for (const [v, p] of Object.entries(orchard.pictures!)) if (p.image) expect(existsSync(join(dir, p.image)), v).toBe(true);
  });
});
