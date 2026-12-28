// The website's guides (D-513): compiled from their Markdown, with every link inside them leading somewhere.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileDoc, docLink, slug } from "../apps/cloud/src/site-docs-compile.ts";
import { SITE_DOCS, docFile } from "../apps/cloud/src/site-docs.ts";

const docs = Object.fromEntries(Object.keys(SITE_DOCS).map((path) => [path, compileDoc(path, readFileSync(docFile(path), "utf8"))]));
const ids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
const BLOB = "https://github.com/klaushofrichter/games-service/blob/main/";

describe("the guides on the website", () => {
  it("have a title, a description and sections, and each place once", () => {
    for (const [path, d] of Object.entries(docs)) {
      expect(d.title.length, path).toBeGreaterThan(5);
      expect(d.description.length, path).toBeGreaterThan(40);
      expect(d.sections.length, path).toBeGreaterThan(1);
      expect(new Set(ids(d.html)).size, path).toBe(ids(d.html).length);
      expect(d.html, path).not.toMatch(/<h1|<script/);
    }
  });
  it("link to places, pages and files that are there", () => {
    for (const [path, d] of Object.entries(docs))
      for (const [, href] of d.html.matchAll(/<a href="([^"]+)"/g)) {
        if (href!.startsWith(BLOB)) expect(existsSync(new URL(`../${href!.slice(BLOB.length).split("#")[0]}`, import.meta.url)), `${path}: ${href}`).toBe(true);
        if (/^https?:|^mailto:/.test(href!)) continue;
        const [to, at] = href!.split("#");
        const target = to ? docs[to] : d;
        if (!target) { expect(to, `${path}: ${href}`).toMatch(/^\/docs\//); expect(target, `${path}: ${href}`).toBeDefined(); continue; }
        if (at) expect(ids(target.html), `${path}: ${href}`).toContain(at);
      }
  });
  it("are linked from the website's pages at places that are there", () => {
    const dir = new URL("../apps/cloud/public/site-pages/", import.meta.url);
    for (const f of readdirSync(dir)) for (const [, to, at] of readFileSync(new URL(f, dir), "utf8").matchAll(/href="(\/docs\/[^"#]*)(?:#([^"]*))?"/g)) {
      expect(docs[to!], `${f}: ${to}`).toBeDefined();
      if (at) expect(ids(docs[to!]!.html), `${f}: ${to}#${at}`).toContain(at);
    }
  });
  it("keep steps, code and tables, and show what looks like markup as text", () => {
    const d = compileDoc("/docs/local-docker", "# A\n\nFirst.\n\n1. One\n\n   ```sh\n   a < b\n   ```\n2. Two\n   - inner <key>\n\n| a | b |\n| --- | --- |\n| `x \\| y` | 2 |\n");
    expect(d.title).toBe("A");
    expect(d.html).toMatch(/<li>[\s\S]*<pre><code class="language-sh">a &lt; b/);
    expect(d.html).toContain("inner &lt;key&gt;");
    expect(d.html).toContain("<code>x | y</code>");
  });
  it("lead to the website's page of a guide, else to GitHub", () => {
    expect(docLink("usb-stick.md#what-you-need", "docs/install/linux.md")).toBe("/docs/install/usb-stick#what-you-need");
    expect(docLink(`${BLOB}docs/developers/game-development.md`, "docs/install/linux.md")).toBe("/docs/game-development");
    expect(docLink("../../llms.txt", "docs/developers/game-development.md")).toBe(`${BLOB}llms.txt`);
    expect(slug("9. The board UI: `board.js`".replaceAll("`", ""))).toBe("9-the-board-ui-boardjs");
  });
});
