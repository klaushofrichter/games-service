// The log change of 30 November 2026 (D-355): every new log carries its format (LOG_FORMAT in its start record,
// gametable-log/<n> in run.json). Logs without it are still listed and downloaded, but never replayed, verified, opened
// in the Game Viewer, turned into moves or resumed as a saved game; everywhere the same note. Every built-in game's new
// logs still replay exactly.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import { allowedPlayerCounts, LOG_FORMAT, OLD_LOG_NOTE, OLD_SAVE_NOTE } from "../packages/protocol/src/index.ts";
import { loadGames } from "../apps/table-host/src/games.ts";
import { verifyStoredLog } from "../apps/table-host/src/game-log.ts";
import { isCurrentMeta, LogStore, RUN_FORMAT, UNREADABLE_SAVE_NOTE, type RunMeta } from "../apps/table-host/src/logs.ts";
import { buildMoves, movesFor, stateAt } from "../apps/table-host/src/moves.ts";
import { GameRuntime, isCurrentLog, OldLogError, replay, replayLog, VirtualClock, type LogRecord } from "../apps/table-host/src/runtime.ts";
import { runSimulation } from "../apps/table-host/src/simulation.ts";
import { expectReplay, loadGame, start } from "./harness.ts";
import { TEST_GAMES, testHost } from "./helpers.ts";

const games = new Map((await Promise.all(TEST_GAMES.map((d) => loadGames(d)))).flatMap((m) => [...m]));
const coin = games.get("coin-flip")!;
const seats = [
  { seat: 0, playerId: "a", name: "Ann", kind: "human" as const },
  { seat: 1, playerId: "b", name: "Bob", kind: "human" as const },
];

/** A finished coin-flip game, played here. */
function played() {
  const rt = new GameRuntime(coin.manifest, coin.def, 7, { rounds: 1, roundSeconds: 0 }, seats, new VirtualClock());
  rt.submit(0, { name: "guess", payload: "heads" }, "human");
  rt.submit(1, { name: "guess", payload: "tails" }, "human");
  expect(rt.over).toBe(true);
  return rt;
}

/** The same records as a log from before the log change: no `logFormat` in the start record. */
function oldRecords(log: LogRecord[]): LogRecord[] {
  const { logFormat: _f, ...start } = log[0] as Record<string, unknown>;
  return [start as LogRecord, ...log.slice(1)];
}

const meta = (id: string, format: string): RunMeta => ({ id, tableName: "t", gameId: "coin-flip", gameVersion: coin.manifest.version, simulation: false, startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), games: 1, format });

