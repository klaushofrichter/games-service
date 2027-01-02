// The table: players, seats, orientation, game selection and the running game.
// The lobby owns the table; the running game owns everything inside it.
import type { ScreenOptions } from "./screen-options.ts";
import { EventEmitter } from "node:events";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  CODE_ALPHABET,
  JOIN_CODE_DIGITS,
  JOIN_KEY_LENGTH,
  JOIN_REF_LENGTH,
  OLD_LOG_NOTE,
  PLAYER_COLORS,
  allowedPlayerCounts,
  lobbyPlace,
  maxPlayers,
  rotateEdge,
  seatEdges,
  type Edge,
  type GameAvailability,
  type GameSummary,
  type LobbyState,
  type Manifest,
  type Phase,
  type PlayerInfo,
  type SeatLayout,
  type CloudStatus,
} from "../../../packages/protocol/src/index.ts";
import { count, createRng, list, type GameEvent, type Intent, type SeatInfo } from "../../../packages/sdk/src/index.ts";
import { GameData, GameDataError, type GameRef } from "./game-data.ts";
import { HOW_TO_PLAY, settingApplies, settingsWithDefaults, type InstalledGame } from "./games.ts";
import { withStatistics } from "./stats.ts";
import { GameRuntime, isCurrentLog, realClock, type AiMoveMeta, type LogRecord, type PauseReason, type ResumeReason } from "./runtime.ts";
import { movesFor } from "./moves.ts";
import { JoinRequests, type JoinRequestAnswer } from "./join-requests.ts";
import { compareVersions } from "../../../packages/protocol/src/game-version.ts";
import { baseMeta, countRecords, rebuild, verifyGame, verifySummary } from "./game-log.ts";
import { AiCancelled, AiWorker, aiMove, isPromise, usesWorker } from "./ai.ts";
import { isCurrentMeta, type LogStore, type PlayerMeta, type RunningLog } from "./logs.ts";
import { localPage, type ComputerTimeZone } from "./time-zone.ts";

/** The URL a deck fetches a game's rules from (D-099), or null. */
/** A game's poster (D-509) with its pictures as addresses; nothing for a game without one. */
const posterOf = ({ manifest: { id, poster } }: InstalledGame) =>
  poster && Object.keys(poster).length ? { poster: Object.fromEntries(Object.entries(poster).map(([k, v]) => [k, k === "tagline" ? v : `/games/${id}/${v}`])) } : {};
const howToPlayUrl = (g: InstalledGame) => (g.howToPlay ? `/games/${g.manifest.id}/${HOW_TO_PLAY}` : null);
/** A session token: 24 random bytes, base64url. */
const newSessionToken = () => randomBytes(24).toString("base64url");

/** The longest player name (D-148): longer ones are cut. Room for "Alexandra 12" on every seat plate and result table. */
export const MAX_NAME = 12;

/** Spaces tidied, control characters dropped, cut to MAX_NAME characters (not UTF-16 units, so emoji stay whole). */
export function trimName(raw: unknown): string {
  const n = String(raw ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, "").replace(/\s+/g, " ").trim();
  return Array.from(n).slice(0, MAX_NAME).join("").trim();
}

/** What a new game needs on a table set up with the game service while it has no connection to it (D-432). */
export const SERVICE_NEED = "needs the connection to the game service";
/** Why another remote player or watcher can't come in (D-168): one message wherever the remote places are counted. */
export const REMOTE_FULL = "the table has no room for more remote players or watchers";

/** What makes two names the same (D-148): case, accents as typed (é ≠ e), and spacing don't matter beyond that. */
const nameKey = (n: string) => n.normalize("NFKC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim();

export class TableError extends Error {
  readonly status: number;
  /** A machine-readable reason where a client acts on it, e.g. "no-seat" (D-129). */
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Private games with a game key on this computer (D-417): what the board may say of them, nothing secret. */
export interface PrivateGames {
  key: { prefix: string; expiresAt: string | null } | null;
  packages: { repository: string; games: { name: string; version: string }[] }[];
}

/**
 * TABLE_PRIVATE_GAMES (the starter's JSON) as PrivateGames, or undefined. Only what the board may show: a key's start
 * of at most 9 characters ("gtk_" and 5 more, so a whole key can't get through even if given), an ISO date, names and
 * versions; anything else is dropped.
 */
export function privateGamesOf(json: string | undefined): PrivateGames | undefined {
  if (!json) return undefined;
  let v: { key?: { prefix?: unknown; expiresAt?: unknown } | null; packages?: unknown };
  try {
    v = JSON.parse(json);
  } catch {
    return undefined;
  }
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  const prefix = text(v?.key?.prefix, 64);
  const key = /^gtk_[A-Za-z0-9_-]{1,5}$/.test(prefix) ? { prefix, expiresAt: /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(text(v?.key?.expiresAt, 40)) ? text(v?.key?.expiresAt, 40) : null } : null;
  const packages = (Array.isArray(v?.packages) ? v.packages : []).slice(0, 50).flatMap((p: { repository?: unknown; games?: unknown }) => {
    const repository = text(p?.repository, 120);
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) return [];
    const games = (Array.isArray(p.games) ? p.games : []).slice(0, 50).map((g: { name?: unknown; id?: unknown; version?: unknown }) => ({ name: text(g?.name, 80) || text(g?.id, 80), version: text(g?.version, 40) })).filter((g: { name: string }) => g.name);
    return [{ repository, games }];
  });
  return { key, packages };
}

/** A page of the table's computer that its own board links to (D-414): an address on this computer, and the button's words. */
export interface ComputerPage {
  url: string;
  label: string;
  /** The page is about private games only (an installed package's, D-516): the board offers it with them. */
  games?: true;
}

/**
 * TABLE_COMPUTER_PAGE and TABLE_COMPUTER_PAGE_LABEL as a page of the computer (D-414), or undefined. Only a page on
 * this computer (http on localhost or 127.0.0.1): the board opens it in its own window, where nothing else is reachable.
 */
export function computerPageOf(url: string | undefined, label: string | undefined, games = false): ComputerPage | undefined {
  if (!url) return undefined;
  const page = localPage("TABLE_COMPUTER_PAGE", url, "http://localhost:PORT/ or http://127.0.0.1:PORT/");
  const words = (label ?? "").trim().slice(0, 60);
  return { url: page, label: words || "Settings of this computer", ...(games ? { games: true } : {}) };
}

export interface TableConfig {
  tableName: string;
  publicUrl: string; // e.g. http://192.168.1.20:8080
  graceMs: number; // how long a disconnected seat is held
  /** A minute of the away-to-AI rule (D-236); shorter only for the browser tests (AWAY_TO_AI_MINUTE_MS). */
  awayToAiMinuteMs: number;
  aiDelayMs: number; // pause before an AI acts, so people can follow
  /** AI players wait until the table's board has shown everything (D-141); off for fast tests (BOARD_PACING=0). */
  boardPacing: boolean;
  /** An AI waits at most this long for a board that does not answer (D-141). */
  boardPaceTimeoutMs: number;
  joinTokenTtlMs: number;
  maxRemotePlayers: number;
  showTestGames: boolean; // stub games used by the automated tests
  /** Experiments (`"lobby": "preview"`, D-426): only tables started with scripts/local-table.sh show them (SHOW_PREVIEW_GAMES=1). */
  showPreviewGames: boolean;
  /** The table may be quit from its own board (TABLE_QUIT=1, D-315). */
  canQuit: boolean;
  /**
   * A page of the table's computer (TABLE_COMPUTER_PAGE, D-414): its own settings, such as Wi-Fi on the USB stick,
   * served on this computer. The table's own board offers it in Advanced › This computer; remote boards never see it.
   */
  computerPage?: ComputerPage;
  /**
   * Private games with a game key (D-417), as the starter found them at this start (TABLE_PRIVATE_GAMES): the saved
   * key's first characters and expiry (never the key), and the games installed with it. The table's own board shows
   * it in Advanced › This computer; remote boards never see it.
   */
  privateGames?: PrivateGames;
  /** What this start asks of the table's own screen (--screensaver, --pointer, --sound, D-319). */
  screen?: ScreenOptions;
  /** A snapshot of the whole state in the log every N inputs (D-116); 0: none. */
  logSnapshotEvery: number;
  /** The developer setting's value at start (ALLOW_NO_LOCAL_PLAYER, D-118); the board can change it until a restart. */
  allowNoLocalPlayer: boolean;
  /** How long a request to join waits for the board's answer (D-379); 2 minutes, shorter for tests (JOIN_REQUEST_TTL_MS). */
  joinRequestTtlMs?: number;
  /** Play from the board (D-175): the developer setting at start (BOARD_DECK=1). */
  boardDeck: boolean;
  /**
   * Phones may join through the game service (D-405) while the table is connected to it: on unless JOIN_ANYWHERE=0.
   * Without the service it changes nothing.
   */
  joinAnywhere?: boolean;
}

interface Player extends PlayerInfo {
  sessionToken: string | null; // null for AI players
  remoteSession?: string; // the cloud session a remote player came through: one player per invite
  graceTimer?: NodeJS.Timeout;
  aiSeed?: number;
  chosenColor?: string; // picked in the board's settings (D-106)
  /** Left the running game from their phone (D-158): the seat waits for the board to hand it to an AI player. */
  leftGame?: boolean;
  /** The colour the player got when first seated (their seat's, else a free one); it moves with them (D-117). */
  keptColor?: string;
  /** An AI player that took a person's seat in an exchange (D-159): that person's name, who gets the seat back (D-222). */
  standsInFor?: string;
  /** An AI player's options chosen by hand (D-392): in its own window or the exchange window; the table's starting
   *  values for new AI players no longer change them. */
  aiByHand?: string[];
  /** The game whose starting values for new AI players this AI player's other options came from (D-392). */
  aiStartOf?: string;
  /** A person at the table who joined from the deck beside the board (D-175), not from a phone: the board's own
   *  player, who doesn't stand in the way of Play from the board (D-397). A phone that takes the seat clears it. */
  onBoard?: boolean;
}

/** A remote player who takes one of the table's remote places (D-168); one who left only watches (D-170). */
const isRemotePlace = (p: Player) => p.location === "remote" && !p.leftGame;

/**
 * A local join or exchange code (D-379): 4 digits, 0000 to 9999, each equally likely, from the cryptographic source.
 * Guessing is held back by the server's lock-out after wrong codes (code-guard.ts).
 */
/** A reference or key of the join link through the game service (D-405): `n` characters of CODE_ALPHABET, each equally likely. */
function longToken(n: number): string {
  let out = "";
  for (let i = 0; i < n; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}
/** Two codes compared without telling by the time it takes where they differ. */
function sameCode(a: string, b: string): boolean {
  const x = Buffer.from(a.toUpperCase());
  const y = Buffer.from(b);
  return x.length === y.length && y.length > 0 && timingSafeEqual(x, y);
}

function shortToken(): string {
  return String(randomInt(10 ** JOIN_CODE_DIGITS)).padStart(JOIN_CODE_DIGITS, "0");
}

function newId(prefix: string) {
  return `${prefix}_${randomBytes(6).toString("hex")}`;
}

/** A table's refusal as a sentence for a phone: "ann is …; choose another name" → "Ann is …; choose another name." */
const sentence = (m: string) => m[0].toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : ".");

/** "takes exactly 2 players", "takes at most 4 players": what the game takes, for a refusal. */
function takesText(m: Manifest): string {
  return `takes ${allowedPlayerCounts(m).length === 1 ? "exactly" : "at most"} ${count(maxPlayers(m), "player")}`;
}

/** A TableError (400) unless `v` is a plain object (not null, not a list). */
function plainObject(v: unknown, what: string): asserts v is Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new TableError(400, `${what} must be an object`);
}

/** The game's settings with its defaults; a setting that does not fit is a TableError (400) that names it. */
function validSettings(m: Manifest, given: Record<string, unknown>): Record<string, unknown> {
  try {
    return settingsWithDefaults(m, given);
  } catch (e) {
    throw new TableError(400, (e as Error).message);
  }
}

/**
 * Why no phone joins at the table while it is played from its board (D-175, D-397): for the phone that tries, by the
 * join code, its QR code or a request to join.
 */
const BOARD_DECK_NO_PHONES =
  "This table is played from its board right now: its one player at the table plays on the board, without a phone, so phones can't join here. Remote players join with an invite.";

/**
 * Why Play from the board can't be switched on (D-397): these people are at the table with their phones, and it is for
 * one person at the table, the one on the board.
 */
function boardDeckPhonesText(names: string[]): string {
  const who = list(names);
  const them = names.length === 1 ? names[0] : "them";
  return `${who} ${names.length === 1 ? "is" : "are"} at the table with ${names.length === 1 ? "a phone" : "phones"}. Play from the board is for a single player at the table, the one on the board: remove ${them} first.`;
}

/** A person joining, connected, with a new session and no seat yet. */
function newHuman(name: string, location: "local" | "remote", ready: boolean, remoteSession?: string): Player {
  return { id: newId("p"), name, kind: "human", location, seat: null, connected: true, ready, sessionToken: newSessionToken(), ...(remoteSession !== undefined ? { remoteSession } : {}) };
}

/** An AI player at the table, ready, with a seed of its own for its randomness. */
function newAi(name: string, seat: number | null, extra: Partial<Player> = {}): Player {
  return { id: newId("ai"), name, kind: "ai", location: "local", seat, connected: true, ready: true, sessionToken: null, aiSeed: randomInt(2 ** 31), ...extra };
}

/** `p` takes over a colour (D-117): the one the seat's player had, so the seat looks the same. */
function inheritColor(p: Player, color: string | undefined) {
  if (!color) return;
  p.chosenColor = color;
  p.keptColor = color;
}

/** How many times the board's usual time to answer the phones wait for a game's end on it (D-461). */
const RESULT_PATIENCE = 3;

export class Table extends EventEmitter {
  private players = new Map<string, Player>();
  layout: SeatLayout = 4;
  frontEdge: Edge = "south";
  /** The edge games face on the table's board (D-101, D-151): the last north or south the table faced. */
  gameFacing: "north" | "south" = "south";
  phase: Phase = "idle";
  private selected: { game: InstalledGame; settings: Record<string, unknown> } | null = null;
  /** Sound effects on the boards (D-092); on until someone turns them off in the board's settings. */
  private sound = true;
  /**
   * The table's rules for games with AI players (D-236, D-237), set in the board's settings before a game: minutes a
   * player of a running game may be away before an AI player takes their seat (0: never, D-159), and whether a random AI
   * option avoids values other AI players have. In memory, so they last until a restart.
   */
  private awayToAi: 0 | 3 | 5 = 0;
  private distinctAiStyles = true;
  private awayToAiTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Display choices per game id (D-088), set from the board's settings; kept with the game's data (D-302). */
  private prefs = new Map<string, Record<string, unknown>>();
  /** What games keep on this table between games (D-302); in memory unless the host gives a folder. */
  readonly data: GameData;
  runtime: GameRuntime | null = null;
  private summary: GameSummary | null = null;
  private stateRev = 0;
  private joinToken = "";
  private joinTokenExpires = 0;
  private gameStartedAt = 0;
  /** The running game's log as it is written to disk (D-116), and its run.json so far. */
  private runningLog: { log: RunningLog; meta: ReturnType<typeof baseMeta> } | null = null;
  /** The table's identity at the service, set by the cloud link; null without the service. */
  tableId: string | null = null;
  cloud: CloudStatus = { status: "disabled" };
  /**
   * Set up with the game service (CLOUD_URL, set by host.ts): its new games start only while the table is connected
   * to it (D-432). A local table (no service, status "disabled") starts them as it likes.
   */
  usesService = false;
  /** The git checkouts the games run from (D-251), found once at start (host.ts). */
  checkouts: LobbyState["checkouts"] = [];
  /** A table of scripts/local-table.sh (D-251): the board tells it is local, once. */
  localTable = false;
  /** The computer has no address on a network (D-415): the board says so instead of a QR code phones can't use. */
  noNetwork = false;
  /** The computer's time zone as a page of it says (TABLE_TIME_ZONE_URL, D-420), for the board's clock; null: unknown. */
  computerTimeZone: ComputerTimeZone | null = null;
  readonly metrics = { gamesPlayed: 0, gamesTerminated: 0, totalGameMs: 0, simulations: 0 };

  /** When this table started: tells one start from the next (D-319). */
  private readonly startedAt = Date.now();
  readonly config: TableConfig;
  readonly games: Map<string, InstalledGame>;
  readonly logs: LogStore;

  constructor(config: TableConfig, games: Map<string, InstalledGame>, logs: LogStore, data: GameData = new GameData()) {
    super();
    this.setMaxListeners(32); // every AI player that waits for the board listens for boardShown (D-141)
    this.config = config;
    this.joinRequests = new JoinRequests(() => this.changed(), config.joinRequestTtlMs ? { ttlMs: config.joinRequestTtlMs } : {});
    this.data = data;
    for (const [id, prefs] of data.allPrefs()) this.prefs.set(id, prefs);
    this.allowNoLocalPlayer = config.allowNoLocalPlayer;
    this.boardDeck = config.boardDeck;
    this.games = games;
    this.logs = logs;
    this.rotateJoinToken();
    // Expired join codes are replaced proactively so the board's QR code always works.
    this.joinTimer = setInterval(() => {
      if (Date.now() > this.joinTokenExpires) {
        this.rotateJoinToken();
        this.changed();
      }
    }, 5000);
    this.joinTimer.unref();
  }

  private joinTimer: NodeJS.Timeout;

  // ---------- state ----------

  /** A game is running (or ending): the lobby's seats, layout, names and games wait until it is over. */
  get playing() {
    return this.phase === "active" || this.phase === "paused" || this.phase === "terminating";
  }

  /** A game is running or paused (not ending, not over): it has a runtime that takes moves, pauses and exchanges. */
  get inGame() {
    return this.phase === "active" || this.phase === "paused";
  }

  /** The runtime of the game that is running or paused, else a TableError (409). */
  private assertInGame(): GameRuntime {
    if (!this.runtime || !this.inGame) throw new TableError(409, "no game is running");
    return this.runtime;
  }

  /** The runtime of the game that is running (not paused), else a TableError (409) that says which. */
  private activeRuntime(): GameRuntime {
    if (this.phase !== "active" || !this.runtime) throw new TableError(409, this.phase === "paused" ? "the game is paused" : "no game is running");
    return this.runtime;
  }

  /** The runtime of a game that is running or paused and not over, else null. */
  private get liveRuntime(): GameRuntime | null {
    const rt = this.runtime;
    return rt && !rt.over && this.inGame ? rt : null;
  }

  /** A pause record for the board and phones; `extra` adds the reason's details (who is waited for). */
  private pauseOf<R extends PauseReason>(reason: R, extra: Partial<NonNullable<LobbyState["pause"]>> = {}) {
    return { reason, since: Date.now(), ...extra };
  }

  /** The game goes on after a pause: its timers run again. */
  private resumeAfter(reason: ResumeReason) {
    if (!this.runtime) return;
    this.runtime.resume(reason);
    this.phase = "active";
    this.pause = null;
    this.emit("game", [{ name: "resumed" }]);
  }

  private changed() {
    // A remote board that can no longer act (board control off, its player exchanged or gone) holds no more (D-357).
    if (this.exchangeHolds?.size) this.releaseUncontrolledHolds();
    // Requests to join end once nobody can join that way any more: a game started, the seats filled (D-379).
    if (this.joinRequests?.pending().length) {
      const why = this.joinRequestClosed();
      if (why) this.joinRequests.endAll(why);
    }
    this.stateRev++;
    this.emit("state", this.state());
  }

