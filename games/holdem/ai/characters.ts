// The eight travellers who fill free seats (D-468). Each plays as strongly as it can within its character: the same
// judgement of the cards for all (agent.ts), and small leanings of its own, even where they cost it points. No levels. What a character does on the board
// (its little gestures) comes by chance and never says anything about its cards.
export interface Character {
  /** How gladly it joins a hand: added to the worth of playing on before the flop, in big bets. */
  join: number;
  /** How gladly it bets or raises rather than calls: added to the worth of a raise, as a part of the pot. */
  push: number;
  /** How often it considers a bluff when a raise is nearly worth it. */
  bluff: number;
  /** How often it only calls or checks with a very good hand, to be paid later. */
  trap: number;
  /** How much it hates to risk many of its points at once. */
  fear: number;
  /** How much it believes what others' bets say (1: as much as they should be believed). */
  trust: number;
  /** How far its choices wander between moves of nearly the same worth, as a part of the pot. */
  whim: number;
  /** Counts what each opponent really does and plays against that; the others take everybody for a usual player. */
  counts?: boolean;
}

export const CHARACTERS = {
  // Few hands, and those with force.
  colonel: { join: -0.25, push: 0.05, bluff: 0.05, trap: 0.05, fear: 0.1, trust: 1.1, whim: 0.01 },
  // The big scene: bets and bluffs.
  singer: { join: 0.12, push: 0.09, bluff: 0.3, trap: 0, fear: 0, trust: 0.9, whim: 0.03 },
  // Counts everything, takes no risk that does not pay.
  inventor: { join: 0, push: 0, bluff: 0.08, trap: 0, fear: 0.08, trust: 1, whim: 0 },
  // Seems harmless, and waits with her good hands.
  grandmother: { join: -0.08, push: -0.03, bluff: 0.06, trap: 0.4, fear: 0.05, trust: 1, whim: 0.01 },
  // Takes the pots that nobody wants.
  sharp: { join: 0.08, push: 0.05, bluff: 0.35, trap: 0.1, fear: 0, trust: 1, whim: 0.01 },
  // No habits of his own: he counts everybody else's, and plays whatever is best against them.
  detective: { join: 0, push: 0, bluff: 0, trap: 0, fear: 0, trust: 1, whim: 0, counts: true },
  // Loves company, and likes to see the cards.
  cook: { join: 0.25, push: -0.04, bluff: 0.03, trap: 0.1, fear: 0, trust: 0.8, whim: 0.02 },
  // Nobody knows what comes next.
  countess: { join: 0.05, push: 0.03, bluff: 0.18, trap: 0.2, fear: 0, trust: 1, whim: 0.07 },
} satisfies Record<string, Character>;

export type CharacterId = keyof typeof CHARACTERS;
export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];
