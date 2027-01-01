// Table → cloud link: enrollment with a pairing code or a pre-approved access code (D-113), heartbeat with platform
// metrics, retention setting sync, and log upload. Outbound HTTPS only.
import { mkdir, readFile } from "node:fs/promises";
import { writeWhole } from "./write-whole.ts";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import WebSocket from "ws";
import { TableError, type Table } from "./table.ts";
import type { LogStore } from "./logs.ts";
import type { RemoteGateway } from "./remote.ts";
import type { BundleRef, ExtraGames } from "./extra-games.ts";
import { normalizeAccessCode, type AccessCodeStatus } from "../../../packages/protocol/src/index.ts";

/** What the service says about a code it was shown. */
type ServiceCodeStatus = Exclude<AccessCodeStatus["status"], "waiting">;
const SERVICE_CODE_STATUSES: ServiceCodeStatus[] = ["accepted", "unknown", "expired", "revoked", "in-use"];

/** What the service sends with every approved hello and heartbeat. */
interface TableConfigMsg {
  logRetentionDays: number;
  /** Extra-game bundles this table gets (D-097); absent from services older than that. */
  gameBundles?: BundleRef[];
  /** Repositories (ids) whose games the service doesn't have right now (D-483): the table keeps what it has of them. */
  gameBundlesPending?: string[];
  /** The validity of the code that approved this table (D-112); absent from older services, null without a code. */
  accessCode?: { hint: string; expiresInMs: number | null } | null;
}

/**
 * Heartbeats (D-405). The table asks the service every HEARTBEAT_MS, and an answer must come within 10 s, as before.
 * One missed beat changes nothing (a hiccup, or the service restarting for a moment, must not pause a game or put a
 * warning on the board); when the next beat is missed too, the connection is lost. The first good beat brings it
 * back. So a lost connection shows after 15 to 50 s (at most: 15 s to the next beat, 10 s for it to time out, 15 s,
 * 10 s more), inside the minute Klaus set, and nothing was made faster for it: no flapping matters more than speed.
 */
const HEARTBEAT_MS = 15_000;
/** Beats missed in a row before the connection counts as lost. */
export const MISSED_BEATS = 2;

interface CloudLinkOptions {
  cloudUrl: string;
  dataDir: string;
  /** TABLE_CODE or --code at start: wins over a code typed on the board, which then can't change it. */
  accessCode?: string;
  pollMs?: number;
  heartbeatMs?: number;
  /** How often the connection for remote players is checked (30 s). */
  socketPingMs?: number;
}

export class CloudLink {
  private timer: NodeJS.Timeout | null = null;
  /** table.json: the table's identity, its token once approved, and an access code typed on the board (D-113). */
  private identity: { tableId: string; tableToken: string | null; accessCode?: string | null } = { tableId: "", tableToken: null };
  /** What the service last said about the current code; null until it has answered. */
  private codeStatus: ServiceCodeStatus | null = null;
  private ticking = false;
  private tickAgain = false;
  private stopped = false;
  private o: CloudLinkOptions;
  private table: Table;
  private logs: LogStore;

  constructor(table: Table, logs: LogStore, o: CloudLinkOptions) {
    this.table = table;
    this.logs = logs;
    this.o = o;
  }

  private get file() {
    return join(this.o.dataDir, "table.json");
  }

  async start() {
    await mkdir(this.o.dataDir, { recursive: true });
    try {
      this.identity = JSON.parse(await readFile(this.file, "utf8"));
    } catch {
      this.identity = { tableId: `t_${randomBytes(12).toString("hex")}`, tableToken: null };
      await this.save();
    }
    if (this.o.accessCode !== undefined && !normalizeAccessCode(this.o.accessCode)) {
      console.warn("[table-host] TABLE_CODE / --code is not an access code (8 characters from A–Z and 2–9, e.g. ABCD-EFGH); ignoring it");
      this.o.accessCode = undefined;
    }
    this.table.tableId = this.identity.tableId;
    // Logs go to the service from a queue on disk (D-116): now, and after every heartbeat until the service has them.
    this.table.on("logSaved", () => void this.flushUploads());
    // "New code" on the board (D-405): the service learns the new reference now, so the old QR code ends there at once.
    this.table.on("join-ref", () => this.identity.tableToken && this.table.cloud.status === "online" && void this.kick());
    await this.tick();
  }

  // ----- the access code (D-113) -----

