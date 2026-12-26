// FreeCell's cards, from the platform's card library (D-469, D-472), for the board and for the phone's preview: every design the
// library has, with number and suit side by side in the strip that shows of a covered card. A card is a number 0–51:
// rank = card >> 2 (0 ace … 12 king), suit = card & 3 (0 ♠, 1 ♥, 2 ♦, 3 ♣).
import { DESIGNS as LIBRARY, cardSet } from "/shared/cards.js";

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const SUITS = ["♠", "♥", "♦", "♣"];
export const rank = (c) => c >> 2;
export const suit = (c) => c & 3;

const CARDS = cardSet({ designs: LIBRARY.map((d) => d.id), strip: true, read: (c) => (typeof c === "number" ? "A23456789TJQK"[rank(c)] + "shdc"[suit(c)] : c) });
/** The designs, `{ id, name, hint }`, the first one until another is chosen. */
export const DESIGNS = CARDS.designs.map((d) => (d.id === "modern" ? { ...d, hint: "Very large signs in red and black." } : d));
/** The design for what the table has kept: Plain, FreeCell's own before the library, is Modern now. */
export const designOf = (kept) => CARDS.design(kept === "plain" ? "modern" : kept);
/** A card's face, for a design. */
export const face = (c, design) => CARDS.card(c, { design });
