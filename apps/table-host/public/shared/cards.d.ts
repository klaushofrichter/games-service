/** The card library (D-469): see cards.js. */
export interface CardDesign { id: string; name: string; hint: string }
/** A game's own card: `sign` in the corners, `art` (a picture's address) or `mark` (markup) in the middle, `ink` its colour; `face`: a whole card's picture. */
export interface OwnCard { name?: string; face?: string; sign?: string; art?: string; mark?: string; ink?: string }
export interface CardBack { id: string; name?: string; hint?: string; art?: string }
export interface CardSetOptions {
  designs: string[];
  deck?: 52 | 36 | 32 | 24 | 20 | string;
  jokers?: number;
  without?: string[];
  ratio?: 1.4 | 1.5 | 1.56;
  extras?: Record<string, OwnCard>;
  replace?: Record<string, OwnCard>;
  backs?: (string | CardBack)[];
  read?: (card: any) => string;
}
export interface CardSet {
  cards: string[];
  designs: CardDesign[];
  design(id?: string | null): string;
  options(): { value: string; label: string; hint?: string }[];
  backs: CardBack[];
  back(id?: string | null): string;
  backOptions(): { value: string; label: string; hint?: string }[];
  card(card: unknown, opts?: { design?: string | null; back?: string | null; four?: boolean; cls?: string }): string;
}
export const RATIOS: number[];
export const RANKS: string;
export const SUITS: string;
export const DESIGNS: CardDesign[];
export const BACKS: CardBack[];
export function deckOf(size?: 52 | 36 | 32 | 24 | 20 | string, without?: string[], jokers?: number): string[];
export function suit(s: string): string;
export function cardName(card: string): string;
export function cardSet(options: CardSetOptions): CardSet;
