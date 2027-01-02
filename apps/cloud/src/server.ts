// Cloud service (games.skylar.technology): table enrollment (pairing codes and pre-approved access codes, D-113),
// heartbeat and metrics, log upload with admin and token downloads, invites and remote-play signaling. The working set
// is in memory and every change is written through to the store (D-114): SQLite in DATA_DIR, so pairings, codes,
// repository ticks, logs and invites survive restarts. One process owns the database and the table sockets, so the
// service still runs as exactly one replica (D-071).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { BlockList, isIPv4, isIPv6 } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";
import { iceProvider, type CloudflareTurn } from "./turn.ts";
import type { IceServer } from "../../../packages/protocol/src/index.ts";
import { createAdminAuth, esc, HTML_HEADERS, randomToken, same, sendPage, type GoogleAuthOptions } from "./auth.ts";
import { GameRepoStore, type GameRepo } from "./game-repos.ts";
import { directoryCards, faqParts, fillGameCounts, gameParts, gameRoute, siteDataFiles } from "./site-games.ts";
import { docFile, fillDoc, isSiteDoc, type SiteDocPath } from "./site-docs.ts";
import { fillWallpapers, wallpaperFile, WALLPAPER_README } from "./site-wallpapers.ts";
import { FEED_PATH, fillArticle, fillArticleGone, fillNews, fillNewsPreview, newsDay, newsEntry, newsFeed, newsHref } from "./site-news.ts";
import { Store, type Kind } from "./store.ts";
import { filterFrom, matches, readRunMeta, type LogFilter, type LogRecordMeta } from "./log-meta.ts";
import { RELAY_FREE_GB, RelayUse } from "./relay-use.ts";
import { DEFAULT_RETENTION, fate, HOUSEKEEPING_MS, policyLine, REMOVED_MEMORY_DAYS, removalAt, type TableRetention } from "./retention.ts";
import { DEFAULT_KEY_MONTHS, hashKey, keyExpiry, keyNameFrom, keyPrefix, keyStale, keyState, keyUsable, newGameKey, newKeyId, normalizeKey, parseKeyScope, parseMonths, RECENT_DOWNLOADS, type GameKey, type KeyScope } from "./game-keys.ts";
import { check, codeState, expiryFor, formatCode, hashCode, isExpired, newCode, newCodeId, newInviteCode, normalizeCode, parseScope, stale, VALIDITIES, type AccessCode, type CodeScope, type CodeStatus, type Validity } from "./access-codes.ts";

const ADMIN_PAGE = fileURLToPath(new URL("../public/admin.html", import.meta.url));
const REMOTE_PAGE = fileURLToPath(new URL("../public/remote.html", import.meta.url));
// The developer guide for game authors and language models (D-160): llms.txt, the guide, and both in one file.
const LLMS_TXT = fileURLToPath(new URL("../../../llms.txt", import.meta.url));
const GAME_GUIDE = fileURLToPath(new URL("../../../docs/developers/game-development.md", import.meta.url));
// Players who join or are removed during a game: when a game should allow it, and how (D-587, D-589).
const PLAYERS_GUIDE = fileURLToPath(new URL("../../../docs/developers/players-come-and-go.md", import.meta.url));
// The runbook for a local installation, which llms.txt points to (D-174).
const LOCAL_RUNBOOK = fileURLToPath(new URL("../../../docs/runbooks/local-docker.md", import.meta.url));
// The install guides of the packages for one computer, which the website and llms.txt point to (D-256, D-257).
const INSTALL_GUIDES: Record<string, string> = Object.fromEntries(
  // (and private-games.md: private games with a game key, D-362; usb-stick.md: the USB stick, D-414, D-419)
  ["windows", "macos", "linux", "private-games", "usb-stick", "write-usb-stick"].map((os) => [`/docs/install/${os}.md`, fileURLToPath(new URL(`../../../docs/install/${os}.md`, import.meta.url))]),
);
const REMOTE_SW = fileURLToPath(new URL("../public/remote-sw.js", import.meta.url));
/** The page behind the board's QR code on a connected table (D-405): it brings a phone to its table. */
const JOIN_PAGE = fileURLToPath(new URL("../public/join.html", import.meta.url));
/** The icons: SVG, and for browsers without SVG favicons (Safari) and iOS home screens (D-212). */
const ICONS: Record<string, string> = { "/favicon.svg": "image/svg+xml", "/favicon.ico": "image/x-icon", "/favicon-32.png": "image/png", "/apple-touch-icon.png": "image/png" };
const PUBLIC_DIR = fileURLToPath(new URL("../public/", import.meta.url));
// The public website (D-176): its pages and their images.
const SITE_PAGES_DIR = fileURLToPath(new URL("../public/site-pages/", import.meta.url));

/**
 * The website's pages (D-312, D-320), each a file of its own in public/site-pages/ (D-323): the landing page, the
 * developers' page and the questions and answers. shell.html there is what they share: the styles of the one look,
 * the top bar, the foot and the script every page uses. A page's file has its title and description, the styles and
 * the script only it needs, and its `<main>`, so no page carries another's. "/build-the-table" (D-329) is linked from
 * the top bar, the landing page's table section and the foot since D-333. "/desktop-images" (D-390), the table PC's
 * desktop backgrounds, from the landing page's table section and the foot. "/news" (D-394), the news with its RSS feed
 * ("/news.xml"), from the foot; its entries are in site-news.ts. "/news/archive" (D-398), the older entries, from the same
 * file with its own words. "/screens" (D-553), the ways to set up a table, from the foot and its news article.
 */
export const SITE_PAGES = { "/": "home", "/build": "build", "/faq": "faq", "/build-the-table": "table", "/games": "games", "/desktop-images": "desktop-images", "/scan": "scan", "/screens": "screens", "/news": "news", "/news/archive": "news" } as const;
export type SitePath = keyof typeof SITE_PAGES;

/**
 * The top bar's links, the same on every page (D-323). "#x" is a place on the landing page; the others are pages.
 * "Games" leads to the game directory (D-344); The lobby, Docker and Build the table are in the foot since then.
 * News (D-394) is in the top bar too (D-402), marked on /news and /news/archive.
 */
const SITE_NAV: [href: string, label: string][] = [
  ["#room", "How it plays"],
  ["#games", "Games"],
  ["/build", "Build a game"],
  ["#download", "Download"],
  ["#table", "The table"],
  ["/faq", "FAQ"],
  ["/news", "News"], // D-402: Klaus wants News in the top bar
];
/**
 * A game's own page (D-344): /games/<id>, from the template site-pages/game.html; and its questions and answers
 * (D-430), /games/<id>/faq, from site-pages/game-faq.html.
 */
export type SiteRoute = SitePath | `/games/${string}` | `/news/${string}` | SiteDocPath;
/** A news entry's own page, its permalink (D-496): "/news/<id>", whatever stands there; the archive is a page itself. */
const NEWS_GONE = "/news/gone";
const newsArticle = (path: string) => (path in SITE_PAGES ? null : (path.match(/^\/news\/([^/]+)\/?$/)?.[1] ?? null));
/** The file in site-pages/ a page is made from. */
const sitePageFile = (path: SiteRoute) => (path in SITE_PAGES ? SITE_PAGES[path as SitePath] : newsArticle(path) ? "news" : isSiteDoc(path) ? "doc" : gameRoute(path)?.faq ? "game-faq" : "game");
/**
 * The logo and the links as a page shows them: a place is "#x" on the landing page and "/#x" elsewhere; the page
 * itself is marked, and on a game's page the directory it belongs to.
 */
function siteNav(path: SiteRoute): string {
  const home = path === "/";
  const links = SITE_NAV.map(([href, label]) => {
    const to = href.startsWith("#") && !home ? `/${href}` : href;
    if (href === path) return `<a class="on" href="${to}" aria-current="page">${label}</a>`;
    // Games leads to the landing page's games (D-346); the directory and the game pages mark it as theirs.
    const games = href === "#games" && (path === "/games" || path.startsWith("/games/"));
    return games || path.startsWith(`${href}/`) ? `<a class="on" href="${to}">${label}</a>` : `<a href="${to}">${label}</a>`;
  });
  return `<a class="logo" href="${home ? "#" : "/"}"><img src="/favicon.svg" alt="" width="30" height="30">Game Table</a>\n    <nav class="main" aria-label="Sections">\n      ${links.join("\n      ")}\n    </nav>`;
}

/**
 * A page put into the shell. The page's file begins with a comment of "name: value" lines (title, description). What
 * stands before its `<main>` goes into the head (its styles), what stands after `</main>` goes behind the foot (its
 * script). What a request fills in ({{admin}}, {{note}}, {{preview}}, {{version}}) is left for the route.
 */
export function assembleSitePage(shell: string, page: string, path: SiteRoute): string {
  const file = `site-pages/${sitePageFile(path)}.html`;
  const m = page.match(/^<!--\r?\n([\s\S]*?)\r?\n-->\r?\n([\s\S]*?)<main>\r?\n([\s\S]*)\r?\n<\/main>\r?\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: no comment with title and description at the top, or no <main>`);
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const pair = line.match(/^(\w+):\s*(.*?)\s*$/);
    if (pair) meta[pair[1]!] = pair[2]!;
  }
  if (!meta.title || !meta.description) throw new Error(`${file}: title and description are needed`);
  const parts: Record<string, string> = { title: esc(meta.title), description: esc(meta.description), style: m[2]!.trim(), nav: siteNav(path), main: m[3]!, tail: m[4]!.trim() };
  return shell.replace(/\{\{(title|description|style|nav|main|tail)\}\}/g, (_, name: string) => parts[name]!);
}
/**
 * A page as put together, with its compressed copies (one per way a request fills it in: who is signed in, the
 * notes). A release build makes each page once; a development one ("dev") again when one of its files changes, so an
 * edit shows without a restart (D-348). The news pages are made anew each day: an entry appears at its time (D-454).
 */
interface SitePageEntry { stamp: string; day: string; html: string; zipped: Map<string, Buffer> }
const sitePages = new Map<SiteRoute, SitePageEntry>();
const reloadSite = () => appVersion() === "dev";
async function sitePage(path: SiteRoute): Promise<SitePageEntry> {
  const kept = sitePages.get(path);
  const day = path.startsWith("/news") || path.startsWith("/games/") ? newsDay() : "";
  if (kept?.day === day && !reloadSite()) return kept;
  const files = [`${SITE_PAGES_DIR}shell.html`, `${SITE_PAGES_DIR}${sitePageFile(path)}.html`, ...siteDataFiles(path), ...(path === "/desktop-images" ? [WALLPAPER_README] : []), ...(isSiteDoc(path) ? [docFile(path)] : [])];
  const stamp = (await Promise.all(files.map((f) => stat(f)))).map((s) => `${s.mtimeMs}/${s.size}`).join(" ");
  if (kept?.stamp === stamp && kept.day === day) return kept;
  const [shell, page] = await Promise.all(files.slice(0, 2).map((f) => readFile(f, "utf8")));
  const entry = { stamp, day, html: await fillSitePage(path, assembleSitePage(shell!, page!, path)), zipped: new Map() };
  sitePages.set(path, entry);
  return entry;
}
/**
 * The places a page's data fills (D-344): the directory's cards on "/games", and a game's parts on its own page
 * ({{name}}, {{rules}}, … from site-games.ts), and on the other pages the counts of games (`fillGameCounts`, D-393).
 * The page is kept until its files or its data files change.
 */
async function fillSitePage(path: SiteRoute, html: string): Promise<string> {
  if (path === "/games") return fillGameCounts(html.replace("{{directory}}", await directoryCards()));
  if (isSiteDoc(path)) return fillDoc(path, html); // (a guide, compiled from its Markdown, D-513)
  if (path === "/desktop-images") return fillWallpapers(html); // (the pictures from docs/install/wallpapers/, D-390)
  if (path === "/news" || path === "/news/archive") return fillNews(html, undefined, path === "/news/archive"); // (the entries of site-news.ts, D-394, D-398)
  const article = newsArticle(path); // (a permalink, D-496)
  if (article) {
    const entry = newsEntry(article);
    return entry ? fillArticle(html, entry) : fillArticleGone(html);
  }
  if (!path.startsWith("/games/")) return fillGameCounts(html); // (how many games, from GAME_PAGES, D-393)
  const route = gameRoute(path)!;
  const parts = (await (route.faq ? faqParts : gameParts)(route.page.id))!;
  return html.replace(/\{\{(\w+)\}\}/g, (all, name: string) => parts[name] ?? all);
}

/**
 * A page of the website, compressed for a browser that takes it (the landing page is 100 KB of text, 28 KB compressed),
 * once per page and `variant`: what the request filled in.
 */
function sendHtml(req: IncomingMessage, res: ServerResponse, html: string, page: SitePageEntry, variant: string, status = 200) {
  const headers = { ...HTML_HEADERS, "cache-control": "no-cache", vary: "accept-encoding" };
  if (!/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
    res.writeHead(status, headers);
    return void res.end(html);
  }
  let body = page.zipped.get(variant);
  if (!body) {
    if (page.zipped.size >= 16) page.zipped.clear(); // (a page differs by who is signed in and by its notes: a handful at most)
    page.zipped.set(variant, (body = gzipSync(html)));
  }
  res.writeHead(status, { ...headers, "content-encoding": "gzip" });
  res.end(body);
}
const TERMS_PAGE = fileURLToPath(new URL("../public/terms.html", import.meta.url));
const SITE_DIR = fileURLToPath(new URL("../public/site/", import.meta.url));
const SITE_TYPES: Record<string, string> = { webp: "image/webp", png: "image/png", svg: "image/svg+xml", jpg: "image/jpeg" };
const REPO_URL = "https://github.com/klaushofrichter/games-service";

/** The running version (APP_VERSION, stamped at build time; "dev" otherwise), as shown in the top bar and on "/". */
const appVersion = () => process.env.APP_VERSION || "dev";
/**
 * The version as a label: bare, never "v"-prefixed (the cluster's convention: tags carry the v, displayed values don't).
 * A release version links to its GitHub release; "main" links to the main branch's history; anything else is plain.
 */
function versionLabel(v = appVersion()): string {
  const href = /^\d{4}\.\d{2}\.\d{2}\.\d+$/.test(v) ? `${REPO_URL}/releases/tag/v${v}` : v === "main" ? `${REPO_URL}/commits/main` : "";
  return href ? `<a class="version" href="${href}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : `<span class="version">${esc(v)}</span>`;
}

/** Fail the request with this HTTP status and message (the handler's catch answers it). */
function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}
const MAX_PENDING = 500;
const PENDING_TTL_MS = 10 * 60_000;
/** Total bytes of stored logs; the oldest are dropped to make room for a new upload. */
const MAX_LOG_BYTES = 256 * 1024 * 1024;
/**
 * Free space the service always leaves in its budget: the larger of 100 MB and 15 %. Logs are the only thing that grows;
 * the oldest go before this reserve is touched, so the database, its snapshot and SQLite's write-ahead log have room.
 */