  state(): LobbyState {
    return {
      stateRev: this.stateRev,
      tableName: this.config.tableName,
      layout: this.layout,
      seatEdges: seatEdges(this.layout),
      frontEdge: this.frontEdge,
      // A game played from all four edges faces wherever the table does (D-227).
      gameFacing: this.selected?.game.manifest.facing === "any" ? this.frontEdge : this.gameFacing,
      players: this.playerInfos(),
      phase: this.phase,
      game: this.selected
        ? {
            id: this.selected.game.manifest.id,
            name: this.selected.game.manifest.name,
            version: this.selected.game.manifest.version,
            settings: this.selected.settings,
            lobbyButton: this.selected.game.manifest.lobbyButton,
            facing: this.selected.game.manifest.facing,
            edges: this.selected.game.manifest.edges,
            players: allowedPlayerCounts(this.selected.game.manifest),
            needs: this.needsFor(this.selected.game.manifest),
            prefs: this.prefs.get(this.selected.game.manifest.id) ?? {},
            storage: this.selected.game.manifest.storage,
            quietIntents: this.selected.game.manifest.quietIntents ?? [],
            howToPlay: howToPlayUrl(this.selected.game),
            // Only the settings that apply, as in the board's settings window (D-245, D-449).
            settingsShown: this.selected.game.manifest.settings.filter((s) => settingApplies(s, this.selected!.settings)).map((s) => {
              const value = this.selected!.settings[s.key];
              // A choice reads as the board shows it, its `labels` (D-436): "Hong Kong", not "hk".
              const text = s.type === "enum" && value !== undefined ? s.labels?.[String(value)] ?? String(value) : undefined;
              return { label: s.label ?? s.key, value, ...(text !== undefined ? { text } : {}), ...(s.group ? { group: s.group.title } : {}) };
            }),
          }
        : null,
      layouts: this.allowedLayouts(),
      gamesKey: this.gamesKey(),
      summary: this.summary,
      joinUrl: this.currentJoin().url,
      joinAnywhere: this.joinsThroughService ? { url: this.qrLink() } : null,
      cloud: this.cloud,
      pause: this.pause,
      needed: this.neededPlayers(),
      seatColors: {}, // a running game never loses a player (D-159), so no empty seat keeps a colour (D-125)
      aiThinking: [...this.aiMoves.entries()]
        .filter(([, m]) => m.shown)
        .map(([playerId, m]) => ({ playerId, seat: m.seat, since: m.startedAt, deadline: m.deadline })),
      display: { sound: this.sound },
      rules: { awayToAi: this.awayToAi, distinctAiStyles: this.distinctAiStyles },
      away: this.awayPlayers(),
      exchange: this.exchangeInfo(),
      developer: { allowNoLocalPlayer: this.allowNoLocalPlayer, boardDeck: this.boardDeck, protectedPlayer: this.protectedPlayer()?.id ?? null },
      ...(this.config.canQuit ? { canQuit: true } : {}),
      ...(this.config.computerPage ? { computerPage: this.config.computerPage } : {}),
      ...(this.config.privateGames ? { privateGames: this.config.privateGames } : {}),
      ...(this.noNetwork ? { noNetwork: true } : {}),
      ...(this.computerTimeZone ? { timeZone: this.computerTimeZone } : {}),
      // For the table's own screen, this start (D-319); `start` tells the board one start from the next.
      ...(this.config.screen ? { screen: { start: this.startedAt, ...this.config.screen } } : {}),
      noSeat: this.noFreeSeat(),
      openSeats: this.openSeats(),
      removable: this.removable().map((p) => p.id),
      suggestedName: this.suggestedName(),
      joinRequest: this.joinRequests.boardView(),
      localTable: this.localTable,
      ...(this.boardResting ? { boardResting: true } : {}),
      checkouts: this.checkouts,
      remote: {
        boardControl: this.remoteBoardControl,
        maxPlayers: this.config.maxRemotePlayers,
        players: this.remotePlayers().length,
        joined: this.invitesJoined,
      },
      watchers: this.watchers(),
    };
  }

  player(id: string): PlayerInfo | undefined {
    return this.players.get(id);
  }

  /**
   * A new game waits for the game service (D-432): on a table set up with it, while it is not connected (offline,
   * disconnected by an admin, or not heard from yet since the start). Waiting for an admin's approval (pending) is not
   * waiting for the connection; a local table never waits; a running game goes on regardless (D-431).
   */
  get newGamesWait() {
    return this.usesService && this.cloud.status !== "online" && this.cloud.status !== "pending";
  }

  setCloud(c: CloudStatus) {
    if (c.status === this.cloud.status && c.pairingCode === this.cloud.pairingCode && c.removed?.days === this.cloud.removed?.days && JSON.stringify(c.code ?? null) === JSON.stringify(this.cloud.code ?? null)) return;
    this.cloud = c;
    // D-431: a running game goes on without the service (it pauses for nothing of the service's); the board only says
    // that phones can't join or come back from outside until it returns.
    this.changed();
  }

  pause: LobbyState["pause"] = null;

  /**
   * Players the running game can't go on without whose phones are away (D-119): their seats are held with no time
   * limit, and the game is paused until they are back, the board exchanges them (D-159), or someone ends the game.
   */
  private waitingFor = new Map<string, { seat: number; text: string; since: number }>();

  private playerPause(): NonNullable<LobbyState["pause"]> {
    const players = [...this.waitingFor].map(([playerId, w]) => ({ playerId, name: this.players.get(playerId)?.name ?? "a player", seat: w.seat, since: w.since, text: w.text, ...(this.players.get(playerId)?.leftGame ? { left: true } : {}) }));
    const since = this.pause?.reason === "player" ? this.pause.since : Date.now();
    return this.pauseOf("player", { since, players });
  }

  /** Pause for the players the game waits for, or go on when the last one is back (D-119). */
  private syncPlayerPause() {
    const rt = this.liveRuntime;
    if (!rt) return;
    if (this.waitingFor.size) {
      if (this.phase === "active") {
        rt.pause("player");
        this.stopAllAi(); // they start again from the current view when the game goes on
        this.phase = "paused";
        this.pause = this.playerPause();
        this.emit("game", [{ name: "paused", data: { reason: "player" } }]);
      } else if (this.pause?.reason === "ai") {
        this.stopAllAi(); // a missing player matters more than a slow AI; it thinks again afterwards
        rt.pause("player");
        this.pause = this.playerPause();
      } else if (this.pause?.reason === "player") this.pause = this.playerPause();
      return;
    }
    if (this.phase !== "paused" || this.pause?.reason !== "player") return;
    this.resumeAfter("player");
    this.scheduleAi();
  }

  /** During a game: the seated players it can't go on without, with its reason (D-119). */
  private neededPlayers(): Record<string, string> {
    const rt = this.liveRuntime;
    if (!rt) return {};
    const out: Record<string, string> = {};
    for (const p of this.players.values()) {
      if (p.seat === null || !rt.hasSeat(p.seat)) continue;
      const r = rt.canContinueWithout(p.seat);
      if (r !== true) out[p.id] = r.wait;
    }
    return out;
  }

  /** Save the paused or running game to the table and end it. Resuming a save comes in a later phase. */
  async saveAndExit(): Promise<string> {
    const rt = this.assertInGame();
    const m = this.selected!.game.manifest;
    if (!m.saveGame) throw new TableError(409, `${m.name} cannot be saved`);
    const id = logId(`${m.id}-save`);
    const save = {
      id,
      format: "gametable-save/1",
      gameId: m.id,
      gameVersion: m.version,
      savedAt: new Date().toISOString(),
      players: this.seated().map((p) => ({ seat: p.seat, name: p.name, kind: p.kind })),
      // The log replays to the saved state exactly (D-032), so it is the whole save.
      log: [...rt.log],
    };
    await this.logs.saveGame(id, save);
    // The game may have ended while the save was written (a timer, an AI move, End game): then there is nothing to end.
    if (this.runtime !== rt || rt.over || !this.inGame) throw new TableError(409, "the game ended while it was being saved");
    this.phase = "terminating";
    rt.finish("terminated", { text: `The game was saved (${id}) and can be resumed later.`, highlights: { saveId: id } });
    return id;
  }

  // ---------- joining ----------

  /**
   * One code for everyone at the table (D-066). It lives in memory only, so every start of the Table Host
   * makes a new one; otherwise it changes only when someone taps "New code" on the board.
   * (`joinTokenTtlMs` > 0 adds an expiry; off by default.)
   */
  rotateJoinToken() {
    this.joinToken = this.freshToken();
    this.joinTokenExpires = this.config.joinTokenTtlMs > 0 ? Date.now() + this.config.joinTokenTtlMs : Infinity;
    // The link through the game service changes with the code (D-405): the old QR code stops working there too.
    this.anywhere = { ref: longToken(JOIN_REF_LENGTH), key: longToken(JOIN_KEY_LENGTH) };
    this.emit("join-ref");
  }

  // ---------- joining through the game service (D-405) ----------

  /**
   * The board's QR code on a table connected to the game service is a link there, `<service>/t/<ref>#<key>`: the
   * service finds the table by `ref` (it keeps only the hash) and brings the phone's browser to it, on the Wi-Fi or
   * from outside; `key` never reaches the service (a link's fragment is not sent), and the table alone checks it.
   * Both live in memory and are new with the join code: at every start, and with "New code".
   */
  private anywhere = { ref: "", key: "" };
  /** The service's address for these links, once it has taken this table's reference (cloud.ts); "" until then. */
  private anywhereBase = "";

  /** The reference the service may know this table by, or null while joining through it is switched off. */
  get joinRef(): string | null {
    return this.config.joinAnywhere === false ? null : this.anywhere.ref;
  }

  /** The service took (or no longer takes) this table's reference: `base` is its public address, "" for none. */
  setJoinService(base: string) {
    const b = this.config.joinAnywhere === false ? "" : base.replace(/\/+$/, "");
    if (b === this.anywhereBase) return;
    this.anywhereBase = b;
    this.changed();
  }

  /** Whether the board's QR code goes through the game service. It stays so while the connection is lost (the board warns). */
  get joinsThroughService(): boolean {
    return !!this.anywhereBase && this.config.joinAnywhere !== false;
  }

  private serviceLink(key: string) {
    return this.joinsThroughService ? `${this.anywhereBase}/t/${this.anywhere.ref}#${key}` : "";
  }

  /** What the board's QR code holds: the link through the service, or the table's own address with the 4 digits. */
  qrLink() {
    return this.serviceLink(this.anywhere.key) || this.currentJoin().url;
  }

  /** What the QR code of an open exchange for someone at the table holds (D-159), or null. */
  exchangeQrLink() {
    const x = this.exchangeOpen;
    if (!x || x.kind !== "local") return null;
    return (x.key && this.serviceLink(x.key)) || x.url;
  }

  /** Whether `code` is the key of the board's QR code (D-405). */
  isJoinKey(code: string) {
    return sameCode(code, this.anywhere.key);
  }

  /**
   * Whether a phone that came through the game service may use `code` (D-405): only the QR code's key, or an open
   * exchange's; never the 4 digits, which ten thousand tries would find from anywhere.
   */
  serviceCodeOk(code: string) {
    if (this.config.joinAnywhere === false) return false;
    return this.isJoinKey(code) || (!!this.exchangeOpen?.key && this.exchangeOpen.kind === "local" && sameCode(code, this.exchangeOpen.key));
  }

  /** "New code" on the board: the old QR code stops working at once; players already in stay in. */
  newJoinCode() {
    this.rotateJoinToken();
    this.changed();
    return this.currentJoin();
  }

  currentJoin() {
    if (Date.now() > this.joinTokenExpires) this.rotateJoinToken();
    return { token: this.joinToken, url: `${this.config.publicUrl}/j/${this.joinToken}` };
  }

  /**
   * Developer setting (D-118): games may start, and go on, without a player at the table (remote players and AIs, or
   * AIs only). In memory only, so every start of the Table Host turns it off unless ALLOW_NO_LOCAL_PLAYER=1.
   */
  allowNoLocalPlayer = false;

  /** The developer settings (D-118, D-175), one or both: `allowNoLocalPlayer`, `boardDeck`. */
  setDeveloper(d: unknown) {
    const o = (d ?? {}) as { allowNoLocalPlayer?: unknown; boardDeck?: unknown };
    if (o.allowNoLocalPlayer === undefined && o.boardDeck === undefined) throw new TableError(400, "set allowNoLocalPlayer or boardDeck");
    for (const k of ["allowNoLocalPlayer", "boardDeck"] as const)
      if (o[k] !== undefined && typeof o[k] !== "boolean") throw new TableError(400, `${k} must be true or false`);
    if (o.boardDeck === true && !this.boardDeck) {
      // The one person at the table plays on the board (D-397): refused while anyone is at the table with a phone (away
      // or not). Remote players, watchers and AI players don't count; nor does the board's own player from before.
      const phones = this.localPeople().filter((p) => !p.onBoard);
      if (phones.length) throw new TableError(409, boardDeckPhonesText(phones.map((p) => p.name)), "board-deck-local");
      // No seat for the deck beside the board (D-288): the board's own player takes theirs back under their name, but
      // nobody new can sit down, so the board would ask for a name it can't seat.
      if (!this.localPeople().length && this.noFreeSeat()) throw new TableError(409, "Game is full, first remove a player.", "board-deck-full");
    }
    let changed = false;
    if (typeof o.allowNoLocalPlayer === "boolean" && o.allowNoLocalPlayer !== this.allowNoLocalPlayer) {
      this.allowNoLocalPlayer = o.allowNoLocalPlayer;
      if (this.phase === "ready") this.revalidateSelection();
      changed = true;
    }
    if (typeof o.boardDeck === "boolean" && o.boardDeck !== this.boardDeck) {
      this.boardDeck = o.boardDeck;
      if (this.boardDeck && this.exchangeOpen?.kind === "local") this.setExchange(null);
      changed = true;
    }
    if (changed) this.changed();
  }

  /**
   * Play from the board (D-175), a developer setting for one person who plays without a phone: the board shows their
   * deck beside it, and nobody else joins at the table (remote players, watchers and AI players are as usual). Kept
   * until the host restarts, like the other developer setting. Off again, that player stays, as an ordinary one.
   */
  boardDeck = false;

  /** The people at the table (not remote, not AI) who are still in it (a player who left a game is not). */
  private localPeople() {
    return this.humans().filter((p) => p.location === "local" && !p.leftGame);
  }

  /**
   * The deck played from the board joins (D-175): the one person at the table. With their name it takes over that
   * person's place (the board's player after a reload, or on another screen, D-190); a different name is refused while
   * someone else is at the table. Nobody joins at the table with a phone while it is on (D-397), so the place taken
   * over is the board's own; a phone's session, should one be there, ends.
   */
  joinFromBoard(rawName: unknown) {
    if (!this.boardDeck) throw new TableError(409, "playing from the board is switched off (Developer settings)", "board-deck");
    const others = this.localPeople();
    const k = nameKey(trimName(rawName));
    const same = others.find((p) => nameKey(p.name) === k);
    if (same) {
      if (same.sessionToken) this.endedSessions.set(same.sessionToken, "you play from the board now; this phone left the table");
      same.sessionToken = newSessionToken();
      same.onBoard = true;
      this.emit("removed", same.id, "board"); // the old phone, if open, says why
      this.resume(same.sessionToken);
      return { playerId: same.id, sessionToken: same.sessionToken };
    }
    if (others.length) throw new TableError(409, `${others[0].name} is at the table already: take their name to play as them, or remove them first`, "board-deck");
    return this.join("", rawName, "local", undefined, true);
  }

  /**
   * The player the board may not remove (D-118): the last human seated at the table while a game is chosen or
   * running, unless the developer setting allows games without one. A phone that goes away still leaves.
   */
  protectedPlayer(): Player | null {
    if (this.allowNoLocalPlayer || !["ready", "active", "paused"].includes(this.phase)) return null;
    const local = this.seated().filter((p) => p.kind === "human" && p.location === "local");
    return local.length === 1 ? local[0] : null;
  }

  remoteBoardControl = true;

  setRemoteBoardControl(on: boolean) {
    this.remoteBoardControl = !!on;
    this.changed();
  }

  /**
   * Remote boards may act unless switched off at the table or by the running game's manifest (D-006). With `session`:
   * that remote browser's board, which acts only while the browser has a player at the table (D-167); one whose
   * player was exchanged, left or was removed keeps watching, without control.
   */
  remoteControlAllowed(session?: string): boolean {
    if (!this.remoteBoardControl) return false;
    if (session !== undefined && !this.hasRemotePlayer(session)) return false;
    const m = this.selected?.game.manifest;
    return !(m && this.inGame && !m.remoteBoardControl);
  }

  /**
   * Whether a remote browser (its cloud session) has a player at the table, seated or not (D-167). One who left a
   * running game (D-158) does not: their seat waits for an exchange, and their browser watches (D-168, D-170).
   */
  hasRemotePlayer(session: string): boolean {
    for (const p of this.players.values()) if (p.remoteSession === session && !p.leftGame) return true;
    return false;
  }

  /**
   * A remote player arriving through an invite (already checked by the cloud): no join code needed.
   * One invite seats one player: a second hello from the same session gets that same player back.
   */
  joinRemote(rawName: unknown, remoteSession: string, invite?: string) {
    const existing = [...this.players.values()].find((p) => p.remoteSession === remoteSession);
    if (existing?.sessionToken) {
      this.resume(existing.sessionToken);
      return { playerId: existing.id, sessionToken: existing.sessionToken };
    }
    // A watcher plays only when the table lets them (D-168): an exchange for them, or "Let play" in the lobby.
    const v = this.visitors.get(remoteSession);
    if (v?.banned) throw new TableError(403, "you were removed from this table");
    if (v && (v.watch || v.wasPlayer) && !v.promoted && this.exchangeOpen?.session !== remoteSession) throw new TableError(403, "you are watching this table; the table can let you play");
    if (!v && invite && this.invitesMade.get(invite)?.watch) throw new TableError(403, "this invite is for watching");
    // The name this browser is listed with (from the invite page, made unique among watchers too) goes on (D-168).
    const r = this.join("", v?.name || rawName, "remote", remoteSession);
    const visitor = this.visitor(remoteSession);
    visitor.wasPlayer = true;
    visitor.promoted = false;
    visitor.name = this.players.get(r.playerId)?.name ?? visitor.name;
    // The board's open invite dialog closes when its invite brings a player (D-164).
    const made = invite ? this.invitesMade.get(invite) : undefined;
    if (made) {
      this.invitesMade.delete(invite!);
      this.noteInviteJoined(made.token, this.players.get(r.playerId)?.name ?? "");
    }
    this.changed();
    return r;
  }

  /** Invites this table asked for, by sha256 of the code (the service names an invite only by its hash), D-164; `watch`: for a watcher (D-168). */
  private invitesMade = new Map<string, { token: string; watch: boolean }>();
  /** Invites that brought a player or a watcher, newest last: the board closes that invite's dialog. */
  private invitesJoined: { invite: string; name: string }[] = [];
  private noteInviteJoined(invite: string, name: string) {
    this.invitesJoined = [...this.invitesJoined, { invite, name }].slice(-8);
  }
  inviteCreated(token: string, watch = false) {
    this.invitesMade.set(createHash("sha256").update(token).digest("hex"), { token, watch });
    while (this.invitesMade.size > 32) this.invitesMade.delete(this.invitesMade.keys().next().value!);
  }

  // ---------- remote watchers (D-168) ----------
  /**
   * Remote browsers the table knows, by their cloud session (never shown): their board windows, a name, and how they
   * may join. A watcher is one with a board open and no player: invited to watch, or a remote player who was
   * exchanged, left or was removed. Watchers see the board (never a phone's private view), count against the remote
   * places, may be removed (and cannot come back on that invite), and may be let in to play.
   */
  private visitors = new Map<string, { id: string; name: string; watch: boolean; wasPlayer: boolean; promoted: boolean; boards: number; banned: boolean }>();

  private visitor(session: string) {
    let v = this.visitors.get(session);
    if (!v) {
      v = { id: newId("w"), name: "", watch: false, wasPlayer: false, promoted: false, boards: 0, banned: false };
      this.visitors.set(session, v);
      // Bounded: forget the oldest that have neither a board nor a player (removed ones are kept).
      for (const [s, x] of this.visitors) {
        if (this.visitors.size <= 64) break;
        if (!x.boards && !x.banned && !this.hasRemotePlayer(s)) this.visitors.delete(s);
      }
    }
    return v;
  }

  private isWatcher(session: string) {
    const v = this.visitors.get(session);
    return !!v && !v.banned && v.boards > 0 && (v.watch || v.wasPlayer) && !this.hasRemotePlayer(session);
  }

  watchers(): { id: string; name: string }[] {
    return [...this.visitors.entries()].filter(([s]) => this.isWatcher(s)).map(([, v]) => ({ id: v.id, name: v.name || "Guest" }));
  }

