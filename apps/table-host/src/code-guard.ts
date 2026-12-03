// Wrong join codes (D-379): a local join code has 4 digits, 10 000 in all, so the table limits how many can be tried.
// Every wrong 4-digit code counts, from a phone's seat check (`/j/<code>/seat`) or its hello with a code. A phone (by
// its address) with too many is locked out for a while, and when the phones together try too many, every code check
// pauses (a guesser with many addresses). While locked, a code is not even compared, so the answer tells nothing.
// Request to join (no code) and phones already seated (their session) are not affected.

/**
 * - `perClient` wrong codes from one address within `windowMs` lock that address out for `lockMs`.
 * - `global` wrong codes from all addresses together within `windowMs` pause every code check for `lockMs`.
 * With the defaults one address tries at most 10 codes per 20 minutes (30 an hour: a 0.3 % chance of the right one),
 * all of them together at most 30 per 20 minutes (about 0.9 % an hour), and every start of the table makes a new code.
 */
export const CODE_GUESS_LIMITS = { perClient: 10, global: 30, windowMs: 10 * 60_000, lockMs: 10 * 60_000 };
export type CodeGuessLimits = typeof CODE_GUESS_LIMITS;

/** Addresses remembered at most; the oldest go first (anyone on the network can make up addresses with IPv6). */
const MAX_CLIENTS = 1000;

/** Only a code that could be right counts: 4 digits. Old 8-character codes and typing slips of another length don't. */
export const isCodeGuess = (code: string) => /^\d{4}$/.test(code);

export class CodeGuard {
  private wrongs = new Map<string, number[]>();
  private lockedUntil = new Map<string, number>();
  private all: number[] = [];
  private pausedUntil = 0;
  readonly limits: CodeGuessLimits;
  private now: () => number;

  constructor(limits: Partial<CodeGuessLimits> = {}, now: () => number = Date.now) {
    this.limits = { ...CODE_GUESS_LIMITS, ...limits };
    this.now = now;
  }

  /** Why `client` may not try a code now (the words its phone shows), or null. */
  locked(client: string): string | null {
    const now = this.now();
    const mins = (until: number) => Math.max(1, Math.ceil((until - now) / 60_000));
    const until = this.lockedUntil.get(client) ?? 0;
    if (until > now) return `Too many wrong codes from this phone. Try again in ${mins(until)} minute${mins(until) === 1 ? "" : "s"}, or ask the board with Request to join.`;
    if (until) this.lockedUntil.delete(client);
    if (this.pausedUntil > now)
      return `Too many wrong codes at this table. Codes work again in ${mins(this.pausedUntil)} minute${mins(this.pausedUntil) === 1 ? "" : "s"}; or ask the board with Request to join.`;
    return null;
  }

  /** `client` tried a wrong code. */
  wrong(client: string) {
    const now = this.now();
    const since = now - this.limits.windowMs;
    const mine = (this.wrongs.get(client) ?? []).filter((t) => t > since);
    mine.push(now);
    this.wrongs.delete(client); // re-inserted last: the map's order is the order of last use
    this.wrongs.set(client, mine);
    if (mine.length >= this.limits.perClient) {
      this.lockedUntil.set(client, now + this.limits.lockMs);
      this.wrongs.delete(client);
    }
    this.all = this.all.filter((t) => t > since);
    this.all.push(now);
    if (this.all.length >= this.limits.global) {
      this.pausedUntil = now + this.limits.lockMs;
      this.all = [];
      console.warn(`[table-host] ${this.limits.global} wrong join codes within ${Math.round(this.limits.windowMs / 60_000)} minutes: join codes pause for ${Math.round(this.limits.lockMs / 60_000)} minutes (D-379)`);
    }
    for (const m of [this.wrongs, this.lockedUntil]) while (m.size > MAX_CLIENTS) m.delete(m.keys().next().value!);
  }
}
