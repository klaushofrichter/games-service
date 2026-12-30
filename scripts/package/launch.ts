// Starts a Game Table from an installed package (D-256): Windows, macOS and Linux alike. The package brings Node.js and
// games-service's runtime (the table host, the SDK, the built-in games, the runtime packages); this launcher copies that
// runtime into the user's own folder, downloads extra-games, minor-games, synth-game, ge150pro-game, smartbox-game and the private game repositories the user names (with
// the GitHub CLI's sign-in), puts all games in one folder and starts the table host without the Game Table service.
// With --service it joins the service instead (remote players; approval in the console or an access code, D-113).
// Private games come without GitHub too, as packages from the service with a game key (D-362, game-keys.ts): at a start
// that knows a key, or on their own with `game-table download-games`.
//
//   game-table [--repos "a b" | --repos all | --repos none] [--no-update] [--port 8080] [--no-open] [--branch production]
//              [--sign-in] [--service [--code ABCD-EFGH]] [--home DIR] [--smoke-test --expect-games a,b]
//              [--game-key KEY | --game-key-file FILE] [--save-game-key]
//   game-table download-games [--game-key KEY | --game-key-file FILE] [--save-game-key] [--json] [--home DIR]
//   game-table installed-games [--json] [--home DIR]
//   game-table --forget-game-key
//
// No npm packages beyond games-service's own runtime ones, no git: repositories come as tarballs of their branch.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { chmod, cp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, connect } from "node:net";
import { homedir, userInfo, platform as osPlatform, arch as osArch } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { constants, gunzipSync } from "node:zlib";
import JSZip from "jszip";
import { readTarGz } from "../../packages/protocol/src/bundle.ts";
import { compareVersions } from "../../packages/protocol/src/game-version.ts";
import { SCREEN_OPTIONS, SCREEN_OPTIONS_HELP, screenOptions, type ScreenOptionsGiven } from "../../apps/table-host/src/screen-options.ts";
import { downloadExit, EXIT, forgetGameKey, installedPackages, removeKeyPackages, restoreSwap, KEY_FILE, KEY_STATE_FILE, readKeyState, resolveGameKey, saveGameKey, serviceUrl, swapIn, syncGameKey, type InstalledPackage, type SyncResult } from "./game-keys.ts";

import { gamesPage, type GamesPage } from "./games-page.ts";
import { answered, handedOver, handOver, platforms } from "./platform-update.ts";

const OWNER = "klaushofrichter";
/** Downloaded at every start, no sign-in (D-284): extra-games, minor-games, and synth-game (FM-1 Synth, a solo game). */
/** Public game repositories, downloaded without a sign-in and shown as public; ge150pro-game since D-365, smartbox-game since D-388, minor-games since D-458. */
const ALL_PUBLIC_REPOS = [`${OWNER}/extra-games`, `${OWNER}/minor-games`, `${OWNER}/synth-game`, `${OWNER}/ge150pro-game`, `${OWNER}/smartbox-game`];
/**
 * The public repositories a start downloads: all of them, or only those GAME_TABLE_PUBLIC_REPOS names (owner/name,
 * separated by spaces or commas), as a table image with a fixed set of games does (the USB stick, D-414). It can only
 * leave public repositories out, never add one; the others stay public (shown and linked as public).
 */
/** On the USB stick (GAME_TABLE_ON=usb-stick): this list, which comes with the platform, not the stick's own (D-502). */
export const STICK_REPOS = ["extra-games", "minor-games", "synth-game", "ge150pro-game", "smartbox-game"].map((r) => `${OWNER}/${r}`);
export function publicRepos(named = process.env.GAME_TABLE_ON === "usb-stick" ? STICK_REPOS.join(" ") : process.env.GAME_TABLE_PUBLIC_REPOS): string[] {
  const want = (named ?? "").split(/[\s,]+/).filter(Boolean).map((r) => r.toLowerCase());
  return want.length ? ALL_PUBLIC_REPOS.filter((r) => want.includes(r.toLowerCase())) : [...ALL_PUBLIC_REPOS];
}
const PUBLIC_REPOS = publicRepos();
const SERVICE_URL = "https://games.skylar.technology";
const CONSOLE_URL = "https://games-console.skylar.technology";
const UA = { "User-Agent": "game-table-launcher" };
/** Repositories anyone can see: games.json links them; private ones are named only. */
const PUBLIC_LINKS: Record<string, string> = Object.fromEntries(
  [["games-service", `${OWNER}/games-service`], ...ALL_PUBLIC_REPOS.map((r) => [r, r])].map(([label, repo]) => [label, `https://github.com/${repo}`]),
);

/** Where a downloaded repository's games came from: <reposDir>/<owner>/<name>.json. */
interface Download {
  repository: string;
  branch: string;
  commit: string;
  downloaded: string;
  /** "game-key": installed from a package of the Game Table service (D-362), not downloaded from GitHub; with its hash. */
  via?: "game-key";
  service?: string;
  hash?: string;
  /** GitHub's mark of the version downloaded: the same one isn't sent again. */
  etag?: string;
}

const isWin = osPlatform() === "win32";
const isMac = osPlatform() === "darwin";
/** The runtime this launcher came with: <runtime>/scripts/package/launch.ts. */
const bundled = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// --- Options -----------------------------------------------------------------------------------------------------
interface Options {
  repos?: string;
  noUpdate: boolean;
  port: number;
  open: boolean;
  branch: string;
  signIn: boolean;
  service: boolean;
  /** With the service: phones may join through it with the board's QR code (D-405); --no-join-anywhere switches it off. */
  joinAnywhere: boolean;
  code?: string;
  home?: string;
  smokeTest: boolean;
  expectGames: string[];
  showVersion?: boolean;
  /** The table's own screen for this start (D-319), as given. `kiosk`: this starter also opens and closes the browser (D-324). */
  screen: ScreenOptionsGiven;
  /** Not a table start (D-362): download the game key's packages, or report what is installed. */
  command?: "download-games" | "installed-games";
  /** A game key (D-362): given, or read from a file; GAME_KEY and the saved key otherwise. */
  gameKey?: string;
  gameKeyFile?: string;
  saveGameKey: boolean;
  forgetGameKey: boolean;
  /** With --forget-game-key: remove the packages installed with a game key too (D-417). */
  removeGames: boolean;
  /** download-games and installed-games: one JSON object on stdout instead of text. */
  json: boolean;
}

/** The commands besides starting a table (D-362); the first word on the command line. */
const COMMANDS = ["download-games", "installed-games"] as const;

export function parseArgs(argv: string[]): Options {
  const o: Options = { noUpdate: false, port: 8080, open: true, branch: "production", signIn: false, service: false, joinAnywhere: true, smokeTest: false, expectGames: [], screen: {}, saveGameKey: false, forgetGameKey: false, removeGames: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    if (i === 0 && (COMMANDS as readonly string[]).includes(argv[0].toLowerCase())) {
      o.command = argv[0].toLowerCase() as Options["command"];
      continue;
    }
    const [flag, inline] = argv[i].includes("=") ? [argv[i].slice(0, argv[i].indexOf("=")), argv[i].slice(argv[i].indexOf("=") + 1)] : [argv[i], undefined];
    const value = () => {
      if (inline !== undefined) return inline;
      if (i + 1 >= argv.length) fail(`${flag} needs a value`);
      return argv[++i];
    };
    // Windows' starter passes PowerShell-style names too (-NoUpdate): one spelling for every platform's docs.
    switch (flag.replace(/^-+/, "").toLowerCase().replace(/-/g, "")) {
      case "repos": o.repos = value(); break;
      case "noupdate": o.noUpdate = true; break;
      case "port": o.port = Number(value()); break;
      case "noopen": o.open = false; break;
      case "branch": o.branch = value(); break;
      case "signin": o.signIn = true; break;
      case "service": o.service = true; break;
      case "nojoinanywhere": o.joinAnywhere = false; break;
      case "code": o.code = value(); o.service = true; break;
      case "home": o.home = value(); break;
      case "version": case "v": o.showVersion = true; break;
      case "smoketest": o.smokeTest = true; o.open = false; break;
      case "expectgames": o.expectGames = value().split(",").map((s) => s.trim()).filter(Boolean); break;
      case "gamekey": o.gameKey = value(); break;
      case "gamekeyfile": o.gameKeyFile = value(); break;
      case "savegamekey": o.saveGameKey = true; break;
      case "forgetgamekey": o.forgetGameKey = true; break;
      case "removegames": o.removeGames = true; break;
      case "json": o.json = true; break;
      case "help": case "h": case "?":
        console.log(readmeText());
        process.exit(0);
      default: {
        const screen = SCREEN_OPTIONS.find((s) => s.name === flag.replace(/^-+/, "").toLowerCase());
        if (!screen) fail(`unknown option ${argv[i]} (see --help)`);
        o.screen[screen.name] = screen.flag ? "1" : value();
      }
    }
  }
  if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535) fail("--port needs a port number");
  if (!/^[A-Za-z0-9._/-]+$/.test(o.branch)) fail("--branch needs a branch name");
  if (o.json && !o.command) fail("--json goes with download-games or installed-games (see --help)");
  if (o.removeGames && !o.forgetGameKey) fail("--remove-games goes with --forget-game-key (see --help)");
  if (o.gameKey !== undefined && o.gameKeyFile !== undefined) fail("give the game key once: --game-key or --game-key-file, not both");
  try {
    screenOptions(o.screen);
  } catch (e) {
    fail((e as Error).message);
  }
  return o;
}

