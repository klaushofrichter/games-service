// Game keys (D-362): released packages of the private game repositories, for people without GitHub access. An
// administrator issues a key in the console, for some or all private repositories on the service's list; the packages'
// starter (`game-table download-games`, or a normal start that knows the key) downloads the current bundles of those
// repositories from the service and installs them on its computer. A key only allows downloads: it connects no table to
// the service (access codes do that, D-113). A key always expires (one, three, six or twelve months; never forever),
// and games already downloaded keep working after it has. Only a hash of each key is kept (D-114); the key itself is
// shown once, when it is created.
import { createHash, randomBytes } from "node:crypto";

/** How long a key may download: calendar months (UTC). There is no "forever" (Klaus). */
export const KEY_MONTHS = [1, 3, 6, 12] as const;
export type KeyMonths = (typeof KEY_MONTHS)[number];
export const DEFAULT_KEY_MONTHS: KeyMonths = 1;

/**
 * Which private repositories a key reaches:
 *   all: every private repository on the service's list at the time of each request, also ones added after the key;
 *   repos: these repositories by GitHub name, `owner/name` in lower case, whatever branch the list has them at. By
 *   name, not by the console's short id: ids are made at each start and can change (two owners' repositories of the
 *   same name, one removed and added again), a name can't, so a key never comes to point at another repository
 *   (D-114 keeps table ticks and access codes by name for the same reason). Resolved to the current bundle at each
 *   request.
 * A key never reaches a public repository: those are on GitHub for everyone.
 */
export type KeyScope = { kind: "all" } | { kind: "repos"; repos: string[] };

export interface GameKey {
  id: string;
  /** Who it is for, as the admin wrote it ("Anna's table"). */
  name: string;
  /** The key's first characters ("gtk_AbC12"), so a person can tell keys apart in the console and in the service's log. */
  prefix: string;
  /** sha256 of the key, hex (hashKey). */
  hash: string;
  scope: KeyScope;
  months: KeyMonths;
  createdAt: number;
  createdBy: string;
  expiresAt: number;
  revokedAt: number | null;
  /** The last request the key was accepted for (the list or a bundle). */
  lastUsedAt: number | null;
  /** Bundles downloaded with it, counted per bundle. */
  downloads: number;
  /** The last few downloads, newest first: which repository, which commit, when (the console's tooltip). */
  recent: { at: number; repo: string; commit: string }[];
}

/** How many downloads a key's record remembers by name; `downloads` counts them all. */
export const RECENT_DOWNLOADS = 20;

/** The prefix every key starts with, so a key is recognisable in a file, a shell history or a chat. */
export const KEY_PREFIX = "gtk_";

/**
 * A new key: "gtk_" and 32 random bytes in base64url (43 characters, 256 bits). Letters, digits, "-" and "_": safe on
 * a command line in every shell without quotes, and in an environment variable.
 */
export const newGameKey = () => `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
export const newKeyId = () => `k_${randomBytes(6).toString("hex")}`;
/** What lists show of a key: "gtk_" and its first five characters. */
export const keyPrefix = (key: string) => key.slice(0, KEY_PREFIX.length + 5);

export const hashKey = (key: string) => createHash("sha256").update(`gametable-game-key:${key}`).digest("hex");

/** A presented key, trimmed; null when it can't be one (so a request with junk never reaches the lookup). */
export function normalizeKey(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const k = v.trim();
  return /^gtk_[A-Za-z0-9_-]{20,100}$/.test(k) ? k : null;
}

/** `months` calendar months from `from` (UTC), as access codes count a month (D-113). */
export function keyExpiry(months: KeyMonths, from = Date.now()): number {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.getTime();
}

export const keyExpired = (k: GameKey, now = Date.now()) => k.expiresAt <= now;

/** "active", "expired" or "revoked", for the console. */
export const keyState = (k: GameKey, now = Date.now()) => (k.revokedAt ? "revoked" : keyExpired(k, now) ? "expired" : "active");

/** Whether the key may download now. Refused for every reason alike: the caller answers each the same (401). */
export const keyUsable = (k: GameKey | undefined, now = Date.now()): k is GameKey => !!k && !k.revokedAt && !keyExpired(k, now);

/** Housekeeping: a key expired or revoked more than a year ago goes, as access codes do (D-113). */
export function keyStale(k: GameKey, now = Date.now()) {
  const ended = k.revokedAt ?? (keyExpired(k, now) ? k.expiresAt : null);
  return ended !== null && ended < now - 365 * 86400_000;
}

/** The validity from a request: 1, 3, 6 or 12 (months); absent means one month. Anything else is refused. */
export function parseMonths(v: unknown): KeyMonths {
  if (v === undefined || v === null || v === "") return DEFAULT_KEY_MONTHS;
  const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
  if (!KEY_MONTHS.includes(n as KeyMonths)) throw Object.assign(new Error(`months must be one of ${KEY_MONTHS.join(", ")} (there is no "forever")`), { status: 400 });
  return n as KeyMonths;
}

/** A scope from a request body; the caller checks that each repository is a private one on the list. */
export function parseKeyScope(v: unknown): KeyScope {
  const bad = () => Object.assign(new Error('scope must be {"kind":"all"} or {"kind":"repos","repos":["owner/name", …]} with at least one repository'), { status: 400 });
  if (!v || typeof v !== "object") throw bad();
  const s = v as { kind?: unknown; repos?: unknown };
  if (s.kind === "all") return { kind: "all" };
  if (s.kind !== "repos" || !Array.isArray(s.repos) || s.repos.some((r) => typeof r !== "string" || !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(r) || r.includes(".."))) throw bad();
  const repos = [...new Set((s.repos as string[]).map((r) => r.toLowerCase()))].sort();
  if (!repos.length) throw bad();
  return { kind: "repos", repos };
}

/** A name from a request: who the key is for. */
export const keyNameFrom = (v: unknown) => String(v ?? "").trim().slice(0, 80);
