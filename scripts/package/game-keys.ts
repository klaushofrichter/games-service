// Private games with a game key (D-362), for the packages' starter (launch.ts): people without GitHub access get the
// private game repositories as released packages from the Game Table service. A key from the console lets this
// computer download the current bundle of each private repository the key reaches (GET /api/game-keys/bundles on the
// service), and the starter installs each one where a private repository from GitHub goes:
// <home>/repos/<owner>/<name>/games, with <name>.json saying where it came from ("via": "game-key"). A start then puts
// those games on the table like any downloaded repository's, and says they come from an installed package, not from
// GitHub as it is now.
//
// What does not depend on the service: the installed games. A key that has expired, has been revoked, or a service that
// can't be reached stops new downloads only; the games downloaded before keep working, at every start, offline too.
// Only bundles whose hash changed are downloaded again. The key is never written anywhere but in the one file the
// person asked for (--save-game-key: <home>/game-key, mode 600), and is sent only to the service, in the
// Authorization header.
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { decodeBundle, type BundleGame } from "../../packages/protocol/src/bundle.ts";

/** Where game keys download from; GAME_KEY_SERVICE_URL points a test at a service of its own. */
export const GAME_KEY_SERVICE = "https://games.skylar.technology";
/** A key as the console issues it: "gtk_" and 43 characters of base64url (D-362). */
export const GAME_KEY_RE = /^gtk_[A-Za-z0-9_-]{20,100}$/;
/** The saved key, for later starts (--save-game-key), and what the starter knows about the key's last check. */
export const KEY_FILE = "game-key";
export const KEY_STATE_FILE = "game-key.json";

/**
 * Exit codes of `download-games` and `installed-games`, for scripts and AI agents (also in --help):
 *   0 ok · 1 usage or another error · 3 the key was refused (wrong, expired or revoked; or not a game key at all) ·
 *   4 the service can't be reached (or sent a damaged package) · 5 nothing installed.
 */
export const EXIT = { ok: 0, usage: 1, refused: 3, unreachable: 4, nothing: 5 } as const;

/** One repository installed from a package: what <reposDir>/<owner>/<name>.json says (the starter's Download, and more). */
export interface InstalledPackage {
  repository: string;
  branch: string;
  commit: string;
  /** When this computer downloaded it (ISO, UTC). */
  downloaded: string;
  via: "game-key";
  /** The service it came from. */
  service: string;
  /** The bundle's hash: the same hash means the same files, so it isn't downloaded again. */
  hash: string;
  /** The repository's id on the service's list. */
  package: string;
  games: BundleGame[];
}

/** What the starter remembers about the key it used last (never the key itself): <home>/game-key.json. */
export interface KeyState {
  service: string;
  /** "gtk_AbC12": the key's start, as the console lists it. */
  keyPrefix: string;
  /** Until when the service said the key may download (ISO), from its last accepted request. */
  expiresAt: string | null;
  /** The last time the service accepted the key. */
  checked: string | null;
}

/** One bundle the service offers for a key (GET /api/game-keys/bundles). */
export interface OfferedBundle {
  id: string;
  repo: string;
  ref: string;
  source: string;
  commit: string;
  hash: string;
  bytes: number;
  fetchedAt: number;
  games: BundleGame[];
}

export interface SyncResult {
  status: "ok" | "refused" | "unreachable";
  /** One line, for people and agents alike. */
  message: string;
  expiresAt: string | null;
  /** Per offered repository: downloaded now, already up to date, or failed (with why). */
  repos: { repository: string; ref: string; commit: string; hash: string; result: "downloaded" | "unchanged" | "failed"; why?: string; games: BundleGame[] }[];
}

const iso = (t: number | Date = new Date()) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
export const serviceUrl = () => (process.env.GAME_KEY_SERVICE_URL || GAME_KEY_SERVICE).replace(/\/+$/, "");

/**
 * The key for this run, and where it came from: --game-key, then --game-key-file, then GAME_KEY, then the saved file.
 * Null when there is none. Throws (with a one-line reason) for a key file that can't be read.
 */
