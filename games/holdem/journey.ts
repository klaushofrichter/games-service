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

const UP = [1, 2, 3, 4, 6, 8];
/** The bet of a leg: whole multiples of the first one (the setting), so the same chips do for it. */
export const blindAt = (base: number, leg: number) => base * UP[Math.min(Math.max(0, leg), UP.length - 1)];

/** All parts of the journey: their hands and their bet. */
export function partsOf(hands: number, legs: number, base: number): { from: number; to: number; bet: number }[] {
  const parts: { from: number; to: number; bet: number }[] = [];
  for (let hand = 1; hand <= hands; hand++) {
    const leg = legOf(hand, hands, legs);
    if (parts[leg]) parts[leg].to = hand;
    else parts[leg] = { from: hand, to: hand, bet: blindAt(base, leg) };
  }
  return parts;
}
