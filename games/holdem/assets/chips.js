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

/** A heap of so many chips for these points: the more, the larger. Fifteen for what everybody begins with, at most forty-eight. */
const START = 15, MOST = 48;
export const heapSize = (points, usual) => (points > 0 ? Math.max(1, Math.min(MOST, Math.round(START * (points / Math.max(1, usual)) ** 0.55))) : 0);
/** What a chip is changed into: { kind: [kind, how many] }, 500 into five 100s, 100 into two 50s, 50 into five 10s, 10 into two 5s. */
const CHANGE = { 5: [4, 5], 4: [3, 2], 3: [2, 5], 2: [1, 2] };
/**
 * The chips somebody owns: worth just as much as their points, and as many as the heap should have (Klaus: "use the correct chip
 * denominations, but at the same time have the higher value piles also look physically larger"). It begins with the fewest and
 * changes chips, always of the kind that is worth most together, so that a large heap has a few high ones and many small ones.
 */
export function owned(points, usual) {
  const n = [0, 0, 0, 0, 0, 0], size = heapSize(points, usual);
  let left = Math.max(0, Math.floor(points)), many = 0;
  for (const [worth, kind] of CHIPS) (n[kind] = Math.floor(left / worth)), (left -= n[kind] * worth), (many += n[kind]);
  // More than a heap can hold (very large sums): the highest chips say it, the plate says the number.
  for (let k = 0; many > MOST && k < 6; k++) { const cut = Math.min(n[k], many - MOST); n[k] -= cut; many -= cut; }
  const worth = (k) => n[k] * CHIPS[5 - k][0];
  while (many < size) {
    const k = [5, 4, 3, 2].filter((x) => n[x] > 0 && many + CHANGE[x][1] - 1 <= size + 2).sort((a, b) => worth(b) - worth(a) || b - a)[0];
    if (k === undefined) break;
    n[k]--, (n[CHANGE[k][0]] += CHANGE[k][1]), (many += CHANGE[k][1] - 1);
  }
  return n.flatMap((c, k) => Array(c).fill(k));
}

/** The room of a heap around its own point, in pixels: no chip is further out. */
export const HEAP = { chip: 32, wide: 60, above: 56, below: 46 };
/** How each worth lies in the largest heap: small ones on the cloth, higher ones on top of them. A smaller heap is drawn in. */
const LIE = [{ of: [0, 1, 2], x: 44, y: 28, up: -2 }, { of: [3], x: 35, y: 23, up: 5 }, { of: [4], x: 25, y: 17, up: 12 }, { of: [5], x: 17, y: 11, up: 19 }];
/** A loose heap of them: chips { k, x, y, a }, kind, middle and turn. The same points always make the same heap. */
export function heapOf(points, usual) {
  const all = owned(points, usual), wide = Math.sqrt(heapSize(points, usual) / MOST), odd = (i) => { const v = Math.sin(i * 127.1 + 623.4) * 43758.5453; return v - Math.floor(v); };
  return LIE.flatMap((f, on) => all.filter((k) => f.of.includes(k)).map((k, j, own) => {
    const far = own.length === 1 ? 0.25 : Math.sqrt((j + 0.45) / own.length), turn = j * 2.39996 + on * 1.9;
    return { k, x: wide * far * f.x * Math.cos(turn), y: wide * (far * f.y * Math.sin(turn) - f.up), a: Math.round(odd(on * 60 + j) * 360) };
  }));
}
export const heap = (points, usual) => `<span class="he-pile he-heaped">${heapOf(points, usual).map((c) => `<i class="he-chip" style="--k:${c.k};left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;transform:translate(-50%,-50%) rotate(${c.a}deg)"></i>`).join("")}</span>`;
