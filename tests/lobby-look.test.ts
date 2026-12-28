// The lobby (D-509): what lobby.js works out without the page. The ribbon's arithmetic, what it reads from a game's rules
// for players, and a game's pictures; and the posters games bring (manifest `poster`).
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadGames } from "../apps/table-host/src/games.ts";
import { manifestSchema } from "../packages/protocol/src/index.ts";
import { posterProblems } from "../scripts/check-posters.ts";
import {
  CARD_GAP,
  CARD_STRIDE,
  CARD_WIDTH,
  HOUSE_PICTURES,
  REST_SPEED,
  RIBBON_LEAD,
  arrowCards,
  arrowTarget,
  blockedNote,
  cardPlace,
  firstSentence,
  gamePictures,
  glide,
  glideAt,
  goesRound,
  housePictureUrl,
  monogram,
  moodColor,
  plainText,
  releaseSpeed,
  restAt,
  restStart,
  reveal,
  rulesDigest,
  shortNeed,
  swipeGoes,
  tourNext,
  wrap,
  // @ts-expect-error plain browser module without type declarations
} from "../apps/table-host/public/board/lobby.js";

const root = join(import.meta.dirname, "..");
const BOARD = join(root, "apps/table-host/public/board");

describe("the ribbon", () => {
  const view = 1182;

  it("goes round only when no card could be in sight twice", () => {
    expect(goesRound(0, view)).toBe(false);
    expect(goesRound(6, view)).toBe(false); // 6 × 214 = 1284: less than the view and a card
    expect(goesRound(7, view)).toBe(true);
    expect(restStart(3, view)).toBe(-(view - (3 * CARD_STRIDE - CARD_GAP)) / 2); // a short one stands in the middle
    expect(restStart(9, view)).toBe(-0); // one that is too long starts at its first card
  });

  it("keeps every card once, within one round from a card before the view", () => {
    const count = 9;
    const length = count * CARD_STRIDE;
    for (const x of [-RIBBON_LEAD, 0, 1, 213, 214, 215, 1000, length - 1, length, 3 * length + 77, -length - 5, -12345.5]) {
      const places = Array.from({ length: count }, (_, i) => cardPlace(i, count, x));
      for (const [i, at] of places.entries()) {
        expect(wrap(at - i * CARD_STRIDE, length)).toBeCloseTo(0, 6); // its own place, whole rounds on
        expect(at).toBeGreaterThanOrEqual(x - CARD_STRIDE);
        expect(at).toBeLessThan(x - CARD_STRIDE + length);
      }
      // no gap in sight: from the left edge to the right one, a card every stride
      const sorted = [...places].sort((p, q) => p - q);
      expect(sorted[0]).toBeLessThanOrEqual(x);
      expect(sorted.at(-1)! + CARD_STRIDE).toBeGreaterThanOrEqual(x + view);
      for (let k = 1; k < count; k++) expect(sorted[k] - sorted[k - 1]).toBeCloseTo(CARD_STRIDE, 6);
    }
  });

  it("after the last card comes the first again", () => {
    const count = 9;
    const x = (count - 1) * CARD_STRIDE; // the last card at the left edge
    expect(cardPlace(count - 1, count, x)).toBe(x);
    expect(cardPlace(0, count, x)).toBe(x + CARD_STRIDE);
    expect(cardPlace(0, count, -CARD_STRIDE / 2)).toBe(0); // and before the first, the last
    expect(cardPlace(count - 1, count, -CARD_STRIDE / 2)).toBe(-CARD_STRIDE);
  });

  it("brings a card into sight, clear of the arrows, and leaves one in sight alone", () => {
    expect(reveal(400, 0, view)).toBe(0);
    expect(reveal(20, 0, view)).toBe(20 - RIBBON_LEAD);
    expect(reveal(1100, 0, view)).toBe(1100 + CARD_WIDTH - view + RIBBON_LEAD);
  });

  it("runs out when let go: farther the faster, and not at all when held still", () => {
    expect(glide(0)).toEqual({ distance: 0, ms: 0 });
    expect(glide(REST_SPEED / 2).ms).toBe(0);
    const slow = glide(0.5), fast = glide(2), back = glide(-2);
    expect(fast.distance).toBeGreaterThan(slow.distance);
    expect(fast.ms).toBeGreaterThan(slow.ms);
    expect(back.distance).toBeCloseTo(-fast.distance, 6);
    expect(fast.distance).toBeLessThan(2 * 320); // never farther than its speed would carry it
    expect(glideAt(fast.distance, 0)).toBe(0);
    expect(glideAt(fast.distance, fast.ms)).toBeGreaterThan(fast.distance * 0.98);
    expect(glideAt(fast.distance, fast.ms / 4)).toBeGreaterThan(fast.distance / 4); // fast first, then slower
  });

  it("an arrow moves it by what shows, less one card, to a place where a card starts at the lead", () => {
    expect(arrowCards(view)).toBe(3);
    expect(arrowCards(300)).toBe(1);
    expect(arrowTarget(-RIBBON_LEAD, 1, view)).toBe(3 * CARD_STRIDE - RIBBON_LEAD);
    expect(arrowTarget(-RIBBON_LEAD, -1, view)).toBe(-3 * CARD_STRIDE - RIBBON_LEAD);
    expect(arrowTarget(100, 1, view)).toBe(4 * CARD_STRIDE - RIBBON_LEAD); // from between two cards: to the nearest such place
    expect(restAt(9 * CARD_STRIDE * 4 + 30, 9)).toBe(30);
    expect(restAt(-RIBBON_LEAD, 9)).toBe(-RIBBON_LEAD);
  });
});

