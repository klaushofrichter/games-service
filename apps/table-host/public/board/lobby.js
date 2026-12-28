// The lobby (D-509): the game in view large, with its poster and what it is about, over a ribbon of all the games that
// moves freely with the finger, round and round. A game brings its own pictures and line in its manifest (`poster`);
// for one that doesn't, the lobby makes do with its rules for players (their first sentence, "In short", a cover
// picture) or a picture of the house. The arithmetic and the reading are here, without the page, so that tests can
// check them; lobby-view.js draws.

// ---------- the ribbon ----------

/** A card of the ribbon and the gap to the next (px on the 1920 × 1080 board). */
export const CARD_WIDTH = 200;
export const CARD_GAP = 14;
export const CARD_STRIDE = CARD_WIDTH + CARD_GAP;
/** Where the ribbon rests: its first card this far (px) from the view's edge, clear of the arrow there. */
export const RIBBON_LEAD = 60;
/** A finger that moved less than this (px) has tapped, not dragged. */
export const DRAG_START = 12;
/** How a let-go ribbon runs out: its speed falls to 1/e in this time (ms). */
export const GLIDE_MS = 320;
/** Slower than this (px per ms) the ribbon is at rest. */
export const REST_SPEED = 0.02;

/** `x` taken round into 0 … length. */
export const wrap = (x, length) => (length > 0 ? ((x % length) + length) % length : 0);

/**
 * Whether the ribbon goes round: its cards are longer than what shows by a card or more, so no card is ever in sight
 * twice. A shorter ribbon stands still, its cards in the middle.
 */
export const goesRound = (count, view, stride = CARD_STRIDE) => count > 0 && count * stride >= view + stride;

/**
 * Where card `i` of `count` lies along the track (px from its start) while the ribbon is at `x`: its own place,
 * i · stride, moved by whole rounds so that it is the copy within one round from a card's stride before the view. The
 * track itself is moved by -x, so only a card that goes round changes its place.
 */
export function cardPlace(i, count, x, stride = CARD_STRIDE) {
  const length = count * stride;
  const base = i * stride;
  return base + Math.ceil((x - stride - base) / length) * length;
}

/** Where a ribbon that stands still starts, so that its cards are in the middle of the view. */
export const restStart = (count, view, stride = CARD_STRIDE, gap = CARD_GAP) => -Math.max(0, (view - (count * stride - gap)) / 2);

/**
 * Where the ribbon goes so that the card at `place` shows whole, `margin` px from the view's edge (clear of the
 * arrows): `x` itself when it already does.
 */
export function reveal(place, x, view, width = CARD_WIDTH, margin = RIBBON_LEAD) {
  if (place < x + margin) return place - margin;
  if (place + width > x + view - margin) return place + width - view + margin;
  return x;
}

/** How far back (ms) a finger's speed is measured when it lets go. */
export const FLICK_WINDOW_MS = 100;
/**
 * The finger's speed along the ribbon when it lets go (px per ms, negative toward the left), from its recent positions
 * `samples` ([{t, x}], oldest first) at time `now`: how far it moved over the last FLICK_WINDOW_MS (or since its first
 * sample, when younger); 0 when it has stood still that long. The window starts where the finger was then, the last
 * position before it (it stays there until it moves again): from the first sample inside the window, a finger held
 * still that twitched a few pixels as it lifted read as a flick (D-384).
 */
export function releaseSpeed(samples, now, windowMs = FLICK_WINDOW_MS) {
  const from = now - windowMs;
  const last = samples.at(-1);
  if (!last || last.t <= from) return 0;
  const before = samples.findLast((s) => s.t <= from);
  const start = before ? { t: from, x: before.x } : samples[0];
  const dt = now - start.t;
  return dt > 0 ? (last.x - start.x) / dt : 0;
}

/**
 * How far a let-go ribbon still runs (px, signed like `speed`, px per ms) and for how long (ms): its speed falls off
 * evenly, to 1/e every GLIDE_MS, until it is slower than REST_SPEED.
 */
export function glide(speed, tau = GLIDE_MS) {
  const fast = Math.abs(speed);
  if (!(fast > REST_SPEED)) return { distance: 0, ms: 0 };
  return { distance: speed * tau * (1 - REST_SPEED / fast), ms: Math.round(tau * Math.log(fast / REST_SPEED)) };
}
/** How far of `distance` a glide has run after `t` ms. */
export const glideAt = (distance, t, tau = GLIDE_MS) => distance * (1 - Math.exp(-t / tau));

