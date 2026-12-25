// The eight ways of playing (D-468), each with a man and a woman on the train who fill free seats. All of them think alike and
// play as strongly as they can (agent.ts). The character is a small nudge: where two moves are worth nearly the same, it
// says which one is taken more often; where one is clearly better, it says nothing. No levels. What a character does on the
// board (its little gestures) comes by chance and never says anything about its cards.
export interface Character {
  // Each number is added to the pull of a move: 1 makes it about three times as likely where moves are worth the same.
  /** Playing on before the flop rather than folding. */
  join: number;
  /** Betting and raising rather than checking and calling. */
  push: number;
  /** Betting and raising with a hand that beats few others. */
  bluff: number;
  /** Checking and calling after the flop with a very good hand, to be paid later. */
  trap: number;
  /** Putting in a big part of the points at once. */
  dare: number;
  /** How far apart moves may be in worth and still be mixed (1: as usual). */
  whim: number;
  /** Counts what each opponent really does and plays against that; the others take everybody for a usual player. */
  counts?: boolean;
}

/** Somebody without a character, for comparison. */
export const NOBODY: Character = { join: 0, push: 0, bluff: 0, trap: 0, dare: 0, whim: 1 };

export const CHARACTERS = {
  // Colonel or Headmistress: few hands, and those with force.
  colonel: { ...NOBODY, join: -0.8, push: 0.8, bluff: -0.4 },
  // Tenor or Opera Singer: the big scene, with everything on it.
  singer: { ...NOBODY, push: 0.7, bluff: 0.4, dare: 0.8 },
  // Inventor or Mathematician: what the numbers say, and hardly ever anything else.
  inventor: { ...NOBODY, whim: 0.6 },
  // Grandfather or Grandmother: seems harmless, and waits with the good hands.
  grandmother: { ...NOBODY, push: -0.4, trap: 1, dare: -0.5 },
  // Card Sharp or Adventuress: takes the pots that nobody wants.
  sharp: { ...NOBODY, join: 0.3, bluff: 1 },
  // Detective or Reporter: no habits, but counts everybody else's and plays whatever is best against them.
  detective: { ...NOBODY, whim: 0.6, counts: true },
  // Cook or Baker: loves company, and likes to see the cards.
  cook: { ...NOBODY, join: 0.9, push: -0.7 },
  // Magician or Countess: nobody knows what comes next.
  countess: { ...NOBODY, trap: 0.4, bluff: 0.3, whim: 2 },
} satisfies Record<string, Character>;

export type CharacterId = keyof typeof CHARACTERS;
export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];