  /**
   * Who plays or watches from elsewhere, as counts for the service's console (D-214): remote players, how many of them
   * are connected now (a dropped one keeps the seat while away), and watchers. No names.
   */
  presence(): { remote: number; remoteConnected: number; watchers: number } {
    const remote = this.remotePlayers();
    return { remote: remote.length, remoteConnected: remote.filter((p) => p.connected).length, watchers: this.watchers().length };
  }

  /** Remote players and watchers, without `except`'s session: together at most `maxRemotePlayers` (D-168). */
  remoteCount(except?: string) {
    const players = this.remotePlayers().filter((p) => p.remoteSession !== except).length;
    return players + [...this.visitors.keys()].filter((s) => s !== except && this.isWatcher(s)).length;
  }

  /**
   * Refuse one more remote player or watcher when the remote places are taken (D-168). `session`: the browser that
   * comes in (not counted, so a watcher taking a seat keeps the count). `leaving`: the seat's player in an exchange,
   * whose place frees up if they are a remote player whose browser goes too (with a board open they stay as a watcher).
   */
  assertRemoteRoom(session?: string, leaving?: Player) {
    const frees = leaving && isRemotePlace(leaving) && leaving.remoteSession !== session && !this.visitors.get(leaving.remoteSession!)?.boards;
    if (this.remoteCount(session) - (frees ? 1 : 0) >= this.config.maxRemotePlayers) throw new TableError(409, REMOTE_FULL, "remote-full");
  }

  remoteBanned(session: string) {
    return !!this.visitors.get(session)?.banned;
  }

  /** Whether this remote browser should show its deck: it has a player, may become one, or was invited to play. */
  mayJoin(session: string) {
    if (this.hasRemotePlayer(session)) return true;
    const v = this.visitors.get(session);
    return !v || (!v.banned && (v.promoted || this.exchangeOpen?.session === session || (!v.watch && !v.wasPlayer)));
  }

  /** A remote board window opened (`invite`: the hash its browser came through; `name`: from the invite page). */
  remoteBoardOpened(session: string, invite?: string, name?: unknown) {
    const v = this.visitor(session);
    if (v.banned) throw new TableError(403, "you were removed from this table");
    const made = invite ? this.invitesMade.get(invite) : undefined;
    if (made?.watch) v.watch = true;
    if (!v.name && typeof name === "string") v.name = this.freeName(name, undefined, session); // listed apart from other watchers
    if (v.watch && !v.boards && !this.hasRemotePlayer(session)) this.assertRemoteRoom(session);
    v.boards++;
    if (made?.watch) {
      this.invitesMade.delete(invite!);
      this.noteInviteJoined(made.token, v.name || "Guest");
    }
    this.changed();
  }

  remoteBoardClosed(session: string) {
    const v = this.visitors.get(session);
    if (!v || !v.boards) return;
    v.boards--;
    if (!v.boards) this.releaseHoldsOf(session); // its exchange window is gone too (D-352)
    this.changed();
  }

  /** The watcher's id for their own board (D-221), so it finds its name in the list; null when not a watcher. */
  watcherIdOf(session: string): string | null {
    return this.isWatcher(session) ? this.visitors.get(session)!.id : null;
  }

  /**
   * A watcher changes their own name, from their board's watching window (D-221), also during a game: they are not a
   * player. Made unique against the players and the other watchers, as when they came in.
   */
  renameWatcher(session: string, raw: unknown) {
    if (!this.isWatcher(session)) throw new TableError(403, "only a watcher can change their name here");
    if (!trimName(raw)) throw new TableError(400, "a name needs at least one character", "name-invalid");
    const v = this.visitors.get(session)!;
    v.name = ""; // their own name is free to keep
    v.name = this.freeName(raw, undefined, session);
    this.changed();
  }

  private watcherSession(id: unknown) {
    for (const [s, v] of this.visitors) if (v.id === id && this.isWatcher(s)) return s;
    throw new TableError(404, "no such watcher");
  }

  /** Remove a watcher: their board closes and their browser cannot come back on that invite (D-168). */
  removeWatcher(id: unknown) {
    const s = this.watcherSession(id);
    const v = this.visitors.get(s)!;
    v.banned = true;
    v.promoted = false;
    if (this.exchangeOpen?.session === s) this.setExchange(null);
    this.emit("remote-evict", s);
    this.changed();
  }

  /** In the lobby, let a watcher take a free seat: their page opens the deck and they join as a player (D-168). */
  letWatcherPlay(id: unknown) {
    const s = this.watcherSession(id);
    if (this.playing && !this.openSeats().length)
      throw new TableError(409, "during a game, exchange a player for the watcher instead");
    const noSeat = this.noFreeSeat();
    if (noSeat) throw new TableError(409, noSeat, "no-seat");
    this.visitors.get(s)!.promoted = true;
    this.changed();
  }

  join(joinToken: string, rawName: unknown, location: "local" | "remote" = "local", remoteSession?: string, fromBoard = false) {
    // Someone taking over a seat during a game (D-159): with the open exchange's code, or as the remote player it invited.
    const exchange =
      (location === "local" && joinToken && this.isExchangeToken(joinToken)) ||
      (location === "remote" && this.exchangeOpen?.kind === "remote" && (!this.exchangeOpen.session || this.exchangeOpen.session === remoteSession))
        ? this.exchangeOpen
        : null;
    // The seat's old player goes, so their name is free (Ann back on a new phone keeps "Ann").
    const old = exchange ? this.seated().find((q) => q.seat === exchange.seat) : undefined;
    // Played from the board (D-175): no phone joins at the table.
    if (location === "local" && this.boardDeck && !fromBoard) throw new TableError(403, BOARD_DECK_NO_PHONES, "board-deck");
    if (!fromBoard && !exchange && location === "local" && (!joinToken || (joinToken.toUpperCase() !== this.currentJoin().token && !this.isJoinKey(joinToken))))
      throw new TableError(403, "join code is invalid or expired (the table restarted, or a new code was made); scan the code the board shows now");
    if (location === "remote") this.assertRemoteRoom(remoteSession, old);
    // A player who left the running game (D-158) and scans the join code again with their name gets back the seat that
    // waits for them (D-172): the same player, so the game goes on with them as before; it takes no free seat.
    const back = !exchange && location === "local" ? this.leftPlayerNamed(rawName) : undefined;
    if (back) {
      back.leftGame = false;
      back.onBoard = fromBoard; // back on a phone, or on the board's deck (D-397)
      back.sessionToken = newSessionToken();
      this.resume(back.sessionToken);
      return { playerId: back.id, sessionToken: back.sessionToken };
    }
    // A player an AI took over from (D-159), coming back with their name, gets their seat back from it (D-222): during
    // a game as an exchange does, after it straight away. Their name is theirs again, "Ann (AI)" goes.
    const standIn = !exchange && location === "local" ? this.aiStandingInFor(rawName) : undefined;
    if (standIn) return this.seatBack(standIn, rawName, fromBoard);
    // A seat is taken when a player joins (D-129): with none free, nobody joins to stand around without one.
    const noSeat = exchange ? null : this.noFreeSeat();
    if (noSeat) throw new TableError(409, noSeat, "no-seat");
    // Names are unique at the table (D-148); a remote player can't retype on the invite page, so theirs gets a number.
    const name = location === "remote" ? this.freeName(rawName, old?.id) : this.cleanName(rawName, old?.id);
    const p = newHuman(name, location, !!exchange, remoteSession);
    if (fromBoard) p.onBoard = true;
    this.players.set(p.id, p);
    if (exchange) this.takeSeat(p, exchange.seat);
    else {
      this.seatNewcomer(p);
      this.changed();
    }
    return { playerId: p.id, sessionToken: p.sessionToken! };
  }

  /**
   * A player's name (D-148): spaces tidied, control characters dropped, cut to MAX_NAME characters, and unique at the
   * table ignoring case (refused with code "name-taken" otherwise). Empty: the next free "Player N". "(AI)" at the end
   * is for AI players.
   */
  private cleanName(raw: unknown, exceptId?: string): string {
    const n = trimName(raw);
    if (!n) {
      let i = this.players.size + 1;
      while (this.nameTaken(`Player ${i}`)) i++;
      return `Player ${i}`;
    }
    if (/\(\s*ai\s*\)$/i.test(n)) throw new TableError(400, "names ending in (AI) are for AI players; choose another name", "name-invalid");
    if (this.nameTaken(n, exceptId)) throw new TableError(409, `${n} is already at this table; choose another name`, "name-taken");
    return n;
  }

  /**
   * A remote player's name: as cleanName, but a taken one gets a number ("Ann 2") instead of being refused.
   * `exceptId`: a player whose name is free to take (the seat's old player in an exchange, who goes). `watcher`: a
   * watcher's browser, whose name also differs from the other watchers' (D-168), so the board's list tells them apart.
   */
  private freeName(raw: unknown, exceptId?: string, watcher?: string): string {
    const base = trimName(raw).replace(/\s*\(\s*ai\s*\)$/i, "").trim();
    if (!base) return this.cleanName("");
    const taken = (n: string) => this.nameTaken(n, exceptId) || (watcher !== undefined && this.watchers().some((w) => w.name !== "Guest" && nameKey(w.name) === nameKey(n)));
    if (!taken(base)) return base;
    for (let i = 2; ; i++) {
      const suffix = ` ${i}`;
      const n = Array.from(base).slice(0, MAX_NAME - suffix.length).join("").trim() + suffix;
      if (!taken(n)) return n;
    }
  }

  private nameTaken(n: string, exceptId?: string): boolean {
    const k = nameKey(n);
    return [...this.players.values()].some((p) => p.id !== exceptId && nameKey(p.name) === k);
  }

  /** A player changes their own name on the phone (D-148), not during a game: games use the names they started with. */
  rename(playerId: string, raw: unknown) {
    const p = this.mustPlayer(playerId);
    if (p.kind !== "human") throw new TableError(409, "AI players keep their names; remove one and add another for a new name");
    if (this.playing)
      throw new TableError(409, "names can be changed between games, not during one");
    if (!trimName(raw)) throw new TableError(400, "a name needs at least one character", "name-invalid");
    const n = this.cleanName(raw, p.id);
    if (n === p.name) return p;
    p.name = n;
    const v = p.remoteSession ? this.visitors.get(p.remoteSession) : undefined;
    if (v) v.name = n;
    this.changed();
    return p;
  }

  // ---------- request to join (D-379) ----------

  /** The requests of phones that ask the board instead of typing the code. */
  readonly joinRequests: JoinRequests;
  /** Players seated by a Yes whose phone has not connected yet: if it does not come, they go as an away phone would. */
  private awaitingDeck = new Map<string, NodeJS.Timeout>();
  /** How long a Yes waits for the phone to connect (a test may shorten it). */
  static deckAfterYesMs = 30_000;

  /**
   * Why nobody can ask to join now, or null: only in the lobby (no game running) with a seat free for a new player,
   * and not while the table is played from its board (D-175).
   */
  joinRequestClosed(): string | null {
    if (this.boardDeck) return BOARD_DECK_NO_PHONES;
    if (this.playing) return "A game is running now; ask again after it.";
    return this.noFreeSeat();
  }

  /** Why `raw` can't be the name of a request, or null: the join rules (D-148), and not a name another phone asks with. */
  private joinRequestNameError(raw: unknown, client?: string): string | null {
    if (!trimName(raw)) return "Type your name first.";
    try {
      const n = this.cleanName(raw, this.leftPlayerNamed(raw)?.id); // who left the game before may have their name back
      if (this.joinRequests.nameAsked((x) => nameKey(x) === nameKey(n), client)) return `${n} is asking to join already; choose another name.`;
      return null;
    } catch (e) {
      if (e instanceof TableError) return sentence(e.message);
      throw e;
    }
  }

  /** What the phone's code screen shows (D-379): whether it may ask now, the name to start with, and what is wrong with `name`. */
  checkJoinRequest(name?: unknown, client?: string) {
    const reason = this.joinRequestClosed();
    return { open: !reason, reason, name: this.suggestedName(), nameError: name === undefined ? null : this.joinRequestNameError(name, client) };
  }

  /** A phone asks to join (D-379); `client` is its address, for the limits. The board asks its player. */
  requestToJoin(raw: unknown, client: string) {
    const closed = this.joinRequestClosed();
    if (closed) throw new TableError(409, closed, "closed");
    const nameError = this.joinRequestNameError(raw, client);
    if (nameError) throw new TableError(409, nameError, "name-taken");
    const limit = this.joinRequests.refusal(client);
    if (limit) throw new TableError(429, limit, "too-many");
    const r = this.joinRequests.add(trimName(raw), client);
    this.changed();
    return { request: r.secret, expiresAt: r.expiresAt, ...this.joinRequests.answer(r.secret) };
  }

  /** What the phone with this request hears (D-379): still waiting, seated (with its session), or why not. */
  joinRequestStatus(secret: string): JoinRequestAnswer {
    const a = this.joinRequests.answer(secret);
    if (!a) throw new TableError(404, "The table no longer knows this request (it restarted, or the request ended a while ago).", "unknown");
    return a;
  }

  /** The phone takes its request back (D-379). */
  cancelJoinRequest(secret: string) {
    const r = this.joinRequests.bySecret(secret);
    if (!r || (r.status !== "waiting" && r.status !== "asking")) return;
    this.joinRequests.finish(r, "cancelled", "You took your request back.");
    this.changed();
  }

  /**
   * The board answers a request (D-379). Yes seats the player exactly as the join code would (`join`: name, seat,
   * session); their phone takes the session and opens the deck. No tells the phone it was declined.
   */
  answerJoinRequest(id: string, allow: boolean) {
    const r = this.joinRequests.byId(id);
    if (!r || (r.status !== "waiting" && r.status !== "asking")) throw new TableError(404, "this request has ended already");
    if (!allow) {
      this.joinRequests.finish(r, "declined", "Your request was declined.");
      this.changed();
      return { status: "declined" as const };
    }
    const closed = this.joinRequestClosed();
    if (closed) {
      this.joinRequests.finish(r, "ended", closed);
      this.changed();
      throw new TableError(409, closed, "closed");
    }
    // Out of the queue first: seating the player may fill the last seat, which ends the requests still waiting.
    this.joinRequests.finish(r, "seating");
    let seated: { playerId: string; sessionToken: string };
    try {
      seated = this.join(this.currentJoin().token, r.name);
    } catch (e) {
      this.joinRequests.finish(r, "ended", e instanceof TableError ? sentence(e.message) : "The table could not seat you.");
      this.changed();
      throw e;
    }
    this.joinRequests.finish(r, "accepted", undefined, seated.sessionToken);
    // The phone connects with the session in a moment; one that never does goes as an away phone would.
    this.awaitingDeck.set(seated.playerId, setTimeout(() => {
      this.awaitingDeck.delete(seated.playerId);
      this.disconnected(seated.playerId);
    }, Table.deckAfterYesMs).unref());
    this.changed();
    return { status: "accepted" as const, playerId: seated.playerId };
  }

  /** A deck connected for this player: a Yes no longer waits for it. */
  private deckCame(playerId: string) {
    const t = this.awaitingDeck.get(playerId);
    if (t) clearTimeout(t);
    this.awaitingDeck.delete(playerId);
  }

  /** The player a session token belongs to, without resuming them (the server checks room first). */
  playerIdFor(sessionToken: string): string | undefined {
    return [...this.players.values()].find((x) => x.sessionToken && x.sessionToken === sessionToken)?.id;
  }

  resume(sessionToken: string): PlayerInfo {
    const p = [...this.players.values()].find((x) => x.sessionToken && x.sessionToken === sessionToken);
    if (!p && this.endedSessions.has(sessionToken)) throw new TableError(403, this.endedSessions.get(sessionToken)!);
    if (!p) throw new TableError(403, "session expired; scan the QR code to join again (during a game: Settings › Show join code on the board)");
    if (p.graceTimer) clearTimeout(p.graceTimer);
    p.graceTimer = undefined;
    this.deckCame(p.id);
    const wasAway = !p.connected;
    p.connected = true;
    if (wasAway && this.inRunningGame(p)) this.runtime!.noteConnection(p.seat!, true);
    this.awaySince.delete(p.id);
    this.clearAwayToAi(p.id);
    if (this.waitingFor.delete(p.id)) this.syncPlayerPause(); // the game goes on when everyone it needs is back
    this.changed();
    return p;
  }

  /** The seated AI player that took this name's seat in an exchange (D-222), if any. */
  private aiStandingInFor(raw: unknown) {
    const k = nameKey(trimName(raw));
    if (!k) return undefined;
    return this.seated().find((p) => p.kind === "ai" && p.standsInFor !== undefined && nameKey(p.standsInFor) === k);
  }

  /** The person takes their seat back from the AI player that stood in for them (D-222). */
  private seatBack(ai: Player, rawName: unknown, fromBoard = false) {
    const seat = ai.seat!;
    const p = newHuman(this.cleanName(rawName, ai.id), "local", true);
    if (fromBoard) p.onBoard = true;
    this.players.set(p.id, p);
    if (this.liveRuntime?.hasSeat(seat)) this.takeSeat(p, seat);
    else {
      // Between games: the AI simply goes, the person sits where it sat, in its colour (theirs before).
      const color = this.colors().get(ai.id);
      this.players.delete(ai.id);
      p.seat = seat;
      inheritColor(p, color);
      if (this.phase === "ready") this.revalidateSelection();
      this.changed();
    }
    return { playerId: p.id, sessionToken: p.sessionToken! };
  }

  /** Whether a seat waits for somebody by name, also with every seat taken: a player who left (D-172), or one an AI player stands in for (D-222). */
  seatHeld(): boolean {
    return this.seated().some((p) => (p.leftGame && p.kind === "human" && p.location === "local") || (p.kind === "ai" && p.standsInFor !== undefined));
  }

  /** A player at the table who left the game and whose seat still waits, by name (ignoring case), D-172; after its end for the waiting time. */
  private leftPlayerNamed(raw: unknown) {
    const k = nameKey(trimName(raw));
    if (!k) return undefined;
    for (const p of this.players.values()) if (p.leftGame && p.kind === "human" && p.location === "local" && p.seat !== null && nameKey(p.name) === k) return p;
    return undefined;
  }

  /** The player has a seat in the game that is running. */
  private inRunningGame(p: Player): boolean {
    return p.seat !== null && !!this.liveRuntime?.hasSeat(p.seat);
  }

  /**
   * The player's phone got the game's updates held back while the table's board showed them (D-143): logged, so a
   * move's time starts when the player had it in front of them (D-395).
   */
  deckCaughtUp(playerId: string) {
    const p = this.players.get(playerId);
    if (p && p.connected && this.inRunningGame(p)) this.runtime!.noteDelivered(p.seat!);
  }

  disconnected(playerId: string) {
    if (this.closed) return;
    const p = this.players.get(playerId);
    if (!p || p.kind !== "human" || !p.connected) return;
    p.connected = false;
    // A game that can't go on without this player waits for them (D-119): the seat is held, with no time limit.
    const seated = this.inRunningGame(p);
    if (seated) this.awayFromGame(p);
    else p.graceTimer = setTimeout(() => this.removeAfterGrace(playerId), this.config.graceMs);
    this.changed();
  }

  /** A player of the running game whose phone is away: gone just now, or away already when it was started (D-499). */
  private awayFromGame(p: Player) {
    const need = this.runtime!.canContinueWithout(p.seat!);
    this.runtime!.noteConnection(p.seat!, false, need === true ? undefined : need.wait);
    if (need !== true) {
      this.waitingFor.set(p.id, { seat: p.seat!, text: need.wait, since: Date.now() });
      this.syncPlayerPause();
    } else {
      // The seat waits, always (D-144, D-159): after a moment the board shows the player as away, with the choice to
      // exchange them. Nobody leaves a running game by a timeout.
      this.awaySince.set(p.id, Date.now());
      setTimeout(() => this.awaySince.has(p.id) && this.changed(), Table.AWAY_SHOW_MS + 50);
    }
    this.scheduleAwayToAi(p);
  }

  /** With the table's rule on (D-236), a player of the running game away this long gets an AI player in their seat. */
  private scheduleAwayToAi(p: Player) {
    this.clearAwayToAi(p.id);
    if (!this.awayToAi) return;
    this.awayToAiTimers.set(p.id, setTimeout(() => this.awayToAiNow(p.id), this.awayToAi * this.config.awayToAiMinuteMs));
  }

