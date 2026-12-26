// What the board and the phones draw alike: chips, and the faces of the travellers.
import { esc } from "/shared/board-kit.js";

export * from "/games/holdem/assets/chips.js";

/** 1st, 2nd, 3rd … */
export const nth = (n) => `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n] ?? "th"}`;

/** The pictures (people.ts): characters with six poses, and portraits. */
export const CAST = {
  colonel: "The Colonel", headmistress: "The Headmistress", tenor: "The Tenor", singer: "The Opera Singer", inventor: "The Inventor", mathematician: "The Mathematician",
  grandfather: "The Grandfather", grandmother: "The Grandmother", sharp: "The Card Sharp", adventuress: "The Adventuress", detective: "The Detective", reporter: "The Reporter",
  cook: "The Cook", baker: "The Baker", magician: "The Magician", countess: "The Countess",
};
export const PEOPLE = {
  author: "Author", aviator: "Aviator", botanist: "Botanist", conductor: "Conductor", dancer: "Dancer", explorer: "Explorer", painter: "Painter", professor: "Professor",
  violinist: "Violinist", surgeon: "Surgeon", mountaineer: "Mountaineer", lady: "Lady with a hat", clockmaker: "Clockmaker", driver: "Racing driver", poet: "Poet", captain: "Captain",
};
/** How each kind of AI player plays (the manifest's labels). */
export const STYLES = { colonel: "Selective", singer: "Aggressive", inventor: "Calculating", grandmother: "Conservative", sharp: "Bluffer", detective: "Adaptive", cook: "Easygoing", countess: "Unpredictable" };
/** Poses in a character's picture: 0 is calm, 1 to 3 are little habits, 4 is joy, 5 is dismay. */
export const JOY = 4, DISMAY = 5;
/** A traveller's picture: a character, a portrait, or the first letter of the name. */
export function portrait(p, url) {
  if (p.face in CAST) return `<i class="he-pic cast" style="background-image:url('${url(`cast/${p.face}.webp`)}')"></i>`;
  if (p.face in PEOPLE) return `<i class="he-pic" style="background-image:url('${url(`people/${p.face}.webp`)}')"></i>`;
  return `<i class="he-pic letter">${esc([...(p.name || "?")][0].toUpperCase())}</i>`;
}