const reserveFor = (total: number) => Math.max(100 * 1024 * 1024, Math.round(total * 0.15));
const MAX_CODES = 1000;
/** Game keys the console can hold (D-362), like access codes. */
const MAX_GAME_KEYS = 1000;
/** Wrong, expired or revoked game keys per client address and minute before every game-key request is refused. */
const MAX_GAME_KEY_FAILURES = 10;
/** Game-key requests per client address and minute (the list and each bundle count). */
const MAX_GAME_KEY_REQUESTS = 120;
/** Wrong access codes per client address and minute before hellos with a code are refused (a waiting table retries every 5 s). */
const MAX_CODE_FAILURES = 30;

export interface CloudOptions {
  port: number;
  host?: string;
  /** Optional bearer token for scripts and pipelines (ADMIN_TOKEN). People sign in with Google. */
  adminToken?: string;
  /** Google sign-in for the admin portal; null only for local development (the portal then asks for ADMIN_TOKEN). */
  google?: GoogleAuthOptions | null;
  publicUrl: string; // https://games.skylar.technology
  /**
   * Tables may point their board's QR code here (D-405). By default only a service on https: the page behind the QR
   * code needs a service worker, which a phone's browser allows on https only, so a service on plain http (the local
   * Docker runbook's) leaves the tables' QR codes as they are. JOIN_LINKS=1 or 0 says otherwise (the browser checks).
   */
  joinLinks?: boolean;
  /** How long a phone's signalling socket for a board's QR code may stay open (D-408); shorter in tests. */
  joinSignalMs?: number;
  /**
   * The console's own address (CONSOLE_URL, D-204), e.g. https://games-console.skylar.technology. When set, the console,
   * sign-in and the session cookie live only on that host, so code a table serves on the public host (remote play)
   * can't use an admin's session. Unset: one host serves both.
   */
  consoleUrl?: string;
  logRetentionDays?: number;
  /** STUN/TURN servers handed to both ends of a remote connection. */
  iceServers?: IceServer[];
  /** A Cloudflare TURN key: short-lived relay credentials for each connection, ahead of iceServers (D-209). */
  cloudflareTurn?: CloudflareTurn | null;
  /**
   * Behind a reverse proxy (the cluster's Traefik): take the client address from X-Forwarded-For, but only when the
   * direct peer is one of these networks. A CIDR list, never a hop count (default: loopback and the k3s pod and
   * service networks).
   */
  trustProxy?: boolean | string[];
  /** Cap on the total size of stored logs (default 256 MB; LOG_STORAGE_MB). */
  maxLogBytes?: number;
  /**
   * The service's storage budget in DATA_DIR (DATA_LIMIT_MB, default 1 GiB: the PVC's size). It is counted from the
   * service's own files, because a local-path volume has no quota of its own: statfs reports the node's whole disk.
   */
  dataLimitBytes?: number;
  /** The budget's size and free space; tests pass a fake. */
  statVolume?: () => { total: number; free: number } | null;
  /** Extra-game repositories every start lists ("owner/name" or "owner/name@ref"): deploy/game-repos.json and GAME_REPOS. */
  gameRepos?: string[];
  /** Read token for private extra-game repositories (GAME_REPO_TOKEN). */
  gameRepoToken?: string;
  /** GitHub's REST API (tests use a fake). */
  githubApiUrl?: string;
  /** How long a repository's download from GitHub may take (default 60 s); the console gives up after half (D-232). */
  gameRepoFetchMs?: number;
  /** How often every repository is fetched again (default hourly; 0 = only on add and on Refresh). */
  gameRepoRefreshMs?: number;
  /** DATA_DIR: where the state database, its snapshot and uploaded logs live (D-114). Unset = in memory only. */
  dataDir?: string;
  /** How often the database snapshot is written (default hourly). */
  snapshotMs?: number;
  /** The PREVIEW / DRAFT sash on the public website (D-177); off unless asked for (D-333: PREVIEW_BANNER=1). */
  previewBanner?: boolean;
  /** When tables age out (D-353): 180 days without contact, pairing requests after 7, a warning 30 days before. */
  tableRetention?: TableRetention;
  /** How often the housekeeping pass runs besides at start (default daily; 0 = only at start). */
  housekeepingMs?: number;
  /** The service's clock (default Date.now); tests pass a fake one to age tables. */
  now?: () => number;
  /**
   * The allowance the console sets the month's estimated relayed data beside, in GB (RELAY_FREE_GB, default 1000):
   * Cloudflare's free allowance as the owner reads it from Cloudflare's pricing, not a fact this code knows (D-407).
   */
  relayFreeGb?: number;
  /** How often the relay counts of open connections are written (default every minute; 0 = only with a change, a snapshot and at shutdown). */
  relayFlushMs?: number;
}

interface TableRecord {
  tableId: string;
  name: string;
  status: "pending" | "approved" | "revoked";
  pairingCode: string;
  /** sha256 of the table's bearer token: the plain token is handed to the table once and never kept (D-114). */
  tokenHash: string | null;
  /** The token was handed out, and the table has not used it yet: the answer may have been lost (D-483). */
  tokenUnused?: true;
  lastSeen: number | null;
  /** Last hello while pending: waiting tables poll every 5 s; one gone quiet for 10 minutes is dropped. */
  lastHello?: number;
  metrics: Record<string, number>;
  createdAt: number;
  /** Extra-game repositories this table gets (D-097), by repository id. Kept across Disconnect and Reconnect. */
  repos: string[];
  /** The access code that approved this table (D-113); while it exists, its scope decides the repositories. */
  codeId: string | null;
}

/** A table as the store keeps it: repositories by owner/name@ref, which stays stable when ids would not. */
interface StoredTable extends Omit<TableRecord, "repos" | "pairingCode" | "lastHello"> {
  repos: string[];
}

/** What the service remembers of a table it removed for want of contact (D-353). */
interface RemovedTable {
  removedAt: number;
  /** The retention period it was removed after, in days, for its board's message. */
  days: number;
}

interface DownloadToken {
  id: string;
  gameId: string | null;
  /** The token's other bounds (D-116): one table, and games started from / to a day. */
  tableId?: string | null;
  from?: string | null;
  to?: string | null;
  /** Only simulations (true) or only games played (false); both when missing (D-489). */
  simulation?: boolean;
  label: string;
  expiresAt: number;
  createdAt: number;
  createdBy: string;
}