  /** The code in use: the one given at start wins over one typed on the board. */
  get accessCode(): { code: string; source: "start" | "board" } | null {
    const start = normalizeAccessCode(this.o.accessCode);
    if (start) return { code: start, source: "start" };
    const board = normalizeAccessCode(this.identity.accessCode);
    return board ? { code: board, source: "board" } : null;
  }

  /** The code's validity as the service last reported it: on this table's clock, null = forever. */
  private codeExpiry: { hint: string; at: number | null } | undefined;

  private codeInfo(): AccessCodeStatus | null {
    const c = this.accessCode;
    if (!c) return null;
    const info: AccessCodeStatus = { hint: c.code.slice(0, 2), source: c.source, status: this.codeStatus ?? "waiting" };
    // Only for the code the service accepted from us (the hint must match, or it is about another code).
    if (info.status === "accepted" && this.codeExpiry && this.codeExpiry.hint === info.hint) info.expiresAt = this.codeExpiry.at;
    return info;
  }

  private noteValidity(v: TableConfigMsg["accessCode"]) {
    if (v === undefined) return; // an older service
    const next = v ? { hint: String(v.hint), at: v.expiresInMs === null ? null : Date.now() + Number(v.expiresInMs) } : undefined;
    const cur = this.codeExpiry;
    // The time left shrinks with every heartbeat: only an edit (or a first answer) counts as a change, so the lobby
    // state is not sent to every board every 15 seconds.
    const same = !next ? !cur : !!cur && cur.hint === next.hint && (cur.at === null ? next.at === null : next.at !== null && Math.abs(cur.at - next.at) < 60_000);
    if (!same) this.codeExpiry = next;
  }

  /**
   * Set or clear the code typed on the board. It is kept in table.json and presented at once: a table waiting for
   * approval is approved by a valid code; an approved table is linked to it (its repositories then follow the code).
   */
  async setAccessCode(v: unknown): Promise<AccessCodeStatus | null> {
    if (this.accessCode?.source === "start") throw new TableError(409, "this table's access code was given when it started (TABLE_CODE or --code)");
    const empty = v === null || v === undefined || v === "";
    const code = empty ? null : normalizeAccessCode(v);
    if (!empty && !code) throw new TableError(400, "an access code is 8 characters from A–Z and 2–9, like ABCD-EFGH");
    this.identity.accessCode = code;
    this.codeStatus = null;
    await this.save();
    this.publish(this.table.cloud.status === "pending" ? { status: "pending", pairingCode: this.table.cloud.pairingCode, removed: this.table.cloud.removed } : { status: this.table.cloud.status as "online" | "offline" | "revoked" });
    void this.kick();
    return this.codeInfo();
  }

  /** Note the service's answer about `code`, unless the board has changed the code in the meantime. */
  private noteCode(v: unknown, code: string) {
    if (this.accessCode?.code !== code) return;
    const st = (v as { status?: unknown } | undefined)?.status;
    if (SERVICE_CODE_STATUSES.includes(st as ServiceCodeStatus)) this.codeStatus = st as ServiceCodeStatus;
  }

  /** The table's cloud status as the board sees it, with the code's. */
  private publish(c: { status: "pending" | "online" | "offline" | "revoked"; pairingCode?: string; removed?: { days: number } }) {
    const { removed, ...rest } = c;
    this.logChange(this.table.cloud.status, c.status);
    this.table.setCloud({ ...rest, ...(removed ? { removed } : {}), code: this.codeInfo() });
  }

  /** Since when the table has been without the service (offline, revoked or pending after it was online), for the log. */
  private lostAt: number | null = null;
  /** Why the beats since the last good one failed (D-431), for the log line when the connection counts as lost. */
  private missReasons: string[] = [];

  /**
   * One line in the table's console for each change of the service status (D-431): never for every beat, and never
   * with a token, a code or an address. A single missed beat (the hiccup D-405 tolerates) gets a quiet line of its own
   * in `tickOnce`.
   */
  private logChange(from: string, to: string) {
    if (from === to) return;
    const away = this.lostAt === null ? "" : ` after ${duration(Date.now() - this.lostAt)} without it`;
    if (to === "online") {
      console.log(`[table-host] connected to the game service${away}`);
      this.lostAt = null;
      return;
    }
    if (from === "online") this.lostAt = Date.now();
    if (to === "offline") {
      const why = [...new Set(this.missReasons)].join("; ") || "no answer";
      const n = this.missed;
      console.warn(from === "online"
        ? `[table-host] lost the connection to the game service: ${n} heartbeat${n === 1 ? "" : "s"} missed (${why}); running games go on; new games, and phones joining or coming back from outside, wait until it returns`
        : `[table-host] can't reach the game service (${why}); trying again, new games wait for it`);
    } else if (to === "revoked") console.warn(`[table-host] the game service disconnected this table (revoked); running games go on, new games wait until an admin reconnects it in the console`);
    else if (to === "pending") console.log(`[table-host] waiting for an admin to approve this table at the game service (the board shows its pairing code)`);
  }

