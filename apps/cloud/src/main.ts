// Cloud service entry point. Configuration comes from environment variables; in the cluster they come from the
// games-oauth Secret (see scripts/sync-secrets.sh) and the Deployment's env.
import { isIP } from "node:net";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startCloud } from "./server.ts";
import { parseRepoConfig } from "./game-repos.ts";
import { retentionFromEnv, serviceNumbersFromEnv, type TableRetention } from "./retention.ts";
import { RELAY_FREE_GB, relayFreeGbFromEnv } from "./relay-use.ts";
import type { GoogleAuthOptions } from "./auth.ts";

const env = process.env;
const fail = (msg: string) => {
  console.error(`[cloud] ${msg}`);
  process.exit(1);
};
const publicUrl = env.PUBLIC_URL ?? "https://games.skylar.technology";
// The console's own address (D-204): the console, sign-in and its cookie live there, away from remote play. Optional.
const consoleUrl = env.CONSOLE_URL ? parseConsoleUrl(env.CONSOLE_URL) : undefined;
function parseConsoleUrl(v: string): string {
  const u = URL.parse(v);
  if (!u || !/^https?:$/.test(u.protocol) || v.replace(/\/$/, "") !== u.origin) fail(`CONSOLE_URL must be an origin like https://games-console.skylar.technology (it is ${v})`);
  if (u!.host === new URL(publicUrl).host) fail("CONSOLE_URL must be a host of its own, not PUBLIC_URL's");
  if (publicUrl.startsWith("https://") && u!.protocol !== "https:") fail("CONSOLE_URL must be https when PUBLIC_URL is");
  return u!.origin;
}

// ADMIN_TOKEN is optional: a bearer token for scripts and pipelines. People sign in with Google.
const adminToken = env.ADMIN_TOKEN || undefined;
if (adminToken && adminToken.length < 16) fail("ADMIN_TOKEN must be at least 16 characters (or unset)");

const googleKeys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "ALLOWED_EMAILS", "COOKIE_SECRET"] as const;
const present = googleKeys.filter((k) => env[k]);
let google: GoogleAuthOptions | null = null;
if (present.length) {
  const missing = googleKeys.filter((k) => !env[k]);
  if (missing.length) fail(`Google sign-in is half configured; missing ${missing.join(", ")}`);
  if (env.COOKIE_SECRET!.length < 32) fail("COOKIE_SECRET must be at least 32 characters (openssl rand -hex 32)");
  const expected = `${consoleUrl ?? publicUrl}/auth/google/callback`;
  if (env.GOOGLE_REDIRECT_URI !== expected) fail(`GOOGLE_REDIRECT_URI must be ${expected} (it is ${env.GOOGLE_REDIRECT_URI})`);
  google = {
    clientId: env.GOOGLE_CLIENT_ID!,
    clientSecret: env.GOOGLE_CLIENT_SECRET!,
    redirectUri: env.GOOGLE_REDIRECT_URI!,
    allowedEmails: env.ALLOWED_EMAILS!.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
    cookieSecret: env.COOKIE_SECRET!,
  };
} else if (publicUrl.startsWith("https://")) {
  // A public deployment without Google sign-in would leave the portal reachable only through a shared token.
  fail(`Google sign-in is required for ${publicUrl}: set ${googleKeys.join(", ")}`);
} else if (!adminToken) {
  fail("Local development needs ADMIN_TOKEN (at least 16 characters) when Google sign-in is not configured");
}

// One process owns the state database and the tables' sockets (D-071, D-114): a second replica would neither see the
// first one's sockets nor safely share its SQLite file. The replica count is in the cluster repository's manifest, far from this
// code, so the manifest passes it in and we warn loudly when it is wrong.
if (env.MAX_REPLICAS !== "1") {
  console.warn(`[cloud] WARNING: MAX_REPLICAS is ${env.MAX_REPLICAS ?? "unset"}; this service must run as exactly one replica`);
}
// DATA_DIR keeps the state across restarts (D-114): the PVC games-cloud-data at /data in the cluster. Unset = memory only.
if (!env.DATA_DIR) console.warn("[cloud] DATA_DIR is not set: pairings, access codes and logs are kept in memory and lost at restart");

/** "1" = loopback and the k3s pod/service networks; otherwise a comma-separated list of literal CIDRs. */
function parseTrustProxy(v: string | undefined): boolean | string[] {
  if (!v) return false;
  if (v === "1") return true;
  const list = v.split(",").map((c) => c.trim()).filter(Boolean);
  for (const c of list) {
    const [ip, bits, extra] = c.split("/");
    const max = isIP(ip) === 4 ? 32 : isIP(ip) === 6 ? 128 : 0;
    // A word like "loopback" is not a CIDR here: say so instead of crashing on it later.
    if (!max || extra !== undefined || !/^\d+$/.test(bits ?? "") || Number(bits) > max) fail(`TRUST_PROXY: "${c}" is not a CIDR like 10.42.0.0/16 (or set TRUST_PROXY=1)`);
  }
  return list;
}

