// The screensaver's join QR code and clock (D-420); board.js draws the screensaver (D-298).

/**
 * The QR code the screensaver shows, or null: the lobby's own (D-405, D-408, D-415), the same address and code. On a
 * table connected to the service the service's join link, else the table's local one. None on a remote board (no
 * QR code there), when played from the board (no phone joins, D-175), while no seat is free (D-129), and without a
 * network address, as the lobby (D-415).
 */
export function saverQr(state, { remote = false } = {}) {
  if (remote || !state?.joinUrl || state.developer?.boardDeck || state.noSeat) return null;
  const offNetwork = !!state.noNetwork && !(state.joinAnywhere && state.cloud?.status === "online");
  if (offNetwork) return null;
  return { src: `/qr.svg?u=${encodeURIComponent(state.joinAnywhere?.url ?? state.joinUrl)}`, anywhere: !!state.joinAnywhere };
}

/** Whether this browser knows `name` as a time zone. */
function knownZone(name) {
  if (typeof name !== "string" || !name) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/**
 * The time zone the board's clock uses: the computer's, where a page of it said one was set (the USB stick, D-420:
 * from a phone or chosen there), else the browser's own (undefined).
 */
export function clockZone(state) {
  const z = state?.timeZone;
  return z && z.source !== "none" && knownZone(z.name) ? z.name : undefined;
}

/**
 * The clock's words at `now` in `timeZone` (undefined: the browser's): the time, the date, and the zone's short name
 * ("CST", "UTC"; "GMT-6" where the language has no short name), so the zone in use is never a guess.
 */
export function clockText(now, timeZone, locales = []) {
  const o = timeZone ? { timeZone } : {};
  const time = now.toLocaleTimeString(locales, { ...o, hour: "numeric", minute: "2-digit" });
  const date = now.toLocaleDateString(locales, { ...o, weekday: "long", day: "numeric", month: "long" });
  let zone = "";
  try {
    zone = new Intl.DateTimeFormat(locales, { ...o, timeZoneName: "short" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {}
  return { time, date, zone };
}

// ---------- the screensaver with pictures (D-435) ----------

/** The screensaver's kinds: the dark clock of D-298, or the desktop pictures with a clock (D-435, the default since D-441). */
export const SAVER_STYLES = ["clock", "pictures"];
/** The kind this browser keeps (`gametable.screensaverStyle`), the pictures where it keeps none or something else (D-441). */
export const saverStyle = (kept) => (SAVER_STYLES.includes(kept) ? kept : "pictures");

/**
 * The desktop backgrounds of docs/install/wallpapers/ (D-390), as the table host serves them: WebP copies in
 * /board/wallpapers/ (scripts/wallpapers-webp.sh), so an offline table has them too. In the README's order.
 */
export const WALLPAPERS = [
  "game-table-wood",
  "game-table-cyber",
  "game-table-steampunk",
  "game-table-ge150-stage",
  "game-table-skat-court",
  "game-table-freecell-castle",
  "game-table-roulette-noir",
  "game-table-roulette-velvet",
  "game-table-backgammon",
  "game-table-chess",
  "game-table-copper-pipes",
  "game-table-mahjong",
  "game-table-lights-on",
  "game-table-lights-on-stargazer",
  "game-table-orbit-burn-broken-moon",
  "game-table-orbit-burn-iron-ring",
  "game-table-orbit-burn-asteroids",
  "game-table-leeward-islands",
  "game-table-leeward-shoal",
  "game-table-leeward-living-chart",
];
export const wallpaperUrl = (name) => `/board/wallpapers/${name}.webp`;
/** A new picture every half hour, crossfading over five seconds (D-435). */
export const PICTURE_EVERY_MS = 30 * 60 * 1000;
export const PICTURE_FADE_MS = 5000;

/**
 * The next picture, at random: never the one showing, nor one of the last ones shown (`recent`, newest last; about
 * half the pictures), so the same few don't come round again and again. `random` is a function like Math.random: the
 * board's own look, not the game's rules, so the browser's randomness is fine here.
 */
export function nextWallpaper(list, recent = [], random = Math.random) {
  if (!list.length) return null;
  const keep = Math.min(recent.length, Math.floor(list.length / 2));
  const avoid = new Set(recent.slice(recent.length - keep));
  if (recent.length) avoid.add(recent[recent.length - 1]); // never the picture showing, also with only two
  let pool = list.filter((n) => !avoid.has(n));
  if (!pool.length) pool = list;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

/**
 * Where the clock's centre goes on the screen when its place is (x, y) in the frame of whoever the board faces: the
 * board turned by `rot` degrees (board-kit ROT: 0 south, 90 west, 180 north, -90 east) puts that player's upper left
 * in another corner of the screen. `width` and `height` are the screen's; the player's frame swaps them at a quarter
 * turn.
 */
export function screenPoint(x, y, rot, width, height) {
  switch (rot) {
    case 90: return { x: width - y, y: x };
    case 180: return { x: width - x, y: height - y };
    case -90: return { x: y, y: height - x };
    default: return { x, y };
  }
}

/**
 * The box the clock's centre wanders in (D-435, D-447), in the facing player's frame (`w` × `h`, the screen's size
 * turned with it): from the upper left, a margin of 3 % of the shorter side plus half the clock, and as wide and as
 * high as the QR code (`qr`, its size in pixels), so that every light and dark pixel of the clock and the code moves
 * by at least a whole QR code's width and height and no outline burns in.
 */
export function driftBox(w, h, clockWidth, clockHeight, qr) {
  const m = 0.03 * Math.min(w, h);
  const x0 = m + clockWidth / 2;
  const y0 = m + clockHeight / 2;
  return { x0, y0, x1: x0 + qr, y1: y0 + qr };
}

/** The picture screensaver's QR code size in pixels (board.css `#gt-saver.pictures .saver-join img`), for a screen
 * `height` high: 11 % of it, between 72 and 130 px. */
export const saverQrSize = (height) => Math.min(130, Math.max(72, 0.11 * height));

/**
 * The clock's drift in the upper left (D-435): its centre wanders inside `box` ({x0, y0, x1, y1}, in the facing
 * player's frame), a little each second, turning back at the box's edges, so no outline stays in one place for long.
 * Returns the new place and speed.
 */
export function driftStep(p, box) {
  let { x, y, vx, vy } = p;
  x += vx;
  y += vy;
  if (x <= box.x0 || x >= box.x1) vx = -vx;
  if (y <= box.y0 || y >= box.y1) vy = -vy;
  x = Math.min(box.x1, Math.max(box.x0, x));
  y = Math.min(box.y1, Math.max(box.y0, y));
  return { x, y, vx, vy };
}
