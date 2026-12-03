// Request to join (D-379): a phone at the table without the code asks the board, and the board answers Yes or No.
// This module keeps the requests, one asked at a time, the others waiting behind it, with the per-phone limits; the
// table decides whether one may be made at all (the lobby, a free seat, the name) and seats the player on Yes.
import { randomBytes } from "node:crypto";

/**
 * - `ttlMs`: a request ends unanswered this long after it was made.
 * - `queue`: requests waiting at once, the one asked included; more are refused until one ends.
 * - `minGapMs`, `perMinute`: one phone (by its address) asks at most once in `minGapMs` and `perMinute` times a minute.
 * - `keepMs`: an answered or ended request is kept this long for its phone to read the answer.
 */
export const JOIN_REQUEST_LIMITS = { ttlMs: 120_000, queue: 5, minGapMs: 10_000, perMinute: 4, keepMs: 60_000 };

/** waiting (behind another) → asking (on the board) → accepted, declined, expired, ended (no longer possible), cancelled. */
export type JoinRequestStatus = "waiting" | "asking" | "seating" | "accepted" | "declined" | "expired" | "ended" | "cancelled";

export interface JoinRequest {
  /** What the board answers with (in the lobby state). */
  id: string;
  /** What the phone asks with: only it knows this, and it carries the session on Yes. */
  secret: string;
  name: string;
  client: string;
  at: number;
  expiresAt: number;
  status: JoinRequestStatus;
  message?: string;
  sessionToken?: string;
  doneAt?: number;
}

/** What the phone hears about its request. */
export type JoinRequestAnswer =
  | { status: "waiting"; position: number; expiresAt: number; name: string }
  | { status: "accepted"; sessionToken: string; name: string }
  | { status: "declined" | "expired" | "ended" | "cancelled"; message: string };

export class JoinRequests {
  private list: JoinRequest[] = [];
  /** When each phone (address) made its requests in the last minute. */
  private sent = new Map<string, number[]>();
  private timer: NodeJS.Timeout | null = null;
  readonly limits: typeof JOIN_REQUEST_LIMITS;
  private onChange: () => void;
  private now: () => number;

  constructor(onChange: () => void, limits: Partial<typeof JOIN_REQUEST_LIMITS> = {}, now: () => number = Date.now) {
    this.onChange = onChange;
    this.limits = { ...JOIN_REQUEST_LIMITS, ...limits };
    this.now = now;
  }

  /** The requests still waiting for an answer, oldest first: the first is the one the board asks. */
  pending() {
    return this.list.filter((r) => r.status === "waiting" || r.status === "asking");
  }

  /** The request the board shows, with how many wait behind it; null when none. */
  boardView() {
    const p = this.pending();
    return p.length ? { id: p[0].id, name: p[0].name, expiresAt: p[0].expiresAt, waiting: p.length - 1 } : null;
  }

  /** Why `client` may not ask now (the per-phone limits, a full queue), or null. */
  refusal(client: string): string | null {
    const now = this.now();
    const times = (this.sent.get(client) ?? []).filter((t) => t > now - 60_000);
    if (times.length && now - times[times.length - 1] < this.limits.minGapMs) return "Wait a few seconds before asking again.";
    if (times.length >= this.limits.perMinute) return "This phone asked several times already; wait a minute.";
    const waiting = this.pending().filter((r) => r.client !== client).length;
    if (waiting >= this.limits.queue) return "Several people are asking to join already; try again in a moment.";
    return null;
  }

  /**
   * A new request (the caller checked the lobby and the name, and `refusal`). A phone has one request at a time: its
   * earlier one still waiting is cancelled.
   */
  add(name: string, client: string): JoinRequest {
    const now = this.now();
    this.sent.set(client, [...(this.sent.get(client) ?? []).filter((t) => t > now - 60_000), now]);
    for (const r of this.pending()) if (r.client === client) this.finish(r, "cancelled", "You asked again.");
    const r: JoinRequest = { id: randomBytes(8).toString("hex"), secret: randomBytes(16).toString("hex"), name, client, at: now, expiresAt: now + this.limits.ttlMs, status: "waiting" };
    this.list.push(r);
    this.order();
    this.schedule();
    return r;
  }

  bySecret(secret: string) {
    this.sweep();
    return this.list.find((r) => r.secret === secret);
  }

  byId(id: string) {
    this.sweep();
    return this.list.find((r) => r.id === id);
  }

  /** What the phone with `secret` hears; null for a request the table does not know (any more). */
  answer(secret: string): JoinRequestAnswer | null {
    const r = this.bySecret(secret);
    if (!r) return null;
    if (r.status === "waiting" || r.status === "asking" || r.status === "seating")
      return { status: "waiting", position: Math.max(0, this.pending().indexOf(r)), expiresAt: r.expiresAt, name: r.name };
    if (r.status === "accepted") return { status: "accepted", sessionToken: r.sessionToken!, name: r.name };
    return { status: r.status, message: r.message ?? "" };
  }

  /** Is `key` (a name key) the name of a request still waiting? */
  nameAsked(matches: (name: string) => boolean, exceptClient?: string) {
    return this.pending().some((r) => r.client !== exceptClient && matches(r.name));
  }

  /** `r` ends with `status` and what its phone is told. Not announced: the caller says the table changed. */
  finish(r: JoinRequest, status: JoinRequestStatus, message?: string, sessionToken?: string) {
    r.status = status;
    r.message = message;
    if (sessionToken) r.sessionToken = sessionToken;
    if (status !== "seating") r.doneAt = this.now();
    this.order();
  }

  /** Every waiting request ends (the lobby closed, the seats filled): returns whether any did. */
  endAll(message: string) {
    const p = this.pending();
    for (const r of p) this.finish(r, "ended", message);
    return p.length > 0;
  }

  close() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** The oldest waiting request is the one the board asks. */
  private order() {
    const p = this.pending();
    p.forEach((r, i) => (r.status = i === 0 ? "asking" : "waiting"));
  }

  /** Requests past their time end; answered ones are forgotten after `keepMs`. Returns whether a waiting one ended. */
  private sweep() {
    const now = this.now();
    let ended = false;
    for (const r of this.pending()) {
      if (r.expiresAt > now) continue;
      this.finish(r, "expired", "Nobody answered on the board in time.");
      ended = true;
    }
    this.list = this.list.filter((r) => r.doneAt === undefined || r.doneAt > now - this.limits.keepMs);
    for (const [k, times] of this.sent) if (!times.some((t) => t > now - 60_000)) this.sent.delete(k);
    return ended;
  }

  /** A timer for the next request to run out, so the board and the phone hear of it. */
  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const next = Math.min(...this.pending().map((r) => r.expiresAt));
    if (!Number.isFinite(next)) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.sweep()) this.onChange();
      this.schedule();
    }, Math.max(10, next - this.now() + 5));
    this.timer.unref();
  }
}
