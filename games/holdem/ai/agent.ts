// How the AI players think (D-468). They read only their seat's view, as a person would: their two cards, the board, the
// bets of this hand and what everybody could count so far. In three steps:
//  1. What may the others hold? Every pair of cards is weighed by how well it goes with all that player did this hand.
//  2. What happens next? For each move the rest of the hand is played out many times: hands the others may hold, cards that
//     may come, and everybody going on as a usual player would (usual.ts). So a draw is worth what it wins later, a weak hand
//     out of turn what it loses, and a bluff what folds.
//  3. The best move, or by chance one that is nearly as good: nobody can read a player who never varies.
// All eight characters think like this; the character only leans the choice a little (characters.ts).
import type { SeatView } from "../rules.ts";
import { CHARACTERS, type Character } from "./characters.ts";
import { blindAt, legOf } from "../journey.ts";
import { evaluate, toNumber } from "../assets/odds.js";
import { ALL, CALL, FOLD, HALF, MOVES, POT, retell, Table } from "./table.ts";
import { allowed, chances, look, seen, type Lean } from "./usual.ts";

/** How long an AI player thinks. The hand is played out in rounds, until one move is clearly best (`sure`: by how many times the
 * doubt that is left) or so many steps were taken in thought (`work`, the same on every machine). `temper` is how much better than
 * another a move must be to be taken about three times as often: a part of a big blind, more in a big pot. */
export const EFFORT = { round: 80, work: 6000, sure: 2.5, temper: 0.06 };

/** How good two cards are before the flop, 0 to 99 of 100 hands: row the higher rank with column the lower one if of one suit, else turned (two to ace). */
const START = [
  "43000506020103071422273860155109110908041017252944592528631816151213192840476726324676302423202132415671",
  "18314045843634353339455470173031515787434649505262742326344957629455615864697732314048566673966872737880",
  "37374842576775799780838589414851535566748187978588905353586565657782909198929363706571757679869293949895",
  "76818284828687889495969799",
].join("");
export function startStrength(a: number, b: number): number {
  const hi = Math.max(a >> 2, b >> 2), lo = Math.min(a >> 2, b >> 2), at = (a & 3) === (b & 3) ? hi * 13 + lo : lo * 13 + hi;
  return Number(START.slice(at * 2, at * 2 + 2)) / 100;
}
const FIRST = Float64Array.from({ length: 52 * 52 }, (_, i) => startStrength((i / 52) | 0, i % 52));
/** Two cards that may grow: of one suit, or next to each other. */
const fresh = (a: number, b: number) => { const gap = Math.abs((a >> 2) - (b >> 2)); return ((a & 3) === (b & 3) ? 0.5 : 0) + (gap === 1 ? 0.5 : gap === 2 ? 0.3 : 0); };

/** What a hand may still become on this board: a flush one card away (0.6), a straight open at both ends (0.5) or with one gap (0.2). */
const RUN = Float64Array.from({ length: 1 << 13 }, (_, mask) => {
  const low = (mask << 1) | (mask >> 12); // the ace below the two
  let ways = 0;
  for (let hi = 4; hi <= 13; hi++) { const five = (low >> (hi - 4)) & 31; if (five === 30 || five === 29 || five === 27 || five === 23 || five === 15) ways++; }
  return ways > 1 ? 0.5 : ways ? 0.2 : 0;
});
function promise(a: number, b: number, mask: number, suits: number[]): number {
  const sa = a & 3, sb = b & 3;
  const flush = suits[sa] + 1 + (sa === sb ? 1 : 0) === 4 || (sa !== sb && suits[sb] === 3);
  // Only what the own cards add: a board that is one card from a straight by itself promises everybody the same.
  const run = RUN[mask | (1 << (a >> 2)) | (1 << (b >> 2))];
  return (flush ? 0.6 : 0) + (run > RUN[mask] ? run : 0);
}
const marks = (board: number[]) => { const suits = [0, 0, 0, 0]; let mask = 0; for (const c of board) suits[c & 3]++, (mask |= 1 << (c >> 2)); return { suits, mask }; };

