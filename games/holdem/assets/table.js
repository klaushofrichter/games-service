// What the board and the phones draw alike: piles of chips, and the faces of the travellers.
import { esc } from "/shared/board-kit.js";

/** Chips by worth, as they lie in chips.webp: white 1, red 5, blue 10, green 50, black 100, purple 500. */
const CHIPS = [[500, 5], [100, 4], [50, 3], [10, 2], [5, 1], [1, 0]];
/** A sum as piles of chips: at most `piles` piles of `high`; what does not fit is left out (the number says it). */
export function chipsOf(n, piles = 3, high = 6) {
  let all = [], left = Math.max(0, Math.floor(n));
  for (const [worth, kind] of CHIPS) while (left >= worth && all.length < piles * high) (left -= worth), all.push(kind);
  // A few large chips are changed into smaller ones: a stack should look like one.
  const change = { 5: [4, 4, 4, 3, 3, 3, 2, 2, 2, 2, 2], 4: [3, 2, 2, 2, 2, 2], 3: [2, 2, 2, 2, 2] };
  while (all.length < Math.min(7, piles * high - 5) && all[0] in change && all.length + change[all[0]].length - 1 <= piles * high) all = [...change[all[0]], ...all.slice(1)].sort((a, b) => b - a);
  const out = [];
  for (let i = 0; i < all.length; i += high) out.push(all.slice(i, i + high));
  return out;
}
/** One chip by its worth, for a finger to take. */
export const COINS = CHIPS.map(([worth]) => worth);
export const coin = (worth) => `<i class="he-chip one" style="--k:${CHIPS.find(([w]) => w === worth)?.[1] ?? 0};--i:0"></i>`;
export const pile = (n, piles, high) => `<span class="he-pile">${chipsOf(n, piles, high).map((p) => `<span class="he-column">${p.map((k, i) => `<i class="he-chip" style="--k:${k};--i:${i}"></i>`).join("")}</span>`).join("")}</span>`;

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
