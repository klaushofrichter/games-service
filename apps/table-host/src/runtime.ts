// Runs one game: owns its state, RNG, timers and log. Every input that can change state is logged,
// so `replay()` reproduces the game exactly from the log.
import { createHash } from "node:crypto";
import {
  createRng,
  isReject,
  type GameContext,
  type GameDefinition,
  type GameEvent,
  type Intent,
  type SeatInfo,
  type StepResult,
} from "../../../packages/sdk/src/index.ts";
import { randomContext } from "./random-context.ts";
import { isCurrentLogFormat, LOG_FORMAT, OLD_LOG_NOTE, type GameSummary, type Manifest } from "../../../packages/protocol/src/index.ts";

export type LogRecord =
  // `logFormat` (D-355): the log's format, LOG_FORMAT; logs without it are from before the log change and never replayed.
  | { t: "start"; logFormat: number; at: number; gameId: string; version: string; seed: number; settings: Record<string, unknown>; seats: SeatInfo[]; aiOptions: Record<number, Record<string, unknown>>; simulation: boolean }
  // Inputs carry `gt`, the game time the rules saw as ctx.now() (D-126); replay hands it back. `quiet`: an intent the
  // manifest lists in `quietIntents`, not a move (D-403): replayed like any intent, left out of the moves and their times.
  | { t: "intent"; at: number; gt: number; seat: number; by: "human" | "ai" | "board"; intent: Intent; accepted: boolean; reason?: string; events?: GameEvent[]; ai?: AiMoveMeta; error?: LoggedError; quiet?: true }
  | { t: "timer"; at: number; gt: number; id: string; early?: boolean; events?: GameEvent[]; error?: LoggedError }
  | { t: "seatJoined"; at: number; gt: number; seat: SeatInfo; aiOptions?: Record<string, unknown>; events?: GameEvent[]; error?: LoggedError }
  // Another player took over a seat (D-159): an input (the game's onSeatChanged may change its state); `aiOptions` when
  // the new player is an AI.
  | { t: "seatChanged"; at: number; gt: number; seat: SeatInfo; aiOptions?: Record<string, unknown>; events?: GameEvent[]; error?: LoggedError }
  // An AI player was taken out of the game (D-586): an input, the game's onSeatLeft takes the seat out of its state.
  | { t: "seatLeft"; at: number; gt: number; seat: SeatInfo; events?: GameEvent[]; error?: LoggedError }
  // Not inputs: replay skips them (D-116). An error outside the input steps (a view, the end check); a copy of the state.
  | { t: "error"; at: number; where: string; seat?: number; error: LoggedError }
  | { t: "snapshot"; at: number; inputs: number; state: unknown }
  // Not inputs either (D-119): a player's phone went away or came back; `waiting`: the game can't go on without them.
  | { t: "disconnected"; at: number; seat: number; waiting?: string }
  // An AI player's options changed during the game (D-159); not an input.
  | { t: "aiOptions"; at: number; seat: number; aiOptions: Record<string, unknown> }
  | { t: "reconnected"; at: number; seat: number }
  // Not an input either (D-395): the player's phone got the game's updates it was held back for while the table's board
  // showed the moves before (D-143), at `at`. Only written when something was held; for the statistics.
  | { t: "delivered"; at: number; seat: number }
  // Not inputs either (D-120): the game stood still. `reason` "ai" (an AI player ran over its time, `seat`), "player"
  // (waiting for a player who went away, D-119) or "exchange" (D-352); resume `reason` "ai" (it answered), "playNow"
  // (its quick move), "player" (everyone is back) or "exchange". "cloud" (the service connection was lost) is in logs
  // from before D-431 only: a running game no longer pauses for the service.
  | { t: "pause"; at: number; reason: PauseReason | "cloud"; seat?: number }
  | { t: "resume"; at: number; reason: ResumeReason | "cloud" }
  // "interrupted": the table stopped during the game; the log was closed at its next start (no summary, and a hash
  // only if the game could be replayed then).
  | { t: "end"; at: number; reason: EndReason; summary: GameSummary | null; stateHash: string | null };

