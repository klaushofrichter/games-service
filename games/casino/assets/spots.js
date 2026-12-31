// The cloth: every bet there is, where its chips lie and what it covers. Board, phone and rules share it.
// Lengths are those of the board's cloth in px; its left edge and top are 0.

/** Numbers in the order of a European wheel, clockwise from the zero. */
export const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n) => (n === 0 ? "zero" : RED.has(n) ? "red" : "black");
export const ZW = 62, CW = 62, CH = 150, CO = 68, DH = 88;
export const SIZE = { w: ZW + 12 * CW + CO, h: 3 * CH + 2 * DH };
const all = Array.from({ length: 36 }, (_, i) => i + 1);
/** @type {[string, string, (n: number) => boolean][]} */
export const EVEN = [["low", "1 – 18", (n) => n < 19], ["even", "Even", (n) => n % 2 === 0], ["red", "Red", (n) => RED.has(n)], ["black", "Black", (n) => !RED.has(n)], ["odd", "Odd", (n) => n % 2 === 1], ["high", "19 – 36", (n) => n > 18]];
const row = (n) => 2 - ((n - 1) % 3), col = (n) => Math.ceil(n / 3) - 1; // row 0: 3, 6, …; row 2: 1, 4, …
/** The place of a number: [x, y, width, height]. */
export const cell = (n) => (n === 0 ? [0, 0, ZW, 3 * CH] : [ZW + col(n) * CW, row(n) * CH, CW, CH]);

/** @type {Map<string, { id: string, n: number[], x: number, y: number, kind: string, name: string }>} */
export const SPOTS = new Map();
const put = (id, kind, name, n, x, y) => SPOTS.set(id, { id, kind, name, n: [...n].sort((a, b) => a - b), x, y });
const mid = (n) => { const [x, y, w, h] = cell(n); return [x + w / 2, y + h / 2]; };
put("0", "number", "Zero", [0], ZW / 2, 1.5 * CH);
for (const n of all) put(String(n), "number", String(n), [n], ...mid(n));
for (const n of all) {
  const [x, y] = mid(n);
  if (n % 3) put(`${n}-${n + 1}`, "split", `${n} and ${n + 1}`, [n, n + 1], x, y - CH / 2);
  if (n <= 33) put(`${n}-${n + 3}`, "split", `${n} and ${n + 3}`, [n, n + 3], x + CW / 2, y);
  if (n % 3 && n <= 33) put(`${n}-${n + 4}`, "corner", `${n} to ${n + 4}, four`, [n, n + 1, n + 3, n + 4], x + CW / 2, y - CH / 2);
  if (n % 3 === 1) put(`${n}-${n + 2}`, "street", `${n} to ${n + 2}`, [n, n + 1, n + 2], x, 3 * CH);
  if (n % 3 === 1 && n <= 31) put(`${n}-${n + 5}`, "line", `${n} to ${n + 5}`, [n, n + 1, n + 2, n + 3, n + 4, n + 5], x + CW / 2, 3 * CH);
}
for (const n of [1, 2, 3]) put(`0-${n}`, "split", `0 and ${n}`, [0, n], ZW, mid(n)[1]);
put("0-1-2", "street", "0, 1 and 2", [0, 1, 2], ZW, 2 * CH);
put("0-2-3", "street", "0, 2 and 3", [0, 2, 3], ZW, CH);
put("0-1-2-3", "corner", "0 to 3", [0, 1, 2, 3], ZW, 3 * CH);
for (let c = 1; c <= 3; c++) put(`column${c}`, "column", `Column ${c}`, all.filter((n) => (n - 1) % 3 === c - 1), ZW + 12 * CW + CO / 2, (3.5 - c) * CH);
["First dozen", "Second dozen", "Third dozen"].forEach((name, i) => put(`dozen${i + 1}`, "dozen", name, all.filter((n) => Math.ceil(n / 12) === i + 1), ZW + (i + 0.5) * 4 * CW, 3 * CH + DH / 2));
EVEN.forEach(([id, name, f], i) => put(id, "even", name, all.filter(f), ZW + (i + 0.5) * 2 * CW, 3 * CH + 1.5 * DH));

/** What a bet pays beside giving itself back: 35 for one number, 1 for eighteen. */
export const pays = (id) => 36 / SPOTS.get(id).n.length - 1;

