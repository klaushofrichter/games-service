// The statistics window's data (D-140): a game's own summary, with its awards checked, plus what the platform reads
// from the game log for every game: the players, their moves and their thinking time, and two awards for that.
import type { GameAward, GameSummary } from "../../../packages/protocol/src/index.ts";
import { leastAward, mostAward } from "../../../packages/sdk/src/index.ts";
import type { LogRecord } from "./runtime.ts";

const MIN_MOVES_FOR_TIMES = 3; // fewer moves say nothing about someone's pace

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

/**
 * The summary the board shows, with the statistics: `players` and `play` from the log, the game's awards checked
 * (unknown seats removed; an award nobody or every player holds is dropped) and the platform's pace awards added.
 * Pure: the same log gives the same statistics, on the table and in the Game Viewer.
 */
export function withStatistics(summary: GameSummary | null, log: readonly LogRecord[]): GameSummary | null {
  if (!summary) return null;
  const players = playersOf(log);
  const seats = new Set(players.map((p) => p.seat));
  const own = (summary.awards ?? []).map((a) => checkAward(a, seats)).filter((a): a is GameAward => a !== null);
  const pace = paceOf(log, players);
  const awards = [...own, ...pace.awards.filter((a) => !own.some((o) => o.id === a.id))];
  // The game's own table names the seats' last players (with onSeatChanged); a changed seat gets its * there too (D-159).
  const changed = new Set(players.filter((p) => p.changed).map((p) => p.name));
  const table = summary.table && changed.size ? { ...summary.table, rows: summary.table.rows.map((r) => (typeof r[0] === "string" && changed.has(r[0]) ? [`${r[0]} *`, ...r.slice(1)] : r)) } : summary.table;
  return {
    ...summary,
    ...(table ? { table } : {}),
    players,
    ...(pace.table ? { play: pace.table } : {}),
    awards,
  };
}

/** Each seat's player at the end (D-159): a seat another player took over has the last one's name, marked `changed`. */
function playersOf(log: readonly LogRecord[]) {
  const out = new Map<number, { seat: number; name: string; ai: boolean; changed?: true }>();
  for (const r of log) {
    if (r.t === "start") for (const s of r.seats) out.set(s.seat, { seat: s.seat, name: s.name, ai: s.kind === "ai" });
    else if (r.t === "seatJoined") out.set(r.seat.seat, { seat: r.seat.seat, name: r.seat.name, ai: r.seat.kind === "ai" });
    else if (r.t === "seatLeft") out.delete(r.seat.seat); // (taken out of the game, D-586)
    else if (r.t === "seatChanged") out.set(r.seat.seat, { seat: r.seat.seat, name: r.seat.name, ai: r.seat.kind === "ai", changed: true });
  }
  return [...out.values()].sort((a, b) => a.seat - b.seat);
}

function checkAward(a: GameAward, seats: Set<number>): GameAward | null {
  if (!a || typeof a !== "object") return null;
  const holders = [...new Set((Array.isArray(a.seats) ? a.seats : []).filter((s) => Number.isInteger(s) && seats.has(s)))];
  // An award everybody holds says nothing; in a game for one it is what the player earned (D-308).
  if (holders.length === 0 || (seats.size > 1 && holders.length >= seats.size)) return null;
  const title = clip(a.title, 60);
  if (!title) return null;
  return {
    id: clip(a.id, 40) || title,
    icon: clip(a.icon, 8) || "🏅",
    title,
    ...(a.blurb ? { blurb: clip(a.blurb, 140) } : {}),
    seats: holders.sort((x, y) => x - y),
    ...(a.value !== undefined && a.value !== null ? { value: clip(String(a.value), 40) } : {}),
  };
}

/** A stretch of time [from, to); `to` is Infinity while it lasts. */
type Span = { from: number; to: number };

/** How much of [from, to) the spans cover, overlaps counted once. */
function covered(spans: readonly Span[], from: number, to: number): number {
  const parts = spans
    .map((x) => ({ from: Math.max(x.from, from), to: Math.min(x.to, to) }))
    .filter((x) => x.to > x.from)
    .sort((a, b) => a.from - b.from);
  let sum = 0;
  let end = -Infinity;
  for (const x of parts) {
    if (x.to <= end) continue;
    sum += x.to - Math.max(x.from, end);
    end = x.to;
  }
  return sum;
}