type EndReason = "finished" | "terminated" | "interrupted";
/** "exchange": the board has its exchange window open (D-352). */
export type PauseReason = "ai" | "player" | "exchange";
export type ResumeReason = "ai" | "playNow" | "player" | "exchange";

/** An exception thrown by the game's code, as recorded in its log (D-116). */
interface LoggedError {
  message: string;
  stack?: string;
}

function loggedError(e: unknown): LoggedError {
  const err = e as { message?: unknown; stack?: unknown } | null;
  const message = typeof err?.message === "string" ? err.message : String(e);
  const stack = typeof err?.stack === "string" ? err.stack.split("\n").slice(0, 20).join("\n") : undefined;
  return stack ? { message, stack } : { message };
}

/** At most this many `error` records per game; a view that throws on every update would otherwise fill the log. */
const MAX_ERROR_RECORDS = 20;

/**
 * How long the record of a quiet intent (D-403) may wait before it is written to disk: while it waits, the next quiet
 * intent of the same name from the same seat may take its place in the log (`quietRecord`). At most this much of a
 * player's selecting is lost when the table stops in the middle; the state never depends on it (replay is exact).
 */
export const QUIET_SETTLE_MS = 1000;

/**
 * How an AI move came about (D-112), for analysis and training data; replay never looks at it. `ms`: thinking time;
 * `fallback`: the game's quick move after "Play now" (or a failed AI); `worker`: the AI ran in a worker thread.
 */
export interface AiMoveMeta {
  ms: number;
  fallback?: boolean;
  worker?: boolean;
  error?: string;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

/** Virtual clock for headless simulations: timers fire when advance() is called. */
export class VirtualClock implements Clock {
  private t = 0;
  private queue: { at: number; fn: () => void; id: number }[] = [];
  private nextId = 1;
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = this.nextId++;
    this.queue.push({ at: this.t + ms, fn, id });
    this.queue.sort((a, b) => a.at - b.at || a.id - b.id);
    return id;
  }
  clearTimeout(handle: unknown) {
    this.queue = this.queue.filter((q) => q.id !== handle);
  }
  /** Fire the next timer; returns false if none is pending. */
  advance(): boolean {
    const next = this.queue.shift();
    if (!next) return false;
    this.t = next.at;
    next.fn();
    return true;
  }
}

export function stateHash(state: unknown): string {
  return createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0, 16);
}

type Listener = (kind: "changed" | "over", events: GameEvent[]) => void;

interface RuntimeOptions {
  simulation?: boolean;
  aiOptions?: Record<number, Record<string, unknown>>;
  replay?: boolean;
  /** Add a `snapshot` record with the whole state after every N inputs (D-116); 0 or unset: none. */
  snapshotEvery?: number;
}

export class GameRuntime {
  state: unknown;
  readonly log: LogRecord[] = [];
  summary: GameSummary | null = null;
  over = false;
  private rng: () => number;
  private timers = new Map<string, unknown>();
  private deadlines = new Map<string, number>();
  /** Game time (D-126): the clock when the game started, the time spent paused, and since when it is paused. */
  private startedAt: number;
  private pausedMs = 0;
  private pausedSince: number | null = null;
  /** The game time of the input being handled: what ctx.now() says during it and what its record carries. */
  private stepGt: number | null = null;
  /** In replay: the game time of the input being fed, from its record. */
  private replayGt = 0;
  /** While the clock stands still (paused or held for the board): remaining time of each timer, re-armed after. */
  private paused: Map<string, number> | null = null;
  /**
   * Why the clock stands still: a pause (logged, D-120) and/or the table's board showing an AI player's move before
   * the phones get it (D-396, not logged). Timers and game time run only while there is none.
   */
  private stops = new Set<"pause" | "board">();
  private listeners: Listener[] = [];
  private recordListeners: ((r: LogRecord) => void)[] = [];
  /** Inputs that changed the game (accepted intents, timers, seats), for snapshots and the log's counts. */
  inputs = 0;
  /** Exceptions thrown by the game's code in this game, recorded or not. */
  errors = 0;
  private errorRecords = 0;
  /**
   * The last record, if it is an accepted quiet intent (D-403) not yet passed to the record listeners (the log on disk):
   * the next one of the same name from the same seat may replace it. `before` is a copy of the state before it.
   */
  private unsettled: { index: number; before: unknown; timer: unknown } | null = null;
  /** Quiet intents whose record a later one replaced (D-403), for tests and the debug status. */
  coalesced = 0;

