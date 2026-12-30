// Assembles a Table Host from config. Used by main.ts and by the tests.
import { lanAddress, watchLan } from "./lan.ts";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { loadGames } from "./games.ts";
import { checkoutsOf } from "./checkouts.ts";
import { LogStore } from "./logs.ts";
import type { CodeGuessLimits } from "./code-guard.ts";
import { startServer } from "./server.ts";
import { Table, type TableConfig } from "./table.ts";
import { CloudLink } from "./cloud.ts";
import { RemoteGateway } from "./remote.ts";
import { ExtraGames } from "./extra-games.ts";
import { GameData } from "./game-data.ts";
import type { ScreenOptions } from "./screen-options.ts";
import { PhoneTimeZones } from "./time-zone.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

/**
 * How long a phone that lost its connection keeps its seat in the lobby before the player is removed (D-192): long
 * enough to lock the phone, switch apps or walk out of the WiFi for a moment. A running game holds seats with no time
 * limit (D-144, D-159). Change it here; `GRACE_MS` overrides it for tests.
 */
const DECK_GRACE_MS = 5 * 60_000;

export interface HostOptions extends Partial<TableConfig> {
  port?: number;
  host?: string;
  tableKey?: string;
  gamesDir?: string | string[];
  dataDir?: string;
  allowRemoteBoard?: boolean;
  /** Quit from the board (TABLE_QUIT=1, D-315): what ends the table when its board asks. Absent: the board can't. */
  onQuit?: () => void;
  /** See the server's options (D-538); for tests. */
  screenGoneSayMs?: number;
  screenGoneTakeMs?: number;
  /** What this start asks of the table's own screen (D-319). */
  screen?: ScreenOptions;
  logRetentionDays?: number;
  cloudUrl?: string;
  cloudPollMs?: number;
  cloudHeartbeatMs?: number;
  /** A pre-approved access code (TABLE_CODE or --code, D-113); it wins over one typed on the board. */
  accessCode?: string;
  /** A table of scripts/local-table.sh (LOCAL_TABLE=1, D-251): the board says once that it is local, and which
   *  checkouts its games come from. */
  localTable?: boolean;
  /** The lock-out after wrong join codes (D-379); the defaults of code-guard.ts unless a test sets its own. */
  codeGuess?: Partial<CodeGuessLimits>;
  /** The computer's address on its network (D-415; lan.ts by default, a test gives its own), and how often it is asked. */
  lanAddress?: () => Promise<string | null>;
  lanPollMs?: number;
  /**
   * A page of this computer that takes the phones' time zone and says the computer's (TABLE_TIME_ZONE_URL, D-420): the
   * USB stick's computer page. Without it a phone's zone is only written to the log: the table never changes the
   * computer's time zone itself.
   */
  timeZoneUrl?: string;
  /** How often that page is asked for the computer's zone (a test gives a short one). */
  timeZonePollMs?: number;
  /** Where the table host's lines go (console.log by default; a test listens). */
  log?: (line: string) => void;
}

