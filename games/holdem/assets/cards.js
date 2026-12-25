// Hold'em's cards (D-468), from the platform's card library (D-469): the four designs it offers, and its own back.
import { cardSet } from "/shared/cards.js";
export { suit } from "/shared/cards.js";

export const CARDS = cardSet({ designs: ["classic", "modern", "travel", "sky"], backs: { train: "/games/holdem/assets/cards/back.webp" } });