export async function resolveGameKey(o: { option?: string; file?: string; env?: string; home: string }): Promise<{ key: string; from: "option" | "file" | "env" | "saved" } | null> {
  if (o.option?.trim()) return { key: o.option.trim(), from: "option" };
  if (o.file) {
    let text: string;
    try {
      text = await readFile(o.file, "utf8");
    } catch (e) {
      throw new Error(`--game-key-file ${o.file} can't be read (${(e as NodeJS.ErrnoException).code ?? (e as Error).message})`);
    }
    // The first line that isn't empty or a comment: a file may say what the key is for.
    const key = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("#")) ?? "";
    if (!key) throw new Error(`--game-key-file ${o.file} holds no key`);
    return { key, from: "file" };
  }
  if (o.env?.trim()) return { key: o.env.trim(), from: "env" };
  const saved = await readFile(join(o.home, KEY_FILE), "utf8").catch(() => "");
  return saved.trim() ? { key: saved.trim(), from: "saved" } : null;
}

/** Keep the key for later starts: <home>/game-key, readable by this user only (mode 600). */
export async function saveGameKey(home: string, key: string) {
  const f = join(home, KEY_FILE);
  await mkdir(home, { recursive: true });
  await writeFile(f, key + "\n", { mode: 0o600 });
  await chmod(f, 0o600); // (an existing file keeps its mode on writeFile)
  return f;
}

/**
 * Removes every package installed with a game key (D-417): its games folder and its record, found by the records
 * themselves (<reposDir>/<owner>/<name>.json with "via": "game-key", naming that same repository), and nothing else:
 * repositories downloaded from GitHub (the public ones, private ones through a sign-in) stay. Returns those removed.
 */
export async function removeKeyPackages(reposDir: string): Promise<InstalledPackage[]> {
  const removed: InstalledPackage[] = [];
  for (const owner of await readdir(reposDir, { withFileTypes: true }).catch(() => [])) {
    if (!owner.isDirectory() || !/^[A-Za-z0-9-]+$/.test(owner.name)) continue;
    for (const f of await readdir(join(reposDir, owner.name)).catch(() => [] as string[])) {
      const name = f.slice(0, -5);
      if (!f.endsWith(".json") || !/^[A-Za-z0-9._-]+$/.test(name) || name.startsWith(".")) continue;
      let d: InstalledPackage;
      try {
        d = JSON.parse(await readFile(join(reposDir, owner.name, f), "utf8")) as InstalledPackage;
      } catch {
        continue;
      }
      if (d.via !== "game-key" || d.repository?.toLowerCase() !== `${owner.name}/${name}`.toLowerCase()) continue;
      await rm(join(reposDir, owner.name, name), { recursive: true, force: true });
      await rm(join(reposDir, owner.name, `${name}.new`), { recursive: true, force: true });
      await rm(join(reposDir, owner.name, `${name}.old`), { recursive: true, force: true });
      await rm(join(reposDir, owner.name, f), { force: true });
      removed.push(d);
    }
  }
  return removed.sort((a, b) => a.repository.localeCompare(b.repository));
}

/** Forget the saved key. What it downloaded stays installed. Returns whether there was one. */
export async function forgetGameKey(home: string) {
  const f = join(home, KEY_FILE);
  const had = existsSync(f);
  await rm(f, { force: true });
  return had;
}

export async function readKeyState(home: string): Promise<KeyState | null> {
  try {
    return JSON.parse(await readFile(join(home, KEY_STATE_FILE), "utf8")) as KeyState;
  } catch {
    return null;
  }
}

/** Every repository installed from a package under reposDir (<owner>/<name>.json with "via": "game-key" and its games/ folder). */
export async function installedPackages(reposDir: string): Promise<InstalledPackage[]> {
  const out: InstalledPackage[] = [];
  for (const owner of await readdir(reposDir, { withFileTypes: true }).catch(() => [])) {
    if (!owner.isDirectory()) continue;
    for (const f of await readdir(join(reposDir, owner.name)).catch(() => [] as string[])) {
      if (!f.endsWith(".json")) continue;
      try {
        const d = JSON.parse(await readFile(join(reposDir, owner.name, f), "utf8")) as InstalledPackage;
        await restoreSwap(join(reposDir, owner.name, f.slice(0, -5)));
        if (d.via === "game-key" && existsSync(join(reposDir, owner.name, f.slice(0, -5), "games"))) out.push(d);
      } catch {}
    }
  }
  return out.sort((a, b) => a.repository.localeCompare(b.repository));
}