export async function startHost(o: HostOptions = {}) {
  const dataDir = resolve(o.dataDir ?? join(here, "../../../data"));
  const tableKey = o.tableKey || randomBytes(16).toString("hex"); // (an empty key is none, D-483)
  const games: Awaited<ReturnType<typeof loadGames>> = new Map();
  for (const dir of [o.gamesDir ?? join(here, "../../../games")].flat()) for (const [id, g] of await loadGames(resolve(dir))) games.set(id, g);
  const logs = new LogStore(join(dataDir, "logs"), o.logRetentionDays ?? 90);
  const config: TableConfig = {
    tableName: o.tableName ?? "Game Table",
    publicUrl: o.publicUrl ?? "",
    graceMs: o.graceMs ?? DECK_GRACE_MS,
    awayToAiMinuteMs: o.awayToAiMinuteMs ?? 60_000,
    aiDelayMs: o.aiDelayMs ?? 800,
    boardPacing: o.boardPacing ?? true,
    boardPaceTimeoutMs: o.boardPaceTimeoutMs ?? 20_000,
    joinTokenTtlMs: o.joinTokenTtlMs ?? 0, // no expiry: a new code at every start, or "New code" on the board (D-066)
    maxRemotePlayers: o.maxRemotePlayers ?? 4,
    showTestGames: o.showTestGames ?? true,
    showPreviewGames: o.showPreviewGames ?? false, // experiments only where asked for: scripts/local-table.sh (D-426)
    canQuit: !!o.onQuit,
    computerPage: o.computerPage,
    privateGames: o.privateGames,
    screen: o.screen,
    logSnapshotEvery: o.logSnapshotEvery ?? 0,
    allowNoLocalPlayer: o.allowNoLocalPlayer ?? false,
    boardDeck: o.boardDeck ?? false,
    joinRequestTtlMs: o.joinRequestTtlMs, // 2 minutes unless JOIN_REQUEST_TTL_MS (D-379)
    joinAnywhere: o.joinAnywhere ?? true, // phones join through the game service while connected, unless JOIN_ANYWHERE=0 (D-405)
  };
  // What games keep on this table between games (D-302): on its own computer, with or without the cloud service.
  const gameData = new GameData(join(dataDir, "game-data"));
  const table = new Table(config, games, logs, gameData);
  table.localTable = o.localTable ?? false;
  table.usesService = !!o.cloudUrl; // new games wait for the service while it is not connected (D-432)
  if (table.localTable) {
    table.checkouts = await checkoutsOf(games); // games from local clones (D-251): the board says which branches
    // The lobby names a clone's games by its folder (D-287); whether it is private, git can't tell.
    for (const c of table.checkouts) if (!c.platform) for (const id of c.games) { const g = games.get(id); if (g && !g.from) g.from = { repo: c.name }; }
  }
  const server = await startServer(table, logs, {
    codeGuess: o.codeGuess,
    port: o.port ?? 8080,
    host: o.host,
    tableKey,
    publicDir: resolve(join(here, "../public")),
    allowRemoteBoard: o.allowRemoteBoard ?? false,
    onQuit: o.onQuit,
    screenGoneSayMs: o.screenGoneSayMs,
    screenGoneTakeMs: o.screenGoneTakeMs,
    createInvite: o.cloudUrl ? () => cloud!.createInvite() : undefined,
    setAccessCode: o.cloudUrl ? (code) => cloud!.setAccessCode(code) : undefined,
  });
  const gateway = new RemoteGateway(server.handler, server.attachSocket);
  table.on("remote-evict", (session: string) => gateway.end(session)); // a removed watcher (D-168)
  gateway.isWatcher = (session) => table.watcherIdOf(session) !== null; // for the service's count of relay use (D-407)
  // A phone that came through the game service showed a code (D-405): the right one lets it stay, a wrong one ends it.
  table.on("join-session", (session: string, ok: boolean) => (ok ? gateway.proven(session) : gateway.end(session)));
  // Without PUBLIC_URL the address phones use is the computer's current one (D-415): followed while the table runs, so
  // a Wi-Fi joined after the start, another network or none at all reaches the board's QR code without a restart.
  let stopLan = () => {};
  if (!config.publicUrl) {
    const find = o.lanAddress ?? lanAddress;
    const apply = (a: string | null) => table.setNetworkAddress(a ? `http://${a}:${server.port}` : `http://127.0.0.1:${server.port}`, !!a);
    apply(await find().catch(() => null));
    stopLan = watchLan(find, apply, o.lanPollMs ?? 5000);
  }
  // The phones' time zone (D-420): handed to the computer's page where the start gives one, else only logged.
  const zones = new PhoneTimeZones({ url: o.timeZoneUrl, pollMs: o.timeZonePollMs, log: o.log ?? ((l) => console.log(l)), onZone: (z) => table.setComputerTimeZone(z) });
  table.on("phone-time-zone", (zone: unknown) => void zones.report(zone));
  zones.start();
  await logs.prune();
  // Tables run for weeks: prune once a day too, not only at start.
  const pruneTimer = setInterval(() => void logs.prune().catch(() => {}), 24 * 3600_000);
  pruneTimer.unref();
  let cloud: CloudLink | null = null;
  if (o.cloudUrl) {
    cloud = new CloudLink(table, logs, { cloudUrl: o.cloudUrl.replace(/\/$/, ""), dataDir, pollMs: o.cloudPollMs, heartbeatMs: o.cloudHeartbeatMs, accessCode: o.accessCode || undefined });
    cloud.gateway = gateway;
    // Extra-game bundles come through the service (D-016, D-097); without CLOUD_URL a table runs the game folders it is
    // given (GAMES_DIR, the built-in games by default).
    const link = cloud;
    cloud.extras = new ExtraGames(table, dataDir, (hash) => link.downloadBundle(hash));
    await cloud.extras.restore();
  }
  // Games the table stopped in the middle of last time (D-116): after the extra games are back, so they can be replayed.
  await table.recoverInterrupted();
  await cloud?.start();
  const close = async () => {
    clearInterval(pruneTimer);
    stopLan();
    zones.stop();
    cloud?.stop();
    gateway.close();
    await server.close();
    await gameData.flush();
  };
  return { table, logs, tableKey, port: server.port, close, cloud, gateway, zones };
}