// Extra-game repositories every start lists (D-098): deploy/game-repos.json, baked into the image, so the list survives
// restarts and changes by PR. GAME_REPOS (owner/name@ref, comma-separated) adds more, e.g. in local development;
// GAME_REPOS_FILE points elsewhere, and "none" turns the file off.
const repoFile = env.GAME_REPOS_FILE ?? fileURLToPath(new URL("../../../deploy/game-repos.json", import.meta.url));
let deployRepos: string[] = [];
if (repoFile !== "none") {
  let text: string | null = null;
  try {
    text = readFileSync(repoFile, "utf8");
  } catch {
    if (env.GAME_REPOS_FILE) fail(`GAME_REPOS_FILE ${repoFile} cannot be read`);
  }
  if (text !== null) {
    try {
      deployRepos = parseRepoConfig(text);
    } catch (e) {
      fail(`${repoFile}: ${(e as Error).message}`);
    }
  }
}

const cfKeys = ["CF_TURN_KEY_ID", "CF_TURN_API_TOKEN"] as const;
if (cfKeys.some((k) => env[k]) && !cfKeys.every((k) => env[k])) fail(`Cloudflare TURN is half configured: set both ${cfKeys.join(" and ")}, or neither`);
const cfTurn = env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN ? { keyId: env.CF_TURN_KEY_ID, apiToken: env.CF_TURN_API_TOKEN } : null;

for (const k of ["LOG_STORAGE_MB", "DATA_LIMIT_MB"] as const) if (env[k] && !(Number(env[k]) >= 1)) fail(`${k} must be a number of megabytes, at least 1 (it is ${env[k]})`);

// When tables age out of the service (D-353): 180 days without contact, pairing requests after 7, warned 30 days before.
let tableRetention: TableRetention | undefined;
// The allowance the console sets the estimated relayed data beside (D-407): Cloudflare's free allowance, in GB.
let relayFreeGb = RELAY_FREE_GB;
// Log retention and the repositories' download time (D-357): checked here, as the console checks them.
let numbers: ReturnType<typeof serviceNumbersFromEnv> = { logRetentionDays: 90 };
try {
  tableRetention = retentionFromEnv(env);
  numbers = serviceNumbersFromEnv(env);
  relayFreeGb = relayFreeGbFromEnv(env);
} catch (e) {
  fail((e as Error).message);
}

const cloud = await startCloud({
  port: Number(env.PORT ?? 8081),
  adminToken,
  google,
  publicUrl,
  consoleUrl,
  logRetentionDays: numbers.logRetentionDays,
  // e.g. [{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:turn.example:3478","username":"u","credential":"p"}]
  iceServers: env.ICE_SERVERS ? JSON.parse(env.ICE_SERVERS) : undefined,
  // A Cloudflare TURN key (D-209): relays for remote players behind a phone's or a strict network's NAT.
  cloudflareTurn: cfTurn,
  // "1": trust X-Forwarded-For from loopback and the k3s pod/service networks; or a comma-separated CIDR list.
  trustProxy: parseTrustProxy(env.TRUST_PROXY),
  gameRepos: [...deployRepos, ...(env.GAME_REPOS ?? "").split(",").map((x) => x.trim()).filter(Boolean)],
  // A fine-grained token with Contents: read on the private repositories (public ones need none).
  gameRepoToken: env.GAME_REPO_TOKEN || undefined,
  // GitHub's REST API; only the browser checks change it (scripts/e2e/extra.py serves a fake GitHub).
  githubApiUrl: env.GAME_REPO_API_URL || undefined,
  // How long a repository's download may take, in ms (default 60 s; the console gives up after half): the checks shorten it.
  gameRepoFetchMs: numbers.gameRepoFetchMs,
  dataDir: env.DATA_DIR || undefined,
  // Cap on stored game logs, in MB (default 256); the volume's free space limits them too (D-114).
  maxLogBytes: env.LOG_STORAGE_MB ? Number(env.LOG_STORAGE_MB) * 1024 * 1024 : undefined,
  // The service's whole budget in DATA_DIR, in MB (default 1024, the PVC's size): a local-path PVC has no quota itself.
  dataLimitBytes: env.DATA_LIMIT_MB ? Number(env.DATA_LIMIT_MB) * 1024 * 1024 : undefined,
  // The PREVIEW / DRAFT sash on the public website (D-177): off since D-333; PREVIEW_BANNER=1 brings it back.
  previewBanner: env.PREVIEW_BANNER === "1",
  // Tables' QR codes may point here (D-405): by default on an https address only; JOIN_LINKS=1 or 0 says otherwise.
  joinLinks: env.JOIN_LINKS === "1" ? true : env.JOIN_LINKS === "0" ? false : undefined,
  tableRetention,
  relayFreeGb,
});
console.log(`[cloud] ${env.APP_VERSION || "dev"} listening on ${cloud.port}; console at ${consoleUrl ?? `${publicUrl}/admin`}; relays: ${cfTurn ? "Cloudflare TURN" : env.ICE_SERVERS ? "ICE_SERVERS" : "STUN only"}; admin sign-in: ${google ? `Google (${google.allowedEmails.length} allowed)` : "ADMIN_TOKEN only (development)"}`);
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, async () => (await cloud.close(), process.exit(0)));