  readonly manifest: Manifest;
  readonly def: GameDefinition<any>;
  readonly seed: number;
  readonly settings: Record<string, unknown>;
  seats: SeatInfo[];
  readonly clock: Clock;
  readonly opts: RuntimeOptions;

  constructor(
    manifest: Manifest,
    def: GameDefinition<any>,
    seed: number,
    settings: Record<string, unknown>,
    seats: SeatInfo[],
    clock: Clock = realClock,
    opts: RuntimeOptions = {},
  ) {
    this.manifest = manifest;
    this.def = def;
    this.seed = seed;
    this.settings = settings;
    this.seats = seats;
    this.clock = clock;
    this.opts = opts;
    this.rng = createRng(seed);
    this.startedAt = clock.now();
    this.record({ t: "start", logFormat: LOG_FORMAT, at: clock.now(), gameId: manifest.id, version: manifest.version, seed, settings, seats, aiOptions: opts.aiOptions ?? {}, simulation: !!opts.simulation });
    this.state = def.setup(this.ctx(), settings);
  }

  onChange(l: Listener) {
    this.listeners.push(l);
  }

  hasSeat(seat: number) {
    return this.seats.some((s) => s.seat === seat);
  }

  ctx(): GameContext {
    return {
      ...randomContext(this.rng),
      setTimer: (id, ms) => this.setTimer(id, ms),
      clearTimer: (id) => this.clearTimer(id),
      now: () => this.stepGt ?? this.gameTime(),
      seats: this.seats,
    };
  }

  /**
   * Milliseconds of game time since the start (D-126): the table's clock with the time spent paused left out, so a
   * pause (cloud, a slow AI, a player away) costs nobody. In replay, the value the input was logged with.
   */
  gameTime(): number {
    if (this.opts.replay) return this.replayGt;
    const now = this.clock.now();
    return Math.max(0, now - this.startedAt - this.pausedMs - (this.pausedSince === null ? 0 : now - this.pausedSince));
  }

  /** Start an input step: fix its game time, so the rules and the log see the same value. */
  private beginStep(): number {
    this.stepGt = this.gameTime();
    return this.stepGt;
  }

  /** For replay: the game time of the next input, from its record. */
  setReplayTime(gt: number) {
    this.replayGt = gt;
  }

  /** Every record as it is logged (D-116): the table writes them to disk as the game goes. */
  onRecord(l: (r: LogRecord) => void) {
    this.recordListeners.push(l);
  }

  /**
   * Add a record to the log and pass it to the listeners. A quiet intent's record that may still be replaced (D-403)
   * goes to the listeners first, so the log on disk keeps the order. `hold`: keep this one back (`quietRecord`).
   */
  private record(r: LogRecord, hold?: { before: unknown }) {
    this.settle();
    this.log.push(r);
    if (hold) {
      // In a simulation nothing reads the log until the end: it waits for the next record.
      const timer = this.opts.simulation ? undefined : this.clock.setTimeout(() => this.settle(), QUIET_SETTLE_MS);
      this.unsettled = { index: this.log.length - 1, before: hold.before, timer };
      return;
    }
    for (const l of this.recordListeners) l(r);
  }

  /** Pass a quiet intent's record that was kept back (D-403) to the listeners: from now on it stays as it is. */
  settle() {
    const u = this.unsettled;
    if (!u) return;
    this.unsettled = null;
    if (u.timer !== undefined) this.clock.clearTimeout(u.timer);
    const r = this.log[u.index];
    for (const l of this.recordListeners) l(r);
  }

  /** Whether an intent of this name is quiet (D-403): the manifest lists it in `quietIntents`. */
  isQuiet(name: string): boolean {
    return (this.manifest.quietIntents ?? []).includes(name);
  }

