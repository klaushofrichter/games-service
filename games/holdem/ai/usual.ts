// The usual player (D-468): how likely somebody is to fold, call or raise, from how good their hand is and how the table
// stands. The AI players read others' bets with it, and play the rest of a hand out with it. It is a small net of weights for
// each street, without and with a bet to answer, learned from the AI players' own games (scripts/holdem-learn.ts), so that
// it plays about as they do; and, for people at the table, from simple players who are looser and easier to read, as
// people mostly are.
import { ALL, CALL, FOLD, HALF, MOVES, POT, type Table } from "./table.ts";
import { FIXED, FREE } from "./learned.ts";

/** What the usual player goes by: a one, nine things about the table, whether it is an AI player, five about the hand. */
export const TABLE = 11, INPUTS = 16, HIDDEN = 16;
/** One net: from the inputs to the hidden sums, from those (and a one) to every move but calling, which the others are measured against. */
export const NET = HIDDEN * INPUTS + (MOVES - 1) * (HIDDEN + 1);
const W = { fixed: Float64Array.from(FIXED), free: Float64Array.from(FREE) };

const x = new Float64Array(INPUTS), base = new Float64Array(HIDDEN), h = new Float64Array(HIDDEN), ways = new Float64Array(MOVES);
let w = W.fixed, net = 0, late = 0;
/** What each raise would come to for the player on turn (0: not to be had). */
export const allowed = new Float64Array(MOVES);
const log2 = new Float64Array(1025).map((_, i) => Math.log2(1 + i / 32)); // up to 32 pots

/** How a player leans from the usual one: added to the pull of folding and of raising, before the flop and after it. */
export interface Lean { fold: [number, number]; raise: [number, number] }

/** Looks at the table as the player on turn does, before `chances` is asked about hands. */
export function look(t: Table): void {
  const i = t.turn, me = 1 << i, owes = t.owes(i);
  if (t.mayRaise(i)) { allowed[HALF] = t.raiseTo(i, HALF); allowed[POT] = t.raiseTo(i, POT); allowed[ALL] = t.raiseTo(i, ALL); }
  else allowed[HALF] = allowed[POT] = allowed[ALL] = 0;
  let others = 0, behind = 0, last = 1, most = 0;
  for (let j = 0; j < t.n; j++) if (t.live & ~me & (1 << j)) {
    others++;
    if (t.need & (1 << j)) behind++;
    if (j > i) last = 0;
    if (t.stack[j] + t.bet[j] > most) most = t.stack[j] + t.bet[j];
  }
  const deep = Math.min(t.stack[i], Math.max(0, most - t.bet[i])) / t.pot;
  x[0] = 1;
  x[1] = owes / (t.pot + owes);
  x[2] = owes / Math.max(1, t.stack[i]);
  x[3] = log2[Math.min(1024, (deep * 32) | 0)] / 3;
  x[4] = (others - 1) / 4;
  x[5] = behind / 4;
  x[6] = last;
  x[7] = (t.raises - (t.street ? 0 : 1)) / 2;
  x[8] = t.bold === i ? 1 : 0; // the last to bet or raise
  x[9] = t.heat / 4;
  x[10] = t.kin & me ? 1 : 0;
  late = t.street ? 1 : 0;
  w = t.free ? W.free : W.fixed;
  net = (t.street * 2 + (owes > 0 ? 1 : 0)) * NET;
  const x1 = x[1], x2 = x[2], x3 = x[3], x4 = x[4], x5 = x[5], x7 = x[7], x8 = x[8], x9 = x[9], x10 = x[10];
  for (let k = 0, at = net; k < HIDDEN; k++, at += INPUTS) base[k] = w[at] + w[at + 1] * x1 + w[at + 2] * x2 + w[at + 3] * x3 + w[at + 4] * x4 + w[at + 5] * x5 + w[at + 6] * last + w[at + 7] * x7 + w[at + 8] * x8 + w[at + 9] * x9 + w[at + 10] * x10;
}
/** The chances of each move with a hand that beats the part `s` of all hands now and may become more (`d`). The very good hands differ most, so they count in steps. */
export function chances(s: number, d: number, lean: Lean | null): Float64Array {
  const s1 = s > 0.6 ? (s - 0.6) * 2 : 0, s2 = s > 0.8 ? (s - 0.8) * 4 : 0, s3 = s > 0.92 ? (s - 0.92) * 10 : 0;
  x[11] = s; x[12] = s1; x[13] = s2; x[14] = s3; x[15] = d;
  for (let k = 0, at = net + TABLE; k < HIDDEN; k++, at += INPUTS) {
    const v = base[k] + w[at] * s + w[at + 1] * s1 + w[at + 2] * s2 + w[at + 3] * s3 + w[at + 4] * d;
    h[k] = v > 0 ? v : 0.1 * v;
  }
  let sum = (ways[CALL] = 1);
  for (let m = 0, at = net + HIDDEN * INPUTS; m < MOVES; m++) {
    if (m === CALL) continue;
    if (m === FOLD ? x[1] === 0 : !allowed[m]) { ways[m] = 0; at += HIDDEN + 1; continue; }
    let v = w[at + HIDDEN];
    for (let k = 0; k < HIDDEN; k++) v += w[at + k] * h[k];
    at += HIDDEN + 1;
    if (lean) v += m === FOLD ? lean.fold[late] : lean.raise[late];
    sum += ways[m] = Math.exp(v > 20 ? 20 : v);
  }
  for (let m = 0; m < MOVES; m++) ways[m] /= sum;
  return ways;
}
/** What the usual player went by last, and which moves there were, for learning. */
export const seen = () => ({ net: net / NET, inputs: [...x], legal: [x[1] > 0 ? 1 : 0, 1, ...[HALF, POT, ALL].map((m) => (allowed[m] ? 1 : 0))] });