  private clearAwayToAi(playerId: string) {
    const t = this.awayToAiTimers.get(playerId);
    if (t) clearTimeout(t);
    this.awayToAiTimers.delete(playerId);
    this.awayToAiPostponed.delete(playerId);
  }

  /** Away players whose time was up while an exchange was open for their seat (D-357): replaced once it is over. */
  private awayToAiPostponed = new Set<string>();

  /** An exchange closed: the away players it postponed get their AI player now, if still away and still free. */
  private awayToAiAfterExchange() {
    for (const id of [...this.awayToAiPostponed]) {
      this.awayToAiPostponed.delete(id);
      this.awayToAiNow(id);
    }
  }

  /** The time is up: still away and still in the running game, the seat is exchanged for an AI player (as on the board). */
  private awayToAiNow(playerId: string) {
    this.awayToAiTimers.delete(playerId);
    const p = this.players.get(playerId);
    if (this.closed || !p || p.connected || !this.inRunningGame(p)) return;
    // An exchange the board has open for this seat wins (D-357): a person invited for it, or a window choosing. Looked
    // at again once it is over (cancelExchange, releaseHold).
    if (this.exchangeOpen?.seat === p.seat || [...this.exchangeHolds.values()].some((h) => h.seat === p.seat)) {
      this.awayToAiPostponed.add(p.id);
      return;
    }
    try {
      this.exchange(p.seat!, "ai");
    } catch (e) {
      // An exchange the board has open for this seat (or a game that just ended) wins; the seat stays as it is.
      console.warn(`away player ${p.name} not replaced by an AI player: ${(e as Error).message}`);
    }
  }

  // ---------- seats ----------

  /** The people who take a remote place: remote players, not one who left (they only watch now, D-170). */
  private remotePlayers() {
    return this.humans().filter(isRemotePlace);
  }

  private humans() {
    return [...this.players.values()].filter((p) => p.kind === "human");
  }

  /** A name for someone joining without one (D-244): "Player N", the lowest N no one at the table has. */
  suggestedName(): string {
    const taken = new Set([...this.players.values()].map((p) => nameKey(p.name)));
    let n = 1;
    while (taken.has(nameKey(`Player ${n}`))) n++;
    return `Player ${n}`;
  }

  /**
   * Why nobody can take a seat now, in words for the phone and the board, or null when a seat is free (D-129). A seat
   * is taken as soon as a player has joined (phone, invite or AI), connected or reconnecting. Full: every seat of the
   * layout on the edges the chosen game uses is taken, or the chosen game has as many players as it takes.
   */
  noFreeSeat(): string | null {
    const playing = this.playing;
    const m = this.phase === "ready" || playing ? this.selected?.game.manifest : undefined;
    const max = m ? maxPlayers(m) : 8;
    const atMax = !!m && this.seated().length >= max;
    if (!atMax && this.freeSeats().length > 0) return null;
    if (playing) return "There is no free seat in this game. Join after it.";
    if (atMax) return `There is no free seat: ${m!.name} ${takesText(m!)}. Remove a player on the board first.`;
    const larger = this.allowedLayouts().some((l) => l > this.layout);
    return larger ? "There is no free seat. Choose more seats on the board, or remove a player there." : "There is no free seat. Remove a player on the board first.";
  }

  /** The free seats of the running game that somebody may take now (D-562): only in a game that takes players as it goes on
   *  (`dynamicPlayers`), and none once it has as many as it takes. */
  openSeats(): number[] {
    const m = this.runningGame?.manifest;
    return this.inGame && this.runtime && !this.runtime.over && m?.dynamicPlayers && !this.noFreeSeat() ? this.freeSeats() : [];
  }
  /** The free seat the board's invitation is for (D-562): whoever comes in next sits there, if it is still free. */
  private wantedSeat: number | null = null;
  wantSeat(seat: unknown) {
    if (seat !== null && !this.openSeats().includes(Number(seat))) throw new TableError(409, "that seat is not free");
    this.wantedSeat = seat === null ? null : Number(seat);
  }

  private seated() {
    return [...this.players.values()].filter((p) => p.seat !== null).sort((a, b) => a.seat! - b.seat!);
  }

  private freeSeats(): number[] {
    const taken = new Set(this.seated().map((p) => p.seat));
    const edges = seatEdges(this.layout);
    // East/West seats are only offered if the running or selected game supports those edges.
    const m = this.selected?.game.manifest;
    return edges.map((_, i) => i).filter((i) => !taken.has(i) && (!m || m.edges.includes(edges[i])));
  }

  private seatNewcomer(p: Player) {
    if (this.inGame && this.runtime) {
      if (!this.selected!.game.manifest.dynamicPlayers) return; // waits for the next game
      const free = this.freeSeats(), seat = this.wantedSeat !== null && free.includes(this.wantedSeat) ? this.wantedSeat : free[0];
      if (seat === undefined) return;
      this.wantedSeat = null;
      p.seat = seat;
      p.ready = true;
      this.runtime.seatJoined(this.seatInfo(p), p.kind === "ai" ? (p.aiOptions ?? {}) : undefined);
      this.scheduleAi();
      return;
    }
    // join() let them in only with a seat free for the chosen game (noFreeSeat, D-129).
    p.seat = this.freeSeats()[0] ?? null;
    if (this.phase === "ready" && this.selected) this.revalidateSelection();
  }

  /** Players who joined while a game of fixed players ran waited for it to end (D-490): now they get a seat, too. */
  private seatWaiting() {
    const m = this.selected?.game.manifest;
    for (const p of this.players.values()) {
      if (p.seat !== null || p.leftGame || (m && this.seated().length >= maxPlayers(m))) continue;
      p.seat = this.freeSeats()[0] ?? null;
    }
  }

  private seatInfo(p: Player): SeatInfo {
    return { seat: p.seat!, playerId: p.id, name: p.name, kind: p.kind, edge: seatEdges(this.layout)[p.seat!] };
  }

  setLayout(n: number) {
    if (![1, 2, 4, 6, 8].includes(n)) throw new TableError(400, "layout must be 1, 2, 4, 6 or 8");
    this.assertNotPlaying("change the layout");
    const layout = n as SeatLayout;
    const m = this.phase === "ready" ? this.selected?.game.manifest : undefined;
    if (m && !m.seatLayouts.includes(layout)) throw new TableError(409, `${m.name} does not support ${layout} seats`);
    if (this.seated().length > layout) throw new TableError(409, `${this.seated().length} players are seated; remove some before choosing ${layout} seats`);
    this.applyLayout(layout);
    if (this.phase === "ready") this.revalidateSelection();
    this.changed();
  }

  /** Switches the seat layout, keeping seats that still exist and moving the others (and anyone on an edge the
   *  selected game cannot use) to free seats. */
  private applyLayout(layout: SeatLayout) {
    this.layout = layout;
    const m = this.selected?.game.manifest;
    const edges = seatEdges(layout);
    const misplaced = this.seated().filter((p) => p.seat! >= layout || (m && !m.edges.includes(edges[p.seat!])));
    for (const p of misplaced) p.seat = null;
    for (const p of misplaced) p.seat = this.freeSeats()[0] ?? null;
  }

  /** Seat layouts that may be chosen now. */
  private allowedLayouts(): SeatLayout[] {
    if (this.selected && this.phase !== "finished") return [...this.selected.game.manifest.seatLayouts].sort((a, b) => a - b);
    const all = new Set<SeatLayout>();
    for (const { manifest } of this.visibleGames()) for (const l of manifest.seatLayouts) all.add(l);
    return [...all].sort((a, b) => a - b);
  }

  private visibleGames() {
    return [...this.games.values()].filter(({ manifest: m }) => (this.config.showTestGames || !m.test) && !this.hiddenPreview(m));
  }

  /** An experiment (`"lobby": "preview"`, D-426) on a table that doesn't show them: not listed, and not chosen by its id. */
  private hiddenPreview(m: Manifest): boolean {
    return !this.config.showPreviewGames && lobbyPlace(m) === "preview";
  }

  rotate(degrees: number) {
    if (degrees !== 90 && degrees !== 180) throw new TableError(400, "degrees must be 90 or 180");
    this.face(rotateEdge(this.frontEdge, degrees));
  }

  /** Turns the lobby (and dialogs) to face one edge of the table. Games draw the same whichever way it faces, so
   *  this never blocks a game (D-079). */
  face(edge: string) {
    if (!["north", "east", "south", "west"].includes(edge)) throw new TableError(400, "edge must be north, east, south or west");
    if (this.frontEdge === edge) return;
    this.frontEdge = edge as Edge;
    if (edge === "north" || edge === "south") this.gameFacing = edge;
    this.changed();
  }

  moveSeat(playerId: string, seat: number) {
    this.assertNotPlaying("move players");
    const p = this.mustPlayer(playerId);
    const edges = seatEdges(this.layout);
    if (!Number.isInteger(seat) || seat < 0 || seat >= edges.length) throw new TableError(400, "no such seat");
    const m = this.selected?.game.manifest;
    if (m && !m.edges.includes(edges[seat])) throw new TableError(409, `${m.name} has no seats on the ${edges[seat]} edge`);
    const other = [...this.players.values()].find((x) => x.seat === seat && x.id !== playerId);
    this.colors(); // fix everyone's colour before the move, so it travels with them (D-117)
    if (other) other.seat = p.seat; // swap
    p.seat = seat;
    this.changed();
  }

  addAi(seat?: number, aiOptions?: unknown) {
    if (this.openSeats().length) return this.lateAi(seat, aiOptions);
    this.assertNotPlaying("add AI players");
    const m = this.phase === "ready" ? this.selected?.game.manifest : undefined;
    if (m && !m.ai.supported) throw new TableError(409, `${m.name} has no AI players`);
    if (m && this.seated().length >= maxPlayers(m)) throw new TableError(409, `${m.name} takes at most ${count(maxPlayers(m), "player")}`);
    const free = this.freeSeats();
    const target = seat ?? free[0];
    if (target === undefined || !free.includes(target)) throw new TableError(409, "no free seat");
    const p = newAi(this.aiName(), target);
    if (m) this.startAiOptions(m, p); // D-226, D-237, D-392
    this.players.set(p.id, p);
    if (this.phase === "ready") this.revalidateSelection();
    this.changed();
    return p.id;
  }

  /** An AI player who comes in during the game, on a free seat (D-562); how it plays as in an exchange (D-352). */
  private lateAi(seat: number | undefined, aiOptions: unknown) {
    const m = this.runningGame!.manifest;
    if (!m.ai.supported) throw new TableError(409, `${m.name} has no AI players`);
    if (seat !== undefined) this.wantSeat(seat);
    if (aiOptions !== undefined) this.checkAiOptions(aiOptions);
    const given = (aiOptions as Record<string, unknown> | undefined) ?? {}, tableChose = this.newAiChosen(m), startWith = newAiStart(m, tableChose), chosen: { aiOptions?: Record<string, unknown> } = { aiOptions: { ...given } };
    fillAiOptions(m, chosen, startWith, this.otherAiOptions({}), new Set(Object.keys(tableChose)));
    const p = newAi(this.aiName(), null, { aiOptions: aiDefaults(m, chosen.aiOptions), aiStartOf: m.id });
    this.players.set(p.id, p);
    this.seatNewcomer(p);
    this.changed();
    return p.id;
  }

  /** A random short name, marked as AI, that nobody at the table has yet ("Mia (AI)"). Remove and re-add to get another. */
  private aiName() {
    const taken = new Set([...this.players.values()].map((p) => p.name));
    const free = AI_NAMES.map((n) => `${n} (AI)`).filter((n) => !taken.has(n));
    if (free.length) return free[randomInt(free.length)];
    let n = 1;
    while (taken.has(`AI ${n}`)) n++;
    return `AI ${n}`;
  }

  /** Set an AI player's options (play style, level). Checked against the selected game when there is one. */
  setAiOptions(playerId: string, options: Record<string, unknown>) {
    const p = this.mustPlayer(playerId);
    if (p.kind !== "ai") throw new TableError(400, "only AI players have options");
    // During a game only an AI player in it (D-159): the board changes how it plays from its next move.
    if (this.inGame && !this.inRunningGame(p)) this.assertNotPlaying("change AI options");
    this.checkAiOptions(options, p.aiOptions);
    // A value that differs from what the AI player has is chosen by hand (D-392): the table's starting values for new
    // AI players leave it alone from now on. (The window sends every option; those not changed stay the table's.)
    const m = (this.inGame ? this.runningGame : this.selected?.game)?.manifest;
    const now = (k: string) => p.aiOptions?.[k] ?? m?.ai.options.find((o) => o.key === k)?.default;
    const hand = Object.keys(options).filter((k) => String(options[k]) !== String(now(k)));
    if (hand.length) p.aiByHand = [...new Set([...(p.aiByHand ?? []), ...hand])];
    p.aiOptions = { ...(p.aiOptions ?? {}), ...options };
    // During a game (D-159): from its next move on; the log notes it.
    if (this.runtime && this.inRunningGame(p)) this.runtime.setAiOptions(p.seat!, aiDefaults(this.runningGame!.manifest, p.aiOptions));
    this.changed();
  }

