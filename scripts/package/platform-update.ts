// The platform of an installed package updates itself (D-502). A package or a USB stick carries the platform it was built
// with (the table host, the SDK, the built-in games, this starter); until now only the game repositories were brought up
// to date at a start. Now every release of games-service to production publishes its platform as one file (the release
// "table-platform", .github/workflows/table-platform.yml), and the package's starter
//   1. asks for its description, and downloads it when it is newer than what this computer has (checksum checked),
//   2. unpacks it beside the table's data: <home>/platform/<commit>/,
//   3. hands the start over to the starter in it, which does everything from there on.
// The package's own platform stays as it is and is the way back: a downloaded one that ends before its table answers is
// not used for this start, and not again after three such starts, until there is a newer one.
// What it can't bring: Node.js and the package's own start file, and on the USB stick the system round the table.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, statfs, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { readTarGz } from "../../packages/protocol/src/bundle.ts";

export const PLATFORM_FORMAT = "game-table-platform/1";
/** What a package's starter can hand over to. A platform that needs more says a higher number, and asks for a new package. */
export const STARTER = 1;
export const PLATFORM_URL = "https://github.com/klaushofrichter/games-service/releases/download/table-platform";
/** Starts that ended before the table answered, until a platform is given up. */
const TRIES = 3;
const LIMIT = { download: 150 * 1024 * 1024, unpacked: 600 * 1024 * 1024 };

/** game-table-platform.json: what is published. */
export interface PlatformInfo {
  format: string;
  version: string;
  commit: string;
  commitDate: string;
  /** The Node.js major version it needs, and the starter (STARTER). */
  node: number;
  starter: number;
  file: string;
  size: number;
  sha256: string;
}
/** <home>/platform/state.json */
interface State {
  /** The platforms to use, the newest first: the last one that worked stays until its follower has. */
  use: { commit: string; commitDate: string; version: string; tries: number; ok: boolean }[];
  /** Given up. */
  bad: string[];
}
export interface Own { commit: string; commitDate: string }
export interface Say { say: (text: string) => void; note: (text: string) => void }

const COMMIT = /^[0-9a-f]{40}$/;
const stateFile = (home: string) => join(home, "platform", "state.json");
const newer = (a: Own, b: Own) => a.commit !== b.commit && Date.parse(a.commitDate) > Date.parse(b.commitDate);

async function readState(home: string): Promise<State> {
  try {
    const s = JSON.parse(await readFile(stateFile(home), "utf8")) as State;
    const use = (Array.isArray(s.use) ? s.use : []).filter((u) => COMMIT.test(u?.commit) && Number.isFinite(Date.parse(u.commitDate)) && existsSync(starterOf(home, u.commit)));
    return { use, bad: Array.isArray(s.bad) ? s.bad.filter((c) => COMMIT.test(c)) : [] };
  } catch {
    return { use: [], bad: [] };
  }
}
async function writeState(home: string, s: State) {
  await mkdir(join(home, "platform"), { recursive: true });
  await writeFile(`${stateFile(home)}.new`, JSON.stringify(s, null, 2) + "\n");
  await rename(`${stateFile(home)}.new`, stateFile(home));
}
export const platformDir = (home: string, commit: string) => join(home, "platform", commit);
const starterOf = (home: string, commit: string) => join(platformDir(home, commit), "scripts", "package", "launch.ts");

/** Everything in <home>/platform that no start will use. */
async function tidy(home: string, s: State) {
  const keep = new Set(["state.json", ...s.use.map((u) => u.commit)]);
  for (const f of await readdir(join(home, "platform")).catch(() => [])) if (!keep.has(f)) await rm(join(home, "platform", f), { recursive: true, force: true }).catch(() => {});
}

/** The published description, checked; throws with the reason. */
export function checkInfo(j: unknown): PlatformInfo {
  const i = j as PlatformInfo;
  if (!i || i.format !== PLATFORM_FORMAT) throw new Error("an unknown format");
  if (!COMMIT.test(i.commit) || !Number.isFinite(Date.parse(i.commitDate)) || !/^[0-9a-f]{64}$/.test(i.sha256) || !/^game-table-platform-[0-9a-f]{40}\.tar\.gz$/.test(i.file) || !Number.isInteger(i.node) || !Number.isInteger(i.starter) || !(i.size > 0 && i.size <= LIMIT.download)) throw new Error("a damaged description");
  return i;
}

