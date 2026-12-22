// The board's page is dark from its first paint (D-444): the felt colour on <html> and a color-scheme meta, before any
// style sheet arrives, so a browser opening the board never flashes white.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../apps/table-host/public/board/index.html", import.meta.url), "utf8");

describe("the board's first paint (D-444)", () => {
  it("has the felt colour and dark color-scheme on <html>, and a color-scheme meta before the style sheets", () => {
    expect(html).toMatch(/<html lang="en" style="background:#0a1d19;color-scheme:dark">/);
    const meta = html.indexOf('<meta name="color-scheme" content="dark">');
    expect(meta).toBeGreaterThan(0);
    expect(meta).toBeLessThan(html.indexOf('rel="stylesheet"'));
  });
});
