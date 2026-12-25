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

/**
 * What somebody owns, as a loose heap (Klaus: "the amount itself should also be represented"): the number of chips follows the
 * points, about twenty-six for what everybody begins with, never the fewest that would do. The same points always make the same heap.
 * Chips { k, x, y, a, t }: kind, middle in pixels from the heap's own, turn, tilt; none is further out than HEAP says.
 */
export const HEAP = { chip: 32, x: 44, y: 30, lift: 4, layers: [26, 20, 15, 11] };
export const heapSize = (points, usual) => (points > 0 ? Math.max(1, Math.min(HEAP.layers.reduce((a, b) => a + b, 0), Math.round(26 * (points / Math.max(1, usual)) ** 0.65))) : 0);
export function heapOf(points, usual) {
  const n = heapSize(points, usual), chips = [], worth = points / Math.max(1, n), odd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const near = CHIPS.length - 1 - Math.max(0, CHIPS.findIndex(([w]) => w <= Math.max(1, worth)));
  // More than half of them lie on the cloth, the others on those, closer to the middle: it grows wider and higher.
  const left = [...HEAP.layers], lies = left.map(() => 0);
  for (let i = 0; i < n; i++) {
    let on = [0, 1, 0, 0, 2, 0, 1, 0, 1, 3][i % 10];
    while (lies[on] >= left[on]) on = (on + 1) % left.length;
    const j = lies[on]++, far = Math.sqrt((j + 0.4) / left[on]) * [1, 0.76, 0.52, 0.3][on], turn = j * 2.39996 + on * 1.3, kind = odd(i, 1);
    chips.push({ on, k: Math.max(0, Math.min(5, near + (kind < 0.45 ? 0 : kind < 0.7 ? 1 : kind < 0.9 ? -1 : 2))), x: far * HEAP.x * Math.cos(turn), y: far * HEAP.y * Math.sin(turn) - on * HEAP.lift, a: Math.round(odd(i, 2) * 360), t: odd(i, 3) < 0.25 ? 0.84 : 1 });
  }
  return chips.sort((a, b) => a.on - b.on || a.y - b.y);
}
export const heap = (points, usual) => `<span class="he-pile he-heaped">${heapOf(points, usual).map((c) => `<i class="he-chip" style="--k:${c.k};left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;transform:translate(-50%,-50%) rotate(${c.a}deg) scaleY(${c.t})"></i>`).join("")}</span>`;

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
