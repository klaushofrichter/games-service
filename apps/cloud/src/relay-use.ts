// How much the relay is used (D-407). Remote connections (remote players, watchers, phones that joined with a
// board's QR code) go directly from a browser to its table, or through a TURN relay when that fails (D-209). The
// service sees neither: relayed traffic goes through Cloudflare. So each table counts its own connections and tells
// the service with its heartbeat: for every connection whether its path is direct or relayed, how long it has
// lasted, and the bytes it carried. The service adds them up by month, per table and over all tables. The bytes are
// the table's count of what it sent and received on a relayed path: an estimate, not Cloudflare's meter.
//
// A report is cumulative per connection, so the service counts only what is new since the last report it counted
// (`open`), and a report that is lost or sent twice changes nothing. What the service has counted of each open
// connection is stored with the totals in one transaction, so a restart of the service neither loses nor doubles
// counts. A table that restarts has new connections with new ids; the old ones are missing from its next report and
// end there. Everything a table supplies is a number, checked for its range (D-214's rule).

/** One month's totals. */
export interface RelayTotals {
  /** Connections the tables reported as established. */
  connections: number;
  /** Of them, those that used the relay at some time. */
  relayed: number;
  /** Connected time, and the part of it on a relayed path, in ms. */
  ms: number;
  relayMs: number;
  /** Bytes sent and received by the tables on direct paths and on relayed ones. */
  bytesDirect: number;
  bytesRelayed: number;
  /** Connection offers the service passed on to tables: counted by the service, also for tables that report nothing. */
  brokered: number;
}

/** The kinds of connection, as the numbers a table reports: a remote player (invite), a watcher, a phone with the board's QR code. */
export const RELAY_KINDS = ["player", "watcher", "phone"] as const;
export type RelayKind = (typeof RELAY_KINDS)[number];

/** What the service has counted of a connection that is open, as far as it knows. */
interface OpenConn {
  kind: number;
  /** On the service's clock: when it began (the first report's time less its duration) and the last report with it. */
  startedAt: number;
  lastSeen: number;
  relayed: boolean;
  ms: number;
  relayMs: number;
  direct: number;
  relayedBytes: number;
}

interface TableUse {
  months: Record<string, RelayTotals>;
  open: Record<string, OpenConn>;
  /** Ids of connections that ended and were counted, newest last: a report sent again is not counted again. */
  done: number[];
  /** The last heartbeat that carried a report; null for a table that never sent one (an older version). */
  reportedAt: number | null;
}

/** A connection that ended, for the console's short list. No names, no addresses. */
export interface RecentConn {
  tableId: string;
  kind: number;
  startedAt: number;
  endedAt: number;
  relayed: boolean;
  ms: number;
  relayMs: number;
  bytesDirect: number;
  bytesRelayed: number;
}

interface ServiceUse {
  months: Record<string, RelayTotals>;
  recent: RecentConn[];
}

/** Where the counts are kept: the service's store, records of kind "relay". */
export interface RelayStore {
  load(): { key: string; value: unknown }[];
  /** Writes and deletes in one transaction. */
  save(puts: { key: string; value: unknown }[], deletes: string[]): void;
}

/** Months kept besides the current one. */
export const RELAY_MONTHS = 12;
/** Ended connections kept for the console's list. */
export const RECENT_CONNECTIONS = 50;
/** Records one report may carry: a table has 28 connections at most (16 remote, 12 phones), and keeps 100 that ended. */
export const MAX_REPORT = 160;
/** New connections one table may report in a minute; more wait for a later report. */
export const MAX_NEW_PER_MINUTE = 60;
const DONE_MEMORY = 256;
const DAY = 86400_000;
/** The longest a connection may claim to have lasted, and the most bytes: beyond that the record is refused. */
const MAX_MS = 40 * DAY;
const MAX_BYTES = 1e13;
/** No connection carries more than this per second (1 Gbit/s); a record that claims more is refused. */
const MAX_BYTES_PER_S = 125e6;
/** Slack between the table's durations and the service's clock (a heartbeat's delay, a retry). */
const SLACK_MS = 120_000;

const zero = (): RelayTotals => ({ connections: 0, relayed: 0, ms: 0, relayMs: 0, bytesDirect: 0, bytesRelayed: 0, brokered: 0 });
const KEYS = Object.keys(zero()) as (keyof RelayTotals)[];

/** The month of a clock reading, UTC: "2026-12". */
export const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7);

