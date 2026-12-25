/** The card library (D-469): see cards.js. */
export interface CardDesign { id: string; name: string; hint: string }
/** A game's own card: `sign` in the corners, `art` (a picture's address) or `mark` (markup) in the middle, `ink` its colour. */
export interface OwnCard { name: string; sign?: string; art?: string; mark?: string; ink?: string }
export interface CardSetOptions {
  designs: string[];
  deck?: 52 | 36 | 32 | 24 | 20 | string;
  ratio?: number;
  extras?: Record<string, OwnCard>;
  backs?: Record<string, string>;
  read?: (card: any) => string;
}
export interface CardSet {
  cards: string[];
  designs: CardDesign[];
  design(id?: string | null): string;
  options(): { value: string; label: string; hint: string }[];
  card(card: unknown, opts?: { design?: string | null; back?: string | null; cls?: string }): string;
}
export const RANKS: string;
export const SUITS: string;
export const DESIGNS: CardDesign[];
export function deckOf(size?: 52 | 36 | 32 | 24 | 20 | string): string[];
export function suit(s: string): string;
export function cardName(card: string): string;
export function cardSet(options: CardSetOptions): CardSet;