  /**
   * AI options as the board sends them (`POST /players/{id}/ai-options`, `POST /exchange`'s `aiOptions`, D-352): a plain
   * object, small and plain together with `existing` (D-279: every board and phone receives them), and, with a game
   * selected, only its options with one of their values. A TableError (400) otherwise.
   */
  private checkAiOptions(options: unknown, existing: Record<string, unknown> = {}): asserts options is Record<string, unknown> {
    plainObject(options, "options");
    const plain = (v: unknown) => typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 60);
    const entries = Object.entries({ ...existing, ...options });
    if (entries.length > 16 || entries.some(([k, v]) => k.length > 40 || !plain(v))) throw new TableError(400, "AI options are at most 16 short names with a short text, number or yes/no each");
    const m = this.selected?.game.manifest;
    if (!m) return;
    for (const [k, v] of Object.entries(options)) {
      const o = m.ai.options.find((x) => x.key === k);
      if (!o) throw new TableError(400, `${m.name} has no AI option ${k}`);
      if (o.values && !o.values.includes(String(v))) throw new TableError(400, `${k} must be one of ${o.values.join(", ")}`);
      if (!o.values && !aiValueOk(o, v)) throw new TableError(400, `${k} must be a ${o.type} the option takes`);
    }
  }

  /**
   * Every seated player's colour (D-106), all different: a player's own choice first (in seat order), then the colour
   * they got when first seated (D-117: it follows them when they move), then their seat's colour, else the first one
   * nobody has. The colour a player ends up with is kept for them. Players without a seat have none.
   */
  colors(): Map<string, string> {
    const seated = this.seated();
    const out = new Map<string, string>();
    const used = new Set<string>();
    for (const p of seated) {
      if (p.chosenColor && !used.has(p.chosenColor)) {
        out.set(p.id, p.chosenColor);
        used.add(p.chosenColor);
      }
    }
    for (const p of seated) {
      if (out.has(p.id) || !p.keptColor || used.has(p.keptColor)) continue;
      out.set(p.id, p.keptColor);
      used.add(p.keptColor);
    }
    for (const p of seated) {
      if (out.has(p.id)) continue;
      const own = PLAYER_COLORS[p.seat! % PLAYER_COLORS.length];
      const c = used.has(own) ? PLAYER_COLORS.find((x) => !used.has(x)) ?? own : own;
      out.set(p.id, c);
      used.add(c);
    }
    for (const p of seated) p.keptColor = out.get(p.id);
    return out;
  }

  private playerInfos(): PlayerInfo[] {
    const colors = this.colors();
    // The fields every client may see, named (an allow list): a field added to Player stays private until it is added
    // here (standsInFor was sent to every board and phone and read by none).
    return [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      location: p.location,
      seat: p.seat,
      connected: p.connected,
      ...(p.leftGame ? { left: true as const } : {}),
      ready: p.ready,
      ...(p.aiOptions !== undefined ? { aiOptions: p.aiOptions } : {}),
      color: colors.get(p.id) ?? null,
    }));
  }

  /**
   * Give a seated player a colour from the palette (D-106). If someone else has it, the two swap, so colours stay
   * distinct. A table setting, not a game's: it holds in the lobby and in every game until the player leaves.
   */
  setColor(playerId: string, color: unknown) {
    const p = this.mustPlayer(playerId);
    if (p.seat === null) throw new TableError(409, `${p.name} has no seat`);
    if (typeof color !== "string" || !(PLAYER_COLORS as readonly string[]).includes(color.toLowerCase())) throw new TableError(400, `color must be one of ${PLAYER_COLORS.join(", ")}`);
    const c = color.toLowerCase();
    const colors = this.colors();
    const mine = colors.get(p.id)!;
    const other = this.seated().find((q) => q.id !== p.id && colors.get(q.id) === c);
    if (other) other.chosenColor = mine;
    p.chosenColor = c;
    this.changed();
  }

  /** The waiting time of a player who went away is over: they leave, unless they play in a running game (D-159). */
  private removeAfterGrace(playerId: string) {
    const p = this.players.get(playerId);
    if (!p || p.connected || this.inRunningGame(p)) return;
    p.graceTimer = undefined;
    this.removePlayer(playerId, "left");
  }

  /** Evict a human (revokes the session) or remove an AI. */
  removePlayer(playerId: string, reason: "evicted" | "left" = "evicted") {
    const p = this.mustPlayer(playerId);
    if (reason === "evicted" && this.removable().includes(p)) return this.takeOut(p);
    // Else a running game keeps its players (D-159): a seat is exchanged, never emptied.
    if (this.inRunningGame(p)) throw new TableError(409, `${p.name} plays in the running game; exchange them in the settings instead`, "in-game");
    if (reason === "evicted" && this.protectedPlayer()?.id === p.id)
      throw new TableError(409, `${p.name} is the last player at the table; a game needs one (the developer setting under Advanced on the board allows games without)`);
    if (p.graceTimer) clearTimeout(p.graceTimer);
    // Never one of the running game's seats (refused above), so the game is not told (D-159, D-355).
    this.players.delete(playerId);
    this.awaySince.delete(playerId);
    this.emit("removed", playerId, reason);
    if (this.phase === "ready") this.revalidateSelection();
    this.changed();
  }

  /**
   * The AI players that may be taken out of the running game now (D-586): in a game that allows it (`removablePlayers`)
   * and has more players than it needs. Never people: they leave on their phone (`leave`).
   */
  private removable(): Player[] {
    const rt = this.runtime;
    if (!this.inGame || !rt || rt.over || !rt.removablePlayers) return [];
    const takes = this.runningGame!.manifest.players, left = this.seated().length - 1;
    if (Array.isArray(takes) ? !takes.includes(left) : left < takes.min) return [];
    return this.seated().filter((p) => p.kind === "ai" && this.inRunningGame(p));
  }

  /** Takes an AI player out of the running game (D-586): the seat is free, and the game goes on without it. */
  private takeOut(p: Player) {
    const seat = p.seat!;
    this.dropAi(p);
    this.players.delete(p.id);
    if (this.exchangeOpen?.seat === seat) this.setExchange(null);
    this.emit("removed", p.id, "evicted");
    try {
      this.runtime!.seatLeft(seat);
    } catch (e) {
      console.error(`[game] onSeatLeft for seat ${seat}: ${(e as Error)?.message ?? e}`); // (logged with the input, as in takeSeat)
    }
    this.scheduleAi();
    this.changed();
  }

  /** An AI player's seat is another's, or nobody's, from now on: what it was thinking about ends. */
  private dropAi(p: Player) {
    const mv = this.aiMoves.get(p.id);
    if (mv) this.cancelAiMove(p.id, mv);
    this.aiWorkers.get(p.id)?.terminate();
    this.aiWorkers.delete(p.id);
    // The game waited for this AI (D-112): nobody waits for an AI that has gone.
    if (this.pause?.reason === "ai" && this.pause.ai?.playerId === p.id) this.resumeAfter("ai");
  }

  private mustPlayer(id: string): Player {
    const p = this.players.get(id);
    if (!p) throw new TableError(404, "no such player");
    return p;
  }

  setReady(playerId: string, ready: boolean) {
    const p = this.mustPlayer(playerId);
    if (this.phase !== "ready") throw new TableError(409, "no game is waiting to start");
    if (p.ready === !!ready) return; // nothing changed: no broadcast to every phone and board
    p.ready = !!ready;
    this.changed();
  }

  private assertNotPlaying(what: string) {
    if (this.playing)
      throw new TableError(409, `cannot ${what} while a game is running; open the lobby and end the game first`);
  }

  // ---------- games ----------

  /** The game the current or last runtime was made from (the selection may change after it ends). */
  private runningGame: InstalledGame | null = null;
  /** Counts the changes to the installed games (setExtraGames), for gamesKey. */
  private gamesRev = 0;
  /** Counts the changes to the starting values for new AI players (D-392), for gamesKey. */
  private newAiRev = 0;

  /**
   * Everything availability() depends on besides the installed games themselves (counted by gamesRev): when this stays
   * the same, so does the games list, and boards need not fetch it again (D-347).
   */
  private gamesKey(): string {
    const seated = this.seated();
    return [
      this.gamesRev,
      this.newAiRev,
      this.playing ? "p" : "",
      this.newGamesWait ? "o" : "",
      this.layout,
      seated.length,
      seated.some((p) => p.kind === "ai") ? "a" : "",
      seated.some((p) => p.kind === "human" && p.location === "local") ? "l" : "",
      this.allowNoLocalPlayer ? "n" : "",
    ].join(":");
  }

  /** Ids of games that came from extra-game repositories (D-097), as opposed to built-in ones. */
  private extraIds = new Set<string>();
  /** Built-in games whose newer version from a repository is on the table (D-502): they come back when that one goes. */
  private replaced = new Map<string, InstalledGame>();
  /** A new set of extra games that arrived while a game was running or its last screen was up; applied when that is left. */
  private pendingExtra: Map<string, InstalledGame> | null = null;

  /** Ids of the extra games installed now, and of those waiting for the running game to end. */
  extraGames() {
    return { installed: [...this.extraIds].sort(), pending: this.pendingExtra ? [...this.pendingExtra.keys()].sort() : null };
  }

  /**
   * Replace the set of extra games (D-097). Never during a game, nor while its end is on the screens (D-510): another
   * version makes boards and phones load their pages anew, and the game's last screen would be gone before anyone saw
   * it. The change waits until the table goes back to the lobby or chooses a game.
   * A game that is both built in and in a repository: the newer version is on the table, the built-in one if they are
   * the same (D-502). A chosen game that goes away is unchosen; one
   * that is updated stays chosen with the new code, if its settings still fit. Returns true if applied now.
   */
  setExtraGames(extra: Map<string, InstalledGame>, leaving = false): boolean {
    if (this.playing || (this.phase === "finished" && !leaving)) {
      this.pendingExtra = extra;
      return false;
    }
    this.pendingExtra = null;
    let changed = false;
    const builtIn = (id: string) => this.replaced.get(id) ?? (this.extraIds.has(id) ? undefined : this.games.get(id));
    const use = new Map([...extra].filter(([id, g]) => {
      const own = builtIn(id);
      if (!own) return true;
      const wins = compareVersions(g.manifest.version, own.manifest.version) > 0;
      console.log(`[games] "${id}" is built in (${own.manifest.version}) and in ${g.source?.repo ?? "?"} (${g.manifest.version}); the ${wins ? "one from there" : "built-in one"} is used`);
      return wins;
    }));
    for (const id of this.extraIds) {
      if (use.has(id)) continue;
      const own = this.replaced.get(id);
      if (own) {
        use.set(id, own); // back to the built-in one, as an update to it
        continue;
      }
      this.games.delete(id);
      changed = true;
      if (this.selected?.game.manifest.id === id) this.unselect();
    }
    const next = new Set<string>();
    for (const [id, g] of use) {
      const own = builtIn(id);
      if (own === g) this.replaced.delete(id);
      else {
        next.add(id);
        if (own) this.replaced.set(id, own);
      }
      if (this.games.get(id) === g) continue;
      this.games.set(id, g);
      changed = true;
      if (this.selected?.game.manifest.id === id) {
        try {
          this.selected = { game: g, settings: settingsWithDefaults(g.manifest, this.selected.settings) };
          if (this.phase === "ready") this.revalidateSelection();
        } catch {
          this.unselect();
        }
      }
    }
    this.extraIds = next;
    if (changed) {
      this.gamesRev++;
      this.changed();
    }
    return true;
  }

  /** The finished game is left: games that changed meanwhile take effect now. */
  private applyPendingExtra() {
    if (this.pendingExtra && this.setExtraGames(this.pendingExtra, true)) this.emit("extraGamesApplied");
  }

  /** Drop the chosen game and its result: back to the plain lobby. */
  private unselect() {
    this.selected = null;
    this.summary = null;
    if (this.phase === "ready" || this.phase === "finished") this.phase = "idle";
    for (const p of this.players.values()) p.ready = p.kind === "ai";
    this.seatWaiting();
  }

  /**
   * The games the lobby offers, in its order (D-425): featured games first, then standard ones, then developer
   * examples, then test games (shown only when the table shows them), then previews (D-426, only on tables started with
   * scripts/local-table.sh); by name within each.
   */
  availability(): GameAvailability[] {
    const rank = (m: Manifest) => (lobbyPlace(m) === "preview" ? 4 : m.test ? 3 : { featured: 0, standard: 1, example: 2 }[lobbyPlace(m) as "featured" | "standard" | "example"]);
    const games = this.visibleGames().sort(
      (a, b) => rank(a.manifest) - rank(b.manifest) || a.manifest.name.localeCompare(b.manifest.name, "en") || a.manifest.id.localeCompare(b.manifest.id),
    );
    return games.map((g) => {
      const { manifest: m, source } = g;
      const reasons = this.blockersFor(m);
      return {
        id: m.id,
        name: m.name,
        version: m.version,
        description: m.description,
        selectable: reasons.length === 0,
        reasons,
        needs: this.needsFor(m),
        ...(this.roomFor(m) ? { room: this.roomFor(m)! } : {}),
        seatLayouts: m.seatLayouts,
        ai: m.ai.supported,
        simulation: m.simulation.supported && m.ai.supported,
        players: allowedPlayerCounts(m),
        settings: m.settings,
        aiOptions: m.ai.options,
        newAiOptions: newAiStart(m, this.newAiChosen(m)),
        ...(m.ai.notice ? { aiNotice: m.ai.notice } : {}),
        howToPlay: howToPlayUrl(g),
        lobby: lobbyPlace(m),
        ...posterOf(g),
        // A test game (manifest `test`), listed only where the table shows them: marked so in the lobby (D-437).
        ...(m.test ? { test: true } : {}),
        ...(source || g.from ? { extra: true } : {}),
        // The repository it comes from, for the lobby (D-287): its name, and whether it is private.
        ...(g.from ? { repo: g.from.repo.replace(/^.*\//, ""), ...(g.from.private ? { private: true } : {}) } : {}),
        // How it reached this table, for a local table's notice (D-289): the service's bundle or the starter's download.
        ...(g.from?.via ? { via: g.from.via, ...(g.from.branch ? { branch: g.from.branch } : {}), ...(g.from.commit ? { commit: g.from.commit } : {}) } : {}),
      };
    });
  }

  /**
   * Why a game cannot be CHOSEN now (D-078: game first). Seats and player counts the table can still reach are not
   * blockers: choosing the game switches to a seat layout it supports, and the missing players are listed by
   * needsFor() until the game can start.
   */
  private blockersFor(m: Manifest): string[] {
    const reasons: string[] = [];
    if (this.playing) reasons.push("a game is running");
    const seated = this.seated();
    const max = maxPlayers(m);
    if (seated.length > max) reasons.push(`${takesText(m)} (${seated.length} seated)`);
    if (!m.ai.supported && seated.some((p) => p.kind === "ai")) reasons.push("has no AI players; remove the AI seats");
    if (seated.length <= max && this.layoutFor(m) === null) reasons.push(`has no seat layout for ${seated.length} players`);
    return reasons;
  }

  /**
   * What the table must give up before the game can be chosen (D-282): seats beyond the game's maximum, and AI players
   * in a game without them. Only when nothing else blocks it (a running game, no seat layout), so
   * the board can offer to free the seats and then choose the game. Null when the players already fit.
   */
  private roomFor(m: Manifest): { remove: number; ai: boolean; max: number } | null {
    if (this.playing) return null;
    const seated = this.seated();
    const max = maxPlayers(m);
    const ai = !m.ai.supported && seated.some((p) => p.kind === "ai");
    const remove = Math.max(0, seated.length - max);
    return remove || ai ? { remove, ai, max } : null;
  }

  /** What a game still needs before it can start (other than everyone tapping Ready), in plain words. */
  private needsFor(m: Manifest): string[] {
    const seated = this.seated();
    // A table set up with the game service starts new games only while connected to it (D-432): the game can still be
    // chosen and the players gathered, and it starts once the connection is back.
    const needs: string[] = this.newGamesWait ? [SERVICE_NEED] : [];
    const counts = allowedPlayerCounts(m);
    if (!counts.includes(seated.length)) {
      const next = counts.find((c) => c > seated.length);
      if (next !== undefined) {
        const more = next - seated.length;
        // In words (D-282): "needs exactly one player", "needs exactly four players, two more", "needs one more player".
        needs.push(counts.length === 1 ? `needs exactly ${count(counts[0], "player")}${more < counts[0] ? `, ${count(more, "more", "more")}` : ""}` : `needs ${count(more, "more player", "more players")}`);
      }
    }
    if (!this.allowNoLocalPlayer && !seated.some((p) => p.kind === "human" && p.location === "local")) needs.push("needs at least one player at the table (or games without one: the board's tools button › Advanced › Developer settings)");
    return needs;
  }

  /**
   * The seat layout a game would use: the current one if the game supports it and everyone fits; otherwise the
   * smallest supported layout with room for the game's maximum player count, or, failing that, the largest one that
   * still seats everyone already seated. Only seats on edges the game uses count.
   */
  private layoutFor(m: Manifest): SeatLayout | null {
    const room = (l: SeatLayout) => seatEdges(l).filter((e) => m.edges.includes(e)).length;
    const seated = this.seated().length;
    if (m.seatLayouts.includes(this.layout) && room(this.layout) >= seated) return this.layout;
    const usable = [...m.seatLayouts].sort((a, b) => a - b).filter((l) => room(l) >= seated);
    const max = maxPlayers(m);
    return usable.find((l) => room(l) >= max) ?? usable.at(-1) ?? null;
  }

  /** Everything that keeps the selected game from starting: blockers, needs, and seats that do not fit it. */
  private reasonsFor(gameId: string): string[] {
    const g = this.games.get(gameId);
    if (!g) return ["not installed"];
    const m = g.manifest;
    const reasons = [...this.blockersFor(m), ...this.needsFor(m)];
    if (!m.seatLayouts.includes(this.layout)) reasons.push(`does not support ${this.layout} seats`);
    const edges = seatEdges(this.layout);
    if (this.seated().some((p) => !m.edges.includes(edges[p.seat!]))) reasons.push("has no seats on the east or west edge");
    return reasons;
  }

  /**
   * Merge display choices into the chosen game's prefs (D-088). Top-level keys are replaced; null removes one.
   * The game's board defines what the keys mean; the table only keeps them small and plain.
   */
  setPrefs(patch: unknown) {
    if (!this.selected) throw new TableError(409, "choose a game first");
    plainObject(patch, "prefs");
    const id = this.selected.game.manifest.id;
    const next: Record<string, unknown> = { ...(this.prefs.get(id) ?? {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (!/^[A-Za-z][\w-]{0,39}$/.test(k)) throw new TableError(400, `bad prefs key "${k}"`);
      if (v === null) delete next[k];
      else next[k] = v;
    }
    if (Object.keys(next).length > 20 || Buffer.byteLength(JSON.stringify(next)) > 4096) throw new TableError(413, "prefs are limited to 20 keys and 4 KB");
    this.prefs.set(id, JSON.parse(JSON.stringify(next)));
    this.data.setPrefs(this.gameRef(this.selected.game.manifest), this.prefs.get(id)!);
    this.changed();
    return this.prefs.get(id)!;
  }

  // ---------- game data (D-302) ----------
  private gameRef(m: Manifest): GameRef {
    return { id: m.id, name: m.name, version: m.version };
  }

  /** The chosen game, if it keeps data on the table (its manifest says `storage: true`), for the board or a player's phone. */
  private storeGame(playerId?: string): Manifest {
    const m = this.selected?.game.manifest;
    if (!m) throw new TableError(409, "choose a game first");
    if (!m.storage) throw new TableError(409, `${m.name} keeps no data on the table`);
    if (playerId !== undefined && !this.players.has(playerId)) throw new TableError(403, "only players at the table read the game's data");
    return m;
  }

  private dataCall<T>(fn: () => T): T {
    try {
      return fn();
    } catch (err) {
      if (err instanceof GameDataError) throw new TableError(err.status, err.message);
      throw err;
    }
  }

  /** The keys of what the chosen game keeps on this table, for its board and its players' phones. */
  storeKeys(playerId?: string): { gameId: string; keys: string[] } {
    const m = this.storeGame(playerId);
    return { gameId: m.id, keys: this.data.keys(m.id) };
  }

  /** One entry of the chosen game's data, or null. Entries travel one at a time: each fits a message. */
  storeGet(key: unknown, playerId?: string): { gameId: string; key: string; value: unknown } {
    const m = this.storeGame(playerId);
    if (typeof key !== "string") throw new TableError(400, "which key?");
    return { gameId: m.id, key, value: this.data.get(m.id, key) };
  }

  /**
   * Set one entry of the chosen game's data (`null` removes it): from the table's board, or from the phone of a player
   * with a seat (`playerId`). Everyone else showing the game hears of it (`store` event, with `from`: whatever the
   * caller gives to recognise itself by).
   */
  storeSet(key: unknown, value: unknown, playerId?: string, from?: unknown) {
    const m = this.storeGame();
    if (playerId !== undefined) {
      const p = this.players.get(playerId);
      if (!p || p.kind !== "human" || p.seat === null) throw new TableError(403, "only players with a seat change the game's data");
    }
    const kept = this.dataCall(() => this.data.set(this.gameRef(m), key, value));
    this.emit("store", { gameId: m.id, key, value: kept }, from);
  }

  /** The games that keep something on this table (the board's Game data window), with whether each is installed. */
  gameDataList() {
    const running = this.playing ? this.selected?.game.manifest.id : undefined;
    return this.data.list().map((e) => ({ ...e, installed: this.games.has(e.gameId), gameName: this.games.get(e.gameId)?.manifest.name ?? e.gameName, running: e.gameId === running }));
  }

  gameDataExport(gameId: string) {
    const f = this.data.export(gameId, this.config.tableName);
    if (!f) throw new TableError(404, "this game keeps no data here");
    return f;
  }

  /** What an export file would replace, before it does. */
  gameDataInspect(raw: unknown) {
    const f = this.dataCall(() => this.data.inspect(raw));
    const now = this.data.list().find((e) => e.gameId === f.gameId) ?? null;
    return { gameId: f.gameId, gameName: this.games.get(f.gameId)?.manifest.name ?? f.gameName, installed: this.games.has(f.gameId), updatedAt: f.updatedAt, entries: Object.keys(f.data).length, prefs: Object.keys(f.prefs).length, now };
  }

  /** A game's data is not swapped or removed under a game that is using it. */
  private assertNotRunning(gameId: string) {
    if (this.playing && this.selected?.game.manifest.id === gameId) throw new TableError(409, "end the game first: it is using this data", "game-running");
  }

  gameDataImport(raw: unknown) {
    const seen = this.dataCall(() => this.data.inspect(raw));
    this.assertNotRunning(seen.gameId);
    const f = this.dataCall(() => this.data.import(raw));
    this.newAiRev++; // how its new AI players start comes with it (D-392)
    if (Object.keys(f.prefs).length) this.prefs.set(f.gameId, JSON.parse(JSON.stringify(f.prefs)));
    else this.prefs.delete(f.gameId);
    this.emit("store", { gameId: f.gameId, reset: true });
    this.changed();
    return f.gameId;
  }

  gameDataDelete(gameId: string) {
    this.assertNotRunning(gameId);
    if (!this.data.delete(gameId)) throw new TableError(404, "this game keeps no data here");
    this.newAiRev++;
    this.prefs.delete(gameId);
    this.emit("store", { gameId, reset: true });
    this.changed();
  }

  /**
   * Sessions that ended during a game, with what to tell the phone if it comes back instead of "session expired": the
   * seat went to an AI player (D-144), or the player left the game (D-158).
   */
  private endedSessions = new Map<string, string>();
  /** Players away during the game whose seat waits for them (D-144): the board offers to hand it to an AI player. */
  private awaySince = new Map<string, number>();
  /** The board shows an away player only after this long, so a phone that locks for a moment doesn't flash a card. */
  static AWAY_SHOW_MS = 15_000;

  private awayPlayers(): { playerId: string; name: string; seat: number; since: number; left?: boolean }[] {
    const now = Date.now();
    return [...this.awaySince]
      .map(([id, since]) => ({ p: this.players.get(id), since }))
      .filter((x): x is { p: Player; since: number } => !!x.p && !x.p.connected && this.inRunningGame(x.p) && !this.waitingFor.has(x.p.id) && now - x.since >= Table.AWAY_SHOW_MS)
      .map(({ p, since }) => ({ playerId: p.id, name: p.name, seat: p.seat!, since, ...(p.leftGame ? { left: true } : {}) }));
  }

  /**
   * A player leaves from their phone (D-158). Outside a game they leave the table. In a running game their phone is
   * done (the session ends) and the seat is handled like an away player's at once: it waits and the board offers to
   * exchange them (D-159); a game that can't go on without them pauses (D-119). A remote player's browser watches on
   * (D-170).
   */
  leave(playerId: string) {
    const p = this.mustPlayer(playerId);
    if (p.kind !== "human") throw new TableError(400, "only people leave by themselves");
    if (!this.inRunningGame(p)) return this.removePlayer(playerId, "left");
    p.leftGame = true;
    if (p.sessionToken) this.endedSessions.set(p.sessionToken, "you left this game; scan the QR code on the board with your name to come back to your seat, or to join the next game");
    p.sessionToken = null;
    this.emit("removed", p.id, "left"); // the phone shows that it left
    this.disconnected(p.id);
    if (this.awaySince.has(p.id)) this.awaySince.set(p.id, Date.now() - Table.AWAY_SHOW_MS); // shown at once, no grace for a phone lock
    this.changed();
  }

  // ---------- exchanging a seat's player during a game (D-159) ----------
  /**
   * The exchange the board has open: the seat waits for a person to come with this code (at the table) or through an
   * invite (remote). One at a time; a new one replaces it. Gone when someone takes the seat, it is cancelled, or the
   * game ends.
   */
  private exchangeOpen: { seat: number; kind: "local" | "remote"; token: string; url: string; since: number; session?: string; /** The key of its link through the service (D-405). */ key?: string } | null = null;

  /**
   * Exchange the player in `seat` of the running game (D-159): `ai` at once (a new AI player; an AI seat changes its
   * options instead), `local` or `remote` opens an exchange that ends when the new player joins (`url` for a remote
   * player is the invite's). The game keeps all its seats; whoever had the seat goes, a person's phone is told why.
   * `lastLocalOk` (D-223): the table's board confirmed that the last player at the table may go, so games without one
   * are allowed from now on (the developer setting goes on once the exchange is sure to happen; a refused one leaves it).
   * `aiOptions` (D-352): how the incoming AI player plays, chosen in the exchange window; options it leaves out are
   * drawn (`random`) or the defaults, as for any new AI player. For a seat an AI already plays, they change its options.
   */
  exchange(seat: number, kind: "ai" | "local" | "remote" | "watcher", url?: string, watcher?: unknown, opts: { lastLocalOk?: boolean; aiOptions?: unknown } = {}): { playerId?: string; url?: string } {
    const current = this.assertExchange(seat, kind, opts.aiOptions !== undefined);
    if (opts.aiOptions !== undefined) {
      if (kind !== "ai") throw new TableError(400, "aiOptions go with an exchange for an AI player");
      this.checkAiOptions(opts.aiOptions);
      if (current?.kind === "ai") {
        this.setAiOptions(current.id, opts.aiOptions);
        return { playerId: current.id };
      }
    }
    const game = this.runningGame!;
    const session = kind === "watcher" ? this.watcherSession(watcher) : undefined;
    if (kind === "remote" && !url) throw new TableError(400, "a remote exchange needs an invite");
    if (kind === "local" && this.boardDeck) throw new TableError(409, "the table is played from its board: nobody else can come in at the table", "board-deck");
    // Nothing refuses it from here on; the state sent below carries the setting.
    if (opts.lastLocalOk) this.allowNoLocalPlayer = true;
    if (kind === "ai") {
      // "Ann (AI)", the old name cut to fit twelve characters with the mark (D-148), unless taken.
      const base = current ? `${Array.from(current.name).slice(0, MAX_NAME - 5).join("").trim()} (AI)` : "";
      const name = base && !this.nameTaken(base) ? base : this.aiName();
      // The table's starting values for new AI players of the game (D-392) fill what the window left out; a value
      // the window gives that differs from a fixed starting value was chosen by hand (under Random, any is a draw).
      const given = (opts.aiOptions as Record<string, unknown> | undefined) ?? {};
      const m = game.manifest;
      const tableChose = this.newAiChosen(m);
      const start = newAiStart(m, tableChose);
      const chosen: { aiOptions?: Record<string, unknown> } = { aiOptions: { ...given } };
      fillAiOptions(m, chosen, start, this.otherAiOptions({ id: current?.id }), new Set(Object.keys(tableChose)));
      const hand = Object.keys(given).filter((k) => !isRandomStart(start[k]) && String(given[k]) !== String(start[k]));
      const ai = newAi(name, null, {
        aiOptions: aiDefaults(m, chosen.aiOptions),
        aiStartOf: m.id,
        ...(hand.length ? { aiByHand: hand } : {}),
        ...(current?.kind === "human" ? { standsInFor: current.name } : {}),
      });
      this.players.set(ai.id, ai);
      this.takeSeat(ai, seat);
      return { playerId: ai.id };
    }
    if (kind === "watcher") {
      // A watcher takes the seat (D-168): their page opens the deck, and their deck's hello takes it.
      this.setExchange({ seat, kind: "remote", token: "", url: "", since: Date.now(), session });
      this.changed();
      return {};
    }
    const token = kind === "local" ? this.freshToken() : "";
    const link = kind === "local" ? `${this.config.publicUrl}/j/${token}` : url!;
    this.setExchange({ seat, kind, token, url: link, since: Date.now(), ...(kind === "local" ? { key: longToken(JOIN_KEY_LENGTH) } : {}) });
    this.changed();
    return { url: link };
  }

  /**
   * Whether `seat`'s player may be exchanged for `kind` now (else a TableError), before an invite is asked for: a seat
   * of the running game; an AI only for a person in a game with AI players; a new remote player only with a remote
   * place free (D-168), counting the place the seat's remote player frees if their browser goes. Returns the seat's player.
   */
  assertExchange(seat: number, kind: string, withAiOptions = false): Player | undefined {
    const rt = this.assertInGame();
    const game = this.runningGame;
    if (!game || rt.over) throw new TableError(409, "no game is running");
    if (!rt.hasSeat(seat)) throw new TableError(404, `seat ${seat} is not in the game`);
    const current = this.seated().find((p) => p.seat === seat);
    if (kind === "ai" && !game.manifest.ai.supported) throw new TableError(409, `${game.manifest.name} has no AI players`);
    if (kind === "ai" && current?.kind === "ai" && !withAiOptions) throw new TableError(409, `${current.name} is an AI player already; change its options instead`);
    if (kind === "remote") this.assertRemoteRoom(undefined, current);
    return current;
  }

  cancelExchange() {
    if (!this.exchangeOpen) return;
    this.setExchange(null);
    this.changed();
  }

  /** Another exchange is open, or none: the away players the one before postponed are looked at again (D-357). */
  private setExchange(x: typeof this.exchangeOpen) {
    this.exchangeOpen = x;
    queueMicrotask(() => this.awayToAiAfterExchange()); // after the step that changes it
  }

  // ---------- the game holds while an exchange window is open (D-352) ----------
  /**
   * Exchange windows open on boards: the window's id → the board it is on (`local`, or a remote board's session), the
   * seat, and its lease. While any is open the running game holds (pause reason "exchange"): no moves, no AI moves,
   * timers stopped. A window renews its lease while open; it ends when the window closes, when its board disconnects
   * (the last local board, or a remote session's last board), when the lease runs out (a board gone without a word),
   * or with the game.
   */
  private exchangeHolds = new Map<string, { owner: string; seat: number; timer: NodeJS.Timeout }>();
  /** How long a hold lasts without its window renewing it (the board renews every 15 s). */
  static EXCHANGE_HOLD_MS = 60_000;

  /**
   * An exchange window opened or is still open (`open`), or closed. `owner`: the board it is on, `local:<id>` (one
   * connection of the table's own board) or a remote board's session (D-357). A board ends or renews only its own
   * windows' holds: a close from another board changes nothing, a renewal from another board is refused.
   */
  holdForExchange(id: unknown, open: boolean, owner: string, seat?: unknown) {
    if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) throw new TableError(400, "a hold needs the window's id");
    if (!open) return this.exchangeHolds.get(id)?.owner === owner ? this.releaseHold(id) : undefined;
    if (this.exchangeHolds.has(id) && this.exchangeHolds.get(id)!.owner !== owner) throw new TableError(409, "that exchange window is on another board");
    const rt = this.assertInGame();
    if (rt.over) throw new TableError(409, "no game is running");
    const s = Number(seat);
    if (!Number.isInteger(s) || !rt.hasSeat(s)) throw new TableError(404, `seat ${seat} is not in the game`);
    const had = this.exchangeHolds.get(id);
    if (had) clearTimeout(had.timer);
    else if (this.exchangeHolds.size >= 8) throw new TableError(409, "too many exchange windows are open");
    const timer = setTimeout(() => this.releaseHold(id), Table.EXCHANGE_HOLD_MS);
    timer.unref?.();
    this.exchangeHolds.set(id, { owner, seat: s, timer });
    if (!had) this.applyHold();
  }

  /** The exchange windows of a board that went away (`local:<id>`: a local board's connection; else a remote session) close. */
  releaseHoldsOf(owner: string | ((owner: string) => boolean)) {
    const mine = typeof owner === "string" ? (o: string) => o === owner : owner;
    for (const [id, h] of [...this.exchangeHolds]) if (mine(h.owner)) this.releaseHold(id);
  }

  /** Remote boards' exchange windows close when they can no longer act: board control off, or no player of theirs (D-357). */
  private releaseUncontrolledHolds() {
    this.releaseHoldsOf((o) => !o.startsWith("local:") && !this.remoteControlAllowed(o));
  }

  private releaseHold(id: string) {
    const h = this.exchangeHolds.get(id);
    if (!h) return;
    clearTimeout(h.timer);
    this.exchangeHolds.delete(id);
    queueMicrotask(() => this.awayToAiAfterExchange()); // after the game goes on again (D-357)
    if (this.exchangeHolds.size) return this.applyHold(); // another window still holds (its seat is shown)
    if (this.pause?.reason !== "exchange") return;
    const rt = this.liveRuntime;
    if (!rt) return;
    // What held the game before, or meanwhile, takes over; else it goes on.
    if (this.waitingFor.size) {
      rt.pause("player");
      this.pause = this.playerPause();
    } else {
      this.resumeAfter("exchange");
      this.scheduleAi();
    }
    this.changed();
  }

  /** Hold the running game for the open exchange windows (the latest one's seat is shown). */
  private applyHold() {
    const rt = this.liveRuntime;
    const last = [...this.exchangeHolds.values()].at(-1);
    if (!rt || !last) return;
    const exchange = { seat: last.seat, name: this.seated().find((p) => p.seat === last.seat)?.name ?? null };
    if (this.pause?.reason === "exchange") {
      if (this.pause.exchange?.seat !== exchange.seat || this.pause.exchange?.name !== exchange.name) {
        this.pause = { ...this.pause, exchange };
        this.changed();
      }
      return;
    }
    // Any other pause (a player away, an AI over its time) gives way while the window is open, and is
    // looked at again when it closes. AI players stop and think again from the current view afterwards.
    rt.pause("exchange");
    this.stopAllAi();
    const was = this.phase;
    this.phase = "paused";
    this.pause = this.pauseOf("exchange", { exchange });
    if (was === "active") this.emit("game", [{ name: "paused", data: { reason: "exchange" } }]);
    this.changed();
  }

  /** Whether an exchange window holds the game (for the tests and the status window). */
  get exchangeHeld() {
    return this.exchangeHolds.size > 0;
  }

  /** Whether `token` is the open local exchange's code (a phone that scanned its QR code). */
  isExchangeToken(token: string) {
    const x = this.exchangeOpen;
    return !!x && x.kind === "local" && (token.toUpperCase() === x.token || (!!x.key && sameCode(token, x.key)));
  }

  /** A code that is neither the join code nor the open exchange's (both are 4 digits now, D-379). */
  private freshToken() {
    let t = shortToken();
    while (t === this.joinToken || t === this.exchangeOpen?.token) t = shortToken();
    return t;
  }

  /** The exchange as the board sees it; a remote board gets no local code (it would mean nothing there). */
  private exchangeInfo() {
    const x = this.exchangeOpen;
    if (!x) return null;
    const p = this.seated().find((q) => q.seat === x.seat);
    const w = x.session ? this.visitors.get(x.session) : undefined;
    return { seat: x.seat, kind: x.kind, url: x.url, since: x.since, playerId: p?.id ?? null, name: p?.name ?? null, watcher: w ? { id: w.id, name: w.name || "Guest" } : null };
  }

  /**
   * `newcomer` (a player already in the list, without a seat) takes over `seat` (D-159): the seat's colour, the game's
   * onSeatChanged, and whoever had it goes (an AI stops, a person's session ends with the reason).
   */
  private takeSeat(newcomer: Player, seat: number) {
    const rt = this.runtime!;
    const old = this.seated().find((p) => p.seat === seat && p.id !== newcomer.id);
    const color = old ? this.colors().get(old.id) : undefined;
    if (old) {
      if (old.graceTimer) clearTimeout(old.graceTimer);
      if (old.kind === "ai") {
        this.dropAi(old);
      } else if (old.sessionToken && !this.endedSessions.has(old.sessionToken)) {
        // Handed to an AI player, it is theirs again when they join with their name (D-222).
        this.endedSessions.set(old.sessionToken, newcomer.kind === "ai" ? `your seat was handed to ${newcomer.name}; scan the QR code and join as ${old.name} to take it back` : `your seat was handed to ${newcomer.name}; scan the QR code to join the next game`);
      }
      this.players.delete(old.id);
      this.waitingFor.delete(old.id);
      this.awaySince.delete(old.id);
      if (old.kind === "human") this.emit("removed", old.id, "replaced");
    }
    newcomer.seat = seat;
    newcomer.ready = true;
    inheritColor(newcomer, color);
    if (this.exchangeOpen?.seat === seat) this.setExchange(null);
    try {
      rt.seatChanged(this.seatInfo(newcomer), newcomer.kind === "ai" ? (newcomer.aiOptions ?? {}) : undefined);
    } catch (e) {
      // The game's onSeatChanged threw (D-357): the runtime logged the input with the error (D-116); the seat has its
      // new player all the same, so the exchange or the join goes through and the table stays consistent.
      console.error(`[game] onSeatChanged for seat ${seat}: ${(e as Error)?.message ?? e}`);
    }
    this.syncPlayerPause(); // a game that waited for the old player goes on
    this.scheduleAi();
    this.changed();
  }

  /** The table's rules (D-236, D-237), changeable only outside a running game. */
  setRules(r: unknown) {
    plainObject(r, "rules");
    const o = r as { awayToAi?: unknown; distinctAiStyles?: unknown };
    if (o.awayToAi !== undefined && ![0, 3, 5].includes(o.awayToAi as number)) throw new TableError(400, "awayToAi must be 0, 3 or 5 (minutes)");
    if (o.distinctAiStyles !== undefined && typeof o.distinctAiStyles !== "boolean") throw new TableError(400, "distinctAiStyles must be true or false");
    this.assertNotPlaying("change the table's rules");
    if (o.awayToAi !== undefined) this.awayToAi = o.awayToAi as 0 | 3 | 5;
    if (o.distinctAiStyles !== undefined) this.distinctAiStyles = o.distinctAiStyles;
    this.changed();
  }

  /** What the table chose for new AI players of a game (D-392), as far as it fits the game's manifest now. */
  private newAiChosen(m: Manifest): Record<string, unknown> {
    const kept = this.data.newAiOptions(m.id);
    const out: Record<string, unknown> = {};
    for (const o of m.ai.options) if (kept[o.key] !== undefined && newAiValueOk(o, kept[o.key])) out[o.key] = kept[o.key];
    return out;
  }

  /** A new AI player's options in game `m` (D-226, D-237, D-392): the table's starting values, a draw for Random. */
  private startAiOptions(m: Manifest, p: Player) {
    const chosen = this.newAiChosen(m);
    fillAiOptions(m, p, newAiStart(m, chosen), this.otherAiOptions(p), new Set(Object.keys(chosen)));
    if (p.aiOptions && !Object.keys(p.aiOptions).length) delete p.aiOptions;
    p.aiStartOf = m.id;
  }

  /**
   * The game `m` is chosen (D-392), with `given` starting values for new AI players when the window chose them: they
   * are kept, and the AI players at the table follow. An AI player's option chosen by hand stays; the others are the
   * starting values: those of an AI player that had another game's are all taken anew, and otherwise those whose
   * starting value changed (a fixed value, or a new draw for Random). Choosing the game again with the same starting
   * values changes nothing (D-226).
   */
  private restartAiOptions(m: Manifest, given?: Record<string, unknown>) {
    const before = newAiStart(m, this.newAiChosen(m));
    if (given) {
      try {
        this.data.setNewAiOptions(this.gameRef(m), { ...this.newAiChosen(m), ...given });
        this.newAiRev++;
      } catch (e) {
        console.error(`[table-host] the starting values for new AI players of ${m.id} were not kept: ${(e as Error).message}`);
      }
    }
    const after = newAiStart(m, this.newAiChosen(m));
    const changed = new Set(Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])));
    const ais = [...this.players.values()].filter((p) => p.kind === "ai").sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99));
    // First let go of what changes for everyone, so that the draws below see only the values that stay (D-237).
    for (const p of ais) {
      if (!p.aiOptions) continue;
      const hand = new Set(p.aiByHand ?? []);
      const anew = p.aiStartOf === m.id ? [...changed] : Object.keys(p.aiOptions);
      for (const k of anew) if (!hand.has(k)) delete p.aiOptions[k];
    }
    for (const p of ais) this.startAiOptions(m, p);
  }

  /** The other AI players' options, when the table wants AI players to differ (D-237); none otherwise. */
  private otherAiOptions(p: { id?: string }): Record<string, unknown>[] {
    if (!this.distinctAiStyles) return [];
    return [...this.players.values()].filter((q) => q.kind === "ai" && q.id !== p.id && q.seat !== null).map((q) => q.aiOptions ?? {});
  }

  setDisplay(d: unknown) {
    const sound = (d as { sound?: unknown } | null)?.sound;
    if (typeof sound !== "boolean") throw new TableError(400, "sound must be true or false");
    if (sound === this.sound) return;
    this.sound = sound;
    this.changed();
  }

  /**
   * Keep a game's settings for its next game on this table (D-325), with the game's data. A setting drawn anew for
   * every game (`random`, a seed) is not kept.
   */
  private rememberSettings(m: Manifest, settings: Record<string, unknown>) {
    const keep: Record<string, unknown> = {};
    for (const s of m.settings) if (!s.random && settings[s.key] !== undefined) keep[s.key] = settings[s.key];
    if (!m.settings.length) return;
    try {
      this.data.setSettings(this.gameRef(m), keep);
    } catch (e) {
      console.error(`[table-host] the settings of ${m.id} were not kept: ${(e as Error).message}`);
    }
  }

  /**
   * A setting changed during a game by the game itself (a house rule switched in its settings window), kept for the
   * next game (D-325): only settings of the manifest, checked like the others.
   */
  rememberGameSettings(patch: unknown) {
    const game = this.runningGame ?? this.selected?.game;
    if (!game) throw new TableError(409, "no game is chosen");
    plainObject(patch, "settings");
    const known = new Set(game.manifest.settings.map((s) => s.key));
    for (const k of Object.keys(patch)) if (!known.has(k)) throw new TableError(400, `${game.manifest.name} has no setting "${k.slice(0, 40)}"`);
    this.rememberSettings(game.manifest, validSettings(game.manifest, { ...this.data.settings(game.manifest.id), ...patch }));
  }

  /**
   * Change the chosen game's settings before it starts (D-090), from the board's settings. Only the keys given
   * change; everyone's Ready stays, since the game itself is the same.
   */
  updateSettings(patch: unknown) {
    if (!this.selected || this.phase !== "ready") throw new TableError(409, "settings can change only before the game starts");
    plainObject(patch, "settings");
    this.selected.settings = validSettings(this.selected.game.manifest, { ...this.selected.settings, ...patch });
    this.changed();
  }

  /**
   * Choose a game. `newAiOptions` (D-392): how the table's new AI players of this game start, from the window that
   * chooses it: per AI option a value or `{ random: true }`; kept with the game's data, and the AI players at the table
   * that still have the starting values follow it.
   */
  selectGame(gameId: string, settings: Record<string, unknown> = {}, newAiOptions?: unknown) {
    if (this.phase !== "idle" && this.phase !== "finished" && this.phase !== "ready")
      throw new TableError(409, "a game is running");
    this.applyPendingExtra(); // from a finished game straight to the next one
    const g = this.games.get(gameId);
    if (!g || this.hiddenPreview(g.manifest)) throw new TableError(404, "no such game");
    const reasons = this.blockersFor(g.manifest);
    if (reasons.length) throw new TableError(409, `${g.manifest.name} ${reasons.join("; ")}`);
    if (newAiOptions !== undefined) checkNewAiOptions(g.manifest, newAiOptions);
    // A game begins with the settings it was last played with on this table (D-325); what is given here wins. Kept
    // settings that fit the game no longer (another version of it) are let go.
    let merged: Record<string, unknown>;
    try {
      merged = settingsWithDefaults(g.manifest, { ...this.data.settings(g.manifest.id), ...settings });
    } catch {
      merged = validSettings(g.manifest, settings);
    }
    const layout = this.layoutFor(g.manifest)!;
    this.selected = { game: g, settings: merged };
    // The table follows the game: a layout it supports, and nobody on an edge it does not use.
    this.applyLayout(layout);
    this.seatWaiting();
    this.placeLocalPlayer(g.manifest); // and the one player at the table on the game's edge (D-128b)
    this.summary = null;
    for (const p of this.players.values()) p.ready = p.kind === "ai";
    this.restartAiOptions(g.manifest, newAiOptions as Record<string, unknown> | undefined); // D-226, D-237, D-392
    this.phase = "ready";
    this.changed();
  }

  /** In 'ready', the selection stays while the game can still be reached; it is dropped only on a blocker
   *  (e.g. too many players). Missing players are not a reason: they show as needs until the game can start. */
  private revalidateSelection() {
    if (!this.selected) return;
    const m = this.selected.game.manifest;
    if (this.blockersFor(m).length === 0 && m.seatLayouts.includes(this.layout)) return;
    this.phase = "idle";
    this.selected = null;
  }

  /**
   * Starts the chosen game once everyone is ready. `force` (the table's own board, D-499): also without those who have not
   * tapped Ready or whose phones are away; what the game itself still needs can't be forced.
   */
  start(force = false) {
    if (this.phase !== "ready" || !this.selected) throw new TableError(409, "select a game first");
    const reasons = this.reasonsFor(this.selected.game.manifest.id);
    if (reasons.length) throw new TableError(409, `${this.selected.game.manifest.name} ${reasons.join("; ")}`);
    const notReady = this.seated().filter((p) => p.kind === "human" && (!p.ready || !p.connected));
    if (notReady.length && !force) throw new TableError(409, `waiting for ${notReady.map((p) => p.name).join(", ")}`);
    const { game, settings } = this.selected;
    this.placeLocalPlayer(game.manifest);
    const seats = this.seated().map((p) => this.seatInfo(p));
    const aiOptions: Record<number, Record<string, unknown>> = {};
    for (const p of this.seated()) if (p.kind === "ai") aiOptions[p.seat!] = aiDefaults(game.manifest, p.aiOptions);
    const rt = new GameRuntime(game.manifest, game.def, randomInt(2 ** 31), settings, seats, realClock, { aiOptions, snapshotEvery: this.config.logSnapshotEvery });
    this.runtime = rt;
    this.runningGame = game;
    this.gameStartedAt = Date.now();
    this.lastActorSeat = null;
    this.aiTrace = [];
    this.endedSessions.clear();
    this.beginLog(rt, game, settings, aiOptions);
    this.rememberSettings(game.manifest, settings);
    this.phase = "active";
    rt.onChange((kind, events) => {
      if (kind === "over") void this.onGameOver(events);
      else if (this.quietBy) {
        // A quiet intent (D-403) is no move: the board and the phones get it (a phone still waiting for the board to show
        // an AI player's move gets it after that), while the game's clock, the phones held for the board and the AI
        // players carry on as they were. An AI player that sent one is asked again, for its move; the other AI players'
        // pauses and thinking go on undisturbed (D-408).
        const aiSeat = this.quietBy === "ai" ? this.quietSeat : null;
        this.emit("game", events);
        if (aiSeat !== null) this.askAiAgain(aiSeat);
      } else {
        // Any change that is not an AI player's goes to the phones at once, with what was held (D-143): the clock goes on.
        if (!this.changeByAi) this.releaseClock(false);
        this.emit("game", events);
        this.scheduleAi(); // timers and leaving players move games on too, not only intents
      }
    });
    // Started without waiting for them (D-499): who is away already is away from the game, their seat waits, and the board
    // offers to exchange them at once.
    for (const p of this.seated()) {
      if (p.kind !== "human" || p.connected || rt.over) continue;
      clearTimeout(p.graceTimer);
      p.graceTimer = undefined;
      this.awayFromGame(p);
      if (this.awaySince.has(p.id)) this.awaySince.set(p.id, Date.now() - Table.AWAY_SHOW_MS);
    }
    this.changed();
    this.emit("game", []);
    this.scheduleAi();
    if (rt.over) void this.onGameOver();
  }

  /**
   * A game's `localSeat` (D-128b): the one human playing at the table moves to that edge when the game starts, swapping
   * with the remote or AI player there (or taking a free seat). Nothing happens with two or more people at the table,
   * or when they already sit on that edge.
   */
  private placeLocalPlayer(m: Manifest) {
    if (!m.localSeat) return;
    const seated = this.seated();
    const local = seated.filter((p) => p.kind === "human" && p.location === "local");
    if (local.length !== 1) return;
    const me = local[0];
    const edges = seatEdges(this.layout);
    if (edges[me.seat!] === m.localSeat) return;
    const target = edges.findIndex((e) => e === m.localSeat);
    if (target < 0) return;
    this.colors(); // everyone keeps their colour across the swap (D-117)
    const other = seated.find((p) => p.seat === target);
    if (other) other.seat = me.seat;
    me.seat = target;
  }

  end() {
    const rt = this.assertInGame();
    this.phase = "terminating";
    this.changed();
    rt.finish("terminated", { text: "The game was ended from the lobby.", highlights: {} });
  }

  close() {
    this.assertNotPlaying("return to the lobby");
    this.unselect();
    this.applyPendingExtra();
    this.changed();
  }

  private async onGameOver(events: GameEvent[] = []) {
    const rt = this.runtime!;
    const terminated = rt.log.at(-1)?.t === "end" && (rt.log.at(-1) as { reason: string }).reason === "terminated";
    this.stopAllAi(true);
    this.phase = "finished";
    this.pause = null;
    // Seats held for players who are still away (D-119, D-144) are released the usual way now: after the waiting time.
    for (const id of new Set([...this.waitingFor.keys(), ...this.awaySince.keys()])) {
      const p = this.players.get(id);
      if (p && !p.connected && !p.graceTimer) p.graceTimer = setTimeout(() => this.removeAfterGrace(id), this.config.graceMs);
    }
    this.waitingFor.clear();
    this.awaySince.clear();
    this.exchangeOpen = null; // an exchange still open ends with the game (D-159)
    for (const h of this.exchangeHolds.values()) clearTimeout(h.timer); // and so does a hold (D-352)
    this.exchangeHolds.clear();
    this.summary = withStatistics(rt.summary, rt.log); // with the statistics window's data (D-140)
    const ms = Date.now() - this.gameStartedAt;
    if (terminated) this.metrics.gamesTerminated++;
    else this.metrics.gamesPlayed++;
    this.metrics.totalGameMs += ms;
    const sent = this.boardSent, waits = this.endsOnBoard;
    this.emit("game", events);
    this.awaitResult(waits && this.boardSent > sent ? this.boardSent : 0);
    this.changed();
    const running = this.runningLog;
    this.runningLog = null;
    // A table shutting down leaves the running file; the next start closes it as interrupted.
    if (this.closed || !running) return;
    const end = rt.log.at(-1) as Extract<LogRecord, { t: "end" }>;
    const game = this.runningGame;
    // One replay for both: the move list's own ends in a state too, and only without it the log is replayed again.
    const moves = movesFor(game ?? undefined, rt.log);
    const same = moves?.endHash !== undefined && end.stateHash === moves.endHash;
    const check = !game ? null : same ? { ok: true, expected: moves!.endHash!, got: moves!.endHash! } : verifyGame(game, rt.log);
    const meta = {
      ...running.meta,
      endedAt: new Date().toISOString(),
      durationMs: ms,
      endReason: end.reason,
      result: rt.summary?.text ?? null,
      counts: { ...countRecords(rt.log), errors: rt.errors },
      verify: game ? verifySummary([check]) : { checked: 0, ok: 0, failed: [], skipped: "game not installed" },
    };
    const id = running.log.id;
    const saving = this.logs.finish(running.log, meta, rt.log, rt.state, moves?.rows);
    this.pendingSaves.add(saving);
    try {
      await saving;
    } catch (err) {
      console.error(`[table] could not save game log: ${(err as Error).message}`);
      return;
    } finally {
      this.pendingSaves.delete(saving);
    }
    this.emit("logSaved", id);
  }

  intent(playerId: string, intent: Intent, ai?: AiMoveMeta) {
    const p = this.mustPlayer(playerId);
    const rt = this.activeRuntime();
    if (p.seat === null || !rt.hasSeat(p.seat)) throw new TableError(409, "you are not playing in this game");
    if (!intent || typeof intent.name !== "string") throw new TableError(400, "intent needs a name");
    return this.submitFor(rt, p.seat, intent, p.kind === "ai" ? "ai" : "human", p.kind === "ai" ? ai : undefined);
  }

  /** A checked intent goes to the game for `seat`: by a person, an AI player (D-143: decks follow the board) or the board. */
  private submitFor(rt: GameRuntime, seat: number, intent: Intent, by: "human" | "ai" | "board", ai?: AiMoveMeta) {
    if (rt.isQuiet(intent.name)) {
      // Not a move (D-403): nothing is held for the board, and it is not the last move of its seat.
      this.quietBy = by;
      this.quietSeat = seat;
      try {
        return rt.submit(seat, { name: intent.name, payload: intent.payload }, by, ai);
      } finally {
        this.quietBy = null;
      }
    }
    this.changeByAi = by === "ai";
    // An AI player's move reaches the phones once the board has shown it (D-143): the game's clock stands still until
    // then (D-396), so a turn timer starts when the next player's phone shows their turn. Held before the step, so the
    // timers it sets wait too and the messages carry no running countdown.
    const sentBefore = this.boardSent;
    const held = this.changeByAi && this.pacedByBoard ? rt.holdForBoard() : false;
    let r: ReturnType<GameRuntime["submit"]>;
    try {
      r = rt.submit(seat, { name: intent.name, payload: intent.payload }, by, ai);
    } finally {
      this.changeByAi = false;
      if (rt.heldForBoard) {
        if (this.boardSent !== sentBefore && !rt.over) this.holdClockUntil(rt, this.boardSent);
        else if (held) rt.releaseForBoard(); // nothing went to the board (a refused move): nothing to wait for
      }
    }
    if (r.ok) this.lastActorSeat = seat;
    return r;
  }

  // ---------- the game's clock waits for the board (D-396) ----------
  private clockHold: { rt: GameRuntime; seq: number; timer: ReturnType<typeof setTimeout> } | null = null;

  /** The clock stands still until the board has shown message `seq`, or stayed silent for the pacing timeout (D-141). */
  private holdClockUntil(rt: GameRuntime, seq: number) {
    if (this.clockHold) clearTimeout(this.clockHold.timer);
    const timer = setTimeout(() => this.releaseClock(), this.config.boardPaceTimeoutMs);
    timer.unref?.();
    this.clockHold = { rt, seq, timer };
  }

  /**
   * The phones have (or get now) what the board showed: the game's clock goes on. `tell`: boards and phones get the
   * timers' new deadlines (`timers`), unless the change that ends the hold sends them anyway.
   */
  private releaseClock(tell = true) {
    const h = this.clockHold;
    if (!h) return;
    clearTimeout(h.timer);
    this.clockHold = null;
    if (!h.rt.heldForBoard) return;
    h.rt.releaseForBoard();
    if (tell && h.rt === this.runtime && !h.rt.over) this.emit("timers");
  }

  /** True while the game changes because of an AI player's move: decks see it once the board has shown it (D-143). */
  changeByAi = false;
  /** Who sent the quiet intent (D-403) the game is changing for, while it does; null for any other change. */
  quietBy: "human" | "ai" | "board" | null = null;
  /** The seat of that quiet intent. */
  private quietSeat: number | null = null;

  /** Whether the running game lists this intent name in `quietIntents` (D-403): not a move. */
  isQuietIntent(name: unknown): boolean {
    return typeof name === "string" && !!this.runtime?.isQuiet(name);
  }
  /** The seat that made the last accepted move: an AI answering its own follow-up question doesn't pause first (D-143). */
  private lastActorSeat: number | null = null;

  /**
   * An intent sent by touching the board for a player (D-102). Only names the running game lists in `boardIntents`.
   * The table's own board acts for humans sitting at the table; a remote board (`remoteSession` set) only for the
   * player who came through that session, whatever the board-control switch says, since it is their own move.
   */
  boardIntent(playerId: unknown, intent: Intent, remoteSession: string | null) {
    const p = typeof playerId === "string" ? this.players.get(playerId) : undefined;
    if (!p) throw new TableError(404, "no such player");
    if (!intent || typeof intent.name !== "string") throw new TableError(400, "intent needs a name");
    const rt = this.activeRuntime();
    if (!rt.manifest.boardIntents.includes(intent.name)) throw new TableError(403, `${intent.name} is done on the phone, not on the board`);
    if (remoteSession === null ? p.kind !== "human" || p.location !== "local" : p.remoteSession !== remoteSession)
      throw new TableError(403, remoteSession === null ? "only players at the table can move from the board" : "you can only move your own pieces");
    if (p.seat === null || !rt.hasSeat(p.seat)) throw new TableError(409, `${p.name} is not playing in this game`);
    return this.submitFor(rt, p.seat, intent, "board");
  }

  /**
   * One move in the making per AI player (D-043, D-112): the pause before it starts, then, for an AI that answers
   * later, its abort controller, start, deadline, and whether the board shows it as thinking.
   */
  private aiMoves = new Map<string, AiMoveState>();
  private aiRngs = new Map<string, () => number>();
  /** AI players' worker threads (manifest `ai.worker`), kept between moves so the rules load once per game. */
  private aiWorkers = new Map<string, AiWorker>();
  /** After this long an AI that answers later shows as thinking (`aiThinking`); quicker moves never flicker. */
  static AI_SHOW_THINKING_MS = 800;

  /**
   * Give every AI player a chance to act after any change to the game (an intent, a timer, a player
   * joining or leaving). Each AI has at most one move in the making, replaced on every change, so it always
   * decides from the latest view: a slower AI's stale answer is dropped (its worker thread stopped). A rejected
   * AI move is retried once after a pause.
   */
  private scheduleAi(retryMs?: number) {
    if (this.phase !== "active" || !this.runtime) return;
    // In a game everyone plays at once (Roulette), an AI still waiting for its pause keeps its place (D-150): it reads
    // the game as it is when the pause ends anyway. Restarting every waiting AI at each move let the first in line
    // cancel all the others, so the AIs bet one after another in join order and the last ones ran out of time.
    // A move already being worked out is still replaced, so no AI answers from an old view.
    const keepWaiting = retryMs === undefined && this.runtime.manifest.turnModel === "simultaneous";
    if (keepWaiting) {
      // Kept: a pause still running (its timer set, the move not started). Anything else (a move being worked out, a
      // pause that ended without a move because the game could not take one then) goes and is scheduled afresh.
      for (const [id, mv] of [...this.aiMoves]) if (mv.startedAt || mv.timer === undefined || !this.players.has(id)) this.cancelAiMove(id, mv);
      this.flushThinking();
    } else this.stopAllAi();
    for (const p of this.players.values()) {
      if (p.kind !== "ai" || p.seat === null) continue;
      if (keepWaiting && this.aiMoves.has(p.id)) continue;
      this.askAi(p, retryMs);
    }
  }

  /**
   * Ask AI player `p` for its move after its pause. No pause when this AI just moved and the game asks it again (a card,
   * then the marble to move): it is one move, and the board shows each step anyway (D-143). Only with the board pacing
   * the game; without it the pause is all that lets people follow.
   */
  private askAi(p: Player, retryMs?: number) {
    const mv: AiMoveState = { seat: p.seat!, startedAt: 0, deadline: 0, shown: false, askedAt: Date.now() };
    const delay = retryMs ?? (p.seat === this.lastActorSeat && this.pacedByBoard ? 0 : this.config.aiDelayMs);
    mv.timer = setTimeout(() => this.thinkAi(p, mv, retryMs !== undefined), delay);
    this.aiMoves.set(p.id, mv);
  }

  /** The AI player at `seat` sent a quiet intent (D-403): it alone is asked again, for its move (D-408). */
  private askAiAgain(seat: number) {
    if (this.phase !== "active" || !this.runtime) return;
    const p = this.seated().find((x) => x.kind === "ai" && x.seat === seat);
    if (!p) return;
    const old = this.aiMoves.get(p.id);
    if (old) this.cancelAiMove(p.id, old);
    this.askAi(p);
  }

  // ---------- AI players at the board's pace (D-141) ----------
  // The table's one local board (D-132) answers each game message with "idle" once it has shown it (its game's
  // whenIdle, D-134). An AI player starts its move only when the board has shown everything sent so far, or the board
  // has been silent for boardPaceTimeoutMs. Without a local board (tests, a table run headless) or with pacing off,
  // AI players don't wait. Remote boards never hold the game up.
  private boardSent = 0; // the last game message number sent to the local board
  private boardShown = 0; // the last one it reported as shown
  private boardSentAt = 0;
  private localBoard = false;
  /** The table's own board shows its screensaver (D-328). */
  private boardResting = false;
  /** The number for the next game message to the boards. */
  nextBoardMessage() {
    this.boardSent++;
    this.boardSentAt = Date.now();
    return this.boardSent;
  }
  /** The local board has shown game message `n`. */
  boardIdle(n: number) {
    if (!Number.isInteger(n) || n <= this.boardShown || n > this.boardSent) return;
    this.boardShown = n;
    if (this.clockHold && n >= this.clockHold.seq) this.releaseClock(); // before the phones get it (D-396)
    this.emit("boardShown", n);
    this.showResult();
  }
  /** The table's own board starts or ends its screensaver (D-328); the phones at the table hear of it. */
  /**
   * The address phones reach the table at, as it is now (D-415): `onNetwork` false when the computer has none (the
   * address is then this computer's own, for the links that need one, and the board shows no QR code).
   */
  setNetworkAddress(url: string, onNetwork: boolean) {
    if (this.config.publicUrl === url && this.noNetwork === !onNetwork) return;
    this.config.publicUrl = url;
    this.noNetwork = !onNetwork;
    this.changed();
  }
  /** The computer's time zone changed, as its page says (D-420): the table's own boards' clocks follow it. */
  setComputerTimeZone(z: ComputerTimeZone | null) {
    if (z?.name === this.computerTimeZone?.name && z?.source === this.computerTimeZone?.source) return;
    this.computerTimeZone = z;
    this.changed();
  }
  setBoardResting(on: boolean) {
    if (this.boardResting === on) return;
    this.boardResting = on;
    this.changed();
  }
  /**
   * A touch woke this player's resting phone (D-443): whether it wakes the table's own board too. Only while the board
   * rests, and only a person at the table with a phone: not a remote player (their phone doesn't rest), not an AI
   * player, not the deck beside the board (it doesn't rest either).
   */
  phoneWakesBoard(playerId: string) {
    const p = this.players.get(playerId);
    return this.boardResting && p?.kind === "human" && p.location === "local" && !p.onBoard;
  }
  /** Whether a local board is connected. */
  setLocalBoard(connected: boolean) {
    this.localBoard = connected;
    if (!connected && this.boardResting) this.setBoardResting(false); // (a board that is gone rests no more)
    if (!connected) {
      this.boardShown = this.boardSent;
      this.releaseClock();
      this.emit("boardShown", this.boardShown);
      this.showResult();
    }
  }
  /**
   * The phones hear how a game ended once the table's board has shown its end (D-461): the number of the game's last
   * message, 0 when nothing is waited for. A board that never answers is given `RESULT_PATIENCE` times the usual time:
   * it may have a whole round to replay.
   */
  private endSeq = 0;
  private endTimer?: NodeJS.Timeout;
  /** A game that ended by itself, on a table whose board paces it: its phones wait for the board. */
  get endsOnBoard() {
    return this.pacedByBoard && (this.runtime?.log.at(-1) as { reason?: string } | undefined)?.reason !== "terminated";
  }
  /** The game is over, and the board is still showing how. */
  get resultPending() {
    return this.phase === "finished" && this.endSeq > this.boardShown;
  }
  private awaitResult(seq: number) {
    clearTimeout(this.endTimer);
    this.endSeq = seq;
    if (seq) (this.endTimer = setTimeout(() => this.showResult(true), this.boardPaceTimeoutMs * RESULT_PATIENCE)).unref();
  }
  /** The board has shown the end (or takes too long): the phones get the result. */
  private showResult(late = false) {
    if (!this.endSeq || (!late && this.boardShown < this.endSeq)) return;
    this.awaitResult(0);
    if (this.phase === "finished") this.changed();
  }
  /** The last game message the local board has shown (D-141). */
  get shownOnBoard() {
    return this.boardShown;
  }
  /** Whether the game goes at the local board's pace now: pacing on and a local board connected (D-141, D-143). */
  get pacedByBoard() {
    return this.config.boardPacing && this.localBoard;
  }
  /** How long anything waits for a board that does not answer (D-141). */
  get boardPaceTimeoutMs() {
    return this.config.boardPaceTimeoutMs;
  }
  /** How long the AI players still wait for the board to show what was sent (D-141); 0: they don't. */
  private boardWaitMs() {
    if (!this.pacedByBoard || this.boardShown >= this.boardSent) return 0;
    return Math.max(0, this.boardSentAt + this.boardPaceTimeoutMs - Date.now());
  }

  private thinkAi(p: Player, mv: AiMoveState, retried: boolean) {
    clearTimeout(mv.timer);
    mv.timer = undefined;
    this.stopBoardWait(mv);
    const wait = this.aiMoves.get(p.id) === mv ? this.boardWaitMs() : 0;
    if (wait > 0) {
      // The board is still showing the last moves: look again when it has shown one more, or when it is too late.
      if (!mv.waitingSince) mv.waitingSince = Date.now();
      const again = () => void (this.aiMoves.get(p.id) === mv && this.thinkAi(p, mv, retried)); // (a move replaced meanwhile is gone)
      mv.onBoardShown = again;
      this.on("boardShown", again);
      mv.timer = setTimeout(again, wait + 1);
      return;
    }
    if (mv.waitingSince) this.traceAi(p, `waited ${Date.now() - mv.waitingSince} ms for the board`);
    const rt = this.runtime;
    const game = this.runningGame;
    if (this.aiMoves.get(p.id) !== mv || this.phase !== "active" || !rt || !game || !this.players.has(p.id) || rt.over || p.seat === null) return;
    const rng = this.aiRng(p);
    const budget = game.manifest.ai.timeoutSeconds * 1000;
    mv.startedAt = Date.now();
    mv.deadline = mv.startedAt + budget;
    mv.controller = new AbortController();
    const worker = usesWorker(game) ? this.aiWorker(p.id, game) : null;
    let answer: ReturnType<typeof aiMove>;
    try {
      answer = aiMove(game, rt, p.seat, rng, mv.controller.signal, mv.deadline, worker);
    } catch (e) {
      this.aiFailed(p, mv, e);
      return;
    }
    if (!isPromise<Intent | null>(answer)) {
      this.aiMoves.delete(p.id);
      this.traceAnswer(p, answer, Date.now() - mv.startedAt);
      if (answer) this.submitAi(p, answer, undefined, retried);
      return;
    }
    // Answers later: show it as thinking after a moment, pause the game when its time is up.
    mv.showTimer = setTimeout(() => {
      if (this.aiMoves.get(p.id) !== mv) return;
      mv.shown = true;
      this.changed();
    }, Table.AI_SHOW_THINKING_MS);
    mv.overdueTimer = setTimeout(() => this.aiOverdue(p, mv), budget);
    answer.then(
      (intent) => {
        if (this.aiMoves.get(p.id) !== mv) return; // the game moved on: a newer move replaced this one
        const meta: AiMoveMeta = { ms: Date.now() - mv.startedAt, ...(worker ? { worker: true } : {}) };
        this.traceAnswer(p, intent, meta.ms);
        const waitedFor = this.pause?.reason === "ai" && this.pause.ai?.playerId === p.id;
        this.endAiMove(p.id, mv);
        if (intent) this.submitAi(p, intent, meta, retried);
        else if (waitedFor) this.scheduleAi(); // the others were stopped for the pause
        // The lobby state changed only if the board showed it thinking or the game waited for it; the move itself
        // reaches the boards as a game message.
        if (mv.shown || waitedFor) this.changed();
      },
      (e) => {
        if (e instanceof AiCancelled || this.aiMoves.get(p.id) !== mv) return;
        this.aiFailed(p, mv, e);
      },
    );
  }

  // ---------- live status for finding problems (D-157) ----------
  private aiTrace: { at: number; seat: number; name: string; what: string }[] = [];
  private traceAi(p: Player, what: string) {
    this.aiTrace.push({ at: Date.now(), seat: p.seat ?? -1, name: p.name, what });
    if (this.aiTrace.length > 100) this.aiTrace.shift();
  }
  /** An AI's answer for the trace; "no move" (not its turn) only when it took a while: every AI is asked after every change. */
  private traceAnswer(p: Player, intent: Intent | null, ms: number) {
    if (intent || ms >= 50) this.traceAi(p, intent ? `moves: ${intent.name} (${ms} ms)` : `no move to make (${ms} ms)`);
  }

  /**
   * What holds the game up right now (D-157): every AI player's move in the making (the pause before acting, waiting
   * for the board, thinking), the board's progress through the game messages, and what the AI players did lately.
   */
  debugStatus() {
    const now = Date.now();
    const ai = [...this.aiMoves].map(([id, mv]) => {
      const p = this.players.get(id);
      const state = mv.startedAt ? "thinking" : mv.waitingSince ? "waiting for the board" : "pause before acting";
      const since = mv.startedAt || mv.waitingSince || mv.askedAt || now;
      return { name: p?.name ?? id, seat: mv.seat, state, ms: now - since };
    });
    return {
      now,
      phase: this.phase,
      pause: this.pause?.reason ?? null,
      pacing: { on: !!this.config.boardPacing, localBoard: this.localBoard, sent: this.boardSent, shown: this.boardShown, sentMsAgo: this.boardSent ? now - this.boardSentAt : null, timeoutMs: this.boardPaceTimeoutMs },
      ai,
      trace: this.aiTrace.slice(-40).map((x) => ({ ...x, msAgo: now - x.at })),
    };
  }

  /** An AI move ended (answered, failed or replaced): its timers go, and a pause waiting for it ends. */
  private endAiMove(playerId: string, mv: AiMoveState) {
    this.dropAiMove(playerId, mv);
    if (this.pause?.reason === "ai" && this.pause.ai?.playerId === playerId) this.resumeAfter("ai");
  }

  /** The AI threw or its worker failed: play the game's quick move instead, so the table never waits on a broken AI. */
  private aiFailed(p: Player, mv: AiMoveState, e: unknown) {
    const error = (e as Error)?.message ?? String(e);
    console.error(`[table] ${p.name}'s AI failed: ${error}`);
    this.endAiMove(p.id, mv);
    if (!this.runtime || p.seat === null || this.phase !== "active") return;
    if (!this.playFallback(p, mv, { error })) this.changed();
  }

  /** Play the game's quick move for an AI player (D-112), if the game has one now; false if it has none. */
  private playFallback(p: Player, mv: AiMoveState | undefined, extra: { error?: string } = {}): boolean {
    const fallback = this.runtime && p.seat !== null ? this.runtime.aiFallbackIntent(p.seat, this.aiRng(p)) : null;
    if (fallback) this.submitAi(p, fallback, { ms: mv?.startedAt ? Date.now() - mv.startedAt : 0, fallback: true, ...this.workerMeta(), ...extra }, true);
    return !!fallback;
  }

  /** Time is up (D-112): the game pauses while the AI keeps thinking; the board offers "Play now" for it. */
  private aiOverdue(p: Player, mv: AiMoveState) {
    if (this.aiMoves.get(p.id) !== mv || this.phase !== "active" || !this.runtime) return;
    this.runtime.pause("ai", mv.seat);
    // Other AI players start again from the current view after the pause; this one keeps thinking.
    for (const [id, other] of [...this.aiMoves]) if (id !== p.id) this.cancelAiMove(id, other);
    this.phase = "paused";
    this.pause = this.pauseOf("ai", { ai: { playerId: p.id, name: p.name, seat: mv.seat, since: mv.startedAt } });
    this.emit("game", [{ name: "paused", data: { reason: "ai", playerId: p.id } }]);
    this.changed();
  }

  /**
   * Fire one of the running game's timers now (D-136), e.g. Hold'em's "Next hand" instead of waiting out the result.
   * Only timers the manifest lists in `skipTimers`; the server lets remote boards do it only with board control.
   */
  skipTimer(id: unknown) {
    if (typeof id !== "string") throw new TableError(400, "skip-timer needs a timer id");
    const rt = this.activeRuntime();
    if (!rt.manifest.skipTimers.includes(id)) throw new TableError(403, `${rt.manifest.name} does not let the board skip "${id}"`);
    if (!rt.skipTimer(id)) throw new TableError(409, "nothing to skip right now");
  }

  /**
   * "Play now" on the board (D-112): stop waiting for the AI the game paused for and play the game's quick move for it
   * (or, if the game has none, ask the AI again with a fresh budget).
   */
  playNow() {
    if (this.phase !== "paused" || this.pause?.reason !== "ai" || !this.runtime) throw new TableError(409, "no AI player is being waited for");
    const p = this.players.get(this.pause.ai!.playerId);
    const mv = p ? this.aiMoves.get(p.id) : undefined;
    if (p && mv) this.cancelAiMove(p.id, mv);
    this.resumeAfter("playNow");
    const played = !!p && this.playFallback(p, mv);
    if ((this.phase as string) === "active" && !played) this.scheduleAi();
    this.changed();
  }

  private submitAi(p: Player, intent: Intent, meta: AiMoveMeta | undefined, retried: boolean) {
    try {
      const r = this.intent(p.id, intent, meta);
      if (!r.ok && !retried) this.scheduleAi(this.config.aiDelayMs * 4 + 200);
    } catch {
      // the game moved on (ended, paused, seat gone): nothing to do
    }
  }

  /** Stop one AI move: its timers, its signal, and its worker thread if it was busy with it. */
  private cancelAiMove(playerId: string, mv: AiMoveState) {
    mv.controller?.abort();
    this.aiWorkers.get(playerId)?.cancel();
    this.dropAiMove(playerId, mv);
    if (mv.shown) this.stateDirty = true;
  }

  /** The move no longer waits for the board to show a game message. */
  private stopBoardWait(mv: AiMoveState) {
    if (!mv.onBoardShown) return;
    this.off("boardShown", mv.onBoardShown);
    mv.onBoardShown = undefined;
  }

  /** An AI move's timers go, and it is no longer the player's move in the making. */
  private dropAiMove(playerId: string, mv: AiMoveState) {
    this.stopBoardWait(mv);
    clearTimeout(mv.timer);
    clearTimeout(mv.showTimer);
    clearTimeout(mv.overdueTimer);
    if (this.aiMoves.get(playerId) === mv) this.aiMoves.delete(playerId);
  }

  private stateDirty = false;

  /** Stop every AI move; at the end of a game also their worker threads. */
  private stopAllAi(endWorkers = false) {
    for (const [id, mv] of [...this.aiMoves]) this.cancelAiMove(id, mv);
    if (endWorkers) {
      for (const w of this.aiWorkers.values()) w.terminate();
      this.aiWorkers.clear();
    }
    this.flushThinking();
  }

  /** A thinking marker went away: tell the board and phones, once, after the current step. */
  private flushThinking() {
    if (!this.stateDirty) return;
    this.stateDirty = false;
    queueMicrotask(() => this.changed());
  }

  /** Marks a move of an AI that runs in a worker thread, also when its fallback was played. */
  private workerMeta(): { worker?: true } {
    return this.runningGame && usesWorker(this.runningGame) ? { worker: true } : {};
  }

  private aiRng(p: Player) {
    let rng = this.aiRngs.get(p.id);
    if (!rng) this.aiRngs.set(p.id, (rng = createRng(p.aiSeed ?? 1)));
    return rng;
  }

  private aiWorker(playerId: string, game: InstalledGame) {
    let w = this.aiWorkers.get(playerId);
    if (!w) this.aiWorkers.set(playerId, (w = new AiWorker(game.rulesFile!)));
    return w;
  }

  /** A person's own view of the game, if they have a seat in it. */
  viewFor(playerId: string): { seat: number; view: unknown } | undefined {
    const p = this.players.get(playerId);
    if (!this.runtime || !p || p.kind !== "human" || p.seat === null || !this.runtime.hasSeat(p.seat)) return undefined;
    return { seat: p.seat, view: this.runtime.view(p.seat) };
  }

  private closed = false;
  private pendingSaves = new Set<Promise<unknown>>();

  private playersMeta(aiOptions: Record<number, Record<string, unknown>>): PlayerMeta[] {
    return this.seated().map((p) => ({ seat: p.seat!, name: p.name, kind: p.kind, location: p.kind === "ai" ? null : p.location, ...(p.kind === "ai" ? { aiOptions: aiOptions[p.seat!] ?? {} } : {}) }));
  }

  /** Write the game's log to disk from its first record (D-116). A disk problem must not stop the game. */
  private beginLog(rt: GameRuntime, game: InstalledGame, settings: Record<string, unknown>, aiOptions: Record<number, Record<string, unknown>>) {
    const meta = baseMeta({ id: logId(game.manifest.id), game, tableName: this.config.tableName, tableId: this.tableId, simulation: false, startedAt: this.gameStartedAt, settings, players: this.playersMeta(aiOptions), developer: { allowNoLocalPlayer: this.allowNoLocalPlayer } });
    try {
      const log = this.logs.begin(meta);
      for (const r of rt.log) log.append(r);
      rt.onRecord((r) => {
        try {
          log.append(r);
        } catch (err) {
          console.error(`[table] could not write the game log: ${(err as Error).message}`);
        }
      });
      this.runningLog = { log, meta };
    } catch (err) {
      console.error(`[table] could not start the game log: ${(err as Error).message}`);
      // Still packed at the end from memory, just not protected against a stop in the middle.
      this.runningLog = { log: { id: meta.id, dir: "", close() {} } as unknown as RunningLog, meta };
    }
  }

  /**
   * Games the table stopped in the middle of (switched off, crashed): close their logs as "interrupted", with the
   * state rebuilt by replay when the game is installed, and queue them for the service (D-116). Run at start.
   */
  async recoverInterrupted(): Promise<string[]> {
    const ids: string[] = [];
    for (const { dir, meta, records } of await this.logs.interrupted()) {
      const game = this.games.get(meta.gameId);
      const same = game && game.manifest.version === meta.gameVersion ? game : undefined;
      // From before the log change (D-355): packed as it is, never replayed. A game stopped before its first record was
      // written has no records to tell: its run.json's format does (D-357).
      const old = records.length ? !isCurrentLog(records) : !isCurrentMeta(meta);
      const rebuilt = records[0]?.t === "start" && !old ? rebuild(same, records) : null;
      const lastAt = records.at(-1)?.at;
      const endedAt = typeof lastAt === "number" && lastAt > 1e12 ? lastAt : Date.parse(meta.startedAt) || Date.now();
      const log: LogRecord[] = [...records, { t: "end", at: endedAt, reason: "interrupted", summary: null, stateHash: rebuilt?.hash ?? null }];
      const full = {
        ...meta,
        endedAt: new Date(endedAt).toISOString(),
        durationMs: Math.max(0, endedAt - Date.parse(meta.startedAt)),
        endReason: "interrupted",
        result: "The table stopped during the game.",
        counts: countRecords(records),
        verify: { checked: 0, ok: 0, failed: [], skipped: old ? OLD_LOG_NOTE : rebuilt ? "interrupted: the state was rebuilt by replay, there is no end state to compare with" : "interrupted, and the game could not be replayed on this table" },
      };
      try {
        await this.logs.saveInterrupted(dir, full, log, rebuilt?.state, movesFor(same, log)?.rows);
        ids.push(meta.id);
        this.emit("logSaved", meta.id);
      } catch (err) {
        console.error(`[table] could not close the log of interrupted game ${meta.id}: ${(err as Error).message}`);
      }
    }
    return ids;
  }

  /** A log was packed outside a game (a simulation): announce it for upload. */
  logSaved(id: string) {
    this.emit("logSaved", id);
  }

  /** Wait for game logs that are still being written. */
  async flush() {
    await Promise.allSettled([...this.pendingSaves]);
  }

  shutdown() {
    this.closed = true;
    this.runtime?.settle(); // a quiet intent's record still kept back (D-403) goes to disk first
    this.runningLog?.log.close();
    clearInterval(this.joinTimer);
    this.stopAllAi(true);
    for (const p of this.players.values()) if (p.graceTimer) clearTimeout(p.graceTimer);
    this.joinRequests.close();
    for (const t of this.awaitingDeck.values()) clearTimeout(t);
    this.runtime?.clearAllTimers();
  }
}