/** The months kept at `now`, newest first. */
export function monthsBack(now: number, n = RELAY_MONTHS): string[] {
  const d = new Date(now);
  const out: string[] = [];
  for (let i = 0; i <= n; i++) out.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  return out;
}

const count = (v: unknown, max: number): number | null => (Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null);

/** A connection as a table reports it, checked; null when anything is out of range. */
export interface ConnReport {
  id: number;
  kind: number;
  ms: number;
  relayMs: number;
  direct: number;
  relayed: number;
  relay: boolean;
  /** How long ago it ended, in ms; undefined while it is open. */
  ended?: number;
}
export function parseConn(v: unknown): ConnReport | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const id = count(r.id, Number.MAX_SAFE_INTEGER);
  const kind = count(r.kind, RELAY_KINDS.length - 1);
  const ms = count(r.ms, MAX_MS);
  const relayMs = count(r.relayMs, MAX_MS);
  const direct = count(r.direct, MAX_BYTES);
  const relayed = count(r.relayed, MAX_BYTES);
  const relay = count(r.relay, 1);
  const ended = r.ended === undefined ? undefined : count(r.ended, MAX_MS);
  if (!id || kind === null || ms === null || relayMs === null || direct === null || relayed === null || relay === null || ended === null) return null;
  if (relayMs > ms) return null;
  // Relayed bytes or time without ever having used the relay contradict each other.
  if (!relay && (relayed > 0 || relayMs > 0)) return null;
  if (direct + relayed > ((ms + SLACK_MS) / 1000) * MAX_BYTES_PER_S) return null;
  return { id, kind, ms, relayMs, direct, relayed, relay: relay === 1, ...(ended === undefined ? {} : { ended }) };
}

const sane = (t: unknown): RelayTotals => {
  const out = zero();
  if (t && typeof t === "object") for (const k of KEYS) out[k] = count((t as Record<string, unknown>)[k], Number.MAX_SAFE_INTEGER) ?? 0;
  return out;
};
const saneMonths = (v: unknown): Record<string, RelayTotals> => {
  const out: Record<string, RelayTotals> = {};
  if (v && typeof v === "object") for (const [m, t] of Object.entries(v as Record<string, unknown>)) if (/^\d{4}-\d{2}$/.test(m)) out[m] = sane(t);
  return out;
};

export class RelayUse {
  private tables = new Map<string, TableUse>();
  private service: ServiceUse = { months: {}, recent: [] };
  /** Tables whose record changed since the last write; the service's own record goes with any of them. */
  private dirty = new Set<string>();
  private gone = new Set<string>();
  private serviceDirty = false;
  /** New connections per table in the running minute. */
  private fresh = new Map<string, { n: number; reset: number }>();
  /** Whether each table's last heartbeat since this start carried a report. */
  private reporting = new Map<string, boolean>();
  private readonly store: RelayStore;
  private readonly clock: () => number;

  constructor(store: RelayStore, clock: () => number = () => Date.now()) {
    this.store = store;
    this.clock = clock;
    for (const { key, value } of store.load()) {
      const v = (value ?? {}) as Record<string, unknown>;
      if (key === "service") {
        this.service = { months: saneMonths(v.months), recent: Array.isArray(v.recent) ? (v.recent as RecentConn[]).slice(-RECENT_CONNECTIONS) : [] };
      } else if (key.startsWith("t:")) {
        this.tables.set(key.slice(2), {
          months: saneMonths(v.months),
          open: v.open && typeof v.open === "object" ? (v.open as Record<string, OpenConn>) : {},
          done: Array.isArray(v.done) ? (v.done as number[]).slice(-DONE_MEMORY) : [],
          reportedAt: typeof v.reportedAt === "number" ? v.reportedAt : null,
        });
      }
    }
  }

  private table(id: string): TableUse {
    let t = this.tables.get(id);
    if (!t) this.tables.set(id, (t = { months: {}, open: {}, done: [], reportedAt: null }));
    this.gone.delete(id);
    return t;
  }

  /** Add to a table's month and to the service's. */
  private add(tableId: string, t: TableUse, now: number, delta: Partial<RelayTotals>) {
    const m = monthOf(now);
    for (const totals of [(t.months[m] ??= zero()), (this.service.months[m] ??= zero())]) for (const k of KEYS) totals[k] += delta[k] ?? 0;
    this.dirty.add(tableId);
    this.serviceDirty = true;
  }