  /**
   * The record of an accepted quiet intent (D-403) that drew no randomness and touched no timers. It replaces the one
   * before it when that is of the same name, from the same seat, also kept back, and the replay of this one alone from
   * the state before that one gives the state the game has now; so a player turning a fitting 200 times leaves one record
   * per second at most, and the replay stays exact: the rules see the same state, the same game time and no randomness.
   * Otherwise it is added and kept back for QUIET_SETTLE_MS, for the next one.
   */
  private quietRecord(r: Extract<LogRecord, { t: "intent" }>, before: unknown) {
    const u = this.unsettled;
    const prev = u && u.index === this.log.length - 1 ? this.log[u.index] : null;
    if (u && prev?.t === "intent" && prev.seat === r.seat && prev.intent.name === r.intent.name && this.replaces(u.before, r)) {
      this.log[u.index] = r;
      this.coalesced++;
      return;
    }
    this.record(r, { before });
  }

  /** Whether `r` alone, from the state `before`, gives the state the game has now, with no randomness and no timers. */
  private replaces(before: unknown, r: Extract<LogRecord, { t: "intent" }>): boolean {
    const probe = { touched: false };
    const touch = () => {
      probe.touched = true;
      return 0;
    };
    try {
      const ctx: GameContext = { random: touch, randomInt: touch, setTimer: touch, clearTimer: touch, now: () => r.gt, seats: this.seats };
      const out = this.def.onIntent(structuredClone(before), r.seat, r.intent, ctx);
      return !isReject(out) && !probe.touched && stateHash(out.state) === stateHash(this.state);
    } catch {
      return false;
    }
  }

  /** An exception outside the input steps, e.g. in a view (D-116). Recorded for the first few, counted always. */
  private recordError(where: string, e: unknown, seat?: number) {
    this.errors++;
    if (this.errorRecords >= MAX_ERROR_RECORDS || this.opts.replay) return;
    this.errorRecords++;
    this.record({ t: "error", at: this.clock.now(), where, ...(seat === undefined ? {} : { seat }), error: loggedError(e) });
  }

  /**
   * Run the game's code for an input. If it throws, the input is logged with the error, so a replay meets the same
   * exception at the same point (D-116), and the exception goes on to the caller.
   */
  private guarded<T>(step: () => T, failed: (error: LoggedError) => LogRecord): T {
    try {
      return step();
    } catch (e) {
      this.errors++;
      this.record(failed(loggedError(e)));
      throw e;
    }
  }

  /** After an input that changed the game: a snapshot every N inputs, if asked for. */
  private inputDone() {
    this.inputs++;
    const every = this.opts.snapshotEvery ?? 0;
    if (every > 0 && !this.opts.replay && this.inputs % every === 0) this.record({ t: "snapshot", at: this.clock.now(), inputs: this.inputs, state: this.state });
  }

  private setTimer(id: string, ms: number) {
    if (this.opts.replay) return; // timer firings come from the log during replay
    if (this.paused) {
      this.paused.set(id, ms); // set while paused (e.g. a player left): armed on resume
      return;
    }
    this.clearTimer(id);
    const h = this.clock.setTimeout(() => {
      this.timers.delete(id);
      this.deadlines.delete(id);
      // From the event loop: a game's error here (already logged and recorded by the step) must not end the process.
      try {
        this.fireTimer(id);
      } catch (e) {
        console.error(`[game] timer ${id}: ${(e as Error)?.message ?? e}`);
      }
    }, ms);
    this.timers.set(id, h);
    this.deadlines.set(id, this.clock.now() + ms);
  }

  /**
   * Stop the clock: pending timers keep their remaining time. Timer firings are logged, so replay is unaffected. With a
   * reason the pause is logged (D-120), also when the game was already paused for another reason.
   */
  pause(reason?: PauseReason, seat?: number) {
    if (this.over) return;
    if (reason && !this.opts.replay) this.record({ t: "pause", at: this.clock.now(), reason, ...(seat === undefined ? {} : { seat }) });
    this.stop("pause");
  }

  resume(reason?: ResumeReason) {
    if (!this.stops.has("pause")) return;
    if (reason && !this.opts.replay && !this.over) this.record({ t: "resume", at: this.clock.now(), reason });
    this.go("pause");
  }

