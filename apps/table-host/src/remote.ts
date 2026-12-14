// Remote play (phase 1c, D-020): a remote browser connects peer-to-peer to this table over a WebRTC
// data channel, brokered by the cloud. Everything it loads and every live update travels over that
// channel; the table stays the only game server. Frames on the channel (JSON text):
//
//   page → table  {k:"req", id, method, path, body?}              an HTTP request (board/deck files, API)
//   table → page  {k:"res", id, status, type, part, parts, b64}   the response, base64 in chunks
//   both ways     {k:"ws", sid, op:"open"|"msg"|"close", data?}   a virtual WebSocket (board or deck)
//   table → page  {k:"ping"}  and  page → table {k:"pong"}         liveness: a browser that vanishes
//                                                                  without closing is dropped
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { RTCPeerConnection, type RTCDataChannel } from "werift";
import type { IceServer } from "../../../packages/protocol/src/index.ts";
import type { RemoteContext } from "./server.ts";

const CHUNK = 16 * 1024; // base64 characters per frame, well under SCTP message limits
/** The largest WebSocket message a remote session may send, as for the table's own sockets. */
const MAX_MESSAGE = 64 * 1024;
const MAX_SESSIONS = 16;
/**
 * Phones that join through the game service (D-405) are counted apart, so they never take a remote player's
 * connection: a phone per seat (eight at most) and a few that are just arriving.
 */
const MAX_JOIN_SESSIONS = 12;
/**
 * Such a phone shows the table what it holds soon after its channel opens: the QR code's key (its seat check or its
 * hello) or its player's session. One that does not is dropped; a wrong key drops it at once (server.ts).
 */
const PROVE_MS = 45_000;
/** What a phone that joined through the service may ask for: its deck, a game's files, and the seat check of its key. */
const JOIN_PATHS = /^\/((deck|shared|games)(\/|$)|j\/[A-Za-z0-9]{4,32}\/seat$)/;
/** Requests one remote browser has handled at once (D-279); more wait their turn, up to MAX_QUEUED (a board's art). */
const MAX_REQUESTS = 8;
const MAX_QUEUED = 400;
const OPEN_TIMEOUT_MS = 30_000;

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<unknown>;
type Attach = (ws: any, req: IncomingMessage) => void;

/** Just enough of IncomingMessage for the server's handler (exported for the tests' remote requests). */
export function fakeRequest(method: string, path: string, body: string | undefined, remote: RemoteContext): IncomingMessage {
  const req = Readable.from(body ? [Buffer.from(body)] : []) as unknown as IncomingMessage & { gtRemote: RemoteContext };
  Object.assign(req, {
    method,
    url: path,
    headers: { "content-type": "application/json" },
    socket: { remoteAddress: `remote:${remote.session}` },
    gtRemote: remote,
  });
  return req;
}

/** Just enough of ServerResponse: collects status, content type and body. */
export function fakeResponse(done: (status: number, type: string, body: Buffer) => void): ServerResponse {
  let status = 200;
  let type = "application/octet-stream";
  return {
    writeHead(s: number, headers: Record<string, string> = {}) {
      status = s;
      type = headers["content-type"] ?? type;
      return this;
    },
    end(data?: string | Buffer) {
      done(status, type, data === undefined ? Buffer.alloc(0) : Buffer.isBuffer(data) ? data : Buffer.from(data));
    },
  } as unknown as ServerResponse;
}

/** A WebSocket look-alike over the data channel, handed to the server's normal socket handling. */
class ChannelSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  private readonly sid: number;
  private readonly out: (frame: object) => void;
  constructor(sid: number, out: (frame: object) => void) {
    super();
    this.sid = sid;
    this.out = out;
  }
  send(data: string) {
    if (this.readyState === 1) this.out({ k: "ws", sid: this.sid, op: "msg", data: String(data) });
  }
  close(code = 1000, reason = "") {
    if (this.readyState !== 1) return;
    this.out({ k: "ws", sid: this.sid, op: "close", code, reason });
    this.closed(code);
  }
  terminate() {
    this.close(1006);
  }
  ping() {
    setImmediate(() => this.emit("pong")); // liveness is the data channel's job
  }
  closed(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close", code);
  }
  receive(data: string) {
    if (this.readyState === 1) this.emit("message", Buffer.from(data));
  }
}

