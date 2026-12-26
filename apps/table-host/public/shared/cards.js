// The card library (D-469): playing cards for boards and phones, in several designs. A game says which cards it plays with, which
// designs it offers and what else it needs; it never gets a design it did not pick.
//
//   import { cardSet } from "/shared/cards.js";            // and useStyles("/shared/cards.css")
//   const CARDS = cardSet({ deck: 32, designs: ["classic", "travel"], ratio: 1.5 });
//   CARDS.card("Qh", { design: info.prefs?.cards })        // markup; its width is the style --w of whatever it lies in
//   CARDS.card("back"), CARDS.card(null)                   // a card face down, an empty place
//
// Cards are named as in the rules' SDK (@game-table/sdk/cards): rank 2–9, T, J, Q, K, A, then suit c, d, h, s ("Td"). Every
// design has all 52 cards and jokers ("X1", "X2", …); tests/cards.test.ts and scripts/e2e/cards.py check that.

export const RANKS = "23456789TJQKA";
export const SUITS = "cdhs";
/** Every design of the library. A game picks from them (`cardSet`). */
export const DESIGNS = [
  { id: "classic", name: "Classic", hint: "Ivory, with painted kings, queens and pages." },
  { id: "modern", name: "Modern", hint: "Very large signs, and a color of its own for each suit." },
  { id: "travel", name: "Travel posters", hint: "Every suit another journey: the lake, the desert, the tulip fields, the sea." },
  { id: "sky", name: "Night sky", hint: "Constellations on a dark sky." },
  { id: "english", name: "English pattern", hint: "The kings, queens and jacks most of the world plays with." },
  { id: "berlin", name: "Berlin pattern", hint: "The German cards: Bube, Dame and König, marked B, D, K." },
  { id: "mosaic", name: "Mosaic", hint: "Green and gold, with tiled court cards." },
  { id: "botanical", name: "Botanical", hint: "A flower for every rank." },
  { id: "linea", name: "Linea", hint: "Line drawings in each suit's colour." },
  { id: "speakeasy", name: "Speakeasy", hint: "Sketches from the twenties on old paper." },
];

/**
 * A card's height for a width of 1. Only these: poker cards, Skat cards and bridge cards. Pictures are cut at the edges to fit
 * them, never squeezed or stretched, and scripts/e2e/cards.py looks at every card in each.
 */
export const RATIOS = [1.4, 1.5, 1.56];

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
 * ("2") or single cards ("Qs"), and with `jokers` of them at the end ("X1", "X2", …; up to four).
 */