  /**
   * The table's board shows an AI player's move and the phones get it only after (D-143): the game's clock stands
   * still meanwhile (D-396), timers keep their time and game time (`ctx.now()`) leaves it out, as in a pause. Not
   * logged: replay takes timer firings and game times from the log. `holdForBoard` returns whether it started a hold.
   */
  holdForBoard(): boolean {
    if (this.over || this.opts.replay || this.stops.has("board")) return false;
    this.stop("board");
    return true;
  }

  releaseForBoard() {
    if (this.stops.has("board")) this.go("board");
  }

  /** The clock stands still for the board (D-396). */
  get heldForBoard() {
    return this.stops.has("board");
  }

  private stop(why: "pause" | "board") {
    if (this.stops.has(why)) return;
    this.stops.add(why);
    if (this.stops.size > 1) return; // already standing still
    const now = this.clock.now();
    this.pausedSince = now;
    const left = new Map<string, number>();
    for (const [id, deadline] of this.deadlines) left.set(id, Math.max(0, deadline - now));
    this.clearAllTimers();
    this.paused = left;
  }

  private go(why: "pause" | "board") {
    if (!this.stops.delete(why) || this.stops.size > 0 || !this.paused || this.over) return;
    const left = this.paused;
    this.paused = null;
    if (this.pausedSince !== null) this.pausedMs += Math.max(0, this.clock.now() - this.pausedSince);
    this.pausedSince = null;
    for (const [id, ms] of left) this.setTimer(id, ms);
  }

  private clearTimer(id: string) {
    this.paused?.delete(id);
    const h = this.timers.get(id);
    if (h !== undefined) this.clock.clearTimeout(h);
    this.timers.delete(id);
    this.deadlines.delete(id);
  }

  clearAllTimers() {
    for (const id of [...this.timers.keys()]) this.clearTimer(id);
  }

  private apply(r: StepResult<unknown>): GameEvent[] {
    if (isReject(r)) return [];
    this.state = r.state;
    return r.events ?? [];
  }

  private afterStep(events: GameEvent[]) {
    if (this.over) return;
    let summary: GameSummary | null;
    try {
      summary = this.def.isOver(this.state);
    } catch (e) {
      this.recordError("isOver", e);
      throw e;
    }
    if (summary) {
      // The step's own events (the last flip, the winning move) still go out with the game-over (D-092).
      this.finish("finished", summary, events);
      return;
    }
    for (const l of this.listeners) l("changed", events);
  }

  finish(reason: Exclude<EndReason, "interrupted">, summary: GameSummary | null, events: GameEvent[] = []) {
    if (this.over) return;
    this.over = true;
    this.summary = summary;
    this.clearAllTimers();
    this.record({ t: "end", at: this.clock.now(), reason, summary, stateHash: stateHash(this.state) });
    for (const l of this.listeners) l("over", events);
  }

  submit(seat: number, intent: Intent, by: "human" | "ai" | "board", ai?: AiMoveMeta): { ok: true } | { ok: false; reason: string } {
    if (this.over) return { ok: false, reason: "game is over" };
    const gt = this.beginStep();
    // A quiet intent (D-403) is replayed like any other, but is no move: its record says so, and it may take the place of
    // the one before it (quietRecord), so its step is watched for randomness and timers, which would rule that out.
    const quiet = this.isQuiet(intent.name);
    const meta = { ...(ai ? { ai } : {}), ...(quiet ? { quiet: true as const } : {}) };
    const watch = quiet && !this.opts.replay ? { touched: false, before: structuredClone(this.state) } : null;
    const r = this.guarded(
      () => this.def.onIntent(this.state, seat, intent, watch ? this.watchedCtx(watch) : this.ctx()),
      (error) => ({ t: "intent", at: this.clock.now(), gt, seat, by, intent, accepted: false, ...meta, error }),
    );
    if (isReject(r)) {
      this.record({ t: "intent", at: this.clock.now(), gt, seat, by, intent, accepted: false, reason: r.reject, ...meta });
      return { ok: false, reason: r.reject };
    }
    const events = this.apply(r);
    const rec = { t: "intent" as const, at: this.clock.now(), gt, seat, by, intent, accepted: true, events, ...meta };
    if (watch && !watch.touched) this.quietRecord(rec, watch.before);
    else this.record(rec);
    // Snapshots count the moves and other inputs: a quiet intent's record may still be replaced.
    if (!quiet) this.inputDone();
    this.afterStep(events);
    return { ok: true };
  }

