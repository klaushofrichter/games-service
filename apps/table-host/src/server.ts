// HTTP + WebSocket server of the Table Host: board and deck pages, board control API, live updates.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import QRCode from "qrcode";
import { envelope, type AccessCodeStatus, type Envelope } from "../../../packages/protocol/src/index.ts";
import type { GameEvent } from "../../../packages/sdk/src/index.ts";
import { REMOTE_FULL, Table, TableError } from "./table.ts";
import { runSimulation } from "./simulation.ts";
import { platformMeta, verifyStoredLog } from "./game-log.ts";
import { History } from "./history.ts";
import { OldLogError } from "./runtime.ts";
import type { LogStore } from "./logs.ts";
import { GAME_DATA_LIMITS } from "./game-data.ts";
import { CodeGuard, isCodeGuess, type CodeGuessLimits } from "./code-guard.ts";

interface ServerOptions {
  port: number;
  host?: string;
  tableKey: string;
  publicDir: string;
  allowRemoteBoard: boolean;
  /** End the table when its own board asks (D-315); absent: the board can't. */
  onQuit?: () => void;
  /** A screen that is gone without handing the board back (D-538): after how long the table's computer says so, and takes the board. */
  screenGoneSayMs?: number;
  screenGoneTakeMs?: number;
  /** Ask the cloud for an invite (remote play); absent when the table runs without the cloud. */
  createInvite?: () => Promise<{ token: string; url: string; expiresAt: string }>;
  /** Set or clear the access code typed on the board (D-113); absent when the table runs without the cloud. */
  setAccessCode?: (code: unknown) => Promise<AccessCodeStatus | null>;
  /** The lock-out after wrong join codes (D-379): code-guard.ts's defaults unless a test sets its own. */
  codeGuess?: Partial<CodeGuessLimits>;
}

/** A request or socket that arrived over a remote player's WebRTC channel (see remote.ts). */
export interface RemoteContext {
  session: string;
  /** sha256 of the invite the session came through (D-164). */
  invite?: string;
  /**
   * A phone that joins through the game service with the board's QR code (D-405), not a remote player: it gets its
   * deck and nothing else, and what it may do there is decided by the QR code's key, which only the table checks.
   */
  join?: boolean;
}
/** What such a phone may ask the table for (D-405); remote.ts lets nothing else through, and the handler checks again. */
export const JOIN_PATHS = /^\/((deck|shared|games)(\/|$)|j\/[A-Za-z0-9]{4,32}\/seat$)/;
const NOT_OVER_SERVICE = "typing the board's 4 digits works only on the table's own network; scan the QR code the board shows now";
const remoteOf = (req: IncomingMessage): RemoteContext | undefined => (req as IncomingMessage & { gtRemote?: RemoteContext }).gtRemote;

type Client = ({ ws: WebSocket; role: "board" } | { ws: WebSocket; role: "deck"; playerId: string } | { ws: WebSocket; role: "pending" }) & {
  remote?: boolean;
  tab?: string;
  /** A local board connection's own id (D-357): its exchange windows' holds are its own, and end when it goes. */
  boardId?: string;
  /** A local board on another screen (D-190, D-389): not the table's own computer; it may hand the board back. */
  screen?: boolean;
  session?: string;
  alive?: boolean;
  /** A remote board counted against the remote places (D-133). */
  counted?: boolean;
  lastGesture?: number;
  /** Intents this connection may still send now (token buckets, D-202): moves, and quiet intents apart (D-403). */
  moves?: TokenBucket;
  quiet?: TokenBucket;
};

/** A WebSocket close reason holds at most 123 bytes (ws throws beyond): the refusal's text, cut to fit (D-379). */
export function closeReason(text: string) {
  let out = "";
  for (const ch of text) {
    if (Buffer.byteLength(out + ch) > 123) break;
    out += ch;
  }
  return out;
}

/** Connections one table serves at most (D-133): one local board, a deck per player (eight seats at most), and a board per remote player. */
const MAX_DECKS = 8;
/** Connections that have not said hello yet: at most this many, each for at most HELLO_MS (D-202). */
const MAX_PENDING = 16;
const HELLO_MS = 10_000;
/** Intents per connection: a burst of INTENT_BURST, then INTENT_RATE a second (D-202). People and boards stay far below. */
const INTENT_BURST = 40;
export const INTENT_RATE = 20;
/**
 * Quiet intents (D-403) have a bucket of their own per connection, of the same size: a player turning a fitting fast
 * never runs out of moves. The phone's `ctx.send` sends them one at a time per name, at most every 100 ms.
 */
const QUIET_BURST = 40;
export const QUIET_RATE = 20;
type TokenBucket = { tokens: number; at: number };
/** Take a token from `b` if there is one; tokens come back at `rate` a second up to `burst`. */
function take(b: TokenBucket, burst: number, rate: number): boolean {
  const now = Date.now();
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

/**
 * A sling gesture as the boards may see it (D-189, D-202): only the fields the sling uses, each of its kind, so a phone
 * can pass nothing else to the boards (no markup, no large objects). `item`, the face a game may show while dragging, is
 * a flat object of short strings, numbers and booleans.
 */
export function cleanGesture(p: unknown): Record<string, unknown> | null {
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const g = p as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if ((typeof g.id === "string" && g.id.length <= 64) || (typeof g.id === "number" && Number.isFinite(g.id))) out.id = g.id;
  for (const k of ["f", "x", "a"]) if (typeof g[k] === "number" && Number.isFinite(g[k])) out[k] = g[k];
  if (g.end === true) out.end = true;
  if (g.item && typeof g.item === "object" && !Array.isArray(g.item)) {
    const item: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(g.item).slice(0, 12)) {
      if (!/^[A-Za-z_][\w-]{0,19}$/.test(k)) continue;
      if ((typeof v === "string" && v.length <= 40) || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) item[k] = v;
    }
    out.item = item;
  }
  return out;
}

/** Reads a remote client may make: lobby and game state, never logs, saves, simulations or local join codes. */
const REMOTE_DENIED = /^\/(join|join-requests|simulation|logs|saves|game-data|invites|remote|qr|cloud|developer|quit)(\/|$)/;
/**
 * Changes a remote client may make (an allowlist): seat layout, running games, and players' colours and AI options
 * (D-159). Never turn the table's board (remote boards face their own seat), remove or move players, add AI seats,
 * save, or resume — those stay with the people at the table. "Play now" for an AI that is out of time (D-112) and
 * skipping a game's wait (D-136) are moves of the running game, so remote players with board control may tap them too.
 * The table's rules (D-236, D-237) go with the game settings.
 */
const REMOTE_ACTIONS = /^\/(layout|exchange(\/hold)?|rules|game\/(select|start|end|close|play-now|skip-timer|settings)|players\/[\w-]+\/(color|ai-options)|watchers\/[\w-]+(\/play)?)$/;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json",
};
/** Images and rules a game ships are data, never pages: an SVG opened on its own must not run script (D-099). */
const ASSET_HEADERS = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" };