/** The part of a sorted list that is smaller than `x`; equal ones count half. */
function part(list: Float64Array, x: number): number {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < x) lo = mid + 1; else hi = mid; }
  let up = lo;
  while (up < list.length && list[up] === x) up++;
  return (lo + up) / 2 / list.length;
}

/** A move's likelihood by strength (in steps) and by what the hand may become (in tenths). */
const STEPS = 32, GROWTH = 12;
const LIKELY = new Float64Array((STEPS + 1) * GROWTH);

export interface Thought {
  moves: { move: number; to: number; ev: number; usual: number; chance: number }[];
  /** For learning (scripts/holdem-learn.ts): what the usual player goes by here. */
  seen: ReturnType<typeof seen>; table: Table;
}

export function weigh(v: SeatView, seat: number, random: () => number, who: Character, effort = EFFORT): Thought {
  const mine = v.myCards.map(toNumber), board = v.board.map(toNumber), known = new Set([...mine, ...board]), rest: number[] = [];
  for (let c = 0; c < 52; c++) if (!known.has(c)) rest.push(c);

  // Every pair of cards somebody else may hold (and mine, the last one), and how it stands on each street so far.
  const A: number[] = [], B: number[] = [];
  for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) A.push(rest[i]), B.push(rest[j]);
  const pairs = A.length;
  A.push(mine[0]); B.push(mine[1]);
  const stands: Float64Array[] = [], grows: Float64Array[] = [];
  const standing = (street: number) => {
    if (stands[street]) return;
    const s = (stands[street] = new Float64Array(pairs + 1)), d = (grows[street] = new Float64Array(pairs + 1));
    if (!street) { for (let k = 0; k <= pairs; k++) (s[k] = FIRST[A[k] * 52 + B[k]]), (d[k] = fresh(A[k], B[k])); return; }
    const cards = [0, 0, ...board.slice(0, street + 2)], { suits, mask } = marks(cards.slice(2)), value = new Float64Array(pairs + 1);
    for (let k = 0; k <= pairs; k++) {
      cards[0] = A[k]; cards[1] = B[k];
      value[k] = evaluate(cards);
      d[k] = street < 3 ? promise(A[k], B[k], mask, suits) : 0;
    }
    // Hands that hold a card of the later streets were possible then but not now; leaving them out changes little.
    const sorted = value.slice(0, pairs).sort();
    for (let k = 0; k <= pairs; k++) s[k] = part(sorted, value[k]);
  };

  // 1. What the others may hold.
  const now = new Table(), me = v.players.find((p) => p.seat === seat)!;
  const leans: (Lean | null)[] = [], weights: (Float64Array | null)[] = [];
  // In the table's order: from the dealer's left.
  const from = v.players.findIndex((p) => p.seat === v.dealer);
  const order = v.players.map((_, k) => v.players[(from + 1 + k) % v.players.length]).filter((p) => p.dealt);
  order.forEach((p, i) => {
    leans[i] = who.counts && p.seat !== seat ? counted(p.habits, v.free, !!p.character, order.length) : null;
    weights[i] = p.folded || p.seat === seat ? null : new Float64Array(pairs).fill(1);
  });
  retell(v, now, (i, move, to) => {
    const w = weights[i];
    if (!w) return;
    const street = now.street;
    standing(street);
    look(now);
    // Who bets far more than usual players do means it more: only the hands that fit best stay likely.
    const much = move > CALL && now.free && to > 0 ? Math.min(2.5, Math.max(1, 1 + 0.5 * Math.log2((to - now.current) / (now.pot + now.owes(i) + now.big)))) : 1;
    if (move > CALL) allowed[move] = 1;
    const s = stands[street], d = grows[street];
    // The chance of this move for hands of every strength, then looked up for each pair.
    let top = 0;
    for (let g = 0; g < GROWTH; g++) for (let k = 0; k <= STEPS; k++) top = Math.max(top, LIKELY[g * (STEPS + 1) + k] = chances(k / STEPS, g / 10, leans[i])[move]);
    for (let k = 0; k < pairs; k++) {
      const x = s[k] * STEPS, lo = x | 0, g = Math.round(d[k] * 10) * (STEPS + 1), a = LIKELY[g + lo], b = lo < STEPS ? LIKELY[g + lo + 1] : a;
      // Nobody is quite the usual player: what does not fit stays possible.
      const fits = (a + (b - a) * (x - lo)) / top;
      w[k] *= 0.02 + 0.98 * (much > 1 ? fits ** much : fits);
    }
  });
  const n = now.n, my = now.turn, sums = weights.map((w) => {
    if (!w) return null;
    const c = new Float64Array(pairs);
    let sum = 0;
    for (let k = 0; k < pairs; k++) c[k] = sum += w[k];
    return c;
  });
  const others = order.map((_, i) => i).filter((i) => sums[i]);

  // The moves to weigh, and how a usual player with my hand would choose.
  standing(now.street);
  look(now);
  const usual = [...chances(stands[now.street][pairs], grows[now.street][pairs], null)], facts = seen(), tos = [...allowed];
  const moves = [FOLD, CALL, HALF, POT, ALL].filter((m) => facts.legal[m]);

  // 2. The rest of the hand, played out. The same cards for every move, so that luck does not decide between them.
  const missing = 5 - board.length, t = new Table(), hold = new Int32Array(n), final = [0, 0, ...board, 0, 0, 0, 0, 0].slice(0, 7);
  const rank = new Float64Array(n), out = new Float64Array(n), ready = new Uint8Array(4), S = [0, 1, 2, 3].map(() => new Float64Array(n)), D = [0, 1, 2, 3].map(() => new Float64Array(n));
  const deck = [...rest], future = [...board], used = new Uint8Array(52), samples = [0, 1, 2, 3].map(() => new Float64Array(REFS)), sampled = new Uint8Array(4), cards: number[] = [];
  const got: number[][] = moves.map(() => []), stack = me.stack;
  let open = moves.map((_, k) => k);
  const prize = finale(v, my);
  // What each move brings on average, how far it is behind the best one, and how sure that is.
  const ev = moves.map(() => 0), gap = moves.map(() => 0), doubt = moves.map(() => 0), temper = effort.temper * Math.sqrt(now.pot * now.big);
  let work = 0;
  const imagine = (street: number) => {
    ready[street] = 1;
    const s = S[street], d = D[street];
    if (street === now.street) { for (let i = 0; i < n; i++) (s[i] = stands[street][hold[i]]), (d[i] = grows[street][hold[i]]); return; }
    // A board nobody has seen yet: how the hands stand on it, against some others.
    cards.length = street + 4;
    for (let k = 0; k < street + 2; k++) cards[k + 2] = future[k];
    const sample = samples[street];
    if (!sampled[street]) {
      sampled[street] = 1;
      for (let k = 0; k < REFS; k++) {
        let a = 0, b = 0;
        do { a = (random() * 52) | 0; b = (random() * 52) | 0; } while (a === b || used[a] === 2 || used[b] === 2);
        cards[0] = a; cards[1] = b;
        sample[k] = evaluate(cards);
      }
      sample.sort();
    }
    const { suits, mask } = marks(future.slice(0, street + 2));
    for (let i = 0; i < n; i++) if (now.live & (1 << i)) {
      cards[0] = A[hold[i]]; cards[1] = B[hold[i]];
      s[i] = part(sample, evaluate(cards));
      d[i] = street < 3 ? promise(cards[0], cards[1], mask, suits) : 0;
    }
  };
  while (work < effort.work && open.length > 1) {
    for (let k = 0; k < effort.round; k++) {
      used.fill(0);
      for (const c of mine) used[c] = 1;
      for (const c of board) used[c] = 2;
      // Cards to come serve a few times, with other hands: judging a new board is most of the work.
      if (k % 4) for (let j = board.length; j < 5; j++) used[future[j]] = 2;
      else for (let j = (sampled.fill(0), 0); j < missing; j++) { const i = j + ((random() * (deck.length - j)) | 0), c = deck[i]; deck[i] = deck[j]; deck[j] = c; future[board.length + j] = c; used[c] = 2; }
      hold[my] = pairs;
      for (const i of others) {
        const c = sums[i]!, total = c[pairs - 1];
        for (let tries = 0; ; tries++) {
          const x = random() * total;
          let lo = 0, hi = pairs - 1;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] <= x) lo = mid + 1; else hi = mid; }
          if (tries < 50 && (used[A[lo]] || used[B[lo]])) continue;
          hold[i] = lo; used[A[lo]] = used[B[lo]] = 1;
          break;
        }
      }
      ready.fill(0);
      work += 4;
      let ranked = false;
      const seed = (random() * 4294967296) >>> 0;
      for (const o of open) {
        const move = moves[o];
        if (move === FOLD && !prize) { got[o].push(0); continue; }
        t.copy(now);
        t.move(move, tos[move]);
        let r = seed;
        while (t.turn >= 0) {
          const i = t.turn, street = t.street;
          if (!ready[street]) imagine(street);
          look(t);
          const c = chances(S[street][i], D[street][i], leans[i]);
          r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
          let x = r / 4294967296, m = 0;
          while (m < ALL && (x -= c[m]) >= 0) m++;
          if (c[m] === 0) m = CALL;
          t.move(m, allowed[m]);
          work++;
        }
        if (!ranked && t.live & (t.live - 1)) {
          ranked = true;
          for (let j = 0; j < 5; j++) final[j + 2] = future[j];
          for (let i = 0; i < n; i++) if (now.live & (1 << i)) (final[0] = A[hold[i]]), (final[1] = B[hold[i]]), (rank[i] = evaluate(final));
        }
        t.settle(rank, out);
        got[o].push(prize ? prize(out) : out[my] - stack);
      }
    }
    // Moves that are clearly worse need no more thought.
    const count = got[open[0]].length;
    let best = open[0];
    for (const o of open) { let sum = 0; for (let k = 0; k < count; k++) sum += got[o][k]; ev[o] = sum / count; if (ev[o] > ev[best]) best = o; }
    for (const o of open) {
      let sq = 0;
      for (let k = 0; k < count; k++) sq += (got[best][k] - got[o][k]) ** 2;
      gap[o] = ev[best] - ev[o];
      doubt[o] = Math.sqrt(Math.max(0, sq / count - gap[o] ** 2) / count);
    }
    open = open.filter((o) => gap[o] - effort.sure * doubt[o] < temper);
  }
  // 3. As the usual player leans, and more and more towards what turned out better: the clearer it is, the more. The
  // character counts where that leaves a choice.
  const street = now.street, s = stands[street][pairs];
  const nudge = (move: number, to: number) => {
    const up = move > CALL, puts = up ? to - now.bet[my] : move === CALL ? now.owes(my) : 0;
    return (street || move === FOLD ? 0 : who.join) + (up ? who.push + (s < 0.6 ? who.bluff : 0) - (street && s > 0.9 ? who.trap : 0) : 0) + (puts > stack / 3 ? who.dare : 0);
  };
  const pull = moves.map((m, o) => Math.max(usual[m], 1e-4) * Math.exp(nudge(m, tos[m]) - gap[o] / (temper * who.whim + doubt[o]))), sum = pull.reduce((a, b) => a + b, 0);
  return { moves: moves.map((move, o) => ({ move, to: tos[move], ev: ev[o], usual: usual[move], chance: pull[o] / sum })), seen: facts, table: now };
}
/** How many hands a hand on an imagined board is measured against. */
const REFS = 32;

