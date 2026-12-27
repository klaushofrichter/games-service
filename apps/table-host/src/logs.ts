// Game logs on the table (D-008, D-116): a game's records are written to a running file as it is played; when it
// ends (or, if the table stopped, at the next start) they are packed into one zip with run.json, a README and the final
// state, and queued for upload until the service has them. Simulations are packed at the end of the run.
import { closeSync, fsync, fsyncSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile, stat, unlink } from "node:fs/promises";
import { writeWhole } from "./write-whole.ts";
import { join } from "node:path";
import JSZip from "jszip";
import { isCurrentLogFormat, LOG_FORMAT, OLD_SAVE_NOTE } from "../../../packages/protocol/src/index.ts";
import { isCurrentLog, type LogRecord } from "./runtime.ts";
import type { MoveRow } from "./moves.ts";

/**
 * What a log says about itself (run.json). Format 2 (D-116) added everything after `gameSource`; format 3 is the log
 * change of D-355 (LOG_FORMAT): only logs of the current format are replayed.
 */
export interface RunMeta {
  id: string;
  tableName: string;
  gameId: string;
  gameVersion: string;
  simulation: boolean;
  startedAt: string;
  endedAt: string;
  games: number;
  /** `gametable-log/<n>`; new logs: `gametable-log/${LOG_FORMAT}` (RUN_FORMAT). */
  format: string;
  /** Extra games only (D-097): "owner/name@ref commit (bundle <hash>)", so a log names the exact code it ran. */
  gameSource?: string;
  kind?: "game" | "simulation";
  tableId?: string | null;
  gameName?: string;
  platform?: { version: string; protocol: number };
  timeZone?: string;
  durationMs?: number;
  settings?: Record<string, unknown>;
  players?: PlayerMeta[];
  seed?: number;
  /** Developer settings that were on (D-118), e.g. a game started without a player at the table. */
  developer?: { allowNoLocalPlayer?: boolean };
  endReason?: string;
  endReasons?: Record<string, number>;
  result?: string | null;
  counts?: LogCounts;
  verify?: VerifySummary;
}

export interface PlayerMeta {
  seat: number;
  name: string;
  kind: "human" | "ai";
  location: "local" | "remote" | null;
  aiOptions?: Record<string, unknown>;
}

export interface LogCounts {
  /** Moves sent, accepted or not; quiet intents (D-403) are counted in `quiet` instead. */
  intents: number;
  rejected: number;
  /** Quiet intents in the log (D-403), accepted or not; absent when there are none. */
  quiet?: number;
  timers: number;
  errors: number;
}

export interface VerifySummary {
  checked: number;
  ok: number;
  failed: number[];
  skipped?: string;
}

/** run.json's `format` of every new log (D-355). */
export const RUN_FORMAT = `gametable-log/${LOG_FORMAT}`;

/** Whether a log's run.json says it is of the current format (D-355); older logs are listed, never replayed. */
export function isCurrentMeta(meta: Pick<RunMeta, "format">): boolean {
  const m = /^gametable-log\/(\d+)$/.exec(String(meta.format ?? ""));
  return !!m && isCurrentLogFormat(Number(m[1]));
}

/** A saved game in the saves list: one from before the log change (D-355) can't be resumed, and says so. */
export interface SaveEntry {
  id: string;
  gameId: string;
  savedAt: string;
  players: unknown;
  resumable: boolean;
  note?: string;
  /** The file could not be read as a saved game (D-357): listed so that it can be deleted. */
  unreadable?: boolean;
}

/** The note of a save that can't be read (D-357). */
export const UNREADABLE_SAVE_NOTE = "This saved game can't be read; it can only be deleted.";

/** The README in every zip: the log format, for a person or an LLM who has only the zip. */
const README = readFileSync(join(import.meta.dirname, "log-format.md"), "utf8");

/** Fsync the running file at most this often: a power cut loses at most about a second of the game. */
const SYNC_MS = 1000;