interface AiMoveState {
  seat: number;
  timer?: NodeJS.Timeout;
  controller?: AbortController;
  startedAt: number;
  deadline: number;
  showTimer?: NodeJS.Timeout;
  overdueTimer?: NodeJS.Timeout;
  /** Shown as thinking on the board (`aiThinking`). */
  shown: boolean;
  /** When it was asked (the pause before acting starts then), and since when it waits for the board (D-157). */
  askedAt?: number;
  waitingSince?: number;
  /** While it waits for the board (D-141): its listener for the table's `boardShown`. */
  onBoardShown?: () => void;
}

/** AI player names (D-081): short, so "Name (AI)" fits a seat plate; half female, half male. */
const AI_NAMES = [
  "Anna", "Bea", "Cleo", "Emma", "Ida", "Lena", "Lisa", "Mia", "Nora", "Rosa", "Sara", "Zoe",
  "Ben", "Bob", "Finn", "Jack", "Leo", "Max", "Noah", "Otto", "Paul", "Sam", "Tom", "Theo",
];

type AiOption = Manifest["ai"]["options"][number];

/** A starting value for new AI players that is drawn for each of them (D-392): `{ random: true }`. */
export const isRandomStart = (v: unknown): v is { random: true } =>
  !!v && typeof v === "object" && !Array.isArray(v) && (v as { random?: unknown }).random === true && Object.keys(v).length === 1;

