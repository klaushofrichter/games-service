// Loads installed game packages from a directory: <dir>/<id>/manifest.json + rules.ts|rules.js
import { readdir, readFile, stat } from "node:fs/promises";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { manifestSchema, posterSchema, type Manifest } from "../../../packages/protocol/src/index.ts";
import type { GameDefinition } from "../../../packages/sdk/src/index.ts";

export interface InstalledGame {
  manifest: Manifest;
  def: GameDefinition<any>;
  dir: string;
  /** The rules module (rules.ts or rules.js); an AI in a worker thread loads it there (D-112). */
  rulesFile?: string;
  /** Where an extra game came from (D-097): "owner/name@ref", its commit and bundle hash. Absent for built-in games. */
  source?: { repo: string; commit: string; hash: string };
  /**
   * The repository a game that isn't built in comes from, for the lobby (D-287): "owner/name" or a checkout's folder
   * name, and whether it is private (unknown for a checkout). From the service's bundle, the packages' starter
   * (`.sources.json` beside the games) or the checkout it was loaded from. `branch` and `commit` (short) when known,
   * and `via`: "service" for a bundle from the Game Table service, "download" for the packages' starter (D-289),
   * "package" for a package the starter installed with a game key (D-362).
   */
  from?: { repo: string; private?: boolean; branch?: string; commit?: string; via?: "service" | "download" | "package" };
  /** The game ships rules for players: how-to-play.md in its folder (D-099). */
  howToPlay?: boolean;
}

/** The rules file a game may ship (D-099): Markdown, with images from the game's assets/ folder. */
export const HOW_TO_PLAY = "how-to-play.md";

/**
 * Games outside this repository import the SDK by name: `@game-table/sdk` (and `@game-table/sdk/cards`), never by a
 * relative path into games-service. This hook points those names at this host's own SDK, so a game repository needs
 * no copy of it. Registered once per process; built-in games may use either form.
 */
const SDK_DIR = fileURLToPath(new URL("../../../packages/sdk/src/", import.meta.url));
const SDK_SPECIFIERS: Record<string, string> = {
  "@game-table/sdk": join(SDK_DIR, "index.ts"),
  "@game-table/sdk/cards": join(SDK_DIR, "cards.ts"),
};
let hooked = false;
/** Also called by the AI worker thread (D-112): hooks registered with registerHooks apply to their own thread only. */
export function registerSdkHook() {
  if (hooked) return;
  hooked = true;
  registerHooks({
    resolve(specifier, context, next) {
      const file = SDK_SPECIFIERS[specifier];
      return file ? { url: pathToFileURL(file).href, shortCircuit: true } : next(specifier, context);
    },
  });
}

/** A poster (D-509) keeps only pictures that are there; what is wrong with it is said in the log and never stops the game. */
async function checkPoster(id: string, dir: string, manifest: Manifest, given: unknown) {
  if (given !== undefined && !manifest.poster) {
    const why = posterSchema.safeParse(given).error?.issues.map((i) => `${["poster", ...i.path].join(".")}: ${i.message}`).join("; ");
    return void console.error(`[games] ${id}: the lobby makes its own poster (${why})`);
  }
  for (const part of ["wide", "square", "card"] as const) {
    const file = manifest.poster?.[part];
    if (!file || (await stat(join(dir, file)).then((s) => s.isFile(), () => false))) continue;
    console.error(`[games] ${id}: poster.${part}: ${file} is not there; the lobby does without it`);
    delete manifest.poster![part];
  }
}

