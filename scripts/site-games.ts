#!/usr/bin/env node
// The games' pages on the website (D-344): what each page takes from its game, rendered here and committed, because
// the game service that serves the website has no game folders. For each public game: its rules for players
// (how-to-play.md, rendered by the phones' own renderer, apps/table-host/public/shared/markdown.js, as the Rules sheet
// shows them) with the pictures they use, and the score card from its manifest (players, AI players and their options,
// the settings the table remembers, the data it keeps on the table). Written to apps/cloud/public/site-games/<id>.json;
// the pictures of the rules to apps/cloud/public/site/rules/<id>/.
//
//   node scripts/site-games.ts --extra ../extra-games --minor ../minor-games --synth ../synth-game --ge150 ../ge150pro-game --smartbox ../smartbox-game
//   node scripts/site-games.ts --extra ../extra-games skat      # only some games
//   node scripts/site-games.ts --list                           # the public games as JSON: id, from, repo
//
// The built-in games come from games/ here; tests/site-games.test.ts fails when their copy is stale. The others come
// from checkouts of their repositories (best on main, as tables get them): run this after a change to a game's
// manifest or how-to-play.md there, and commit what it writes. It also checks that the files and folders the page's
// points for developers link to (GAME_PAGES' `dev`, D-351) are in that checkout.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderRules } from "../apps/table-host/public/shared/markdown.js";
import { GAME_PAGES, SOURCE, type SiteGameData } from "../apps/cloud/src/site-games.ts";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SITE_GAMES_DIR = join(REPO, "apps/cloud/public/site-games");
const RULES_PICTURES = join(REPO, "apps/cloud/public/site/rules");

/** The points for developers' links (D-351) that are not in the repository at `root`: paths there, or folders not ending in "/". */
export async function missingDevLinks(id: string, root: string): Promise<string[]> {
  const missing: string[] = [];
  for (const p of GAME_PAGES.find((g) => g.id === id)?.dev ?? []) {
    for (const link of p.links) {
      if (link.startsWith("#")) continue;
      const s = await stat(join(root, link)).catch(() => null);
      if (!s || s.isDirectory() !== link.endsWith("/")) missing.push(link);
    }
  }
  return missing;
}

/** The public games and where each comes from: the website's own list (GAME_PAGES), with each source's repository. */
export const PUBLIC_GAMES = GAME_PAGES.map(({ id, from }) => ({ id, from, repo: SOURCE[from].repo }));

interface ManifestSetting { key: string; label: string; type: string; random?: boolean; when?: unknown }
interface ManifestAiOption { key: string; label: string; type: string; values?: string[]; labels?: Record<string, string>; min?: number; max?: number; step?: number }
interface Manifest {
  id: string;
  name: string;
  version: string;
  players: { min: number; max: number } | number[];
  ai?: { supported: boolean; options?: ManifestAiOption[] };
  settings?: ManifestSetting[];
  storage?: boolean;
  lobby?: string;
}

/** The page data of the game in `dir` (its folder), and the pictures its rules use (relative to the folder). */
export async function siteGame(dir: string, repo: string, licence: string): Promise<{ game: SiteGameData; pictures: string[] }> {
  const m = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")) as Manifest;
  // An experiment ("lobby": "preview", D-426) is for tables started with scripts/local-table.sh only, never the website.
  if (m.lobby === "preview") throw new Error(`${m.id}: a local preview ("lobby": "preview") has no page on the website`);
  const md = await readFile(join(dir, "how-to-play.md"), "utf8");
  const rules = renderRules(md, `/site/rules/${m.id}/`) as { title: string; html: string };
  const pictures = [...rules.html.matchAll(/<img src="\/site\/rules\/[a-z0-9-]+\/([^"]+)"/g)].map((x) => x[1]!);
  const players = Array.isArray(m.players) ? { min: Math.min(...m.players), max: Math.max(...m.players) } : { min: m.players.min, max: m.players.max };
  const options = (m.ai?.supported ? (m.ai.options ?? []) : []).map((o) =>
    o.type === "enum" ? { label: o.label, values: (o.values ?? []).map((v) => o.labels?.[v] ?? v.charAt(0).toUpperCase() + v.slice(1)) } : { label: o.label, min: o.min, max: o.max, step: o.step },
  );
  return {
    game: {
      id: m.id,
      name: m.name,
      version: m.version,
      repo,
      path: `games/${m.id}`,
      licence,
      players,
      ai: { supported: !!m.ai?.supported, options },
      // A setting drawn anew for every game (a seed) is not remembered (developer guide, section 4).
      // Not a fresh random value, nor one that only refines another choice (a latitude for "by coordinates").
      settings: (m.settings ?? []).filter((s) => !s.random && !s.when).map((s) => s.label),
      storage: !!m.storage,
      rules: { title: rules.title || m.name, html: rules.html },
    },
    pictures,
  };
}

/** The licence a repository's LICENSE names on its first line ("MIT License" → "MIT"). */
export async function licenceOf(root: string): Promise<string> {
  const first = (await readFile(join(root, "LICENSE"), "utf8")).split("\n")[0]!.trim();
  return first.replace(/\s+License$/i, "");
}

export const siteGameJson = (g: SiteGameData) => JSON.stringify(g, null, 1) + "\n";

async function main(argv: string[]) {
  // The list itself, for the screenshot scripts (scripts/site-screenshots.py, scripts/site_game_pages.py).
  if (argv[0] === "--list") return console.log(JSON.stringify(PUBLIC_GAMES));
  const roots: Record<string, string> = { "built-in": REPO };
  const only: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const m = argv[i]!.match(/^--(extra|minor|synth|ge150|smartbox)$/);
    if (m) roots[m[1]!] = resolve(argv[++i]!);
    else only.push(argv[i]!);
  }
  let done = 0;
  for (const { id, repo, from } of PUBLIC_GAMES) {
    if (only.length && !only.includes(id)) continue;
    const root = roots[from];
    if (!root) {
      if (only.length) throw new Error(`${id}: give its repository's checkout with --${from}`);
      continue;
    }
    const dir = join(root, "games", id);
    const missing = await missingDevLinks(id, root);
    if (missing.length) throw new Error(`${id}: the points for developers link to what ${root} does not have: ${missing.join(", ")}`);
    const { game, pictures } = await siteGame(dir, repo, await licenceOf(root));
    let commit = "";
    try {
      commit = execFileSync("git", ["-C", root, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
    } catch {}
    await mkdir(SITE_GAMES_DIR, { recursive: true });
    await writeFile(join(SITE_GAMES_DIR, `${id}.json`), siteGameJson(game));
    await rm(join(RULES_PICTURES, id), { recursive: true, force: true });
    for (const p of pictures) {
      await mkdir(dirname(join(RULES_PICTURES, id, p)), { recursive: true });
      await copyFile(join(dir, p), join(RULES_PICTURES, id, p));
    }
    console.log(`${id} ${game.version} from ${repo}${commit ? `@${commit}` : ""}: rules, ${pictures.length} picture(s)`);
    done++;
  }
  console.log(`${done} game(s) written to apps/cloud/public/site-games/`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