  /** The service passed a connection offer on to this table. */
  brokered(tableId: string) {
    this.add(tableId, this.table(tableId), this.clock(), { brokered: 1 });
  }

  /** A heartbeat without a report: an older table. Nothing is counted; the console says so. */
  silent(tableId: string) {
    this.reporting.set(tableId, false);
  }

  private end(tableId: string, t: TableUse, id: string, c: OpenConn, endedAt: number) {
    delete t.open[id];
    t.done.push(Number(id));
    if (t.done.length > DONE_MEMORY) t.done.splice(0, t.done.length - DONE_MEMORY);
    this.service.recent.push({ tableId, kind: c.kind, startedAt: c.startedAt, endedAt, relayed: c.relayed, ms: c.ms, relayMs: c.relayMs, bytesDirect: c.direct, bytesRelayed: c.relayedBytes });
    if (this.service.recent.length > RECENT_CONNECTIONS) this.service.recent.splice(0, this.service.recent.length - RECENT_CONNECTIONS);
    this.dirty.add(tableId);
    this.serviceDirty = true;
  }

  /**
   * A table's report, from its heartbeat: `{ conns: [...] }`, every connection it has open and those that ended and
   * were not acknowledged yet. Returns the ids the table need not send again (ended and counted, or refused for
   * good). A report that is not one (no list, too long) changes nothing.
   */
  report(tableId: string, body: unknown): { done: number[] } {
    const now = this.clock();
    const list = (body as { conns?: unknown } | null)?.conns;
    if (!Array.isArray(list) || list.length > MAX_REPORT) return { done: [] };
    const t = this.table(tableId);
    this.reporting.set(tableId, true);
    // Written with the next change or the minute's write: it only says that this table's version reports.
    if (t.reportedAt === null) this.dirty.add(tableId);
    t.reportedAt = now;
    const done: number[] = [];
    const seen = new Set<string>();
    let wrote = false;
    for (const raw of list) {
      const r = parseConn(raw);
      if (!r) {
        // Refused for good: an ended one is acknowledged, so the table stops sending it.
        const id = (raw as { id?: unknown; ended?: unknown } | null)?.id;
        if (Number.isSafeInteger(id) && (raw as { ended?: unknown }).ended !== undefined) done.push(id as number);
        continue;
      }
      const key = String(r.id);
      if (seen.has(key)) continue;
      seen.add(key);
      if (t.done.includes(r.id)) {
        if (r.ended !== undefined) done.push(r.id); // counted already: the acknowledgement was lost
        continue;
      }
      let c = t.open[key];
      if (!c) {
        const f = this.fresh.get(tableId);
        if (!f || f.reset <= now) this.fresh.set(tableId, { n: 1, reset: now + 60_000 });
        else if (++f.n > MAX_NEW_PER_MINUTE) continue; // too many at once: this one waits for a later report
        c = t.open[key] = { kind: r.kind, startedAt: now - (r.ended ?? 0) - r.ms, lastSeen: now, relayed: false, ms: 0, relayMs: 0, direct: 0, relayedBytes: 0 };
        this.add(tableId, t, now, { connections: 1 });
        wrote = true;
      }
      // Only what is new counts, and no counter goes back. Time can't have passed faster than on the service's clock.
      const room = Math.max(0, now - c.startedAt + SLACK_MS - c.ms);
      const ms = Math.min(Math.max(0, r.ms - c.ms), room);
      const relayMs = Math.min(Math.max(0, r.relayMs - c.relayMs), ms + Math.max(0, c.ms - c.relayMs));
      const direct = Math.max(0, r.direct - c.direct);
      const relayedBytes = Math.max(0, r.relayed - c.relayedBytes);
      const first = r.relay && !c.relayed;
      if (ms || relayMs || direct || relayedBytes || first) this.add(tableId, t, now, { ms, relayMs, bytesDirect: direct, bytesRelayed: relayedBytes, relayed: first ? 1 : 0 });
      Object.assign(c, { kind: r.kind, lastSeen: now, relayed: c.relayed || r.relay, ms: c.ms + ms, relayMs: c.relayMs + relayMs, direct: c.direct + direct, relayedBytes: c.relayedBytes + relayedBytes });
      if (r.ended !== undefined) {
        this.end(tableId, t, key, c, now - r.ended);
        done.push(r.id);
        wrote = true;
      }
    }
    // Connections the service knows as open that the table no longer has: the table restarted (or dropped them
    // unsaid). They ended when they were last reported.
    for (const [id, c] of Object.entries(t.open)) {
      if (seen.has(id)) continue;
      this.end(tableId, t, id, c, c.lastSeen);
      wrote = true;
    }
    // A connection that began or ended is written now; time and bytes of open ones with the next write (a minute).
    if (wrote) this.flush();
    return { done };
  }