export function readmeText() {
  return [
    "Game Table on this computer",
    "  --repos \"a b\"     the private game repositories (owner/name or name) for this start, without asking;",
    "                    --repos none: none. The saved list (the answer to the question) stays as it is",
    `                    --repos all: every game repository of ${OWNER} your GitHub sign-in can read (its name ends`,
    "                    in -game or -games), so a new one is on the table without naming it",
    "  --no-update       start what was downloaded last time",
    "  --port 8081       another port (default 8080)",
    "  --no-open         don't open the board in the browser",
    "  --branch main     another branch of the game repositories (default production)",
    "  --sign-in         download the public repositories with your GitHub sign-in too",
    "  --service         join the Game Table service (remote players); approve the table in the console",
    "  --code ABCD-EFGH  join the service with an access code from the console",
    "                    With the service, the board's QR code is a link there: phones join on this network or from",
    "                    outside. Without --service and --code (the default) the table is local: the QR code is this",
    "                    computer's address, and phones join on this network only. If the internet is down, start",
    "                    the table that way",
    "  --no-join-anywhere  with the service: phones still join on this network only (JOIN_ANYWHERE=0)",
    "  --home DIR        another folder for downloads and data",
    ...SCREEN_OPTIONS_HELP,
    "                    and this starter opens that browser itself (Chrome, Chromium or Edge in kiosk mode, with a",
    "                    profile of its own) and closes it with the table; closing the browser ends the table",
    "  --version         the package's version and the games on the table (MANIFEST.json, games.json)",
    "  --smoke-test      check the installation: start, check the board and the games, stop; fails if a named",
    "                    repository is missing. Uses the saved private repositories without asking or changing them",
    "  --expect-games a,b  with --smoke-test: these games must be on the table",
    "  --help            these options",
    "",
    "Private games with a game key (no GitHub account needed)",
    "  A game key comes from the person who runs the Game Table service (ask Klaus Hofrichter). It lets this computer",
    "  download released packages of the private games the key covers from games.skylar.technology, until it expires",
    "  (one to twelve months). Games downloaded with it keep working after that, offline too; only new downloads stop.",
    "  A key only downloads games: it doesn't connect the table to the service (that is --service or --code).",
    "  --game-key KEY    use this game key (it starts with gtk_). Without it: --game-key-file, then the environment",
    "                    variable GAME_KEY, then the key saved with --save-game-key",
    "  --game-key-file F read the key from the file F (its first line that isn't empty or a # comment)",
    "  --save-game-key   keep the key for later starts in <home>/game-key (readable by this user only), so that every",
    "                    start downloads new versions by itself. Saved once the service accepts it (or can't be asked)",
    "  --forget-game-key delete the saved key, and stop; the games it downloaded stay installed",
    "  --forget-game-key --remove-games  also remove the games installed with a game key (only those: repositories",
    "                    from GitHub stay); the table drops them at its next start",
    "  At a start that knows a key, the starter downloads what has changed (only packages whose version changed) and",
    "  doesn't ask for private repositories or a GitHub sign-in; --repos still adds repositories through GitHub. Installed",
    "  packages are on the table at every start, with --no-update too, also without a key.",
    "",
    "Commands (no table is started)",
    "  download-games    download the packages the key covers now, then stop. With --json: one JSON object on stdout",
    "                    {status, exitCode, message, key, packages[]} and nothing else",
    "  installed-games   list the packages installed on this computer, with their games and versions, and stop",
    "                    (--json: as JSON). Asks nothing of the service",
    "",
    "Exit codes of download-games and installed-games",
    `  ${EXIT.ok}  ok: the packages are installed and up to date (installed-games: something is installed)`,
    `  ${EXIT.usage}  a wrong option, or no game key given or saved`,
    `  ${EXIT.refused}  the key was refused: wrong, expired or revoked, or not a game key (installed games keep working)`,
    `  ${EXIT.unreachable}  the service can't be reached, or a package failed to download (installed games keep working)`,
    `  ${EXIT.nothing}  nothing is installed: the key covers no package (download-games) or none is installed (installed-games)`,
    "",
    "Environment",
    "  GAME_KEY            the game key, if no --game-key or --game-key-file is given",
    "  GAME_KEY_SERVICE_URL  another Game Table service for game keys (tests); default https://games.skylar.technology",
    "  GH_TOKEN            a GitHub token for the private repositories through GitHub (instead of the GitHub CLI's sign-in)",
    "  GAME_TABLE_BROWSER  the browser for --kiosk",
    "",
    `Files (in <home>: --home DIR, else ${defaultHome()})`,
    "  repos/<owner>/<name>/games  each repository's games; <name>.json beside it says where they came from",
    "                    (\"via\": \"game-key\" for a package from the service, with its hash and download time)",
    `  ${KEY_FILE}            the saved game key (--save-game-key), mode 600`,
    `  ${KEY_STATE_FILE}       the key's start and expiry as the service last said them (never the key)`,
    "  games.json        every game on the table at the last start, with version and source",
    "",
    "Examples (on Windows: game-table.cmd in the folder Game Table is installed in; on macOS: game-table.command)",
    "  game-table download-games --game-key gtk_… --save-game-key   download once and keep the key",
    "  GAME_KEY=gtk_… game-table download-games --json              for a script or an AI agent",
    "  game-table installed-games                                    what is installed, offline",
    "  game-table                                                    start; with a saved key, updates first",
  ].join("\n");
}

function say(text = "") { console.log(text); }
function note(text: string) { console.log(`\x1b[33m${text}\x1b[0m`); }
function fail(text: string): never {
  console.error(`\n\x1b[31m${text}\x1b[0m`);
  process.exit(1);
}

// --- Where things live -------------------------------------------------------------------------------------------
function defaultHome(): string {
  if (isWin) return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "GameTable");
  if (isMac) return join(homedir(), "Library", "Application Support", "Game Table");
  return join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "game-table");
}

// --- Downloads ---------------------------------------------------------------------------------------------------
async function get(url: string, headers: Record<string, string> = {}): Promise<Buffer> {
  return (await getNew(url, headers))!.data;
}
/** The same with the server's mark of this version (its ETag); null when it is the one in `etag` still. */
async function getNew(url: string, headers: Record<string, string> = {}, etag?: string): Promise<{ data: Buffer; etag?: string } | null> {
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { ...UA, ...headers, ...(etag ? { "if-none-match": etag } : {}) }, redirect: "follow" });
      if (etag && r.status === 304) return null;
      if (r.status === 401 || r.status === 403 || r.status === 404) throw Object.assign(new Error(`HTTP ${r.status}`), { final: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { data: Buffer.from(await r.arrayBuffer()), etag: r.headers.get("etag") ?? undefined };
    } catch (e) {
      last = e;
      if ((e as { final?: boolean }).final) break;
      await new Promise((ok) => setTimeout(ok, 2000 * attempt));
    }
  }
  throw last;
}

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

// --- The GitHub CLI, for private repositories --------------------------------------------------------------------
/**
 * A program on the PATH. On Windows only an .exe (D-357): Node spawns a .cmd (as the GitHub CLI's gh.cmd from some
 * installers) only through a shell, so one found would not start.
 */
export function onPath(name: string, win = isWin, path = process.env.PATH || ""): string | null {
  const exts = win ? [".exe"] : [""];
  for (const dir of path.split(win ? ";" : delimiter)) {
    for (const ext of exts) {
      const f = join(dir, name + ext);
      if (dir && existsSync(f)) return f;
    }
  }
  return null;
}

async function ensureGh(tools: string): Promise<string> {
  const found = onPath("gh");
  if (found) return found;
  const exe = join(tools, "gh", "bin", isWin ? "gh.exe" : "gh");
  if (existsSync(exe)) return exe;
  const cpu = osArch() === "arm64" ? "arm64" : "amd64";
  say(`Installing the GitHub CLI into ${join(tools, "gh")} ...`);
  // The newest version from the release page's redirect, not the API: anonymous API calls are limited per address.
  const latest = await fetch("https://github.com/cli/cli/releases/latest", { headers: UA, redirect: "manual" });
  const tag = (latest.headers.get("location") ?? "").match(/\/tag\/v(\d+\.\d+\.\d+)$/)?.[1];
  if (!tag) throw new Error(`no latest release found (HTTP ${latest.status})`);
  const asset = { name: `gh_${tag}${isWin ? `_windows_${cpu}.zip` : isMac ? `_macOS_${cpu}.zip` : `_linux_${cpu}.tar.gz`}` };
  const base = `https://github.com/cli/cli/releases/download/v${tag}`;
  const archive = await get(`${base}/${asset.name}`);
  const line = (await get(`${base}/gh_${tag}_checksums.txt`)).toString("utf8").split("\n").find((l) => l.trim().endsWith(` ${asset.name}`) || l.trim().endsWith(`*${asset.name}`));
  if (!line || line.slice(0, 64).toLowerCase() !== sha256(archive)) fail(`Checksum mismatch for ${asset.name}: the download is damaged or not the published file.`);
  // The archives hold one top folder (gh_<v>_<os>_<cpu>/bin/gh) or bin/ at their top (Windows): keep what is under it.
  const files = new Map<string, { data: Buffer; exec: boolean }>();
  if (asset.name.endsWith(".zip")) {
    const zip = await JSZip.loadAsync(archive);
    for (const f of Object.values(zip.files)) if (!f.dir) files.set(f.name, { data: await f.async("nodebuffer"), exec: f.name.endsWith("/bin/gh") || f.name === "bin/gh" });
  } else {
    for (const [name, data] of readTarGz(archive, 512 * 1024 * 1024)) files.set(name, { data, exec: name.endsWith("/bin/gh") });
  }
  const dest = join(tools, "gh");
  await rm(dest, { recursive: true, force: true });
  for (const [name, f] of files) {
    const parts = name.split("/");
    const rel = parts[0] === "bin" ? parts : parts.slice(1);
    if (!rel.length || rel.some((p) => p === ".." || p === "")) continue;
    const out = join(dest, ...rel);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, f.data);
    if (f.exec) await chmod(out, 0o755);
  }
  if (!existsSync(exe)) fail(`The GitHub CLI was unpacked, but ${exe} is not there.`);
  return exe;
}