class Session {
  readonly sockets = new Map<number, ChannelSocket>();
  channel: RTCDataChannel | null = null;
  openTimer: NodeJS.Timeout | undefined;
  private pingTimer: NodeJS.Timeout | undefined;
  private lastSeen = Date.now();
  private requests = 0;
  private waiting: (() => void)[] = [];
  readonly id: string;
  readonly pc: RTCPeerConnection;
  /** sha256 of the invite this session came through (D-164), when the service says. */
  readonly invite: string | undefined;
  /** A phone that joins through the game service (D-405): a deck only, no board, a player at the table. */
  readonly join: boolean;
  /** Such a phone has shown the key or a player's session. */
  proven = false;
  proveTimer: NodeJS.Timeout | undefined;
  readonly since = Date.now();
  private readonly gw: RemoteGateway;
  constructor(id: string, pc: RTCPeerConnection, gw: RemoteGateway, invite?: string, join = false) {
    this.id = id;
    this.pc = pc;
    this.gw = gw;
    this.invite = invite;
    this.join = join;
  }

  send(frame: object) {
    if (this.channel?.readyState === "open") this.channel.send(JSON.stringify(frame));
  }

  /** Ping while the channel is open; drop the session when the page stops answering. */
  startLiveness() {
    this.lastSeen = Date.now();
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastSeen > this.gw.timeoutMs) return this.gw.drop(this.id, this);
      this.send({ k: "ping" });
    }, this.gw.pingMs);
    this.pingTimer.unref?.();
  }

  async onFrame(raw: string) {
    this.lastSeen = Date.now();
    let f: any;
    try {
      f = JSON.parse(raw);
    } catch {
      return;
    }
    if (f?.k === "pong") return;
    const ctx: RemoteContext = { session: this.id, invite: this.invite, ...(this.join ? { join: true } : {}) };
    if (f.k === "req" && typeof f.path === "string" && Number.isInteger(f.id)) {
      const method = String(f.method ?? "GET").toUpperCase();
      // Only the paths a remote board or deck needs; everything else stays on the table.
      // Plus /qr.svg, which the host answers for a remote board only with an open remote exchange's invite (D-166).
      const pathOnly = f.path.split("?")[0];
      if (this.join ? !JOIN_PATHS.test(pathOnly) : !/^\/((board|deck|shared|games|api\/v1)(\/|$)|qr\.svg(\?|$))/.test(f.path)) return this.reply(f.id, 404, "application/json", Buffer.from('{"error":"not found"}'));
      // Bounded like the sockets' intents (D-202): a page that floods requests must not stall the table (D-279).
      if (this.requests >= MAX_REQUESTS) {
        if (this.waiting.length >= MAX_QUEUED) return this.reply(f.id, 429, "application/json", Buffer.from('{"error":"too many requests at once"}'));
        await new Promise<void>((go) => this.waiting.push(go)); // a finished request hands its slot over
      } else this.requests++;
      await new Promise<void>((resolve) => {
        const res = fakeResponse((status, type, body) => {
          this.reply(f.id, status, type, body);
          resolve();
        });
        this.gw.handler(fakeRequest(method, f.path, typeof f.body === "string" ? f.body : undefined, ctx), res).catch(() => resolve());
      }).finally(() => {
        const next = this.waiting.shift();
        if (next) next();
        else this.requests--;
      });
    } else if (f.k === "ws" && Number.isInteger(f.sid)) {
      if (f.op === "open" && !this.sockets.has(f.sid) && this.sockets.size < 8) {
        const s = new ChannelSocket(f.sid, (fr) => this.send(fr));
        s.on("close", () => this.sockets.delete(f.sid));
        this.sockets.set(f.sid, s);
        this.gw.attach(s, fakeRequest("GET", "/ws", undefined, ctx));
        this.send({ k: "ws", sid: f.sid, op: "open" });
      } else if (f.op === "msg") {
        // The same limit as the table's own WebSockets (maxPayload, 64 KiB, D-202): a larger message is dropped.
        const data = String(f.data ?? "");
        if (data.length <= MAX_MESSAGE) this.sockets.get(f.sid)?.receive(data);
      }
      else if (f.op === "close") this.sockets.get(f.sid)?.closed(f.code ?? 1000);
    }
  }

  private reply(id: number, status: number, type: string, body: Buffer) {
    const b64 = body.toString("base64");
    const parts = Math.max(1, Math.ceil(b64.length / CHUNK));
    for (let i = 0; i < parts; i++) this.send({ k: "res", id, status, type, part: i, parts, b64: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
  }

  close() {
    clearTimeout(this.openTimer);
    clearTimeout(this.proveTimer);
    clearInterval(this.pingTimer);
    for (const s of this.sockets.values()) s.closed(1001);
    this.sockets.clear();
    try {
      this.pc.close();
    } catch {}
  }
}

export class RemoteGateway {
  private sessions = new Map<string, Session>();
  /** Liveness over the data channel (a closed laptop sends no goodbye). */
  pingMs = 5_000;
  timeoutMs = 20_000;
  readonly handler: Handler;
  readonly attach: Attach;

  constructor(handler: Handler, attach: Attach) {
    this.handler = handler;
    this.attach = attach;
  }

  get count() {
    return this.sessions.size;
  }

  /** How long a phone that joins through the service (D-405) has to show its key or session; shorter in tests. */
  proveMs = PROVE_MS;

  /** A phone that joined through the game service showed the QR code's key or a player's session (D-405): it stays. */
  proven(session: string) {
    const s = this.sessions.get(session);
    if (!s?.join) return;
    s.proven = true;
    clearTimeout(s.proveTimer);
  }

  /** The connections of one kind: remote players' and watchers' browsers, or phones that join through the service. */
  private ofKind(join: boolean) {
    return [...this.sessions.values()].filter((s) => s.join === join);
  }

  /** Answer a remote browser's offer (relayed by the cloud). Non-trickle ICE: the answer carries all candidates. */
  async answer(session: string, offerSdp: string, iceServers: IceServer[] = [], invite?: string, kind: "invite" | "join" = "invite"): Promise<string> {
    const join = kind === "join";
    const old = this.sessions.get(session);
    if (old) this.drop(session, old); // a reconnect replaces its own earlier connection
    if (join) {
      // Full of phones: the oldest that has shown nothing yet makes room; phones that are in stay (D-405).
      if (this.ofKind(true).length >= MAX_JOIN_SESSIONS) {
        const idle = this.ofKind(true).filter((x) => !x.proven).sort((a, b) => a.since - b.since)[0];
        if (!idle) throw new Error("too many phones are joining through the game service right now; try again in a moment");
        this.drop(idle.id, idle);
      }
    } else if (this.ofKind(false).length >= MAX_SESSIONS) throw new Error("too many remote connections");
    if (!/^m=application .*webrtc-datachannel/m.test(offerSdp)) throw new Error("the offer has no data channel");
    const pc = new RTCPeerConnection({ iceServers: iceServers as any });
    const s = new Session(session, pc, this, invite, join);
    this.sessions.set(session, s);
    try {
      pc.onDataChannel.subscribe((ch) => {
        if (s.channel) return; // one channel per connection
        s.channel = ch;
        clearTimeout(s.openTimer);
        s.startLiveness();
        if (s.join && !s.proven) {
          s.proveTimer = setTimeout(() => !s.proven && this.drop(session, s), this.proveMs);
          s.proveTimer.unref?.();
        }
        ch.onMessage.subscribe((m) => void s.onFrame(typeof m === "string" ? m : m.toString("utf8")).catch(() => {}));
        ch.stateChanged.subscribe((st) => st === "closed" && this.drop(session, s));
      });
      pc.connectionStateChange.subscribe((st) => (st === "failed" || st === "closed") && this.drop(session, s));
      await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await new Promise<void>((resolve) => {
        if (pc.iceGatheringState === "complete") return resolve();
        const t = setTimeout(resolve, 6000);
        pc.iceGatheringStateChange.subscribe((g) => g === "complete" && (clearTimeout(t), resolve()));
      });
      // An offer whose channel never opens (abandoned page, unreachable peer) must not hold a slot.
      s.openTimer = setTimeout(() => !s.channel && this.drop(session, s), OPEN_TIMEOUT_MS);
      s.openTimer.unref?.();
      return pc.localDescription!.sdp;
    } catch (err) {
      this.drop(session, s);
      throw err;
    }
  }

  drop(id: string, s: Session) {
    if (this.sessions.get(id) !== s) return;
    this.sessions.delete(id);
    s.close();
  }

  /** End one browser's connection (a removed watcher, D-168). */
  end(session: string) {
    const s = this.sessions.get(session);
    if (s) setTimeout(() => this.drop(session, s), 500); // the board's "removed" message goes first
  }

  close() {
    for (const s of this.sessions.values()) s.close();
    this.sessions.clear();
  }
}
