// The time zone from the phones (D-420): a phone that opens the join page or joins says its time zone (an IANA name,
// `Intl.DateTimeFormat().resolvedOptions().timeZone`), the only thing the table takes from it. The table host never
// changes the computer's own time zone: where the start gives a page of this computer for it (TABLE_TIME_ZONE_URL, the
// USB stick's computer page), the zone is handed to that page, which decides (the first phone's zone, unless one was
// chosen there by hand) and says which zone the computer uses, for the board's clock. Without one (an installed table:
// the time zone is the computer's own business) a reported zone is only written to the table's log.

/** The areas of IANA zone names (tzdata's first part), for names this Node.js knows only as aliases (Asia/Kolkata). */
const AREAS = /^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//;
const KNOWN = new Set([...Intl.supportedValuesOf("timeZone"), "UTC", "Etc/UTC", "GMT", "Etc/GMT"]);

/**
 * A reported time zone as an IANA name, or null: a string of at most 64 characters in the names' own letters, that
 * this Node.js knows (its list, or an alias in one of tzdata's areas that it accepts). Nothing else from a phone counts.
 */
export function validTimeZone(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 64 || !/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/.test(x)) return null;
  if (KNOWN.has(x)) return x;
  if (!AREAS.test(x)) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: x });
    return x;
  } catch {
    return null;
  }
}

/** Where the computer's zone came from, as its page says: a phone at the table, chosen there by hand, or not set. */
export type TimeZoneSource = "phone" | "manual" | "none";
export interface ComputerTimeZone {
  name: string;
  source: TimeZoneSource;
}

/**
 * TABLE_TIME_ZONE_URL as an address, or undefined: like TABLE_COMPUTER_PAGE (D-414), only a page on this computer
 * (http on localhost or 127.0.0.1), so a phone's zone never leaves the computer.
 */
export function timeZoneUrlOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return localPage("TABLE_TIME_ZONE_URL", url, "http://127.0.0.1:PORT/…");
}

/** `url` as the address of a page on this computer; else an Error that names the variable it came from. */
export function localPage(name: string, url: string, example: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`${name} is not an address: ${url}`);
  }
  if (u.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(u.hostname) || u.username || u.password) throw new Error(`${name} must be a page on this computer (${example}), not ${url}`);
  return u.toString();
}

/** The page's answer ({ timeZone, source }) as a ComputerTimeZone, or null. */
export function computerTimeZoneOf(v: unknown): ComputerTimeZone | null {
  const o = v as { timeZone?: unknown; source?: unknown } | null;
  const name = validTimeZone(o?.timeZone);
  const source = o?.source === "phone" || o?.source === "manual" ? o.source : "none";
  return name ? { name, source } : null;
}

export interface PhoneTimeZonesOptions {
  /** TABLE_TIME_ZONE_URL: the computer's page that takes a phone's zone and says the computer's. */
  url?: string;
  /** The computer's zone changed (or is known for the first time): the board's clock follows it. */
  onZone?: (z: ComputerTimeZone | null) => void;
  log?: (line: string) => void;
  /** How often the page is asked for the computer's zone (it can be chosen there by hand). */
  pollMs?: number;
  fetch?: typeof fetch;
}

/**
 * The phones' time zones at this table. `report(zone)` takes what a phone said: with a page of this computer it is
 * passed on (only zones not passed on before, so a busy table doesn't ask the page each time); without one it is
 * written to the log, once per zone. It never touches the computer's own time zone.
 */
export class PhoneTimeZones {
  private readonly o: PhoneTimeZonesOptions;
  private readonly told = new Set<string>();
  private readonly unsent = new Set<string>();
  private current: ComputerTimeZone | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(o: PhoneTimeZonesOptions = {}) {
    this.o = o;
  }

  /** The computer's zone as its page said last (null without a page, or before it answered). */
  get zone() {
    return this.current;
  }

  /** Ask the page now and then; without a page nothing runs. */
  start() {
    if (!this.o.url || this.timer) return;
    void this.ask();
    this.timer = setInterval(() => void this.ask(), this.o.pollMs ?? 30_000);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** A phone at the table said its time zone (anything; only a valid name counts). Resolves once it is handled. */
  report(reported: unknown): Promise<void> {
    const zone = validTimeZone(reported);
    if (!zone || this.told.has(zone) || this.told.size >= 64) return Promise.resolve();
    this.told.add(zone);
    if (!this.o.url) {
      this.o.log?.(`[table-host] a phone at the table uses the time zone ${zone}; this computer's own time zone is ${Intl.DateTimeFormat().resolvedOptions().timeZone} (the table doesn't change it)`);
      return Promise.resolve();
    }
    // One at a time, in order: the page decides (the first phone's zone wins there).
    const p = this.queue.then(() => this.call("POST", { timeZone: zone })).then(
      () => void this.unsent.delete(zone),
      () => void this.unsent.add(zone), // the page didn't take it: again with the next question (D-490)
    );
    this.queue = p.catch(() => {});
    return p.then(() => {}, () => {});
  }

  private async ask() {
    await this.call("GET").catch(() => {});
    for (const zone of [...this.unsent]) {
      this.unsent.delete(zone);
      this.told.delete(zone);
      await this.report(zone);
    }
  }

  private async call(method: "GET" | "POST", body?: unknown) {
    const f = this.o.fetch ?? fetch;
    const url = method === "POST" ? new URL("report", this.o.url!.endsWith("/") ? this.o.url : this.o.url + "/").toString() : this.o.url!;
    const r = await f(url, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`time zone page: ${r.status}`);
    this.set(computerTimeZoneOf(await r.json()));
  }

  private set(z: ComputerTimeZone | null) {
    if (z?.name === this.current?.name && z?.source === this.current?.source) return;
    this.current = z;
    if (z) this.o.log?.(`[table-host] this computer's time zone: ${z.name} (${z.source === "phone" ? "from a phone at the table" : z.source === "manual" ? "chosen on the computer's page" : "not set"})`);
    this.o.onZone?.(z);
  }
}