  /** Talk to the service now instead of at the next scheduled tick. */
  private async kick() {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    await this.tick();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.socketRetry) clearTimeout(this.socketRetry);
    this.socket?.close();
  }

  // ----- signaling socket for remote play (opened once the table is approved) -----

  gateway: RemoteGateway | null = null;
  /** Installs extra games (D-097); set by host.ts. */
  extras: ExtraGames | null = null;

  /** Download one extra-game bundle over the table's own authenticated link. */
  async downloadBundle(hash: string): Promise<Buffer> {
    const r = await fetch(`${this.o.cloudUrl}/api/tables/bundles/${hash}`, {
      headers: { authorization: `Bearer ${this.identity.tableToken}` },
      signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) throw new Error(`the service refused bundle ${hash.slice(0, 12)} (${r.status})`);
    return Buffer.from(await r.arrayBuffer());
  }
  private socket: WebSocket | null = null;
  private socketRetry: NodeJS.Timeout | null = null;

  private openSocket() {
    if (this.stopped || this.socket || !this.identity.tableToken || !this.gateway) return;
    const url = this.o.cloudUrl.replace(/^http/, "ws") + "/api/tables/ws";
    const ws = new WebSocket(url, { headers: { authorization: `Bearer ${this.identity.tableToken}` }, handshakeTimeout: 20_000 });
    this.socket = ws;
    ws.on("message", async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg?.type !== "offer" || !this.gateway) return;
      try {
        if (this.table.remoteBanned(String(msg.session))) throw new Error("you were removed from this table"); // D-168
        // A phone that joins through the service (D-405): only while this table lets phones in that way. What it may
        // do is the table's to decide (the QR code's key, server.ts); the service only brings the connection.
        const join = msg.join === true;
        if (join && this.table.joinRef === null) throw new Error("This table lets phones join on its own network only.");
        const sdp = await this.gateway.answer(String(msg.session), String(msg.sdp), msg.iceServers ?? [], !join && typeof msg.invite === "string" ? msg.invite : undefined, join ? "join" : "invite");
        ws.send(JSON.stringify({ type: "answer", session: msg.session, sdp }));
      } catch (err) {
        ws.send(JSON.stringify({ type: "error", session: msg.session, message: (err as Error).message }));
      }
    });
    // Keep proxies (ingress idle timeouts) from closing the socket between invites.
    // One that no longer answers (another network, a router that forgot it) is dropped and opened anew (D-489): it
    // looked open, and no remote player could join.
    let answered = true;
    ws.on("pong", () => (answered = true));
    const keepAlive = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (!answered) return ws.terminate();
      answered = false;
      ws.ping();
    }, this.o.socketPingMs ?? 30_000);
    keepAlive.unref();
    ws.on("error", () => {});
    ws.on("close", () => {
      clearInterval(keepAlive);
      if (this.socket === ws) this.socket = null;
      if (!this.stopped) {
        this.socketRetry = setTimeout(() => this.openSocket(), 3000);
        this.socketRetry.unref();
      }
    });
  }

  /** Ask the service for an invite to this table (8 characters, read out loud). */
  async createInvite(): Promise<{ token: string; url: string; expiresAt: string }> {
    const r = await this.req("POST", "/api/tables/invites", {});
    if (!r.ok) throw new Error(`the service refused the invite (${r.status})`);
    return (await r.json()) as { token: string; url: string; expiresAt: string };
  }

  private async save() {
    await writeWhole(this.file, JSON.stringify(this.identity, null, 2), 0o600);
  }

  private schedule(ms: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.tick(), ms);
    this.timer.unref();
  }

  private async req(method: string, path: string, body?: unknown) {
    return fetch(`${this.o.cloudUrl}${path}`, {
      method,
      headers: { "content-type": "application/json", ...(this.identity.tableToken ? { authorization: `Bearer ${this.identity.tableToken}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  }

  /** Beats missed in a row (D-405); the connection is lost at MISSED_BEATS. */
  private missed = 0;

  async tick() {
    // One conversation with the service at a time: a tick asked for while one runs follows it.
    if (this.ticking) return void (this.tickAgain = true);
    this.ticking = true;
    try {
      await this.tickOnce();
    } finally {
      this.ticking = false;
      if (this.tickAgain && !this.stopped) {
        this.tickAgain = false;
        if (this.timer) clearTimeout(this.timer);
        void this.tick();
      }
    }
  }

  private async tickOnce() {
    const code = this.accessCode?.code;
    try {
      if (!this.identity.tableToken) {
        const r = await this.req("POST", "/api/tables/hello", { tableId: this.identity.tableId, name: this.table.config.tableName, ...(code ? { accessCode: code } : {}) });
        const b = (await r.json()) as { status: string; pairingCode?: string; tableToken?: string; tokenIssued?: boolean; config?: TableConfigMsg; code?: unknown; removed?: { days?: unknown } };
        if (code) this.noteCode(b.code, code);
        if (r.status === 429) {
          this.publish({ status: "pending", pairingCode: this.table.cloud.pairingCode, removed: this.table.cloud.removed });
          return this.schedule(60_000); // too many wrong codes from this address: wait the minute out
        }
        if (b.status === "pending") {
          // Removed by the service after so many days without contact (D-353): the board says why it pairs again.
          const days = Number(b.removed?.days);
          this.publish({ status: "pending", pairingCode: b.pairingCode, ...(Number.isInteger(days) && days > 0 ? { removed: { days } } : {}) });
          return this.schedule(this.o.pollMs ?? 5000);
        }
        if (b.status === "revoked") {
          this.publish({ status: "revoked" });
          return this.schedule((this.o.pollMs ?? 5000) * 2); // an admin may reconnect it
        }
        if (b.tokenIssued) {
          // Approved, but the token this table once used is gone here: only Disconnect and Reconnect in the console help.
          this.publish({ status: "revoked" });
          return this.schedule((this.o.pollMs ?? 5000) * 2);
        }
        // An answer without a token (the service is full, or a proxy's error page) is a missed beat (D-483), never "revoked".
        if (!b.tableToken) throw new Error(`hello ${r.status}`);
        this.identity.tableToken = b.tableToken;
        await this.save();
        if (b.config) this.applyConfig(b.config);
      }
      // An approved table presents a code only until the service has accepted it (say, one typed on the board later).
      const present = code && this.codeStatus !== "accepted" ? { accessCode: code } : {};
      // The reference of the board's QR code (D-405), as its hash: the service finds this table by it and never
      // learns the key. Null: phones join on the table's own network only.
      const ref = this.table.joinRef;
      const join = ref === null ? null : { ref: createHash("sha256").update(ref).digest("hex") };
      // Its remote connections, direct or relayed, with their time and bytes, for the service's count of relay use
      // (D-407): numbers only. A service from before that ignores them.
      const conns = await this.gateway?.relayReport().catch(() => undefined);
      const relay = conns ? { relay: { conns } } : {};
      const r = await this.req("POST", "/api/tables/heartbeat", { metrics: this.table.metrics, phase: this.table.phase, presence: this.table.presence(), join, ...relay, ...present });
      if (r.status === 401) {
        // Revoked by an admin: forget the token and go back to pairing. Extra games go too: they were given to this
        // table while it was approved, and come back with the admin's ticks when it is approved again (D-097).
        this.identity.tableToken = null;
        void this.extras?.sync([]);
        await this.save();
        this.codeStatus = null; // ask again: the hello says what became of the code
        this.missed = 0;
        this.missReasons = [];
        this.table.setJoinService(""); // the QR code is the table's own address again (D-405)
        this.publish({ status: "revoked" });
        return this.schedule(this.o.pollMs ?? 5000);
      }
      // Any other answer than the service's own is a missed beat (a proxy's error page while the service restarts).
      if (!r.ok) throw new Error(`heartbeat ${r.status}`);
      const b = (await r.json()) as { config?: TableConfigMsg; code?: unknown; join?: { url?: unknown } | null; relay?: { done?: unknown } | null };
      this.gateway?.relayAck(b.relay?.done); // the ended connections the service has counted are not sent again
      if (b.config) this.applyConfig(b.config);
      if (code && "accessCode" in present) this.noteCode(b.code, code);
      this.missed = 0;
      this.missReasons = [];
      // The service took the reference (D-405): the board's QR code goes through it from now on. A service from
      // before that says nothing, and the QR code stays (or is again, D-408) the table's own address.
      if (ref !== null && ref === this.table.joinRef) this.table.setJoinService(typeof b.join?.url === "string" && /^https?:\/\//.test(b.join.url) ? b.join.url : "");
      this.publish({ status: "online" });
      this.openSocket();
      void this.flushUploads();
    } catch (err) {
      // One missed beat is a hiccup (D-405): the table stays as it is until the next beat is missed too. A table
      // that was not online has nothing to keep and says so at once.
      this.missed++;
      this.missReasons = [...this.missReasons, missReason(err)].slice(-MISSED_BEATS); // the beats that made it lost
      const online = this.table.cloud.status === "online";
      if (online && this.missed < MISSED_BEATS) console.log(`[table-host] missed a heartbeat to the game service (${this.missReasons.at(-1)}); still connected`);
      if (!online || this.missed >= MISSED_BEATS) this.publish({ status: "offline" });
    }
    this.schedule(this.o.heartbeatMs ?? HEARTBEAT_MS);
  }

  private applyConfig(c: TableConfigMsg) {
    this.noteValidity(c.accessCode);
    // Old services send no gameBundles: leave whatever is installed alone.
    if (Array.isArray(c.gameBundles)) void this.extras?.sync(c.gameBundles, Array.isArray(c.gameBundlesPending) ? c.gameBundlesPending : []);
    if (!Number.isInteger(c.logRetentionDays) || c.logRetentionDays === this.logs.retentionDays) return;
    const shorter = c.logRetentionDays < this.logs.retentionDays;
    this.logs.retentionDays = c.logRetentionDays;
    if (shorter) void this.logs.prune().catch(() => {}); // a shorter period applies now, not at the next restart
  }

  private flushing = false;
  private flushAgain = false;

  /**
   * Upload the queued logs, oldest first, one at a time. A log leaves the queue when the service has it, or when the
   * service can never take it (400, 409, 413); otherwise it stays for the next heartbeat (D-116).
   */
  async flushUploads() {
    if (this.flushing) return void (this.flushAgain = true);
    this.flushing = true;
    try {
      do {
        this.flushAgain = false;
        for (const id of await this.logs.pendingUploads()) {
          if (this.stopped || !this.identity.tableToken) return;
          const r = await this.upload(id);
          if (r === "retry") return;
        }
      } while (this.flushAgain);
    } finally {
      this.flushing = false;
    }
  }

  async upload(id: string): Promise<"done" | "retry"> {
    const data = await this.logs.read(id);
    if (!data) {
      await this.logs.uploaded(id); // gone (retention): nothing to send
      return "done";
    }
    const gameId = id.split("-").slice(1, -1).join("-").replace(/-sim$/, "");
    try {
      const r = await fetch(`${this.o.cloudUrl}/api/tables/logs/${id}?gameId=${encodeURIComponent(gameId)}&simulation=${id.includes("-sim-") ? 1 : 0}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${this.identity.tableToken}`, "content-type": "application/zip" },
        body: new Uint8Array(data),
        signal: AbortSignal.timeout(60_000),
      });
      await r.arrayBuffer().catch(() => {});
      if (r.ok) {
        await this.logs.uploaded(id);
        return "done";
      }
      if ([400, 409, 413].includes(r.status)) {
        console.warn(`[table-host] the service refused log ${id} (${r.status}); it stays on this table only`);
        await this.logs.uploaded(id);
        return "done";
      }
      return "retry"; // 401, 507 (storage full), 5xx: later
    } catch {
      return "retry"; // offline: the next heartbeat tries again
    }
  }
}

/**
 * Why a heartbeat failed, in a few words for the log (D-431): the service's status ("heartbeat 502"), no answer in
 * time, or the network's error code. Never the address or a header: only the error's name, code or short message.
 */
function missReason(err: unknown): string {
  const e = err as { name?: unknown; message?: unknown; cause?: { code?: unknown; message?: unknown } } | null;
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "no answer within 10 s";
  const code = typeof e?.cause?.code === "string" ? e.cause.code : "";
  const msg = String(e?.message ?? err).replace(/https?:\/\/\S+/g, "…").slice(0, 120);
  return code ? `${msg}: ${code}` : msg;
}

/** "45 s", "3 min 12 s", "2 h 5 min". */
function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`;
  const m = Math.floor(s / 60);
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}
