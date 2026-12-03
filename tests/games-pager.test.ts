// The lobby's pages of games (D-295, D-382): the page arithmetic of the strip that moves with the finger, worked out in
// games-pager.js; board.js draws the strip.
import { describe, expect, it } from "vitest";
import {
  FLICK_SPEED,
  PAGE_GAP,
  dragOffset,
  jumpStep,
  neighbours,
  pageCount,
  pageStride,
  releaseSpeed,
  settle,
  snapMs,
  wrapPage,
  // @ts-expect-error plain browser module without type declarations
} from "../apps/table-host/public/board/games-pager.js";

describe("pages of games", () => {
  it("makes pages of three, at least one", () => {
    expect([0, 1, 3, 4, 6, 7].map((n) => pageCount(n))).toEqual([1, 1, 1, 2, 2, 3]);
  });

  it("goes round the ends (D-295)", () => {
    expect([-1, 0, 2, 3, 4, -4].map((p) => wrapPage(p, 3))).toEqual([2, 0, 2, 0, 1, 2]);
    expect(neighbours(0, 3)).toEqual({ prev: 2, next: 1 });
    expect(neighbours(2, 3)).toEqual({ prev: 1, next: 0 });
    expect(neighbours(0, 2)).toEqual({ prev: 1, next: 1 }); // both sides the other page
    expect(neighbours(0, 1)).toEqual({ prev: 0, next: 0 });
  });

  it("a dot's page slides in as the next when later, as the one before when earlier", () => {
    expect([jumpStep(0, 2), jumpStep(2, 0), jumpStep(1, 1)]).toEqual([1, -1, 0]);
  });
});

describe("the strip under the finger", () => {
  const stride = pageStride(900);

  it("sets the pages a grid's width and the gap apart", () => {
    expect(stride).toBe(900 + PAGE_GAP);
  });

  it("follows the finger, at most one page either way", () => {
    expect([dragOffset(-120, stride), dragOffset(300, stride), dragOffset(-5000, stride), dragOffset(5000, stride)]).toEqual([-120, 300, -stride, stride]);
  });

  it("measures the speed at the release over the last 100 ms", () => {
    const samples = [
      { t: 0, x: 0 },
      { t: 50, x: -10 },
      { t: 200, x: -40 },
      { t: 250, x: -90 },
      { t: 300, x: -140 },
    ];
    expect(releaseSpeed(samples, 300)).toBeCloseTo(-1); // 100 px in the last 100 ms
    expect(releaseSpeed(samples, 600)).toBe(0); // held still since
    expect(releaseSpeed([{ t: 10, x: 5 }], 20)).toBe(0);
  });

  it("a finger held still that twitches as it lifts is no flick (D-384)", () => {
    // 100 px slowly, held still for 200 ms, then 4 px in the last 4 ms as the finger lifts (a touchscreen's jitter):
    // over the last 100 ms the finger moved 4 px, 0.04 px per ms, not the 1 px per ms of the last two samples.
    const samples = [
      { t: 0, x: -20 },
      { t: 100, x: -100 },
      { t: 296, x: -101 },
      { t: 300, x: -104 },
    ];
    expect(releaseSpeed(samples, 300)).toBeCloseTo(-0.04);
    expect(settle({ dx: -104, stride: pageStride(900), speed: releaseSpeed(samples, 300), pages: 3 })).toBe(0);
    // A quick flick younger than the window is measured over its own time.
    expect(releaseSpeed([{ t: 0, x: -12 }, { t: 20, x: -40 }, { t: 40, x: -80 }], 40)).toBeCloseTo(-1.7);
  });
});

describe("where a let-go swipe goes", () => {
  const stride = pageStride(900);
  const pages = 3;

  it("snaps to the nearest page: past half turns it, short of it back", () => {
    expect(settle({ dx: -(stride / 2 + 1), stride, pages })).toBe(1);
    expect(settle({ dx: stride / 2 + 1, stride, pages })).toBe(-1);
    expect(settle({ dx: -(stride / 2 - 1), stride, pages })).toBe(0);
    expect(settle({ dx: 120, stride, pages })).toBe(0);
    expect(settle({ dx: -5000, stride, pages })).toBe(1); // one page only
  });

  it("a quick flick turns the page however short", () => {
    expect(settle({ dx: -40, stride, speed: -FLICK_SPEED, pages })).toBe(1);
    expect(settle({ dx: 40, stride, speed: 1.2, pages })).toBe(-1);
    expect(settle({ dx: -40, stride, speed: -(FLICK_SPEED - 0.05), pages })).toBe(0); // too slow: back
  });

  it("a flick back the other way returns to the page it started on", () => {
    expect(settle({ dx: -(stride * 0.8), stride, speed: 0.9, pages })).toBe(0);
  });

  it("never turns with a single page", () => {
    expect(settle({ dx: -stride, stride, speed: -2, pages: 1 })).toBe(0);
    expect(settle({ dx: 0, stride, speed: -2, pages })).toBe(0);
  });

  it("snaps faster the less is left", () => {
    expect(snapMs(0, stride)).toBe(120);
    expect(snapMs(stride, stride)).toBe(320);
    expect(snapMs(-stride / 2, stride)).toBe(220);
    expect(snapMs(5 * stride, stride)).toBe(320);
  });
});