describe("the log format (D-355)", () => {
  it("is recorded in every new log's start record and run.json", () => {
    const rt = played();
    expect(rt.log[0]).toMatchObject({ t: "start", logFormat: LOG_FORMAT });
    expect(isCurrentLog(rt.log)).toBe(true);
    expect(RUN_FORMAT).toBe(`gametable-log/${LOG_FORMAT}`);
    expect(isCurrentMeta({ format: RUN_FORMAT })).toBe(true);
    for (const f of ["gametable-log/1", "gametable-log/2", "", "something"]) expect(isCurrentMeta({ format: f })).toBe(false);
  });

  it("refuses an old log in replay, moves and the state of a step, with the note", () => {
    const rt = played();
    const old = oldRecords(rt.log);
    expect(isCurrentLog(old)).toBe(false);
    expect(() => replay(coin.manifest, coin.def, old)).toThrow(OldLogError);
    expect(() => replayLog(coin.manifest, coin.def, old)).toThrow(OLD_LOG_NOTE);
    expect(() => stateAt(old, coin, 2)).toThrow(OLD_LOG_NOTE);
    expect(buildMoves(old, coin)).toEqual({ rows: [], moves: 0, described: false, note: OLD_LOG_NOTE });
    expect(movesFor(coin, old)).toBeUndefined();
    // An older format number is refused too; the current one replays.
    expect(() => replay(coin.manifest, coin.def, [{ ...rt.log[0], logFormat: LOG_FORMAT - 1 } as LogRecord, ...rt.log.slice(1)])).toThrow(OLD_LOG_NOTE);
    expect(replay(coin.manifest, coin.def, rt.log)).toBe((rt.log.at(-1) as { stateHash: string }).stateHash);
    expect(buildMoves(rt.log, coin).rows.length).toBeGreaterThan(0);
  });

  it("verifies a stored new log and refuses an old one with the note", async () => {
    const dir = await mkdtemp(join(tmpdir(), "cutover-"));
    try {
      const logs = new LogStore(dir);
      const rt = played();
      await logs.save(meta("new-log", RUN_FORMAT), [rt.log], [rt.state]);
      await logs.save(meta("old-log", "gametable-log/2"), [oldRecords(rt.log)], [rt.state]);
      // A current run.json over old records is still an old log.
      await logs.save(meta("mixed-log", RUN_FORMAT), [oldRecords(rt.log)], [rt.state]);
      expect(await verifyStoredLog(games, logs, "new-log")).toMatchObject({ ok: true, games: [{ game: 1, ok: true }] });
      for (const id of ["old-log", "mixed-log"]) expect(await verifyStoredLog(games, logs, id)).toEqual({ logId: id, ok: false, games: [], reason: OLD_LOG_NOTE, code: "old-log" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("old logs and saves on the table (D-355)", { timeout: 30_000 }, () => {
  let t: Awaited<ReturnType<typeof testHost>> | null = null;
  afterEach(async () => {
    await t?.close();
    t = null;
  });

  it("lists and downloads an old log, but the Game Viewer and verify refuse it with the note", async () => {
    t = await testHost();
    const rt = played();
    await t.host.logs.save(meta("20261129120000-coin-flip-old1", "gametable-log/2"), [oldRecords(rt.log)], [rt.state]);
    await t.host.logs.save(meta("20261130120000-coin-flip-new1", RUN_FORMAT), [rt.log], [rt.state]);
    const list = await t.ok("GET", "/history");
    const old = list.find((e: { id: string }) => e.id.endsWith("old1"));
    const fresh = list.find((e: { id: string }) => e.id.endsWith("new1"));
    expect(old).toMatchObject({ replayable: false, note: OLD_LOG_NOTE });
    expect(fresh).toMatchObject({ replayable: true });
    expect(fresh.note).toBeUndefined();
    expect((await t.ok("GET", "/logs")).map((l: { id: string }) => l.id)).toContain(old.id);
    const zip = await t.api("GET", `/logs/${old.id}.zip`);
    expect(zip.status).toBe(200);
    expect(Object.keys((await JSZip.loadAsync(zip.body as Buffer)).files)).toContain("game-001.jsonl");
    for (const path of [`/history/${old.id}`, `/history/${old.id}/1/moves`, `/history/${old.id}/1/moves/1`, `/history/${old.id}/1/lines/2`, `/history/${old.id}/1/statistics`]) {
      expect(await t.api("GET", path)).toEqual({ status: 409, body: { error: OLD_LOG_NOTE, code: "old-log" } });
    }
    expect((await t.ok("POST", `/logs/${old.id}/verify`)).reason).toBe(OLD_LOG_NOTE);
    // The new one opens as before.
    expect((await t.ok("GET", `/history/${fresh.id}`)).gameList[0]).toMatchObject({ moves: 2, described: true });
    expect((await t.ok("POST", `/logs/${fresh.id}/verify`)).ok).toBe(true);
  });

  it("says that a game saved before the change can't be resumed, and deletes it", async () => {
    t = await testHost();
    const savesDir = join(t.host.logs.dir, "..", "saves");
    await mkdir(savesDir, { recursive: true });
    const rt = played();
    const save = (id: string, log: LogRecord[], savedAt: string) => writeFile(join(savesDir, `${id}.json`), JSON.stringify({ id, format: "gametable-save/1", gameId: "coin-flip", gameVersion: coin.manifest.version, savedAt, players: [], log }));
    await save("coin-flip-save-old", oldRecords(rt.log), "2026-11-29T10:00:00.000Z");
    await save("coin-flip-save-new", rt.log, "2026-11-30T10:00:00.000Z");
    expect(await t.ok("GET", "/saves")).toEqual([
      { id: "coin-flip-save-new", gameId: "coin-flip", savedAt: "2026-11-30T10:00:00.000Z", players: [], resumable: true },
      { id: "coin-flip-save-old", gameId: "coin-flip", savedAt: "2026-11-29T10:00:00.000Z", players: [], resumable: false, note: OLD_SAVE_NOTE },
    ]);
    expect((await t.ok("DELETE", "/saves/coin-flip-save-old")).map((s: { id: string }) => s.id)).toEqual(["coin-flip-save-new"]);
    expect((await t.api("DELETE", "/saves/coin-flip-save-old")).status).toBe(404);
  });

  it("closes an old game the table stopped in without replaying it", async () => {
    t = await testHost();
    const rt = new GameRuntime(coin.manifest, coin.def, 7, { rounds: 2, roundSeconds: 0 }, seats, new VirtualClock());
    rt.submit(0, { name: "guess", payload: "heads" }, "human");
    const id = "20261129130000-coin-flip-run1";
    const dir = join(t.host.logs.dir, "running", id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "run.json"), JSON.stringify(meta(id, "gametable-log/2")));
    await writeFile(join(dir, "game-001.jsonl"), oldRecords(rt.log).map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect(await t.host.table.recoverInterrupted()).toEqual([id]);
    const zip = await JSZip.loadAsync(await readFile(join(t.host.logs.dir, `${id}.zip`)));
    expect(Object.keys(zip.files).sort()).toEqual(["README.md", "game-001.jsonl", "run.json"]); // no state, no moves
    const run = JSON.parse(await zip.file("run.json")!.async("string"));
    expect(run).toMatchObject({ endReason: "interrupted", verify: { checked: 0, skipped: OLD_LOG_NOTE } });
    const records = (await zip.file("game-001.jsonl")!.async("string")).trim().split("\n").map((l) => JSON.parse(l));
    expect(records.at(-1)).toMatchObject({ t: "end", reason: "interrupted", stateHash: null });
  });

  it("an unreadable save is listed as unreadable and can be deleted; the list still works (D-357)", async () => {
    t = await testHost();
    const savesDir = join(t.host.logs.dir, "..", "saves");
    await mkdir(savesDir, { recursive: true });
    const rt = played();
    await writeFile(join(savesDir, "coin-flip-save-good.json"), JSON.stringify({ id: "coin-flip-save-good", format: "gametable-save/1", gameId: "coin-flip", savedAt: "2026-11-30T10:00:00.000Z", players: [], log: rt.log }));
    await writeFile(join(savesDir, "broken.json"), "{ not json");
    await writeFile(join(savesDir, "no-date.json"), JSON.stringify({ id: "no-date", gameId: "coin-flip", players: [], log: rt.log })); // no savedAt
    await writeFile(join(savesDir, "null.json"), "null");
    const list = await t.ok("GET", "/saves");
    expect(list.map((s: { id: string }) => s.id).sort()).toEqual(["broken", "coin-flip-save-good", "no-date", "null"]);
    for (const s of list) expect(typeof s.savedAt).toBe("string");
    expect(list.find((s: { id: string }) => s.id === "broken")).toMatchObject({ resumable: false, unreadable: true, note: UNREADABLE_SAVE_NOTE });
    expect(list.find((s: { id: string }) => s.id === "null")).toMatchObject({ resumable: false, unreadable: true });
    expect(list.find((s: { id: string }) => s.id === "no-date")).toMatchObject({ resumable: true, gameId: "coin-flip" });
    expect((await t.ok("DELETE", "/saves/broken")).map((s: { id: string }) => s.id).sort()).toEqual(["coin-flip-save-good", "no-date", "null"]);
    expect((await t.ok("DELETE", "/saves/null")).map((s: { id: string }) => s.id).sort()).toEqual(["coin-flip-save-good", "no-date"]);
  });

  it("an interrupted current game with no records yet is not called old: its run.json's format decides (D-357)", async () => {
    t = await testHost();
    for (const [id, format] of [
      ["20261201130000-coin-flip-empty1", RUN_FORMAT],
      ["20261129130000-coin-flip-empty2", "gametable-log/2"],
    ]) {
      const dir = join(t.host.logs.dir, "running", id);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "run.json"), JSON.stringify(meta(id, format)));
      await writeFile(join(dir, "game-001.jsonl"), "");
    }
    expect((await t.host.table.recoverInterrupted()).sort()).toEqual(["20261129130000-coin-flip-empty2", "20261201130000-coin-flip-empty1"]);
    const run = async (id: string) => JSON.parse(await (await JSZip.loadAsync(await readFile(join(t!.host.logs.dir, `${id}.zip`)))).file("run.json")!.async("string"));
    expect((await run("20261201130000-coin-flip-empty1")).verify.skipped).not.toBe(OLD_LOG_NOTE);
    expect((await run("20261129130000-coin-flip-empty2")).verify.skipped).toBe(OLD_LOG_NOTE);
  });
});

describe("every built-in game's new logs replay exactly (D-355)", { timeout: 120_000 }, () => {
  for (const [id, g] of games) {
    if (!g.manifest.simulation.supported) continue;
    it(`${id}: an AI-only simulation verifies`, async () => {
      const dir = await mkdtemp(join(tmpdir(), "cutover-sim-"));
      try {
        const logs = new LogStore(dir);
        const players = allowedPlayerCounts(g.manifest).find((n) => n >= 2) ?? allowedPlayerCounts(g.manifest)[0];
        const r = await runSimulation(g, { players, games: 2, seed: 355 }, logs, "t");
        expect(r.verified).toBe(true);
        const { meta: m, games: recs } = await LogStore.unzip((await logs.read(r.logId))!);
        expect(m.format).toBe(RUN_FORMAT);
        for (const log of recs) expect(log[0]).toMatchObject({ t: "start", logFormat: LOG_FORMAT });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  }

  it("quartet (no AI): a played game replays", async () => {
    const game = await loadGame("quartet");
    const { rt, state } = start(game, 3, { laps: 2 });
    for (let i = 0; i < 6; i++) {
      const holder = (rt.boardView() as { holder: number }).holder;
      expect(rt.submit((holder + 1) % 3, { name: "pass" }, "human").ok).toBe(false); // not their turn
      expect(rt.submit(holder, { name: "pass" }, "human").ok).toBe(true);
    }
    expect(state().passes).toBe(6);
    expect(rt.over).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  });
});