/** A game's log as it is being played: one JSON line per record, in `running/<id>/`. */
export class RunningLog {
  readonly id: string;
  readonly dir: string;
  private fd: number | null;
  private dirty = false;
  private syncTimer: NodeJS.Timeout | null = null;

  constructor(dir: string, id: string, meta: RunMeta) {
    this.id = id;
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "run.json"), JSON.stringify(meta, null, 2));
    this.fd = openSync(join(dir, "game-001.jsonl"), "a");
  }

  append(r: LogRecord) {
    if (this.fd === null) return;
    writeSync(this.fd, JSON.stringify(r) + "\n");
    this.dirty = true;
    if (!this.syncTimer) {
      this.syncTimer = setTimeout(() => this.sync(), SYNC_MS);
      this.syncTimer.unref();
    }
  }

  private sync() {
    this.syncTimer = null;
    if (this.fd === null || !this.dirty) return;
    this.dirty = false;
    fsync(this.fd, () => {}); // not waited for: a slow SD card must not hold up the table (an error: the next one tries again)
  }

  close() {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    if (this.fd !== null) {
      try {
        fsyncSync(this.fd);
      } catch {}
      closeSync(this.fd);
    }
    this.fd = null;
  }
}

/**
 * The records of a JSON-lines file (game-NNN.jsonl, its moves, a running file): one JSON value per line. A line cut
 * short by a power cut or a crash (the last one, half written) is dropped.
 */
export function parseLogLines<T = LogRecord>(text: string): T[] {
  const out: T[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // the last line, half written
    }
  }
  return out;
}

export class LogStore {
  readonly dir: string;
  retentionDays: number;
  constructor(dir: string, retentionDays = 90) {
    this.dir = dir;
    this.retentionDays = retentionDays;
  }

  private get runningDir() {
    return join(this.dir, "running");
  }

  private get outboxDir() {
    return join(this.dir, "outbox");
  }

