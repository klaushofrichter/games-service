// Table Host entry point. Configuration comes from environment variables (see README).
import { startHost } from "./host.ts";
import { computerPageOf, privateGamesOf } from "./table.ts";
import { timeZoneUrlOf } from "./time-zone.ts";
import { argValue, SCREEN_OPTIONS, SCREEN_OPTIONS_HELP, screenOptions, screenOptionsGiven, type ScreenOptions } from "./screen-options.ts";
import { lobbyPlace, type Manifest } from "../../../packages/protocol/src/index.ts";

const env = process.env;
// Unset values fall back to the defaults in host.ts.
const num = (v: string | undefined) => {
  if (!v || Number.isFinite(Number(v))) return v ? Number(v) : undefined;
  console.warn(`[table-host] "${v}" is not a number; using the default`);
  return undefined;
};
// A pre-approved access code from the Game Table console (D-113): the table is approved at once, without a pairing
// code. The environment wins over the command line, and both win over a code typed on the board (Advanced).
const accessCode = env.TABLE_CODE || argValue(process.argv.slice(2), "code") || undefined;

if (process.argv.slice(2).some((a) => a === "--help" || a === "-h")) {
  console.log(["Table Host (configuration: environment variables, see README)", "  --code ABCD-EFGH  join the service with an access code from the console (TABLE_CODE)", ...SCREEN_OPTIONS_HELP,
    `                    (in the environment: ${SCREEN_OPTIONS.map((o) => (o.flag ? `${o.env}=1` : o.env)).join(", ")}; the command line wins)`, "  --help            these options"].join("\n"));
  process.exit(0);
}
// The table's own screen for this start (D-319): the command line wins over the environment.
let screen: ScreenOptions | undefined;
try {
  screen = screenOptions(screenOptionsGiven(process.argv.slice(2), env));
} catch (e) {
  console.error(`[table-host] ${(e as Error).message}`);
  process.exit(1);
}

// A page of this computer that the board links to (TABLE_COMPUTER_PAGE, D-414): the USB stick's Wi-Fi and power page.
let computerPage: ReturnType<typeof computerPageOf>;
try {
  computerPage = computerPageOf(env.TABLE_COMPUTER_PAGE, env.TABLE_COMPUTER_PAGE_LABEL, env.TABLE_COMPUTER_PAGE_GAMES === "1");
} catch (e) {
  console.error(`[table-host] ${(e as Error).message}; the board doesn't offer it`);
}

// A page of this computer that takes the phones' time zone (TABLE_TIME_ZONE_URL, D-420): the USB stick's.
let timeZoneUrl: string | undefined;
try {
  timeZoneUrl = timeZoneUrlOf(env.TABLE_TIME_ZONE_URL);
} catch (e) {
  console.error(`[table-host] ${(e as Error).message}; a phone's time zone is only logged`);
}

