// The lobby's other look, the showcase (an experiment, off by default): what lobby-showcase.js works out without the
// page. The switch, the ribbon's arithmetic, what it reads from a game's rules for players, and a game's pictures.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CARD_GAP,
  CARD_STRIDE,
  CARD_WIDTH,
  HOUSE_PICTURES,
  PICTURES_BY_GAME,
  REST_SPEED,
  RIBBON_LEAD,
  arrowCards,
  arrowTarget,
  askedLobbyStyle,
  cardPlace,
  firstSentence,
  gamePictures,
  glide,
  glideAt,
  goesRound,
  housePictureUrl,
  lobbyStyle,
  monogram,
  moodColor,
  plainText,
  restAt,
  restStart,
  reveal,
  rulesDigest,
  tourNext,
  wallpapersFor,
  wrap,
  // @ts-expect-error plain browser module without type declarations
} from "../apps/table-host/public/board/lobby-showcase.js";
// @ts-expect-error plain browser module without type declarations
import { WALLPAPERS, wallpaperUrl } from "../apps/table-host/public/board/saver.js";

const root = join(import.meta.dirname, "..");
const BOARD = join(root, "apps/table-host/public/board");

describe("the switch", () => {
  it("is off unless asked for: the classic lobby", () => {
    expect(lobbyStyle("", null)).toBe("classic");
    expect(lobbyStyle("?in=play", "nonsense")).toBe("classic");
    expect(lobbyStyle("?lobby=other", null)).toBe("classic");
  });

  it("the address asks for a look, and what the browser kept stands without it", () => {
    expect(askedLobbyStyle("?lobby=showcase")).toBe("showcase");
    expect(askedLobbyStyle("?lobby=other")).toBeNull();
    expect(lobbyStyle("?lobby=showcase", null)).toBe("showcase");
    expect(lobbyStyle("", "showcase")).toBe("showcase");
    expect(lobbyStyle("?lobby=classic", "showcase")).toBe("classic");
  });

  it("board.js loads the showcase only when it is asked for, never on a remote board", () => {
    const board = readFileSync(join(BOARD, "board.js"), "utf8");
    expect(board).toMatch(/const showcase = REMOTE \|\| lobbyStyle\(location\.search, stored\(LOBBY_STYLE_KEY\)\) !== "showcase"\s*\? null\s*: await import\("\/board\/lobby-showcase-view\.js"\)/);
    expect(board).not.toMatch(/from "\/board\/lobby-showcase-view\.js"/); // no static import
    expect(readFileSync(join(BOARD, "index.html"), "utf8")).not.toContain("showcase");
    // every rule of its style sheet waits for the class the view sets, or names a part only the showcase draws
    const css = readFileSync(join(BOARD, "lobby-showcase.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    const selectors = [...css.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].flatMap((m) => m[1].split(",").map((s) => s.trim())).filter(Boolean);
    expect(selectors.length).toBeGreaterThan(40);
    expect(selectors.filter((s) => !/^html\.lobby-showcase |^\.(sc-|main\.showcase)/.test(s))).toEqual([]);
  });
});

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

  it("finds the table's desktop pictures of a game by their names", () => {
    expect(wallpapersFor("leeward", WALLPAPERS)).toEqual(["game-table-leeward-islands", "game-table-leeward-shoal", "game-table-leeward-living-chart"]);
    expect(wallpapersFor("lights-on", WALLPAPERS)).toEqual(["game-table-lights-on", "game-table-lights-on-stargazer"]);
    expect(wallpapersFor("chess", WALLPAPERS)).toEqual(["game-table-chess"]);
    expect(wallpapersFor("holdem", WALLPAPERS)).toEqual([]);
    expect(wallpapersFor("light", WALLPAPERS)).toEqual([]); // whole words of the name
    // a game whose name starts another's leaves that one's pictures to it
    expect(wallpapersFor("orbit", WALLPAPERS, ["orbit", "orbit-burn"])).toEqual([]);
    expect(wallpapersFor("orbit-burn", WALLPAPERS, ["orbit", "orbit-burn"])).toHaveLength(3);
    expect(wallpapersFor("ge150-pro", WALLPAPERS)).toEqual(["game-table-ge150-stage"]);
    // the pictures named for a game are the table's own
    for (const names of Object.values(PICTURES_BY_GAME) as string[][]) for (const n of names) expect(WALLPAPERS).toContain(n);
  });

  it("takes the cover first, then the desktop pictures", () => {
    const p = gamePictures(game("leeward"), { cover: "assets/cover.webp" }, WALLPAPERS, wallpaperUrl);
    expect(p.house).toBe(false);
    expect(p.pictures).toEqual(["/games/leeward/assets/cover.webp", ...["islands", "shoal", "living-chart"].map((n) => wallpaperUrl(`game-table-leeward-${n}`))]);
    expect(gamePictures(game("chess"), { cover: null }, WALLPAPERS, wallpaperUrl).pictures).toEqual([wallpaperUrl("game-table-chess")]);
    expect(gamePictures(game("chess"), undefined, WALLPAPERS, wallpaperUrl).pictures).toEqual([wallpaperUrl("game-table-chess")]); // rules not read yet
  });

  it("gives a game without pictures a house picture, the same one every time", () => {
    const p = gamePictures(game("holdem"), { cover: null }, WALLPAPERS, wallpaperUrl);
    expect(p.house).toBe(true);
    expect(p.pictures).toHaveLength(1);
    expect(HOUSE_PICTURES.map(housePictureUrl)).toContain(p.pictures[0]);
    expect(gamePictures(game("holdem"), undefined, WALLPAPERS, wallpaperUrl)).toEqual(p);
    expect(gamePictures(game("no-rules", null), { cover: "assets/cover.webp" }, WALLPAPERS, wallpaperUrl).house).toBe(true);
    // every house picture is in the repository, small enough for a table's old computer
    for (const name of HOUSE_PICTURES) expect(readFileSync(join(BOARD, "showcase", `${name}.webp`)).length).toBeLessThan(80 * 1024);
    expect(readdirSync(join(BOARD, "showcase")).sort()).toEqual(HOUSE_PICTURES.map((n: string) => `${n}.webp`).sort());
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

describe("the tour", () => {
  it("goes through the games in the lobby's order, round the end, without test games and previews", () => {
    const games = [{ id: "a" }, { id: "b", test: true }, { id: "c" }, { id: "d", lobby: "preview" }];
    expect(tourNext(0, games)).toBe(2);
    expect(tourNext(2, games)).toBe(0);
    expect(tourNext(-1, games)).toBe(0);
    expect(tourNext(0, [{ id: "a" }])).toBe(-1);
    expect(tourNext(0, [])).toBe(-1);
  });
});