export function startCloud(o: CloudOptions) {
  const clock = o.now ?? (() => Date.now()); // looked up on each call: tests replace Date with fake timers
  const retention = o.tableRetention ?? DEFAULT_RETENTION;
  const store = new Store({ dataDir: o.dataDir, snapshotMs: o.snapshotMs });
  /** Secrets (table tokens, invite codes, download tokens, remote sessions) are kept and looked up by their hash only. */
  const tokenKey = (token: string) => createHash("sha256").update(token).digest("hex");
  const tables = new Map<string, TableRecord>();
  const tokenIndex = new Map<string, string>(); // sha256(table token) hex -> tableId
  /** Uploaded logs; the bytes are in memory only without DATA_DIR, else in DATA_DIR/logs. */
  const logs = new Map<string, { meta: LogRecordMeta; data: Buffer | null }>();
  /** Live, unused invites one table may hold at once (D-202). */
  const MAX_INVITES = 50;
  const invites = new Map<string, { tableId: string; expiresAt: number; used: boolean }>(); // by sha256(code)
  /** Download tokens by sha256(token); `id` names one in the console without revealing it (D-115). */
  const downloadTokens = new Map<string, DownloadToken>();
  const codes = new Map<string, AccessCode>(); // by id
  const codeByHash = new Map<string, string>(); // code hash -> id
  /** Game keys by id, and their ids by hash (D-362): only the hash of a key is kept, as for access codes (D-114). */
  const gameKeys = new Map<string, GameKey>();
  const gameKeyByHash = new Map<string, string>();
  const settings = { logRetentionDays: o.logRetentionDays ?? 90 };
  const gameRepos = new GameRepoStore({ token: o.gameRepoToken, apiUrl: o.githubApiUrl, fetchTimeoutMs: o.gameRepoFetchMs });
  for (const spec of o.gameRepos ?? []) {
    try {
      gameRepos.add(spec, "deploy");
    } catch (e) {
      console.warn(`[cloud] deploy-time game repository skipped: ${(e as Error).message}`);
    }
  }
  const specOf = (r: GameRepo) => `${r.repo}@${r.ref}`;
  const repoIdOf = (spec: string) => [...gameRepos.repos.values()].find((r) => specOf(r).toLowerCase() === spec.toLowerCase())?.id;
  const repoSpecs = (ids: string[]) => ids.map((id) => gameRepos.repos.get(id)).filter((r): r is GameRepo => !!r).map(specOf);

  // ----- persistence: write-through helpers -----
  /**
   * Tables whose lastSeen is newer than the store's: a heartbeat that changes nothing else is not written (D-348).
   * They are written before each snapshot (hourly) and at shutdown; the console reads lastSeen from memory.
   */
  const seenOnly = new Set<TableRecord>();
  const saveTable = (t: TableRecord) => {
    seenOnly.delete(t);
    if (t.status === "pending") return; // waiting tables say hello again; only decisions are kept
    const { repos, pairingCode, lastHello, ...rest } = t;
    store.put("table", t.tableId, { ...rest, repos: repoSpecs(repos) } satisfies StoredTable);
  };
  /**
   * How much the relay is used (D-407): what the tables report with their heartbeats, by month. Its records are
   * written in one transaction, so the totals and what was counted of each open connection always match.
   */
  const relayUse = new RelayUse(
    {
      load: () => store.all("relay"),
      save: (puts, deletes) =>
        store.transaction(() => {
          for (const { key, value } of puts) store.put("relay", key, value);
          for (const key of deletes) store.delete("relay", key);
        }),
    },
    clock,
  );
  store.beforeSnapshot = () => {
    for (const t of seenOnly) if (tables.get(t.tableId) === t) saveTable(t);
    seenOnly.clear();
    relayUse.flush();
  };
  const saveCode = (c: AccessCode) => store.put("code", c.id, c);
  const saveGameKey = (k: GameKey) => store.put("gamekey", k.id, k);
  const saveSettings = () => store.put("setting", "service", settings);
  const saveRemote = (key: string, s: { tableId: string; expiresAt: number; invite?: string; join?: boolean; answered?: boolean }) =>
    store.put("session", key, { tableId: s.tableId, expiresAt: s.expiresAt, invite: s.invite, ...(s.join ? { join: true } : {}), ...(s.answered ? { answered: true } : {}) });

  // ----- load what the store has (D-114) -----
  const now0 = clock();
  /**
   * A map the store keeps under `kind` (invites, download tokens, remote sessions): its records loaded, those past
   * their expiry dropped; returns how to remove one from both.
   */
  const persisted = <S extends { expiresAt: number }, V>(kind: Kind, map: Map<string, V>, from: (s: S, key: string) => V) => {
    const drop = (key: string) => {
      map.delete(key);
      store.delete(kind, key);
    };
    for (const { key, value } of store.all<S>(kind)) value.expiresAt < now0 ? store.delete(kind, key) : map.set(key, from(value, key));
    return drop;
  };
  for (const { key: spec, value } of store.all<{ id: string; addedAt: number }>("repo")) {
    // A repository later added to the deploy list is that list's now; one that fails to parse is dropped.
    if (repoIdOf(spec)) {
      store.delete("repo", spec);
      continue;
    }
    try {
      gameRepos.add(spec, "console", value);
    } catch {
      store.delete("repo", spec);
    }
  }
  const savedSettings = store.all<{ logRetentionDays?: number }>("setting").find((x) => x.key === "service")?.value;
  if (Number.isInteger(savedSettings?.logRetentionDays) && savedSettings!.logRetentionDays! >= 1) settings.logRetentionDays = savedSettings!.logRetentionDays!;
  for (const { value: c } of store.all<AccessCode>("code")) {
    codes.set(c.id, c);
    codeByHash.set(c.hash, c.id);
  }
  for (const { value: k } of store.all<GameKey>("gamekey")) {
    gameKeys.set(k.id, { ...k, recent: k.recent ?? [] });
    gameKeyByHash.set(k.hash, k.id);
  }
  for (const { value: s } of store.all<StoredTable>("table")) {
    const t: TableRecord = { ...s, pairingCode: "", repos: (s.repos ?? []).map(repoIdOf).filter((x): x is string => !!x), codeId: s.codeId ?? null };
    tables.set(t.tableId, t);
    if (t.tokenHash) tokenIndex.set(t.tokenHash, t.tableId);
  }
  // (Relay counts of a table the store no longer has, after a restore from an older snapshot, would stay for good.)
  for (const { key } of store.all("relay")) if (key.startsWith("t:") && !tables.has(key.slice(2))) relayUse.removeTable(key.slice(2));
  /**
   * Tables the housekeeping pass removed (D-353), by id, so that the board of one that says hello again can say why it
   * pairs again. Only the id, when and after how many days; forgotten after a year.
   */
  const removedTables = new Map<string, RemovedTable>();
  for (const { key, value } of store.all<RemovedTable>("removed")) removedTables.set(key, value);
  const forgetRemoved = (id: string) => removedTables.delete(id) && store.delete("removed", id);
  for (const { key, value: meta } of store.all<LogRecordMeta>("log")) {
    // A restore from an older snapshot can leave a record without its file (and the other way round, cleaned below).
    if (store.persistent && !store.hasLog(key)) store.delete("log", key);
    else logs.set(key, { meta, data: null });
  }
  if (store.removeOrphanLogs(new Set(logs.keys()))) console.log("[cloud] removed log files that no record mentions");
  const dropInvite = persisted("invite", invites, (v: { tableId: string; expiresAt: number; used: boolean }) => v);
  // Tokens saved before D-115 have only gameId and expiresAt.
  const dropDownload = persisted("download", downloadTokens, (v: Partial<DownloadToken> & { expiresAt: number }, key) => ({ gameId: v.gameId ?? null, tableId: v.tableId ?? null, from: v.from ?? null, to: v.to ?? null, label: v.label ?? "", createdAt: v.createdAt ?? 0, createdBy: v.createdBy ?? "", expiresAt: v.expiresAt, id: v.id ?? `d_${key.slice(0, 12)}` }));
  if (store.persistent) {
    const n = (k: Parameters<typeof store.all>[0]) => store.all(k).length;
    console.log(`[cloud] state ${store.opened.how} in ${store.dataDir}: ${tables.size} tables, ${codes.size} access codes, ${gameKeys.size} game keys, ${logs.size} logs, ${n("repo")} console repositories`);
  }

  void gameRepos.refreshAll();
  const repoTimer = o.gameRepoRefreshMs === 0 ? null : setInterval(() => void gameRepos.refreshAll(), o.gameRepoRefreshMs ?? 3600_000);
  repoTimer?.unref();

  // ----- access codes (D-113) -----
  /** Repository ids for a code's scope; "all" is every repository listed now, so new ones arrive too. */
  const scopeRepos = (s: CodeScope) =>
    s.kind === "none" ? [] : s.kind === "all" ? [...gameRepos.repos.keys()] : [...gameRepos.repos.values()].filter((r) => s.repos.includes(r.repo.toLowerCase())).map((r) => r.id);
  const codeOf = (t: TableRecord) => (t.codeId ? codes.get(t.codeId) : undefined);
  /** A table's repositories: its code's scope while it has one, else the ones ticked on its row. */
  const reposFor = (t: TableRecord) => {
    const c = codeOf(t);
    return c ? scopeRepos(c.scope) : t.repos;
  };
  const codeFor = (presented: unknown) => {
    const n = normalizeCode(presented);
    return n ? codes.get(codeByHash.get(hashCode(n)) ?? "") : undefined;
  };
  /** Bind a code to a table on first use, and note the use. */
  const useCode = (c: AccessCode, t: TableRecord) => {
    const now = clock();
    if (!c.tableId) Object.assign(c, { tableId: t.tableId, boundAt: now });
    c.lastUsedAt = now;
    saveCode(c);
  };
  const refuseCode = (c: AccessCode | undefined) => {
    if (!c) return;
    c.lastRefusedAt = clock();
    saveCode(c);
  };
  /** Free a code for the next board. */
  const unbindCode = (c: AccessCode) => {
    Object.assign(c, { tableId: null, boundAt: null });
    saveCode(c);
  };
  /** Whether a hello or heartbeat body presents an access code at all. */
  const presentsCode = (v: unknown) => v !== undefined && v !== null && v !== "";
  /**
   * Hits per key (a client address) in a one-minute window, for the rate limits. The map grows by one entry per address
   * between the 10-minute prunes; past a size many addresses could reach (an IPv6 range), entries whose minute is over
   * go at once (D-202), at most once a second (D-279): a flood from many addresses keeps every entry fresh, and
   * scanning them all on each request would make the limiter the hot spot.
   */
  const perMinute = () => {
    const m = new Map<string, { n: number; reset: number }>();
    let swept = 0;
    const prune = (now = clock()) => {
      for (const [k, v] of m) if (v.reset < now) m.delete(k);
    };
    return {
      prune,
      /** Counts one more for the key; returns the count in its current minute. */
      hit(key: string) {
        const now = clock();
        if (m.size >= 50_000 && now - swept >= 1000) {
          swept = now;
          prune(now);
        }
        const e = m.get(key);
        if (!e || e.reset <= now) return m.set(key, { n: 1, reset: now + 60_000 }), 1;
        return ++e.n;
      },
      /** The key's count in its current minute, without counting. */
      count(key: string) {
        const e = m.get(key);
        return e && e.reset > clock() ? e.n : 0;
      },
    };
  };
  /** Refused game keys per client address (D-362); past MAX_GAME_KEY_FAILURES in a minute, every key is refused. */
  const keyFailures = perMinute();
  /** Wrong codes per client address; a hello with a code is refused once a client has too many in a minute. */
  const codeFailures = perMinute();
  const codeBlocked = (ip: string) => codeFailures.count(ip) >= MAX_CODE_FAILURES;
  const codeFailed = (ip: string) => void codeFailures.hit(ip);
  /** Disconnect: the table stops using the service until an admin reconnects it. */
  const disconnect = (t: TableRecord) => {
    t.status = "revoked";
    if (t.tokenHash) tokenIndex.delete(t.tokenHash);
    t.tokenHash = null;
    tableSockets.get(t.tableId)?.close(4001, "revoked");
    saveTable(t);
  };
  /**
   * Revoke a code: it approves no table any more, and the table it approved is disconnected (Reconnect in the console
   * still works). `reason` when the service does it by itself (D-353), for the console.
   */
  const revokeCode = (c: AccessCode, reason?: string) => {
    if (!c.revokedAt) Object.assign(c, { revokedAt: clock(), ...(reason ? { revokedReason: reason } : {}) });
    saveCode(c);
    const t = c.tableId ? tables.get(c.tableId) : undefined;
    if (t?.codeId === c.id && t.status === "approved") disconnect(t);
  };
  const online = (t: TableRecord) => !!t.lastSeen && clock() - t.lastSeen < 60_000;
  /** A code as the console shows it: never the code itself, which exists only in the answer that created it. */
  const codeView = (c: AccessCode) => {
    const t = c.tableId ? tables.get(c.tableId) : undefined;
    const used = Math.max(c.lastUsedAt ?? 0, t?.codeId === c.id ? (t.lastSeen ?? 0) : 0) || null;
    return {
      id: c.id,
      hint: c.hint,
      label: c.label,
      validity: c.validity,
      expiresAt: c.expiresAt,
      scope: c.scope,
      createdAt: c.createdAt,
      createdBy: c.createdBy,
      revokedAt: c.revokedAt,
      revokedReason: c.revokedReason ?? null,
      state: codeState(c, clock()),
      table: t ? { tableId: t.tableId, name: t.name, status: t.status, online: online(t), lastSeen: t.lastSeen } : null,
      boundAt: c.boundAt,
      lastUsedAt: used,
      lastRefusedAt: c.lastRefusedAt,
      // A table still connected through a code past its validity: the console highlights it so an admin can decide.
      pastValidity: !!t && t.status === "approved" && t.codeId === c.id && isExpired(c, clock()),
    };
  };
  /** Scope from a request: well formed, and every named repository one the service lists. */
  const scopeFrom = (v: unknown) => {
    const s = parseScope(v);
    if (s.kind === "repos") {
      const known = new Set([...gameRepos.repos.values()].map((r) => r.repo.toLowerCase()));
      const unknown = s.repos.filter((r) => !known.has(r));
      if (unknown.length) fail(400, `unknown repositories: ${unknown.join(", ")}`);
    }
    return s;
  };
  const validityFrom = (v: unknown): Validity => {
    if (!VALIDITIES.includes(v as Validity)) fail(400, `validity must be one of ${VALIDITIES.join(", ")}`);
    return v as Validity;
  };
  const labelFrom = (v: unknown) => String(v ?? "").trim().slice(0, 60);

  // ----- game keys (D-362) -----
  /** The repositories (owner/name) a key names; null for "all", which the repository list resolves at each request. */
  const keyRepoNames = (k: GameKey) => (k.scope.kind === "all" ? null : k.scope.repos);
  /** The key presented in a request's Authorization header, if it is one the service issued (in any state). */
  const keyFor = (req: IncomingMessage) => {
    const n = normalizeKey(bearer(req));
    return n ? gameKeys.get(gameKeyByHash.get(hashKey(n)) ?? "") : undefined;
  };
  /**
   * A scope from the console: well formed, and every named repository one on the list that GitHub calls private.
   * A public repository needs no key, and one not fetched yet can't be told apart: both are refused with the reason.
   */
  const keyScopeFrom = (v: unknown): KeyScope => {
    const s = parseKeyScope(v);
    if (s.kind === "repos") {
      const priv = new Set(gameRepos.forGameKey(null).map((b) => b.repo.toLowerCase()));
      const bad = s.repos.filter((name) => !priv.has(name));
      if (bad.length) fail(400, `not a private repository on the list (or not fetched yet): ${bad.join(", ")}`);
    }
    return s;
  };
  /** A key as the console shows it: never the key itself, which exists only in the answer that created it. */
  const keyView = (k: GameKey) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    scope: k.scope,
    months: k.months,
    createdAt: k.createdAt,
    createdBy: k.createdBy,
    expiresAt: k.expiresAt,
    revokedAt: k.revokedAt,
    state: keyState(k, clock()),
    lastUsedAt: k.lastUsedAt,
    downloads: k.downloads,
    recent: k.recent,
    // What it reaches now (owner/name): "all" resolved against today's list.
    reaches: [...new Set(gameRepos.forGameKey(keyRepoNames(k)).map((b) => b.repo.toLowerCase()))],
  });
  const removeGameKey = (k: GameKey) => {
    gameKeys.delete(k.id);
    gameKeyByHash.delete(k.hash);
    store.delete("gamekey", k.id);
  };
  const createdBy = (who: { via: "google"; email: string } | { via: "token" }) => (who.via === "google" ? who.email : "admin token");

  /** What the table should run besides its built-in games: its repositories' current bundles. */
  const tableConfig = (t: TableRecord) => {
    const ids = reposFor(t);
    // Repositories whose games this service doesn't have (D-483: just started, or GitHub doesn't answer): the table keeps
    // what it has of them. While the first fetch runs there is no list at all, so a table from before keeps all of it too.
    const pending = gameRepos.pending(ids);
    return { ...settings, ...(pending.fetching ? {} : { gameBundles: gameRepos.forTable(ids), gameBundlesPending: pending.ids }), accessCode: codeValidity(t) };
  };
  /**
   * The validity of the code that approved this table, for its board (D-112): its hint, and the time left in ms
   * (null = forever, 0 or less = past its validity, while the table keeps working). Relative, so the table's clock
   * does not matter. Null when no code speaks for the table.
   */
  const codeValidity = (t: TableRecord) => {
    const c = codeOf(t);
    return c ? { hint: c.hint, expiresInMs: c.expiresAt === null ? null : c.expiresAt - clock() } : null;
  };
  /** Repository ids from a request body, each one known: unknown ids are an error, not silently dropped. */
  const repoIds = (v: unknown): string[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) fail(400, "repos must be a list of repository ids");
    const unknown = v.filter((id) => !gameRepos.repos.has(id));
    if (unknown.length) fail(400, `unknown repositories: ${unknown.join(", ")}`);
    return [...new Set(v as string[])];
  };
  const maxLogBytes = o.maxLogBytes ?? MAX_LOG_BYTES;
  const dataLimit = o.dataLimitBytes ?? 1024 * 1024 * 1024;
  /** The budget: the smaller of DATA_LIMIT_MB and the disk, less what the service's files take (and never more than the disk has free). */
  const statVolume = (use?: ReturnType<typeof store.usage>) => {
    if (o.statVolume) return o.statVolume();
    const vol = store.volume();
    if (use === undefined) use = store.usage(); // a scan of the logs directory: the console passes the one it has
    if (!vol || !use) return null;
    const own = use.database + use.snapshot + use.logs + use.aside;
    const total = Math.min(dataLimit, vol.total);
    return { total, free: Math.max(0, Math.min(vol.free, total - own)) };
  };
  const logBytes = () => {
    let n = 0;
    for (const l of logs.values()) n += l.meta.bytes;
    return n;
  };
  /** Storage for the console: the volume, the service's own files, and the log cap. Null without DATA_DIR. */
  const storage = () => {
    const use = store.usage();
    const vol = statVolume(use);
    if (!vol || !use) return null;
    return { ...vol, reserve: reserveFor(vol.total), ...use, logCap: maxLogBytes, logBytes: logBytes(), low: vol.free < reserveFor(vol.total) * 1.5 };
  };
  const lookups = perMinute(); // invite lookup rate limit per IP
  /** Each table's remote players and watchers from its last heartbeat (D-214); not stored. */
  const presence = new Map<string, { remote: number; remoteConnected: number; watchers: number }>();
  const iceFor = iceProvider(o.iceServers ?? [{ urls: "stun:stun.l.google.com:19302" }], o.cloudflareTurn ?? null);
  // Ask once at start, so a wrong or revoked key shows in the log now, not at the first remote player (D-211). A
  // failure is logged by the provider, and remote play goes on with STUN.
  if (o.cloudflareTurn) void iceFor().then((servers) => servers.some((x) => x.credential) && console.log("[cloud] Cloudflare TURN: relay credentials ready"));
  // Remote play signaling (D-020): tables hold a socket here; remote browsers get a session per invite.
  const tableSockets = new Map<string, WebSocket>();
  // by sha256(session id); `invite`: sha256 of the invite it came through, so the table can tell which invite was used (D-164)
  // `join`: the session of a phone that came with a board's QR code (D-405), not through an invite.
  // `answered`: the table has answered one of its offers (D-408), so it is, or was, a phone at the table.
  type RemoteSession = { tableId: string; expiresAt: number; invite?: string; join?: boolean; answered?: boolean; ws: WebSocket | null };
  const remoteSessions = new Map<string, RemoteSession>();
  const dropSession = persisted("session", remoteSessions, (v: { tableId: string; expiresAt: number; invite?: string; join?: boolean; answered?: boolean }) => ({ ...v, ws: null }));

  // ----- joining a table through the service with its board's QR code (D-405) -----
  // A connected table tells with every heartbeat the hash of the reference in its QR code's link (/t/<ref>#<key>).
  // The service finds the table by it and brokers the phone's connection, as for an invite. It never sees the key
  // (a link's fragment is not sent): what the phone may do at the table, the table decides. In memory only: a table
  // tells it again within a heartbeat of a restart here. A reference ends when the table sends another (its "New
  // code", or its restart), when it stops sending one, and while the table is not connected.
  const startedAt = clock();
  const joinLinks = o.joinLinks ?? /^https:\/\//i.test(o.publicUrl);
  const joinRefs = new Map<string, string>(); // sha256(reference) hex -> tableId
  const joinRefOf = new Map<string, string>(); // tableId -> sha256(reference) hex
  /** No heartbeat for this long: the table is off, and its QR code brings nobody (two missed beats and some slack). */
  const JOIN_REF_STALE_MS = 90_000;
  /** A phone's session lasts this long after it last connected; a game night is shorter. */
  const JOIN_SESSION_MS = 12 * 3600_000;
  /** Sessions of phones one table holds at most: its seats (eight) three times over, for phones that come and go. */
  const MAX_JOIN_SESSIONS = 24;
  const setJoinRef = (tableId: string, ref: string | null) => {
    const old = joinRefOf.get(tableId);
    if (old === (ref ?? undefined)) return;
    if (old) (joinRefs.delete(old), joinRefOf.delete(tableId));
    if (!ref || joinRefs.has(ref)) return; // another table's reference (2^-50): this one gets none, and makes a new one with its next code
    joinRefs.set(ref, tableId);
    joinRefOf.set(tableId, ref);
  };
  /**
   * The approved table a QR code's reference belongs to, and whether it is connected (heard within JOIN_REF_STALE_MS):
   * a table switched off for a moment keeps its reference here, so its phones are told to wait, not that the code is
   * old (D-408).
   */
  const tableForRef = (ref: string): { t: TableRecord; connected: boolean } | undefined => {
    if (!/^[A-Za-z0-9]{6,32}$/.test(ref)) return undefined;
    const t = tables.get(joinRefs.get(tokenKey(ref.toUpperCase())) ?? "");
    return t && t.status === "approved" ? { t, connected: clock() - (t.lastSeen ?? 0) < JOIN_REF_STALE_MS } : undefined;
  };
  /**
   * A phone's signalling socket for a board's QR code lives only to bring its connection (an offer, the table's
   * answer: seconds); one held open longer is closed, so sockets that never offer can't fill a table's sessions (D-408).
   */
  const JOIN_SIGNAL_MS = o.joinSignalMs ?? 60_000;
  /**
   * Joining's own limits (D-408, Klaus), apart from invites' (D-202): the phones of one Wi-Fi reach the service from
   * one address, and a party scans at once. Per address, the requests without a session (the /t/ page, a connection
   * with an unknown or new reference); per table, the new sessions; per session, its reconnects. A phone's reconnect
   * with its session counts against neither of the first two.
   */
  const JOIN_PER_ADDRESS = 40;
  const JOIN_PER_TABLE = 60;
  const JOIN_PER_SESSION = 30;
  const joins = perMinute();
  /** A name for a table that a phone's browser may keep its seat under: stable, and not the table's identity. */
  const joinScope = (tableId: string) => tokenKey(`join-scope:${tableId}`).slice(0, 16);
  /** The client's address; behind the ingress, the last X-Forwarded-For entry (the one the ingress added). */
  const proxies = new BlockList();
  if (o.trustProxy) {
    for (const c of o.trustProxy === true ? ["127.0.0.0/8", "::1/128", "10.42.0.0/16", "10.43.0.0/16"] : o.trustProxy) {
      const [net, bits] = c.split("/");
      proxies.addSubnet(net, Number(bits), isIPv6(net) ? "ipv6" : "ipv4");
    }
  }
  const fromProxy = (addr: string | undefined) => {
    if (!o.trustProxy || !addr) return false;
    const a = addr.replace(/^::ffff:/, "");
    return isIPv4(a) ? proxies.check(a, "ipv4") : isIPv6(a) && proxies.check(a, "ipv6");
  };
  const consoleHost = o.consoleUrl ? new URL(o.consoleUrl) : null;
  const auth = createAdminAuth(o.google ?? null, consoleHost?.origin ?? o.publicUrl);
  /** Where the console is; a cookie-authenticated change must come from there. */
  const consoleOrigin = consoleHost?.origin ?? new URL(o.publicUrl).origin;
  /** A request for the console's host (D-204); without CONSOLE_URL the one host is both. */
  const onConsole = (req: IncomingMessage) => !consoleHost || String(req.headers.host ?? "").toLowerCase() === consoleHost.host;
  const clientIp = (req: IncomingMessage) => {
    const xff = fromProxy(req.socket.remoteAddress) ? String(req.headers["x-forwarded-for"] ?? "").split(",").map((x) => x.trim()).filter(Boolean).pop() : "";
    return xff || req.socket.remoteAddress || "?";
  };
  const limited = (ip: string, max = 20) => lookups.hit(ip) > max;

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };
  const bearer = (req: IncomingMessage) => (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const tokenAdmin = (req: IncomingMessage) => !!o.adminToken && same(bearer(req), o.adminToken);
  /**
   * The signed-in admin (Google session) or a script holding ADMIN_TOKEN. A cookie-authenticated change must also come
   * from the console's origin: SameSite=Lax already keeps cross-site POSTs cookieless, this is the second layer (and
   * the one that stops a page on the public host, which is the same site as the console's host). A session counts only
   * on the console's host (D-204).
   */
  const admin = (req: IncomingMessage): { via: "google"; email: string } | { via: "token" } | null => {
    if (tokenAdmin(req)) return { via: "token" };
    const email = onConsole(req) ? auth.session(req) : null;
    if (!email) return null;
    const m = req.method ?? "GET";
    if (m !== "GET" && m !== "HEAD" && req.headers.origin !== consoleOrigin) return null;
    return { via: "google", email };
  };
  /** The news preview's secret address (D-454): made from the service's own secret, so it stays the same and is nowhere else. */
  const previewSecret = o.google?.cookieSecret ?? o.adminToken;
  const newsPreviewPath = previewSecret ? `/news/preview/${createHmac("sha256", previewSecret).update("news-preview").digest("base64url").slice(0, 32)}` : null;
  /** A lifetime from a request: positive and finite, else the default; never above the cap. */
  const lifetime = (v: unknown, fallback: number, cap: number) => {
    const n = Number(v);
    return Math.min(Number.isFinite(n) && n > 0 ? n : fallback, cap);
  };
  const tableFor = (req: IncomingMessage) => {
    const key = tokenKey(bearer(req));
    const id = tokenIndex.get(key);
    const x = id ? tables.get(id) : undefined;
    if (!x || x.status !== "approved" || !x.tokenHash || !same(x.tokenHash, key)) return undefined;
    // The table has its token: from now on nobody else gets one (D-483).
    if (x.tokenUnused) (delete x.tokenUnused, saveTable(x));
    return x;
  };
  /** The approved table a request comes from, by its token; else the request fails with 401. */
  const requireTable = (req: IncomingMessage) => tableFor(req) ?? fail(401, "unknown or revoked table");
  /** A table by id, for the console; else the request fails with 404. */
  const tableById = (id: string) => tables.get(id) ?? fail(404, "no such table");
  const body = async (req: IncomingMessage, limit = 64 * 1024): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    let n = 0;
    for await (const c of req) {
      n += (c as Buffer).length;
      if (n > limit) fail(413, "too large");
      chunks.push(c as Buffer);
    }
    return Buffer.concat(chunks);
  };
  /**
   * A request's JSON body: a plain object, or {} when empty. Anything else (`null`, a number, a list, a string) is a
   * 400 (D-357): every caller reads fields from it, and `null` failed there as a 500 with a stack in the log.
   */
  const jsonBody = async (req: IncomingMessage): Promise<Record<string, any>> => {
    const b = await body(req);
    const v: unknown = b.length ? JSON.parse(b.toString("utf8")) : {};
    if (!v || typeof v !== "object" || Array.isArray(v)) throw Object.assign(new Error("the body must be a JSON object"), { status: 400 });
    return v as Record<string, any>;
  };
  const dropLog = (id: string) => {
    logs.delete(id);
    store.delete("log", id);
    if (store.persistent) store.deleteLog(id);
  };
  /** A presented access code checked for a table; a wrong one is refused and counts against the address. */
  const presentCode = (raw: unknown, tableId: string, ip: string) => {
    const c = codeFor(raw);
    const status = check(c, tableId, clock());
    if (status === "accepted") return { c: c!, status };
    refuseCode(c);
    codeFailed(ip);
    return { c: null, status };
  };
  /** A table seen for the first time: waiting for approval, with the code shown on its board. */
  const newTable = (tableId: string, name: string, pairingCode: string): TableRecord => ({ tableId, name, status: "pending", pairingCode, tokenHash: null, lastSeen: null, metrics: {}, createdAt: clock(), repos: [], codeId: null });
  const logData = async (id: string) => {
    const l = logs.get(id);
    return l ? (l.data ?? (await store.readLog(id))) : null;
  };
  const prune = () => {
    const now = clock();
    const cutoff = now - settings.logRetentionDays * 86400_000;
    for (const [id, l] of logs) if (l.meta.uploadedAt < cutoff) dropLog(id);
    for (const [k, i] of invites) if (i.expiresAt < now) dropInvite(k);
    for (const [k, d] of downloadTokens) if (d.expiresAt < now) dropDownload(k);
    for (const [k, r] of remoteSessions) if (r.expiresAt < now) (r.ws?.close(4002, "expired"), dropSession(k));
    lookups.prune(now);
    joins.prune(now);
    codeFailures.prune(now);
    keyFailures.prune(now);
    // Game keys too, by the same rule (D-362).
    for (const k of [...gameKeys.values()]) if (keyStale(k, now)) removeGameKey(k);
    // Codes expired or revoked more than a year ago go, unless a table still uses one (D-113).
    for (const c of [...codes.values()]) {
      const t = c.tableId ? tables.get(c.tableId) : undefined;
      if (!stale(c, t?.status === "approved" && t.codeId === c.id, now)) continue;
      removeCode(c);
    }
    prunePending();
  };
  const removeCode = (c: AccessCode) => {
    codes.delete(c.id);
    codeByHash.delete(c.hash);
    store.delete("code", c.id);
    for (const t of tables.values()) if (t.codeId === c.id) (t.codeId = null, saveTable(t));
  };
  const prunePending = () => {
    for (const [id, t] of tables) if (t.status === "pending" && (t.lastHello ?? t.createdAt) < clock() - PENDING_TTL_MS) tables.delete(id);
  };
  /**
   * Remove a table's record (D-115, D-353): its access code is freed (it stays valid until its own expiry, unless the
   * housekeeping pass revoked it first), its invites and remote sessions end, and its socket closes. Its logs stay
   * (they follow log retention) unless `withLogs`.
   */
  const removeTable = (t: TableRecord, withLogs = false) => {
    for (const x of codes.values()) if (x.tableId === t.tableId) unbindCode(x);
    for (const [k, i] of invites) if (i.tableId === t.tableId) dropInvite(k);
    for (const [k, r] of remoteSessions) if (r.tableId === t.tableId) (r.ws?.close(4002, "table deleted"), dropSession(k));
    setJoinRef(t.tableId, null);
    let logsDeleted = 0;
    if (withLogs) for (const l of [...logs.values()]) if (l.meta.tableId === t.tableId) (dropLog(l.meta.id), logsDeleted++);
    if (t.tokenHash) tokenIndex.delete(t.tokenHash);
    tableSockets.get(t.tableId)?.close(4001, "removed");
    presence.delete(t.tableId);
    relayUse.removeTable(t.tableId); // its relay counts go with it; the service's totals keep them (D-407)
    seenOnly.delete(t);
    tables.delete(t.tableId);
    store.delete("table", t.tableId);
    return logsDeleted;
  };
  /**
   * The daily housekeeping pass (D-353), also at start: paired tables without contact for the retention period and
   * pairing requests older than theirs are removed, each one logged. A table an admin had disconnected loses its
   * access code too, which is revoked, so that it can't pair itself again; an approved table's code is only freed.
   * It reads lastSeen from memory, which is newer than the store's (D-348). Returns what it removed, for the tests.
   */
  const housekeeping = () => {
    const now = clock();
    const removed: { tableId: string; name: string; status: TableRecord["status"]; lastSeen: number | null; revokedCodes: string[] }[] = [];
    for (const t of [...tables.values()]) {
      if (fate(t, now, retention) !== "remove") continue;
      const seen = t.lastSeen === null ? "never" : new Date(t.lastSeen).toISOString();
      const revokedCodes: string[] = [];
      if (t.status === "pending") {
        console.log(`[cloud] removed pairing request ${t.tableId} "${t.name}": waiting since ${new Date(t.createdAt).toISOString()}, nobody approved it in ${retention.pendingDays} days`);
      } else {
        if (t.status === "revoked") {
          for (const c of codes.values()) {
            if (c.tableId !== t.tableId && c.id !== t.codeId) continue;
            const was = !!c.revokedAt;
            revokeCode(c, `revoked when the disconnected table was removed after ${retention.days} days`);
            if (!was) revokedCodes.push(c.id);
          }
        }
        const codeNote = revokedCodes.length ? `; its access code ${revokedCodes.join(", ")} is revoked` : "";
        console.log(`[cloud] removed table ${t.tableId} "${t.name}" (${t.status}): last seen ${seen}, no contact for ${retention.days} days; its logs stay${codeNote}`);
        removedTables.set(t.tableId, { removedAt: now, days: retention.days });
        store.put("removed", t.tableId, removedTables.get(t.tableId));
      }
      removeTable(t);
      removed.push({ tableId: t.tableId, name: t.name, status: t.status, lastSeen: t.lastSeen, revokedCodes });
    }
    for (const [id, r] of removedTables) if (r.removedAt < now - REMOVED_MEMORY_DAYS * 86400_000) forgetRemoved(id);
    return removed;
  };
  const pendingCount = () => {
    let n = 0;
    for (const t of tables.values()) if (t.status === "pending") n++;
    return n;
  };
  const zip = (res: ServerResponse, data: Buffer) => {
    res.writeHead(200, { "content-type": "application/zip" });
    res.end(data);
  };
  /** A lifetime from now: the stored and the reported expiry are the same instant. */
  const expiry = (ms: number) => {
    const at = clock() + ms;
    return { at, iso: new Date(at).toISOString() };
  };
  const pruneTimer = setInterval(prune, 600_000);
  pruneTimer.unref();
  const relayTimer = o.relayFlushMs === 0 ? null : setInterval(() => relayUse.flush(), o.relayFlushMs ?? 60_000);
  relayTimer?.unref();
  housekeeping();
  const housekeepingTimer = o.housekeepingMs === 0 ? null : setInterval(housekeeping, o.housekeepingMs ?? HOUSEKEEPING_MS);
  housekeepingTimer?.unref();

  /** A request target URL can't parse (e.g. "//[") must answer 400, not throw: an unhandled rejection exits Node. */
  const parseUrl = (req: IncomingMessage) => {
    try {
      return new URL(req.url ?? "/", "http://cloud");
    } catch {
      return null;
    }
  };

  const server = createServer(async (req, res) => {
    const url = parseUrl(req);
    if (!url) return json(res, 400, { error: "bad request target" });
    const p = url.pathname;
    // HEAD is answered like GET (Node drops the body): uptime monitors on this cluster can only send HEAD.
    const m = req.method === "HEAD" ? "GET" : (req.method ?? "GET");
    let match: RegExpMatchArray | null;
    try {
      // {status, version}: the deploy smoke test and the cluster's version-exporter read the version (APP_VERSION, "dev" outside a release build).
      if (p === "/health") return json(res, 200, { status: "ok", version: appVersion() });
      if (m === "GET" && ICONS[p]) {
        res.writeHead(200, { "content-type": ICONS[p], "cache-control": "public, max-age=86400" });
        return res.end(await readFile(PUBLIC_DIR + p.slice(1)));
      }
      if (m === "GET" && (p === "/llms.txt" || p === "/llms-full.txt" || p === "/docs/game-development.md" || p === "/docs/players-come-and-go.md" || p === "/docs/local-docker.md" || INSTALL_GUIDES[p])) {
        // Public: what anyone (a person or a language model) needs to write a game for Game Table (D-160) or to install
        // it locally (D-174, the packages D-257).
        const text =
          INSTALL_GUIDES[p] ? await readFile(INSTALL_GUIDES[p], "utf8")
          : p === "/llms.txt" ? await readFile(LLMS_TXT, "utf8")
          : p === "/docs/game-development.md" ? await readFile(GAME_GUIDE, "utf8")
          : p === "/docs/players-come-and-go.md" ? await readFile(PLAYERS_GUIDE, "utf8")
          : p === "/docs/local-docker.md" ? await readFile(LOCAL_RUNBOOK, "utf8")
          : [await readFile(LLMS_TXT, "utf8"), await readFile(GAME_GUIDE, "utf8"), await readFile(PLAYERS_GUIDE, "utf8"), await readFile(LOCAL_RUNBOOK, "utf8")].join("\n\n---\n\n");
        res.writeHead(200, { "content-type": `${p.endsWith(".md") ? "text/markdown" : "text/plain"}; charset=utf-8`, "cache-control": "public, max-age=300", "access-control-allow-origin": "*" });
        return res.end(text);
      }
      if (m === "GET" && p === "/terms") {
        // The website's terms of service (D-197), linked beside the version label at the foot of the website.
        res.writeHead(200, { ...HTML_HEADERS, "cache-control": "no-cache" });
        return res.end((await readFile(TERMS_PAGE, "utf8")).replace("{{version}}", versionLabel()));
      }
      if (consoleHost && onConsole(req)) {
        // The console's host (D-204) serves the console and sign-in, nothing of the public website. "/" is where
        // logout lands and where anonymous visitors to /admin go: a page with a Sign in link, never a bounce to Google.
        if (m === "GET" && p === "/") {
          if (auth.session(req)) {
            res.writeHead(302, { location: "/admin", "cache-control": "no-store" });
            return res.end();
          }
          const note = url.searchParams.has("signed-out") ? `<p class="muted">You are signed out.</p>` : "";
          const signIn = auth.enabled ? `<a class="btn" href="/auth/google/login">Sign in with Google</a>` : `<a class="btn" href="/admin">Open the console</a>`;
          return sendPage(res, 200, "Game Table Console", `${note}<p>${signIn}</p><p class="faint"><a href="${esc(o.publicUrl)}/">Game Table website</a></p>`);
        }
        if (p !== "/admin" && p !== "/admin/" && !p.startsWith("/admin/api/") && !p.startsWith("/auth/")) return json(res, 404, { error: "not found" });
      } else if (consoleHost && (p === "/admin" || p === "/admin/" || p.startsWith("/auth/"))) {
        // The console moved: send people there, and remove a session cookie left on this host from before.
        res.writeHead(302, { location: `${consoleHost.origin}${p}${url.search}`, "cache-control": "no-store", "set-cookie": auth.clearSession });
        return res.end();
      }
      if (await auth.handle(req, res, p)) return;
      const article = newsArticle(p);
      if (m === "GET" && (p in SITE_PAGES || gameRoute(p) || article || isSiteDoc(p))) {
        // The public website (D-176), its landing page, the developers' page (D-312) and the questions and answers (D-320); "/" is also where logout lands (200, never a bounce to Google) when the console has no
        // host of its own. The admin sign-in is a small link in the top right corner; with CONSOLE_URL this host can't
        // see the session, so it is a plain link to the console's host.
        const signedIn = consoleHost ? null : auth.session(req);
        const note = url.searchParams.has("signed-out") ? `<p class="note-toast" role="status">You are signed out.</p>` : "";
        const admin = consoleHost
          ? `<a id="admin-link" href="${esc(consoleHost.origin)}/">Admin</a>`
          : signedIn
            ? `<a id="admin-link" href="/admin" title="Signed in as ${esc(signedIn)}">Console</a>`
            : auth.enabled
              ? `<a id="admin-link" href="/auth/google/login">Admin</a>`
              : `<a id="admin-link" href="/admin">Admin</a>`;
        // The version label is part of the public page (and checked by the deploy's smoke test).
        const preview = o.previewBanner !== true ? "" : `<div class="preview-sash" role="note" aria-label="Preview: Game Table is not live yet"><span>PREVIEW / DRAFT<small>NOT LIVE YET</small></span></div>`;
        // A permalink that leads nowhere is one kept page, whatever its address says (D-496).
        const entry = article ? newsEntry(article) : undefined;
        const page = await sitePage(article ? (entry ? (newsHref(entry) as SiteRoute) : NEWS_GONE) : (p as SiteRoute));
        const version = versionLabel();
        const html = page.html.replace("{{admin}}", admin).replace("{{note}}", note).replace("{{preview}}", preview).replace("{{version}}", version).replaceAll("{{base}}", o.publicUrl.replace(/\/+$/, ""));
        return sendHtml(req, res, html, page, [admin, note, preview, version].join("\n"), article && !entry ? 404 : 200);
      }
      // What is not out yet, for whoever has the address (D-454): never kept, never indexed.
      if (m === "GET" && newsPreviewPath && p.startsWith("/news/preview/") && same(p, newsPreviewPath)) {
        const [shell, page] = await Promise.all(["shell.html", "news.html"].map((f) => readFile(`${SITE_PAGES_DIR}${f}`, "utf8")));
        const html = fillNewsPreview(assembleSitePage(shell!, page!, "/news")).replace("{{admin}}", "").replace("{{note}}", "").replace("{{preview}}", "").replace("{{version}}", versionLabel());
        res.writeHead(200, { ...HTML_HEADERS, "x-robots-tag": "noindex, nofollow" });
        return res.end(html);
      }
      // The news as an RSS 2.0 feed (D-394): the entries of the page "/news", with absolute links from PUBLIC_URL.
      if (m === "GET" && p === FEED_PATH) {
        res.writeHead(200, { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" });
        return res.end(newsFeed(o.publicUrl));
      }
      // The desktop images (D-390): only the pictures docs/install/wallpapers/README.md lists, from that folder.
      if (m === "GET" && (match = p.match(/^\/site\/wallpapers\/([a-z0-9-]+\.jpg)$/))) {
        const file = await wallpaperFile(match[1]!);
        if (!file) return json(res, 404, { error: "not found" });
        res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" });
        return res.end(await readFile(file));
      }
      // The pictures: the website's own, a game page's carousel (games/<id>/), its rules' (rules/<id>/…, D-344) and the
      // news entries' (news/, D-394).
      if (m === "GET" && (match = p.match(/^\/site\/((?:(?:games|rules)\/[a-z0-9-]+\/(?:[a-z0-9-]+\/){0,2}|news\/)?[a-z0-9-]+)\.(webp|png|svg|jpg)$/))) {
        try {
          const body = await readFile(`${SITE_DIR}${match[1]}.${match[2]}`);
          res.writeHead(200, { "content-type": SITE_TYPES[match[2]]!, "cache-control": "public, max-age=86400" });
          return res.end(body);
        } catch {
          return json(res, 404, { error: "not found" });
        }
      }
      if (m === "GET" && (p === "/admin" || p === "/admin/")) {
        // With Google sign-in configured the portal is for signed-in admins only; anonymous visitors go to the public
        // page with its Sign in link (the deploy smoke test asserts this 302 as an auth-enforcement check).
        if (auth.enabled && !auth.session(req)) {
          res.writeHead(302, { location: "/", "cache-control": "no-store" });
          return res.end();
        }
        res.writeHead(200, HTML_HEADERS);
        return res.end((await readFile(ADMIN_PAGE, "utf8")).replace("{{version}}", versionLabel()).replaceAll("{{repo}}", REPO_URL).replace("{{repoFetchMs}}", String(Math.round((o.gameRepoFetchMs ?? 60_000) / 2))));
      }

      // ----- tables -----
      if (m === "POST" && p === "/api/tables/hello") {
        // Unauthenticated, so bounded: per address (a waiting table polls 12 times a minute; several may share a
        // home's address) and in total, or a flood of invented table ids would fill the pod's memory.
        const ip = clientIp(req);
        if (limited(`hello:${ip}`, 60)) return json(res, 429, { error: "too many requests; wait a minute" });
        const b = await jsonBody(req);
        const tableId = String(b.tableId ?? "");
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(tableId)) return json(res, 400, { error: "tableId required" });
        const name = String(b.name ?? "Game Table").slice(0, 60);
        let t = tables.get(tableId);
        // A pre-approved access code (D-113) approves a new or waiting table at once. A disconnected table stays
        // disconnected (only Reconnect in the console undoes that), and an approved one already has what it needs.
        const presented = presentsCode(b.accessCode);
        let codeStatus: CodeStatus | undefined;
        if (presented && (!t || t.status === "pending")) {
          if (codeBlocked(ip)) return json(res, 429, { error: "too many wrong access codes; wait a minute" });
          const { c, status } = presentCode(b.accessCode, tableId, ip);
          codeStatus = status;
          if (c) {
            t ??= newTable(tableId, name, "");
            tables.set(tableId, t);
            Object.assign(t, { name, status: "approved", pairingCode: "", lastHello: undefined, repos: [], codeId: c.id });
            useCode(c, t);
            saveTable(t);
            forgetRemoved(tableId);
          }
        }
        // A disconnected table still hears about its code (say, that it was revoked), but the code changes nothing.
        if (presented && t?.status === "revoked" && !codeBlocked(ip)) {
          codeStatus = check(codeFor(b.accessCode), tableId, clock());
          if (codeStatus !== "accepted") codeFailed(ip);
        }
        const withCode = (x: Record<string, unknown>) => (codeStatus ? { ...x, code: { status: codeStatus } } : x);
        if (!t) {
          if (pendingCount() >= MAX_PENDING) {
            prunePending();
            if (pendingCount() >= MAX_PENDING) return json(res, 503, { error: "too many tables waiting for approval; try again later" });
          }
          t = newTable(tableId, name, newCode(6));
          tables.set(tableId, t);
        }
        if (t.status === "revoked") return json(res, 403, withCode({ status: "revoked" }));
        if (t.status === "pending") {
          t.lastHello = clock();
          // A table the service removed for want of contact (D-353): its board says so beside the new pairing code.
          const gone = removedTables.get(tableId);
          return json(res, 202, withCode({ status: "pending", pairingCode: t.pairingCode, ...(gone ? { removed: { days: gone.days, removedAt: gone.removedAt } } : {}) }));
        }
        // Approved: the token is handed out on the first hello after approval, and only its hash is kept. A table that
        // never used it and asks again didn't get the answer (D-483): it gets a new one, and the old one ends.
        if (!t.tokenHash || (t.tokenUnused && !bearer(req))) {
          if (t.tokenHash) tokenIndex.delete(t.tokenHash);
          const token = randomToken();
          t.tokenUnused = true;
          t.tokenHash = tokenKey(token);
          tokenIndex.set(t.tokenHash, t.tableId);
          saveTable(t);
          return json(res, 200, withCode({ status: "approved", tableToken: token, config: tableConfig(t) }));
        }
        if (!same(tokenKey(bearer(req)), t.tokenHash)) return json(res, 200, withCode({ status: "approved", tokenIssued: true }));
        // The table proved it holds the token, so it may hear it again.
        return json(res, 200, withCode({ status: "approved", tableToken: bearer(req), config: tableConfig(t) }));
      }
      if (m === "POST" && p === "/api/tables/heartbeat") {
        requireTable(req);
        const b = await jsonBody(req);
        // Looked up again after the body: the table may have been disconnected or deleted while it arrived, and must
        // not be written back or given a code then.
        const t = requireTable(req);
        t.lastSeen = clock();
        const was = { metrics: JSON.stringify(t.metrics), codeId: t.codeId };
        // Numbers only (the console shows them, D-214): a table can't put text, let alone markup, on the console.
        if (b.metrics && typeof b.metrics === "object" && !Array.isArray(b.metrics)) {
          t.metrics = Object.fromEntries(
            Object.entries(b.metrics as Record<string, unknown>)
              .filter(([k, v]) => /^\w{1,40}$/.test(k) && typeof v === "number" && Number.isFinite(v) && v >= 0)
              .slice(0, 20),
          ) as Record<string, number>;
        }
        // Who plays from elsewhere right now (D-214): counts only, kept in memory, shown while the table is online.
        const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1000 ? (v as number) : 0);
        if (b.presence && typeof b.presence === "object") presence.set(t.tableId, { remote: count(b.presence.remote), remoteConnected: count(b.presence.remoteConnected), watchers: count(b.presence.watchers) });
        // An approved table may present an access code too (typed on its board later): it then belongs to that code,
        // which decides its repositories from now on (D-113). A code it had before is freed.
        let codeStatus: CodeStatus | undefined;
        if (presentsCode(b.accessCode) && !codeBlocked(clientIp(req))) {
          const { c, status } = presentCode(b.accessCode, t.tableId, clientIp(req));
          codeStatus = status;
          if (c) {
            const old = codeOf(t);
            if (old && old.id !== c.id && old.tableId === t.tableId) unbindCode(old);
            t.codeId = c.id;
            useCode(c, t);
          }
        }
        if (t.codeId !== was.codeId || JSON.stringify(t.metrics) !== was.metrics) saveTable(t);
        else seenOnly.add(t);
        // Its remote connections, direct or relayed, with their time and bytes (D-407): numbers only, each checked.
        // A table from before that sends none, and the console says so; the answer names the ended ones it counted.
        const relayDone = b.relay && typeof b.relay === "object" ? relayUse.report(t.tableId, b.relay).done : (relayUse.silent(t.tableId), null);
        // The reference of the table's QR code, hashed (D-405); a table that sends none (an older one, or one that
        // lets phones join on its own network only) has none here. The answer tells the table that its QR code may
        // point here, and at which address.
        const ref = joinLinks && typeof b.join?.ref === "string" && /^[0-9a-f]{64}$/.test(b.join.ref) ? (b.join.ref as string) : null;
        setJoinRef(t.tableId, ref);
        const joins = joinLinks && ref !== null && joinRefs.get(ref) === t.tableId;
        return json(res, 200, { config: tableConfig(t), ...(codeStatus ? { code: { status: codeStatus } } : {}), ...(joins ? { join: { url: o.publicUrl } } : {}), ...(relayDone ? { relay: { done: relayDone } } : {}) });
      }
      if (m === "GET" && (match = p.match(/^\/api\/tables\/bundles\/([0-9a-f]{64})$/))) {
        // Only the bundles of this table's repositories: a table can't fetch games it was not given.
        const t = requireTable(req);
        const data = gameRepos.payloadFor(reposFor(t), match[1]);
        if (!data) return json(res, 404, { error: "no such bundle for this table" });
        res.writeHead(200, { "content-type": "application/gzip", "cache-control": "no-store" });
        return res.end(data);
      }
      // ----- game keys (D-362): the current bundles of the private repositories a key reaches, for the packages' starter -----
      if (m === "GET" && (match = p.match(/^\/api\/game-keys\/bundles(?:\/([0-9a-f]{64}))?$/))) {
        const ip = clientIp(req);
        if (keyFailures.count(ip) >= MAX_GAME_KEY_FAILURES || limited(`gamekey:${ip}`, MAX_GAME_KEY_REQUESTS)) return json(res, 429, { error: "too many requests; wait a minute" });
        const k = keyFor(req);
        // Wrong, expired and revoked keys get the same answer, so a guess learns nothing about which keys exist.
        if (!keyUsable(k, clock())) {
          keyFailures.hit(ip);
          res.setHeader("www-authenticate", 'Bearer realm="game keys"');
          return json(res, 401, { error: "game key not accepted: wrong, expired or revoked" });
        }
        const offered = gameRepos.forGameKey(keyRepoNames(k));
        k.lastUsedAt = clock();
        if (!match[1]) {
          saveGameKey(k);
          return json(res, 200, {
            format: "game-table-game-key/1",
            key: { prefix: k.prefix, expiresAt: k.expiresAt, expires: new Date(k.expiresAt).toISOString() },
            bundles: offered,
          });
        }
        // Only a current bundle of a repository in the key's scope: no old versions are kept (Klaus), and an unknown
        // hash and one outside the scope are answered alike.
        const b = offered.find((x) => x.hash === match![1]);
        const data = b ? gameRepos.payloadFor([b.id], b.hash) : null;
        if (!b || !data) {
          saveGameKey(k);
          return json(res, 404, { error: "no such bundle for this key" });
        }
        // (HEAD, which uptime monitors send, is answered like GET but downloads nothing, so it isn't counted.)
        if (req.method !== "HEAD") {
          k.downloads++;
          k.recent = [{ at: clock(), repo: b.source, commit: b.commit }, ...k.recent].slice(0, RECENT_DOWNLOADS);
        }
        saveGameKey(k);
        if (req.method !== "HEAD") console.log(`[cloud] game key ${k.prefix}… (${k.name || "no name"}): downloaded ${b.source} ${b.commit} (bundle ${b.hash.slice(0, 12)})`);
        res.writeHead(200, { "content-type": "application/gzip", "cache-control": "no-store", "content-length": String(data.length) });
        return res.end(data);
      }
      if (m === "PUT" && (match = p.match(/^\/api\/tables\/logs\/([\w-]+)$/))) {
        const owner = requireTable(req);
        if (logs.get(match[1]) && logs.get(match[1])!.meta.tableId !== owner.tableId) return json(res, 409, { error: "a log with this id belongs to another table" });
        const data = await body(req, 50 * 1024 * 1024);
        // Checked again once the body is here: another table may have uploaded this id meanwhile, or this one been
        // disconnected.
        const t = requireTable(req);
        const existing = logs.get(match[1]);
        if (existing && existing.meta.tableId !== t.tableId) return json(res, 409, { error: "a log with this id belongs to another table" });
        const gameId = String(url.searchParams.get("gameId") ?? "");
        // Bounded in total, and on disk by the volume's free space: the oldest logs make room for the new one, and the
        // reserve stays free for the database (D-114). Re-uploading the same id replaces it.
        let total = logBytes();
        const vol = statVolume();
        let free = vol ? vol.free : Infinity;
        const reserve = vol ? reserveFor(vol.total) : 0;
        const fits = () => total + data.length <= maxLogBytes && free - data.length >= reserve;
        // Larger than all the room there could be: refuse before dropping anything, the earlier copy of this log too
        // (D-279). The table keeps its copy.
        if (data.length > maxLogBytes || free + total - data.length < reserve) {
          console.warn(`[cloud] log ${match[1]} (${data.length} bytes) refused: not enough room on the volume`);
          return json(res, 507, { error: "the service's storage is full; the table keeps its own copy" });
        }
        // The earlier copy of this log is replaced by the new file; the oldest others make room. Nothing goes until the
        // new file is written: a write that fails (a full or failing disk) loses no log (D-279).
        if (existing) {
          total -= existing.meta.bytes;
          free += existing.meta.bytes;
        }
        const evict: string[] = [];
        for (const l of [...logs.values()].sort((a, b) => a.meta.uploadedAt - b.meta.uploadedAt)) {
          if (fits()) break;
          if (l.meta.id === match[1]) continue;
          evict.push(l.meta.id);
          total -= l.meta.bytes;
          free += l.meta.bytes;
        }

        // What the log says about itself (D-116); logs in the old format have only the query's game and kind.
        const run = await readRunMeta(data);
        const meta: LogRecordMeta = {
          ...run,
          id: match[1],
          tableId: t.tableId,
          gameId: run.gameId ?? gameId,
          simulation: run.simulation ?? url.searchParams.get("simulation") === "1",
          bytes: data.length,
          uploadedAt: clock(),
        };
        if (store.persistent) await store.writeLog(meta.id, data); // the file first: a record never points at a missing file
        for (const id of evict) dropLog(id);
        store.put("log", meta.id, meta);
        logs.set(meta.id, { meta, data: store.persistent ? null : data });
        return json(res, 201, { ok: true });
      }
      if (m === "POST" && p === "/api/tables/invites") {
        const t = requireTable(req);
        const b = await jsonBody(req);
        // Live invites per table are capped (D-202): each lasts up to a day, in memory and in the store.
        const now = clock();
        if ([...invites.values()].filter((i) => i.tableId === t.tableId && !i.used && i.expiresAt > now).length >= MAX_INVITES) {
          return json(res, 429, { error: "too many open invites for this table; wait until some expire" });
        }
        const exp = expiry(lifetime(b.ttlMinutes, 120, 24 * 60) * 60_000);
        // 8 letters (D-379); an invite made before keeps working until it expires (at most a day): lookups take any.
        let token = newInviteCode();
        while (invites.has(tokenKey(token))) token = newInviteCode();
        const inv = { tableId: t.tableId, expiresAt: exp.at, used: false };
        invites.set(tokenKey(token), inv);
        store.put("invite", tokenKey(token), inv);
        return json(res, 201, { token, url: `${o.publicUrl}/i/${token}`, expiresAt: exp.iso });
      }
      if (m === "GET" && (match = p.match(/^\/i\/([A-Za-z0-9]{1,12})$/))) {
        if (limited(clientIp(req))) return json(res, 429, { error: "too many attempts; wait a minute" });
        const inv = invites.get(tokenKey(match[1].toUpperCase()));
        // A used invite still serves the page: the player who claimed it reconnects with their session.
        if (!inv || inv.expiresAt < clock()) return sendPage(res, 404, "Invite not found", `<p>This invite has expired or the code is wrong. Ask for a new one.</p>`);
        res.writeHead(200, HTML_HEADERS); // never framed, like every other page (D-279)
        return res.end(await readFile(REMOTE_PAGE));
      }
      if (m === "GET" && /^\/t\/[A-Za-z0-9]{6,32}$/.test(p)) {
        // The page behind a board's QR code (D-405). The same page for every reference, also an old one: a phone
        // already at the table reloads it and comes back with its session, and whether a reference is current is
        // said when the page connects (/api/remote/ws), not here, so asking this address tells nothing.
        if (joins.hit(`address:${clientIp(req)}`) > JOIN_PER_ADDRESS) return json(res, 429, { error: "too many attempts; wait a minute" });
        res.writeHead(200, { ...HTML_HEADERS, "cache-control": "no-cache" });
        return res.end(await readFile(JOIN_PAGE));
      }
      if (m === "GET" && p === "/remote-sw.js") {
        // The remote page's service worker routes board and deck files over the WebRTC channel.
        res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "service-worker-allowed": "/", "cache-control": "no-cache" });
        return res.end(await readFile(REMOTE_SW));
      }

      // ----- admin -----
      if (p.startsWith("/admin/api/")) {
        const who = admin(req);
        if (!who) return json(res, 401, { error: "sign in required", signIn: auth.enabled ? "/auth/google/login" : null });
        if (m === "GET" && p === "/admin/api/me") return json(res, 200, who);
        if (m === "GET" && p === "/admin/api/news-preview" && newsPreviewPath) {
          // The console's News preview link (D-454): on to the secret address on the website.
          res.writeHead(302, { location: `${o.publicUrl.replace(/\/+$/, "")}${newsPreviewPath}`, "cache-control": "no-store", "referrer-policy": "no-referrer" });
          return res.end();
        }
        if (m === "GET" && p === "/admin/api/tables") {
          return json(
            res,
            200,
            [...tables.values()].map((t) => {
              const { tokenHash, lastHello, ...shown } = t;
              const c = codeOf(t);
              return {
                ...shown,
                repos: reposFor(t),
                // "code": the access code's scope decides, and the console shows the ticks read-only (D-113).
                reposFrom: c ? "code" : "table",
                code: c ? { id: c.id, hint: c.hint, label: c.label, state: codeState(c, clock()), pastValidity: t.status === "approved" && isExpired(c, clock()) } : null,
                online: online(t),
                presence: online(t) ? (presence.get(t.tableId) ?? null) : null,
                // When the table ages out (D-353); "warn" from 30 days before, when the console shows the date.
                removeAt: removalAt(t, retention),
                removal: fate(t, clock(), retention) === "keep" ? null : "warn",
              };
            }),
          );
        }
        if (m === "POST" && (match = p.match(/^\/admin\/api\/tables\/pair\/([A-Z0-9]{6})$/))) {
          // The console ticks the extra-game repositories this table gets as it approves it (D-097).
          const repos = repoIds((await jsonBody(req)).repos);
          const t = [...tables.values()].find((x) => x.status === "pending" && x.pairingCode === match![1]);
          // Approving twice (Enter and a click) is no error worth a red line (D-340): the table is approved already.
          const done = t ? null : [...tables.values()].find((x) => x.status === "approved" && x.pairingCode === match![1]);
          if (done) return json(res, 200, { tableId: done.tableId, status: done.status, repos: done.repos, already: true, name: done.name });
          if (!t) return json(res, 404, { error: "no table waiting with that pairing code" });
          t.status = "approved";
          t.repos = repos;
          t.codeId = null;
          saveTable(t);
          forgetRemoved(t.tableId);
          return json(res, 200, { tableId: t.tableId, status: t.status, repos: t.repos });
        }
        if (m === "POST" && p.startsWith("/admin/api/tables/pair/")) {
          return json(res, 400, { error: "a pairing code is the 6 letters and digits shown on the table's board" });
        }
        if (m === "PUT" && (match = p.match(/^\/admin\/api\/tables\/([\w-]+)\/repos$/))) {
          const t = tableById(match[1]);
          const c = codeOf(t);
          if (c) return json(res, 409, { error: `this table's games come from its access code ${c.label ? `"${c.label}"` : c.hint + "…"}; change the code's scope instead` });
          t.repos = repoIds((await jsonBody(req)).repos);
          saveTable(t);
          return json(res, 200, { tableId: t.tableId, repos: t.repos });
        }
        if (m === "GET" && p === "/admin/api/repos") return json(res, 200, { repos: gameRepos.list(), token: !!o.gameRepoToken });
        if (m === "POST" && p === "/admin/api/repos") {
          const b = await jsonBody(req);
          let r;
          try {
            r = gameRepos.add(String(b.repo ?? "") + (b.ref ? `@${String(b.ref)}` : ""));
          } catch (e) {
            throw Object.assign(e as Error, { status: (e as { status?: number }).status ?? 400 });
          }
          store.put("repo", specOf(r), { id: r.id, addedAt: r.addedAt });
          await gameRepos.refresh(r.id); // the console shows at once whether it worked; the repository stays listed either way
          return json(res, 201, gameRepos.list().find((x) => x.id === r.id));
        }
        if (m === "POST" && (match = p.match(/^\/admin\/api\/repos\/([\w-]+)\/refresh$/))) {
          await gameRepos.refresh(match[1]);
          return json(res, 200, gameRepos.list().find((x) => x.id === match![1]));
        }
        if (m === "DELETE" && (match = p.match(/^\/admin\/api\/repos\/([\w-]+)$/))) {
          const gone = gameRepos.repos.get(match[1]);
          if (!gameRepos.remove(match[1])) return json(res, 404, { error: "no such repository" }); // a deploy-time one throws 409
          store.delete("repo", specOf(gone!));
          // Tables lose its games at their next heartbeat.
          for (const t of tables.values()) {
            if (!t.repos.includes(match[1])) continue;
            t.repos = t.repos.filter((id) => id !== match![1]);
            saveTable(t);
          }
          return json(res, 200, { ok: true });
        }
        if (m === "POST" && (match = p.match(/^\/admin\/api\/tables\/([\w-]+)\/revoke$/))) {
          const t = tableById(match[1]);
          disconnect(t);
          return json(res, 200, { tableId: t.tableId, status: t.status });
        }
        if (m === "DELETE" && (match = p.match(/^\/admin\/api\/tables\/([\w-]+)$/))) {
          // Remove a table for good (D-115): only one that is disconnected or still waiting, never one that is online.
          // Its access code is freed; its logs stay unless ?logs=1. If that PC says hello again, it is a new table.
          const t = tableById(match[1]);
          if (t.status === "approved") return json(res, 409, { error: "disconnect the table first" });
          const logsDeleted = removeTable(t, url.searchParams.get("logs") === "1");
          return json(res, 200, { ok: true, logsDeleted });
        }
        if (m === "POST" && (match = p.match(/^\/admin\/api\/tables\/([\w-]+)\/reconnect$/))) {
          // Undo a disconnect: the same table, approved again. It picks up a new token at its next hello (D-085).
          const t = tableById(match[1]);
          if (t.status !== "revoked") return json(res, 409, { error: `the table is ${t.status}, not disconnected` });
          t.status = "approved";
          // A revoked code no longer speaks for the table: it comes back with its own ticks (none until an admin ticks some).
          if (codeOf(t)?.revokedAt) t.codeId = null;
          saveTable(t);
          return json(res, 200, { tableId: t.tableId, status: t.status });
        }
        if (m === "GET" && p === "/admin/api/metrics") {
          const all = [...tables.values()];
          const sum = (k: string) => all.reduce((a, t) => a + (t.metrics[k] ?? 0), 0);
          const now = all.filter(online).map((t) => presence.get(t.tableId));
          return json(res, 200, { tables: all.length, remoteNow: now.reduce((a, p) => a + (p?.remoteConnected ?? 0), 0), watchersNow: now.reduce((a, p) => a + (p?.watchers ?? 0), 0), gamesPlayed: sum("gamesPlayed"), gamesTerminated: sum("gamesTerminated"), totalGameMs: sum("totalGameMs"), simulations: sum("simulations"), storage: storage() });
        }
        if (m === "GET" && p === "/admin/api/relay-use") {
          // How much the relay is used, and whether it works right now (D-407). Asking also renews Cloudflare's
          // credentials when they are due (at most once a minute after a failure), so the state is today's and not
          // the last remote player's; the answer does not wait for it.
          void iceFor().catch(() => {});
          const names = new Map([...tables.values()].filter((t) => t.status !== "pending").map((t) => [t.tableId, t.name]));
          return json(res, 200, { relay: iceFor.state(), freeGb: o.relayFreeGb ?? RELAY_FREE_GB, ...relayUse.view(names) });
        }
        if (m === "GET" && p === "/admin/api/settings") return json(res, 200, { ...settings, tableRetention: { ...retention, policy: policyLine(retention) } });
        if (m === "PUT" && p === "/admin/api/settings") {
          const b = await jsonBody(req);
          const d = Number(b.logRetentionDays);
          if (!Number.isInteger(d) || d < 1 || d > 3650) return json(res, 400, { error: "logRetentionDays must be 1–3650" });
          settings.logRetentionDays = d;
          saveSettings();
          prune();
          return json(res, 200, settings);
        }
        if (m === "GET" && p === "/admin/api/logs") {
          // Filters (D-116): gameId, tableId, from and to (dates the games started), simulation (1 or 0).
          const f = filterFrom((k) => url.searchParams.get(k));
          return json(res, 200, [...logs.values()].filter((l) => matches(l.meta, f)).map((l) => ({ ...l.meta, tableName: tables.get(l.meta.tableId)?.name ?? l.meta.tableName ?? null })));
        }
        if (m === "DELETE" && (match = p.match(/^\/admin\/api\/logs\/([\w-]+)$/))) {
          if (!logs.has(match[1])) return json(res, 404, { error: "no such log" });
          dropLog(match[1]);
          return json(res, 200, { ok: true });
        }
        if (m === "POST" && p === "/admin/api/logs/delete") {
          // Bulk delete (D-115): by kind and/or table; at least one filter, so "everything" is never one click.
          const b = await jsonBody(req);
          const sim = b.simulation === true ? true : b.simulation === false ? false : undefined;
          const tableId = typeof b.tableId === "string" && b.tableId ? b.tableId : undefined;
          if (sim === undefined && !tableId) return json(res, 400, { error: "give simulation (true/false) and/or tableId" });
          let deleted = 0;
          for (const l of [...logs.values()]) {
            if (sim !== undefined && l.meta.simulation !== sim) continue;
            if (tableId && l.meta.tableId !== tableId) continue;
            dropLog(l.meta.id);
            deleted++;
          }
          return json(res, 200, { deleted });
        }
        if (m === "GET" && (match = p.match(/^\/admin\/api\/logs\/([\w-]+)\.zip$/))) {
          const data = await logData(match[1]);
          if (!data) return json(res, 404, { error: "no such log" });
          return zip(res, data);
        }
        if (m === "POST" && p === "/admin/api/download-tokens") {
          const b = await jsonBody(req);
          const token = randomToken();
          const exp = expiry(lifetime(b.expiresInHours, 24, 24 * 90) * 3600_000);
          const scope = filterFrom((k) => (b[k] === undefined || b[k] === null ? null : String(b[k]).trim())); // 400 on a bad date
          const d: DownloadToken = {
            id: `d_${randomBytes(6).toString("hex")}`,
            gameId: scope.gameId ?? null,
            tableId: scope.tableId ?? null,
            from: scope.from ?? null,
            to: scope.to ?? null,
            ...(scope.simulation === undefined ? {} : { simulation: scope.simulation }),
            label: labelFrom(b.label),
            expiresAt: exp.at,
            createdAt: clock(),
            createdBy: createdBy(who),
          };
          downloadTokens.set(tokenKey(token), d);
          store.put("download", tokenKey(token), d);
          return json(res, 201, { id: d.id, token, url: `${o.publicUrl}/dl/${token}`, expiresAt: exp.iso });
        }
        if (m === "GET" && p === "/admin/api/download-tokens") {
          // The active tokens, never the tokens themselves (only their hashes are kept).
          const now = clock();
          return json(res, 200, [...downloadTokens.values()].filter((d) => d.expiresAt > now).sort((a, b) => b.createdAt - a.createdAt));
        }
        if (m === "DELETE" && (match = p.match(/^\/admin\/api\/download-tokens\/(d_[0-9a-f]{12})$/))) {
          const k = [...downloadTokens].find(([, d]) => d.id === match![1])?.[0];
          if (!k) return json(res, 404, { error: "no such download token" });
          dropDownload(k);
          return json(res, 200, { ok: true });
        }

        // ----- game keys (D-362) -----
        if (m === "GET" && p === "/admin/api/game-keys") {
          return json(res, 200, [...gameKeys.values()].sort((a, b) => b.createdAt - a.createdAt).map(keyView));
        }
        if (m === "POST" && p === "/admin/api/game-keys") {
          const b = await jsonBody(req);
          const k0 = { name: keyNameFrom(b.name), months: parseMonths(b.months ?? DEFAULT_KEY_MONTHS), scope: keyScopeFrom(b.scope ?? { kind: "all" }) };
          if (gameKeys.size >= MAX_GAME_KEYS) return json(res, 409, { error: `at most ${MAX_GAME_KEYS} game keys; delete old ones first` });
          let plain = newGameKey();
          while (gameKeyByHash.has(hashKey(plain))) plain = newGameKey();
          const now = clock();
          const k: GameKey = {
            id: newKeyId(),
            prefix: keyPrefix(plain),
            hash: hashKey(plain),
            ...k0,
            createdAt: now,
            createdBy: createdBy(who),
            expiresAt: keyExpiry(k0.months, now),
            revokedAt: null,
            lastUsedAt: null,
            downloads: 0,
            recent: [],
          };
          gameKeys.set(k.id, k);
          gameKeyByHash.set(k.hash, k.id);
          saveGameKey(k);
          // The only time the key itself leaves the service.
          return json(res, 201, { ...keyView(k), key: plain });
        }
        if ((match = p.match(/^\/admin\/api\/game-keys\/(k_[0-9a-f]{12})(?:\/(revoke))?$/))) {
          const k = gameKeys.get(match[1]);
          if (!k) return json(res, 404, { error: "no such game key" });
          if (m === "PATCH" && !match[2]) {
            const b = await jsonBody(req);
            // Name and scope only: the validity is set when the key is made. Every field checked before any change.
            if (b.months !== undefined || b.expiresAt !== undefined) fail(400, "a game key's validity can't be changed; make a new key");
            const name = b.name !== undefined ? keyNameFrom(b.name) : k.name;
            const scope = b.scope !== undefined ? keyScopeFrom(b.scope) : k.scope;
            Object.assign(k, { name, scope });
            saveGameKey(k);
            return json(res, 200, keyView(k));
          }
          if (m === "POST" && match[2] === "revoke") {
            // At once: the next request with it is refused. What it downloaded stays installed where it went.
            if (!k.revokedAt) k.revokedAt = clock();
            saveGameKey(k);
            return json(res, 200, keyView(k));
          }
          if (m === "DELETE" && !match[2]) {
            removeGameKey(k);
            return json(res, 200, { ok: true });
          }
        }

        // ----- access codes (D-113) -----
        if (m === "GET" && p === "/admin/api/codes") {
          return json(res, 200, [...codes.values()].sort((a, b) => b.createdAt - a.createdAt).map(codeView));
        }
        if (m === "POST" && p === "/admin/api/codes") {
          const b = await jsonBody(req);
          const c0 = { label: labelFrom(b.label), validity: validityFrom(b.validity), scope: scopeFrom(b.scope ?? { kind: "none" }) };
          if (codes.size >= MAX_CODES) return json(res, 409, { error: `at most ${MAX_CODES} codes; delete old ones first` });
          let plain = newCode();
          while (codeByHash.has(hashCode(plain))) plain = newCode();
          const now = clock();
          const c: AccessCode = {
            id: newCodeId(),
            hash: hashCode(plain),
            hint: plain.slice(0, 2),
            ...c0,
            expiresAt: expiryFor(c0.validity, now),
            createdAt: now,
            createdBy: createdBy(who),
            revokedAt: null,
            tableId: null,
            boundAt: null,
            lastUsedAt: null,
            lastRefusedAt: null,
          };
          codes.set(c.id, c);
          codeByHash.set(c.hash, c.id);
          saveCode(c);
          // The only time the code itself leaves the service.
          return json(res, 201, { ...codeView(c), code: formatCode(plain) });
        }
        if ((match = p.match(/^\/admin\/api\/codes\/(c_[0-9a-f]{12})(?:\/(revoke|release))?$/))) {
          const c = codes.get(match[1]);
          if (!c) return json(res, 404, { error: "no such code" });
          const bound = c.tableId ? tables.get(c.tableId) : undefined;
          const holds = bound && bound.codeId === c.id ? bound : undefined;
          if (m === "PATCH" && !match[2]) {
            const b = await jsonBody(req);
            // Every field checked before any changes: a refused edit leaves the code as it was.
            const label = b.label !== undefined ? labelFrom(b.label) : c.label;
            const validity = b.validity !== undefined ? validityFrom(b.validity) : undefined;
            const scope = b.scope !== undefined ? scopeFrom(b.scope) : c.scope;
            c.label = label;
            // A new validity counts from now: "one more month" for a code that is about to run out.
            if (validity !== undefined) Object.assign(c, { validity, expiresAt: expiryFor(validity, clock()) });
            // The bound table follows a new scope at its next heartbeat (within 15 s, between games).
            c.scope = scope;
            saveCode(c);
            return json(res, 200, codeView(c));
          }
          if (m === "POST" && match[2] === "revoke") {
            revokeCode(c);
            return json(res, 200, codeView(c));
          }
          if (m === "POST" && match[2] === "release") {
            // For a table PC that lost its identity (reinstalled): the code is free for the next board. The table it
            // was bound to is disconnected, so the code never serves two boards.
            if (holds) {
              if (holds.status === "approved") disconnect(holds);
              holds.codeId = null;
              saveTable(holds);
            }
            unbindCode(c);
            return json(res, 200, codeView(c));
          }
          if (m === "DELETE" && !match[2]) {
            if (holds?.status === "approved") disconnect(holds);
            removeCode(c);
            return json(res, 200, { ok: true });
          }
        }
      }

      // ----- token downloads for pipelines (no login) -----
      if (m === "GET" && (match = p.match(/^\/dl\/([\w-]+)(?:\/([\w-]+)\.zip)?$/))) {
        const d = downloadTokens.get(tokenKey(match[1]));
        if (!d || d.expiresAt < clock()) return json(res, 404, { error: "token not found or expired" });
        const scope: LogFilter = { gameId: d.gameId ?? undefined, tableId: d.tableId ?? undefined, from: d.from ?? undefined, to: d.to ?? undefined, simulation: d.simulation };
        if (!match[2]) return json(res, 200, [...logs.values()].filter((l) => matches(l.meta, scope)).map((l) => l.meta));
        const l = logs.get(match[2]);
        const data = l && matches(l.meta, scope) && (await logData(l.meta.id));
        if (!data) return json(res, 404, { error: "no such log for this token" });
        return zip(res, data);
      }

      json(res, 404, { error: "not found" });
    } catch (err) {
      const status = (err as { status?: number }).status ?? (err instanceof SyntaxError ? 400 : 500);
      if (status === 500) console.error(err);
      json(res, status, { error: status === 500 ? "internal error" : (err as Error).message });
    }
  });

  // ----- signaling sockets -----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  const sendJson = (ws: WebSocket | null | undefined, v: unknown) => ws && ws.readyState === ws.OPEN && ws.send(JSON.stringify(v));

  // A connection that breaks, or a message that is no WebSocket frame, ends that connection only (D-483): without a
  // listener its "error" would end the service. (ws closes the socket itself.)
  wss.on("connection", (ws) => ws.on("error", () => {}));
  /** A message of a signaling socket: a JSON object; null for anything else (`null` parses too, and reading its type ended the service). */
  const socketMessage = (raw: unknown): any => {
    try {
      const v = JSON.parse(String(raw));
      return v && typeof v === "object" ? v : null;
    } catch {
      return null;
    }
  };
  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer, then: (ws: WebSocket) => void) =>
    wss.handleUpgrade(req, socket, head, (ws) => (wss.emit("connection", ws, req), then(ws)));
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});
    const reject = (code: number) => {
      socket.write(`HTTP/1.1 ${code} No\r\n\r\n`);
      socket.destroy();
    };
    const url = parseUrl(req);
    if (!url) return reject(400);
    if (url.pathname === "/api/tables/ws") {
      const t = tableFor(req as IncomingMessage);
      if (!t) return reject(401);
      return upgrade(req, socket, head, (ws) => onTableSocket(ws, t));
    }
    if (url.pathname === "/api/remote/ws") {
      // Invites count per address (D-202); a phone with a board's QR code by joining's own limits below (D-408).
      if (!url.searchParams.has("join") && limited(clientIp(req))) return reject(429);
      const sessionId = url.searchParams.get("session");
      let session = sessionId ? remoteSessions.get(tokenKey(sessionId)) : undefined;
      let id = sessionId ?? "";
      if (url.searchParams.has("join")) {
        // A phone with a board's QR code (D-405). Its session from an earlier connection brings it back, also after
        // the table made a new code (players already in stay in); otherwise the reference must be a connected
        // table's current one. Why it can't come in is said on the socket: the page tells an old code from a table
        // that is switched off for a moment.
        const now = clock();
        const refuse = (code: string, message: string) =>
          upgrade(req, socket, head, (ws) => {
            sendJson(ws, { type: "error", code, message });
            ws.close(4004, code);
          });
        if (session && (!session.join || session.expiresAt < now)) session = undefined;
        if (session && joins.hit(`session:${tokenKey(id)}`) > JOIN_PER_SESSION) return reject(429);
        if (!session && joins.hit(`address:${clientIp(req)}`) > JOIN_PER_ADDRESS) return reject(429);
        if (!session) {
          const found = tableForRef(url.searchParams.get("join") ?? "");
          // Just after a start of the service no table has told its reference yet (they do with their next
          // heartbeat): the page tries again instead of calling a good code old. So it does for a table that is
          // switched off or offline for a moment (D-408).
          if (!found && now - startedAt < 30_000) return refuse("starting", "The game service is starting.");
          if (!found) return refuse("stale", "This code is no longer current. Scan the QR code the board shows now.");
          if (!found.connected) return refuse("offline", "The table is not connected to the game service right now.");
          const t = found.t;
          if (joins.hit(`table:${t.tableId}`) > JOIN_PER_TABLE) return refuse("busy", "Many phones are joining this table right now. Try again in a moment.");
          const mine = [...remoteSessions].filter(([, r]) => r.join && r.tableId === t.tableId);
          if (mine.length >= MAX_JOIN_SESSIONS) {
            // Room is made (D-408, Klaus) by a session the table never answered (it never reached the table: its socket
            // is closed with it), the one connected longest ago first; only without one by a session that is not
            // connecting now and was active least recently. Its phone, if still there, comes back with the QR code's
            // reference and its seat at the table (the table keeps that).
            const oldest = (list: typeof mine) => list.sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0];
            const idle = oldest(mine.filter(([, r]) => !r.answered)) ?? oldest(mine.filter(([, r]) => !r.ws));
            if (!idle) return refuse("busy", "Too many phones are joining this table right now. Try again in a moment.");
            idle[1].ws?.close(4002, "made room");
            dropSession(idle[0]);
          }
          id = randomToken();
          session = { tableId: t.tableId, expiresAt: now + JOIN_SESSION_MS, join: true, ws: null };
          remoteSessions.set(tokenKey(id), session);
        } else session.expiresAt = now + JOIN_SESSION_MS;
        saveRemote(tokenKey(id), session);
        const s = session;
        return upgrade(req, socket, head, (ws) => onRemoteSocket(ws, id, s));
      }
      if (!session || session.expiresAt < clock()) {
        const key = tokenKey((url.searchParams.get("invite") ?? "").toUpperCase());
        const inv = invites.get(key);
        if (!inv || inv.used || inv.expiresAt < clock()) return reject(404);
        // Claimed now, not when the table answers: a second tab or a forwarded link can't open another session.
        inv.used = true;
        store.put("invite", key, inv);
        id = randomToken();
        session = { tableId: inv.tableId, expiresAt: inv.expiresAt + 12 * 3600_000, invite: key, ws: null };
        remoteSessions.set(tokenKey(id), session);
        saveRemote(tokenKey(id), session);
      }
      const s = session;
      return upgrade(req, socket, head, (ws) => onRemoteSocket(ws, id, s));
    }
    reject(404);
  });

  function onTableSocket(ws: WebSocket, t: TableRecord) {
    tableSockets.get(t.tableId)?.close(4000, "replaced");
    tableSockets.set(t.tableId, ws);
    ws.on("message", (raw) => {
      const msg = socketMessage(raw);
      if (!msg) return;
      const s = remoteSessions.get(tokenKey(String(msg.session)));
      if (!s || s.tableId !== t.tableId) return;
      if (msg.type === "answer" && typeof msg.sdp === "string") {
        if (s.join && !s.answered) (s.answered = true), saveRemote(tokenKey(String(msg.session)), s);
        sendJson(s.ws, { type: "answer", sdp: msg.sdp });
      } else if (msg.type === "error") sendJson(s.ws, { type: "error", message: String(msg.message ?? "the table refused the connection") });
    });
    ws.on("close", () => tableSockets.get(t.tableId) === ws && tableSockets.delete(t.tableId));
  }

  function onRemoteSocket(ws: WebSocket, id: string, s: RemoteSession) {
    s.ws?.close(4000, "replaced");
    s.ws = ws;
    const signalTimer = s.join ? setTimeout(() => ws.close(4008, "signalling took too long"), JOIN_SIGNAL_MS) : undefined;
    const t = tables.get(s.tableId);
    // Both ends get the same servers: the browser's offer follows this hello.
    let iceServers: IceServer[] = [];
    void iceFor().then((servers) => {
      iceServers = servers;
      if (ws.readyState === ws.OPEN) sendJson(ws, { type: "hello", session: id, iceServers, tableName: t?.name ?? "Game Table", ...(s.join ? { table: joinScope(s.tableId) } : {}) });
    });
    ws.on("message", (raw) => {
      const msg = socketMessage(raw);
      if (!msg) return;
      if (msg.type !== "offer" || typeof msg.sdp !== "string" || msg.sdp.length > 100_000) return;
      const tws = tableSockets.get(s.tableId);
      if (!tws || t?.status !== "approved") return sendJson(ws, { type: "error", message: "The table is not connected right now. Try again in a moment." });
      relayUse.brokered(s.tableId); // an offer passed on: the service's own count beside the tables' reports (D-407)
      // `join` (D-405): a phone with the board's QR code. The table gives it a deck only, and checks the QR code's key.
      sendJson(tws, { type: "offer", session: id, sdp: msg.sdp, iceServers, ...(s.join ? { join: true } : { invite: s.invite }) });
    });
    ws.on("close", () => {
      clearTimeout(signalTimer);
      if (s.ws === ws) s.ws = null;
    });
  }

  return new Promise<{ port: number; close: () => Promise<void>; housekeeping: typeof housekeeping }>((resolve) => {
    server.listen(o.port, o.host ?? "0.0.0.0", () => {
      const a = server.address();
      resolve({
        port: typeof a === "object" && a ? a.port : o.port,
        housekeeping,
        close: () =>
          new Promise((r) => {
            clearInterval(pruneTimer);
            if (housekeepingTimer) clearInterval(housekeepingTimer);
            if (repoTimer) clearInterval(repoTimer);
            if (relayTimer) clearInterval(relayTimer);
            store.close(); // writes the snapshot (and before it the relay counts, beforeSnapshot)
            for (const c of wss.clients) c.terminate();
            wss.close();
            server.closeAllConnections();
            server.close(() => r());
          }),
      });
    });
  });
}
