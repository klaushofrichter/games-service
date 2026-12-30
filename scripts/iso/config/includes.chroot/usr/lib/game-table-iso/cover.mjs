// Game Table's USB stick (D-467): a window in the board's felt colour over the whole screen, on top of the kiosk
// browser until its first page is drawn. Chromium's own window can be white for a moment before that, even with
// --force-dark-mode; how long depends on how fast the stick is. The starting page says when it is drawn (to the computer
// page, which writes the file); then the cover goes. It also goes after LIMIT_MS, or when this process ends: nobody
// is left with a dark screen.
//
//   node cover.mjs --until FILE [--limit MS] [--message FILE]
//
// It says that the table is starting (D-543), in large letters with three dots that move, so nobody looks at a dark
// screen and wonders: a slow stick can take minutes until the browser shows anything. --message FILE: a file whose
// lines the cover shows below, read again whenever it changes (the session writes there what it is doing about a
// browser that does not come); with it the cover stays up to 7 minutes instead of 45 s.
//
// It speaks X11 itself (a window without a frame needs six requests), so the stick needs no further package. A
// browser that is covered completely stops drawing: the session starts it with --disable-backgrounding-occluded-windows.
import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { hostname } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const FELT = 0x0a1d19;
export const LIMIT_MS = 45_000;
export const SETTLE_MS = 1200;
export const LIMIT_WITH_MESSAGE_MS = 420_000;
const BRASS = 0xd6a94a, SOFT = 0x8fa39b;