/** A value AI option `o` may have: one of an enum's values, a number in range, yes/no, a short text. */
function aiValueOk(o: AiOption, v: unknown): boolean {
  if (o.values) return o.values.includes(String(v)) && (typeof v === "string" || typeof v === "number");
  if (o.type === "int" || o.type === "number") {
    if (typeof v !== "number" || !Number.isFinite(v) || (o.type === "int" && !Number.isInteger(v))) return false;
    return (o.min === undefined || v >= o.min) && (o.max === undefined || v <= o.max);
  }
  if (o.type === "bool") return typeof v === "boolean";
  return typeof v === "string" && v.length <= 60;
}

/** A starting value for new AI players of option `o` (D-392): a value it may have, or Random for a choice. */
const newAiValueOk = (o: AiOption, v: unknown) => (isRandomStart(v) ? o.type === "enum" && !!o.values?.length : aiValueOk(o, v));

/** Check starting values for new AI players as the board sends them (D-392); a TableError (400) otherwise. */
export function checkNewAiOptions(m: Manifest, v: unknown): asserts v is Record<string, unknown> {
  plainObject(v, "newAiOptions");
  for (const [k, x] of Object.entries(v)) {
    const o = m.ai.options.find((q) => q.key === k);
    if (!o) throw new TableError(400, `${m.name} has no AI option ${k.slice(0, 40)}`);
    if (!newAiValueOk(o, x)) throw new TableError(400, `${o.label ?? k} for new AI players must be ${o.values ? `one of ${o.values.join(", ")}, or { random: true }` : `a ${o.type} the option takes`}`);
  }
}

