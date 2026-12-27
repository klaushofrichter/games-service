// The screensaver with the desktop pictures (D-435): the pictures the table host carries are the README's, as WebP
// copies small enough to ship with every table; the next picture is a different one at random; the clock's place in
// the facing player's upper left lands in the right corner of the screen, and wanders only inside its box.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain ES module without types (the board's)
import { PICTURE_EVERY_MS, PICTURE_FADE_MS, WALLPAPERS, driftBox, driftStep, saverQrSize, nextWallpaper, saverStyle, screenPoint, wallpaperUrl } from "../apps/table-host/public/board/saver.js";
import { parseWallpapers } from "../apps/cloud/src/site-wallpapers.ts";

const root = join(import.meta.dirname, "..");
const HOST_DIR = join(root, "apps/table-host/public/board/wallpapers");

describe("the screensaver's pictures (D-435)", () => {
  it("are the desktop backgrounds of docs/install/wallpapers, in the README's order, each with its WebP copy", () => {
    const readme = parseWallpapers(readFileSync(join(root, "docs/install/wallpapers/README.md"), "utf8")).map((w) => w.file.replace(/\.jpg$/, ""));
    expect(WALLPAPERS).toEqual(readme);
    const files = readdirSync(HOST_DIR).sort();
    expect(files).toEqual(readme.map((n) => `${n}.webp`).sort());
    for (const n of WALLPAPERS) {
      expect(wallpaperUrl(n)).toBe(`/board/wallpapers/${n}.webp`);
      const buf = readFileSync(join(HOST_DIR, `${n}.webp`));
      expect(buf.subarray(0, 4).toString("latin1")).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("latin1")).toBe("WEBP");
    }
    // Small enough to come with every table host (nineteen pictures; the JPEGs are about 6 MB together).
    const total = files.reduce((s, f) => s + statSync(join(HOST_DIR, f)).size, 0);
    expect(total).toBeLessThan(3 * 1024 * 1024);
  });

  it("change every half hour, fading over five seconds", () => {
    expect(PICTURE_EVERY_MS).toBe(30 * 60 * 1000);
    expect(PICTURE_FADE_MS).toBe(5000);
  });

  it("has the pictures as the default kind; a kept choice stays (D-441)", () => {
    expect(saverStyle(null)).toBe("pictures");
    expect(saverStyle("something")).toBe("pictures");
    expect(saverStyle("clock")).toBe("clock");
    expect(saverStyle("pictures")).toBe("pictures");
  });
});

describe("the next picture (D-435)", () => {
  const list = ["a", "b", "c", "d", "e", "f"];
  const seq = (...v: number[]) => () => v.shift() ?? 0;

  it("is any picture to begin with", () => {
    expect(nextWallpaper(list, [], seq(0))).toBe("a");
    expect(nextWallpaper(list, [], seq(0.99))).toBe("f");
    expect(nextWallpaper([], [])).toBeNull();
  });

  it("is never the one showing, nor one of the last half shown", () => {
    for (let i = 0; i < 200; i++) {
      const recent = ["c", "a", "e"];
      const n = nextWallpaper(list, recent);
      expect(["b", "d", "f"]).toContain(n);
    }
    // a longer history: only its last half counts
    expect(new Set(Array.from({ length: 300 }, () => nextWallpaper(list, ["a", "b", "c", "d", "e"])))).toEqual(new Set(["a", "b", "f"]));
  });

  it("changes also with only two pictures, and stays with one", () => {
    for (let i = 0; i < 50; i++) expect(nextWallpaper(["x", "y"], ["x"])).toBe("y");
    expect(nextWallpaper(["x"], ["x"])).toBe("x");
  });

  it("goes round all the pictures without repeating one soon", () => {
    const recent: string[] = [];
    for (let i = 0; i < 500; i++) {
      const n = nextWallpaper(WALLPAPERS, recent);
      expect(recent.slice(-Math.floor(WALLPAPERS.length / 2))).not.toContain(n);
      recent.push(n);
    }
    expect(new Set(recent).size).toBe(WALLPAPERS.length);
  });
});

describe("the clock in the upper left (D-435)", () => {
  const W = 1920, H = 1080;
  it("is in the facing player's upper left, whichever edge the board faces", () => {
    expect(screenPoint(100, 50, 0, W, H)).toEqual({ x: 100, y: 50 }); // south: the screen's upper left
    expect(screenPoint(100, 50, 180, W, H)).toEqual({ x: W - 100, y: H - 50 }); // north: the screen's lower right
    expect(screenPoint(100, 50, 90, W, H)).toEqual({ x: W - 50, y: 100 }); // west: the screen's upper right
    expect(screenPoint(100, 50, -90, W, H)).toEqual({ x: 50, y: H - 100 }); // east: the screen's lower left
  });

  it("wanders inside its box, turning back at the edges", () => {
    const box = { x0: 100, y0: 80, x1: 200, y1: 160 };
    let p = { x: 150, y: 120, vx: 0.5, vy: 0.35 };
    const xs = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      p = driftStep(p, box);
      expect(p.x).toBeGreaterThanOrEqual(box.x0);
      expect(p.x).toBeLessThanOrEqual(box.x1);
      expect(p.y).toBeGreaterThanOrEqual(box.y0);
      expect(p.y).toBeLessThanOrEqual(box.y1);
      xs.add(Math.round(p.x));
    }
    expect(xs.has(box.x0) && xs.has(box.x1)).toBe(true); // it reached both sides
  });

  it("moves as far as the QR code is wide and high, on every screen and facing (D-447)", () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [3840, 2160], [1280, 800]]) {
      const qr = saverQrSize(h);
      const b = driftBox(w, h, 300, 220, qr);
      expect(b.x1 - b.x0).toBeCloseTo(qr);
      expect(b.y1 - b.y0).toBeCloseTo(qr);
      expect(b.x0).toBeCloseTo(0.03 * Math.min(w, h) + 150);
      expect(b.y0).toBeCloseTo(0.03 * Math.min(w, h) + 110);
    }
    expect(saverQrSize(1080)).toBeCloseTo(118.8);
    expect(saverQrSize(2160)).toBe(130);
    expect(saverQrSize(400)).toBe(72);
  });
});