// Letters of 5 x 7 dots (the stick has no X fonts worth showing, and needs no package for these): each row a number
// whose bits are the dots, the leftmost the highest.
const GLYPHS = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ".": [0, 0, 0, 0, 0, 12, 12], ",": [0, 0, 0, 0, 12, 4, 8], ":": [0, 12, 12, 0, 12, 12, 0], "-": [0, 0, 0, 31, 0, 0, 0], "'": [4, 4, 8, 0, 0, 0, 0], "/": [1, 1, 2, 4, 8, 16, 16],
};
/** How wide `text` is at `scale` pixels a dot, a column of dots between the letters. */
export const textWidth = (text, scale) => Math.max(0, text.length * 6 - 1) * scale;
/** The rectangles [x, y, w, h] that draw `text` (in capitals; what has no letter here is a gap) from x, y: runs of dots in a row are one rectangle. */
export function textRects(text, x, y, scale) {
  const out = [];
  [...String(text).toUpperCase()].forEach((ch, i) => {
    (GLYPHS[ch] ?? []).forEach((row, r) => {
      for (let c = 0; c < 5; c++) {
        if (!(row & (16 >> c))) continue;
        let n = 1;
        while (c + n < 5 && row & (16 >> (c + n))) n++;
        out.push([x + (i * 6 + c) * scale, y + r * scale, n * scale, scale]);
        c += n;
      }
    });
  });
  return out;
}
/** `text` in lines of at most `max` letters, broken between words. */
export function wrap(text, max) {
  const lines = [];
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The number of a local display (":0", ":0.0", "unix:1"); null for any other. */
export function displayNumber(display) {
  const m = /^(?:unix)?:(\d+)(?:\.\d+)?$/.exec(display ?? "");
  return m ? Number(m[1]) : null;
}

/** The MIT-MAGIC-COOKIE-1 of this display from an Xauthority file, or null. */
export function cookieOf(buf, number, host = hostname()) {
  let at = 0;
  const field = () => {
    const n = buf.readUInt16BE(at), v = buf.subarray(at + 2, at + 2 + n);
    at += 2 + n;
    return v;
  };
  try {
    while (at < buf.length) {
      const family = buf.readUInt16BE(at);
      at += 2;
      const address = field().toString(), num = field().toString(), name = field().toString(), data = field();
      // 256: this computer, by its name; 65535: any.
      if (name === "MIT-MAGIC-COOKIE-1" && (num === "" || num === String(number)) && (family === 65535 || (family === 256 && address === host))) return data;
    }
  } catch {}
  return null;
}

const pad4 = (n) => (4 - (n % 4)) % 4;
/** One X11 request: its opcode, the byte after it, and the rest as 32-bit words. */
function request(opcode, byte, words) {
  const b = Buffer.alloc(4 + words.length * 4);
  b[0] = opcode;
  b[1] = byte;
  b.writeUInt16LE(1 + words.length, 2);
  words.forEach((w, i) => b.writeUInt32LE(w >>> 0, 4 + i * 4));
  return b;
}
const pair = (a, b) => ((a & 0xffff) | ((b & 0xffff) << 16)) >>> 0;

/**
 * Covers the screen; answers with the function that takes the cover away, with `say(lines)` on it: what the cover
 * says below its title from now on.
 */
export function cover({ display = process.env.DISPLAY, authority = process.env.XAUTHORITY || join(process.env.HOME ?? "/", ".Xauthority"), colour = FELT, title = "Game Table is starting" } = {}) {
  return new Promise((resolve, reject) => {
    const number = displayNumber(display);
    if (number === null) return reject(new Error(`not a display of this computer: ${display}`));
    let cookie = null;
    try {
      cookie = cookieOf(readFileSync(authority), number);
    } catch {}
    const s = createConnection(`/tmp/.X11-unix/X${number}`);
    let got = Buffer.alloc(0), window = 0, open = false, width = 0, height = 0, lines = [], beat = 0, timer = null;
    // Drawing (D-543): two colours, rectangles only. PolyFillRectangle takes its rectangles as pairs of 16-bit numbers.
    const fill = (gc, rects) => { for (let i = 0; i < rects.length; i += 400) s.write(request(70, 0, [window, gc, ...rects.slice(i, i + 400).flatMap(([x, y, w, h]) => [pair(x, y), pair(w, h)])])); };
    const draw = (all) => {
      if (!open || s.destroyed) return;
      const big = Math.max(3, Math.round(height / 180)), small = Math.max(2, Math.round(big / 2)), top = Math.round(height * 0.38);
      if (all) {
        s.write(request(61, 0, [window, pair(0, 0), pair(width, height)])); // ClearArea
        fill(window + 1, textRects(title, Math.round((width - textWidth(title, big)) / 2), top, big));
        const shown = lines.flatMap((l) => wrap(l, Math.floor(width / (6 * small)) - 4));
        shown.forEach((l, i) => fill(window + 2, textRects(l, Math.round((width - textWidth(l, small)) / 2), top + big * 20 + i * small * 11, small)));
      }
      // Three dots under the title, one of them bright in turn: something is happening.
      const d = big * 2, y = top + big * 11, x0 = Math.round(width / 2 - d * 3.5);
      for (let i = 0; i < 3; i++) fill(i === beat % 3 ? window + 1 : window + 2, [[x0 + i * d * 3, y, d, d]]);
    };
    s.on("error", reject);
    s.on("close", () => reject(new Error("X closed the connection")));
    s.on("connect", () => {
      const name = Buffer.from(cookie ? "MIT-MAGIC-COOKIE-1" : ""), data = cookie ?? Buffer.alloc(0);
      const head = Buffer.alloc(12);
      head[0] = 0x6c; // little endian
      head.writeUInt16LE(11, 2);
      head.writeUInt16LE(name.length, 6);
      head.writeUInt16LE(data.length, 8);
      s.write(Buffer.concat([head, name, Buffer.alloc(pad4(name.length)), data, Buffer.alloc(pad4(data.length))]));
    });
    const raise = () => s.write(request(12, 0, [window, 0x40, 0])); // ConfigureWindow: above all others
    s.on("data", (d) => {
      got = Buffer.concat([got, d]);
      if (!open) {
        if (got.length < 8) return;
        const length = 8 + got.readUInt16LE(6) * 4;
        if (got.length < length) return;
        if (got[0] !== 1) return s.destroy(new Error(`X refused: ${got.subarray(8, 8 + got[1]).toString()}`));
        window = got.readUInt32LE(12);
        // The first screen, after the vendor's name and the pixmap formats.
        const vendor = got.readUInt16LE(24), screen = 40 + vendor + pad4(vendor) + got[29] * 8, root = got.readUInt32LE(screen);
        width = got.readUInt16LE(screen + 20);
        height = got.readUInt16LE(screen + 22);
        got = got.subarray(length);
        open = true;
        // Told when windows appear (root) and when something lies over the cover: it comes to the top again.
        s.write(request(2, 0, [root, 0x800, 0x80000]));
        // (its events: Exposure, to draw again what was uncovered, and VisibilityChange)
        // Two rows of pixels at the bottom stay the browser's (D-543): a browser that is covered completely may stop
        // drawing, and this cover can stay for minutes now.
        height -= 2;
        s.write(request(1, 0, [window, root, pair(0, 0), pair(width, height), pair(0, 1), 0, 0x2 | 0x200 | 0x800, colour, 1, 0x18000]));
        s.write(request(55, 0, [window + 1, window, 0x4, BRASS])); // CreateGC, its foreground
        s.write(request(55, 0, [window + 2, window, 0x4, SOFT]));
        s.write(request(8, 0, [window]));
        timer = setInterval(() => { beat++; draw(false); }, 500);
        const away = () => { clearInterval(timer); s.destroy(); };
        away.say = (next) => { lines = next; draw(true); };
        resolve(away);
      }
      for (; got.length >= 32; got = got.subarray(32)) {
        const type = got[0] & 0x7f;
        if (type === 0) console.log(`cover: X error ${got[1]} (request ${got[10]})`);
        else if (type === 19 && got.readUInt32LE(8) !== window) raise(); // MapNotify: another window
        else if (type === 15 && got[8] !== 0) raise(); // VisibilityNotify: partly or fully covered
        else if (type === 12 && got.readUInt16LE(16) === 0) draw(true); // Expose, the last of its run
      }
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name, d) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : d);
  const until = arg("until", null), message = arg("message", null), limit = Number(arg("limit", String(message ? LIMIT_WITH_MESSAGE_MS : LIMIT_MS))), t0 = performance.now();
  // Not Date.now(): the stick sets its clock during the start (D-417), often by hours.
  const end = (why) => {
    console.log(`cover: gone after ${((performance.now() - t0) / 1000).toFixed(1)} s (${why})`);
    process.exit(0);
  };
  let away = null, said = null, drawn = 0;
  try {
    away = await cover();
    console.log("cover: on the screen");
  } catch (e) {
    end(e.message);
  }
  setInterval(() => {
    // What the session wants said (D-543), when it changes.
    if (message) {
      let now = "";
      try {
        now = readFileSync(message, "utf8");
      } catch {}
      if (now !== said) (said = now), away.say(now.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 4));
    }
    // A moment longer than the page says: its first picture reaches the screen in pieces, white between them (D-546).
    if (until && !drawn && existsSync(until)) drawn = performance.now();
    if (drawn && performance.now() - drawn > SETTLE_MS) end("the starting page is drawn");
    if (performance.now() - t0 > limit) end("the starting page didn't say that it is drawn");
  }, 50);
}