/**
 * How new AI players of game `m` start (D-392), per AI option: what the table chose (`chosen`, checked), else
 * `{ random: true }` for an option the manifest marks `random` (D-226), else the manifest's default.
 */
export function newAiStart(m: Manifest, chosen: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const o of m.ai.options) {
    const c = chosen[o.key];
    if (c !== undefined && newAiValueOk(o, c)) out[o.key] = c;
    else if (o.random && o.values?.length) out[o.key] = { random: true };
    else if (o.default !== undefined) out[o.key] = o.default;
  }
  return out;
}

/**
 * Options of game `m` this AI player doesn't have yet get their starting value (`start`, newAiStart), kept on the
 * player, so the board shows it and it stays until changed: a draw for Random, where values `others` (the other AI
 * players' options) have are left out while any remain (D-237); a fixed value only for `explicit` keys (the table's own
 * choice, D-392), since a manifest default needs no copy on the player. Returns the player.
 */
export function fillAiOptions<P extends { aiOptions?: Record<string, unknown> }>(m: Manifest, p: P, start: Record<string, unknown>, others: Record<string, unknown>[] = [], explicit: Set<string> = new Set()): P {
  for (const o of m.ai.options) {
    const v = p.aiOptions?.[o.key];
    if (v !== undefined && (!o.values || o.values.includes(String(v)))) continue;
    const s = start[o.key];
    if (isRandomStart(s)) {
      if (!o.values?.length) continue;
      const taken = new Set(others.map((x) => String(x[o.key])));
      const free = o.values.filter((x) => !taken.has(x));
      const pool = free.length ? free : o.values;
      p.aiOptions = { ...(p.aiOptions ?? {}), [o.key]: pool[randomInt(pool.length)] };
    } else if (s !== undefined && explicit.has(o.key)) p.aiOptions = { ...(p.aiOptions ?? {}), [o.key]: s };
  }
  return p;
}

/** AI options with manifest defaults; a seat's own choices (setAiOptions, the board's AI window) win where valid. */
export function aiDefaults(m: InstalledGame["manifest"], given: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const o of m.ai.options) {
    const v = given[o.key];
    out[o.key] = v !== undefined && (!o.values || o.values.includes(String(v))) ? v : o.default;
  }
  return out;
}

export function logId(gameId: string) {
  const d = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return `${d}-${gameId}-${randomBytes(2).toString("hex")}`;
}
