// Chips, for the board and the phones: neat piles for a bet, a loose heap for what somebody owns.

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
 * The chips somebody owns, worth just as much as their points (Klaus: "if it's then go higher, you also add in more of the higher
 * value chips"): change for a bet or two, at most twelve small chips; greens (50) up to 500, then blacks (100) up to 1000, and
 * purples (500) above. 100 points are 12 chips, 500 are 20, 1000 are 25, 4000 are 31.
 */
export function owned(points) {
  let left = Math.max(0, Math.floor(points));
  const out = [], take = (worth, kind, n) => { for (; n > 0 && left >= worth; n--) (left -= worth), out.push(kind); };
  const base = left > 50 ? 50 + (left % 50 || 50) : left, high = left - base;
  // Reds as far as twelve chips allow, and as many as leave a sum that blues can make.
  let reds = Math.min(10, Math.floor(base / 5), Math.max(0, 24 - Math.floor(base / 5)));
  if ((Math.floor(base / 5) - reds) % 2) reds--;
  left = base;
  take(5, 1, reds), take(10, 2, 12), take(1, 0, 4);
  left = high;
  take(500, 5, Math.min(24, Math.ceil(Math.max(0, left - 900) / 500)));
  take(100, 4, Math.min(5, Math.ceil(Math.max(0, left - 400) / 100)));
  take(50, 3, 8);
  return out.sort((a, b) => a - b);
}

/** The room of a heap around its own point, in pixels: no chip is further out. */
export const HEAP = { chip: 32, wide: 60, above: 56, below: 46 };
/** How each worth lies: small ones on the cloth, higher ones on top of them, so that one sees what a heap is worth. */
const LIE = [{ of: [0, 1, 2], n: 15, x: 41, y: 24, up: -4, from: 0.4 }, { of: [3], n: 9, x: 34, y: 21, up: 2, from: 1.1 }, { of: [4], n: 6, x: 25, y: 15, up: 8, from: 0.9 }, { of: [5], n: 8, x: 27, y: 16, up: 14, from: 0.25 }];
/** A loose heap of them: chips { k, x, y, a }, kind, middle and turn. The same points always make the same heap; those that lie there stay when more come. */
export function heapOf(points) {
  const all = owned(points), odd = (i) => { const v = Math.sin(i * 127.1 + 623.4) * 43758.5453; return v - Math.floor(v); };
  return LIE.flatMap((f, on) => all.filter((k) => f.of.includes(k)).map((k, j) => {
    const far = Math.min(1.05, Math.sqrt((j + f.from) / f.n)), turn = j * 2.39996 + on * 1.9;
    return { k, x: far * f.x * Math.cos(turn), y: far * f.y * Math.sin(turn) - f.up, a: Math.round(odd(on * 40 + j) * 360) };
  }));
}
export const heap = (points) => `<span class="he-pile he-heaped">${heapOf(points).map((c) => `<i class="he-chip" style="--k:${c.k};left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;transform:translate(-50%,-50%) rotate(${c.a}deg)"></i>`).join("")}</span>`;
