// The card library (D-469): playing cards for boards and phones, in several designs. A game says which cards it plays with, which
// designs it offers and what else it needs; it never gets a design it did not pick.
//
//   import { cardSet } from "/shared/cards.js";            // and useStyles("/shared/cards.css")
//   const CARDS = cardSet({ deck: 32, designs: ["classic", "travel"], ratio: 1.5 });
//   CARDS.card("Qh", { design: info.prefs?.cards })        // markup; its width is the style --w of whatever it lies in
//   CARDS.card("back"), CARDS.card(null)                   // a card face down, an empty place
//
// Cards are named as in the rules' SDK (@game-table/sdk/cards): rank 2–9, T, J, Q, K, A, then suit c, d, h, s ("Td"). Every
// design has all 52 cards; tests/cards.test.ts and scripts/e2e/cards.py check that.

export const RANKS = "23456789TJQKA";
export const SUITS = "cdhs";
/** Every design of the library. A game picks from them (`cardSet`). */
export const DESIGNS = [
  { id: "classic", name: "Classic", hint: "Ivory, with painted kings, queens and pages." },
  { id: "modern", name: "Modern", hint: "Very large signs, and a color of its own for each suit." },
  { id: "travel", name: "Travel posters", hint: "Every suit another journey: the lake, the desert, the tulip fields, the sea." },
  { id: "sky", name: "Night sky", hint: "Constellations on a dark sky." },
];

/** The library's backs: the quiet one in each design's colour, and pictures (`art`, for a game that draws a back itself). */
export const BACKS = [
  { id: "plain", name: "Plain", hint: "One quiet colour that goes with the cards." },
  { id: "lattice", name: "Blue lattice", hint: "A blue ornamental lattice.", art: "/shared/cards/backs/lattice.webp" },
  { id: "skylar", name: "Skylar Technology", hint: "An ornament round the Skylar Technology S mark.", art: "/shared/cards/backs/skylar.webp" },
];

/** The ranks of a usual deck: 52 cards, 36 (from the six), 32 (from the seven), 24 (from the nine), 20 (from the ten). */
const FROM = { 52: "2", 36: "6", 32: "7", 24: "9", 20: "T" };
/**
 * The cards of a deck, as the SDK's `newDeck` makes them: its number of cards, or its ranks ("A23456"), `without` some: ranks
 * ("2") or single cards ("Qs").
 */
export function deckOf(size = 52, without = []) {
  const ranks = typeof size === "string" ? [...size] : Object.hasOwn(FROM, size) ? [...RANKS.slice(RANKS.indexOf(FROM[size]))] : null;
  if (!ranks?.length || ranks.some((r) => !RANKS.includes(r)) || new Set(ranks).size !== ranks.length) throw new Error(`no such deck: ${size}`);
  for (const x of without) if (!RANKS.includes(x) && !isUsual(x)) throw new Error(`no such card or rank: ${x}`);
  return [...SUITS].flatMap((s) => ranks.map((r) => r + s)).filter((c) => !without.includes(c) && !without.includes(c[0]));
}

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
const isUsual = (c) => typeof c === "string" && c.length === 2 && RANKS.includes(c[0]) && SUITS.includes(c[1]);
/** "queen of hearts" */
export const cardName = (c) => `${RANK[c[0]] ?? c[0]} of ${WORD[c[1]]}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);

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
  if (face === "modern") return court ? `<span class="gtc-crown"><svg viewBox="0 0 100 82" aria-hidden="true"><path d="${CROWN[r]}"/></svg></span><span class="gtc-big">${suit(s)}</span>` : `<span class="gtc-big">${suit(s)}</span>`;
  if (court) {
    const at = `background-position:${(COLUMN[s] * 100) / 3}% ${ROW[r] * 50}%`;
    return face === "classic" ? `<span class="gtc-court"><i style="${at}"></i><i style="${at}"></i></span>` : `<span class="gtc-court"><i style="${at}"></i></span>`;
  }
  if (face === "travel") return `<span class="gtc-rays"></span><span class="gtc-num${r === "6" || r === "9" ? " line" : r === "T" ? " ten" : ""}">${r === "T" ? "10" : r}</span>`;
  const p = PIPS[r];
  // The night sky joins its lights to a figure.
  const lines = face === "sky" && p.length > 1 ? `<svg class="gtc-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")}"/></svg>` : "";
  return `<span class="gtc-pips${r === "A" ? " ace" : ""}">${lines}${p.map(([x, y]) => `<i style="left:${x * 100}%;top:${y * 100}%"${y > 0.5 && face === "classic" ? ' class="down"' : ""}>${suit(s)}</i>`).join("")}</span>`;
}

