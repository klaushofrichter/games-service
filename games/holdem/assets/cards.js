// The playing cards of Hold'em's board and phones (D-468): four faces, all with the same large corner index, so a card
// is read the same way in each. The board's settings choose the table's face; a phone may choose its own.
export const FACES = [
  { id: "classic", name: "Classic", hint: "Ivory, with painted kings, queens and pages." },
  { id: "modern", name: "Modern", hint: "Very large signs, and a color of its own for each suit." },
  { id: "travel", name: "Travel posters", hint: "Every suit another journey: the lake, the desert, the tulip fields, the sea." },
  { id: "sky", name: "Night sky", hint: "Constellations on a dark sky." },
];
export const faceId = (id) => (FACES.some((f) => f.id === id) ? id : "classic");

/** The suits, 100 × 100. */
const SHAPE = {
  c: "M50 6c-12.700 0-23 10.300-23 23 0 6.400 2.600 12.200 6.900 16.400A23 23 0 1 0 45.500 74c-.600 8.500-4.500 14.500-12.500 20h34c-8-5.500-11.900-11.500-12.500-20a23 23 0 1 0 11.600-28.600A23 23 0 0 0 73 29c0-12.700-10.300-23-23-23z",
  d: "M50 4C59 21 71 37 85 50 71 63 59 79 50 96 41 79 29 63 15 50 29 37 41 21 50 4z",
  h: "M50 93C36 77 8 60 8 34 8 19 19 9 31 9c9 0 16 5 19 13C53 14 60 9 69 9c12 0 23 10 23 25 0 26-28 43-42 59z",
  s: "M50 5C61 22 91 38 91 60a20.500 20.500 0 0 1-37 12.200C54.500 81 58.500 88.500 67 95H33c8.500-6.500 12.500-14 13-22.800A20.500 20.500 0 0 1 9 60C9 38 39 22 50 5z",
};
export const suit = (s) => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${SHAPE[s]}"/></svg>`;
const WORD = { c: "clubs", d: "diamonds", h: "hearts", s: "spades" };
const RANK = { T: "10", J: "jack", Q: "queen", K: "king", A: "ace" };
export const cardName = (c) => `${RANK[c[0]] ?? c[0]} of ${WORD[c[1]]}`;

/** Where the pips lie, in parts of the field: columns 0, 1/2, 1; those in the lower half stand on their head. */
const L = 0, M = 0.5, R = 1;
const PIPS = {
  2: [[M, 0], [M, 1]], 3: [[M, 0], [M, 0.5], [M, 1]], 4: [[L, 0], [R, 0], [L, 1], [R, 1]], 5: [[L, 0], [R, 0], [M, 0.5], [L, 1], [R, 1]],
  6: [[L, 0], [R, 0], [L, 0.5], [R, 0.5], [L, 1], [R, 1]], 7: [[L, 0], [R, 0], [M, 0.25], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  8: [[L, 0], [R, 0], [M, 0.25], [L, 0.5], [R, 0.5], [M, 0.75], [L, 1], [R, 1]], 9: [[L, 0], [R, 0], [L, 0.33], [R, 0.33], [M, 0.5], [L, 0.67], [R, 0.67], [L, 1], [R, 1]],
  T: [[L, 0], [R, 0], [M, 0.17], [L, 0.33], [R, 0.33], [L, 0.67], [R, 0.67], [M, 0.83], [L, 1], [R, 1]], A: [[M, 0.5]],
};
const COLUMN = { c: 0, d: 1, h: 2, s: 3 }, ROW = { J: 0, Q: 1, K: 2 };
const CROWN = { J: "M20 62h60v12H20zM26 56 34 30l16 14 16-14 8 26z", Q: "M18 62h64v12H18zM20 56 16 28l18 14 16-22 16 22 18-14-4 28z", K: "M16 62h68v12H16zM18 56 14 30l20 12 10-18V8h12v16l10 18 20-12-4 26z" };

function field(c, face) {
  const [r, s] = c, court = r in ROW;
  if (face === "modern") return court ? `<span class="hc-crown"><svg viewBox="0 0 100 82" aria-hidden="true"><path d="${CROWN[r]}"/></svg></span><span class="hc-big">${suit(s)}</span>` : `<span class="hc-big">${suit(s)}</span>`;
  if (court) {
    const at = `background-position:${(COLUMN[s] * 100) / 3}% ${ROW[r] * 50}%`;
    return face === "classic" ? `<span class="hc-court"><i style="${at}"></i><i style="${at}"></i></span>` : `<span class="hc-court"><i style="${at}"></i></span>`;
  }
  if (face === "travel") return `<span class="hc-rays"></span><span class="hc-num${r === "6" || r === "9" ? " line" : r === "T" ? " ten" : ""}">${r === "T" ? "10" : r}</span>`;
  const p = PIPS[r];
  // The night sky joins its lights to a figure.
  const lines = face === "sky" && p.length > 1 ? `<svg class="hc-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")}"/></svg>` : "";
  return `<span class="hc-pips${r === "A" ? " ace" : ""}">${lines}${p.map(([x, y]) => `<i style="left:${x * 100}%;top:${y * 100}%"${y > 0.5 && face === "classic" ? ' class="down"' : ""}>${suit(s)}</i>`).join("")}</span>`;
}

/** A card as markup; its width is --w. `c`: "Qh", "back", or nothing for an empty place. */
export function card(c, opts = {}) {
  const cls = opts.cls ?? "";
  if (!c) return `<div class="hc empty ${cls}"></div>`;
  // The back: a quiet one in the design's colour, or the picture of the train.
  if (c === "back") return `<div class="hc back ${opts.picture ? "train" : `b-${faceId(opts.face)}`} ${cls}"></div>`;
  const face = faceId(opts.face), [r, s] = c, index = `${r === "T" ? "10" : r}${suit(s)}`;
  return `<div class="hc f-${face} s-${s} ${cls}" role="img" aria-label="${cardName(c)}">${field(c, face)}<b class="hc-ix${r === "T" ? " ten" : ""}">${index}</b><b class="hc-ix turned${r === "T" ? " ten" : ""}">${index}</b></div>`;
}
