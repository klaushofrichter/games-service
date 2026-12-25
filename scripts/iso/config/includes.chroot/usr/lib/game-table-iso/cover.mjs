// Game Table's USB stick (D-467): a window in the board's felt colour over the whole screen, on top of the kiosk
// browser until its first page is drawn. Chromium's own window can be white for a moment before that, even with
// --force-dark-mode; how long depends on how fast the stick is. The starting page says when it is drawn (to the computer
// page, which writes the file); then the cover goes. It also goes after LIMIT_MS, or when this process ends: nobody
// is left with a dark screen.
//
//   node cover.mjs --until FILE [--limit MS]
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

/** Covers the screen; answers with the function that takes the cover away. */
export function cover({ display = process.env.DISPLAY, authority = process.env.XAUTHORITY || join(process.env.HOME ?? "/", ".Xauthority"), colour = FELT } = {}) {
  return new Promise((resolve, reject) => {
    const number = displayNumber(display);
    if (number === null) return reject(new Error(`not a display of this computer: ${display}`));
    let cookie = null;
    try {
      cookie = cookieOf(readFileSync(authority), number);
    } catch {}
    const s = createConnection(`/tmp/.X11-unix/X${number}`);
    let got = Buffer.alloc(0), window = 0, open = false;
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
        const width = got.readUInt16LE(screen + 20), height = got.readUInt16LE(screen + 22);
        got = got.subarray(length);
        open = true;
        // Told when windows appear (root) and when something lies over the cover: it comes to the top again.
        s.write(request(2, 0, [root, 0x800, 0x80000]));
        s.write(request(1, 0, [window, root, pair(0, 0), pair(width, height), pair(0, 1), 0, 0x2 | 0x200 | 0x800, colour, 1, 0x10000]));
        s.write(request(8, 0, [window]));
        resolve(() => s.destroy());
      }
      for (; got.length >= 32; got = got.subarray(32)) {
        const type = got[0] & 0x7f;
        if (type === 0) console.log(`cover: X error ${got[1]} (request ${got[10]})`);
        else if (type === 19 && got.readUInt32LE(8) !== window) raise(); // MapNotify: another window
        else if (type === 15 && got[8] !== 0) raise(); // VisibilityNotify: partly or fully covered
      }
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name, d) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : d);
  const until = arg("until", null), limit = Number(arg("limit", String(LIMIT_MS))), t0 = performance.now();
  // Not Date.now(): the stick sets its clock during the start (D-417), often by hours.
  const end = (why) => {
    console.log(`cover: gone after ${((performance.now() - t0) / 1000).toFixed(1)} s (${why})`);
    process.exit(0);
  };
  try {
    await cover();
    console.log("cover: on the screen");
  } catch (e) {
    end(e.message);
  }
  setInterval(() => {
    if (until && existsSync(until)) end("the starting page is drawn");
    if (performance.now() - t0 > limit) end("the starting page didn't say that it is drawn");
  }, 50);
}
