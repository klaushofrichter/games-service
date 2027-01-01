// What the rules, the board and the phones know alike: who may sit at the table, the chips, and how long the ball runs.
/** Eight ways to bet. */
export const CHARACTERS = ["cautious", "colours", "numbers", "sectors", "system", "roller", "follower", "lucky"];
/** Each with a man and a woman, and six of them with a second one, three men and three women (D-578). */
export const FACES = [...CHARACTERS.flatMap((c) => [`${c}-m`, `${c}-w`]), "cautious-m2", "numbers-m2", "lucky-m2", "system-w2", "roller-w2", "follower-w2"];
/** What the chips are worth. */
export const VALUES = [10, 50, 100, 500];
/** From the last bet until the number is out: the ball needs up to 12.5 s, and everybody a moment to see where it lies. */
export const SPIN_MS = 14_000;
/** How long the ball runs before it slows down: until then bets are taken, as at a real table (Klaus). */
export const CLOSING_MS = 8_000;