  /** A table's record goes with the table (D-353); the service's totals keep what it counted. */
  removeTable(tableId: string) {
    if (!this.tables.delete(tableId)) return;
    this.reporting.delete(tableId);
    this.fresh.delete(tableId);
    this.dirty.delete(tableId);
    this.gone.add(tableId);
    const kept = this.service.recent.filter((r) => r.tableId !== tableId);
    if (kept.length !== this.service.recent.length) this.service.recent = kept;
    this.serviceDirty = true;
    this.flush();
  }

  /** Months older than the ones kept go (the current one and twelve before it). */
  private prune(now: number) {
    const keep = new Set(monthsBack(now));
    const cut = (months: Record<string, RelayTotals>) => {
      let n = 0;
      for (const m of Object.keys(months)) if (!keep.has(m)) (delete months[m], n++);
      return n;
    };
    if (cut(this.service.months)) this.serviceDirty = true;
    for (const [id, t] of this.tables) if (cut(t.months)) this.dirty.add(id);
  }

  /** Write what changed, in one transaction. */
  flush() {
    this.prune(this.clock());
    if (!this.dirty.size && !this.gone.size && !this.serviceDirty) return;
    const puts = [...this.dirty].filter((id) => this.tables.has(id)).map((id) => ({ key: `t:${id}`, value: this.tables.get(id) as unknown }));
    if (this.serviceDirty) puts.push({ key: "service", value: this.service });
    this.store.save(puts, [...this.gone].map((id) => `t:${id}`));
    this.dirty.clear();
    this.gone.clear();
    this.serviceDirty = false;
  }

  /**
   * For the console: the months (newest first, the current one always), each table's, and the latest connections:
   * the open ones, then the last that ended. `names` are the tables the service knows now.
   */
  view(names: Map<string, string>) {
    const now = this.clock();
    const kept = monthsBack(now);
    const months = (all: Record<string, RelayTotals>) => kept.filter((m, i) => i === 0 || all[m]).map((m) => ({ month: m, ...(all[m] ?? zero()) }));
    const tables = [...new Set([...names.keys(), ...this.tables.keys()])].map((id) => {
      const t = this.tables.get(id);
      const said = this.reporting.get(id);
      return {
        tableId: id,
        name: names.get(id) ?? null,
        // true: its heartbeats carry reports. false: they don't (an older version). null: not heard of since this
        // start, and never reported before.
        reporting: said ?? (t?.reportedAt ? true : null),
        reportedAt: t?.reportedAt ?? null,
        open: t ? Object.keys(t.open).length : 0,
        months: months(t?.months ?? {}),
      };
    });
    const open = [...this.tables].flatMap(([tableId, t]) =>
      Object.values(t.open).map((c) => ({ tableId, kind: c.kind, startedAt: c.startedAt, endedAt: null as number | null, lastSeen: c.lastSeen, relayed: c.relayed, ms: c.ms, relayMs: c.relayMs, bytesDirect: c.direct, bytesRelayed: c.relayedBytes })),
    );
    const recent = [...open.sort((a, b) => b.startedAt - a.startedAt), ...[...this.service.recent].reverse().map((r) => ({ ...r, lastSeen: r.endedAt }))]
      .slice(0, RECENT_CONNECTIONS)
      .map((r) => ({ ...r, kind: RELAY_KINDS[r.kind] ?? "player", tableName: names.get(r.tableId) ?? null }));
    return { month: kept[0]!, months: months(this.service.months), tables, recent };
  }
}

/** RELAY_FREE_GB: the allowance the console sets the estimate beside, in GB (default 1000); checked at start. */
export const RELAY_FREE_GB = 1000;
export function relayFreeGbFromEnv(env: Record<string, string | undefined>): number {
  const v = env.RELAY_FREE_GB;
  if (v === undefined || v.trim() === "") return RELAY_FREE_GB;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw new Error(`RELAY_FREE_GB must be a number of gigabytes above 0 (it is ${v})`);
  return n;
}