  /**
   * Pack a log: run.json, the README, each game's records and, where given, its final state. It is queued for the
   * service at once (D-116); the queue entry goes when the service has it, or with the log at the end of retention.
   */
  async save(meta: RunMeta, games: LogRecord[][], states: unknown[] = [], moves: (MoveRow[] | undefined)[] = []): Promise<string> {
    await mkdir(this.dir, { recursive: true });
    const zip = new JSZip();
    zip.file("README.md", README);
    zip.file("run.json", JSON.stringify(meta, null, 2));
    games.forEach((records, i) => {
      const n = String(i + 1).padStart(3, "0");
      zip.file(`game-${n}.jsonl`, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
      if (states[i] !== undefined) zip.file(`game-${n}.state.json`, JSON.stringify(states[i], null, 1));
      // The move list (D-120): the records as readable rows, player moves numbered, as the game described them.
      if (moves[i]) zip.file(`game-${n}.moves.jsonl`, moves[i]!.map((r) => JSON.stringify(r)).join("\n") + "\n");
    });
    const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const file = join(this.dir, `${meta.id}.zip`);
    await writeFile(`${file}.tmp`, buf);
    await rename(`${file}.tmp`, file);
    await mkdir(this.outboxDir, { recursive: true });
    await writeFile(join(this.outboxDir, meta.id), "");
    return file;
  }

  /** Start writing a game's log to disk as it is played. */
  begin(meta: RunMeta): RunningLog {
    return new RunningLog(join(this.runningDir, meta.id), meta.id, meta);
  }

  /** The game ended: pack its log and remove the running file. */
  async finish(running: RunningLog, meta: RunMeta, records: LogRecord[], state: unknown, moves?: MoveRow[]): Promise<string> {
    running.close();
    return this.saveInterrupted(running.dir, meta, records, state, moves);
  }

  /** Games the table stopped in the middle of: what their running files hold. */
  async interrupted(): Promise<{ dir: string; meta: RunMeta; records: LogRecord[] }[]> {
    let names: string[];
    try {
      names = await readdir(this.runningDir);
    } catch {
      return [];
    }
    const out = [];
    for (const name of names) {
      const dir = join(this.runningDir, name);
      try {
        const meta = JSON.parse(await readFile(join(dir, "run.json"), "utf8")) as RunMeta;
        const records = parseLogLines(await readFile(join(dir, "game-001.jsonl"), "utf8"));
        out.push({ dir, meta, records });
      } catch {
        // nothing usable (stopped before the first record was written): drop it
        await rm(dir, { recursive: true, force: true });
      }
    }
    return out;
  }

  /** Pack an interrupted game's log under its own id and remove its running file. */
  async saveInterrupted(dir: string, meta: RunMeta, records: LogRecord[], state: unknown, moves?: MoveRow[]): Promise<string> {
    const file = await this.save(meta, [records], [state], [moves]);
    await rm(dir, { recursive: true, force: true });
    return file;
  }

  /** Logs not yet confirmed by the service, oldest first. */
  async pendingUploads(): Promise<string[]> {
    try {
      return (await readdir(this.outboxDir)).sort();
    } catch {
      return [];
    }
  }

  async uploaded(id: string) {
    await unlink(join(this.outboxDir, id)).catch(() => {});
  }

  private get savesDir() {
    return join(this.dir, "..", "saves");
  }

  /** A saved game: its log replays to the saved state; kept for the same retention period. */
  async saveGame(id: string, save: unknown) {
    await mkdir(this.savesDir, { recursive: true });
    await writeWhole(join(this.savesDir, `${id}.json`), JSON.stringify(save));
  }

  async listSaves(): Promise<SaveEntry[]> {
    await mkdir(this.savesDir, { recursive: true });
    const out: SaveEntry[] = [];
    for (const f of (await readdir(this.savesDir)).filter((f) => f.endsWith(".json"))) {
      // Listed by its file name, which is what DELETE /saves/{id} removes. One file that can't be read (bad JSON, not a
      // save, fields missing) is listed as unreadable, so it can be deleted, and never breaks the list (D-357).
      const id = f.slice(0, -5);
      const file = join(this.savesDir, f);
      let s: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(await readFile(file, "utf8"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) s = parsed;
      } catch {
        // unreadable: below
      }
      const savedAt = typeof s?.savedAt === "string" ? s.savedAt : await stat(file).then((x) => x.mtime.toISOString(), () => new Date(0).toISOString());
      if (!s || typeof s.gameId !== "string") {
        out.push({ id, gameId: typeof s?.gameId === "string" ? s.gameId : "", savedAt, players: [], resumable: false, unreadable: true, note: UNREADABLE_SAVE_NOTE });
        continue;
      }
      const resumable = Array.isArray(s.log) && isCurrentLog(s.log);
      out.push({ id, gameId: s.gameId, savedAt, players: s.players ?? [], resumable, ...(resumable ? {} : { note: OLD_SAVE_NOTE }) });
    }
    return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  /** Delete a saved game (D-355: the way out for one saved before the log change). False if there is none. */
  async deleteSave(id: string): Promise<boolean> {
    if (!/^[A-Za-z0-9-]+$/.test(id)) return false;
    try {
      await unlink(join(this.savesDir, `${id}.json`));
      return true;
    } catch {
      return false;
    }
  }

  async list(): Promise<{ id: string; bytes: number; modified: string }[]> {
    await mkdir(this.dir, { recursive: true });
    const zips = (await readdir(this.dir)).filter((f) => f.endsWith(".zip"));
    const stats = await Promise.all(
      zips.map((f) =>
        // Retention pruning may delete a log between readdir and stat: a log that is gone is simply not listed.
        stat(join(this.dir, f)).catch((e: NodeJS.ErrnoException) => {
          if (e.code === "ENOENT") return null;
          throw e;
        }),
      ),
    );
    const out = zips.flatMap((f, i) => (stats[i] ? [{ id: f.slice(0, -4), bytes: stats[i].size, modified: stats[i].mtime.toISOString() }] : []));
    return out.sort((a, b) => b.modified.localeCompare(a.modified));
  }

  async read(id: string): Promise<Buffer | null> {
    if (!/^[A-Za-z0-9-]+$/.test(id)) return null;
    try {
      return await readFile(join(this.dir, `${id}.zip`));
    } catch {
      return null;
    }
  }

  /** Delete logs and saved games older than the retention period (synced from the cloud service). */
  async prune(now = Date.now()) {
    const limit = this.retentionDays * 86400_000;
    for (const l of await this.list()) {
      if (now - Date.parse(l.modified) > limit) {
        await unlink(join(this.dir, `${l.id}.zip`)).catch(() => {});
        await this.uploaded(l.id); // nothing left to upload
      }
    }
    await mkdir(this.savesDir, { recursive: true });
    for (const f of (await readdir(this.savesDir)).filter((f) => f.endsWith(".json"))) {
      const file = join(this.savesDir, f);
      const s = await stat(file).catch(() => null); // (deleted meanwhile)
      if (s && now - s.mtimeMs > limit) await unlink(file).catch(() => {});
    }
  }

  static async unzip(buf: Buffer): Promise<{ meta: RunMeta; games: LogRecord[][]; moves: (MoveRow[] | null)[] }> {
    const zip = await JSZip.loadAsync(buf);
    const meta = JSON.parse(await zip.file("run.json")!.async("string")) as RunMeta;
    const names = Object.keys(zip.files).filter((n) => /^game-\d+\.jsonl$/.test(n)).sort();
    const games: LogRecord[][] = [];
    const moves: (MoveRow[] | null)[] = [];
    for (const n of names) {
      games.push(parseLogLines(await zip.file(n)!.async("string")));
      const m = zip.file(n.replace(/\.jsonl$/, ".moves.jsonl"));
      moves.push(m ? parseLogLines<MoveRow>(await m.async("string")) : null);
    }
    return { meta, games, moves };
  }

  /** Recently opened logs, unpacked (D-120): the Game Viewer pages through one log with many small requests. */
  private opened = new Map<string, { modified: number; log: Awaited<ReturnType<typeof LogStore.unzip>> }>();
  /** run.json of every log, by id and modification time, for the viewer's list. */
  private metas = new Map<string, { modified: number; meta: RunMeta }>();

  /** A stored log, unpacked; null if there is no such log. Kept for a few logs, until the file changes. */
  async open(id: string): Promise<Awaited<ReturnType<typeof LogStore.unzip>> | null> {
    if (!/^[A-Za-z0-9-]+$/.test(id)) return null;
    const s = await stat(join(this.dir, `${id}.zip`)).catch(() => null);
    if (!s) return null;
    const hit = this.opened.get(id);
    if (hit && hit.modified === s.mtimeMs) return hit.log;
    const buf = await this.read(id);
    if (!buf) return null;
    const log = await LogStore.unzip(buf);
    this.opened.delete(id);
    this.opened.set(id, { modified: s.mtimeMs, log });
    while (this.opened.size > 4) this.opened.delete(this.opened.keys().next().value!);
    return log;
  }

  /** Every stored log with its run.json, newest first (D-120). A log that cannot be read is left out. */
  async listWithMeta(): Promise<{ id: string; bytes: number; modified: string; meta: RunMeta }[]> {
    const out = [];
    for (const l of await this.list()) {
      const modified = Date.parse(l.modified);
      let hit = this.metas.get(l.id);
      if (!hit || hit.modified !== modified) {
        try {
          const buf = await this.read(l.id);
          if (!buf) continue;
          const zip = await JSZip.loadAsync(buf);
          hit = { modified, meta: JSON.parse(await zip.file("run.json")!.async("string")) as RunMeta };
          this.metas.set(l.id, hit);
        } catch {
          continue;
        }
      }
      out.push({ ...l, meta: hit.meta });
    }
    return out;
  }
}
