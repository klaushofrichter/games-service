// A quick judge of poker hands, for the AI players and the phones' help: cards as numbers 0–51 (rank × 4 + suit, rank
// 0 is the two), five to seven of them, one number back; a higher one beats a lower one. It agrees with the SDK's
// bestHand (tests).
export const RANKS = "23456789TJQKA", SUITS = "cdhs";
export const toNumber = (c) => RANKS.indexOf(c[0]) * 4 + SUITS.indexOf(c[1]);

/** The highest straight in a set of ranks (bit 0 is the two): its top rank, 3 for the five-high one, or -1. */
function straight(mask) {
  for (let hi = 12; hi >= 4; hi--) if (((mask >> (hi - 4)) & 31) === 31) return hi;
  return (mask & 0x100f) === 0x100f ? 3 : -1;
}
/** The top `n` ranks of a set as one number. */
function top(mask, n) {
  let v = 0;
  for (let r = 12; r >= 0 && n > 0; r--) if (mask & (1 << r)) (v = v * 13 + r), n--;
  while (n-- > 0) v *= 13;
  return v;
}
/** A hand's kind is its number divided by this: 0 high card … 8 straight flush. */
export const KIND = 13 ** 5;

export function evaluate(cards, n = cards.length) {
  let all = 0, two = 0, three = 0, four = 0, s0 = 0, s1 = 0, s2 = 0, s3 = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0;
  for (let i = 0; i < n; i++) {
    const c = cards[i], bit = 1 << (c >> 2);
    four |= three & bit; three |= two & bit; two |= all & bit; all |= bit;
    switch (c & 3) { case 0: s0 |= bit; c0++; break; case 1: s1 |= bit; c1++; break; case 2: s2 |= bit; c2++; break; default: s3 |= bit; c3++; }
  }
  const flush = c0 >= 5 ? s0 : c1 >= 5 ? s1 : c2 >= 5 ? s2 : c3 >= 5 ? s3 : 0;
  if (flush) { const hi = straight(flush); if (hi >= 0) return 8 * KIND + hi; }
  if (four) { const q = top(four, 1); return 7 * KIND + q * 13 + top(all & ~(1 << q), 1); }
  if (three) {
    const t = top(three, 1), pair = two & ~(1 << t);
    if (pair) return 6 * KIND + t * 13 + top(pair, 1);
  }
  if (flush) return 5 * KIND + top(flush, 5);
  const run = straight(all);
  if (run >= 0) return 4 * KIND + run;
  if (three) { const t = top(three, 1); return 3 * KIND + t * 169 + top(all & ~(1 << t), 2); }
  if (two) {
    const a = top(two, 1), rest = two & ~(1 << a);
    if (rest) { const b = top(rest, 1); return 2 * KIND + (a * 13 + b) * 13 + top(all & ~(1 << a) & ~(1 << b), 1); }
    return KIND + a * 2197 + top(all & ~(1 << a), 3);
  }
  return top(all, 5);
}

export const KINDS = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
export const kindOf = (value) => Math.floor(value / KIND);

/** The five of these cards that make the hand, as numbers. */
export function bestFive(cards) {
  if (cards.length <= 5) return [...cards];
  let best = -1, five = [];
  const pick = (from, chosen) => {
    if (chosen.length === 5) { const v = evaluate(chosen); if (v > best) (best = v), (five = [...chosen]); return; }
    for (let i = from; i <= cards.length - (5 - chosen.length); i++) pick(i + 1, [...chosen, cards[i]]);
  };
  pick(0, []);
  return five;
}

/**
 * What a player may work out from their own two cards and the shared ones, and nothing else: how likely each kind of hand is
 * at the end, which next cards make the hand a better kind, and what part of all other hands it beats now.
 */
export function chances(mine, board, random = Math.random) {
  const have = [...mine, ...board], rest = [];
  for (let c = 0; c < 52; c++) if (!have.includes(c)) rest.push(c);
  const kinds = new Array(9).fill(0), missing = 5 - board.length;
  let n = 0;
  const count = (more) => (kinds[kindOf(evaluate([...have, ...more]))]++, n++);
  if (missing === 0) count([]);
  else if (missing === 1) for (const a of rest) count([a]);
  else if (missing === 2) for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) count([rest[i], rest[j]]);
  else for (let k = 0; k < 6000; k++) {
    const left = [...rest], more = [];
    while (more.length < missing) more.push(left.splice(Math.floor(random() * left.length), 1)[0]);
    count(more);
  }
  const now = board.length ? kindOf(evaluate(have)) : have[0] >> 2 === have[1] >> 2 ? 1 : 0;
  // A better kind that the shared cards alone do not give to everybody.
  const outs = board.length === 3 || board.length === 4 ? rest.filter((c) => { const k = kindOf(evaluate([...have, c])); return k > now && k > kindOf(evaluate([...board, c])); }) : [];
  let beats = null;
  if (board.length) {
    const me = evaluate(have);
    let won = 0, all = 0;
    for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) { const v = evaluate([rest[i], rest[j], ...board]); all++; won += v < me ? 1 : v === me ? 0.5 : 0; }
    beats = won / all;
  }
  return { now, kinds: kinds.map((k) => k / n), outs, beats };
}
/** Which card stands further left: the higher one (an ace is high). */
export const highFirst = (a, b) => (toNumber(b) >> 2) - (toNumber(a) >> 2) || (toNumber(b) & 3) - (toNumber(a) & 3);
/**
 * One's cards and the shared ones in one row, high to low as poker hands are written: the five that make the hand first (four,
 * three or two of a kind before its other cards, the higher pair first), then the rest. An ace below the two stands last.
 */
export function lineUp(cards) {
  if (cards.length < 5) return { five: [], rest: [...cards].sort(highFirst) };
  const best = new Set(bestFive(cards.map(toNumber))), five = cards.filter((c) => best.has(toNumber(c))).sort(highFirst), count = (c) => five.filter((x) => x[0] === c[0]).length;
  if (five.map((c) => c[0]).join("") === "A5432") five.push(five.shift());
  return { five: five.sort((a, b) => count(b) - count(a)), rest: cards.filter((c) => !best.has(toNumber(c))).sort(highFirst) };
}
/**
 * The cards that help next, in as few signs as they need: { suits, ranks, cards } where a suit or a rank stands for all of it that is
 * still out. `have` are the cards one sees.
 */
export function gather(outs, have) {
  const out = new Set(outs), seen = new Set(have), whole = (all) => { const left = all.filter((c) => !seen.has(c)); return left.length > 1 && left.every((c) => out.has(c)); };
  const inSuit = (s) => Array.from({ length: 13 }, (_, r) => r * 4 + s), inRank = (r) => [0, 1, 2, 3].map((s) => r * 4 + s);
  const suits = [3, 2, 1, 0].filter((s) => whole(inSuit(s))), rest = outs.filter((c) => !suits.includes(c & 3));
  const ranks = [...new Set(rest.map((c) => c >> 2))].sort((a, b) => b - a).filter((r) => whole(inRank(r)));
  return { suits, ranks, cards: rest.filter((c) => !ranks.includes(c >> 2)).sort((a, b) => b - a) };
}
