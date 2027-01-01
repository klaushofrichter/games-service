// The public website at "/" (D-176): the page with its sections, the admin link in the corner, the version label, its
// images under /site/, and nothing else reachable through that path. Its pages are files of their own in one shell
// (D-323): each carries only what it needs, and all have the one look.
import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { assembleSitePage, SITE_PAGES, startCloud } from "../apps/cloud/src/server.ts";
import { parseWallpapers, WALLPAPER_DIR, WALLPAPER_README } from "../apps/cloud/src/site-wallpapers.ts";

let cloud: Awaited<ReturnType<typeof startCloud>> | null = null;
let base = "";
afterEach(async () => {
  await cloud?.close();
  cloud = null;
});
async function start(extra: { previewBanner?: boolean } = {}) {
  cloud = await startCloud({ port: 0, host: "127.0.0.1", publicUrl: "http://127.0.0.1", adminToken: "t".repeat(20), ...extra } as never);
  base = `http://127.0.0.1:${cloud.port}`;
}
const get = (path: string) => fetch(base + path, { redirect: "manual" });

describe("the public website (D-176)", () => {
  it("keeps hidden pictures hidden (img[hidden] must stay display: none)", async () => {
    await start();
    const html = await (await get("/")).text();
    expect(html).toMatch(/img\[hidden\]\s*\{\s*display:\s*none;?\s*\}/); // a global img { display: block } would show them
  });

  it("links every game card of the landing page to the game's own page, with no close-up window (D-433)", async () => {
    await start();
    const html = await (await get("/")).text();
    expect(html).toContain('<a class="game rv spot${g.wide ? " wide" : ""}" href="/games/${g.id}"');
    for (const not of ['id="lightbox"', ".lightbox", "lb-open", "#lb-"]) expect(html, not).not.toContain(not);
  });

  it("labels the gamers' card Install and gives Build the table a yellow button (D-371)", async () => {
    await start();
    const html = await (await get("/")).text();
    expect(html).toContain('<span class="badge">Install</span>');
    expect(html).not.toContain(">Start here<");
    expect(html).toContain('<a class="btn primary" href="/build-the-table">Build the table');
  });
  it("serves the page with its sections, the admin link, the version and no unfilled placeholders", async () => {
    await start();
    const r = await get("/");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/html/);
    const html = await r.text();
    for (const id of ["room", "games", "awards", "lobby", "build", "repos", "install", "table", "service", "about"]) expect(html).toContain(`id="${id}"`);
    // The developers' part is a page of its own (D-312), in a file of its own (D-323); neither page carries the other's.
    const build = await (await get("/build")).text();
    for (const id of ["build", "case", "showcase", "sling", "synth", "ge150", "cards", "debug"]) expect(build).toContain(`id="${id}"`);
    for (const id of ["showcase", "debug", "cards"]) expect(html).not.toContain(`id="${id}"`);
    for (const id of ["hero", "games-grid", "demo", "repos"]) expect(build).not.toContain(`id="${id}"`);
    expect(build).toContain("<title>Build a game · Game Table</title>");
    expect(html).toContain("<title>Game Table: board games around one screen</title>");
    // The questions and answers (D-320): a third page, with its groups.
    const faq = await (await get("/faq")).text();
    for (const id of ["faq", "faq-start", "faq-dev", "faq-howto", "faq-play"]) expect(faq).toContain(`id="${id}"`);
    for (const id of ["hero", "games-grid", "showcase", "debug"]) expect(faq).not.toContain(`id="${id}"`);
    for (const page of [html, build]) expect(page).not.toContain('id="faq"');
    expect(faq).toContain("<title>Questions and answers · Game Table</title>");
    expect(faq.match(/<title>/g)).toHaveLength(1);
    // The ways to set up a table, where people ask for them (D-556), not from the foot alone.
    expect(html).toContain('<a href="/screens#remote-player">Details here</a>');
    expect(html).toContain('href="/screens#another-screen"'); // the board on a tablet (D-557)
    expect(faq.slice(faq.indexOf('id="faq-screens"'), faq.indexOf('id="faq-host"'))).toContain('href="/screens"');
    for (const page of [html, build, faq]) {
      expect(page).toContain('href="/faq"');
      expect(page).not.toContain("{{"); // every place of the shell is filled: by the page's file, then by the request
      expect(page).not.toContain("}}");
      expect(page).toContain('class="version"');
    }
    // Every link to a place within the website has its place (D-312: the foot is on both pages, its links must work
    // from both): "#x" on the page itself, "/#x" on the landing page, "/build#x" on the developers' page.
    const ids = (page: string) => new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const places: Record<string, Set<string | undefined>> = { "/": ids(html), "/build": ids(build), "/faq": ids(faq) };
    for (const [path, page] of [["/", html], ["/build", build], ["/faq", faq]] as const) {
      for (const [, href] of page.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
        if (/^(https?:|mailto:)/.test(href!) || href!.includes("${")) continue; // (not the links the script writes: the browser check has those)
        const [to, anchor] = href!.split("#");
        const target = to === "" ? path : to!;
        if (anchor && places[target]) expect(places[target]!.has(anchor), `${path}: ${href}`).toBe(true);
      }
    }
    // Compressed for a browser that takes it.
    const zipped = await fetch(`${base}/build`, { headers: { "accept-encoding": "gzip" } });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");
    expect(await zipped.text()).toBe(build);
    expect(html).toContain('<a id="admin-link" href="/admin">Admin</a>'); // without Google sign-in: the portal itself
    expect(html).toContain('class="version"');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
    expect(html).not.toContain("You are signed out");
    expect(await (await get("/?signed-out=1")).text()).toContain("You are signed out");
    // Only first-party resources: no fonts, scripts or images from elsewhere. Links go to the GitHub repositories and
    // to skylar.technology, the company that hosts the project (D-187).
    // One more, the emulator FM-1 Synth is built on, credited to its author (D-284).
    // And its own accounts on Instagram and Bluesky (D-529, D-530).
    expect(html).not.toMatch(/(src|href)="https?:\/\/(?!www\.instagram\.com\/games\.skylar\.technology\/"|bsky\.app\/profile\/skylar-technology\.bsky\.social"|github\.com\/klaushofrichter\/|skylar\.technology"|github\.com\/joakimeriksson\/fm1-emu")/);
    // The private game repositories are never named on the public page.
    expect(html).not.toMatch(/loopy|starforge/i);
  });

  it("shows the PREVIEW / DRAFT sash on the public page only when it is asked for (D-177; off since D-333)", async () => {
    await start({ previewBanner: true });
    const sash = '<div class="preview-sash" role="note"';
    expect(await (await get("/")).text()).toContain(sash);
    expect(await (await get("/?signed-out=1")).text()).toContain(sash);
    // The admin portal and the remote player's invite page stay without it.
    for (const page of ["admin.html", "remote.html"]) {
      expect(await readFile(new URL(`../apps/cloud/public/${page}`, import.meta.url), "utf8"), page).not.toContain("preview-sash");
    }
    await cloud!.close();
    await start();
    const off = await (await get("/")).text();
    expect(off).not.toContain(sash);
    expect(off).not.toMatch(/\{\{\w+\}\}/);
  });

  it("every image the page uses is served from /site/ with its type; other paths are not", async () => {
    await start();
    const html = (await Promise.all(["shell", ...Object.values(SITE_PAGES)].map((f) => readFile(new URL(`../apps/cloud/public/site-pages/${f}.html`, import.meta.url), "utf8")))).join("\n");
    const used = new Set([...html.matchAll(/\/site\/((?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:webp|svg))/g)].map((m) => m[1]));
    for (const g of ["holdem", "roulette", "pachisi", "coin-flip", "four-in-a-row", "freecell", "chess", "liars-dice", "backgammon", "mexican-train"]) used.add(`${g}.webp`);
    const files = new Set(await readdir(new URL("../apps/cloud/public/site/", import.meta.url)));
    for (const f of used) {
      expect(files.has(f.split("/")[0]!), f).toBe(true);
      const r = await get(`/site/${f}`);
      expect(r.status, f).toBe(200);
      expect(r.headers.get("content-type")).toBe(f.endsWith(".svg") ? "image/svg+xml" : "image/webp");
    }
    // (the pages' source files are not served either: only the pages put together from them)
    for (const bad of ["/site/games/../home.html", "/site/games/skat/../../shell.html", "/site/rules/skat/assets/how-to-play.md", "/site/missing.webp", "/site/../home.html", "/site/%2e%2e%2fhome.html", "/site/home.html", "/site/", "/home.html", "/site-pages/shell.html", "/site-pages/home.html", "/site/../site-pages/shell.html"]) {
      expect((await get(bad)).status, bad).not.toBe(200);
    }
  });

  it("puts every page into the one shell: the same styles, top bar, foot and script, and only its own parts besides (D-323)", async () => {
    await start();
    const pages: Record<string, string> = {};
    for (const path of Object.keys(SITE_PAGES)) pages[path] = await (await get(path)).text();
    expect(Object.keys(pages)).toEqual(["/", "/build", "/faq", "/build-the-table", "/games", "/desktop-images", "/scan", "/screens", "/news", "/news/archive"]);
    pages["/games/skat"] = await (await get("/games/skat")).text(); // a game's page (D-344): the same shell
    const cut = (page: string, from: string, to: string, nth = 0) => {
      let at = -1;
      for (let i = 0; i <= nth; i++) at = page.indexOf(from, at + 1);
      expect(at, from).toBeGreaterThan(-1);
      return page.slice(at, page.indexOf(to, at) + to.length);
    };
    // The shared look: the first style sheet of every page is the same text, and so are the foot and the shared script.
    const look = cut(pages["/"]!, "<style>", "</style>");
    for (const rule of [":root {", "body {", "h1, h2, h3 {", ".wrap {", ".btn {", ".section-head {", "header.top {", "nav.main {", ".preview-sash {", "footer {", ".js .rv {", "@media (max-width: 640px)", "prefers-reduced-motion"]) expect(look, rule).toContain(rule);
    const foot = cut(pages["/"]!, "<footer>", "</footer>");
    expect(foot).toContain('class="version"');
    const script = cut(pages["/"]!, "<script>", "</script>");
    expect(script).toContain("const site =");
    for (const [path, page] of Object.entries(pages)) {
      expect(cut(page, "<style>", "</style>"), `${path}: the shared styles`).toBe(look);
      expect(cut(page, "<footer>", "</footer>"), `${path}: the foot`).toBe(foot);
      expect(cut(page, "<script>", "</script>"), `${path}: the shared script`).toBe(script);
      expect(page.match(/<header class="top" id="top">/g), path).toHaveLength(1);
      expect(page.lastIndexOf("</style>"), `${path}: styles in the head`).toBeLessThan(page.indexOf("</head>"));
      expect(page.match(/<meta name="description" content="[^"]{40,}">/g), path).toHaveLength(1);
    }
    // The top bar comes from one list: the same links in the same order everywhere, places as "#x" on the landing
    // page and "/#x" elsewhere, the logo to the top of the landing page, and the page itself marked.
    const nav = (page: string) => [...cut(page, '<nav class="main"', "</nav>").matchAll(/<a( class="on")? href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)].map((m) => ({ on: !!m[1], current: !!m[3], href: m[2]!, label: m[4]! }));
    const home = nav(pages["/"]!);
    // D-344: Games leads to the game directory; Docker and Build the table moved to the foot.
    expect(home.map((a) => a.href)).toEqual(["#room", "#games", "/build", "#download", "#table", "/faq", "/news"]); // News since D-402
    expect(home.some((a) => a.on)).toBe(false);
    expect(pages["/"]).toContain('<a class="logo" href="#"><img src="/favicon.svg" alt="" width="30" height="30">Game Table</a>');
    for (const path of ["/build", "/faq"]) {
      const links = nav(pages[path]!);
      expect(links.map((a) => a.label), path).toEqual(home.map((a) => a.label));
      expect(links.map((a) => a.href), path).toEqual(home.map((a) => (a.href.startsWith("#") ? `/${a.href}` : a.href)));
      expect(links.filter((a) => a.on).map((a) => a.href), path).toEqual([path]);
      expect(links.filter((a) => a.current).map((a) => a.href), path).toEqual([path]);
      expect(pages[path], path).toContain('<a class="logo" href="/"><img src="/favicon.svg" alt="" width="30" height="30">Game Table</a>');
    }
    // Games leads to the landing page's games (D-346); the directory and a game's page mark it, without calling
    // themselves that place. The landing page's games section has a button to the directory.
    for (const path of ["/games", "/games/skat"]) {
      const game = nav(pages[path]!);
      expect(game.map((a) => a.label), path).toEqual(home.map((a) => a.label));
      expect(game.filter((a) => a.on).map((a) => a.href), path).toEqual(["/#games"]);
      expect(pages[path], path).not.toContain('aria-current="page"');
    }
    expect(cut(pages["/"]!, '<section id="games">', "</section>")).toContain('<a class="btn primary" href="/games">');
    expect(pages["/"]).toContain('<p class="eyebrow rv">Included games</p>');
    // Build the table (D-329, D-333): in the foot of every page (the top bar no longer, D-344), and on the landing
    // page's table section. Docker is in the foot too, and the admin sign-in (D-344); The lobby left it (D-530).
    const table = pages["/build-the-table"]!;
    expect(nav(table).map((a) => a.label)).toEqual(home.map((a) => a.label));
    expect(home.map((a) => a.label)).not.toContain("Build the table");
    expect(nav(table).find((a) => a.on)).toBeUndefined();
    for (const page of Object.values(pages)) {
      const f = cut(page, "<footer>", "</footer>");
      for (const href of ["/build-the-table", "/#install", "/games"]) expect(f, href).toContain(`href="${href}"`);
      expect(f).toContain('id="admin-link"');
      expect(cut(page, '<header class="top"', "</header>")).not.toContain("admin-link");
    }
    expect(pages["/"]!.match(/href="\/build-the-table"/g)!.length).toBeGreaterThanOrEqual(2);
    expect(pages["/"]!).toContain('<a class="btn primary" href="/build-the-table">');
    expect(table).not.toContain("tb-draft");
    // Search engines may list every page (D-333): none carries a robots meta.
    for (const page of Object.values(pages)) expect(page).not.toContain('name="robots"');
    // The shop links: the disclosure is on the page, and any Amazon link is marked as sponsored and opens apart.
    expect(table).toContain("as an Amazon Associate we earn from qualifying purchases");
    // Every Amazon link carries the Associates tracking ID (D-331), is marked as sponsored and opens apart. Links in the
    // page outside the parts list count too; the example in the comment above the list does not.
    const shown = table.slice(0, table.indexOf("<!-- Shop links")) + table.slice(table.indexOf('<table class="tb-table">'));
    const links = [...shown.matchAll(/<a\b[^>]*href="(https:\/\/(?:www\.)?(?:amazon\.[a-z.]+|amzn\.to)[^"]*)"[^>]*>/g)];
    for (const [a, href] of links) {
      expect(a, a).toMatch(/rel="sponsored[^"]*"/);
      expect(a, a).toContain('target="_blank"');
      expect(href!.startsWith("https://amzn.to/") || new URL(href!.replaceAll("&amp;", "&")).searchParams.get("tag") === "game-table-20", href).toBe(true);
    }
    expect(table.match(/class="tb-shot/g)).toHaveLength(13); // thirteen photos, in a stack (D-330, D-332, D-333)
    expect(table).toContain('class="tb-hero"'); // and one as the banner
    // A page's own styles and script follow the shared ones; no page carries another's.
    const own = (page: string) => (page.match(/<style>/g)!.length > 1 ? cut(page, "<style>", "</style>", 1) : "");
    expect(own(pages["/"]!)).toContain(".hero-pin {");
    expect(own(pages["/build"]!)).toContain(".cards-stage {");
    expect(own(pages["/faq"]!)).toContain(".faq-group {");
    for (const path of ["/build", "/faq"]) for (const not of [".hero-pin", ".lightbox", 'id="lightbox"', "GAMES", "STEPS"]) expect(pages[path], `${path}: ${not}`).not.toContain(not);
    for (const path of ["/", "/faq"]) for (const not of [".cards-stage", ".slx-", "LINES", "#cards-pick"]) expect(pages[path], `${path}: ${not}`).not.toContain(not);
    for (const path of ["/", "/build"]) expect(pages[path], path).not.toContain(".faq-group");
    expect(pages["/faq"]!.split("<script>").length - 1, "the questions need no script of their own").toBe(1); // (counted, not matched: a pattern for script tags reads as a filter to the code scan)
    expect(pages["/"]).toContain('location.replace("/build" + location.hash)'); // old links to parts that moved (D-312)
  });

  it("puts a page's file into the shell: title and description, its styles in the head, its script behind the foot (D-323)", () => {
    const shell = "<title>{{title}}</title><meta content=\"{{description}}\">{{style}}<header>{{nav}}{{admin}}</header><main>\n{{main}}\n</main><footer>{{version}}</footer>{{tail}}";
    const page = "<!--\ntitle: Q & A\ndescription: What people ask: and the answers\n-->\n<style>.x { color: red; }</style>\n<main>\n<p>costs $& nothing</p>\n</main>\n<script>let a = `${1}`;</script>\n";
    const html = assembleSitePage(shell, page, "/faq");
    expect(html).toContain("<title>Q &amp; A</title>");
    expect(html).toContain('<meta content="What people ask: and the answers">');
    expect(html).toContain("<main>\n<p>costs $& nothing</p>\n</main>"); // (the text as written: no "$" patterns of replace())
    expect(html.indexOf("<style>")).toBeLessThan(html.indexOf("<header>"));
    expect(html.endsWith("</footer><script>let a = `${1}`;</script>")).toBe(true);
    expect(html).toContain('<a class="on" href="/faq" aria-current="page">FAQ</a>');
    expect(html).toContain('<a href="/news">News</a>'); // News in the top bar (D-402)
    expect(assembleSitePage(shell, page, "/news/archive")).toContain('<a class="on" href="/news">News</a>');
    expect(html).toContain("{{admin}}"); // what a request decides stays open
    expect(html).toContain("{{version}}");
    // A file without its head comment, or without a title, is refused with its name.
    expect(() => assembleSitePage(shell, "<main>\n<p>x</p>\n</main>\n", "/faq")).toThrow(/site-pages\/faq\.html/);
    expect(() => assembleSitePage(shell, "<!--\ndescription: only this\n-->\n<main>\n<p>x</p>\n</main>\n", "/build")).toThrow(/site-pages\/build\.html: title/);
  });

  it("has the lobby and the common functions under the game directory's cards (D-350)", async () => {
    await start();
    const html = await (await get("/games")).text();
    const dir = html.indexOf('id="directory"');
    const common = html.indexOf('<section class="common" id="common">');
    expect(dir).toBeGreaterThan(0);
    expect(common).toBeGreaterThan(dir); // below the cards
    const section = html.slice(common, html.indexOf("</section>", common));
    expect(section).toContain('<p class="eyebrow rv">Lobby and common functions</p>');
    const cards = [...section.matchAll(/<div class="cfeat rv spot"[^>]*>.*?<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
    expect(cards.length).toBeGreaterThanOrEqual(8);
    expect(cards.length).toBeLessThanOrEqual(12);
    // Klaus's points, in the words the code bears out: AI players run as code on the Table Host, not an LLM; seats
    // change in the lobby; colours are the board's; remote play needs the service; the edges; Advanced.
    for (const text of ["No LLM is involved", "Table Host", "Lichess cloud", "wildbg", "tap a player's seat plate", "never during a game", "Picking one someone else has swaps the two", "With the Game Table service", "north or south", "Skat turns to all four edges", "<i>Quit the table</i>"]) expect(section).toContain(text);
  });

  it("shows the table PC's desktop images from docs/install/wallpapers/, with the note, the automation and the AI disclaimer (D-390)", async () => {
    await start();
    // The landing page's table section: the button right after the table PC kit's, in the same style.
    const home = await (await get("/")).text();
    const kit = home.indexOf('href="https://github.com/klaushofrichter/games-service/tree/main/deploy/table-pc"');
    expect(kit).toBeGreaterThan(home.indexOf('id="table"'));
    expect(home.slice(kit)).toMatch(/^[^>]*>Table PC kit on GitHub →<\/a><a class="btn" href="\/desktop-images">Bonus: Game Table desktop images →<\/a>/);
    const r = await get("/desktop-images");
    expect(r.status).toBe(200);
    const page = await r.text();
    expect(page).toContain("<title>Game Table desktop images · Game Table</title>");
    expect(page).not.toMatch(/\{\{\w+\}\}/);
    // The folder is the one source: every picture there is in the README's table and on the page, served byte for byte.
    const files = (await readdir(WALLPAPER_DIR)).filter((f) => f.endsWith(".jpg")).sort();
    const listed = parseWallpapers(await readFile(WALLPAPER_README, "utf8"));
    expect(files.length).toBeGreaterThanOrEqual(9);
    expect(listed.map((w) => w.file).sort()).toEqual(files);
    const slides = [...page.matchAll(/<figure class="dw-shot" data-caption="([^"]+)" data-full="([^"]+)"[^>]*><img (src|data-src)="([^"]+)" alt="([^"]+)" width="1920" height="1080"/g)];
    expect(slides.map((m) => m[2])).toEqual(listed.map((w) => `/site/wallpapers/${w.file}`));
    expect(slides.map((m) => m[5])).toEqual(listed.map((w) => w.caption));
    // Only the first two load with the page; the others when the carousel comes near them.
    expect(slides.map((m) => m[3])).toEqual(listed.map((_, i) => (i < 2 ? "src" : "data-src")));
    for (const w of listed) {
      expect(page).toContain(`<a href="/site/wallpapers/${w.file}" target="_blank" rel="noopener">Full size</a>`);
      const img = await get(`/site/wallpapers/${w.file}`);
      expect(img.status, w.file).toBe(200);
      expect(img.headers.get("content-type")).toBe("image/jpeg");
      expect(Buffer.from(await img.arrayBuffer()).equals(await readFile(WALLPAPER_DIR + w.file)), w.file).toBe(true);
    }
    for (const bad of ["/site/wallpapers/README.md", "/site/wallpapers/missing.jpg", "/site/wallpapers/../README.md", "/site/wallpapers/%2e%2e%2fREADME.md", "/site/wallpapers/", "/site/wallpapers/game-table-wood.webp"]) {
      expect((await get(bad)).status, bad).not.toBe(200);
    }
    // Klaus's points: the note, the automation (with the README on GitHub), the disclaimer.
    for (const text of ["desktop backgrounds for the Linux computer", "They are not shown during a game", "between midnight and 1 AM", "<i>New Background</i>", "systemd user timer", "AI generated", "AI slop", "oddly attached limbs", "Skat court", "odd sizes in the chess picture"]) expect(page).toContain(text);
    expect(page).toContain('href="https://github.com/klaushofrichter/games-service/blob/main/docs/install/wallpapers/README.md"');
    // The controls: the arrows with their labels, the caption read out, the full screen button (shown by the script where
    // the browser has the Fullscreen API).
    for (const text of ['aria-label="Previous picture"', 'aria-label="Next picture"', 'aria-live="polite"', 'id="dw-full" aria-pressed="false" hidden', 'aria-roledescription="carousel"']) expect(page).toContain(text);
  });

  it("keeps the pages small: none as large as the one page for all was, the questions a fraction of the landing page (D-323)", async () => {
    await start();
    const size: Record<string, { text: number; gzip: number }> = {};
    for (const path of [...Object.keys(SITE_PAGES), "/games/skat"]) {
      const html = await (await get(path)).text();
      size[path] = { text: Buffer.byteLength(html), gzip: gzipSync(html).length };
    }
    // Before D-323 every page carried all styles and scripts: "/" 120 526 bytes (31 924 compressed), "/build" 115 822
    // (31 641), "/faq" 96 306 (26 111). Now: 102 435 (27 958), 66 179 (19 891), 29 502 (9 854). The bounds leave
    // room for new text, not for another page's parts.
    // The game directory and a game's page (D-344): the rules and the score card, well below the landing page. Skat's
    // page grew by its video box (D-356): 47 887 bytes before, 51 328 with it (15 432 compressed).
    // The news (D-394): every page's head links its feed and the foot links the page (about 130 bytes each); the news
    // page itself grows with its entries (twelve: 40 524 bytes, 12 783 compressed).
    // With fifteen longer entries it is full (60 445 bytes, 18 392 compressed, on 24 Dec 2026), and from then on an old entry leaves for each
    // new one; the bounds grow once, to 66 000 (20 000).
    // The entries of late December are longer: 68 022 bytes on 29 Dec 2026, and at most 72 380 (21 687) on any day of the
    // entries planned until 12 Jan 2027; the bounds are 74 000 (22 300). The links to Instagram and Bluesky (D-529, D-530) add about 1 300 bytes.
    // The picture box's styles (D-413) are on every game's page: Skat's went from 16 496 to 16 553 compressed.
    // The USB stick's part of the download section (D-419), its words, three steps and styles: "/" went from 109 452
    // bytes (29 773 compressed) to 113 683 (30 940), over the bounds of 112 000 (30 500); they grow by 4 000 (1 000),
    // still below the one page for all. The stick's updates kept on it, and only the games (2026-12-19): 115 982 bytes
    // (31 570 compressed); the compressed bound grows to 31 900, still below the one page for all.
    // The eighteenth game (Orbit Burn, D-462: its card, its awards, its place in the lists) brings it to 117 569 bytes; the bounds grow by
    // 3 000 (800).
    // The twentieth (Leeward, D-493) brings it to 119 668 bytes; they grow by 2 000 (600).
    // The boxes' downloads (D-513) bring it to 121 463 bytes; that bound grows by 1 500.
    // The twenty-second game (Casino, D-569) brings it to 123 179 bytes; it grows by 1 500.
    const most = { "/": { text: 124_000, gzip: 33_300 }, "/build": { text: 76_000, gzip: 23_000 }, "/faq": { text: 40_000, gzip: 13_000 }, "/games": { text: 40_000, gzip: 12_000 }, "/games/skat": { text: 55_000, gzip: 17_000 }, "/news": { text: 74_000, gzip: 22_300 } };
    for (const [path, max] of Object.entries(most)) {
      expect(size[path]!.text, `${path}: bytes`).toBeLessThan(max.text);
      expect(size[path]!.gzip, `${path}: bytes compressed`).toBeLessThan(max.gzip);
    }
    expect(size["/faq"]!.text).toBeLessThan(size["/"]!.text / 2);
    expect(size["/faq"]!.gzip).toBeLessThan(size["/"]!.gzip / 2);
    expect(size["/build"]!.text).toBeLessThan(size["/"]!.text);
  });
});