/**
 * The cards of one game.
 * - `designs`: the ids of the designs the game offers, its own standard first. There is no default: a game picks.
 * - `deck` (52): how many cards (52, 36, 32, 24, 20), or its ranks ("A23456").
 * - `without`: ranks ("2") or cards ("Qs") that are left out of it.
 * - `ratio` (1.4): a card's height for a width of 1.
 * - `extras`: the game's own cards by name, e.g. `{ joker: { name: "Joker", sign: "★", art: url, ink: "#6a2c91" } }`. They have
 *   the frame of the chosen design: `sign` (a letter or two) stands in the corners, `art` (a picture's address) or `mark`
 *   (markup, such as an SVG) in the middle, `ink` is their colour. `face` (a picture's address) is a whole card without a frame.
 * - `replace`: other looks for usual cards, described like `extras`: `{ Qh: { art: url } }` puts another picture on the queen of
 *   hearts. It stays the queen of hearts: its corners and its name are its own unless `sign` or `name` say otherwise.
 * - `backs` (["plain"]): the backs the game offers, its standard first: ids of the library's, or its own, `{ id, name, art }`.
 * - `read`: turns the game's own names of cards into the library's, for a game that has others.
 */
export function cardSet({ designs, deck = 52, without = [], ratio = 1.4, extras = {}, replace = {}, backs = ["plain"], read = (c) => c }) {
  if (!designs?.length) throw new Error("cardSet: pick the designs the game offers");
  const offered = designs.map((id) => DESIGNS.find((d) => d.id === id) ?? fail(`cardSet: no design "${id}"`));
  for (const x of Object.keys(extras)) if (isUsual(x) || x === "back") fail(`cardSet: "${x}" is a card already`);
  const cards = [...deckOf(deck, without), ...Object.keys(extras)], known = new Set(cards), special = { ...extras, ...replace };
  for (const x of Object.keys(replace)) if (!isUsual(x) || !known.has(x)) fail(`cardSet: "${x}" is not in the deck`);
  const rear = backs.map((b) => (typeof b === "string" ? BACKS.find((x) => x.id === b) ?? fail(`cardSet: no back "${b}"`) : b));
  if (!rear.length || rear.some((b) => !b.id || (!b.art && b.id !== "plain"))) fail("cardSet: a back needs an id and a picture");
  const back = (id) => (rear.some((b) => b.id === id) ? id : rear[0].id);
  const design = (id) => (offered.some((d) => d.id === id) ? id : offered[0].id);
  const style = (more = "") => (ratio === 1.4 && !more ? "" : ` style="${ratio === 1.4 ? "" : `--ratio:${ratio};`}${more}"`);

  /** A card as markup. `design`: one of the offered ones, else the standard; `back`: the same for the backs; `cls`: more classes. */
  function card(c, opts = {}) {
    const cls = opts.cls ? ` ${opts.cls}` : "", look = design(opts.design);
    if (c === null || c === undefined || c === "") return `<div class="gtc empty${cls}"${style()}></div>`;
    const id = c === "back" ? c : read(c);
    // Anything that is not one of the game's cards is drawn as a back: a name from another phone never becomes markup.
    if (id === "back" || !known.has(id)) {
      const b = rear.find((x) => x.id === back(opts.back));
      return `<div class="gtc back ${b.art ? "art" : `b-${look}`}${cls}"${style(b.art ? `--art:url('${esc(b.art)}')` : "")}></div>`;
    }
    const own = Object.hasOwn(special, id) ? special[id] : null, usual = isUsual(id), says = esc(own?.name ?? (usual ? cardName(id) : id));
    if (own?.face) return `<div class="gtc whole${cls}" role="img" aria-label="${says}"${style(`--art:url('${esc(own.face)}')`)}></div>`;
    const [r, s] = usual ? id : ["", "x"], sign = own?.sign ?? null, ten = r === "T" && sign === null ? " ten" : "";
    const index = sign !== null || !usual ? esc(sign ?? "") : `${r === "T" ? "10" : r}${suit(s)}`;
    const middle = own && (own.art || own.mark || !usual) ? `${look === "travel" ? `<span class="gtc-rays"></span>` : ""}<span class="gtc-own">${own.mark ?? (own.art ? `<img src="${esc(own.art)}" alt="" draggable="false">` : "")}</span>` : field(id, look);
    return `<div class="gtc gtc-${look} s-${s}${cls}" role="img" aria-label="${says}"${style(own?.ink ? `--own-ink:${own.ink}` : "")}>${middle}<b class="gtc-ix${ten}">${index}</b><b class="gtc-ix turned${ten}">${index}</b></div>`;
  }
  return {
    /** The names of all the game's cards, its own ones last. */
    cards,
    /** The designs it offers, `{ id, name, hint }`. */
    designs: offered,
    /** The design to use for a saved or foreign id: it, if the game offers it, else the standard. */
    design,
    /** The offered designs as options of a board's setting (type "choice"). */
    options: () => choices(offered),
    /** The backs it offers, `{ id, name, hint, art }`, the one to use for an id, and their options: as for the designs. */
    backs: rear,
    back,
    backOptions: () => choices(rear),
    card,
  };
}
const choices = (list) => list.map((d) => ({ value: d.id, label: d.name ?? d.id, ...(d.hint ? { hint: d.hint } : {}) }));
const fail = (why) => { throw new Error(why); };
