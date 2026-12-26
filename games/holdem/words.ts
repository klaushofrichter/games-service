// A hand in words, and why it beat the next one (D-468): said on the board, the phones and at the end.
import type { HandValue } from "../../packages/sdk/src/cards.ts";

const ONE = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
const many = (r: number) => (r === 6 ? "sixes" : `${ONE[r]}s`);
const a = (r: number) => (r === 8 || r === 14 ? `an ${ONE[r]}` : `a ${ONE[r]}`);

/** "pair of sevens", "two pair, aces and sevens", "flush, king high": from a score of bestHand. */
export function inWords(score: number[]): string {
  const [kind, x, y] = score;
  switch (kind) {
    case 0: return `${ONE[x]} high`;
    case 1: return `pair of ${many(x)}`;
    case 2: return `two pair, ${many(x)} and ${many(y)}`;
    case 3: return `three ${many(x)}`;
    case 4: return `straight up to the ${ONE[x]}`;
    case 5: return `flush, ${ONE[x]} high`;
    case 6: return `full house, ${many(x)} over ${many(y)}`;
    case 7: return `four ${many(x)}`;
    default: return x === 14 ? "royal flush" : `straight flush up to the ${ONE[x]}`;
  }
}
export const withA = (words: string) => (/^(pair|straight|flush|full|royal)/.test(words) ? `a ${words}` : words);

/** Why `won` beats `lost`, which `name` held. */
export function why(won: HandValue, lost: HandValue, name: string): string {
  const mine = inWords(won.score), theirs = inWords(lost.score);
  if (mine !== theirs) return `beats ${name}'s ${theirs}`;
  const at = won.score.findIndex((v, i) => v !== (lost.score[i] ?? 0));
  return at < 0 ? `the same as ${name}'s` : `${name} has ${withA(theirs)} too, but ${a(won.score[at])} beside it beats ${a(lost.score[at])}`;
}

/** The card that tells this hand from another one of the same name ("a ten"); nothing if the names differ or both are equal. */
export function beside(mine: HandValue, other: HandValue): string | undefined {
  if (inWords(mine.score) !== inWords(other.score)) return undefined;
  const at = mine.score.findIndex((v, i) => v !== (other.score[i] ?? 0));
  return at < 0 ? undefined : a(mine.score[at]);
}
