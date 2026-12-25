// Whole games of Hold'em by the game's own rules, for the AI simulations (scripts/holdem-sim.ts, scripts/holdem-learn.ts).
// The cards come from one source of chance and the players' thoughts from another, so that two games with the same seed deal the
// same cards whoever sits there.
import game, { type SeatView, type State } from "../games/holdem/rules.ts";
import { choose, EFFORT, startStrength, weigh } from "../games/holdem/ai/agent.ts";
import { NOBODY } from "../games/holdem/ai/characters.ts";
import { chances, toNumber } from "../games/holdem/assets/odds.js";
import { bestHand, rankOf, suitOf } from "../packages/sdk/src/cards.ts";
import { createRng } from "../packages/sdk/src/index.ts";

export type Move = { name: string; payload?: { to?: number } };
/** Somebody at the table: decides from the seat's view, and has a name to add up results by. */
export interface Player {
  id: string; character?: string;
  /** The others see no character on this seat, as if a person sat there. */
  stranger?: boolean;
  play(v: SeatView, seat: number, random: () => number): Move;
}
export interface Outcome {
  /** By seat: hands dealt in, small bets won or lost, share of the win. */
  hands: number[]; net: number[]; win: number[]; squares: number[]; shoves: number[]; habits: State["habits"]; moves: number; ms: number; slowest: number;
}
export interface Rules { betting: string; startPoints?: number; smallBet?: number; hands?: number }

export function playGame(players: Player[], seed: number, rules: Rules, watch?: (s: State) => void): Outcome {
  const n = players.length, cards = createRng(seed), minds = createRng(seed ^ 0x5bd1e995);
  const seats = players.map((p, i) => ({ seat: i, playerId: `p${i}`, name: p.id, kind: "ai" as const, edge: "south" as const }));
  const ctx = { random: cards, setTimer: () => {}, clearTimer: () => {}, now: () => 0, seats } as never;
  let s = game.setup(ctx, { stations: true, startPoints: 500, smallBet: 10, hands: 20, turnSeconds: 0, showdownSeconds: 8, ...rules }) as State;
  const step = (r: unknown) => { const x = r as { state: State; reject?: string }; if (x.reject) throw new Error(x.reject); s = x.state; };
  seats.forEach((x) => players[x.seat].stranger || step(game.onIntent(s, x.seat, { name: "sit", payload: { character: players[x.seat].character ?? "inventor" } }, ctx)));
  const zero = () => players.map(() => 0);
  const o: Outcome = { hands: zero(), net: zero(), win: zero(), squares: zero(), shoves: zero(), habits: {}, moves: 0, ms: 0, slowest: 0 };
  let hand = 0, before: number[] = [];
  while (!s.over) {
    if (s.hand !== hand) { hand = s.hand; before = players.map((_, x) => s.stacks[x] + (s.phase === "betting" ? s.contrib[x] ?? 0 : 0)); }
    if (s.phase === "handOver") {
      watch?.(s);
      for (const x of s.dealt) { const d = (s.stacks[x] - before[x]) / s.smallBet; o.hands[x]++; o.net[x] += d; o.squares[x] += d * d; }
      step(game.onTimer!(s, "next", ctx));
      continue;
    }
    const seat = s.toAct!, v = game.view(s, seat) as SeatView, t = performance.now(), move = players[seat].play(players[seat].stranger ? { ...v, character: (players[seat].character ?? "inventor") as SeatView["character"] } : v, seat, minds), ms = performance.now() - t;
    o.moves++; o.ms += ms; o.slowest = Math.max(o.slowest, ms);
    const early = s.street === 0;
    step(game.onIntent(s, seat, move, ctx));
    if (early && s.allIn[seat] && s.lastAction?.seat === seat) o.shoves[seat]++;
  }
  const best = Math.max(...s.seats.map((x) => s.stacks[x])), top = s.seats.filter((x) => s.stacks[x] === best);
  for (const x of top) o.win[x] = 1 / top.length;
  o.habits = s.habits;
  return o;
}

