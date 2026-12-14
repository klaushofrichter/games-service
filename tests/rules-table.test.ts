import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

// A rules table's first column never shrinks to one letter on a phone (D-406, Klaus's Safari screenshot).
describe("rules tables keep their first column readable (D-406)", () => {
  it("on the phone: cells wrap between words only, and the first column keeps at least 28%", () => {
    const css = readFileSync(join(root, "apps/table-host/public/deck/deck.css"), "utf8");
    expect(css).toContain(".md-table th, .md-table td { overflow-wrap: normal; word-break: normal;");
    expect(css).toContain(".md-table th:first-child, .md-table td:first-child { width: 28%; min-width: 6.5em; }");
  });
  it("on the website's game pages too", () => {
    const html = readFileSync(join(root, "apps/cloud/public/site-pages/game.html"), "utf8");
    expect(html).toContain(".rules th:first-child, .rules td:first-child { width: 28%; min-width: 6.5em; }");
  });
});
