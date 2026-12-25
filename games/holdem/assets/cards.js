// Hold'em's cards (D-468), from the platform's card library (D-469): the four designs it offers, and the backs: two of the library's
// pictures beside the plain one, and its own of the train.
import { cardSet } from "/shared/cards.js";
export { suit } from "/shared/cards.js";

export const CARDS = cardSet({ designs: ["classic", "modern", "travel", "sky"], backs: ["plain", "lattice", "skylar", { id: "train", name: "Night train", art: "/games/holdem/assets/cards/back.webp" }] });
