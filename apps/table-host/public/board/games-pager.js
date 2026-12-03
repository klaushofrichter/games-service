// The lobby's pages of games (D-295, D-382): three tiles a page, the pages round and round, and a swipe that moves the
// pages with the finger. The arithmetic is here, without the page, so that tests can check it; board.js draws the
// strip and moves it.

/** Tiles on a page of games. */
export const PAGE_SIZE = 3;
/** Pixels a page's grid is set apart from its neighbour beyond its own padding, so the gap between the last tile of one
 * page and the first of the next looks like the gap between two tiles (14 px: 4 px padding on each side, plus 6). */
export const PAGE_GAP = 6;
/** A flick: the finger still moving at least this fast (px per ms, 0.45 = 450 px a second) when it lets go. */
export const FLICK_SPEED = 0.45;
/** How far back the speed at the release is measured (ms): an older movement, the finger held still since, is no flick. */
export const FLICK_WINDOW_MS = 100;

/** How many pages `count` games make: at least one. */
export const pageCount = (count, size = PAGE_SIZE) => Math.max(1, Math.ceil(count / size));

/** `page` taken round into 0 … pages - 1 (the pages go round, D-295). */
export const wrapPage = (page, pages) => (pages < 1 ? 0 : (((page % pages) + pages) % pages));

/** The pages either side of `page`, round the ends; with two pages both are the other one. */
export const neighbours = (page, pages) => ({ prev: wrapPage(page - 1, pages), next: wrapPage(page + 1, pages) });

/** The distance from one page's place in the strip to the next's: the grid's width and the gap. */
export const pageStride = (width) => Math.max(1, width) + PAGE_GAP;

/** Where the strip is while a finger drags it `dx`: with the finger, at most one page either way. */
export const dragOffset = (dx, stride) => Math.max(-stride, Math.min(stride, dx));

/**
 * The finger's speed along the pages when it lets go (px per ms, negative toward the left), from its recent positions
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
 * Where a let-go swipe goes: +1 the next page, -1 the one before, 0 back. A flick (FLICK_SPEED or faster, the way the
 * strip was dragged) turns the page however short the drag; otherwise the nearest page: past half a page turns it.
 * One page only, never with fewer than two.
 */
export function settle({ dx, stride, speed = 0, pages }) {
  if (pages < 2 || !dx) return 0;
  const toward = dx < 0 ? 1 : -1; // dragged toward the left: the next page comes in from the right
  if (Math.abs(speed) >= FLICK_SPEED && Math.sign(speed) === Math.sign(dx)) return toward;
  if (Math.abs(speed) >= FLICK_SPEED) return 0; // flicked back the other way: the page it started on
  return Math.abs(dragOffset(dx, stride)) > stride / 2 ? toward : 0;
}

/** How long the strip takes to snap the rest of the way (`distance` px of a `stride`): 120 ms … 320 ms for a whole page. */
export const snapMs = (distance, stride) => Math.round(120 + 200 * Math.min(1, Math.abs(distance) / Math.max(1, stride)));

/** The way a dot's page slides in from `from` (D-295): a later page as the next one (+1), an earlier one as before (-1). */
export const jumpStep = (from, to) => (to > from ? 1 : to < from ? -1 : 0);