  /** The context for a quiet intent's step (D-403): the game's own, noting whether it draws randomness or sets timers. */
  private watchedCtx(watch: { touched: boolean }): GameContext {
    const ctx = this.ctx();
    return {
      ...ctx,
      random: () => ((watch.touched = true), ctx.random()),
      randomInt: (min, max) => ((watch.touched = true), ctx.randomInt(min, max)),
      setTimer: (id, ms) => ((watch.touched = true), ctx.setTimer(id, ms)),
      clearTimer: (id) => ((watch.touched = true), ctx.clearTimer(id)),
    };
  }

  fireTimer(id: string, early = false) {
    if (this.over || !this.def.onTimer) return;
    const gt = this.beginStep();
    const flag = early ? { early: true } : {};
    const events = this.guarded(
      () => this.apply(this.def.onTimer!(this.state, id, this.ctx())),
      (error) => ({ t: "timer", at: this.clock.now(), gt, id, ...flag, error }),
    );
    this.record({ t: "timer", at: this.clock.now(), gt, id, ...flag, events });
    this.inputDone();
    this.afterStep(events);
  }

  /** Somebody takes a free seat during the game; `aiOptions` when it is an AI player (D-562). */
  seatJoined(seat: SeatInfo, aiOptions?: Record<string, unknown>) {
    if (this.over) return;
    const gt = this.beginStep();
    this.seats = [...this.seats.filter((s) => s.seat !== seat.seat), seat].sort((a, b) => a.seat - b.seat);
    if (aiOptions) this.setSeatAiOptions(seat.seat, aiOptions);
    const extra = aiOptions ? { aiOptions } : {};
    const events = this.guarded(
      () => (this.def.onSeatJoined ? this.apply(this.def.onSeatJoined(this.state, seat, this.ctx())) : []),
      (error) => ({ t: "seatJoined", at: this.clock.now(), gt, seat, ...extra, error }),
    );
    this.record({ t: "seatJoined", at: this.clock.now(), gt, seat, ...extra, events });
    this.inputDone();
    this.afterStep(events);
  }

  /** Another player plays this seat from now on (D-159): the seat list, the AI options, and the game's onSeatChanged. */
  seatChanged(seat: SeatInfo, aiOptions?: Record<string, unknown>) {
    if (this.over) return;
    const gt = this.beginStep();
    this.seats = this.seats.map((s) => (s.seat === seat.seat ? { ...seat, edge: seat.edge ?? s.edge } : s));
    if (aiOptions) this.setSeatAiOptions(seat.seat, aiOptions);
    const info = this.seats.find((s) => s.seat === seat.seat) ?? seat;
    const extra = aiOptions ? { aiOptions } : {};
    const events = this.guarded(
      () => (this.def.onSeatChanged ? this.apply(this.def.onSeatChanged(this.state, info, this.ctx())) : []),
      (error) => ({ t: "seatChanged", at: this.clock.now(), gt, seat: info, ...extra, error }),
    );
    this.record({ t: "seatChanged", at: this.clock.now(), gt, seat: info, ...extra, events });
    this.inputDone();
    this.afterStep(events);
  }

  /** Whether the game lets its AI players be taken out while it runs (D-586): it says so, and knows what to do then. */
  get removablePlayers(): boolean {
    return this.manifest.removablePlayers && !!this.def.onSeatLeft;
  }