async function unpack(home: string, info: PlatformInfo, gz: Buffer) {
  if (gz.length !== info.size || createHash("sha256").update(gz).digest("hex") !== info.sha256) throw new Error("its checksum doesn't match");
  const dir = platformDir(home, info.commit), staging = `${dir}.new`;
  await rm(staging, { recursive: true, force: true });
  try {
    for (const [path, data] of readTarGz(gz, LIMIT.unpacked)) {
      const parts = path.replace(/^\.\//, "").split("/");
      if (parts.some((p) => p === "" || p === "." || p === ".." || /[\\:\0]/.test(p))) throw new Error(`an unsafe path (${path})`);
      const out = join(staging, ...parts);
      await mkdir(dirname(out), { recursive: true });
      await writeFile(out, data);
    }
    for (const f of ["scripts/package/launch.ts", "apps/table-host/src/main.ts", "MANIFEST.json", "VERSION"]) if (!existsSync(join(staging, f))) throw new Error(`${f} is missing`);
    // On the medium before it counts: a USB stick may be pulled out at any moment.
    if (process.platform === "linux") spawnSync("sync", ["-f", staging], { stdio: "ignore", timeout: 60_000 });
    await rm(dir, { recursive: true, force: true });
    await rename(staging, dir);
  } catch (e) {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
}

/**
 * The platforms to try at this start, the newest first, all newer than the package's own (`own`); downloads the published
 * one before if there is a newer one. Never throws: without the internet, or with a download that fails, it is what is here.
 */
export async function platforms(o: { home: string; own: Own; download: boolean; url?: string } & Say): Promise<{ commit: string; version: string }[]> {
  const s = await readState(o.home);
  s.use = s.use.filter((u) => newer(u, o.own)); // a newer package was installed meanwhile
  if (o.download) {
    try {
      const url = (o.url ?? PLATFORM_URL).replace(/\/$/, "");
      const r = await fetch(`${url}/game-table-platform.json`, { headers: { "User-Agent": "game-table-launcher" }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const info = checkInfo(await r.json());
      if (newer(info, s.use[0] ?? o.own) && !s.bad.includes(info.commit)) {
        const major = Number(process.versions.node.split(".")[0]);
        if (info.node > major || info.starter > STARTER) o.note(`Game Table ${info.version} needs a newer package: install the current one (or write the USB stick again) from https://games.skylar.technology.`);
        else {
          const disk = await statfs(o.home).catch(() => null);
          if (disk && disk.bavail * disk.bsize < info.size * 6) throw new Error("not enough free space");
          o.say(`Updating Game Table itself to ${info.version} (${Math.ceil(info.size / 1e6)} MB) ...`);
          const f = await fetch(`${url}/${info.file}`, { headers: { "User-Agent": "game-table-launcher" }, signal: AbortSignal.timeout(300_000) });
          if (!f.ok) throw new Error(`HTTP ${f.status}`);
          await unpack(o.home, info, Buffer.from(await f.arrayBuffer()));
          // The last one that worked stays behind it, until this one has.
          s.use = [{ commit: info.commit, commitDate: info.commitDate, version: info.version, tries: 0, ok: false }, ...s.use.filter((u) => u.ok).slice(0, 1)];
        }
      }
    } catch (e) {
      o.note(`Game Table itself could not be updated (${(e as Error).message}); starting with the version that is here.`);
    }
  }
  const given = s.use.filter((u) => u.tries >= TRIES);
  s.use = s.use.filter((u) => u.tries < TRIES);
  s.bad = [...s.bad, ...given.map((u) => u.commit)].slice(-10);
  try {
    if (s.use.length || s.bad.length || existsSync(join(o.home, "platform"))) await writeState(o.home, s);
    await tidy(o.home, s);
  } catch (e) {
    // Without a note of what was tried there is no safe way back: the package's own platform then.
    o.note(`Game Table's update could not be noted (${(e as Error).message}); starting with the installed version.`);
    return [];
  }
  return s.use.map(({ commit, version }) => ({ commit, version }));
}

/** In the platform's own starter: the folder it runs from, if a package handed the start over to it. */
export const handedOver = () => process.env.GAME_TABLE_PLATFORM_ANSWERED || null;
/** Its table answers: this platform works. */
export const answered = async () => { const f = handedOver(); if (f) await writeFile(f, "ok\n"); };

/**
 * Hand the start over to a downloaded platform. Returns its exit code, or null when it ended by itself with an error
 * before its table answered: then the next one is to be tried.
 */
export async function handOver(home: string, commit: string, args: string[]): Promise<number | null> {
  const mark = join(home, "platform", "answered"), s = await readState(home), me = s.use.find((u) => u.commit === commit);
  if (!me) return null;
  me.tries++;
  await writeState(home, s);
  await rm(mark, { force: true });
  const child: ChildProcess = spawn(process.execPath, [starterOf(home, commit), ...args], { stdio: "inherit", env: { ...process.env, GAME_TABLE_PLATFORM_ANSWERED: mark } });
  let asked = false, open = true;
  const pass = (sig: NodeJS.Signals) => { asked = true; child.kill(sig); };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const sig of signals) process.on(sig, pass);
  const end = () => { if (open) child.kill("SIGTERM"); };
  process.on("exit", end);
  // Noted as soon as the table answers, not at its end: a stick is switched off with the table running.
  let noted: Promise<void> | null = null;
  const works = async () => {
    const now = await readState(home), u = now.use.find((x) => x.commit === commit);
    if (!u) return;
    Object.assign(u, { tries: 0, ok: true });
    now.use = [u]; // what was before it can go
    await writeState(home, now);
    await tidy(home, now);
  };
  const watch = setInterval(() => { if (!noted && existsSync(mark)) noted = works().catch(() => {}); }, 500);
  const code = await new Promise<number>((done) => {
    child.on("error", () => done(1));
    child.on("exit", (c, sig) => done(c ?? (sig === "SIGINT" ? 130 : 143)));
  });
  open = false;
  clearInterval(watch);
  for (const sig of signals) process.off(sig, pass);
  process.off("exit", end);
  const ran = existsSync(mark);
  if (ran && !noted) noted = works().catch(() => {});
  await noted;
  if (ran || asked || code === 0) return code;
  return null;
}
