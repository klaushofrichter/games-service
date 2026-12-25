// The train's journey (D-468): the evening's hands in legs between stations. At every station the bets go up. Played by
// the rules; the board and the phones draw the places from the leg (assets/journey.js).

/** How many legs: about four hands each, at most six. */
export const legsFor = (hands: number) => Math.min(6, Math.max(1, Math.round(hands / 4)));

/** The leg (0, 1, …) that hand 1, 2, … belongs to. The legs are as long as each other, give or take a hand. */
export const legOf = (hand: number, hands: number, legs: number) => Math.min(legs - 1, Math.max(0, Math.floor(((Math.min(hand, hands) - 1) * legs) / hands)));

/** Hands still to come on this leg after this one. */
export function legLeft(hand: number, hands: number, legs: number): number {
  let n = 0;
  while (hand + n + 1 <= hands && legOf(hand + n + 1, hands, legs) === legOf(hand, hands, legs)) n++;
  return n;
}

const UP = [1, 1.5, 2, 3, 4, 6];
/** The bet of a leg: an even number, so the smaller blind is half of it. The first leg's is the setting, whatever it is. */
export const blindAt = (base: number, leg: number) => (leg <= 0 ? base : Math.max(base + 2 * leg, Math.round((base * UP[Math.min(leg, UP.length - 1)]) / 2) * 2));