/**
 * Moves and thinking time per player (D-140, D-395): the time a player had their move in front of them. A move's time
 * starts at the game's previous step (a move, a timer, a seat change, the start; never a quiet intent, D-403), or later, when the player's phone
 * got that step only once the table's board had shown it (the log's `delivered`, D-143); it leaves out the time the
 * game stood paused and the time the player's phone was away (`disconnected` to `reconnected`, D-119/D-144), both
 * counted once where they overlap. Without those records (an AI player, a seat with no phone, a log from before them)
 * a move's time is the time since the previous step without the pauses, as before. Times are shown for people only.
 */
function paceOf(log: readonly LogRecord[], players: { seat: number; name: string; ai: boolean; changed?: true }[]) {
  // The pauses, and each seat's time away; a seat that another player takes over, or that is taken, is no longer away.
  const pauses: Span[] = [];
  const away = new Map<number, Span[]>();
  let pause: Span | null = null;
  const awayNow = new Map<number, Span>();
  const back = (seat: number, at: number) => {
    const a = awayNow.get(seat);
    if (a) a.to = Math.max(a.from, at);
    awayNow.delete(seat);
  };
  for (const r of log) {
    if (r.t === "pause" && !pause) pauses.push((pause = { from: r.at, to: Infinity }));
    else if (r.t === "resume" && pause) {
      pause.to = Math.max(pause.from, r.at);
      pause = null;
    } else if (r.t === "disconnected" && !awayNow.has(r.seat)) {
      const a = { from: r.at, to: Infinity };
      awayNow.set(r.seat, a);
      away.set(r.seat, [...(away.get(r.seat) ?? []), a]);
    } else if (r.t === "reconnected") back(r.seat, r.at);
    else if (r.t === "seatJoined" || r.t === "seatChanged" || r.t === "seatLeft") back(r.seat.seat, r.at);
  }

  const moves = new Map<number, number[]>();
  let last: number | null = null; // the previous step
  const shown = new Map<number, number>(); // when each seat's phone last caught up with the board (D-143)
  for (const r of log) {
    if (r.t === "start" || r.t === "timer" || r.t === "seatJoined" || r.t === "seatChanged" || r.t === "seatLeft") {
      last = r.at;
      continue;
    }
    if (r.t === "delivered") {
      shown.set(r.seat, r.at);
      continue;
    }
    // A quiet intent (D-403) is no move: not counted, not timed, and the next move's time runs on from the step before.
    if (r.t !== "intent" || !r.accepted || r.quiet) continue;
    if (last !== null) {
      // The previous step reached this player when their phone caught up with the board, if it did after the step.
      const from = Math.min(r.at, Math.max(last, shown.get(r.seat) ?? last));
      const list = moves.get(r.seat) ?? [];
      list.push(Math.max(0, r.at - from - covered([...pauses, ...(away.get(r.seat) ?? [])], from, r.at)));
      moves.set(r.seat, list);
    }
    last = r.at;
  }
  const rows: (string | number)[][] = [];
  const timed: { seat: number; avg: number; longest: number }[] = [];
  for (const p of players) {
    const m = moves.get(p.seat) ?? [];
    if (!m.length) continue;
    const avg = m.reduce((a, b) => a + b, 0) / m.length;
    const longest = Math.max(...m);
    // A seat that changed hands (D-159): one row under the last player's name with *, no times (they mix two players).
    const noTimes = p.ai || p.changed;
    rows.push([p.changed ? `${p.name} *` : p.name, m.length, noTimes ? "–" : seconds(avg), noTimes ? "–" : seconds(longest)]);
    if (!noTimes && m.length >= MIN_MOVES_FOR_TIMES) timed.push({ seat: p.seat, avg, longest });
  }
  const awards: GameAward[] = [];
  if (timed.length >= 2) {
    const quick = leastAward(
      { id: "quick-draw", icon: "⚡", title: "Quick Draw", blurb: "Took the least time per move." },
      timed.map((t) => ({ seat: t.seat, score: Math.round(t.avg / 100) })),
      (v) => `${seconds(v * 100)} per move`,
    );
    const deep = mostAward(
      { id: "deep-thinker", icon: "🤔", title: "Deep Thinker", blurb: "Took the longest over a single move." },
      timed.map((t) => ({ seat: t.seat, score: Math.round(t.longest / 1000) })),
      (v) => `${v} s`,
    );
    for (const a of [quick, deep]) if (a) awards.push(a);
  }
  return { table: rows.length ? { columns: ["Player", "Moves", "Time per move", "Longest move"], rows } : null, awards };
}