  /** The player of this seat is taken out of the game (D-586): the seat list, the AI options, and the game's onSeatLeft. */
  seatLeft(seat: number) {
    const info = this.seats.find((s) => s.seat === seat);
    if (this.over || !info) return;
    const gt = this.beginStep();
    this.seats = this.seats.filter((s) => s !== info);
    const { [seat]: _gone, ...aiOptions } = this.opts.aiOptions ?? {};
    this.opts.aiOptions = aiOptions;
    const events = this.guarded(
      () => (this.def.onSeatLeft ? this.apply(this.def.onSeatLeft(this.state, info, this.ctx())) : []),
      (error) => ({ t: "seatLeft", at: this.clock.now(), gt, seat: info, error }),
    );
    this.record({ t: "seatLeft", at: this.clock.now(), gt, seat: info, events });
    this.inputDone();
    this.afterStep(events);
  }

  /** An AI player's options changed during the game (D-159): not an input, only what it decides from now on. */
  setAiOptions(seat: number, aiOptions: Record<string, unknown>) {
    this.setSeatAiOptions(seat, aiOptions);
    this.record({ t: "aiOptions", at: this.clock.now(), seat, aiOptions });
  }

  /**
   * Can the game go on without this seat (D-119)? true when the game doesn't say otherwise, or when its answer throws
   * (recorded): a broken question must not hold a table.
   */
  canContinueWithout(seat: number): true | { wait: string } {
    if (this.over || !this.def.canContinueWithout) return true;
    try {
      const r = this.def.canContinueWithout(this.state, seat);
      if (r && typeof r === "object" && typeof (r as { wait?: unknown }).wait === "string") return { wait: (r as { wait: string }).wait.slice(0, 300) };
      return true;
    } catch (e) {
      this.recordError("canContinueWithout", e, seat);
      return true;
    }
  }

  /** A player's phone went away or came back (D-119): for the log only, replay skips these. */
  noteConnection(seat: number, connected: boolean, waiting?: string) {
    if (this.over) return;
    this.record(connected ? { t: "reconnected", at: this.clock.now(), seat } : { t: "disconnected", at: this.clock.now(), seat, ...(waiting ? { waiting } : {}) });
  }

  /**
   * A player's phone got the updates held back for the board (D-143), so the move in front of them is shown from now
   * (D-395): for the log only, replay skips it. A second one at the same moment adds nothing.
   */
  noteDelivered(seat: number) {
    if (this.over) return;
    const at = this.clock.now();
    const last = this.log.at(-1);
    if (last?.t === "delivered" && last.seat === seat && last.at === at) return;
    this.record({ t: "delivered", at, seat });
  }

  private setSeatAiOptions(seat: number, aiOptions: Record<string, unknown>) {
    this.opts.aiOptions = { ...(this.opts.aiOptions ?? {}), [seat]: aiOptions };
  }

  view(seat: number) {
    try {
      return this.def.view(this.state, seat);
    } catch (e) {
      this.recordError("view", e, seat);
      throw e;
    }
  }

  boardView() {
    try {
      return this.def.boardView(this.state);
    } catch (e) {
      this.recordError("boardView", e);
      throw e;
    }
  }

  /**
   * Fire a pending timer now instead of at its deadline (D-136): the board's "Next hand" and the like. Logged as a
   * timer firing with `early: true`, so replay fires it at the same point. False if the timer is not pending.
   */
  skipTimer(id: string): boolean {
    // Not while paused; while the clock is held for the board (D-396), a timer that waits may be skipped too.
    if (this.over || this.stops.has("pause") || !(this.timers.has(id) || this.paused?.has(id))) return false;
    this.clearTimer(id);
    this.fireTimer(id, true);
    return true;
  }

  /** Pending timers as absolute deadlines (clock time), for countdowns on board and decks. */
  timerDeadlines(): Record<string, number> {
    return Object.fromEntries(this.deadlines);
  }

  /** This seat's AI move, for callers that need it at once (tests, simulations of synchronous AIs). */
  aiIntent(seat: number, aiRng: () => number): Intent | null {
    const r = this.aiDecide(seat, aiRng);
    if (r instanceof Promise) throw new Error(`${this.manifest.id}'s AI answers asynchronously; use aiDecide`);
    return r;
  }

