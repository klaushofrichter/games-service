// Tables age out of the service (D-353). A paired table (approved, or disconnected by an admin) that has not been in
// touch for TABLE_RETENTION_DAYS is removed; a pairing request nobody approved goes after PAIRING_REQUEST_DAYS. From
// TABLE_WARNING_DAYS before its removal the console says when it will go; a table that checks in again in the
// meantime is kept, because its lastSeen moves. Pure functions on a clock reading, so the pass is testable.

const DAY = 86400_000;

/** How long a paired table may go without contact (lastSeen) before it is removed. */
export const TABLE_RETENTION_DAYS = 180;
/** How long a pairing request may wait for approval. */
export const PAIRING_REQUEST_DAYS = 7;
/** How long before its removal the console marks a table. */
export const TABLE_WARNING_DAYS = 30;
/** How long a removed table is remembered, so that its board can say why it has to pair again. */
export const REMOVED_MEMORY_DAYS = 365;
/** How often the housekeeping pass runs (and once at start). */
export const HOUSEKEEPING_MS = DAY;

export interface TableRetention {
  /** Days without contact before a paired table is removed. */
  days: number;
  /** Days a pairing request waits before it is removed. */
  pendingDays: number;
  /** Days before removal from which the console warns. */
  warningDays: number;
}

export const DEFAULT_RETENTION: TableRetention = { days: TABLE_RETENTION_DAYS, pendingDays: PAIRING_REQUEST_DAYS, warningDays: TABLE_WARNING_DAYS };

/** The policy from TABLE_RETENTION_DAYS, PAIRING_REQUEST_DAYS and TABLE_WARNING_DAYS (whole days), else the defaults. */
export function retentionFromEnv(env: Record<string, string | undefined>): TableRetention {
  const days = (k: string, fallback: number) => {
    const v = env[k];
    if (v === undefined || v === "") return fallback;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 3650) throw new Error(`${k} must be a whole number of days, 1–3650 (it is ${v})`);
    return n;
  };
  const r = { days: days("TABLE_RETENTION_DAYS", TABLE_RETENTION_DAYS), pendingDays: days("PAIRING_REQUEST_DAYS", PAIRING_REQUEST_DAYS), warningDays: days("TABLE_WARNING_DAYS", TABLE_WARNING_DAYS) };
  if (r.warningDays >= r.days) throw new Error(`TABLE_WARNING_DAYS (${r.warningDays}) must be less than TABLE_RETENTION_DAYS (${r.days})`);
  return r;
}

/** How long game logs are kept, the default when LOG_RETENTION_DAYS is unset (the console can change it). */
export const LOG_RETENTION_DAYS = 90;

/**
 * The service's numbers from its environment, checked at start (D-357): LOG_RETENTION_DAYS as the console checks it
 * (whole days, 1–3650; an empty value is unset, never 0, which pruned every log), GAME_REPO_FETCH_MS a whole number of
 * milliseconds, 1000–600000 (unset: the download's default). A wrong value throws: the service refuses to start.
 */
export function serviceNumbersFromEnv(env: Record<string, string | undefined>): { logRetentionDays: number; gameRepoFetchMs?: number } {
  const whole = (k: string, min: number, max: number, unit: string) => {
    const v = env[k];
    if (v === undefined || v.trim() === "") return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${k} must be a whole number of ${unit}, ${min}–${max} (it is ${v})`);
    return n;
  };
  const fetchMs = whole("GAME_REPO_FETCH_MS", 1000, 600_000, "milliseconds");
  return { logRetentionDays: whole("LOG_RETENTION_DAYS", 1, 3650, "days") ?? LOG_RETENTION_DAYS, ...(fetchMs === undefined ? {} : { gameRepoFetchMs: fetchMs }) };
}

/** What the pass needs of a table. */
export interface AgingTable {
  status: "pending" | "approved" | "revoked";
  /** The last heartbeat; null if the table was approved and never came back. */
  lastSeen: number | null;
  /** Its first hello. */
  createdAt: number;
}

/** The last contact the policy counts: the last heartbeat, or the first hello for a table never seen since. */
export const lastContact = (t: AgingTable) => t.lastSeen ?? t.createdAt;

/** When the table is removed, on the service's clock. A pairing request counts from its first hello. */
export function removalAt(t: AgingTable, p: TableRetention = DEFAULT_RETENTION) {
  return t.status === "pending" ? t.createdAt + p.pendingDays * DAY : lastContact(t) + p.days * DAY;
}

/** "keep", "warn" (within the warning window: the console shows the date) or "remove". Pairing requests are never warned about. */
export function fate(t: AgingTable, now: number, p: TableRetention = DEFAULT_RETENTION): "keep" | "warn" | "remove" {
  const at = removalAt(t, p);
  if (at <= now) return "remove";
  return t.status !== "pending" && at - p.warningDays * DAY <= now ? "warn" : "keep";
}

/** The console's line about the policy. */
export const policyLine = (p: TableRetention) =>
  `A table that has not been in touch with the service for ${p.days} days is removed; its game logs stay. A pairing request nobody approves is removed after ${p.pendingDays} days. From ${p.warningDays} days before, the table's row says when.`;