/** How many cards an arrow moves the ribbon: what shows whole between the arrows, less one, so the last card in sight stays in sight. */
export const arrowCards = (view, stride = CARD_STRIDE, lead = RIBBON_LEAD) => Math.max(1, Math.floor((view - 2 * lead) / stride) - 1);
/** Where an arrow takes the ribbon from `x` (`step` ±1): that many cards on, to a place where a card starts at the lead. */
export const arrowTarget = (x, step, view, stride = CARD_STRIDE, lead = RIBBON_LEAD) =>
  Math.round((x + lead + step * arrowCards(view, stride, lead) * stride) / stride) * stride - lead;
/** A ribbon at rest keeps its numbers small: `x` taken round into one round from the lead. */
export const restAt = (x, count, stride = CARD_STRIDE, lead = RIBBON_LEAD) => wrap(x + lead, count * stride) - lead;

// ---------- what the rules for players say ----------

/** Markdown's marks taken out of a line: plain words. `**bold**` stays marked when `bold` is kept. */
export function plainText(text, { bold = false } = {}) {
  let s = String(text ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1");
  if (!bold) s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  return s.replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, "$1$2").replace(/\s+/g, " ").trim();
}

/** The first sentence of a paragraph. */
export function firstSentence(text) {
  const s = String(text ?? "").trim();
  const end = s.search(/[.!?](?=\s+[A-Z"“(])/);
  return end < 0 ? s : s.slice(0, end + 1);
}

/** A picture's path in the rules for players that the lobby may show: inside the game's `assets/`, a plain name. */
const coverPath = (path) => /^assets\/[\w./-]+$/.test(path) && !path.includes("..") && /(^|\/)cover\.(webp|jpe?g|png)$/i.test(path);

/**
 * What the lobby takes from a game's rules for players (how-to-play.md, developer guide section 11): the goal (the
 * first sentence under the title), the bullets of "In short" (with `**bold**` kept), and the cover picture, a picture
 * named `cover` in the game's assets (section 3). Any of them may be missing.
 */
export function rulesDigest(markdown) {
  const digest = { goal: "", inShort: [], cover: null };
  let section = "top";
  let paragraph = [];
  const endParagraph = () => {
    if (section === "top" && !digest.goal && paragraph.length) digest.goal = firstSentence(plainText(paragraph.join(" ")));
    paragraph = [];
  };
  for (const raw of String(markdown ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    for (const m of line.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) if (!digest.cover && coverPath(m[1])) digest.cover = m[1];
    const head = /^(#{1,6})\s+(.*)$/.exec(line);
    if (head) {
      endParagraph();
      if (head[1].length > 1) section = /^in short\b/i.test(head[2].trim()) ? "short" : "other";
      continue;
    }
    if (!line) {
      endParagraph();
      continue;
    }
    if (section === "short") {
      const bullet = /^[-*]\s+(.*)$/.exec(line);
      if (bullet) digest.inShort.push(plainText(bullet[1], { bold: true }));
      else if (digest.inShort.length && !/^[>|!]/.test(line)) digest.inShort[digest.inShort.length - 1] += ` ${plainText(line, { bold: true })}`;
    } else if (section === "top" && !/^(!\[|>|\||[-*]\s|\d+\.\s|---)/.test(line)) paragraph.push(line);
  }
  endParagraph();
  return digest;
}

// ---------- a game's pictures ----------

/** The pictures the lobby keeps for games that have none: felt, wood and brass, with nothing of any one game. */
export const HOUSE_PICTURES = ["house-pieces", "house-lamp", "house-fans", "house-board"];
export const housePictureUrl = (name) => `/board/lobby/${name}.webp`;

/**
 * The colours a house picture is turned to (degrees round the colour wheel): its own green and brass, or a little
 * toward red, olive or green. Farther round, wood and brass turn pink and violet.
 */
export const HOUSE_HUES = [0, 0, -24, 24, 50];

/** A number from a game's id that stays the same: which house picture it gets, and its colour. */
export function idNumber(id) {
  let h = 2166136261;
  for (const c of String(id)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

/**
 * A game's pictures for the lobby: `wide` beside the words (the lobby facing north or south), `square` behind them
 * (facing east or west; null: the wide one stands above the words), `card` on the ribbon. From its poster (`game.poster`,
 * addresses), else the cover of its rules for players (`digest`, once they are read), else one of the house pictures,
 * the same one every time, turned to a colour of its own (`hue`, degrees). A poster may have any of the three.
 */
export function gamePictures(game, digest) {
  const { wide, square, card } = game.poster ?? {};
  const cover = digest?.cover && game.howToPlay ? new URL(digest.cover, `http://x${game.howToPlay}`).pathname : undefined;
  const own = wide ?? cover ?? square;
  if (own) return { wide: own, square: square ?? null, card: card ?? own, house: false, hue: 0 };
  const n = idNumber(game.id);
  const url = housePictureUrl(HOUSE_PICTURES[n % HOUSE_PICTURES.length]);
  return { wide: url, square: null, card: card ?? url, house: true, hue: HOUSE_HUES[(n >>> 8) % HOUSE_HUES.length] };
}

/** A need in the few words that fit on the poster: what explains it in brackets stays on the chosen game's screen. */
export const shortNeed = (need) => String(need ?? "").replace(/\s*\([^)]*\)\s*$/, "");
/** Why a game can't be chosen now, as short: how many are too many (its players stand beside it), or no AI players. */
export function blockedNote({ room, reasons }) {
  if (room?.remove) return `${room.remove} too many at the table`;
  if (room?.ai) return "Plays without AI players";
  const why = shortNeed(reasons?.[0]);
  return why && why[0].toUpperCase() + why.slice(1);
}
/**
 * How many lines of the description and of the goal the poster shows, from all of them to none: the first step at
 * which everything fits is taken, so the button is never cut off however low the frame is.
 */
export const COPY_STEPS = [[3, 2], [2, 2], [1, 2], [0, 2], [0, 1], [0, 0]];
/**
 * A picture's own colour, for the glow behind the game in view: the mean of its pixels (`data`: RGBA bytes of a small
 * copy), the colourful and bright ones counting most, turned by `turn` degrees as the picture is shown, and brought
 * to a middle lightness. "" for no pixels.
 */
export function moodColor(data, turn = 0) {
  let r = 0, g = 0, b = 0, sum = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const weight = ((max - Math.min(data[i], data[i + 1], data[i + 2])) * max) / 255 + 1;
    (r += data[i] * weight), (g += data[i + 1] * weight), (b += data[i + 2] * weight), (sum += weight);
  }
  if (!sum) return "";
  (r /= sum * 255), (g /= sum * 255), (b /= sum * 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const light = (max + min) / 2;
  const hue = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const sat = d ? d / (1 - Math.abs(2 * light - 1)) : 0;
  return `hsl(${Math.round((((hue * 60 + turn) % 360) + 360) % 360)} ${Math.round(Math.min(70, Math.max(d ? 30 : 0, sat * 100)))}% 58%)`;
}

/** The letters a card without a picture of its own shows: the first letter of the first two words of the name. */
export const monogram = (name) =>
  String(name ?? "")
    .split(/[\s-]+/)
    .map((w) => [...w].find((c) => /[\p{L}\p{N}]/u.test(c)) ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

// ---------- the tour ----------

/** Nobody touched the board this long (ms): the lobby starts showing its games one after another. */
export const TOUR_IDLE_MS = 25_000;
/** How long each game stays on the tour (ms). */
export const TOUR_EVERY_MS = 18_000;

// ---------- a swipe on the game in view ----------

/** Between two games side by side while one is swiped to the other (px). */
export const PAGE_GAP = 28;
/** Let go here, does the swipe go on to the other game? A quarter of the way, or a flick that way (px/ms). */
export const swipeGoes = (dx, speed, width) => Math.sign(speed || dx) === Math.sign(dx) && (Math.abs(dx) > width / 4 || Math.abs(speed) > 0.35);

/**
 * The game the tour shows after the one at `index`: the next in the lobby's order, round the end, leaving out test
 * games and local previews (they are for checking, not for advertising). -1 when there is no other.
 */
export function tourNext(index, games) {
  for (let k = 1; k <= games.length; k++) {
    const i = (index + k) % games.length;
    if (i !== index && !games[i].test && games[i].lobby !== "preview") return i;
  }
  return -1;
}