describe("the rules for players, as the lobby reads them", () => {
  const md = `# Harbour

Sail **home** first. A game for 2 to 4 players,
played with *cards*.

![A harbour at dusk](assets/cover.webp)

## In short

- Play a card, then \`draw\` one.
- The **first** ship home wins;
  ties share the win.
- See [the site](https://example.org/x) for more.

> A tip.

## What you see

- Not in short.
![The board](assets/board.svg)
`;

  it("takes the goal, In short and the cover picture", () => {
    expect(rulesDigest(md)).toEqual({
      goal: "Sail home first.",
      inShort: ["Play a card, then draw one.", "The **first** ship home wins; ties share the win.", "See the site for more."],
      cover: "assets/cover.webp",
    });
  });

  it("does without any of them", () => {
    expect(rulesDigest("")).toEqual({ goal: "", inShort: [], cover: null });
    expect(rulesDigest("# Only a title\n\n## In short\n\nNo bullets here.\n")).toEqual({ goal: "", inShort: [], cover: null });
    expect(rulesDigest("# T\n\nOne line without an end").goal).toBe("One line without an end");
  });

  it("takes only a picture named cover, from the game's own assets", () => {
    expect(rulesDigest("![x](assets/board.svg)").cover).toBeNull();
    expect(rulesDigest("![x](assets/img/cover.jpg)").cover).toBe("assets/img/cover.jpg");
    expect(rulesDigest("![x](assets/../../secret/cover.png)").cover).toBeNull();
    expect(rulesDigest("![x](https://example.org/cover.png)").cover).toBeNull();
    expect(rulesDigest("![x](assets/recover.png)").cover).toBeNull();
  });

  it("makes plain words of Markdown, and finds a first sentence", () => {
    expect(plainText("**Draw** a `card` or *pass* ![x](assets/a.svg)")).toBe("Draw a card or pass");
    expect(plainText("**Draw** a card", { bold: true })).toBe("**Draw** a card");
    expect(firstSentence("For 2 to 4 players. Second one.")).toBe("For 2 to 4 players.");
    expect(firstSentence("Pays 3.5 to 1 here")).toBe("Pays 3.5 to 1 here");
  });

  it("reads every built-in game's rules: a goal, and In short where the game has rules", () => {
    for (const id of readdirSync(join(root, "games"))) {
      const d = rulesDigest(readFileSync(join(root, "games", id, "how-to-play.md"), "utf8"));
      expect(d.goal.length, id).toBeGreaterThan(10);
      expect(d.inShort.length, id).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("a game's pictures", () => {
  const game = (id: string, howToPlay: string | null = `/games/${id}/how-to-play.md`) => ({ id, howToPlay });

  it("takes the game's own poster, else the cover of its rules, else a house picture", () => {
    const howToPlay = "/games/duel/how-to-play.md";
    const cover = { cover: "assets/cover.webp" };
    const all = { wide: "/games/duel/w.webp", square: "/games/duel/s.webp", card: "/games/duel/c.webp" };
    expect(gamePictures({ id: "duel", howToPlay, poster: all }, cover)).toEqual({ ...all, house: false, hue: 0 });
    // A poster may have only some of it: what is missing is made from what is there.
    expect(gamePictures({ id: "duel", howToPlay, poster: { wide: "/w.webp" } }, cover)).toMatchObject({ wide: "/w.webp", square: null, card: "/w.webp" });
    expect(gamePictures({ id: "duel", howToPlay, poster: { square: "/s.webp" } }, null)).toMatchObject({ wide: "/s.webp", square: "/s.webp", card: "/s.webp", house: false });
    expect(gamePictures({ id: "duel", howToPlay, poster: { tagline: "Win." } }, cover)).toMatchObject({ wide: "/games/duel/assets/cover.webp", square: null, house: false });
    expect(gamePictures({ id: "duel", howToPlay: null }, null).house).toBe(true);
  });

  it("gives a game without pictures a house picture, the same one every time", () => {
    const p = gamePictures(game("holdem"), { cover: null });
    expect(p.house).toBe(true);
    expect(p.square).toBeNull();
    expect(HOUSE_PICTURES.map(housePictureUrl)).toContain(p.wide);
    expect(gamePictures(game("holdem"), undefined)).toEqual(p);
    expect(gamePictures(game("no-rules", null), { cover: "assets/cover.webp" }).house).toBe(true);
    // every house picture is in the repository, small enough for a table's old computer
    for (const name of HOUSE_PICTURES) expect(readFileSync(join(BOARD, "lobby", `${name}.webp`)).length).toBeLessThan(80 * 1024);
    expect(readdirSync(join(BOARD, "lobby")).sort()).toEqual(HOUSE_PICTURES.map((n: string) => `${n}.webp`).sort());
  });

  it("takes a picture's colour, turned as the picture is shown", () => {
    const px = (r: number, g: number, b: number, n = 4) => new Uint8ClampedArray(Array.from({ length: n }, () => [r, g, b, 255]).flat());
    expect(moodColor(new Uint8ClampedArray(0))).toBe("");
    expect(moodColor(px(200, 40, 40))).toMatch(/^hsl\(0 \d+% 58%\)$/);
    expect(moodColor(px(40, 40, 200))).toMatch(/^hsl\(240 \d+% 58%\)$/);
    expect(moodColor(px(200, 40, 40), 120)).toMatch(/^hsl\(120 /);
    expect(moodColor(px(200, 40, 40), -30)).toMatch(/^hsl\(330 /);
    expect(moodColor(px(90, 90, 90))).toBe("hsl(0 0% 58%)"); // grey stays grey
    // a few strong pixels in a grey picture set the colour
    expect(moodColor(new Uint8ClampedArray([...px(100, 100, 100, 12), ...px(250, 180, 20, 4)]))).toMatch(/^hsl\((3\d|4\d) /);
  });

  it("shows a game's first letters where it has no picture of its own", () => {
    expect([monogram("Hold'em"), monogram("Liar's Dice"), monogram("FM-1 Synth"), monogram("Four in a Row"), monogram("")]).toEqual(["H", "LD", "F1", "FI", ""]);
  });
});

describe("the words on the poster", () => {
  it("a need in few words: what explains it stays on the chosen game's screen", () => {
    expect(shortNeed("Needs at least one player at the table (or games without one: the board's tools button › Advanced › Developer settings)")).toBe("Needs at least one player at the table");
    expect(shortNeed("needs exactly four players, two more")).toBe("needs exactly four players, two more");
  });

  it("why a game can't be chosen, as short", () => {
    expect(blockedNote({ reasons: ["takes at most four players (8 seated)"], room: { remove: 4, ai: false, max: 4 } })).toBe("4 too many at the table");
    expect(blockedNote({ reasons: ["has no AI players; remove the AI seats"], room: { remove: 0, ai: true, max: 2 } })).toBe("Plays without AI players");
    expect(blockedNote({ reasons: ["a game is running"] })).toBe("A game is running");
  });
});

describe("the finger's speed", () => {
  it("is what it moved over the last 100 ms; held still it is none", () => {
    const samples = [{ t: 0, x: 0 }, { t: 100, x: -20 }, { t: 200, x: -60 }, { t: 300, x: -160 }];
    expect(releaseSpeed(samples, 300)).toBeCloseTo(-1);
    expect(releaseSpeed(samples, 600)).toBe(0);
    expect(releaseSpeed([{ t: 0, x: 0 }, { t: 100, x: -100 }, { t: 290, x: -104 }], 300)).toBeCloseTo(-0.04); // a twitch as it lifts (D-384)
  });
});

describe("a game's poster (manifest, D-509)", () => {
  const manifest = JSON.parse(readFileSync(join(root, "games/roulette/manifest.json"), "utf8"));
  it("is optional, and a wrong one is left out, never the game", () => {
    const { poster: _, ...bare } = manifest;
    expect(manifestSchema.parse(bare).poster).toBeUndefined();
    expect(manifestSchema.parse({ ...bare, poster: { wide: "assets/a.webp", tagline: " Win. " } }).poster).toEqual({ wide: "assets/a.webp", tagline: "Win." });
    for (const poster of [{ wide: "../rules.ts" }, { wide: "assets/../rules.webp" }, { wide: "https://x/y.webp" }, { tagline: "x".repeat(91) }, 7])
      expect(manifestSchema.parse({ ...bare, poster }).poster, JSON.stringify(poster)).toBeUndefined();
  });

  it("the games list has its pictures as addresses, without those that are not there", async () => {
    const dir = mkdtempSync(join(tmpdir(), "posters-"));
    try {
      const make = (id: string, poster?: unknown) => {
        cpSync(join(root, "games/roulette"), join(dir, id), { recursive: true, filter: (f) => !f.includes("assets") });
        writeFileSync(join(dir, id, "rules.ts"), "export default { setup: () => ({}) };\n");
        const { poster: _, ...bare } = manifest;
        writeFileSync(join(dir, id, "manifest.json"), JSON.stringify({ ...bare, id, ...(poster ? { poster } : {}) }));
      };
      make("full", { wide: "assets/w.webp", square: "assets/gone.webp", tagline: "Win." });
      mkdirSync(join(dir, "full/assets"));
      writeFileSync(join(dir, "full/assets/w.webp"), "x");
      make("none");
      make("wrong", { wide: "/etc/passwd" });
      const games = await loadGames(dir);
      expect([...games.keys()]).toEqual(["full", "none", "wrong"]);
      expect(games.get("full")!.manifest.poster).toEqual({ wide: "assets/w.webp", tagline: "Win." });
      expect(games.get("none")!.manifest.poster).toBeUndefined();
      expect(games.get("wrong")!.manifest.poster).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("the built-in games' posters are as the developer guide asks", () => {
    for (const id of readdirSync(join(root, "games"))) expect(posterProblems(join(root, "games", id)), id).toEqual([]);
    for (const id of ["holdem", "freecell", "roulette", "pachisi", "four-in-a-row"])
      expect(Object.keys(JSON.parse(readFileSync(join(root, "games", id, "manifest.json"), "utf8")).poster), id).toEqual(["wide", "square", "card", "tagline"]);
  });
});

describe("the tour", () => {
  it("goes through the games in the lobby's order, round the end, without test games and previews", () => {
    const games = [{ id: "a" }, { id: "b", test: true }, { id: "c" }, { id: "d", lobby: "preview" }];
    expect(tourNext(0, games)).toBe(2);
    expect(tourNext(2, games)).toBe(0);
    expect(tourNext(-1, games)).toBe(0);
    expect(tourNext(0, [{ id: "a" }])).toBe(-1);
    expect(tourNext(0, [])).toBe(-1);
  });
  it("a swipe on the game in view goes on after a quarter of the way, or with a flick that way (D-512)", () => {
    expect(swipeGoes(-300, 0, 1000)).toBe(true);
    expect(swipeGoes(-200, 0, 1000)).toBe(false);
    expect(swipeGoes(-60, -0.8, 1000)).toBe(true);
    expect(swipeGoes(300, -0.8, 1000)).toBe(false); // flicked back
  });
});