export function startServer(table: Table, logs: LogStore, opts: ServerOptions) {
  const clients = new Set<Client>();
  const history = new History(logs, () => table.games);
  /** Wrong join codes (D-379): 4 digits are few, so a phone, and all of them together, may try only so many. */
  const codes = new CodeGuard(opts.codeGuess);
  /** Is `code` the table's join code or the open exchange's (D-159)? */
  const codeOk = (code: string) => code.toUpperCase() === table.currentJoin().token || table.isExchangeToken(code) || table.isJoinKey(code);
  /**
   * A phone that came through the game service shows a code (D-405): only the QR code's key (or an open exchange's)
   * counts, never the 4 digits. The right one lets its connection stay; a wrong one ends it.
   */
  const serviceCode = (via: RemoteContext, code: string) => {
    const right = table.serviceCodeOk(code);
    table.emit("join-session", via.session, right);
    return right;
  };
  /** A local phone tries `code`: refused (429) while its address or the table is locked out; a wrong one counts. */
  const tryCode = (req: IncomingMessage, code: string) => {
    const who = address(req);
    const locked = codes.locked(who);
    if (locked) throw new TableError(429, locked, "code-locked");
    const right = codeOk(code);
    if (!right && isCodeGuess(code)) codes.wrong(who);
    return right;
  };

  const keyOk = (k: unknown) => {
    if (typeof k !== "string") return false;
    const a = Buffer.from(k);
    const b = Buffer.from(opts.tableKey);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  /**
   * Whether the browser asked for this computer by a name only this computer or its network can have (D-489): an IP
   * address, localhost, a name without a dot or a local one (.local, .lan, …), or PUBLIC_URL's. A web page elsewhere
   * may let its own name point to 127.0.0.1 (DNS rebinding): it would then read the board's page, with the table key.
   */
  const ownName = (req: IncomingMessage) => {
    const host = req.headers.host;
    if (!host) return true; // no browser
    let name: string;
    try {
      name = new URL(`http://${host}`).hostname.replace(/\.$/, "");
    } catch {
      return false;
    }
    if (name.startsWith("[") || /^[\d.]+$/.test(name) || !name.includes(".")) return true;
    if (/\.(localhost|local|lan|home|internal|home\.arpa)$/.test(name)) return true;
    try {
      return new URL(table.config.publicUrl).hostname === name;
    } catch {
      return false;
    }
  };
  /** A browser on the table's own computer. */
  const isLoopback = (req: IncomingMessage) => {
    const a = req.socket.remoteAddress ?? "";
    return (a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1") && ownName(req);
  };
  // Another screen for the board (D-190): an iPad or a TV on the same network, given the board's link once (it carries
  // the table key). The table then remembers that browser by a cookie derived from the key; only private addresses.
  const address = (req: IncomingMessage) => (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
  const isPrivate = (req: IncomingMessage) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.|::1$|f[cd]|fe80:)/i.test(address(req));
  const SCREEN_COOKIE = "gt_screen";
  const screenToken = createHash("sha256").update(`board-screen:${opts.tableKey}`).digest("hex").slice(0, 40);
  const screenCookieOk = (req: IncomingMessage) => (req.headers.cookie ?? "").split(/;\s*/).includes(`${SCREEN_COOKIE}=${screenToken}`);
  // Never over remote play (D-202): a remote browser gets its own board, without the key, from the board route itself.
  const boardAllowed = (req: IncomingMessage) => !remoteOf(req) && (opts.allowRemoteBoard || isLoopback(req) || (isPrivate(req) && screenCookieOk(req)));
  /**
   * A board on another screen (D-389): the table's own board from anywhere but the table's computer. Where every
   * device gets the board (ALLOW_REMOTE_BOARD, Docker) the table's computer can't be told apart: no board is one there.
   */
  const isScreen = (req: IncomingMessage) => !remoteOf(req) && !isLoopback(req) && !opts.allowRemoteBoard;
  /**
   * The board handed back to the table's computer (D-389): set when a screen gives it back, cleared when a local board
   * takes it. A board window on the table's computer that waits for it (it shows "The board moved to another screen")
   * asks every 2 s, and takes it over; `homeAsked` is when one last asked, so the screen can say whether one waits.
   */
  let handedBack = false;
  let homeAsked = 0;
  const HOME_WAITS_MS = 5000;
  /**
   * A screen that is gone without handing the board back (D-538: its browser closed, the tablet asleep): since when no
   * local board is connected (0: one is). The window that waits on the table's computer says so after a while, and
   * later takes the board by itself, as it does at once for a board handed back.
   */
  let boardGoneAt = 0;
  const GONE_SAY_MS = opts.screenGoneSayMs ?? 30_000;
  const GONE_TAKE_MS = opts.screenGoneTakeMs ?? 120_000;

  // ---------- broadcasting ----------

  const sendText = (ws: WebSocket, text: string) => {
    if (ws.readyState === ws.OPEN) ws.send(text);
  };
  const send = (ws: WebSocket, e: Envelope) => sendText(ws, JSON.stringify(e));

  // Remote clients never see the local join code (it would let them join as if they sat at the table), nor the
  // requests to join of phones at the table (D-379).
  // Remote boards get no local join codes: neither the table's nor a local seat exchange's (D-159); a remote exchange's
  // invite only a remote board that may exchange (D-166), not a watcher's or a phone's.
  // A remote board whose browser has no player at the table (exchanged, left, removed) sees board control as off (D-167).
  const forClient = (remote: boolean | undefined, state: ReturnType<Table["state"]>, session?: string) => {
    if (!remote) return state;
    const hideLink = state.exchange && (state.exchange.kind === "local" || session === undefined || !table.remoteControlAllowed(session));
    const s = { ...state, computerPage: undefined, privateGames: undefined, timeZone: undefined, joinUrl: "", joinAnywhere: null, joinRequest: null, exchange: hideLink ? { ...state.exchange!, url: "" } : state.exchange };
    if (session === undefined) return s;
    const mayJoin = table.mayJoin(session);
    // Board control as the server decides it for this browser (D-277): the table's switch and, during a game, the game's
    // remoteBoardControl, so a remote board never shows a control the server would refuse.
    if (table.hasRemotePlayer(session)) return { ...s, remote: { ...s.remote, mayJoin, boardControl: table.remoteControlAllowed(session) } };
    return { ...s, remote: { ...s.remote, boardControl: false, watching: true, mayJoin, watcherId: table.watcherIdOf(session) ?? undefined } };
  };
  /** The serialised state is shared by clients that see the same: the table's, remote decks, remote boards by their rights. */
  /** A phone hears that the game is over, and how only once the board has shown it (D-461). */
  const forDeck = (state: ReturnType<typeof forClient>) => (table.resultPending ? { ...state, summary: null, resultPending: true } : state);
  const stateKind = (c: Client) =>
    !c.remote ? "local" : c.session === undefined ? "remote" : table.hasRemotePlayer(c.session) ? `board:p${table.mayJoin(c.session) ? "j" : ""}` : `board:w${table.mayJoin(c.session) ? "j" : ""}:${table.watcherIdOf(c.session) ?? ""}`; // a watcher's carries their id (D-221)

  /**
   * The table's own boards leave their screensaver as if touched (D-420, D-443); never remote boards, someone's own
   * screen. At most one wake a second (two phones scanning together need one).
   */
  let lastWake = 0;
  const wakeBoards = () => {
    const now = Date.now();
    if (now - lastWake < 1000) return;
    lastWake = now;
    const text = JSON.stringify(envelope("system", "wake", {}));
    for (const c of clients) if (c.role === "board" && !c.remote) sendText(c.ws, text);
  };
  /**
   * A phone at the table opened the join page or joined (D-420): the boards wake, and the phone's time zone goes to the
   * table (the only thing taken from a phone; host.ts passes it on). Only these: never a phone's heartbeat, a
   * reconnect, or the join page asking again for a free seat.
   */
  const phoneAtTable = (timeZone: unknown) => {
    if (timeZone !== undefined && timeZone !== null) table.emit("phone-time-zone", timeZone);
    wakeBoards();
  };

  table.on("state", (state) => {
    // Serialised once per kind of client (at the table, remote), not once per client.
    const text = new Map<string, string>();
    for (const c of clients) {
      if (c.role === "pending") continue;
      const deck = c.role === "deck" && table.resultPending;
      const kind = `${stateKind(c)}${deck ? ":deck" : ""}`;
      let t = text.get(kind);
      if (t === undefined) text.set(kind, (t = JSON.stringify(envelope("lobby", "state", deck ? forDeck(forClient(!!c.remote, state, c.session)) : forClient(!!c.remote, state, c.session), { stateRev: state.stateRev }))));
      sendText(c.ws, t);
    }
  });

  /**
   * The running game to these clients: the public board view to boards, each player's own view to their deck. Views
   * are made only for the targets (a phone saying hello gets its own, not everyone's).
   */
  const sendGame = (targets: Iterable<Client>, events: GameEvent[]) => {
    const rt = table.runtime;
    if (!rt) return;
    // Timer deadlines plus the host's clock let clients draw countdowns without trusting their own clock.
    const timing = { timers: rt.timerDeadlines(), now: Date.now() };
    // A number the local board answers with "idle" once it has shown the message: AI players wait for it (D-141).
    const list = [...targets];
    // A quiet intent's change (D-403) has no number: the AI players don't wait for the board to show it, and the board
    // still answers for the move before it once it has shown that. The game's end goes as always.
    const quiet = table.quietBy !== null && !rt.over;
    const seq = !quiet && list.some((c) => c.role === "board" && !c.remote) ? table.nextBoardMessage() : 0;
    const board = list.some((c) => c.role === "board") ? JSON.stringify(envelope("game", "board", { view: rt.boardView(), events, over: rt.over, seq, ...timing })) : "";
    // An AI player's move reaches the decks once the local board has shown it (D-143), so a phone says "Waiting for
    // Rosa" while the board shows Rosa's move, not the move before. Everything else goes at once, after what is held.
    const hold = seq > 0 && table.changeByAi && table.pacedByBoard && !rt.over;
    // The last message of a game: the phones say that the board shows the end, and get the result after it (D-461).
    const ending = seq > 0 && rt.over && table.endsOnBoard;
    for (const c of list) {
      if (c.role === "board") sendText(c.ws, board);
      if (c.role === "deck" && ending) held.delete(c);
      else if (c.role === "deck") {
        const v = table.viewFor(c.playerId);
        if (!v) continue;
        // afterBoard: the phone gets this once the board has shown it, so it need not stage the moves again (D-157).
        const payload = { seat: v.seat, view: v.view, events, over: rt.over, ...(hold ? { afterBoard: true } : {}) };
        if (hold) holdForBoard(c, seq, payload);
        else if (quiet && held.has(c)) {
          // A phone still waiting for the board to show an AI player's move gets the quiet change right after it, in
          // order: the view has that move in it already.
          const q = held.get(c)!;
          q.push({ seq: q.at(-1)!.seq, at: q.at(-1)!.at, payload });
        } else {
          releaseHeld(c);
          sendText(c.ws, JSON.stringify(envelope("game", "view", { ...payload, ...timing })));
        }
      }
    }
  };
  table.on("game", (events: GameEvent[]) => sendGame(clients, events));
  /**
   * The timers' deadlines as they are when a message goes out (D-396): a message held for the board gets them when it is
   * sent, not when it was made, so a phone's countdown shows the time really left.
   */
  const timingNow = () => ({ timers: table.runtime && !table.runtime.over ? table.runtime.timerDeadlines() : {}, now: Date.now() });
  // The game's clock went on after waiting for the board (D-396): boards and the phones that have everything get the
  // timers' new deadlines; a phone with messages still held gets them with those.
  table.on("timers", () => {
    const timing = timingNow();
    if (!Object.keys(timing.timers).length) return; // none runs, as the last message said: nothing to draw again
    const text = JSON.stringify(envelope("game", "timers", timing));
    for (const c of clients) if (c.role === "board" || (c.role === "deck" && !held.has(c))) sendText(c.ws, text);
  });
  // A game's data on the table changed (D-302): its board and its players' phones keep their copies in step.
  // The screen that made the change knows already: it is not told again (a game that answers a change with a change
  // would go round in circles).
  table.on("store", (change: unknown, from?: unknown) => {
    const text = JSON.stringify(envelope("store", "changed", change));
    for (const c of clients) if (c !== from && (c.role === "board" || c.role === "deck")) sendText(c.ws, text);
  });

  // ---------- decks follow the board (D-143) ----------
  const held = new Map<Client, { seq: number; at: number; payload: Record<string, unknown> }[]>();
  /** A held view as it goes out: with the timers as they are then (D-396). */
  const heldText = (m: { payload: Record<string, unknown> }) => JSON.stringify(envelope("game", "view", { ...m.payload, ...timingNow() }));
  let heldTimer: ReturnType<typeof setInterval> | undefined;
  /** Keep a deck's game message until the local board has shown board message `seq` (or stops answering). */
  function holdForBoard(c: Client, seq: number, payload: Record<string, unknown>) {
    const q = held.get(c) ?? [];
    q.push({ seq, at: Date.now(), payload });
    held.set(c, q);
    heldTimer ??= setInterval(releaseShown, 500); // the timeout for a board that does not answer
  }
  /** Send a deck everything held for it, in order. */
  function releaseHeld(c: Client) {
    const q = held.get(c);
    if (!q) return;
    held.delete(c);
    for (const m of q) sendText(c.ws, heldText(m));
  }
  /** Send what the board has shown by now; all of it when the game no longer goes at the board's pace. */
  function releaseShown() {
    const shown = table.shownOnBoard;
    const paced = table.pacedByBoard && table.runtime && !table.runtime.over;
    const late = Date.now() - table.boardPaceTimeoutMs;
    for (const [c, q] of held) {
      const before = q.length;
      while (q.length && (!paced || q[0].seq <= shown || q[0].at < late)) sendText(c.ws, heldText(q.shift()!));
      // The phone has what the board showed: its player's move starts now for the statistics (D-395).
      if (q.length < before && c.role === "deck") table.deckCaughtUp(c.playerId);
      if (!q.length) held.delete(c);
    }
    if (!held.size && heldTimer) {
      clearInterval(heldTimer);
      heldTimer = undefined;
    }
  }
  table.on("boardShown", releaseShown);

  table.on("removed", (playerId: string, reason: string) => {
    for (const c of clients) {
      if (c.role === "deck" && c.playerId === playerId) {
        send(c.ws, envelope("system", "removed", { reason }));
        c.ws.close(4001, reason);
      }
    }
  });

  // ---------- HTTP ----------

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const qrSvg = async (res: ServerResponse, text: string) => {
    const svg = await QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#111111", light: "#ffffff" } });
    res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "no-store" });
    res.end(svg);
  };

  const readBody = async (req: IncomingMessage, limit = 64 * 1024): Promise<Record<string, unknown>> => {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > limit) throw new TableError(413, "body too large");
      chunks.push(c as Buffer);
    }
    if (!chunks.length) return {};
    try {
      const v = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      return v && typeof v === "object" ? v : {};
    } catch {
      throw new TableError(400, "body must be JSON");
    }
  };

  const serveFile = async (req: IncomingMessage, res: ServerResponse, rel: string, transform?: (s: string) => string, root = opts.publicDir) => {
    const file = normalize(join(root, rel));
    // Inside root, not merely starting like it (a sibling folder "chess2" starts like "chess", D-202).
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return json(res, 404, { error: "not found" });
    try {
      const asset = root !== opts.publicDir && !/\.(js|css)$/.test(file);
      const headers = { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache", ...(asset ? ASSET_HEADERS : {}) };
      // A file as it is on disk has an ETag (size and change time): a browser asks again on every load (no-cache) and
      // gets 304 while it is unchanged. Pages filled in here (transform) are always sent.
      let etag: string | undefined;
      if (!transform) {
        const st = await stat(file);
        etag = `"${st.size.toString(36)}-${Math.trunc(st.mtimeMs).toString(36)}"`;
        // Weak tags, a list of tags or "*" as browsers and proxies send them.
        const asked = String(req.headers["if-none-match"] ?? "").split(",").map((x) => x.trim().replace(/^W\//, ""));
        if (asked.includes(etag) || asked.includes("*")) {
          res.writeHead(304, { ...headers, etag });
          return res.end();
        }
      }
      let data: Buffer | string = await readFile(file);
      if (transform) data = transform(data.toString("utf8"));
      res.writeHead(200, { ...headers, ...(etag ? { etag } : {}) });
      res.end(data);
    } catch {
      json(res, 404, { error: "not found" });
    }
  };

  /** Room for one more deck; the windows of `replacing` (a player whose newest window replaces them) don't count. */
  const assertDeckRoom = (replacing?: string) => {
    if ([...clients].filter((o) => o.role === "deck" && (replacing === undefined || o.playerId !== replacing)).length >= MAX_DECKS) throw new TableError(409, "the table serves eight phones at most");
  };

  /** A new invite from the service (remote play), for a player, a watcher or an exchange. */
  const newInvite = async () => {
    if (!opts.createInvite) throw new TableError(409, "remote play needs the Game Table service (CLOUD_URL)");
    if (table.cloud.status !== "online") throw new TableError(409, "the table is not connected to the service right now");
    return await opts.createInvite();
  };
  const noControl = (session: string) =>
    table.hasRemotePlayer(session) ? "board control is switched off for remote players" : "you are no longer a player at this table";
  const api = async (req: IncomingMessage, res: ServerResponse, path: string, qs: URLSearchParams) => {
    const remote = remoteOf(req);
    const m = req.method ?? "GET";
    /** The lobby state as this board may see it: a remote one never gets the join code or the QR code's link (D-483). */
    const shown = () => forClient(!!remote, table.state(), remote?.session);
    if (remote) {
      // A watcher names themselves (D-221): only their own name, so it needs no board control.
      if (m === "POST" && path === "/watching/name") {
        table.renameWatcher(remote.session, (await readBody(req)).name);
        return json(res, 200, shown());
      }
      // Remote boards are authorised by their invite (checked by the cloud), not by the table key.
      // The Game Viewer (D-120): finished games, read-only, for remote players the table gives board control.
      if (/^\/history(\/|$)/.test(path)) {
        if (m !== "GET") return json(res, 405, { error: "the game viewer is read-only" });
        if (!table.remoteControlAllowed(remote.session)) return json(res, 403, { error: noControl(remote.session) });
      } else if (REMOTE_DENIED.test(path)) return json(res, 403, { error: "not available to remote players" });
      if (m !== "GET") {
        if (!REMOTE_ACTIONS.test(path)) return json(res, 403, { error: "only players at the table can do that" });
        if (!table.remoteControlAllowed(remote.session)) {
          // Closing its own exchange window needs no board control (D-357): a board that exchanged its own player away,
          // whose player left, or whose control was switched off must still let go of its hold.
          if (m !== "POST" || path !== "/exchange/hold") return json(res, 403, { error: noControl(remote.session) });
          const b = await readBody(req);
          if (b.open !== false) return json(res, 403, { error: noControl(remote.session) });
          return (table.holdForExchange(b.id, false, remote.session), json(res, 200, shown()));
        }
      }
    } else if (!keyOk(req.headers["x-table-key"])) return json(res, 401, { error: "missing or wrong X-Table-Key" });
    // A game data file to import (D-302) is larger than anything else the board sends: 256 KB of entries, as JSON.
    const body = m === "GET" || m === "DELETE" ? {} : await readBody(req, path.startsWith("/game-data/") ? 2 * GAME_DATA_LIMITS.bytes : undefined);
    let match: RegExpMatchArray | null;
    /** The answer to most actions: the lobby state after them. */
    const ok = () => json(res, 200, shown());

    if (m === "GET" && path === "/state") return json(res, 200, shown());
    if (m === "GET" && path === "/connections" && !remote) return json(res, 200, connections());
    // Live status for finding problems (D-157): AI players, the board's pacing, what each phone is held back.
    if (m === "GET" && path === "/debug" && !remote) {
      const now = Date.now();
      const decks = [...held].map(([c, q]) => ({ player: c.role === "deck" ? (table.player(c.playerId)?.name ?? c.playerId) : "?", held: q.length, oldestSeq: q[0]?.seq ?? null, oldestMsAgo: q[0] ? now - q[0].at : null }));
      return json(res, 200, { ...table.debugStatus(), decks });
    }
    if (m === "POST" && path === "/developer") return (table.setDeveloper(body), ok());
    // Quit the table from its own board (D-315): only where the table was started to allow it (TABLE_QUIT=1), as on a
    // computer of its own whose browser shows nothing but the board. The answer goes out first, then the table ends.
    if (m === "POST" && path === "/quit") {
      if (!opts.onQuit) return json(res, 409, { error: "this table can't be quit from its board" });
      const quit = opts.onQuit;
      setTimeout(quit, 300);
      return json(res, 200, { ok: true, quitting: true });
    }
    // Is the board handed back (D-389)? Asked by a board window on the table's computer while another screen has the
    // board; only there: never over remote play, never from another device (a screen takes the board with its link).
    if (m === "GET" && path === "/board/home") {
      if (remote || !isLoopback(req)) return json(res, 403, { error: "only the table's computer takes the board back" });
      homeAsked = Date.now();
      const away = !localBoards().length && boardGoneAt ? Date.now() - boardGoneAt : 0;
      const takeBack = !localBoards().length && (handedBack || away >= GONE_TAKE_MS);
      // Gone without a word (D-538): said, with the seconds until this window takes the board by itself.
      const gone = !handedBack && !takeBack && away >= GONE_SAY_MS;
      return json(res, 200, { takeBack, ...(gone ? { gone: true, takesIn: Math.ceil((GONE_TAKE_MS - away) / 1000) } : {}) });
    }
    // The table's own board starts or ends its screensaver (D-328); never a remote board (that is someone's own screen).
    if (m === "POST" && path === "/board/resting" && !remote) return (table.setBoardResting(body.on === true), ok());
    if (m === "POST" && path === "/remote") return (table.setRemoteBoardControl(!!body.boardControl), ok());
    // The board answers a phone's request to join (D-379): Yes seats it as the join code would, No declines.
    if (m === "POST" && (match = path.match(/^\/join-requests\/([a-f0-9]{16})$/))) return json(res, 200, { ...table.answerJoinRequest(match[1], body.allow === true), state: table.state() });
    // The free seat of a running game the board invites somebody to (D-562); null: no longer.
    if (m === "POST" && path === "/open-seat") return (table.wantSeat(body.seat ?? null), ok());
    if (m === "POST" && path === "/invites") {
      const watch = body.watch === true; // an invite to watch (D-168): the board only, no seat
      const noSeat = table.noFreeSeat(); // an invite with no seat to offer only disappoints (D-129)
      if (noSeat && !watch) throw new TableError(409, noSeat, "no-seat");
      table.assertRemoteRoom(); // players and watchers together (D-168)
      const inv = await newInvite();
      table.inviteCreated(inv.token, watch); // so the board's invite dialog can close when it is used (D-164)
      if (!watch) return json(res, 201, inv);
      const u = new URL(inv.url);
      u.searchParams.set("watch", "1"); // only the page's wording: the table knows the invite is for watching
      return json(res, 201, { ...inv, url: u.toString(), watch: true });
    }
    // Remote watchers (D-168): remove one (their board closes for good), or let one play (in the lobby).
    if (m === "DELETE" && (match = path.match(/^\/watchers\/([\w-]+)$/))) return (table.removeWatcher(match[1]), ok());
    if (m === "POST" && (match = path.match(/^\/watchers\/([\w-]+)\/play$/))) return (table.letWatcherPlay(match[1]), ok());
    if (m === "POST" && path === "/cloud/code") {
      // The table's pre-approved access code (D-113), typed on the board (Advanced, D-219); "" removes it.
      if (!opts.setAccessCode) throw new TableError(409, "access codes need the Game Table service (CLOUD_URL)");
      await opts.setAccessCode(body.code ?? "");
      return ok();
    }
    if (m === "GET" && path === "/qr") {
      const text = qs.get("text") ?? "";
      // A URL, with a query for an invite's name (D-155: 12 characters, each up to 12 bytes percent-encoded).
      if (!/^https?:\/\/[\w.:/-]+(\?[\w.~%+=&-]*)?$/.test(text) || text.length > 400) throw new TableError(400, "text must be a URL");
      return await qrSvg(res, text);
    }
    if (m === "GET" && path === "/join") return json(res, 200, table.currentJoin());
    if (m === "POST" && path === "/join/new") return json(res, 200, table.newJoinCode());
    if (m === "GET" && path === "/games") return json(res, 200, table.availability());
    // The platform's version and protocol, as on /health, for the board's Advanced › Versions (D-182); remote boards too.
    if (m === "GET" && path === "/version") return json(res, 200, platformMeta());
    if (m === "GET" && path === "/metrics") return json(res, 200, table.metrics);
    if (m === "POST" && path === "/layout") return (table.setLayout(Number(body.seats)), ok());
    if (m === "POST" && path === "/rotate") return (table.rotate(Number(body.degrees)), ok());
    if (m === "POST" && path === "/face") return (table.face(String(body.edge)), ok());
    if (m === "POST" && path === "/seats/move") return (table.moveSeat(String(body.playerId), Number(body.seat)), ok());
    if (m === "POST" && path === "/ai") {
      const id = table.addAi(body.seat === undefined ? undefined : Number(body.seat), body.aiOptions);
      return json(res, 201, { playerId: id });
    }
    if (m === "POST" && (match = path.match(/^\/players\/([\w-]+)\/ai-options$/))) {
      table.setAiOptions(match[1], (body.options ?? {}) as Record<string, unknown>);
      return ok();
    }
    if (m === "POST" && (match = path.match(/^\/players\/([\w-]+)\/color$/))) return (table.setColor(match[1], body.color), ok());
    // Exchange a seat's player during a game (D-159): an AI at once, or open an exchange for a person (a local code or
    // a remote invite) that ends when they join; cancel it.
    if (m === "POST" && path === "/exchange") {
      const seat = Number(body.seat);
      const kind = String(body.kind);
      if (kind !== "ai" && kind !== "local" && kind !== "remote" && kind !== "watcher") throw new TableError(400, "kind must be ai, local, remote or watcher");
      if (remote && kind === "local") throw new TableError(403, "a remote board can exchange for a remote player or an AI");
      table.assertExchange(seat, kind, body.aiOptions !== undefined); // before asking the service for an invite that could not be used
      const url = kind === "remote" ? (await newInvite()).url : undefined;
      // The last player at the table goes (D-223): the board asked, and games without one are allowed from now on. The
      // developer setting is the table's own board's to change, not a remote one's; a refused exchange leaves it.
      const lastLocalOk = body.allowNoLocalPlayer === true && !remote;
      // How the incoming AI player plays (D-352), chosen in the exchange window; checked like /players/{id}/ai-options.
      return json(res, 200, { ...table.exchange(seat, kind, url, body.watcher, { lastLocalOk, aiOptions: body.aiOptions }), state: shown() });
    }
    // The board's exchange window is open (D-352): the running game holds until it closes ({id, open: false}), its
    // board goes, or its lease runs out (the window renews it while open). The table's own board names its connection
    // (`board`, from its welcome, D-357): a board that was replaced, or moved elsewhere, holds nothing any more.
    if (m === "POST" && path === "/exchange/hold") {
      const open = body.open !== false;
      if (remote) return (table.holdForExchange(body.id, open, remote.session, body.seat), ok());
      const board = typeof body.board === "string" ? body.board : "";
      if (open && !localBoards().some((o) => o.boardId === board)) throw new TableError(409, "this board is not the table's board any more", "board-replaced");
      return (table.holdForExchange(body.id, open, `local:${board}`, body.seat), ok());
    }
    if (m === "DELETE" && path === "/exchange") return (table.cancelExchange(), ok());
    if (m === "DELETE" && (match = path.match(/^\/players\/([\w-]+)$/))) return (table.removePlayer(match[1], "evicted"), ok());
    if (m === "POST" && path === "/game/select") {
      // How new AI players of the game start (D-392), from the window that chooses it.
      table.selectGame(String(body.gameId), (body.settings as Record<string, unknown>) ?? {}, body.newAiOptions);
      return ok();
    }
    if (m === "POST" && path === "/game/start") {
      // Without waiting for everyone's Ready (D-499): the people round the table decide that, never a remote board.
      if (body.force === true && remote) throw new TableError(403, "only the table's own board can start without waiting for everyone");
      return (table.start(body.force === true), ok());
    }
    if (m === "POST" && path === "/game/end") return (table.end(), ok());
    if (m === "POST" && path === "/display") return (table.setDisplay(body), ok());
    if (m === "POST" && path === "/rules") return (table.setRules(body), ok());
    if (m === "POST" && path === "/game/settings") return (table.updateSettings(body.settings), ok());
    if (m === "POST" && path === "/game/prefs") return (table.setPrefs(body.prefs), ok());
    // A setting the game changed while it runs, kept for its next game (D-325).
    if (m === "POST" && path === "/game/settings/remember") return (table.rememberGameSettings(body.settings), ok());
    if (m === "POST" && path === "/game/close") return (table.close(), ok());
    // An AI player is out of time (D-112): play the game's quick move for it instead of waiting.
    if (m === "POST" && path === "/game/play-now") return (table.playNow(), ok());
    // Skip a game's wait, e.g. Hold'em's "Next hand" (D-136): fire a timer the manifest lists in skipTimers now.
    if (m === "POST" && path === "/game/skip-timer") return (table.skipTimer(body.id), ok());
    if (m === "POST" && path === "/game/save") return json(res, 200, { saveId: await table.saveAndExit(), state: table.state() });
    // Game data (D-302): what games keep on this table, for the board's Game data window. The table's own board only.
    if (path === "/game-data" || path.startsWith("/game-data/")) {
      if (m === "GET" && path === "/game-data") return json(res, 200, { games: table.gameDataList(), limits: GAME_DATA_LIMITS });
      if (m === "POST" && path === "/game-data/inspect") return json(res, 200, table.gameDataInspect(body.file));
      if (m === "POST" && path === "/game-data/import") return json(res, 200, { gameId: table.gameDataImport(body.file), games: table.gameDataList() });
      if ((match = path.match(/^\/game-data\/([a-z0-9][a-z0-9-]{0,63})$/))) {
        if (m === "GET") return json(res, 200, table.gameDataExport(match[1]));
        if (m === "DELETE") return (table.gameDataDelete(match[1]), json(res, 200, { games: table.gameDataList() }));
      }
    }
    if (m === "GET" && path === "/saves") return json(res, 200, await logs.listSaves());
    // A saved game goes (D-355: the way out for one saved before the log change, which can't be resumed).
    if (m === "DELETE" && (match = path.match(/^\/saves\/([\w-]+)$/))) return (await logs.deleteSave(match[1])) ? json(res, 200, await logs.listSaves()) : json(res, 404, { error: "no such saved game" });
    if (m === "GET" && path === "/game/board") {
      if (!table.runtime) throw new TableError(409, "no game loaded");
      return json(res, 200, { view: table.runtime.boardView(), over: table.runtime.over, summary: table.runtime.summary });
    }
    if (m === "POST" && path === "/simulation") {
      const g = table.games.get(String(body.gameId));
      if (!g) throw new TableError(404, "no such game");
      const r = await runSimulation(
        g,
        { players: Number(body.players), games: Number(body.games ?? 1), seed: Number(body.seed ?? Date.now()), settings: body.settings as Record<string, unknown>, aiOptions: body.aiOptions as Record<string, unknown> },
        logs,
        table.config.tableName,
        { tableId: table.tableId, snapshotEvery: table.config.logSnapshotEvery },
      );
      table.metrics.simulations++;
      table.logSaved(r.logId); // to the service, like a played game's (D-116)
      return json(res, 200, r);
    }
    // The Game Viewer (D-120): finished games and their moves, read-only.
    if (m === "GET" && path === "/history") return json(res, 200, await history.list());
    if (m === "GET" && (match = path.match(/^\/history\/([\w-]+)$/))) {
      const info = await history.info(match[1]);
      return info ? json(res, 200, info) : json(res, 404, { error: "no such log" });
    }
    if (m === "GET" && (match = path.match(/^\/history\/([\w-]+)\/(\d{1,4})\/statistics$/))) {
      const st = await history.statistics(match[1], Number(match[2]));
      return st ? json(res, 200, st) : json(res, 404, { error: "no statistics for this game" });
    }
    if (m === "GET" && (match = path.match(/^\/history\/([\w-]+)\/(\d{1,4})\/moves$/))) {
      const num = (k: string) => (qs.has(k) && qs.get(k) !== "" && Number.isFinite(Number(qs.get(k))) ? Number(qs.get(k)) : undefined);
      const page = await history.page(match[1], Number(match[2]), {
        offset: num("offset"),
        limit: num("limit"),
        seat: num("seat"),
        move: num("move"),
        movesOnly: qs.get("movesOnly") === "1",
        problems: qs.get("problems") === "1",
        q: qs.get("q")?.slice(0, 80) || undefined,
      });
      return page ? json(res, 200, page) : json(res, 404, { error: "no such log or game" });
    }
    if (m === "GET" && (match = path.match(/^\/history\/([\w-]+)\/(\d{1,4})\/(moves|lines)\/(\d{1,7})$/))) {
      const n = Number(match[4]);
      const step = await history.step(match[1], Number(match[2]), match[3] === "moves" ? { move: n } : { line: n });
      return step ? json(res, 200, step) : json(res, 404, { error: `no ${match[3] === "moves" ? "move" : "line"} ${n} in this game` });
    }
    if (m === "GET" && path === "/logs") return json(res, 200, await logs.list());
    if (m === "POST" && (match = path.match(/^\/logs\/([\w-]+)\/verify$/))) {
      // Replay every game of a stored log with the game as installed now (D-116).
      const v = await verifyStoredLog(table.games, logs, match[1]);
      return v ? json(res, 200, v) : json(res, 404, { error: "no such log" });
    }
    if (m === "GET" && (match = path.match(/^\/logs\/([\w-]+)\.zip$/))) {
      const buf = await logs.read(match[1]);
      if (!buf) return json(res, 404, { error: "no such log" });
      res.writeHead(200, { "content-type": "application/zip", "content-disposition": `attachment; filename="${match[1]}.zip"` });
      return res.end(buf);
    }
    json(res, 404, { error: "unknown endpoint" });
  };

  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://table");
    } catch {
      // A request target URL can't parse must answer 400, not throw: an unhandled rejection exits Node.
      return json(res, 400, { error: "bad request target" });
    }
    const path = url.pathname;
    try {
      // {status, version}: the version is stamped at build time (APP_VERSION) and reads "dev" outside a release build.
      if (path === "/health") return json(res, 200, { status: "ok", ...platformMeta() });
      // A phone that joins through the game service (D-405) gets its deck, a game's files and its seat check: no
      // board, no API, nothing else of the table.
      if (remoteOf(req)?.join && !JOIN_PATHS.test(path)) return json(res, 404, { error: "not found" });
      if (path.startsWith("/api/v1/")) return await api(req, res, path.slice("/api/v1".length), url.searchParams);
      if (path === "/") {
        res.writeHead(302, { location: boardAllowed(req) ? "/board/" : "/deck/" });
        return res.end();
      }
      let match: RegExpMatchArray | null;
      // A phone that scanned the QR code asks first whether there is a seat for it (D-129); only with the current code.
      if ((match = path.match(/^\/j\/([A-Za-z0-9]{4,32})\/seat$/))) {
        const bad = { error: "join code is invalid or expired (the table restarted, or a new code was made); scan the code the board shows now" };
        const via = remoteOf(req);
        if (via && !via.join) return json(res, 403, bad);
        // Through the game service (D-405): the QR code's key only; the 4 digits are for the table's own network.
        if (via && !serviceCode(via, match[1])) return json(res, 403, isCodeGuess(match[1]) ? { error: NOT_OVER_SERVICE } : bad);
        // Wrong codes count, and too many lock out (D-379): a 429 with the reason, which the phone shows.
        if (!via && !tryCode(req, match[1])) return json(res, 403, bad);
        // The page was just opened (its first look, not the look again while no seat is free): the board wakes, and the
        // phone's time zone counts (D-420).
        if (url.searchParams.get("opened") === "1") phoneAtTable(url.searchParams.get("tz"));
        if (table.isExchangeToken(match[1])) return json(res, 200, { free: true, message: null, exchange: true, ...(remoteOf(req) ? { local: table.config.publicUrl } : {}) }); // D-159
        // Played from the board (D-175): no phone joins at the table, said before a name is typed (D-397); the page looks
        // again by itself, so it can join once the setting is off.
        if (table.boardDeck) return json(res, 200, { free: false, message: table.joinRequestClosed(), boardDeck: true });
        const noSeat = table.noFreeSeat();
        // The name to start with (D-244). Through the service also the table's own address (D-405): a phone that
        // turns out to be on the table's network goes there directly.
        // `held`: no seat is free, but one waits for somebody, who gets it back with their name (D-172, D-222): the phone
        // takes the name all the same, and another name is refused with the reason.
        const held = !!noSeat && table.seatHeld();
        return json(res, 200, { free: !noSeat || held, message: held ? null : noSeat, ...(held ? { held } : {}), name: table.suggestedName(), ...(via ? { local: table.config.publicUrl } : {}) });
      }
      // Request to join (D-379): a phone without the code asks the board. Like the code screen, only at the table:
      // never over remote play, only from the table's own network.
      if (path === "/join-requests" || path.startsWith("/join-requests/")) {
        if (remoteOf(req) || !isPrivate(req)) return json(res, 403, { error: "asking to join works only on the table's own network" });
        const m = req.method;
        if (m === "GET" && path === "/join-requests/check") return json(res, 200, table.checkJoinRequest(url.searchParams.get("name") ?? undefined, address(req)));
        if (m === "POST" && path === "/join-requests") {
          const b = await readBody(req, 4096);
          const r = table.requestToJoin(b.name, address(req));
          phoneAtTable(b.timeZone); // the board asks "Let … join?": it wakes for it (D-420)
          return json(res, 201, r);
        }
        if ((match = path.match(/^\/join-requests\/([a-f0-9]{32})$/))) {
          if (m === "GET") return json(res, 200, table.joinRequestStatus(match[1]));
          if (m === "DELETE") return (table.cancelJoinRequest(match[1]), json(res, 200, { ok: true }));
        }
        return json(res, 404, { error: "not found" });
      }
      // A name to start with for the deck beside the board (D-245), as the seat check gives a phone; nothing more.
      if (path === "/suggested-name" && !remoteOf(req)) return json(res, 200, { name: table.suggestedName() });
      if ((match = path.match(/^\/j\/([A-Za-z0-9]{4,32})$/))) {
        res.writeHead(302, { location: `/deck/?t=${match[1].toUpperCase()}` });
        return res.end();
      }
      // The board's link for another screen (D-190): opened there, it remembers that browser and shows the board.
      if (path === "/board/screen") {
        if (remoteOf(req) || !isPrivate(req)) return json(res, 403, { error: "the board's link works only on the table's own network" });
        if (!keyOk(url.searchParams.get("key"))) return json(res, 403, { error: "this board link is not valid for this table" });
        res.writeHead(302, { location: "/board/#screen", "set-cookie": `${SCREEN_COOKIE}=${screenToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000` });
        return res.end();
      }
      if (path === "/qr.svg") {
        if (url.searchParams.get("screen") !== null) {
          if (!boardAllowed(req)) return json(res, 403, { error: "board only" });
          return await qrSvg(res, `${table.config.publicUrl}/board/screen?key=${encodeURIComponent(opts.tableKey)}`);
        }
        // ?exchange: the open exchange's code instead of the table's join code (D-159). A remote player's invite also
        // on a remote board with board control, which sees the link anyway (D-166); a seat's join code only here.
        const ex = table.state().exchange;
        if (url.searchParams.get("exchange") !== null && ex?.kind === "remote" && ex.url) {
          const r = remoteOf(req);
          if (r ? !table.remoteControlAllowed(r.session) : !boardAllowed(req)) return json(res, 403, { error: "board only" });
          return await qrSvg(res, ex.url);
        }
        if (!boardAllowed(req)) return json(res, 403, { error: "board only" });
        // ?local: the table's own address with the 4 digits, what the QR code of a table without the service holds;
        // a connected table's board shows it when its address is tapped (D-409); with &exchange the open exchange's.
        if (url.searchParams.get("local") !== null) return await qrSvg(res, url.searchParams.get("exchange") !== null && ex?.kind === "local" ? ex.url : table.currentJoin().url);
        // Through the game service on a table connected to it (D-405), else the table's own address.
        if (url.searchParams.get("exchange") !== null) return ex?.kind === "local" ? await qrSvg(res, table.exchangeQrLink() ?? ex.url) : json(res, 404, { error: "no exchange is open" });
        return await qrSvg(res, table.qrLink());
      }
      // Play from the board (D-175): the board and one player's deck side by side, only on the table PC itself.
      if (path === "/board/play.html") {
        if (!boardAllowed(req)) return json(res, 403, { error: "the board is only served on the table PC" });
        return await serveFile(req, res, "board/play.html", (s) => s.replace("__TABLE_KEY__", opts.tableKey));
      }
      if (path === "/board" || path === "/board/" || path === "/board/index.html") {
        // Remote players get the same board, without the key: their channel is their authorisation.
        if (remoteOf(req)) return await serveFile(req, res, "board/index.html", (s) => s.replace(`window.TABLE_KEY = "__TABLE_KEY__";`, `window.TABLE_KEY = ""; window.REMOTE_BOARD = true;`));
        if (!boardAllowed(req)) return json(res, 403, { error: "the board is only served on the table PC" });
        // The board page talks to the board control API; it gets the key only on the table PC itself.
        return await serveFile(req, res, "board/index.html", (s) => s.replace("__TABLE_KEY__", opts.tableKey));
      }
      if (path === "/deck" || path === "/deck/") return await serveFile(req, res, "deck/index.html");
      if (path.startsWith("/board/") || path.startsWith("/deck/") || path.startsWith("/shared/")) return await serveFile(req, res, path.slice(1));
      // Browsers ask for these at the root (Safari shows no SVG favicon, iOS looks for its home-screen icon): D-212.
      if (path === "/favicon.ico" || path === "/apple-touch-icon.png") return await serveFile(req, res, `shared${path}`);
      if ((match = path.match(/^\/games\/([a-z0-9-]+)\/((?:board|deck)\.(?:js|css)|how-to-play\.md|assets\/[\w./-]+)$/))) {
        // A game's own board and deck UI and its assets; rules and manifest are not served.
        const g = table.games.get(match[1]);
        if (!g || match[2].includes("..")) return json(res, 404, { error: "not found" });
        return await serveFile(req, res, match[2], undefined, g.dir);
      }
      json(res, 404, { error: "not found" });
    } catch (err) {
      if (err instanceof TableError) return json(res, err.status, { error: err.message, ...(err.code ? { code: err.code } : {}) });
      // A log from before the log change (D-355): listed and downloaded, never opened or replayed.
      if (err instanceof OldLogError) return json(res, 409, { error: err.message, code: err.code });
      console.error(err);
      json(res, 500, { error: "internal error" });
    }
  };
  const server = createServer(handler);

  // ---------- WebSocket ----------

  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });

  // A removed watcher's windows close (D-168); the host also ends their browser's connection.
  table.on("remote-evict", (session: string) => {
    for (const o of [...clients]) {
      if (o.session !== session) continue;
      send(o.ws, envelope("system", "removed", { reason: "removed", message: "you were removed from watching this table" }));
      o.ws.close(4010, "removed");
    }
  });
  /** Moves a client out because a newer window took its place (D-132, D-133): it is told so and closed. */
  const replaceClient = (o: Client, by?: IncomingMessage) => {
    // Where the board went (D-190): the table's own computer, or another screen on the network.
    // (`home: false`: the window told is itself on another screen, which never waits for a hand-back, D-538.)
    send(o.ws, envelope("system", "replaced", by ? { from: address(by), local: isLoopback(by), ...(o.screen ? { home: false } : {}) } : {}));
    o.ws.close(4009, "opened in another window");
    clients.delete(o);
    boardGone(o); // before its close event: the table's board is the new one already (D-357)
  };
  /** The table's own board connections. */
  const localBoards = () => [...clients].filter((o) => o.role === "board" && !o.remote);
  /** A local board connection went (closed or replaced): its exchange windows hold no more (D-352, D-357). */
  const boardGone = (o: Client) => {
    if (o.role === "board" && !o.remote && o.boardId) table.releaseHoldsOf(`local:${o.boardId}`);
  };
  /** What the table serves right now (D-133). */
  const connections = () => {
    const all = [...clients];
    return {
      boards: all.filter((c) => c.role === "board" && !c.remote).length,
      remoteBoards: all.filter((c) => c.role === "board" && c.remote).length,
      decks: all.filter((c) => c.role === "deck").length,
      limits: { boards: 1, remoteBoards: table.config.maxRemotePlayers, decks: MAX_DECKS },
    };
  };

  const onConnection = (ws: WebSocket, req: IncomingMessage) => {
    // A message that is no WebSocket frame, or a connection that breaks, ends that connection only (D-483).
    ws.on("error", () => {});
    const remoteCtx = remoteOf(req);
    const remote = !!remoteCtx;
    const client: Client = { ws, role: "pending", alive: true, remote };
    // A socket must say hello soon, and only a few may be waiting to (D-202): idle sockets cost memory and pings.
    if ([...clients].filter((o) => o.role === "pending").length >= MAX_PENDING) return void ws.close(1013, "too many connections");
    clients.add(client);
    const helloTimer = setTimeout(() => client.role === "pending" && ws.close(4008, "no hello"), HELLO_MS);
    // An intent costs a token; tokens come back at INTENT_RATE a second up to INTENT_BURST. Quiet intents (D-403) take
    // theirs from a bucket of their own.
    const intentAllowed = () => take((client.moves ??= { tokens: INTENT_BURST, at: Date.now() }), INTENT_BURST, INTENT_RATE);
    const quietAllowed = () => take((client.quiet ??= { tokens: QUIET_BURST, at: Date.now() }), QUIET_BURST, QUIET_RATE);
    /** A game intent may go now: a quiet one (D-403) from its own bucket, any other from the moves'. */
    const allowed = (name: unknown) => (table.isQuietIntent(name) ? quietAllowed() : intentAllowed());
    ws.on("pong", () => (client.alive = true));

    const reply = (type: string, payload: unknown, seq?: number) => send(ws, envelope("system", type, payload, seq === undefined ? {} : { seq }));
    /** After the welcome: the lobby state as this client sees it, and the running game. */
    const welcomeState = () => {
      const state = forClient(remote, table.state(), client.session);
      send(ws, envelope("lobby", "state", (client.role as Client["role"]) === "deck" ? forDeck(state) : state));
      if (table.inGame) sendGame([client], []);
    };
    /** One deck per player (D-133): this window replaces the player's older ones, which are told so. */
    const replaceOlderDecks = (playerId: string) =>
      [...clients].filter((o) => o !== client && o.role === "deck" && o.playerId === playerId).forEach((o) => replaceClient(o));

    ws.on("message", (raw) => {
      let msg: Envelope<any>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return reply("error", { message: "invalid JSON" });
      }
      // `null`, a number or a list parses too: only an object is a message (anyone on the network can send one).
      if (!msg || typeof msg !== "object" || Array.isArray(msg)) return reply("error", { message: "a message is a JSON object" });
      const c = client as any; // the hello turns it into a board or a deck
      try {
        if (msg.ch === "system" && msg.type === "hello") {
          // A connection is one board or one deck for good (D-489): a second hello counted a watcher twice.
          if (client.role !== "pending") throw new TableError(409, "this connection has said hello already");
          const p = msg.payload ?? {};
          if (p.role === "board") {
            if (remoteCtx?.join) throw new TableError(403, "a phone that joined with the board's QR code has no board"); // D-405
            if (!remote && !keyOk(p.key)) throw new TableError(401, "board needs the table key");
            const acceptBoard = () => {
              c.role = "board";
              if (!remote) table.setLocalBoard(true); // AI players pace themselves on it (D-141)
              // The table's own board learns its connection's id: it names it when it holds the game (D-357).
              if (!remote) c.boardId = randomUUID();
              // A board on another screen is told so: it offers to hand the board back (D-389).
              if (!remote) c.screen = isScreen(req);
              if (!remote) handedBack = false; // a local board has the table again
              if (!remote) boardGoneAt = 0;
              reply("welcome", { role: "board", remote, ...(remote ? {} : { board: c.boardId, ...(c.screen ? { screen: true } : {}) }) }, msg.seq);
              welcomeState();
            };
            if (remote) {
              // A board per remote player (D-133): the newest window of a remote session replaces its older one, and
              // the table serves no more remote boards than it has remote seats.
              c.session = remoteCtx!.session;
              const remoteBoards = [...clients].filter((o) => o !== client && o.role === "board" && o.remote);
              if (remoteBoards.filter((o) => o.session !== c.session).length >= table.config.maxRemotePlayers) throw new TableError(409, REMOTE_FULL, "remote-full");
              table.remoteBoardOpened(c.session, remoteCtx!.invite, p.name); // watchers are counted by their boards (D-168)
              c.counted = true;
              // Let in: only now the older window goes (D-489).
              remoteBoards.filter((o) => o.session === c.session).forEach((o) => replaceClient(o));
              return acceptBoard();
            }
            // One board window at the table PC (D-132). A second one is told where the table is and gets nothing; it
            // takes over only when asked (takeover), or when it is the same browser tab coming back (a reload, a
            // dropped connection), and the window it replaces is told so. A board that does not answer a ping within
            // 1.5 s is gone (a closed window, a dead connection) and does not count. Remote boards: any number.
            const tab = typeof p.tab === "string" ? p.tab.slice(0, 64) : "";
            c.tab = tab;
            const others = () => [...clients].filter((o) => o !== client && o.role === "board" && !o.remote && o.ws.readyState === o.ws.OPEN);
            const replace = () => {
              others().forEach((o) => replaceClient(o, req));
              acceptBoard();
            };
            const live = others();
            if (!live.length || p.takeover || (tab !== "" && live.every((o) => o.tab === tab))) return replace();
            const answered = new Set<unknown>();
            for (const o of live) {
              o.ws.once("pong", () => answered.add(o));
              o.ws.ping();
            }
            setTimeout(() => {
              if (ws.readyState !== ws.OPEN) return;
              // One that came meanwhile (a takeover) was not asked, and is there (D-489).
              const there = others().filter((o) => answered.has(o) || !live.includes(o));
              if (there.length) {
                const st = table.state();
                // On another screen (D-389): a window on the table's computer waits for it to be handed back.
                const screen = there.some((o) => o.screen);
                return reply("elsewhere", { phase: st.phase, game: st.game?.name ?? null, ...(screen ? { screen: true } : {}), ...(isScreen(req) ? { home: false } : {}) }, msg.seq);
              }
              for (const o of others()) (o.ws.terminate(), clients.delete(o));
              acceptBoard();
            }, 1500);
            return;
          } else if (p.sessionToken) {
            // Room first: a refused hello must not mark the player as back (they would be "connected" with no phone).
            assertDeckRoom(table.playerIdFor(String(p.sessionToken)));
            const info = table.resume(String(p.sessionToken));
            if (remoteCtx?.join) table.emit("join-session", remoteCtx.session, true); // its player's session: it stays (D-405)
            c.role = "deck";
            c.playerId = info.id;
            // One deck per player (D-133): the player's newest window replaces the older one, which is told so. This
            // window is the player's deck first, so the older one's close never counts the player as gone.
            replaceOlderDecks(info.id);
            reply("welcome", { role: "deck", playerId: info.id }, msg.seq);
          } else {
            assertDeckRoom();
            // The deck played from the board (D-175) proves itself with the table key instead of a join code.
            const fromBoard = !remoteCtx && p.boardKey !== undefined;
            if (fromBoard && !keyOk(p.boardKey)) throw new TableError(401, "the deck played from the board needs the table key");
            // A phone's code: a lock-out after wrong codes refuses it unseen, and a wrong one counts (D-379). The table
            // still says why a code is refused.
            if (!remoteCtx && !fromBoard) tryCode(req, String(p.joinToken ?? ""));
            // Through the game service with the board's QR code (D-405): its key, checked here and nowhere else, seats a
            // player at the table as the code does on the table's own network. Never the 4 digits.
            const viaService = !!remoteCtx?.join;
            if (viaService && !serviceCode(remoteCtx!, String(p.joinToken ?? "")))
              throw new TableError(403, isCodeGuess(String(p.joinToken ?? "")) ? NOT_OVER_SERVICE : "join code is invalid or expired (the table restarted, or a new code was made); scan the code the board shows now");
            const { playerId, sessionToken } = viaService
              ? table.join(String(p.joinToken), p.name)
              : remoteCtx
              ? table.joinRemote(p.name, remoteCtx.session, remoteCtx.invite)
              : fromBoard
                ? table.joinFromBoard(p.name)
                : table.join(String(p.joinToken ?? ""), p.name);
            c.role = "deck";
            c.playerId = playerId;
            // A phone at the table joined (not a remote player's invite, not the deck beside the board): D-420.
            if (!fromBoard && (viaService || !remoteCtx)) phoneAtTable(p.timeZone);
            // A remote player's newest window replaces their older ones too (D-133): one browser can't hold every slot.
            replaceOlderDecks(playerId);
            reply("welcome", { role: "deck", playerId, sessionToken }, msg.seq);
          }
          welcomeState();
          return;
        }
        if (c.role !== "deck" && c.role !== "board") throw new TableError(401, "say hello first");
        if (msg.ch === "system" && msg.type === "handback") {
          // A board on another screen hands the board back to the table's computer (D-389): only that screen (a local
          // board, not the table's computer, never over remote play). It is told whether a window there waits for it,
          // and closed; the waiting window takes the board over by itself.
          if (c.role !== "board" || remote || !c.screen) throw new TableError(403, "only a board on another screen hands the board back");
          const waiting = Date.now() - homeAsked < HOME_WAITS_MS;
          // Asked first (`sure: false`, D-538): with no window waiting there the board would show nowhere, so the
          // screen keeps it and asks its person; `sure` left out or true hands it back whatever waits.
          if (!waiting && (msg.payload as { sure?: unknown } | undefined)?.sure === false) return send(ws, envelope("system", "nobodyhome", {}, { seq: msg.seq }));
          handedBack = true;
          send(ws, envelope("system", "handedback", { waiting }, { seq: msg.seq }));
          ws.close(4011, "handed back to the table's computer");
          return;
        }
        if (c.role === "deck" && msg.ch === "system" && msg.type === "woke") {
          // A touch woke a phone resting with the board (D-443): the board wakes too, as on a phone opening the join
          // page (D-420). Only a person's phone at the table while the board rests; not a move, nothing else changes.
          if (table.phoneWakesBoard(c.playerId)) wakeBoards();
          return reply("ack", {}, msg.seq);
        }
        if (c.role === "deck" && msg.ch === "lobby" && msg.type === "rename") {
          // A player changes their own name (D-148).
          table.rename(c.playerId, msg.payload?.name);
          return reply("ack", {}, msg.seq);
        }
        if (c.role === "deck" && msg.ch === "lobby" && msg.type === "leave") {
          // A player leaves from their phone (D-158): the table, or the running game (the seat can go to an AI).
          reply("ack", {}, msg.seq);
          table.leave(c.playerId);
          return;
        }
        if (c.role === "deck" && msg.ch === "lobby" && msg.type === "ready") {
          table.setReady(c.playerId, !!msg.payload?.ready);
          return reply("ack", {}, msg.seq);
        }
        if (c.role === "board" && msg.ch === "game" && msg.type === "idle") {
          // The local board has shown game message `seq` (D-141); remote boards don't pace the game.
          if (!c.remote) table.boardIdle(Number(msg.payload?.seq));
          return;
        }
        if (c.role === "board" && msg.ch === "game" && msg.type === "intent") {
          if (!allowed(msg.payload?.name)) return reply("reject", { reason: "Too many moves at once" }, msg.seq);
          // A move made by touching the board (D-102): payload { playerId, name, payload }.
          const b = msg.payload ?? {};
          const r = table.boardIntent(b.playerId, { name: b.name, payload: b.payload }, remoteCtx ? remoteCtx.session : null);
          return r.ok ? reply("ack", {}, msg.seq) : reply("reject", { reason: r.reason }, msg.seq);
        }
        if (c.role === "deck" && msg.ch === "game" && msg.type === "gesture") {
          // A sling gesture (D-189): live and unlogged, from a phone (a card being dragged), passed to every board with
          // the player's seat. Not state: no answer, dropped when too fast or too big, or outside a game; only the
          // fields the sling uses reach the boards (cleanGesture, D-202).
          const now = Date.now();
          if (now - (c.lastGesture ?? 0) < 8) return;
          c.lastGesture = now;
          const seat = table.player(c.playerId)?.seat;
          if (seat === null || seat === undefined || table.phase !== "active") return;
          const gesture = cleanGesture(msg.payload);
          if (!gesture) return;
          const data = JSON.stringify(gesture);
          if (data.length > 512) return;
          const text = `{"v":1,"ch":"game","type":"gesture","payload":{"seat":${seat},"data":${data}}}`;
          for (const o of clients) if (o.role === "board") sendText(o.ws, text);
          return;
        }
        if (msg.ch === "store") {
          // A game's data on this table (D-302), for its board and its players' phones: the keys, one entry, or a
          // change. Only the table's own board and players with a seat change it; a remote board reads.
          const who = c.role === "deck" ? (c.playerId as string) : undefined;
          const p = msg.payload ?? {};
          if (msg.type === "keys") return reply("ack", table.storeKeys(who), msg.seq);
          if (msg.type === "get") return reply("ack", table.storeGet(p.key, who), msg.seq);
          if (msg.type === "set") {
            if (c.role === "board" && c.remote) throw new TableError(403, "a remote board does not change the game's data");
            if (!intentAllowed()) return reply("reject", { reason: "Too many changes at once" }, msg.seq);
            table.storeSet(p.key, p.value, who, client);
            return reply("ack", {}, msg.seq);
          }
        }
        if (c.role === "deck" && msg.ch === "game" && msg.type === "intent") {
          if (!allowed(msg.payload?.name)) return reply("reject", { reason: "Too many moves at once" }, msg.seq);
          const r = table.intent(c.playerId, msg.payload);
          return r.ok ? reply("ack", {}, msg.seq) : reply("reject", { reason: r.reason }, msg.seq);
        }
        throw new TableError(400, `unexpected ${msg.ch}.${msg.type}`);
      } catch (err) {
        const message = err instanceof TableError ? err.message : "internal error";
        if (!(err instanceof TableError)) console.error(err);
        reply("error", { message, status: err instanceof TableError ? err.status : 500, ...(err instanceof TableError && err.code ? { code: err.code } : {}) }, msg.seq);
        if (msg.type === "hello") ws.close(4003, closeReason(message));
      }
    });

    ws.on("close", () => {
      clearTimeout(helloTimer);
      const listed = clients.delete(client); // a replaced board was taken off the list already, its successor stays
      const c = client as Client;
      held.delete(c);
      boardGone(c);
      if (listed && c.role === "board" && !c.remote && !localBoards().length) {
        table.setLocalBoard(false);
        boardGoneAt = Date.now();
      }
      if (c.counted && c.session) table.remoteBoardClosed(c.session);
      if (c.role === "deck") {
        const id = c.playerId;
        const stillOpen = [...clients].some((o) => o.role === "deck" && o.playerId === id);
        if (!stillOpen) table.disconnected(id);
      }
    });
  };
  wss.on("connection", onConnection);

  const ping = setInterval(() => {
    for (const c of clients) {
      if (c.alive === false) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 10_000);

  return new Promise<{ port: number; close: () => Promise<void>; handler: typeof handler; attachSocket: typeof onConnection }>((resolve, reject) => {
    // A port in use (EADDRINUSE) fails the start, so main.ts can say so; the WebSocket server re-emits the same error.
    const failed = (e: Error) => reject(e);
    const echo = () => {};
    server.once("error", failed);
    wss.once("error", echo);
    server.listen(opts.port, opts.host ?? "0.0.0.0", () => {
      server.off("error", failed);
      wss.off("error", echo);
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : opts.port;
      resolve({
        port,
        // Used by remote.ts: requests and sockets that arrive over a WebRTC channel take the same paths.
        handler,
        attachSocket: onConnection,
        close: async () => {
          await table.flush();
          await new Promise<void>((r) => {
            clearInterval(ping);
            table.shutdown();
            for (const c of clients) c.ws.terminate();
            wss.close();
            server.closeAllConnections();
            server.close(() => r());
          });
        },
      });
    });
  });
}