/** TLS errors that mean this computer's clock is wrong more often than the server's certificate (D-417). */
export const CLOCK_ERRORS = ["CERT_NOT_YET_VALID", "CERT_HAS_EXPIRED"];
/** What a certificate time error says (D-417): most likely this computer's clock, not the service. */
export const clockWrong = (code: string, now = new Date()) =>
  `this computer's clock seems wrong (it says ${now.toISOString().replace(/\.\d+Z$/, "Z")} UTC), so the service's certificate looks ${code === "CERT_NOT_YET_VALID" ? "not yet valid" : "expired"} (${code}); set the clock, or let it set itself from the internet, and try again`;

class Refused extends Error {}
class Unreachable extends Error {}

/** A request to the service with the key. 401 → Refused; no answer, a time-out, 429 or 5xx → Unreachable. */
async function ask(url: string, key: string, timeoutMs: number): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { headers: { authorization: `Bearer ${key}`, "user-agent": "game-table-launcher" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const cause = (e as { cause?: { code?: string; message?: string; errors?: { code?: string }[] } }).cause;
    const c = cause?.code ?? cause?.errors?.[0]?.code ?? cause?.message;
    if (c && CLOCK_ERRORS.includes(c)) throw new Unreachable(clockWrong(c));
    throw new Unreachable((e as Error).name === "TimeoutError" ? "no answer in time" : c ? `no answer (${c})` : (e as Error).message);
  }
  if (r.status === 401) throw new Refused("refused");
  if (r.status === 429) throw new Unreachable("the service asks to wait a minute (too many requests)");
  if (!r.ok && r.status !== 404) throw new Unreachable(`the service answered ${r.status}`);
  return r;
}

/**
 * Which offered bundle each repository gets: one per repository. The service may list a repository at two branches
 * (say production and main); the one on `branch` wins, else the first listed.
 */
export function pickBundles(offered: OfferedBundle[], branch: string): OfferedBundle[] {
  const by = new Map<string, OfferedBundle>();
  for (const b of offered) {
    const k = b.repo.toLowerCase();
    const had = by.get(k);
    if (!had || (had.ref !== branch && b.ref === branch)) by.set(k, b);
  }
  return [...by.values()].sort((a, b) => a.repo.localeCompare(b.repo));
}

/**
 * Put a staged folder in place of `dir` (D-368). The old folder is moved aside in one rename and deleted afterwards,
 * never deleted in place: a deletion that stops half way (a file another program holds open on Windows, a crash) left
 * a half-deleted games folder that the next start took for the installed one. If moving it aside fails, nothing has
 * changed; if the new one can't take its place (a virus scanner on Windows holds one of its files), the old one comes
 * back (D-483), and after a crash between the two renames `restoreSwap` brings it back at the next start.
 */
export async function swapIn(staging: string, dir: string) {
  const old = `${dir}.old`;
  await restoreSwap(dir);
  await rm(old, { recursive: true, force: true });
  if (existsSync(dir)) await rename(dir, old);
  try {
    await rename(staging, dir);
  } catch (e) {
    await restoreSwap(dir);
    throw e;
  }
  await rm(old, { recursive: true, force: true }).catch(() => {}); // a held file: it goes at the next install
}

/** The folder moved aside comes back where nothing took its place (D-483). */
export async function restoreSwap(dir: string) {
  if (!existsSync(dir) && existsSync(`${dir}.old`)) await rename(`${dir}.old`, dir).catch(() => {});
}

/** Unpack one bundle into <reposDir>/<owner>/<name>/games (through a staging folder) and write its <name>.json. */
async function install(reposDir: string, b: OfferedBundle, payload: Buffer, service: string): Promise<InstalledPackage> {
  const bundle = decodeBundle(payload, b.hash); // the hash checked again, every path checked (games/ only, no "..")
  const [owner, name] = b.repo.split("/");
  if (!/^[A-Za-z0-9-]+$/.test(owner ?? "") || !/^[A-Za-z0-9._-]+$/.test(name ?? "") || name.startsWith(".")) throw new Error(`unexpected repository name ${b.repo}`);
  const dir = join(reposDir, owner, name);
  const staging = `${dir}.new`;
  await rm(staging, { recursive: true, force: true });
  for (const [path, data] of Object.entries(bundle.files)) {
    const out = join(staging, ...path.split("/"));
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, data);
  }
  if (!existsSync(join(staging, "games"))) throw new Error("the package has no games");
  await swapIn(staging, dir);
  const info: InstalledPackage = { repository: b.repo, branch: b.ref, commit: b.commit, downloaded: iso(), via: "game-key", service, hash: b.hash, package: b.id, games: b.games };
  await writeFile(join(reposDir, owner, `${name}.json`), JSON.stringify(info, null, 2) + "\n");
  return info;
}