// Quit from the board (TABLE_QUIT=1, D-315): the packages' starter sets it; a hosted or Docker table does not.
let quit = () => {};
const host = await startHost({
  onQuit: env.TABLE_QUIT === "1" ? () => quit() : undefined,
  // For the browser checks (D-538): how soon a screen that is gone is said to be, and the board taken back.
  ...(env.SCREEN_GONE_SAY_S ? { screenGoneSayMs: Number(env.SCREEN_GONE_SAY_S) * 1000 } : {}),
  ...(env.SCREEN_GONE_TAKE_S ? { screenGoneTakeMs: Number(env.SCREEN_GONE_TAKE_S) * 1000 } : {}),
  computerPage,
  timeZoneUrl,
  // Private games with a game key, as the starter found them (D-417): a safe summary, never the key.
  privateGames: privateGamesOf(env.TABLE_PRIVATE_GAMES),
  screen,
  port: num(env.PORT),
  tableName: env.TABLE_NAME,
  tableKey: env.TABLE_KEY,
  publicUrl: env.PUBLIC_URL,
  gamesDir: env.GAMES_DIR,
  dataDir: env.DATA_DIR,
  graceMs: num(env.GRACE_MS),
  awayToAiMinuteMs: num(env.AWAY_TO_AI_MINUTE_MS), // a shorter "minute" for the browser tests (D-236)
  aiDelayMs: num(env.AI_DELAY_MS),
  boardPacing: env.BOARD_PACING === "0" ? false : undefined, // BOARD_PACING=0: AI players don't wait for the board (D-141)
  allowRemoteBoard: env.ALLOW_REMOTE_BOARD === "1",
  maxRemotePlayers: num(env.MAX_REMOTE_PLAYERS),
  cloudUrl: env.CLOUD_URL,
  showTestGames: env.SHOW_TEST_GAMES === "1",
  showPreviewGames: env.SHOW_PREVIEW_GAMES === "1", // set by scripts/local-table.sh only (D-426)
  logSnapshotEvery: num(env.LOG_SNAPSHOT_EVERY),
  allowNoLocalPlayer: env.ALLOW_NO_LOCAL_PLAYER === "1",
  boardDeck: env.BOARD_DECK === "1",
  joinAnywhere: env.JOIN_ANYWHERE === "0" ? false : undefined, // JOIN_ANYWHERE=0: phones join on the table's own network only (D-405)
  cloudHeartbeatMs: num(env.CLOUD_HEARTBEAT_MS), // shorter beats for the browser tests (D-405)
  localTable: env.LOCAL_TABLE === "1",
  joinRequestTtlMs: num(env.JOIN_REQUEST_TTL_MS), // a shorter wait for the board's answer, for the browser tests (D-379)
  accessCode,
}).catch((e: NodeJS.ErrnoException) => {
  // Another table (or program) on the port: say so instead of a stack trace.
  if (e.code === "EADDRINUSE") {
    console.error(`[table-host] port ${env.PORT || 8080} is in use: another table may still be running. Close it, or choose another port (PORT, or --port with the packages).`);
    process.exit(1);
  }
  throw e;
});

console.log(`[table-host] ${host.table.config.tableName} on port ${host.port}`);
console.log(`[table-host] board:  http://localhost:${host.port}/board/`);
console.log(`[table-host] join:   ${host.table.currentJoin().url}`);
{
  // Test games (manifest "test": true: quartet, card-sling and lamps, for the automated tests; games that are still
  // tried out): the board shows them only with SHOW_TEST_GAMES=1.
  // Experiments ("lobby": "preview", D-426) only with SHOW_PREVIEW_GAMES=1, which scripts/local-table.sh sets.
  const all = [...host.table.games.values()].map((g) => g.manifest);
  const hideTest = (m: Manifest) => !!m.test && env.SHOW_TEST_GAMES !== "1";
  const hidePreview = (m: Manifest) => lobbyPlace(m) === "preview" && env.SHOW_PREVIEW_GAMES !== "1";
  const shown = all.filter((m) => !hideTest(m) && !hidePreview(m)).map((m) => m.id);
  const hidden = all.filter((m) => hideTest(m) && !hidePreview(m)).map((m) => m.id);
  const previews = all.filter(hidePreview).map((m) => m.id);
  console.log(
    `[table-host] games:  ${shown.join(", ") || "(none)"}${hidden.length ? `   (test games hidden: ${hidden.join(", ")}; SHOW_TEST_GAMES=1 shows them)` : ""}` +
      `${previews.length ? `   (local previews hidden: ${previews.length}; scripts/local-table.sh shows them)` : ""}`,
  );
}
if (!env.CLOUD_URL) {
  // A local table (D-251) runs without the service on purpose: no "development mode" to worry its players.
  console.log(env.LOCAL_TABLE === "1" ? "[table-host] without the Game Table service: players here only" : "[table-host] CLOUD_URL not set: running without the cloud service (development mode)");
}
let lastCloud = "";
host.table.on("state", (s) => {
  const c = s.cloud;
  const line =
    c.status === "pending"
      ? `[table-host] ${c.removed ? `removed from the service after ${c.removed.days} days without contact; ` : ""}waiting for admin approval, pairing code ${c.pairingCode}${c.code ? ` (access code ${c.code.hint}…: ${c.code.status})` : ""}`
      : c.code && c.code.status !== "waiting"
        ? `[table-host] service ${c.status}; access code ${c.code.hint}…: ${c.code.status}`
        : "";
  if (line && line !== lastCloud) console.log(line);
  lastCloud = line;
});
if (!process.env.TABLE_KEY) console.log(`[table-host] TABLE_KEY not set; generated key for this run: ${host.tableKey}`);

quit = () => {
  console.log("[table-host] quit from the board");
  void host.close().finally(() => process.exit(0));
};
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await host.close();
    process.exit(0);
  });
}