export async function loadGames(dir: string, source?: InstalledGame["source"]): Promise<Map<string, InstalledGame>> {
  registerSdkHook();
  const games = new Map<string, InstalledGame>();
  // Where the packages' starter got each game (D-287): { "<game id>": { "repo": "owner/name", "private": true } }.
  const fromFile = await readFile(join(dir, ".sources.json"), "utf8").then((t) => JSON.parse(t) as Record<string, unknown>, () => ({}) as Record<string, unknown>);
  // Every folder at once; the games go in by folder name, so the order never depends on which loads first.
  const loadOne = async (entry: string): Promise<InstalledGame | null> => {
    const gameDir = join(dir, entry);
    if (entry.startsWith(".") || !(await stat(gameDir)).isDirectory()) return null;
    try {
      const raw = JSON.parse(await readFile(join(gameDir, "manifest.json"), "utf8"));
      const manifest = manifestSchema.parse(raw);
      // The folder name is the id: two packages can't claim the same game, whatever order the disk lists them in.
      if (manifest.id !== entry) throw new Error(`manifest id "${manifest.id}" must match the folder name`);
      await checkPoster(entry, gameDir, manifest, raw.poster);
      const files = await readdir(gameDir);
      const rulesFile = files.find((f) => f === "rules.ts" || f === "rules.js");
      if (!rulesFile) throw new Error("no rules.ts or rules.js");
      // Phase 1a: rules run in-process. Phase 1 later: isolated worker sandbox (see architecture doc).
      const mod = await import(pathToFileURL(join(gameDir, rulesFile)).href);
      if (!mod.default || typeof mod.default.setup !== "function") throw new Error("rules must export default defineGame({...})");
      const howToPlay = files.includes(HOW_TO_PLAY);
      const f = fromFile[manifest.id] as { repo?: unknown; private?: unknown; branch?: unknown; commit?: unknown; via?: unknown } | undefined;
      const branch = typeof f?.branch === "string" && f.branch.length <= 200 ? f.branch : "";
      const commit = typeof f?.commit === "string" && /^[0-9a-f]{4,64}$/.test(f.commit) ? f.commit : "";
      const from: InstalledGame["from"] = f && typeof f.repo === "string" && f.repo
        ? { repo: f.repo, ...(typeof f.private === "boolean" ? { private: f.private } : {}), ...(branch ? { branch } : {}), ...(commit ? { commit: commit.slice(0, 7) } : {}), via: f.via === "package" ? "package" : "download" }
        : undefined;
      return { manifest, def: mod.default, dir: gameDir, rulesFile: join(gameDir, rulesFile), howToPlay, ...(source ? { source } : {}), ...(from ? { from } : {}) };
    } catch (err) {
      console.error(`[games] skipping ${entry}: ${(err as Error).message}`);
      return null;
    }
  };
  const entries = (await readdir(dir)).sort();
  for (const g of await Promise.all(entries.map(loadOne))) if (g) games.set(g.manifest.id, g);
  return games;
}

/** The log field naming where an extra game's code came from; nothing for built-in games. */
export function sourceMeta(g: InstalledGame): { gameSource?: string } {
  return g.source ? { gameSource: `${g.source.repo} ${g.source.commit} (bundle ${g.source.hash.slice(0, 12)})` } : {};
}

/** Does a setting apply with the values of the others (D-245, `when`)? */
export const settingApplies = (s: Manifest["settings"][number], values: Record<string, unknown>) =>
  !s.when || Object.entries(s.when).every(([k, want]) => ([] as unknown[]).concat(want).map(String).includes(String(values[k])));

export function settingsWithDefaults(manifest: Manifest, given: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const s of manifest.settings) {
    let v = given[s.key] ?? s.default;
    // Refusals name the setting as players see it (its label), not its key (D-146).
    const name = s.label ?? `setting ${s.key}`;
    if (s.type === "int" || s.type === "number") {
      let n = Number(v);
      if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
      if (s.type === "int") n = Math.round(n);
      if (s.min !== undefined && n < s.min) throw new Error(`${name} must be ${s.min} or more`);
      if (s.max !== undefined && n > s.max) throw new Error(`${name} must be ${s.max} or less`);
      v = n;
    } else if (s.type === "enum" && s.values && !s.values.includes(String(v))) {
      throw new Error(`${name} must be one of ${s.values.join(", ")}`);
    }
    out[s.key] = v;
  }
  // A setting that doesn't apply with the others' values keeps its default (D-245).
  for (const s of manifest.settings) {
    if (!settingApplies(s, out)) out[s.key] = s.default;
  }
  return out;
}