/**
 * Download what the key reaches and has changed since the last time. Never deletes what is installed: a refused key,
 * an unreachable service or a package that fails leaves the games from before as they are.
 */
export async function syncGameKey(o: { key: string; home: string; reposDir: string; branch: string; service?: string }): Promise<SyncResult> {
  const service = o.service ?? serviceUrl();
  const before = await readKeyState(o.home);
  const prefix = o.key.slice(0, 9);
  const known = before?.keyPrefix === prefix ? before.expiresAt : null;
  const expiredNote = known && Date.parse(known) <= Date.now() ? `: it expired on ${known.slice(0, 10)}` : " (wrong, expired or revoked)";
  if (!GAME_KEY_RE.test(o.key)) return { status: "refused", message: "This is not a game key: a game key starts with gtk_ and is about 47 characters long.", expiresAt: null, repos: [] };
  let list: { key: { expiresAt: number }; bundles: OfferedBundle[] };
  try {
    const r = await ask(`${service}/api/game-keys/bundles`, o.key, 30_000);
    list = (await r.json()) as typeof list;
    if (!Array.isArray(list?.bundles)) throw new Unreachable("the service's answer is not a list of packages");
  } catch (e) {
    if (e instanceof Refused) return { status: "refused", message: `The service did not accept the game key ${prefix}…${expiredNote}. No downloads; the games installed before keep working.`, expiresAt: known, repos: [] };
    return { status: "unreachable", message: `The Game Table service (${service}) can't be reached: ${(e as Error).message}. No downloads; the games installed before keep working.`, expiresAt: known, repos: [] };
  }
  const expiresAt = iso(list.key.expiresAt);
  const state: KeyState = { service, keyPrefix: prefix, expiresAt, checked: iso() };
  await mkdir(o.home, { recursive: true });
  await writeFile(join(o.home, KEY_STATE_FILE), JSON.stringify(state, null, 2) + "\n");
  const have = new Map((await installedPackages(o.reposDir)).map((p) => [p.repository.toLowerCase(), p]));
  const repos: SyncResult["repos"] = [];
  let lost: string | null = null;
  for (const b of pickBundles(list.bundles, o.branch)) {
    const entry = { repository: b.repo, ref: b.ref, commit: b.commit, hash: b.hash, games: b.games };
    if (have.get(b.repo.toLowerCase())?.hash === b.hash) {
      repos.push({ ...entry, result: "unchanged" });
      continue;
    }
    try {
      const r = await ask(`${service}/api/game-keys/bundles/${b.hash}`, o.key, 120_000);
      if (r.status === 404) throw new Error("the service has a newer package now; run again");
      await install(o.reposDir, b, Buffer.from(await r.arrayBuffer()), service);
      repos.push({ ...entry, result: "downloaded" });
    } catch (e) {
      if (e instanceof Refused) lost = `The service stopped accepting the game key ${prefix}… while downloading (revoked?).`;
      repos.push({ ...entry, result: "failed", why: e instanceof Refused ? "the key was refused" : (e as Error).message });
    }
  }
  const failed = repos.filter((r) => r.result === "failed");
  if (lost) return { status: "refused", message: `${lost} The games installed before keep working.`, expiresAt, repos };
  if (failed.length) return { status: "unreachable", message: `${failed.length} of ${repos.length} packages could not be downloaded (${failed.map((f) => `${f.repository}: ${f.why}`).join("; ")}). The games installed before keep working.`, expiresAt, repos };
  const n = repos.filter((r) => r.result === "downloaded").length;
  return {
    status: "ok",
    message: repos.length ? `${n ? `Downloaded ${n} of ${repos.length} packages` : `All ${repos.length} packages are up to date`}; the key may download until ${expiresAt.slice(0, 10)}.` : `The key reaches no package now; it may download until ${expiresAt.slice(0, 10)}.`,
    expiresAt,
    repos,
  };
}

/** The exit code for a download (EXIT), given what is installed afterwards. */
export function downloadExit(r: SyncResult, installed: number): number {
  if (r.status === "refused") return EXIT.refused;
  if (r.status === "unreachable") return EXIT.unreachable;
  return installed ? EXIT.ok : EXIT.nothing;
}
