// The developer guide (D-160) stays in step with the code: every rules hook, every manifest field and every field the
// UI modules get in `info` is documented in docs/developers/game-development.md, and llms.txt points to it. Its complete
// small game (section 17) is taken out of the page and played, and the links to this repository lead somewhere.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadGames } from "../apps/table-host/src/games.ts";
import { BUNDLE_LIMITS } from "../packages/protocol/src/bundle.ts";
import { manifestSchema } from "../packages/protocol/src/index.ts";
import { createRng } from "../packages/sdk/src/index.ts";
import { expectReplay, start } from "./harness.ts";

const ROOT = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const guide = read("docs/developers/game-development.md");

describe("the developer guide (D-160)", () => {
  it("documents every hook of GameDefinition", () => {
    const sdk = read("packages/sdk/src/index.ts");
    const body = sdk.slice(sdk.indexOf("export interface GameDefinition"), sdk.indexOf("export function defineGame"));
    const hooks = [...body.matchAll(/^\s{2}(\w+)\??\(/gm)].map((m) => m[1]);
    expect(hooks).toContain("onSeatChanged");
    for (const h of hooks) expect(guide, h).toMatch(new RegExp(`\`${h}\\b`));
  });

  it("documents every manifest field", () => {
    for (const key of Object.keys(manifestSchema.shape)) expect(guide, key).toMatch(new RegExp(`\`${key}\``));
  });

  it("documents every field the board and phone modules get in info", () => {
    const fields = (file: string, fn: string) => {
      const src = read(file);
      const start = src.indexOf(`function ${fn}() {`);
      const body = src.slice(start, src.indexOf("\n}\n", start));
      return [...body.matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1]);
    };
    const board = fields("apps/table-host/public/board/board.js", "gameInfo");
    const deck = fields("apps/table-host/public/deck/deck.js", "info");
    expect(board.length).toBeGreaterThan(10);
    for (const f of [...board, ...deck, "viewEdge", "boardEdge"]) expect(guide, f).toMatch(new RegExp(`\`${f}\``));
  });

  /** The names in a source file that match `re` (its first group). */
  const names = (src: string, re: RegExp) => [...src.matchAll(re)].map((m) => m[1]);
  const between = (src: string, from: string, to: string) => {
    const start = src.indexOf(from);
    expect(start, from).toBeGreaterThanOrEqual(0);
    return src.slice(start, src.indexOf(to, start));
  };

  it("documents every field of a setting and of `ai`, and a bundle's limits", () => {
    const protocol = read("packages/protocol/src/index.ts");
    const setting = names(between(protocol, "const settingSchema = z.object({", "\n});"), /^ {2}(\w+):/gm);
    expect(setting).toContain("pictures");
    const row = guide.split("\n").find((l) => l.startsWith("| `settings` |"))!;
    for (const f of setting) expect(row, f).toMatch(new RegExp(`\\b${f}\\b`));
    const ai = names(between(protocol, "  ai: z\n", "    .default({ supported"), /^ {6}(\w+):/gm);
    expect(ai).toContain("timeoutSeconds");
    const aiRow = guide.split("\n").find((l) => l.startsWith("| `ai` |"))!;
    for (const f of ai) expect(aiRow, f).toMatch(new RegExp(`\\b${f}\\b`));
    expect(guide).toContain(`${BUNDLE_LIMITS.files} files, ${BUNDLE_LIMITS.fileBytes / 1024 / 1024} MB a file, ${BUNDLE_LIMITS.totalBytes / 1024 / 1024} MB in all`);
  });

  it("documents what the rules, the AI players and the UI modules get as ctx, and what the SDK exports", () => {
    const sdk = read("packages/sdk/src/index.ts");
    for (const f of names(between(sdk, "export interface GameContext {", "\n}"), /^ {2}(\w+)[(:]/gm)) expect(guide, f).toContain(`\`ctx.${f}`);
    const aiSection = between(guide, "## 7. AI players", "## 8.");
    for (const f of names(between(sdk, "export interface AiContext {", "\n}"), /^ {2}(\w+)[(:]/gm)) expect(aiSection, f).toMatch(new RegExp(`\\b${f}\\b`));
    const mounted = (file: string, from: string) => names(between(read(file), from, "});"), /(?:^|[{,])\s*(\w+)(?=[:,])/gm);
    const comment = (from: string) => between(guide, from, "\n}\n");
    const board = comment("// ctx: { gameId, assetUrl(path), act(");
    const deck = comment("// ctx: { gameId, seat, send(");
    for (const f of ["gameId", "assetUrl", "act", "skipTimer", "store"]) {
      expect(mounted("apps/table-host/public/board/board.js", "mod.mount(gameLayer, {"), f).toContain(f);
      expect(board, f).toMatch(new RegExp(`\\b${f}\\b`));
    }
    for (const f of names(between(read("apps/table-host/public/deck/deck.js"), "mod.mount(body, {", "\n    });"), /^ {6}(\w+)[:,]/gm)) expect(deck, f).toMatch(new RegExp(`\\b${f}\\b`));
    for (const file of ["index", "cards"]) {
      const old = ["SeatLeftEnd"]; // onSeatLeft's, which goes with it (D-355)
      for (const n of names(read(`packages/sdk/src/${file}.ts`), /^export (?:function|const|interface|type) (\w+)/gm)) if (!old.includes(n)) expect(guide, n).toContain(`\`${n}`);
    }
  });

  it("documents what the board kit and the sling export for games", () => {
    // The pages' own, and what a game has no use for: not in the guide on purpose.
    const own = ["SEAT_COLORS", "seatColor", "claimServiceWorkerPage", "openTableSocket", "QUIET_GAP_MS", "intentSender", "gameStore", "SCROLL_SLACK", "OWN_TOUCH", "noTapAfterDrag", "SLING_MS"];
    for (const file of ["board-kit", "sling"]) {
      const exported = names(read(`apps/table-host/public/shared/${file}.js`), /^export (?:async )?(?:function|const) (\w+)/gm);
      expect(exported.length).toBeGreaterThan(2);
      for (const n of exported) if (!own.includes(n)) expect(guide, `${file}.js: ${n}`).toMatch(new RegExp(`\`${n}\\b`));
    }
  });

  it("its complete small game loads, plays by its rules, keeps hands secret and replays", async () => {
    const files = [...guide.matchAll(/^`games\/high-card\/([\w.-]+)`\n\n```\w+\n([\s\S]*?)\n```$/gm)];
    expect(files.map((m) => m[1])).toEqual(["manifest.json", "rules.ts", "board.js", "deck.js", "how-to-play.md"]);
    const dir = mkdtempSync(join(tmpdir(), "guide-game-"));
    try {
      mkdirSync(join(dir, "high-card"));
      for (const [, name, text] of files) writeFileSync(join(dir, "high-card", name), text);
      const game = (await loadGames(dir)).get("high-card")!;
      expect(game, "the host loads it").toBeTruthy();
      const { rt, clock } = start(game, 3, { cards: 4 }, 7);
      const turn = () => (rt.state as { turn: number }).turn;
      const other = [0, 1, 2].find((s) => s !== turn())!;
      expect((rt.view(other) as { hand: number[] }).hand).toHaveLength(4);
      const secret = (rt.state as { hands: Record<number, number[]> }).hands[turn()];
      for (const v of [rt.view(other), rt.boardView()]) for (const c of secret) expect(JSON.stringify(v)).not.toMatch(new RegExp(`[[,]${c}[\\],]`));
      expect(rt.submit(other, { name: "play", payload: { card: 1 } }, "human").ok).toBe(false);
      expect(rt.submit(turn(), { name: "play" }, "human")).toEqual({ ok: false, reason: "That card is not in your hand" });
      clock.advance(); // the turn timer plays
      expect(rt.log.at(-1)).toMatchObject({ t: "timer", id: "turn" });
      const rng = createRng(1);
      for (let n = 0; !rt.over && n < 50; n++) expect(rt.submit(turn(), rt.aiIntent(turn(), rng)!, "ai")).toEqual({ ok: true });
      expect(rt.summary?.text).toMatch(/ with .+\.$/);
      expect(expectReplay(game, rt)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // The UI modules: valid JavaScript that imports only what the shared modules export.
    for (const [, name, text] of files.filter((m) => m[1].endsWith(".js"))) {
      expect(() => stripTypeScriptTypes(text), name).not.toThrow();
      for (const [, list, from] of text.matchAll(/^import \{([^}]+)\} from "\/shared\/([\w-]+\.js)";/gm))
        for (const n of list.split(",")) expect(read(`apps/table-host/public/shared/${from}`), n).toMatch(new RegExp(`^export (async )?(function|const) ${n.trim()}\\b`, "m"));
    }
  });

  it("links from llms.txt and the developer docs lead to files and headings that exist here", () => {
    const REPO = "https://(?:github\\.com|raw\\.githubusercontent\\.com)/klaushofrichter/games-service/(?:blob/|tree/)?main/";
    // As GitHub makes a heading's anchor: lower case, without punctuation, spaces as dashes.
    const anchors = (md: string) => names(md, /^#+ (.+)$/gm).map((h) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-"));
    let checked = 0;
    for (const doc of ["llms.txt", "docs/developers/game-development.md", "docs/architecture.md", "docs/glossary.md", "docs/cookbook.md"]) {
      const text = read(doc);
      const targets = [
        ...names(text, new RegExp(`${REPO}([^\\s)>"'\`]+)`, "g")).map((t) => ({ t, path: t })),
        ...names(text, /\]\((?!https?:)([^)\s]+)\)/g).map((t) => ({ t, path: t.startsWith("#") ? `${doc}${t}` : join(dirname(doc), t) })),
      ];
      checked += targets.length;
      for (const { t, path } of targets) {
        if (t.startsWith("assets/")) continue; // an example in the text
        const [file, anchor] = path.replace(/[.,;:]+$/, "").split("#");
        expect(existsSync(join(ROOT, file)), `${doc}: ${t}`).toBe(true);
        if (anchor) expect(anchors(read(file)), `${doc}: ${t}`).toContain(anchor);
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("llms.txt follows llmstxt.org, points to the guide and the public example repository, and names no private one", () => {
    const llms = read("llms.txt");
    expect(llms).toMatch(/^# Game Table\n\n> .+\n/);
    expect(llms).toContain("/docs/game-development.md");
    for (const t of [llms, guide]) expect(t).toContain("https://github.com/klaushofrichter/extra-games"); // public (D-161)
    for (const t of [llms, guide]) expect(t).not.toMatch(/loopy|starforge/i);
  });
});