const plays = (l: NonNullable<SeatView["legal"]>, name: string): Move => (name === "raise" && l.raise === null ? { name: l.check ? "check" : "call" } : name === "fold" && l.check ? { name: "check" } : name === "call" && l.check ? { name: "check" } : { name });
/** A raise of about the pot with free bets. */
const potRaise = (v: SeatView, seat: number): Move => {
  const l = v.legal!, me = v.players.find((p) => p.seat === seat)!;
  return l.raise === null ? plays(l, "call") : l.free ? { name: "raise", payload: { to: Math.min(l.free.max, Math.max(l.free.min, v.currentBet + v.pot + v.currentBet - me.bet)) } } : { name: "raise" };
};
/** Simple players to measure against: a change that only helps against ourselves shows here. */
export const PARTNERS: Record<string, (v: SeatView, seat: number, random: () => number) => Move> = {
  caller: (v) => plays(v.legal!, "call"),
  raiser: (v, seat, random) => (random() < 0.67 ? potRaise(v, seat) : plays(v.legal!, "call")),
  random: (v, _seat, random) => plays(v.legal!, ["fold", "call", "raise"][Math.floor(random() * 3)]),
  rock: (v, seat) => {
    const [a, b] = v.myCards.map(toNumber);
    if (!v.board.length) { const s = startStrength(a, b); return s > 0.96 ? potRaise(v, seat) : s > 0.88 ? plays(v.legal!, "call") : plays(v.legal!, "fold"); }
    const kind = bestHand([...v.myCards, ...v.board]).score[0], shared = v.board.length === 5 ? bestHand(v.board).score[0] : new Set(v.board.map(rankOf)).size < v.board.length ? 1 : 0;
    return kind - shared >= 2 ? potRaise(v, seat) : kind > shared ? plays(v.legal!, "call") : plays(v.legal!, "fold");
  },
  usual: (v, seat, random) => { const { moves } = weigh(v, seat, random, NOBODY, { ...EFFORT, work: 0 }); return choose(v, moves, random); },
  casual: (v, seat, random) => {
    const l = v.legal!, me = v.players.find((p) => p.seat === seat)!, [a, b] = v.myCards.map(toNumber), loose = 0.12 * (seat % 4), bold = 0.5 * (seat % 3);
    const s = (v.board.length ? chances([a, b], v.board.map(toNumber)).beats! : startStrength(a, b)) + (random() - 0.5) * 0.2, owes = l.call ?? 0;
    const up = (): Move => { const x = random(); return x < 0.4 ? potRaise(v, seat) : x < 0.7 && l.free ? { name: "raise", payload: { to: Math.min(l.free.max, Math.max(l.free.min, v.currentBet + Math.round((v.pot + owes) / 2))) } } : plays(l, "raise"); };
    if (!v.board.length) return s > 0.93 - 0.08 * bold && random() < 0.6 ? up() : owes === 0 || s > 0.75 - loose + (owes > 0.1 * me.stack ? 0.15 : 0) ? plays(l, "call") : { name: "fold" };
    if (!owes) return (s > 0.85 - 0.1 * bold && random() < 0.7) || random() < 0.08 * bold ? up() : { name: "check" };
    return (s > 0.94 && random() < 0.6) || random() < 0.03 * bold ? up() : s > 0.45 - 0.6 * loose + (0.7 * owes) / (v.pot + owes) ? plays(l, "call") : { name: "fold" };
  },
  old: (v, seat, random) => old(v, seat % 4 < 2, random),
};
/** Hold'em's AI player until December 2026. */
function old(v: SeatView, loose: boolean, random: () => number): Move {
  let q: number;
  const l = v.legal!;
  if (v.board.length) { const h = bestHand([...v.myCards, ...v.board]); q = [0.15 + h.score[1] / 60, 0.45, 0.65, 0.78, 0.85, 0.88, 0.93, 0.97, 1][h.score[0]]; }
  else {
    const [a, b] = v.myCards.map(rankOf).sort((x, y) => y - x);
    q = Math.min(1, (a === b ? 0.5 + a / 28 : (a + b) / 40) + (suitOf(v.myCards[0]) === suitOf(v.myCards[1]) ? 0.05 : 0) + (a - b === 1 ? 0.04 : 0));
  }
  q += (loose ? 0.1 : 0) + (random() - 0.5) * 0.1;
  if (l.raise !== null && (q > (loose ? 0.62 : 0.72) || (loose && random() < 0.08))) return { name: "raise" };
  if (l.check) return { name: "check" };
  return { name: q > (loose ? 0.3 : 0.42) || (l.call ?? 0) / Math.max(1, v.pot + (l.call ?? 0)) < 0.12 ? "call" : "fold" };
}