/**
 * A token for the private repositories, or null when there is none: then the table starts with the public games and
 * the private repositories are reported as left out (Windows review, 2026-11-02, D-265: a failed sign-in kept the whole table
 * from starting).
 */
async function githubToken(tools: string): Promise<string | null> {
  const skip = (why: string) => (note(`${why} The table starts without the private repositories; start again to retry.`), null);
  let gh: string;
  try {
    gh = await ensureGh(tools);
  } catch (e) {
    return skip(`The GitHub CLI, needed for private repositories, could not be installed: ${(e as Error).message}.`);
  }
  const version = spawnSync(gh, ["--version"], { encoding: "utf8" });
  if (version.status !== 0) return skip(`The GitHub CLI (${gh}) does not start.`);
  say(version.stdout.split("\n")[0]);
  // A token given from outside: the automated test (no browser), and a table of its own that logs in by itself,
  // where the keyring the GitHub CLI keeps its sign-in in stays locked (D-316).
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  // The GitHub CLI keeps its sign-in in the desktop's keyring. A locked keyring (automatic login) makes it wait for
  // a password window nobody may see: after 30 s that is said, instead of a start that never comes.
  const locked = () => skip("The GitHub CLI did not answer within 30 seconds: it may be waiting for the keyring's password (a locked keyring, as after an automatic login). Unlock it, or give a token in GH_TOKEN (see the install guide).");
  const status = spawnSync(gh, ["auth", "status", "--hostname", "github.com"], { stdio: "ignore", timeout: 30000 });
  if ((status.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") return locked();
  if (status.status !== 0) {
    say("");
    say("Sign in to GitHub, so the private repositories can be downloaded. The GitHub CLI shows a code, then asks you");
    say("to press Enter: press Enter here (it opens the browser and then waits for you), and enter the code in the");
    say("browser, on this computer or another device. Without pressing Enter here, the sign-in never finishes.");
    // ssh without a key: nothing here runs git, so gh does not set up git's credentials (git isn't needed).
    const login = spawnSync(gh, ["auth", "login", "--hostname", "github.com", "--git-protocol", "ssh", "--skip-ssh-key", "--web"], { stdio: "inherit" });
    if (login.status !== 0) return skip("GitHub sign-in did not finish.");
  }
  const t = spawnSync(gh, ["auth", "token", "--hostname", "github.com"], { encoding: "utf8", timeout: 30000 });
  if ((t.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") return locked();
  if (t.status !== 0 || !t.stdout.trim()) return skip("The GitHub CLI is signed in but gives no token.");
  return t.stdout.trim();
}

// --- Which private repositories ----------------------------------------------------------------------------------
function repoName(text: string): string {
  let t = text.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/+$/, "");
  if (!t.includes("/")) t = `${OWNER}/${t}`;
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(t)) fail(`'${text}' is not a repository name (owner/name or name).`);
  return t;
}

/** `--repos all` (D-314): the repositories are found, not named. */
const wantsAll = (o: Options) => o.repos?.trim().toLowerCase() === "all";
/** A game repository by its name: `…-game` or `…-games` (traders-game, extra-games). */
const GAME_REPO = /-games?$/i;

/**
 * Every game repository of OWNER that this sign-in can read (D-314), by name, the public ones the table has anyway
 * left out. Asked of GitHub at every start, so a new repository is on the table without anyone naming it.
 */
export async function allGameRepos(token: string): Promise<string[]> {
  const found: string[] = [];
  for (let page = 1; page <= 10; page++) {
    const list = JSON.parse((await get(`https://api.github.com/user/repos?per_page=100&page=${page}&affiliation=owner,collaborator,organization_member`, { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` })).toString("utf8")) as { full_name: string; name: string; archived?: boolean; owner: { login: string } }[];
    for (const r of list) {
      // (the owner as this starter spells it, whatever case GitHub gives: the public list and the folders on disk use it)
      const full = `${OWNER}/${r.name}`;
      if (r.owner.login.toLowerCase() === OWNER && GAME_REPO.test(r.name) && !r.archived && !ALL_PUBLIC_REPOS.includes(full)) found.push(full);
    }
    if (list.length < 100) break;
  }
  return found.sort();
}

/** The game repositories of OWNER downloaded before (for `--repos all` without the network, or with --no-update). */
export async function downloadedGameRepos(reposDir: string): Promise<string[]> {
  const names = await readdir(join(reposDir, OWNER), { withFileTypes: true }).catch(() => []);
  return names.filter((e) => e.isDirectory() && GAME_REPO.test(e.name) && existsSync(join(reposDir, OWNER, e.name, "games"))).map((e) => `${OWNER}/${e.name}`).filter((r) => !ALL_PUBLIC_REPOS.includes(r)).sort();
}

async function choosePrivate(o: Options, savedFile: string): Promise<string[]> {
  let asked = false;
  const known = existsSync(savedFile) ? (await readFile(savedFile, "utf8")).split(/\s+/).filter(Boolean) : [];
  let answer: string;
  if (o.repos !== undefined) answer = o.repos;
  else if (o.noUpdate || o.smokeTest || !process.stdin.isTTY) answer = known.join(" ");
  else {
    asked = true;
    say("");
    say(`Private game repositories: type the names of those your GitHub account can read, separated by spaces or`);
    say(`commas: owner/name, like my-company/my-game. A name alone, like my-game, means ${OWNER}/my-game.`);
    say(known.length ? `Last time: ${known.join(", ")}. Press Enter to keep them, or type '-' for none.` : "Press Enter for none (only the public games).");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    answer = await rl.question("Repositories: ");
    rl.close();
    if (!answer.trim() && known.length) answer = known.join(" ");
  }
  const list: string[] = [];
  for (const p of answer.split(/[\s,;]+/)) {
    if (!p || p === "-" || p === "none") continue;
    const r = repoName(p);
    if (!ALL_PUBLIC_REPOS.includes(r) && !list.includes(r)) list.push(r);
  }
  // Only the answer to the question is saved. --repos is for this start, and a check changes nothing: --repos none on
  // an existing install keeps its list (Linux and Windows reviews, 2026-11-02).
  // Only an answer is saved: a start without a terminal (an agent's) left an empty list behind (Linux follow-up).
  if (asked) await writeFile(savedFile, list.join("\n") + (list.length ? "\n" : ""));
  return list;
}

// --- Game repositories -------------------------------------------------------------------------------------------
/**
 * A repository's folder: <reposDir>/<owner>/<name>, so that two owners' repositories of the same name don't overwrite
 * each other (owner/game and other-org/game). Starters before this kept <reposDir>/<name>; a copy there that came from
 * this repository moves over once, so --no-update keeps working after an update.
 */
function repoDir(reposDir: string, repo: string) {
  const [owner, name] = repo.split("/");
  return { dir: join(reposDir, owner, name), info: join(reposDir, owner, `${name}.json`) };
}

async function moveOldLayout(reposDir: string, repo: string) {
  const name = repo.split("/")[1];
  const at = repoDir(reposDir, repo);
  const oldInfo = join(reposDir, `${name}.json`);
  if (existsSync(at.dir) || !existsSync(join(reposDir, name, "games"))) return;
  const d = await readJson<Download>(oldInfo);
  if (d?.repository?.toLowerCase() !== repo.toLowerCase()) return;
  await mkdir(dirname(at.dir), { recursive: true });
  await rename(join(reposDir, name), at.dir);
  await rename(oldInfo, at.info);
}

/** The commit a GitHub tarball was made from: its first entry, a pax global header, says "comment=<sha>". */
function tarCommit(gz: Buffer): string {
  const head = gunzipSync(gz.subarray(0, 65536), { finishFlush: constants.Z_SYNC_FLUSH }).subarray(0, 2048); // (its start is enough)
  if (String.fromCharCode(head[156]) !== "g") return "";
  return head.subarray(512, 1024).toString("utf8").match(/comment=([0-9a-f]{40})/)?.[1] ?? "";
}

/** Downloads a repository's branch and keeps its games/ folder: <reposDir>/<owner>/<name>/games, and <name>.json. */
export async function fetchGames(repo: string, branch: string, reposDir: string, token: string | null) {
  // With a token through the API; without one from codeload, which anonymous API limits don't count.
  // Unchanged since the last download, nothing comes and the folder stays.
  const at = repoDir(reposDir, repo);
  const had = existsSync(join(at.dir, "games")) ? await readJson<Download>(at.info) : null;
  const etag = had?.repository === repo && had.branch === branch && !had.via ? had.etag : undefined;
  const got = token
    ? await getNew(`https://api.github.com/repos/${repo}/tarball/${encodeURIComponent(branch)}`, { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` }, etag)
    : await getNew(`https://codeload.github.com/${repo}/tar.gz/refs/heads/${encodeURIComponent(branch)}`, {}, etag);
  if (!got) {
    await writeFile(at.info, JSON.stringify({ ...had, downloaded: new Date().toISOString().replace(/\.\d+Z$/, "Z") }, null, 2) + "\n");
    return had!.commit.slice(0, 7) || "an unknown commit";
  }
  const gz = got.data;
  const entries = readTarGz(gz, 2 * 1024 * 1024 * 1024);
  const staging = `${at.dir}.new`;
  await rm(staging, { recursive: true, force: true });
  let top = "";
  let count = 0;
  for (const [path, data] of entries) {
    const slash = path.indexOf("/");
    if (slash < 0) continue;
    top ||= path.slice(0, slash); // GitHub wraps everything in "<owner>-<name>-<short sha>/"
    const rel = path.slice(slash + 1);
    if (!rel.startsWith("games/")) continue;
    const parts = rel.split("/");
    if (parts.some((p) => p === ".." || p === "" || p.includes("\\") || p.includes(":"))) continue;
    const out = join(staging, ...parts);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, data);
    count++;
  }
  if (!count) throw new Error(`no games/ folder on ${branch}`);
  await swapIn(staging, at.dir);
  // The API names the folder <owner>-<name>-<sha>; both keep the full commit in the global header.
  const commit = tarCommit(gz) || (token ? (top.split("-").at(-1) ?? "") : "");
  const info: Download = { repository: repo, branch, commit, downloaded: new Date().toISOString().replace(/\.\d+Z$/, "Z"), ...(got.etag ? { etag: got.etag } : {}) };
  await writeFile(at.info, JSON.stringify(info, null, 2) + "\n");
  return commit.slice(0, 7) || "an unknown commit";
}

// --- The table host ----------------------------------------------------------------------------------------------
/** The address of the interface the default route uses (what phones on the WiFi reach); no packet is sent. */
function routeAddress(): Promise<string | null> {
  return new Promise((done) => {
    const s = createSocket("udp4");
    s.on("error", () => { s.close(); done(null); });
    s.connect(53, "192.0.2.1", () => {
      const a = s.address().address;
      s.close();
      done(a && a !== "0.0.0.0" ? a : null);
    });
  });
}

/** Whether the table host can listen on the port: the same address it binds (0.0.0.0) and the default one (::). On
 *  macOS a listener on :: can share the port with one on 0.0.0.0, so checking only one misses a running table. */
function portFree(port: number): Promise<boolean> {
  const tryOn = (host?: string) =>
    new Promise<boolean>((done) => {
      const srv = createServer();
      srv.once("error", (e: NodeJS.ErrnoException) => done(e.code === "EAFNOSUPPORT" || e.code === "EADDRNOTAVAIL")); // no IPv6: fine
      srv.listen({ port, host, exclusive: true }, () => srv.close(() => done(true)));
    });
  // A program listening only on 127.0.0.1 lets a listen on 0.0.0.0 succeed (macOS), yet takes the table's local
  // address: so a connection that is answered counts as taken too (macOS review 3, 2026-11-02).
  const answers = () =>
    new Promise<boolean>((done) => {
      const s = connect({ port, host: "127.0.0.1" });
      s.setTimeout(1000, () => (s.destroy(), done(false)));
      s.once("connect", () => (s.destroy(), done(true)));
      s.once("error", () => done(false));
    });
  return tryOn("0.0.0.0").then((ok) => ok && tryOn("::")).then(async (ok) => ok && !(await answers()));
}

async function health(port: number): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Opens the board in the browser. Without a desktop (no xdg-open, no display: a server, Raspberry Pi OS Lite) it says
 * where the board is and the table keeps running (Linux review, 2026-11-02: a missing xdg-open ended the starter).
 */
/** A browser that has a kiosk mode (Chrome, Chromium, Edge): GAME_TABLE_BROWSER, or the first one found. */
export function kioskBrowser(): string | null {
  const named = process.env.GAME_TABLE_BROWSER;
  if (named) return existsSync(named) ? named : null;
  if (isMac) {
    return ["Google Chrome", "Chromium", "Microsoft Edge"].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`).find((f) => existsSync(f)) ?? null;
  }
  if (isWin) {
    const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter((r): r is string => !!r);
    const files = ["Google\\Chrome\\Application\\chrome.exe", "Chromium\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe"];
    for (const f of files) for (const r of roots) if (existsSync(join(r, f))) return join(r, f);
    return null;
  }
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
    for (const d of dirs) if (existsSync(join(d, name))) return join(d, name);
  }
  return null;
}

/** How the kiosk browser is started: nothing but the board, a profile of its own (so it is no window of the person's browser). */
export function kioskArgs(url: string, profile: string): string[] {
  // --password-store=basic: after an automatic login the keyring stays locked, and Chrome would ask for its password.
  // --disable-pinch: two fingers no longer zoom the board (D-338); the page still gets every touch, so games that use
  // two fingers work. --overscroll-history-navigation=0: a sideways swipe doesn't go back a page.
  return [
    "--kiosk",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--noerrdialogs",
    "--password-store=basic",
    "--autoplay-policy=no-user-gesture-required",
    "--disable-pinch",
    "--overscroll-history-navigation=0",
    url,
  ];
}

/**
 * The snap a browser runs in (Ubuntu's Chromium), or null: /snap/bin/<name>, a link into /snap, or a wrapper script
 * that starts /snap/bin/<name> (Ubuntu's /usr/bin/chromium-browser).
 */
export function snapOf(browser: string): string | null {
  const under = (f: string) => f.match(/^\/snap\/bin\/([\w-]+)$/)?.[1] ?? f.match(/^\/snap\/([\w-]+)\//)?.[1] ?? null;
  let real = browser;
  try {
    real = realpathSync(browser);
  } catch {}
  const named = under(browser) ?? under(real);
  if (named) return named === "bin" ? null : named;
  try {
    const head = readFileSync(real).subarray(0, 4096).toString("latin1");
    if (head.startsWith("#!")) return head.match(/\/snap\/bin\/([\w-]+)/)?.[1] ?? null;
  } catch {}
  return null;
}

/**
 * The kiosk browser's own profile (D-324). A snap browser can't write outside its snap's folders (D-357): there it is
 * ~/snap/<snap>/common/game-table-kiosk, else in the table's home.
 */
export function kioskProfile(home: string, browser: string, user = homedir()): string {
  const snap = !isWin && !isMac ? snapOf(browser) : null;
  return snap ? join(user, "snap", snap, "common", "game-table-kiosk") : join(home, "kiosk-browser");
}

/** A kiosk browser that ends this soon after its start did not show the board (D-357): the usual browser does instead. */
export const KIOSK_EARLY_EXIT_MS = 10_000;

/** What a kiosk browser's exit means (D-357): soon after its start, it failed (open the usual browser); later, the table ends. */
export const kioskExitMeans = (msSinceStart: number): "fallback" | "end" => (msSinceStart < KIOSK_EARLY_EXIT_MS ? "fallback" : "end");

/** The PowerShell command that stops browsers started with this kiosk profile (Windows, D-357). */
export function stopKioskOnWindows(profile: string): string {
  const arg = `--user-data-dir=${profile}`.replace(/'/g, "''");
  return `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${arg}') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
}

/**
 * The board in a kiosk browser (D-324): started here, so the two belong together. Returns the browser's process, or
 * null where there is none to start (no such browser, no active desktop): the board is then opened as usual.
 */
function openKiosk(url: string, home: string): ChildProcess | null {
  if (desktop() !== "active") return null;
  const browser = kioskBrowser();
  if (!browser) {
    note("--kiosk: no Chrome, Chromium or Edge was found here (GAME_TABLE_BROWSER names another); the board opens in the usual browser instead.");
    return null;
  }
  const profile = kioskProfile(home, browser);
  // A kiosk browser left from a start that was cut off would take the new window's address and end at once, and the
  // table with it: it goes first (on Windows too, D-357).
  if (isWin) spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", stopKioskOnWindows(profile)], { stdio: "ignore", timeout: 15000, windowsHide: true });
  else spawnSync("pkill", ["-f", "--", `--user-data-dir=${profile}`], { stdio: "ignore", timeout: 5000 });
  try {
    const child = spawn(browser, kioskArgs(url, profile), { stdio: "ignore" });
    child.on("error", () => note(`--kiosk: ${browser} could not be started; open ${url} in a browser on this computer.`));
    return child;
  } catch {
    return null;
  }
}

function openBrowser(url: string) {
  const manual = () => note(`Couldn't open a browser here: open ${url} in a browser on this computer, or show the board on another screen.`);
  const d = desktop();
  if (d === "none") return manual();
  // A locked or inactive desktop (a start from another session, SSH or an agent): opening a browser there took over
  // the running Chrome's profile and the old Chrome went down (mini PC review, 2026-11-02). Only an active one.
  if (d === "inactive") {
    note(`The desktop isn't active (locked, or this start comes from another session), so no browser is opened.`);
    return manual();
  }
  const [cmd, args] = isWin ? ["cmd", ["/c", "start", "", url]] : isMac ? ["open", [url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args as string[], { stdio: "ignore", detached: true });
    child.on("error", manual); // spawn reports a missing program as an event, not by throwing
    child.unref();
  } catch {
    manual();
  }
}

/**
 * Whether a browser can be opened here: always on Windows and macOS; on Linux only with a display ("none" without one:
 * a server, Raspberry Pi OS Lite) and an active desktop ("inactive": locked, or a start from another session).
 */
function desktop(): "active" | "inactive" | "none" {
  if (isWin || isMac) return "active";
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return "none";
  return desktopActive() ? "active" : "inactive";
}

/**
 * Linux: whether one of this user's graphical sessions (x11, wayland) is the active one on its seat. Without loginctl
 * (no systemd) there's no way to tell, and the browser is opened as before.
 */
function desktopActive(): boolean {
  const list = spawnSync("loginctl", ["list-sessions", "--no-legend"], { encoding: "utf8" });
  if (list.error || list.status !== 0) return true;
  const me = userInfo().username;
  for (const line of list.stdout.split("\n")) {
    const [id, , user] = line.trim().split(/\s+/);
    if (!id || user !== me) continue;
    const p = spawnSync("loginctl", ["show-session", id, "-p", "Type", "-p", "Active", "-p", "LockedHint"], { encoding: "utf8" });
    const v = Object.fromEntries(p.stdout.split("\n").filter(Boolean).map((l) => l.split("=")));
    if ((v.Type === "x11" || v.Type === "wayland") && v.Active === "yes" && v.LockedHint !== "yes") return true;
  }
  return false;
}

/** What holds a port: another Game Table (its /health names the platform's protocol), or some other program. */
/**
 * A start that finds its port taken (D-538): by a Game Table, a plain start that may open a browser opens that
 * table's board; a check, a command or a start without a browser fails as before, and so does any start when
 * another program has the port.
 */
export function secondStart(holder: "table" | "other", o: { open: boolean; smokeTest: boolean; command?: unknown }): "open" | "fail" {
  return holder === "table" && o.open && !o.smokeTest && !o.command ? "open" : "fail";
}

async function portHolder(port: number): Promise<"table" | "other"> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
    const j = (await r.json()) as { protocol?: unknown };
    return r.ok && j.protocol !== undefined ? "table" : "other";
  } catch {
    return "other";
  }
}

interface PackageManifest {
  package: { version: string; platform: string; built: string };
  gamesService: { repository: string; commit: string; commitDate: string };
  node: Record<string, string>;
  games: { id: string; name: string; version: string; test?: boolean }[];
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/**
 * games.json in the user's folder: every game on the table this start, with its version and where it came from (the
 * package, or a repository's branch, commit and download time). Public repositories are linked, private ones named.
 */
async function writeGamesList(home: string, gamesDir: string, from: Map<string, string>, downloads: Map<string, Download | null>) {
  const pkg = await readJson<PackageManifest>(join(bundled, "MANIFEST.json"));
  const games = [];
  for (const [id, label] of [...from].sort(([a], [b]) => a.localeCompare(b))) {
    const m = await readJson<{ name: string; version: string; test?: boolean }>(join(gamesDir, id, "manifest.json"));
    let source: Record<string, string>;
    if (label === "games-service") {
      source = { repository: PUBLIC_LINKS["games-service"], package: pkg?.package.version ?? "dev", commit: pkg?.gamesService.commit ?? "" };
    } else {
      const d = downloads.get(label);
      source = { repository: PUBLIC_LINKS[label] ?? label, branch: d?.branch ?? "", commit: d?.commit ?? "", downloaded: d?.downloaded ?? "" };
      // Installed from a package of the Game Table service with a game key (D-362), not from GitHub as it is now.
      if (d?.via === "game-key") Object.assign(source, { installed: "package", source: `game key, ${hostOf(d.service)}`, hash: d.hash ?? "" });
    }
    games.push({ id, name: m?.name ?? id, version: m?.version ?? "", ...(m?.test ? { test: true } : {}), ...source });
  }
  const list = { format: "game-table-games/1", package: pkg?.package ?? null, written: new Date().toISOString().replace(/\.\d+Z$/, "Z"), games };
  await writeFile(join(home, "games.json"), JSON.stringify(list, null, 2) + "\n");
  return list;
}

/** A downloaded repository's games with their versions, "chess 2026.11.23.1, liars-dice 2026.11.28.1" (D-339). */
export async function gameVersions(dir: string): Promise<string> {
  const out: string[] = [];
  for (const e of (await readdir(join(dir, "games"), { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const m = await readJson<{ id?: string; version?: string; test?: boolean; lobby?: string }>(join(dir, "games", e.name, "manifest.json"));
    if (m?.version && !m.test && m.lobby !== "preview") out.push(`${m.id ?? e.name} ${m.version}`);
  }
  return out.join(", ");
}

async function showVersion(home: string) {
  const pkg = await readJson<PackageManifest>(join(bundled, "MANIFEST.json"));
  if (pkg) {
    say(`Game Table ${pkg.package.version} for ${pkg.package.platform}, built ${pkg.package.built}`);
    say(`  games-service ${pkg.gamesService.commit.slice(0, 7)} (${pkg.gamesService.commitDate}) ${pkg.gamesService.repository}`);
    say(`  Node.js ${[...new Set(Object.values(pkg.node))].join(", ")}`);
  } else say("Game Table (no MANIFEST.json: not an installed package)");
  const list = await readJson<{ written: string; games: { id: string; version: string; repository: string; commit?: string; test?: boolean; installed?: string; source?: string; downloaded?: string }[] }>(join(home, "games.json"));
  if (!list) {
    say("No games.json yet: start the table once.");
    return;
  }
  say(`Games on the table at the last start (${list.written}):`);
  for (const g of list.games.filter((g) => !g.test)) say(`  ${g.id.padEnd(16)} ${g.version.padEnd(14)} ${g.repository}${g.commit ? ` @ ${g.commit.slice(0, 7)}` : ""}${g.installed === "package" ? ` (installed package: ${g.source}, downloaded ${g.downloaded})` : ""}`);
  say(`Details: ${join(home, "games.json")}`);
}

/** The line before a repository's download (D-442): the USB stick's starting page reads it (boot-progress.mjs). */
export const downloadingLine = (repo: string, index: number, count: number) => `Downloading ${repo} (${index + 1} of ${count}) ...`;

/**
 * The repositories of this start, downloaded (D-284): the public ones and the private ones asked for (or, with
 * --repos all, every game repository the sign-in can read). `have`: those whose games are here, `missing`: those named
 * that could not be downloaded.
 */
async function fetchRepos(o: Options, home: string, tools: string, reposDir: string, fromKey: { known: boolean; repos: string[] } = { known: false, repos: [] }): Promise<{ have: string[]; missing: string[] }> {
  const all = wantsAll(o);
  // With a game key, or packages installed with one (D-362), the private games come from those: no question and no
  // GitHub sign-in, unless --repos names repositories for GitHub too.
  const byKey = new Set(fromKey.repos.map((r) => r.toLowerCase()));
  const viaKey = (fromKey.known || fromKey.repos.length > 0) && o.repos === undefined;
  let priv = all || viaKey ? [] : await choosePrivate(o, join(home, "private-repos.txt"));
  priv = priv.filter((r) => !byKey.has(r.toLowerCase()));
  let token: string | null = null;
  if ((priv.length || o.signIn || all) && !o.noUpdate) token = await githubToken(tools);
  // --repos all (D-314): what GitHub lists for this sign-in; without it (no sign-in, no network, --no-update) what was
  // downloaded before. A repository found this way that has no games on this branch is left out without a fuss.
  const foundByName = new Set<string>();
  if (all) {
    try {
      priv = token ? await allGameRepos(token) : await downloadedGameRepos(reposDir);
      if (token) say(`Game repositories of ${OWNER} this sign-in can read: ${priv.map((r) => r.split("/")[1]).join(", ") || "(none besides the public ones)"}`);
    } catch (e) {
      priv = await downloadedGameRepos(reposDir);
      note(`GitHub did not list the repositories (${(e as Error).message}); using those downloaded before: ${priv.join(", ") || "none"}.`);
    }
    priv = priv.filter((r) => !byKey.has(r.toLowerCase())); // a package installed with a game key stays as it is
    for (const r of priv) foundByName.add(r);
  }
  const repos = [...PUBLIC_REPOS, ...priv];
  const have: string[] = [];
  const missing: string[] = [];
  for (const [i, r] of repos.entries()) {
    await moveOldLayout(reposDir, r);
    await restoreSwap(repoDir(reposDir, r).dir);
    const present = existsSync(join(repoDir(reposDir, r).dir, "games"));
    if (o.noUpdate) {
      if (present) have.push(r);
      else (missing.push(r), note(`${r} was never downloaded; start without --no-update.`));
      continue;
    }
    // Before each download, so a slow one shows which it is (the USB stick's starting page shows it too, D-442).
    say(downloadingLine(r, i, repos.length));
    try {
      await fetchGames(r, o.branch, reposDir, token);
      say(`${r} (${o.branch}): ${(await gameVersions(repoDir(reposDir, r).dir)) || "no games"}`);
      have.push(r);
    } catch (e) {
      const why = (e as Error).message;
      if (present) {
        note(`${r} could not be downloaded (${why}); using the copy from last time.`);
        have.push(r);
      } else if (foundByName.has(r)) {
        say(`${r}: left out (${why})`); // (found by its name, not asked for by name: it need not hold games)
      } else {
        missing.push(r);
        note(`${r} could not be downloaded (${why}): no access with this GitHub account, no branch ${o.branch}, or no network. Its games are left out.`);
      }
    }
  }
  // The packages installed with a game key, as they are (downloaded at this start or before; D-362).
  for (const r of fromKey.repos) if (!have.includes(r) && existsSync(join(repoDir(reposDir, r).dir, "games"))) have.push(r);
  return { have, missing };
}

// --- Private games with a game key (D-362) -----------------------------------------------------------------------
/** "games.skylar.technology" from a service's address. */
const hostOf = (url?: string) => {
  try {
    return new URL(url ?? "").host || (url ?? "");
  } catch {
    return url ?? "";
  }
};
const KEY_FROM = { option: "--game-key", file: "--game-key-file", env: "GAME_KEY", saved: "saved key" } as const;

/**
 * Each installed package, one line per repository: branch, commit, its games with their versions, and that it is an
 * installed package from the service (with its download time), not GitHub's repository as it is now.
 */
export function packageLines(pkgs: InstalledPackage[]): string[] {
  return pkgs.map((p) => {
    const games = p.games.map((g) => `${g.id} ${g.version}`).join(", ") || "no games";
    return `${p.repository} (${p.branch}, commit ${p.commit.slice(0, 7) || "?"}): ${games} — installed package from ${hostOf(p.service)} (game key), downloaded ${p.downloaded}; not from the live GitHub sources`;
  });
}

/** The key for this run (D-362); a key file that can't be read stops with its reason. */
async function gameKeyFor(o: Options, home: string) {
  try {
    return await resolveGameKey({ option: o.gameKey, file: o.gameKeyFile, env: process.env.GAME_KEY, home });
  } catch (e) {
    return fail((e as Error).message);
  }
}

/** Keep the key if asked to (--save-game-key), unless the service refused it. Returns the file, or null. */
async function maybeSave(o: Options, home: string, k: { key: string; from: string }, r: SyncResult): Promise<string | null> {
  if (!o.saveGameKey || k.from === "saved" || r.status === "refused") return null;
  return saveGameKey(home, k.key);
}

/**
 * The game key's part of a start: download what changed (not with --no-update), then name every installed package.
 * Returns what fetchRepos needs: whether a key is known, and the repositories installed as packages. Never stops the
 * start: a refused key or an unreachable service leaves the installed games, and says so.
 */
async function gameKeyStep(o: Options, home: string, reposDir: string): Promise<{ known: boolean; repos: string[] }> {
  const k = await gameKeyFor(o, home);
  if (!k && o.saveGameKey) fail("--save-game-key needs a game key: --game-key KEY, --game-key-file FILE or GAME_KEY.");
  if (k && o.noUpdate) say(`Game key ${k.key.slice(0, 9)}… (${KEY_FROM[k.from]}): --no-update, so nothing is downloaded.`);
  else if (k) {
    say(`Game key ${k.key.slice(0, 9)}… (${KEY_FROM[k.from]}): asking ${hostOf(serviceUrl())} for new versions of the private games ...`);
    const r = await syncGameKey({ key: k.key, home, reposDir, branch: o.branch });
    for (const x of r.repos.filter((x) => x.result !== "unchanged")) (x.result === "failed" ? note : say)(`  ${x.repository}: ${x.result === "failed" ? `not downloaded (${x.why})` : `downloaded ${x.commit.slice(0, 7)}`}`);
    (r.status === "ok" ? say : note)(r.message);
    const saved = await maybeSave(o, home, k, r);
    if (saved) say(`The game key is saved in ${saved}; later starts use it by themselves (--forget-game-key forgets it).`);
  }
  const pkgs = await installedPackages(reposDir);
  if (pkgs.length) {
    say("Private games installed from packages (game key):");
    for (const l of packageLines(pkgs)) say(`  ${l}`);
  }
  return { known: !!k, repos: pkgs.map((p) => p.repository) };
}

/** The installed packages as the JSON output lists them. */
const packagesJson = (pkgs: InstalledPackage[], changed: Set<string> = new Set()) =>
  pkgs.map((p) => ({ repository: p.repository, branch: p.branch, commit: p.commit, hash: p.hash, downloaded: p.downloaded, source: `game key, ${hostOf(p.service)}`, service: p.service, games: p.games, ...(changed.size ? { downloadedNow: changed.has(p.repository.toLowerCase()) } : {}) }));

/**
 * The private games with a game key on this computer, for the board (D-417): the saved key's first 9 characters and
 * its expiry as the service last said it (never the key), and the games installed with a game key.
 */
export async function privateGamesSummary(home: string, reposDir: string) {
  const saved = (await readFile(join(home, KEY_FILE), "utf8").catch(() => "")).trim();
  const state = await readKeyState(home);
  const prefix = saved ? saved.slice(0, 9) : "";
  const key = prefix ? { prefix, expiresAt: state?.keyPrefix === prefix ? state.expiresAt : null } : null;
  const packages = (await installedPackages(reposDir)).map((p) => ({ repository: p.repository, games: p.games.map((g) => ({ name: g.name || g.id, version: g.version })) }));
  return { key, packages };
}

/** `download-games` (D-362): the key's packages, then stop. Returns the exit code (EXIT). */
async function downloadGames(o: Options, home: string, reposDir: string): Promise<number> {
  // A key file that can't be read is no key either: with --json it is said in the JSON too (D-368), not only on stderr.
  let k: Awaited<ReturnType<typeof resolveGameKey>> = null;
  let unreadable = "";
  try {
    k = await resolveGameKey({ option: o.gameKey, file: o.gameKeyFile, env: process.env.GAME_KEY, home });
  } catch (e) {
    unreadable = (e as Error).message;
  }
  if (!k) {
    const message = unreadable || "No game key: give --game-key KEY, --game-key-file FILE or GAME_KEY, or save one with --save-game-key. A key comes from the person who runs Game Table (ask Klaus Hofrichter).";
    if (o.json) say(JSON.stringify({ format: "game-table-download-games/1", status: "no-key", exitCode: EXIT.usage, message, home, packages: packagesJson(await installedPackages(reposDir)) }, null, 2));
    else console.error(message);
    return EXIT.usage;
  }
  const out = o.json ? () => {} : say;
  out(`Game key ${k.key.slice(0, 9)}… (${KEY_FROM[k.from]}): asking ${hostOf(serviceUrl())} for the private games it covers ...`);
  const r = await syncGameKey({ key: k.key, home, reposDir, branch: o.branch });
  const saved = await maybeSave(o, home, k, r);
  const pkgs = await installedPackages(reposDir);
  const code = downloadExit(r, pkgs.length);
  if (o.json) {
    const state = await readKeyState(home);
    say(JSON.stringify({
      format: "game-table-download-games/1",
      status: r.status === "ok" && !pkgs.length ? "nothing" : r.status,
      exitCode: code,
      message: r.message,
      service: serviceUrl(),
      home,
      key: { prefix: k.key.slice(0, 9), from: k.from, expiresAt: r.expiresAt ?? (state?.keyPrefix === k.key.slice(0, 9) ? state.expiresAt : null), saved: !!saved || k.from === "saved" },
      offered: r.repos,
      packages: packagesJson(pkgs, new Set(r.repos.filter((x) => x.result === "downloaded").map((x) => x.repository.toLowerCase()))),
    }, null, 2));
    return code;
  }
  for (const x of r.repos) out(`  ${x.repository} (${x.ref}, commit ${x.commit.slice(0, 7)}): ${x.result === "failed" ? `not downloaded (${x.why})` : x.result === "downloaded" ? "downloaded" : "up to date"}`);
  (r.status === "ok" ? say : note)(r.message);
  if (saved) say(`The game key is saved in ${saved}; every start of the table now downloads new versions by itself.`);
  if (pkgs.length) {
    say(`Installed on this computer (${reposDir}):`);
    for (const l of packageLines(pkgs)) say(`  ${l}`);
    say("Start the table (game-table, without download-games) to play them.");
  } else say("No private games are installed.");
  return code;
}

/** `installed-games` (D-362): what is installed from packages, without asking the service. */
async function installedGames(o: Options, home: string, reposDir: string): Promise<number> {
  const pkgs = await installedPackages(reposDir);
  const state = await readKeyState(home);
  const savedKey = existsSync(join(home, KEY_FILE));
  const code = pkgs.length ? EXIT.ok : EXIT.nothing;
  if (o.json) {
    say(JSON.stringify({ format: "game-table-installed-games/1", exitCode: code, home, savedKey, key: state ? { prefix: state.keyPrefix, expiresAt: state.expiresAt, checked: state.checked, service: state.service } : null, packages: packagesJson(pkgs) }, null, 2));
    return code;
  }
  if (!pkgs.length) say(`No private games are installed from packages in ${reposDir}.`);
  else for (const l of packageLines(pkgs)) say(l);
  if (state) say(`Game key ${state.keyPrefix}…: may download until ${state.expiresAt?.slice(0, 10) ?? "?"} (as the service said on ${state.checked ?? "?"})${savedKey ? "; saved for later starts" : ""}.`);
  return code;
}

/** All games in one folder, inside the runtime unless GAME_TABLE_GAMES_FOLDER names another, with where each came from (.sources.json, games.json). */
async function buildGamesFolder(home: string, runtime: string, reposDir: string, have: string[]) {
  // All games in one folder inside the runtime: games-service's own first, then each repository's.
  // The USB stick has this folder in the computer's memory (D-546): it is written anew at every start, and a slow stick
  // stalls everything else meanwhile (52 s on a laptop).
  const gamesDir = process.env.GAME_TABLE_GAMES_FOLDER || join(runtime, "table-games");
  await rm(gamesDir, { recursive: true, force: true });
  await mkdir(gamesDir, { recursive: true });
  // The built-in games find the SDK beside the folder they are in (../../packages/sdk), as in the runtime.
  if (process.env.GAME_TABLE_GAMES_FOLDER) {
    const beside = join(dirname(gamesDir), "packages");
    await rm(beside, { force: true });
    await symlink(join(runtime, "packages"), beside, "dir");
  }
  const from = new Map<string, string>(), versions = new Map<string, string>();
  const sources: [string, string][] = [["games-service", join(runtime, "games")], ...have.map((r): [string, string] => [r, join(repoDir(reposDir, r).dir, "games")])];
  for (const [label, dir] of sources) {
    const ids: string[] = [];
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || !existsSync(join(dir, e.name, "manifest.json"))) continue;
      // In two packages, as while it moves from one to the other: the newer version is used, the older one left out (D-502).
      const version = (await readJson<{ version?: string }>(join(dir, e.name, "manifest.json")))?.version ?? "";
      const had = from.get(e.name);
      if (had) {
        const use = compareVersions(version, versions.get(e.name)!) > 0;
        note(`${e.name} is in ${had} (${versions.get(e.name)}) and in ${label} (${version}); the one from ${use ? label : had} is used.`);
        if (!use) continue;
      }
      versions.set(e.name, version);
      await rm(join(gamesDir, e.name), { recursive: true, force: true });
      await cp(join(dir, e.name), join(gamesDir, e.name), { recursive: true });
      from.set(e.name, label);
      // Test games stay for the checks, but aren't named here: the board hides them (Linux review, 2026-11-02).
      if (!(await readJson<{ test?: boolean }>(join(dir, e.name, "manifest.json")))?.test) ids.push(e.name);
    }
    say(`Games from ${label}: ${ids.join(", ") || "(none)"}`);
  }
  // Which repository each game came from, for the lobby (D-287): the table host reads it beside the games.
  // With the branch and commit it was downloaded at, for a local table's notice (D-289), and in games.json.
  const downloads = new Map<string, Download | null>();
  for (const r of have) downloads.set(r, await readJson<Download>(repoDir(reposDir, r).info));
  // A package installed with a game key (D-362) says so ("via": "package"), with when it was downloaded: the board's
  // notice tells it from a download from GitHub at this start.
  const sourcesJson: Record<string, { repo: string; private: boolean; branch?: string; commit?: string; via?: "package"; downloaded?: string }> = {};
  for (const [id, label] of from) {
    if (label === "games-service") continue;
    const d = downloads.get(label);
    sourcesJson[id] = {
      repo: label,
      private: !ALL_PUBLIC_REPOS.includes(label),
      ...(d?.branch ? { branch: d.branch } : {}),
      ...(d?.commit ? { commit: d.commit.slice(0, 7) } : {}),
      ...(d?.via === "game-key" ? { via: "package" as const, downloaded: d.downloaded } : {}),
    };
  }
  await writeFile(join(gamesDir, ".sources.json"), JSON.stringify(sourcesJson, null, 2) + "\n");
  const gamesList = await writeGamesList(home, gamesDir, from, downloads);
  return { gamesDir, gamesList };
}

/** The table's key, made at the first start; a file left empty by a power cut gets a new one (D-483). */
export async function tableKeyOf(dataDir: string): Promise<string> {
  const f = join(dataDir, "table-key");
  const kept = (await readFile(f, "utf8").catch(() => "")).trim();
  if (kept) return kept;
  const key = randomBytes(16).toString("hex");
  await writeFile(`${f}.new`, key + "\n", { mode: 0o600 });
  await rename(`${f}.new`, f);
  return key;
}

/** The table host's environment for this start. */
async function buildEnv(o: Options, version: string, dataDir: string, gamesDir: string): Promise<{ env: NodeJS.ProcessEnv; phones: string }> {
  const tableKey = await tableKeyOf(dataDir);
  const ip = await routeAddress();

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(o.port),
    DATA_DIR: dataDir,
    GAMES_DIR: gamesDir,
    TABLE_KEY: tableKey,
    TABLE_NAME: process.env.TABLE_NAME || (isWin ? process.env.COMPUTERNAME : undefined) || "Game Table",
    SHOW_TEST_GAMES: "0",
    SHOW_PREVIEW_GAMES: "0", // experiments are for scripts/local-table.sh only, never the packages (D-426)
    LOCAL_TABLE: "1",
    TABLE_QUIT: "1", // the board's Advanced window can quit this table (D-315): the way out of a kiosk browser
    APP_VERSION: version,
  };
  // The table's own screen, this start only (D-319).
  for (const s of SCREEN_OPTIONS) if (o.screen[s.name] !== undefined) env[s.env] = o.screen[s.name];
  delete env.CLOUD_URL;
  delete env.TABLE_CODE;
  if (o.service) env.CLOUD_URL = SERVICE_URL;
  if (o.code) env.TABLE_CODE = o.code;
  // Phones join through the service while the table is connected to it (D-405), unless switched off for this start.
  if (!o.joinAnywhere) env.JOIN_ANYWHERE = "0";
  // PUBLIC_URL set by the user wins (a VPN can make the default route's address the wrong one for phones). Without it
  // the table host follows the computer's address itself (D-415): a Wi-Fi joined later, another network, none.
  if (process.env.PUBLIC_URL) env.PUBLIC_URL = process.env.PUBLIC_URL;
  else delete env.PUBLIC_URL;
  return { env, phones: env.PUBLIC_URL || (ip ? `http://${ip}:${o.port}` : "") };
}

/** --smoke-test: what is wrong with the table that started (nothing: an empty list). */
async function smokeTest(o: Options, up: boolean, output: () => string, gamesList: Awaited<ReturnType<typeof writeGamesList>>, missing: string[]): Promise<string[]> {
  const problems: string[] = [];
  if (!up) return ["the table did not answer on /health"];
  try {
    const b = await fetch(`http://127.0.0.1:${o.port}/board/`);
    if (!b.ok) problems.push(`/board/ answered ${b.status}`);
  } catch (e) {
    problems.push(`/board/ failed: ${(e as Error).message}`);
  }
  let line: string | undefined;
  for (let i = 0; i < 20 && !line; i++) {
    line = output().split("\n").find((l) => /table-host\] games:/.test(l));
    if (!line) await new Promise((ok) => setTimeout(ok, 500));
  }
  if (!line) problems.push("the host printed no games line");
  else {
    const listed = line.replace(/^.*?games:\s*/, "").replace(/\s+\(.*$/, "").split(/,\s*/);
    for (const g of o.expectGames) if (!listed.includes(g)) problems.push(`game ${g} is not on the table`);
  }
  for (const g of o.expectGames) {
    const entry = gamesList.games.find((x) => x.id === g);
    if (!entry || !entry.version || !("commit" in entry) || !entry.commit) problems.push(`games.json has no version and commit for ${g}`);
  }
  if (!existsSync(join(bundled, "MANIFEST.json"))) problems.push("the package has no MANIFEST.json");
  // A named repository that is not on the table fails the check, so an agent can't report success without it.
  for (const r of missing) problems.push(`${r} could not be downloaded, so its games are not on the table`);
  return problems;
}

async function main() {
  // Output cut short (--version | head -1) ends quietly instead of with an EPIPE stack trace.
  for (const s of [process.stdout, process.stderr]) s.on("error", (e: NodeJS.ErrnoException) => (e.code === "EPIPE" ? process.exit(0) : undefined));
  const o = parseArgs(process.argv.slice(2));
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 26) fail(`Node.js 26 is needed (this is ${process.versions.node}).`);
  const home = resolve(o.home || defaultHome());
  if (o.showVersion) {
    await showVersion(home);
    return;
  }
  if (o.forgetGameKey) {
    const had = await forgetGameKey(home);
    if (!o.removeGames) {
      say(had ? `The saved game key is deleted (${join(home, KEY_FILE)}). The games it downloaded stay installed.` : "No game key was saved.");
      return;
    }
    // (D-417) The packages installed with a game key, and what the starter remembers of the key (its start, expiry).
    const removed = await removeKeyPackages(join(home, "repos"));
    await rm(join(home, KEY_STATE_FILE), { force: true });
    say(had ? `The saved game key is deleted (${join(home, KEY_FILE)}).` : "No game key was saved.");
    if (!removed.length) say("No games were installed with a game key.");
    else {
      say(`Removed the games installed with a game key (${removed.length} ${removed.length === 1 ? "package" : "packages"}); the table drops them at its next start:`);
      for (const p of removed) say(`  ${p.repository}: ${p.games.map((g) => `${g.id} ${g.version}`).join(", ") || "no games"}`);
    }
    return;
  }
  // The game key's commands (D-362): no table, no port, no runtime copy.
  // (exitCode, not exit(): the JSON on stdout is written out in full first, on a pipe too.)
  if (o.command === "download-games") return void (process.exitCode = await downloadGames(o, home, join(home, "repos")));
  if (o.command === "installed-games") return void (process.exitCode = await installedGames(o, home, join(home, "repos")));
  const tools = join(home, "tools");
  const reposDir = join(home, "repos");
  const dataDir = join(home, "data");
  for (const d of [home, tools, reposDir, dataDir]) await mkdir(d, { recursive: true });
  // Before any download: a taken port would only stop the start after all of it (feedback, 2026-11-01).
  if (!(await portFree(o.port))) {
    const holder = await portHolder(o.port);
    // Started again while the table runs (D-538): its board's window was closed, or the board is on another screen,
    // and a second start is what a person tries. The board opens; the table that runs is left as it is.
    if (secondStart(holder, o) === "open") {
      const url = `http://localhost:${o.port}/board/`;
      say(`Game Table is already running on this computer: opening its board (${url}). To start it anew, quit it first (Advanced › Quit the table… on the board, or close its window).`);
      if (!(o.screen.kiosk && openKiosk(url, home))) openBrowser(url);
      return;
    }
    fail(holder === "table"
      ? `Port ${o.port} is in use by another Game Table that is still running. Close it (its window, or Ctrl+C), or start with --port ${o.port + 1}.`
      : `Port ${o.port} is in use by another program (not a Game Table). Start with another port, like --port ${o.port + 1}, and give it at every start.`);
  }

  // The platform itself, brought up to date and started in this one's place (D-502). Not from a checkout (no manifest).
  const own = (await readJson<PackageManifest>(join(bundled, "MANIFEST.json")))?.gamesService;
  if (own?.commitDate && !handedOver() && !process.env.GAME_TABLE_NO_PLATFORM_UPDATE) {
    for (const p of await platforms({ home, own: { commit: own.commit, commitDate: own.commitDate }, download: !o.noUpdate, url: process.env.GAME_TABLE_PLATFORM_URL, say, note })) {
      const code = await handOver(home, p.commit, process.argv.slice(2));
      if (code !== null) process.exit(code);
      note(`Game Table ${p.version} did not start; going back to the version before it.`);
    }
  }

  // The runtime, copied into the user's folder once per package version: the package may be read-only
  // (an app bundle), and the built-in games reach the SDK by a relative path, so all games sit inside this copy.
  const version = (await readFile(join(bundled, "VERSION"), "utf8").catch(() => "dev")).trim();
  // A platform downloaded by its package runs where it is, no copy.
  const runtime = handedOver() ? bundled : join(home, "runtime");
  const stamp = join(runtime, ".package-version");
  if (runtime !== bundled && (!existsSync(stamp) || (await readFile(stamp, "utf8")).trim() !== version)) {
    say(`Setting up Game Table ${version} in ${runtime} ...`);
    await rm(runtime, { recursive: true, force: true });
    await cp(bundled, runtime, { recursive: true });
    await writeFile(stamp, version + "\n");
  }

  const fromKey = await gameKeyStep(o, home, reposDir);
  const { have, missing } = await fetchRepos(o, home, tools, reposDir, fromKey);
  const { gamesDir, gamesList } = await buildGamesFolder(home, runtime, reposDir, have);
  const { env, phones } = await buildEnv(o, version, dataDir, gamesDir);
  // What the board's Advanced › This computer says of private games (D-417): never the key, only its start.
  env.TABLE_PRIVATE_GAMES = JSON.stringify(await privateGamesSummary(home, reposDir));
  // The page for the game key (D-516); the USB stick has its own (D-417).
  let page: GamesPage | null = null;
  if (!env.TABLE_COMPUTER_PAGE && !o.smokeTest) {
    page = await gamesPage({ starter: { program: [process.execPath, fileURLToPath(import.meta.url)], options: ["--home", home, "--branch", o.branch] }, env, board: `http://localhost:${o.port}/board/`, restart: () => restart() }).catch((e: Error) => (note(`Private games can't be set from the board: ${e.message}`), null));
    if (page) Object.assign(env, { TABLE_COMPUTER_PAGE: page.url, TABLE_COMPUTER_PAGE_LABEL: "Private games (game key)", TABLE_COMPUTER_PAGE_GAMES: "1" });
  }

  say("");
  say(`Game Table ${version} on this computer`);
  say(`  board:   http://localhost:${o.port}/board/`);
  if (phones) say(`  phones:  scan the QR code on the board: it holds ${phones} and a join code that is new at every start; on the same network as this computer (its WiFi, or a WiFi on the same router), not mobile data or a guest WiFi${env.PUBLIC_URL ? "" : ". The QR code follows this computer's address when its network changes"}`);
  else say("  phones:  this computer is not on a network yet: connect it to a Wi-Fi or a cable, and the board's QR code appears by itself");
  if (o.service) {
    say(`  service: ${SERVICE_URL}: remote players can join once the table is approved`);
    if (!o.code) say(`           If the board shows a pairing code, approve it in the console at ${CONSOLE_URL}.`);
  } else {
    say("  service: none: players here only, no remote players (--service joins the Game Table service)");
  }
  say(`  data:    ${home}`);
  if (isWin) say("If Windows asks whether Node.js may communicate on networks, allow Private networks, or phones cannot join.");
  if (isMac) say("If macOS asks whether \"node\" may accept incoming connections, allow it, or phones cannot join.");
  // Terminal asks before it closes a window with a running program: the table runs on until Terminate (macOS review 3).
  if (!o.smokeTest) say(isMac ? "Stop with Ctrl+C, or close this window and click Terminate when Terminal asks." : "Stop with Ctrl+C or by closing this window.");
  say("");

  const startTable = (): ChildProcess => spawn(process.execPath, [join(runtime, "apps", "table-host", "src", "main.ts")], {
    cwd: runtime,
    env,
    stdio: o.smokeTest ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  let child = startTable();
  let output = "";
  child.stdout?.on("data", (d) => (output += d));
  child.stderr?.on("data", (d) => (output += d));
  let exited = false;
  child.on("exit", () => (exited = true));
  /** Its end is the starter's, unless it only makes room for the next one (`restart`). */
  const endWith = (table: ChildProcess) => {
    const end = (code: number | null) => { if (table === child) process.exit(code ?? 0); };
    if (table.exitCode !== null) end(table.exitCode);
    else table.on("exit", end);
  };
  /** The table again with the private games there are now (D-516), without a download. True once it answers. */
  async function restart(): Promise<boolean> {
    say("Starting the table again with the private games there are now ...");
    const old = child;
    const gone = new Promise<void>((ok) => (old.exitCode !== null ? ok() : void old.on("exit", () => ok())));
    child = null!; // (whatever ends now is not the end)
    // As Quit on the board does, so what it keeps is written, on Windows too; else by a signal.
    await fetch(`http://127.0.0.1:${o.port}/api/v1/quit`, { method: "POST", headers: { "x-table-key": env.TABLE_KEY! }, signal: AbortSignal.timeout(3000) }).catch(() => old.kill("SIGTERM"));
    const late = setTimeout(() => old.kill("SIGKILL"), 10_000);
    await gone;
    clearTimeout(late);
    const pkgs = (await installedPackages(reposDir)).map((p) => p.repository);
    await buildGamesFolder(home, runtime, reposDir, [...new Set([...have, ...pkgs])].filter((r) => existsSync(join(repoDir(reposDir, r).dir, "games"))));
    env.TABLE_PRIVATE_GAMES = JSON.stringify(await privateGamesSummary(home, reposDir));
    child = startTable();
    endWith(child);
    for (let i = 0; i < 120; i++) {
      if (await health(o.port)) return true;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    return false;
  }
  // Closing the Terminal window sends SIGHUP: the table host stops with the launcher, whichever signal ends it.
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, () => (child ? child.kill(sig === "SIGHUP" ? "SIGTERM" : sig) : process.exit(1)));
  let kiosk: ChildProcess | null = null;
  process.on("exit", () => {
    kiosk?.kill("SIGTERM");
    child?.kill("SIGTERM"); // (nothing happens to one that has ended)
  });

  let up = false;
  for (let i = 0; i < 120 && !exited && !up; i++) {
    up = await health(o.port);
    if (!up) await new Promise((ok) => setTimeout(ok, 500));
  }
  if (up) await answered();
  // A slow computer: later than that is an answer, too (or a platform that works would be given up, D-502).
  else if (!exited) void (async () => { while (!exited && !(await health(o.port))) await new Promise((ok) => setTimeout(ok, 2000)); if (!exited) await answered(); })().catch(() => {});

  if (o.smokeTest) {
    const problems = await smokeTest(o, up, () => output, gamesList, missing);
    child.kill();
    say("--- table host output ---");
    say(output.trimEnd());
    if (problems.length) fail(`SMOKE TEST FAILED: ${problems.join("; ")}`);
    say("SMOKE TEST PASSED");
    process.exit(0);
  }

  if (!up) {
    if (exited) fail(`The table host stopped (exit ${child.exitCode}); see the messages above.`);
    note(`The table host does not answer yet; open http://localhost:${o.port}/board/ yourself when it does.`);
  } else if (o.open && o.screen.kiosk && (kiosk = openKiosk(`http://localhost:${o.port}/board/`, home))) {
    // The two belong together: the table ends when its browser is closed, and the browser when the table ends
    // (Quit the table on the board, Ctrl+C here).
    say("The board is open in a kiosk browser. To leave it: Advanced › Quit the table… on the board, or Alt+F4.");
    const startedAt = Date.now();
    kiosk.on("exit", () => {
      kiosk = null;
      if (child && child.exitCode !== null) return;
      // Gone at once (a profile it can't write, another browser that took the window over, D-357): it never showed the
      // board, so the table stays and the board opens in the usual browser.
      if (kioskExitMeans(Date.now() - startedAt) === "fallback") {
        note("--kiosk: the kiosk browser closed right after it started; the board opens in the usual browser instead.");
        openBrowser(`http://localhost:${o.port}/board/`);
        return;
      }
      if (child) child.kill("SIGTERM");
      else process.exit(0); // (closed while the table was starting again)
    });
  } else if (o.open) {
    openBrowser(`http://localhost:${o.port}/board/`);
    say(`No board window? Open http://localhost:${o.port}/board/ in a browser on this computer.`);
  }
  endWith(child);
}

// (Started as the program; a test imports its parts without starting a table.)
if (import.meta.main) await main().catch((e: Error) => fail(`Game Table could not start: ${e.message}`));