/** Towards the end the most points win, and nothing else does: who is far behind has to dare something, who leads has not. What
 * points are worth then: half of it the points themselves, and the chance to be first with them (as points, all of them for certain). */
function finale(v: SeatView, my: number): ((out: Float64Array) => number) | null {
  const left = v.hands - v.hand;
  if (left > LATE) return null;
  // How far the stacks still move grows with the bets to come: in simulated games, exp(points / swing) told best who came first.
  const { leg, legs } = v.journey, base = v.smallBet / blindAt(1, leg);
  let sum = 0;
  for (let h = v.hand + 1; h <= v.hands; h++) sum += blindAt(base, legOf(h, v.hands, legs)) ** 2;
  const swing = (v.free ? 5 : 2.5) * Math.sqrt(sum), all = v.pot + v.players.reduce((x, p) => x + p.stack, 0);
  return (out) => {
    let first = 0, total = 0, ties = 0;
    for (let i = 0; i < out.length; i++) if (out[i] > first) first = out[i];
    for (let i = 0; i < out.length; i++) if (swing) total += out[i] ? Math.exp((out[i] - first) / swing) : 0; else if (out[i] === first) ties++;
    const chance = !out[my] ? 0 : swing ? Math.exp((out[my] - first) / swing) / total : out[my] === first ? 1 / ties : 0;
    return 0.5 * out[my] + chance * all;
  };
}
/** For how many hands before the last one that matters. */
const LATE = 8;