/** The bet under a finger at x, y on the cloth, or null: a number, or on a line between numbers all that touch there. */
export function spotAt(x, y) {
  if (x < -10 || y < -10 || x > SIZE.w + 10 || y > SIZE.h + 10) return null;
  const bottom = 3 * CH;
  if (y > bottom + 16) {
    if (x < ZW || x > ZW + 12 * CW) return null;
    return SPOTS.get(y < bottom + DH ? `dozen${1 + Math.floor((x - ZW) / (4 * CW) - 1e-9)}` : EVEN[Math.floor((x - ZW) / (2 * CW) - 1e-9)][0]) ?? null;
  }
  if (x > ZW + 12 * CW + 4) return y < bottom ? SPOTS.get(`column${3 - Math.min(2, Math.max(0, Math.floor(y / CH)))}`) : null;
  if (x < ZW - 14) return y < bottom ? SPOTS.get("0") : null;
  // Among the numbers: a line only near it, so that a number is easily hit.
  let best = null, near = Infinity;
  const c = Math.min(11, Math.max(0, Math.floor((x - ZW) / CW))), r = Math.min(2, Math.max(0, Math.floor(y / CH))), dx = x - ZW - c * CW, dy = y - r * CH;
  const side = dx < 14 ? 0 : dx > CW - 14 ? 1 : 0.5, edge = dy < 22 ? 0 : dy > CH - 22 ? 1 : 0.5, u = ZW + (c + side) * CW, v = (r + edge) * CH;
  for (const s of SPOTS.values()) { const d = Math.hypot(s.x - u, s.y - v); if (d < near) { near = d; best = s; } }
  return near < 1 ? best : SPOTS.get(String(c * 3 + 3 - r));
}

/** Bets that make each other pointless: together one always wins what the other loses, and only the zero is left (Klaus). */
const AGAINST = [["red", "black"], ["odd", "even"], ["low", "high"], ["dozen1", "dozen2", "dozen3"], ["column1", "column2", "column3"]];
/** Why a player who has bets on `has` may not bet on `to`, or null. @param {Set<string>} has @param {string} to */
export function against(has, to) {
  const g = AGAINST.find((l) => l.includes(to));
  if (!g || !g.every((x) => x === to || has.has(x))) return null;
  return g.length === 2 ? `${g.map((x) => SPOTS.get(x).name).join(" and ")} together can’t win.` : `All three ${to.startsWith("dozen") ? "dozens" : "columns"} together can’t win.`;
}

/** Who has bet there, the most first: on the field itself, and on its lines when it is a number (then `on` names those). Chips a finger
 *  moved wait for a yes; `note` says so. @param {string} id @param {{ seat: number, spot: string, amount: number }[]} bets @param {{ seat: number, from: string | null, to: string | null, amount: number }[]} asks */
export function whoBet(id, bets, asks = []) {
  const at = SPOTS.get(id), out = new Map(), here = (spot) => spot !== null && (spot === id || (at.kind === "number" && SPOTS.get(spot).n.length < 7 && SPOTS.get(spot).n.includes(at.n[0])));
  const add = (seat, spot, amount, note = "") => { const k = `${seat}|${spot}|${note}`, q = out.get(k); if (q) q.amount += amount; else out.set(k, { seat, amount, on: spot === id ? "" : SPOTS.get(spot).name, note }); };
  for (const b of bets) if (here(b.spot)) add(b.seat, b.spot, b.amount);
  for (const a of asks) {
    if (here(a.from)) { add(a.seat, a.from, -a.amount); add(a.seat, a.from, a.amount, a.to === null ? "about to be taken back" : "about to move"); }
    if (here(a.to)) add(a.seat, a.to, a.amount, `${a.from ? `from ${SPOTS.get(a.from).name}, ` : ""}waiting for a yes`);
  }
  return [...out.values()].filter((b) => b.amount > 0).sort((a, b) => (a.note ? 1 : 0) - (b.note ? 1 : 0) || (a.on ? 1 : 0) - (b.on ? 1 : 0) || b.amount - a.amount);
}
/** The chips that make up an amount, the largest first. @param {number} amount @returns {number[]} */
export const chipsOf = (amount) => { const out = []; for (const v of [500, 100, 50, 10]) for (; amount >= v; amount -= v) out.push(v); return out; };