  /**
   * Ask the game's AI for this seat's move, in this thread. It may answer with a promise (D-112); `signal` tells it the
   * game moved on, `deadline` when the table expects the move.
   */
  aiDecide(seat: number, aiRng: () => number, signal: AbortSignal = NEVER, deadline = Number.MAX_SAFE_INTEGER): Intent | null | Promise<Intent | null> {
    if (!this.def.ai || this.over) return null;
    return this.def.ai(this.view(seat), seat, { ...randomContext(aiRng), signal, deadline }, this.aiOptions(seat));
  }

  /** The game's quick move for an AI out of time (D-112), or null if the game has none. */
  aiFallbackIntent(seat: number, aiRng: () => number): Intent | null {
    if (!this.def.aiFallback || this.over) return null;
    return this.def.aiFallback(this.view(seat), seat, randomContext(aiRng), this.aiOptions(seat));
  }

  aiOptions(seat: number): Record<string, unknown> {
    return this.opts.aiOptions?.[seat] ?? {};
  }
}

const NEVER = new AbortController().signal;

/** A log from before the log change of 30 November 2026 (D-355): it is never replayed. */
export class OldLogError extends Error {
  readonly code = "old-log";
  constructor() {
    super(OLD_LOG_NOTE);
  }
}

/** The format a game's records were written in (D-355): its start record's `logFormat`, null when it has none. */
export function logFormatOf(log: readonly LogRecord[]): number | null {
  const f = (log[0] as { logFormat?: unknown } | undefined)?.logFormat;
  return typeof f === "number" ? f : null;
}

/** Whether a game's records can be replayed here (D-355): written in the current log format. */
export const isCurrentLog = (log: readonly LogRecord[]) => isCurrentLogFormat(logFormatOf(log));

/** Refuse a log from before the log change (D-355), with the note every game shares. */
export function assertCurrentLog(log: readonly LogRecord[]) {
  if (!isCurrentLog(log)) throw new OldLogError();
}

/** Rebuild a game from its log and return the final state hash. */
export function replay(manifest: Manifest, def: GameDefinition<any>, log: LogRecord[]): string {
  return replayLog(manifest, def, log).hash;
}

/**
 * Rebuild a game from its log: its state and that state's hash. Inputs the game threw on (D-116) are fed again and
 * throw again; that is part of the game, so replay goes on. Error and snapshot records are not inputs.
 */
export function replayLog(manifest: Manifest, def: GameDefinition<any>, log: LogRecord[]): { state: unknown; hash: string } {
  const start = log[0];
  if (!start || start.t !== "start") throw new Error("log must begin with a start record");
  assertCurrentLog(log);
  const rt = new GameRuntime(manifest, def, start.seed, start.settings, start.seats, new VirtualClock(), { replay: true, aiOptions: start.aiOptions });
  for (const r of log.slice(1)) {
    if (r.t === "end") break;
    feedInput(rt, r);
  }
  return { state: rt.state, hash: stateHash(rt.state) };
}

/** The records replay feeds to the rules: everything else in a log is for reading only. */
export type InputRecord = Extract<LogRecord, { t: "intent" | "timer" | "seatJoined" | "seatChanged" | "seatLeft" }>;
export const isInput = (r: LogRecord): r is InputRecord => r.t === "intent" || r.t === "timer" || r.t === "seatJoined" || r.t === "seatChanged" || r.t === "seatLeft";

/**
 * Feed one logged record to a replaying runtime as the table did; records that are not inputs are skipped. An exception
 * the game threw when it was played, it throws again now (D-116): that is part of the game, so it is swallowed here.
 */
export function feedInput(rt: GameRuntime, r: LogRecord) {
  try {
    if (isInput(r)) rt.setReplayTime(r.gt);
    if (r.t === "intent") rt.submit(r.seat, r.intent, r.by); // rejected ones too: a rule may draw randomness before rejecting
    else if (r.t === "timer") rt.fireTimer(r.id);
    else if (r.t === "seatJoined") rt.seatJoined(r.seat, r.aiOptions);
    else if (r.t === "seatChanged") rt.seatChanged(r.seat, r.aiOptions);
    else if (r.t === "seatLeft") rt.seatLeft(r.seat.seat);
  } catch {
    // the same exception the game threw when it was played
  }
}