export function deckOf(size = 52, without = [], jokers = 0) {
  const ranks = typeof size === "string" ? [...size] : Object.hasOwn(FROM, size) ? [...RANKS.slice(RANKS.indexOf(FROM[size]))] : null;
  if (!ranks?.length || ranks.some((r) => !RANKS.includes(r)) || new Set(ranks).size !== ranks.length) throw new Error(`no such deck: ${size}`);
  if (![0, 1, 2, 3, 4].includes(jokers)) throw new Error(`not so many jokers: ${jokers}`);
  for (const x of without) if (!RANKS.includes(x) && !isUsual(x)) throw new Error(`no such card or rank: ${x}`);
  return [...SUITS].flatMap((s) => ranks.map((r) => r + s)).filter((c) => !without.includes(c) && !without.includes(c[0])).concat(Array.from({ length: jokers }, (_, k) => `X${k + 1}`));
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
const isJoker = (c) => typeof c === "string" && /^X[1-4]$/.test(c);
/** "queen of hearts"; the second and fourth joker are the black ones. */
export const cardName = (c) => isJoker(c) ? (c === "X1" || c === "X3" ? "joker" : "black joker") : `${RANK[c[0]] ?? c[0]} of ${WORD[c[1]]}`;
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
/** Where a row of figures begins in a sheet that is drawn a little higher than its place (302.4 %, cards.css): each loses its last line, which is pale. */
const BEGINS = { J: 0, Q: 49.8, K: 99.6 };
const CROWN = { J: "M20 62h60v12H20zM26 56 34 30l16 14 16-14 8 26z", Q: "M18 62h64v12H18zM20 56 16 28l18 14 16-22 16 22 18-14-4 28z", K: "M16 62h68v12H16zM18 56 14 30l20 12 10-18V8h12v16l10 18 20-12-4 26z" };

const ART = "/shared/cards/";
const picture = (file, cls) => `<img class="${cls}" src="${ART}${file}.webp" alt="" draggable="false">`;
const FLOWERS = { A: "Daisy", 2: "California Poppy", 3: "Bluebell", 4: "Wallflower", 5: "Sweet Violet", 6: "Cornflower", 7: "Foxglove", 8: "Primrose", 9: "Marigold", T: "Lavender", J: "Thistle", Q: "Rose", K: "Sunflower" };
const file = (r) => (r === "T" ? "10" : r.toLowerCase());
/** Letters on the court cards that are not the usual J, Q, K: Bube, Dame, König. */
const LETTERS = { berlin: { J: "B", Q: "D" } };
/** Designs whose jacks, queens and kings are one sheet (cards/<id>.webp, four suits by three ranks): the upper half, shown twice, or a whole picture. */
const HALVES = ["classic", "english", "berlin"];

/** Designs that also have the four colours of tournament cards: clubs black, spades green, hearts red, diamonds orange (D-481). */
const FOUR = ["classic", "english", "berlin"];

/** What lies between a card's corners. */
function field(c, face, four = false) {
  const [r, s] = c, court = r in ROW;
  if (face === "modern") return court ? `<span class="gtc-crown"><svg viewBox="0 0 100 82" aria-hidden="true"><path d="${CROWN[r]}"/></svg></span><span class="gtc-big">${suit(s)}</span>` : `<span class="gtc-big">${suit(s)}</span>`;
  if (face === "botanical") return `${picture(`botanical-${file(r)}`, "gtc-flower")}<span class="gtc-caption">${FLOWERS[r]}</span>`;
  if (face === "mosaic" || face === "linea" || face === "speakeasy") {
    if (!court) return `<span class="gtc-pip${r === "A" ? " ace" : ""}">${suit(s)}</span>`;
    // Linea's drawing is a mask: its colour comes from the suit.
    return face === "linea" ? `<span class="gtc-mask" style="--art:url(${ART}linea-${file(r)}.webp)"></span>` : picture(`${face}-${file(r)}`, "gtc-scene");
  }
  if (court) {
    // The English figures carry their suit: green spades and orange diamonds are a sheet of their own, of these two columns.
    if (four && face === "english" && (s === "d" || s === "s")) { const at = `background-position:${s === "d" ? 0 : 100}% ${BEGINS[r]}%`; return `<span class="gtc-court recolored"><i style="${at}"></i><i style="${at}"></i></span>`; }
    // Classic shows the middle of its half figures, which are wider than its narrow frame; the others all of a picture.
    const across = face === "classic" ? [7.4, 35.8, 64.2, 92.6][COLUMN[s]] : (COLUMN[s] * 100) / 3, at = `background-position:${across}% ${face === "english" || face === "berlin" ? BEGINS[r] : ROW[r] * 50}%`;
    return HALVES.includes(face) ? `<span class="gtc-court"><i style="${at}"></i><i style="${at}"></i></span>` : `<span class="gtc-court"><i style="${at}"></i></span>`;
  }
  if (face === "travel") return `<span class="gtc-rays"></span><span class="gtc-num${r === "6" || r === "9" ? " line" : r === "T" ? " ten" : ""}">${r === "T" ? "10" : r}</span>`;
  const p = PIPS[r];
  // The night sky joins its lights to a figure.
  const lines = face === "sky" && p.length > 1 ? `<svg class="gtc-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")}"/></svg>` : "";
  return `<span class="gtc-pips${r === "A" ? " ace" : ""}">${lines}${p.map(([x, y]) => `<i style="left:${x * 100}%;top:${y * 100}%"${y > 0.5 && HALVES.includes(face) ? ' class="down"' : ""}>${suit(s)}</i>`).join("")}</span>`;
}

const CAP = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M22 66C20 44 12 34 6 40a7 7 0 1 1-4-8C10 18 30 22 38 40 38 24 44 10 58 6a7 7 0 1 1 5 8c-7 4-9 14-5 26 10-18 28-20 38-6a7 7 0 1 1-5 8c-8-6-14 4-15 24z"/><path d="M20 72h58v14a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z"/></svg>`;
/** What a joker shows in each design: a picture of its own (cards/joker-<id>.webp); the modern one a fool's cap. */
function fool(face) {
  if (face === "modern") return `<span class="gtc-big gtc-jk">${CAP}</span>`;
  if (face === "linea") return `<span class="gtc-mask gtc-jk" style="--art:url(${ART}joker-linea.webp)"></span>`;
  if (face === "botanical") return `${picture("joker-botanical", "gtc-flower gtc-jk")}<span class="gtc-caption">Heartsease</span>`;
  if (face === "mosaic" || face === "speakeasy") return picture(`joker-${face}`, "gtc-scene gtc-jk");
  if (face === "english" || face === "berlin") return picture(`joker-${face}`, "gtc-figure gtc-jk");
  const at = `background-image:url(${ART}joker-${face}.webp);background-size:100% 100%`;
  return `<span class="gtc-court gtc-jk"><i style="${at}"></i>${face === "classic" ? `<i style="${at}"></i>` : ""}</span>`;
}

/**
 * The cards of one game.
 * - `designs`: the ids of the designs the game offers, its own standard first. There is no default: a game picks.
 * - `deck` (52): how many cards (52, 36, 32, 24, 20), or its ranks ("A23456").
 * - `jokers` (0): how many jokers ("X1", "X2", …, up to 4) come to it. Every second one is black.
 * - `without`: ranks ("2") or cards ("Qs") that are left out of it.
 * - `ratio` (1.4): a card's height for a width of 1, one of RATIOS: 1.4, 1.5 or 1.56.
 * - `strip` (false): for cards that lie on one another from above, as in the columns of a solitaire: number and suit stand side by
 *   side in the top quarter of the card, in every design, and always in red or black (light or red on a dark card).
 * - `extras`: the game's own cards by name, e.g. `{ wild: { name: "Wild card", sign: "★", art: url, ink: "#6a2c91" } }`. They have
 *   the frame of the chosen design: `sign` (a letter or two) stands in the corners, `art` (a picture's address) or `mark`
 *   (markup, such as an SVG) in the middle, `ink` is their colour. `face` (a picture's address) is a whole card without a frame.
 * - `replace`: other looks for usual cards, described like `extras`: `{ Qh: { art: url } }` puts another picture on the queen of
 *   hearts. It stays the queen of hearts: its corners and its name are its own unless `sign` or `name` say otherwise.
 * - `backs` (["plain"]): the backs the game offers, its standard first: ids of the library's, or its own, `{ id, name, art }`.
 * - `read`: turns the game's own names of cards into the library's, for a game that has others.
 */
export function cardSet({ designs, deck = 52, jokers = 0, without = [], ratio = 1.4, strip = false, extras = {}, replace = {}, backs = ["plain"], read = (c) => c }) {
  if (!designs?.length) throw new Error("cardSet: pick the designs the game offers");
  if (!RATIOS.includes(ratio)) throw new Error(`cardSet: cards are ${RATIOS.join(", ")} times as high as wide, not ${ratio}`);
  const offered = designs.map((id) => DESIGNS.find((d) => d.id === id) ?? fail(`cardSet: no design "${id}"`));
  for (const x of Object.keys(extras)) if (isUsual(x) || isJoker(x) || x === "back") fail(`cardSet: "${x}" is a card already`);
  const cards = [...deckOf(deck, without, jokers), ...Object.keys(extras)], known = new Set(cards), special = { ...extras, ...replace };
  for (const x of Object.keys(replace)) if (!(isUsual(x) || isJoker(x)) || !known.has(x)) fail(`cardSet: "${x}" is not in the deck`);
  const rear = backs.map((b) => (typeof b === "string" ? BACKS.find((x) => x.id === b) ?? fail(`cardSet: no back "${b}"`) : b));
  if (!rear.length || rear.some((b) => !b.id || (!b.art && b.id !== "plain"))) fail("cardSet: a back needs an id and a picture");
  const back = (id) => (rear.some((b) => b.id === id) ? id : rear[0].id);
  const design = (id) => (offered.some((d) => d.id === id) ? id : offered[0].id);
  const style = (more = "") => (ratio === 1.4 && !more ? "" : ` style="${ratio === 1.4 ? "" : `--ratio:${ratio};`}${more}"`);

  /** A card as markup. `design`: one of the offered ones, else the standard; `back`: the same for the backs; `four`: suits in four
   * colours, as on tournament cards, in the designs that have them (Classic, English, Berlin); `cls`: more classes. */
  function card(c, opts = {}) {
    const look = design(opts.design), four = !!opts.four && FOUR.includes(look), cls = `${strip ? " strip" : ""}${opts.cls ? ` ${opts.cls}` : ""}`;
    if (c === null || c === undefined || c === "") return `<div class="gtc empty${cls}"${style()}></div>`;
    const id = c === "back" ? c : read(c);
    // Anything that is not one of the game's cards is drawn as a back: a name from another phone never becomes markup.
    if (id === "back" || !known.has(id)) {
      const b = rear.find((x) => x.id === back(opts.back));
      return `<div class="gtc back ${b.art ? "art" : `b-${look}`}${cls}"${style(b.art ? `--art:url('${esc(b.art)}')` : "")}></div>`;
    }
    const own = Object.hasOwn(special, id) ? special[id] : null, usual = isUsual(id), joker = isJoker(id), says = esc(own?.name ?? (usual || joker ? cardName(id) : id));
    if (own?.face) return `<div class="gtc whole${cls}" role="img" aria-label="${says}"${style(`--art:url('${esc(own.face)}')`)}></div>`;
    const [r, s] = usual ? id : ["", joker ? (id === "X1" || id === "X3" ? "j" : "k") : "x"], sign = own?.sign ?? null, ten = r === "T" && sign === null ? " ten" : "";
    const word = joker && sign === null ? " word" : "";
    const index = word ? [..."JOKER"].map((x) => `<i>${x}</i>`).join("") : sign !== null || !usual ? esc(sign ?? "") : `${r === "T" ? "10" : LETTERS[look]?.[r] ?? r}${suit(s)}`;
    const middle = own && (own.art || own.mark || !(usual || joker)) ? `${look === "travel" ? `<span class="gtc-rays"></span>` : ""}<span class="gtc-own">${own.mark ?? (own.art ? `<img src="${esc(own.art)}" alt="" draggable="false">` : "")}</span>` : joker ? fool(look) : field(id, look, four);
    return `<div class="gtc gtc-${look} s-${s}${four ? " four" : ""}${cls}" role="img" aria-label="${says}"${style(own?.ink ? `--own-ink:${own.ink}` : "")}>${middle}<b class="gtc-ix${ten}${word}">${index}</b><b class="gtc-ix turned${ten}${word}">${index}</b></div>`;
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