/** What people and AI players usually do, as the log of the odds, at a table of two and of eight: how often they join a hand, raise
 * before the flop, bet when it is their turn after it, and fold to a bet there (simulated games). */
const RATES = {
  fixed: { people: [[0.1, -0.55], [-0.95, -1.65], [-1.2, -1.2], [-0.85, -1.5]], kin: [[0.9, -0.5], [0.3, -0.9], [0.25, 0.1], [-1.5, -1.75]] },
  free: { people: [[-0.15, -0.55], [-1, -1.4], [-1.3, -1.2], [0.4, -0.3]], kin: [[0.5, -1.1], [-0.15, -1.6], [-0.4, -0.65], [0, 0.1]] },
};
/** How somebody differs from that, as far as it can be counted so far: a few hands say little. AI players are known well already. */
function counted(h: SeatView["players"][number]["habits"], free: boolean, kin: boolean, n: number): Lean {
  const rates = RATES[free ? "free" : "fixed"][kin ? "kin" : "people"], far = Math.log2(n / 2) / 2, sure = kin ? 100 : 8;
  const [joins, lifts, bets, folds] = [[h.played, h.hands], [h.raised, h.hands], [h.bets, h.turns], [h.gaveLate, h.facedLate]].map(([did, of], k) => {
    const odds = rates[k][0] + (rates[k][1] - rates[k][0]) * far, usual = 1 / (1 + Math.exp(-odds)), rate = (usual * sure + did) / (sure + of);
    // Their hands decide most of it, so the pull has to change more than the share does.
    return 1.5 * (Math.log(rate / (1 - rate)) - odds);
  });
  return { fold: [-joins, folds], raise: [lifts, bets] };
}

/** One of the moves, by their chances, as the rules want it. */
export function choose(v: SeatView, moves: Thought["moves"], random: () => number): { name: string; payload?: { to: number } } {
  const l = v.legal!;
  let x = random(), pick = moves[moves.length - 1];
  for (const m of moves) if ((x -= m.chance) < 0) { pick = m; break; }
  if (pick.move === FOLD) return { name: "fold" };
  if (pick.move === CALL || l.raise === null) return { name: l.check ? "check" : "call" };
  return l.free ? { name: "raise", payload: { to: Math.min(l.free.max, Math.max(l.free.min, pick.to)) } } : { name: "raise" };
}

export function think(v: SeatView, seat: number, random: () => number): { name: string; payload?: { to: number } } {
  return choose(v, weigh(v, seat, random, CHARACTERS[v.character!]).moves, random);
}
