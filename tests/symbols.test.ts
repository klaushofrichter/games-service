// The board's own symbols (D-476): the font is there, is served as a font, and covers what the built-in games' awards show.
import { readdir, readFile, stat } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
describe("the board's symbols (D-476)", () => {
  it("has the font its styles name, with its licence, and serves it as one", async () => {
    const css = await readFile(at("apps/table-host/public/board/board.css"), "utf8");
    const files = new Set([...css.matchAll(/url\((\/shared\/fonts\/[^)]+)\)/g)].map((m) => m[1]!));
    expect([...files]).toEqual(["/shared/fonts/symbols.woff2"]);
    for (const f of files) expect((await stat(at(`apps/table-host/public${f}`))).size).toBeGreaterThan(1_000_000);
    expect(await readFile(at("apps/table-host/public/shared/fonts/LICENSE"), "utf8")).toContain("SIL Open Font License");
    expect(await readFile(at("apps/table-host/src/server.ts"), "utf8")).toContain('".woff2": "font/woff2"');
    expect(css).toMatch(/\.award-icon \{ font-family: "Table Pictures"/);
  });
  it("gives every award of the built-in games a picture, not a sign of the text", async () => {
    for (const game of await readdir(at("games"))) {
      const rules = await readFile(at(`games/${game}/rules.ts`), "utf8").catch(() => "");
      for (const [, icon] of rules.matchAll(/icon: "([^"]+)"/g)) expect(icon!, `${game}: ${icon}`).toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
