// The games' pages and the game directory on the website (D-344): one page per public game from one template, with
// the rules as the phones show them, a score card from the manifest, 3 to 12 screenshots, and links; the data copied
// from the games' folders by scripts/site-games.ts (the built-in games' copy must be up to date).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startCloud } from "../apps/cloud/src/server.ts";
import { esc } from "../apps/cloud/src/auth.ts";
import { devLinkHref, faqPath, GAME_PAGES, gameCounts, gameRoute, pictureSize, sizedPictures, youtubeUrl, youtubeThumb, GUIDE, GUIDE_URL, playersText, SOURCE, type Shot } from "../apps/cloud/src/site-games.ts";
import { licenceOf, missingDevLinks, PUBLIC_GAMES, siteGame, siteGameJson, SITE_GAMES_DIR } from "../scripts/site-games.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const SITE = join(ROOT, "apps/cloud/public/site");
let cloud: Awaited<ReturnType<typeof startCloud>> | null = null;
let base = "";
afterEach(async () => {
  await cloud?.close();
  cloud = null;
});
async function start() {
  cloud = await startCloud({ port: 0, host: "127.0.0.1", publicUrl: "http://127.0.0.1", adminToken: "t".repeat(20) } as never);
  base = `http://127.0.0.1:${cloud.port}`;
}
const get = (path: string) => fetch(base + path, { redirect: "manual" });
const shots = async () => JSON.parse(await readFile(join(SITE_GAMES_DIR, "shots.json"), "utf8")) as Record<string, Shot[]>;

/** Every link to another website a game's page may carry (checked live before release, D-344). */
const EXTERNAL = new Set([
  "https://www.instagram.com/games.skylar.technology/", // Game Table's own accounts, in the foot (D-529, D-530)
  "https://bsky.app/profile/skylar-technology.bsky.social",
  "https://en.wikipedia.org/wiki/Texas_hold_%27em",
  "https://en.wikipedia.org/wiki/Backgammon",
  "https://en.wikipedia.org/wiki/Roulette",
  "https://en.wikipedia.org/wiki/Liar%27s_dice",
  "https://en.wikipedia.org/wiki/Chess",
  "https://en.wikipedia.org/wiki/Pachisi",
  "https://en.wikipedia.org/wiki/Mexican_Train",
  "https://en.wikipedia.org/wiki/Last_card",
  "https://en.wikipedia.org/wiki/Crazy_Eights",
  "https://en.wikipedia.org/wiki/FreeCell",
  "https://en.wikipedia.org/wiki/Skat_(card_game)",
  "https://en.wikipedia.org/wiki/Coin_flipping",
  "https://en.wikipedia.org/wiki/Connect_Four",
  // Mahjong (checked live 2026-12-20).
  "https://en.wikipedia.org/wiki/Mahjong_solitaire",
  "https://en.wikipedia.org/wiki/Mahjong",
  "https://en.wikipedia.org/wiki/Hong_Kong_mahjong_scoring_rules",
  // Lights On: the star data's source (as in the game's docs/lights-on-sky-licence.md).
  "https://github.com/ofrohn/d3-celestial",
  "https://www.thebluerings.com/skat-cheat-sheet-standard-deck/",
  "https://skatgame.net/intro/Reference2.pdf",
  // Two videos on Skat's rules, as links (D-412, Klaus, 2026-12-15).
  "https://www.youtube.com/watch?v=M4OmJ8wgQ8Y",
  "https://www.youtube.com/watch?v=3SIyFzfDPHc",
  "https://www.mooeraudio.com/products/207.html",
  "https://www.mooeraudio.com/",
  "https://www.amazon.com/dp/B0FKH1X1YP?tag=game-table-20",
  "https://github.com/joakimeriksson/fm1-emu",
  "https://joakimeriksson.github.io/fm1-emu/smk37/",
  // The GE150 Pro editor, in the game's rules (ge150pro-game E-036; checked live 2026-11-30).
  "https://klaushofrichter.github.io/ge150pro-editor/",
  // The Smart Box Editor, in the game's rules and README.
  "https://klaushofrichter.github.io/smartbox-editor/",
  // The games' videos on YouTube, Klaus's own, by their short links (D-356, D-366). Klaus, 2026-12-01.
  "https://youtu.be/APWGqk_xbJU",
  "https://youtu.be/D-wh7wDRM4Q",
  "https://youtu.be/DbE1e7w6mkA",
  "https://youtu.be/1TUPg8MP-4A",
  "https://youtu.be/iyQmCAJi84E", // GE150 Pro (D-370)
  "https://youtu.be/SheDK7SQtLQ", // Copper Pipes (D-401; replaced by Klaus's new cut, D-412)
  "https://youtu.be/pH4uM5NaCMs", // Nebula Express, a minute of play (D-428; Klaus's narrated cut, D-429)
  "https://youtu.be/tRYmU8O3peA", // Nebula Express, how to play (D-428)
  "https://youtu.be/IyGeMJ0ZEXk", // Mahjong solitaire, a minute (D-440)
  "https://youtu.be/vhQdmEQTrg8", // Mahjong for four, a minute (D-440)
  "https://youtu.be/6BEIutSw_3U", // Lights On, the story (D-452)
  "https://youtu.be/ZB4vYdwE3lo", // Lights On, how it works (D-452)
  "https://youtu.be/NcUQeGGW5jk", // Orbit Burn, the race (D-462)
  "https://youtu.be/DNGN2SpsXXc", // Orbit Burn, how it flies (D-462)
  "https://youtu.be/OSyjEp7d-Fo", // Leeward, the introduction (D-493)
  "https://youtu.be/2whEqtad7lk", // Leeward, how it is played (D-493)
  "https://youtu.be/YgQ2HXuFt4E", // Leeward, a match with commentary (D-552)
  "https://youtu.be/eVEuPirtDTM", // Leeward, tips (D-558)
  "https://youtu.be/ZI6bMpnMEts", // Leeward, strategy (D-559)
  "https://youtu.be/9J8blBodSqc", // Copper Pipes, a match with commentary (D-554)
  "https://youtu.be/Iq3e5jkBL_w", // Lights On, a match with commentary (D-554)
  "https://youtu.be/WurSKieK65c", // Orbit Burn, a race with commentary (D-555)
  "https://youtu.be/0hDpkBniQ6s", // Nebula Express, a match with commentary (D-555)
  "https://youtu.be/DRfDKwZBevI", // Casino in one minute (D-571)
  "https://youtu.be/pz2sNI6OlaE", // Hold'em on the night train, the introduction (D-471)
]);

describe("the games' pages (D-344)", () => {
  it("has the landing page's cards in step with GAME_PAGES: the 22 public games, their names, players and sources", async () => {
    const home = await readFile(join(ROOT, "apps/cloud/public/site-pages/home.html"), "utf8");
    const cards = [...home.slice(home.indexOf("const GAMES = [")).matchAll(/\{ id: "([a-z0-9-]+)", name: "([^"]+)", players: "([^"]+)", src: "([a-z0-9-]+)"/g)];
    expect(cards.map((m) => m[1])).toEqual(GAME_PAGES.map((g) => g.id));
    expect(cards).toHaveLength(22);
    for (const [, id, name, players, src] of cards) {
      const d = JSON.parse(await readFile(join(SITE_GAMES_DIR, `${id}.json`), "utf8"));
      const page = GAME_PAGES.find((g) => g.id === id)!;
      expect(name, id).toBe(d.name);
      expect(players, id).toBe(playersText(d.players));
      expect(src, id).toBe(page.from);
    }
    // Each source's label as the cards show it.
    const labels = home.match(/const SRC_LABEL = (\{[^}]+\})/)![1]!;
    for (const [from, { label }] of Object.entries(SOURCE)) expect(labels, from).toContain(`${/^[a-z][a-z0-9]*$/.test(from) ? from : `"${from}"`}: "${label}"`);
  });

  it("gives no page to a local preview (D-426)", async () => {
    const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const dir = await mkdtemp(join(tmpdir(), "site-preview-"));
    try {
      await writeFile(join(dir, "manifest.json"), JSON.stringify({ id: "trial", name: "Trial", version: "1", players: { min: 1, max: 2 }, lobby: "preview" }));
      await writeFile(join(dir, "how-to-play.md"), "# Trial\n");
      await expect(siteGame(dir, "extra-games", "MIT")).rejects.toThrow(/local preview/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps the built-in games' rules and score card in step with their folders (run scripts/site-games.ts)", async () => {
    for (const { id, repo, from } of PUBLIC_GAMES) {
      if (from !== "built-in") continue;
      const { game, pictures } = await siteGame(join(ROOT, "games", id), repo, await licenceOf(ROOT));
      const kept = await readFile(join(SITE_GAMES_DIR, `${id}.json`), "utf8");
      expect(kept, `${id}: stale, run node scripts/site-games.ts`).toBe(siteGameJson(game));
      for (const p of pictures) {
        expect(await readFile(join(SITE, "rules", id, p)), `${id}: ${p}`).toEqual(await readFile(join(ROOT, "games", id, p)));
      }
    }
  });

  it("has data, 3 to 12 screenshots and the rules' pictures for every game", async () => {
    const all = await shots();
    for (const { id } of GAME_PAGES) {
      const d = JSON.parse(await readFile(join(SITE_GAMES_DIR, `${id}.json`), "utf8"));
      expect(d.id).toBe(id);
      expect(d.rules.html.length, id).toBeGreaterThan(500);
      for (const [, src] of d.rules.html.matchAll(/<img src="\/site\/([^"]+)"/g)) expect(existsSync(join(SITE, src)), `${id}: ${src}`).toBe(true);
      const list = all[id] ?? [];
      expect(list.length, `${id}: screenshots`).toBeGreaterThanOrEqual(3);
      expect(list.length, `${id}: screenshots`).toBeLessThanOrEqual(12);
      for (const s of list) {
        expect(existsSync(join(SITE, s.src.slice("/site/".length))), s.src).toBe(true);
        expect(s.caption.length, s.src).toBeGreaterThan(10);
        expect(["board", "phone", "window"]).toContain(s.kind);
      }
      expect(new Set(list.map((s) => s.src)).size, `${id}: a picture twice`).toBe(list.length);
    }
  });

  it("serves the directory and every game's page: score card, carousel, rules and links", async () => {
    await start();
    const dir = await (await get("/games")).text();
    expect(dir).toContain("<title>Games · Game Table</title>");
    for (const { id } of GAME_PAGES) expect(dir, id).toContain(`href="/games/${id}"`);
    expect(dir.match(/class="gcard /g)).toHaveLength(22);
    expect((await get("/games/no-such-game")).status).toBe(404);
    expect((await get("/games/")).status).toBe(404);
    const all = await shots();
    for (const { id } of GAME_PAGES) {
      const r = await get(`/games/${id}`);
      expect(r.status, id).toBe(200);
      const html = await r.text();
      expect(html, id).not.toMatch(/\{\{\w+\}\}/);
      expect(html.match(/<title>[^<]+ · Game Table<\/title>/), id).not.toBeNull();
      for (const row of ["Players", "AI players", "Settings remembered", "Source", "Licence"]) expect(html, `${id}: ${row}`).toContain(`<dt>${row}</dt>`);
      expect(html.match(/class="slide /g)?.length, id).toBe(all[id]!.length);
      expect(html, id).toContain('class="rules');
      expect(html, id).toContain(`href="https://github.com/`);
      // Links to other websites: only the ones listed above, each opening apart; the private games never named.
      for (const [a, href] of html.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)) {
        const url = href!.replaceAll("&amp;", "&");
        if (!url.startsWith("https://github.com/klaushofrichter/")) expect(EXTERNAL.has(url), `${id}: ${url}`).toBe(true);
        expect(a, a).toContain('target="_blank"');
        expect(a, a).toMatch(/rel="[^"]*noopener/);
      }
      expect(html).not.toMatch(/loopy|starforge|traders/i);
    }
  });

  it("marks the Amazon link as sponsored, with the tracking ID and the disclosure (D-331)", async () => {
    await start();
    let found = 0;
    for (const { id } of GAME_PAGES) {
      const html = await (await get(`/games/${id}`)).text();
      for (const [a, href] of html.matchAll(/<a\b[^>]*href="(https:\/\/(?:www\.)?(?:amazon\.[a-z.]+|amzn\.to)[^"]*)"[^>]*>[^<]*/g)) {
        found++;
        expect(new URL(href!.replaceAll("&amp;", "&")).searchParams.get("tag"), id).toBe("game-table-20");
        expect(a).toContain('rel="sponsored noopener noreferrer"');
        expect(a).toContain('target="_blank"');
        expect(a).toMatch(/sponsored link/i);
        expect(html).toContain("as an Amazon Associate we earn from qualifying purchases");
      }
    }
    expect(found).toBe(1); // GE150 Pro's
  });

  it("has the other games' links above the pictures as well as at the end, the same ones (D-351)", async () => {
    await start();
    for (const { id } of GAME_PAGES) {
      const html = await (await get(`/games/${id}`)).text();
      const navs = [...html.matchAll(/<nav class="pager[^"]*" id="(pager-top|pager-end)"[^>]*>(.*?)<\/nav>/g)];
      expect(navs.map((m) => m[1]), id).toEqual(["pager-top", "pager-end"]);
      const hrefs = navs.map((m) => [...m[2]!.matchAll(/href="([^"]+)"/g)].map((h) => h[1]));
      expect(hrefs[0], id).toHaveLength(3);
      expect(hrefs[0], id).toEqual(hrefs[1]);
      const i = GAME_PAGES.findIndex((g) => g.id === id);
      const at = (k: number) => `/games/${GAME_PAGES[(k + GAME_PAGES.length) % GAME_PAGES.length]!.id}`;
      expect(hrefs[0], id).toEqual([at(i - 1), "/games", at(i + 1)]);
      // Between the score card and the carousel.
      const top = html.indexOf('id="pager-top"');
      expect(top, id).toBeGreaterThan(html.indexOf('id="scorecard"'));
      expect(top, id).toBeLessThan(html.indexOf('id="carousel"'));
    }
  });

  it("ends a game's page with its points of interest for developers, only where it has some, each linked (D-351)", async () => {
    await start();
    // The developer guide's places, as GitHub names a heading's anchor.
    const guide = await readFile(join(ROOT, "docs/developers/game-development.md"), "utf8");
    const anchors = new Set([...guide.matchAll(/^#{2,4} (.+)$/gm)].map((m) => "#" + m[1]!.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replace(/ /g, "-")));
    for (const a of Object.keys(GUIDE)) expect(anchors.has(a), a).toBe(true);
    for (const page of GAME_PAGES) {
      const html = await (await get(`/games/${page.id}`)).text();
      const at = html.indexOf('id="developers"');
      if (!page.dev?.length) {
        expect(at, page.id).toBe(-1);
        continue;
      }
      expect(page.dev.length, page.id).toBeLessThanOrEqual(6);
      expect(at, `${page.id}: after the rules, before the links at the end`).toBeGreaterThan(html.indexOf('id="rules"'));
      expect(at, page.id).toBeLessThan(html.indexOf('id="pager-end"'));
      const sec = html.slice(at, html.indexOf('id="pager-end"'));
      expect(sec, page.id).toContain("<h2 class=\"rv\" style=\"--d:.06s\">Points of interest for developers</h2>");
      expect(sec.match(/<li>/g)?.length, page.id).toBe(page.dev.length);
      const repo = SOURCE[page.from].repo;
      for (const p of page.dev) {
        expect(p.text.length, page.id).toBeGreaterThan(20);
        // A short title over each (D-505), not said twice.
        expect(p.title.length, `${page.id}: ${p.title}`).toBeLessThanOrEqual(24);
        expect(p.text.toLowerCase().startsWith(`${p.title.toLowerCase()}:`), `${page.id}: ${p.title}`).toBe(false);
        expect(p.links.length, `${page.id}: ${p.text}`).toBeGreaterThan(0);
        for (const l of p.links) {
          if (l.startsWith("#")) expect(GUIDE[l], l).toBeDefined();
          else expect(l, page.id).toMatch(/^[a-z0-9_.-]+(\/[a-zA-Z0-9_.-]+)*\/?$/);
          expect(sec, l).toContain(`href="${devLinkHref(l, repo)}"`);
        }
      }
      // The built-in games' files are here; the others' are checked by scripts/site-games.ts against their checkouts.
      if (page.from === "built-in") expect(await missingDevLinks(page.id, ROOT), page.id).toEqual([]);
    }
    expect(devLinkHref("#7-ai-players", "x/y")).toBe(`${GUIDE_URL}#7-ai-players`);
    expect(devLinkHref("games/skat/ai/", "klaushofrichter/extra-games")).toBe("https://github.com/klaushofrichter/extra-games/tree/main/games/skat/ai");
    expect(devLinkHref("games/skat/rules.ts", "klaushofrichter/extra-games")).toBe("https://github.com/klaushofrichter/extra-games/blob/main/games/skat/rules.ts");
  });

  it("shows a video box under More about, only on the pages with a video, one link to YouTube (D-356)", async () => {
    await start();
    expect(GAME_PAGES.filter((g) => g.video).map((g) => g.id).sort()).toEqual(["backgammon", "casino", "copper-pipes", "fm1-synth", "freecell", "ge150-pro", "holdem", "leeward", "lights-on", "mahjong", "nebula-express", "orbit-burn", "skat"]);
    expect(youtubeUrl("D-wh7wDRM4Q")).toBe("https://youtu.be/D-wh7wDRM4Q"); // the short link (D-366)
    for (const page of GAME_PAGES) {
      const html = await (await get(`/games/${page.id}`)).text();
      const at = html.indexOf('id="video"');
      if (!page.video) {
        expect(at, page.id).toBe(-1);
        // Nothing of YouTube's: no link (the short links are youtu.be, D-366) and no thumbnail (D-358).
        expect(html, page.id).not.toMatch(/youtu\.be|youtube\.com|ytimg/);
        continue;
      }
      // Several videos (D-428): the first box is checked here, the others in the next test.
      const video = Array.isArray(page.video) ? page.video[0]! : page.video;
      expect(video.youtubeId, page.id).toMatch(/^[A-Za-z0-9_-]{11}$/);
      // In the side column, right after the "More about" box, before the developers' section.
      const more = html.indexOf('id="more"');
      expect(more, page.id).toBeGreaterThan(-1);
      expect(html.indexOf('class="side-col"'), page.id).toBeLessThan(more);
      expect(at, page.id).toBeGreaterThan(html.indexOf("</aside>", more));
      expect(html.slice(html.indexOf("</aside>", more) + "</aside>".length, html.lastIndexOf("<a ", at)).trim(), page.id).toBe("");
      expect(at, page.id).toBeLessThan(html.indexOf('id="pager-end"'));
      if (page.dev?.length) expect(at, page.id).toBeLessThan(html.indexOf('id="developers"'));
      const a = html.slice(html.lastIndexOf("<a ", at), html.indexOf("</a>", at) + 4);
      expect(a.match(/<a\b/g), "one link, nothing inside it is another").toHaveLength(1);
      expect(a).toContain(`href="${youtubeUrl(video.youtubeId)}"`);
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
      // The thumbnail from YouTube's image server (D-358), lazily, without a referrer, gone if it fails; no player frame.
      expect(a).toContain(`src="${youtubeThumb(video.youtubeId)}"`);
      expect(a).toMatch(/<img [^>]*loading="lazy"[^>]*referrerpolicy="no-referrer"[^>]*onerror="this.remove\(\)"/);
      expect(html).not.toMatch(/<iframe|youtube\.com\/embed|youtube-nocookie/);
      // No length: the video may be edited without a change here (D-358).
      expect(a).not.toMatch(/\d:\d\d/);
      // The page's own name and "on the Game Table"; a game with two kinds of play may name the one shown (D-440:
      // "Mahjong solitaire on the Game Table"), and Lights On's says "A game for the Game Table" (D-452).
      const name = html.match(/<h1[^>]*>([^<]+)<\/h1>/)![1]!.trim();
      const title = esc(video.title); // as the page has it ("Hold'em")
      expect((title.startsWith(`${name} `) || title.startsWith(`${name}: `)) && title.endsWith(" the Game Table"), `${page.id}: ${title}`).toBe(true);
      expect(a).toContain(`aria-label="Watch ${title} on YouTube"`);
      expect(a).toContain(`>${title}</span>`);
      // Only the title under the picture (D-361): no line with the channel, a note or "Watch on YouTube".
      expect(a.replace(/<svg[^]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).toBe(`Video ${title}${video.note ? ` ${video.note}` : ""}`);
      // A note only where the video needs one (D-370): GE150 Pro's says what the video does not show.
      expect(!!video.note, page.id).toBe(page.id === "ge150-pro");
    }
  });
  it("links a game's news articles once they are out, and not before (D-495)", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-08T18:00:00Z") });
    try {
      await start();
      const links = async () => { const html = await (await get("/games/four-in-a-row")).text(); return [...html.matchAll(/href="\/news\/([^"#]+)"/g)].map((m) => m[1]); };
      expect(await links()).toEqual(["2027-01-04-tictactoe-by-another-ai"]);
      vi.setSystemTime(new Date("2027-01-12T15:00:00Z"));
      expect(await links()).toEqual(["2027-01-12-four-in-a-row", "2027-01-04-tictactoe-by-another-ai"]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("shows a second video box after the first where a game has two videos (D-428)", async () => {
    await start();
    const two = GAME_PAGES.filter((g) => Array.isArray(g.video) && g.video.length > 1);
    expect(two.map((g) => g.id)).toEqual(["copper-pipes", "nebula-express", "mahjong", "lights-on", "orbit-burn", "leeward"]);
    for (const page of two) {
      const videos = page.video as { youtubeId: string; title: string }[];
      const html = await (await get(`/games/${page.id}`)).text();
      const first = html.indexOf('id="video"'), second = html.indexOf('id="video-2"');
      expect(first, page.id).toBeGreaterThan(-1);
      expect(second, page.id).toBeGreaterThan(first);
      const a = html.slice(html.lastIndexOf("<a ", second), html.indexOf("</a>", second) + 4);
      expect(a.match(/<a\b/g)).toHaveLength(1);
      expect(a).toContain(`href="${youtubeUrl(videos[1]!.youtubeId)}"`);
      expect(a).toContain(`src="${youtubeThumb(videos[1]!.youtubeId)}"`);
      expect(a).toContain(`>${videos[1]!.title}</span>`);
      expect(a).toContain(`aria-label="Watch ${videos[1]!.title} on YouTube"`);
    }
  });
  it("shows a picture box under the video on the pages with a picture: the small copy, a click opens the whole picture here (D-413)", async () => {
    await start();
    expect(GAME_PAGES.filter((g) => g.picture).map((g) => g.id)).toEqual(["copper-pipes", "nebula-express", "lights-on", "orbit-burn", "leeward"]);
    for (const page of GAME_PAGES) {
      const html = await (await get(`/games/${page.id}`)).text();
      const all = [page.picture ?? []].flat();
      expect(html.match(/ id="picture(-\d+)?"/g)?.length ?? 0, page.id).toBe(all.length);
      for (const [i, p] of all.entries()) {
        const at = html.indexOf(`id="picture${i ? `-${i + 1}` : ""}"`);
        // Under the video, in the side column; on this website, not a link to GitHub.
        expect(at).toBeGreaterThan(html.indexOf('id="video"'));
        const a = html.slice(html.lastIndexOf("<a ", at), html.indexOf("</a>", at));
        for (const src of [p.src, p.full]) {
          expect(src).toMatch(new RegExp(`^/site/games/${page.id}/[a-z0-9-]+\\.webp$`));
          const file = await readFile(join(ROOT, "apps/cloud/public", src));
          if (src === p.src) expect(pictureSize(file, src)).toEqual({ width: p.width, height: p.height });
          expect((await get(src)).status, src).toBe(200);
        }
        expect(a).toContain(`href="${p.full}"`);
        expect(a).toContain(`src="${p.src}"`);
        expect(a).toContain(`width="${p.width}" height="${p.height}"`);
        expect(a).toContain('target="_blank"');
        expect(a).toContain(p.title);
        }
      }
  });
  it("gives every picture on a game's page its width and height, so nothing moves when it loads (D-359)", async () => {
    await start();
    for (const { id } of GAME_PAGES) {
      const html = await (await get(`/games/${id}`)).text();
      const main = html.slice(html.indexOf("<main>"), html.indexOf("</main>"));
      const imgs = main.match(/<img\b[^>]*>/g) ?? [];
      expect(imgs.length, id).toBeGreaterThan(3);
      for (const img of imgs) expect(img, `${id}: ${img}`).toMatch(/\swidth="\d+"[^>]*\sheight="\d+"/);
      // The rules' pictures as their files are, never wider than the column or taller than 520 px.
      for (const [img, src, w, h, shown] of main.matchAll(/<img src="\/site\/(rules\/[^"]+)" width="(\d+)" height="(\d+)" style="width:min\(100%, (\d+)px\)"/g)) {
        expect(pictureSize(await readFile(join(SITE, src!)), src!), img).toEqual({ width: Number(w), height: Number(h) });
        expect(Number(shown), img).toBe(Math.round(Math.min(Number(w), (520 * Number(w)) / Number(h))));
      }
      // No big blocks behind the reveal: the carousel and the rules show at once (D-359).
      expect(main, id).not.toMatch(/class="(carousel|rules|dev-list) rv"/);
    }
    expect(pictureSize(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120">'), "a.svg")).toEqual({ width: 300, height: 120 });
    expect(pictureSize(Buffer.from('<svg stroke-width="2" width="64px" height="32">'), "a.svg")).toEqual({ width: 64, height: 32 });
    expect(pictureSize(Buffer.from("<svg>"), "a.svg")).toBeNull();
    // Only one of width and height: the other from the viewBox's proportions, as the browser draws it (D-369).
    expect(pictureSize(Buffer.from('<svg width="64" viewBox="0 0 300 120">'), "a.svg")).toEqual({ width: 64, height: 26 });
    expect(pictureSize(Buffer.from('<svg height="60" viewBox="0 0 300 120">'), "a.svg")).toEqual({ width: 150, height: 60 });
    expect(pictureSize(Buffer.from('<svg width="100%" height="60" viewBox="0 0 300 120">'), "a.svg")).toEqual({ width: 150, height: 60 });
    expect(pictureSize(Buffer.from('<svg width="64">'), "a.svg")).toBeNull();
    expect(await sizedPictures('<p><img src="/site/rules/none/x.svg" alt=""></p>')).toBe('<p><img src="/site/rules/none/x.svg" alt=""></p>');
  });
});

// Every count and every list of the public games on the website, the README and llms.txt follows GAME_PAGES (D-393):
// a new game can't be left out of one of them again.
describe("the counts and lists of games (D-393)", () => {
  const names = async () => {
    const out: Record<string, { name: string; from: string; ai: boolean; max: number }> = {};
    for (const { id, from } of GAME_PAGES) {
      const d = JSON.parse(await readFile(join(SITE_GAMES_DIR, `${id}.json`), "utf8"));
      out[id] = { name: d.name, from, ai: d.ai.supported, max: d.players.max };
    }
    return out;
  };
  const from = (all: Awaited<ReturnType<typeof names>>, f: string) => Object.entries(all).filter(([, g]) => g.from === f);

  it("says how many games there are, counted from GAME_PAGES", async () => {
    const c = gameCounts();
    expect(c.gameCount).toBe(String(GAME_PAGES.length));
    expect(c.GameCountWord).toBe("Twenty-two");
    expect(c.builtInWord).toBe("six");
    expect(c.extraWord).toBe("eight");
    expect(c.minorWord).toBe("five");
    await start();
    const home = await (await get("/")).text();
    const dir = await (await get("/games")).text();
    for (const html of [home, dir]) expect(html).not.toMatch(/\{\{(gameCount|gameCountWord|builtInWord|extraWord|minorWord)\}\}/i);
    expect(home).toContain(`<b data-count="${GAME_PAGES.length}" data-suffix=" games">0</b><span>playable out of the box</span>`);
    expect(home).toContain(`>${c.GameCountWord} games, and room for yours.</h2>`);
    expect(home).toContain(`${c.BuiltInWord} games come with the platform, one of them a solitaire for one player on the board; ${c.extraWord} more come from`);
    expect(dir).toContain(`${c.GameCountWord} games for one to eight players around one screen: ${c.builtInWord} built into the platform, ${c.extraWord} from`);
    expect(dir.match(/class="gcard /g)).toHaveLength(GAME_PAGES.length);
    // "…, a synthesizer and a guitar pedal's remote control": the other sources have one game each.
    expect(GAME_PAGES.filter((g) => g.from === "synth" || g.from === "ge150" || g.from === "smartbox").map((g) => g.id)).toEqual(["fm1-synth", "ge150-pro", "smartbox"]);
    expect(GAME_PAGES.every((g) => ["built-in", "extra", "minor", "synth", "ge150", "smartbox"].includes(g.from))).toBe(true);
  });

  it("names every game wherever the website, the README and llms.txt list them", async () => {
    const all = await names();
    const home = await readFile(join(ROOT, "apps/cloud/public/site-pages/home.html"), "utf8");
    const games = await readFile(join(ROOT, "apps/cloud/public/site-pages/games.html"), "utf8");
    const build = await readFile(join(ROOT, "apps/cloud/public/site-pages/build.html"), "utf8");
    const readme = await readFile(join(ROOT, "README.md"), "utf8");
    const llms = await readFile(join(ROOT, "llms.txt"), "utf8");
    const ids = (html: string) => [...html.matchAll(/href="\/games\/([a-z0-9-]+)"/g)].map((m) => m[1]).sort();
    // The marquee: both lines, every game for more than one.
    const lines = home.match(/<div class="marquee"[^>]*><div class="track">\n(.*)\n(.*)\n<\/div><\/div>/)!;
    const several = Object.entries(all).filter(([, g]) => g.max > 1).map(([id]) => id).sort();
    expect(ids(lines[1]!)).toEqual(several);
    expect(lines[2]).toBe(lines[1]);
    // The repository cards: each repository's games.
    for (const [repo, f] of [["games-service", "built-in"], ["extra-games", "extra"], ["minor-games", "minor"]] as const) {
      const card = home.match(new RegExp(`klaushofrichter/${repo}<small>.*?<div class="gl">(.*?)</div>`))![1]!;
      expect(ids(card), repo).toEqual(from(all, f).map(([id]) => id).sort());
    }
    const extraNames = from(all, "extra").map(([, g]) => g.name);
    // The build page's example repository and the README.
    const example = build.match(/<b>Example repository<\/b><span>([^<]+)<\/span>/)![1]!;
    for (const n of extraNames) expect(example, n).toContain(n);
    const sentence = readme.match(/is the public example, with ([^;]+);/)![1]!;
    for (const n of extraNames) expect(sentence, n).toContain(n);
    // The games page: who gets AI players, and the games for one.
    const ai = games.match(/<h3>Empty seats get AI players<\/h3><p>(.*?)<\/p>/)![1]!;
    const [withAi, forOne] = [ai.slice(0, ai.indexOf("fill empty seats")), ai.slice(ai.indexOf("fill empty seats"))];
    for (const [id, g] of Object.entries(all)) expect(g.ai ? withAi : forOne, id).toContain(g.name);
    // llms.txt: each built-in game by its folder, the example repository's games and how many, the other repositories.
    const examples = llms.slice(llms.indexOf("## Example games"), llms.indexOf("## Running it"));
    for (const [id, g] of from(all, "built-in")) expect(examples, id).toContain(`[${g.name}](https://github.com/klaushofrichter/games-service/tree/main/games/${id})`);
    const extraLine = examples.split("\n").find((l) => l.startsWith("- [Example game repository](https://github.com/klaushofrichter/extra-games)"))!;
    for (const n of extraNames) expect(extraLine, n).toContain(n);
    const word = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][extraNames.length];
    expect(llms).toContain(`(${word} games, tests against the platform, CI)`);
    for (const f of ["minor", "synth", "ge150", "smartbox"] as const) {
      const line = examples.split("\n").find((l) => l.includes(`(https://github.com/${SOURCE[f].repo})`))!;
      expect(line, f).toBeDefined();
      for (const [, g] of from(all, f)) expect(line, g.name).toContain(g.name);
    }
  });
});

// A game's questions and answers (D-430): /games/<id>/faq for every game with a `faq`, in the general FAQ's look, each
// question linkable, linked from the game's "More about" and back to it.
describe("a game's questions and answers (D-430)", () => {
  const withFaq = GAME_PAGES.filter((g) => g.faq);
  it("has Nebula Express's fifteen questions in two groups, each with its own anchor", () => {
    const faq = GAME_PAGES.find((g) => g.id === "nebula-express")!.faq!;
    expect(faq.groups.map((g) => g.title)).toEqual(["On your phone", "On the board"]);
    expect(faq.groups.map((g) => g.items.length)).toEqual([9, 6]);
    expect(withFaq.map((g) => g.id)).toEqual(["nebula-express", "lights-on", "leeward"]);
    for (const page of withFaq) {
      const ids = [...page.faq!.groups.map((g) => g.id), ...page.faq!.groups.flatMap((g) => g.items.map((i) => i.id))];
      expect(new Set(ids).size, page.id).toBe(ids.length);
      for (const id of ids) expect(id, page.id).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it("serves the page: every question with a unique anchor that links to itself, the groups, and the way back", async () => {
    await start();
    expect(withFaq.length).toBeGreaterThan(0);
    for (const page of withFaq) {
      const r = await get(faqPath(page.id));
      expect(r.status, page.id).toBe(200);
      const html = await r.text();
      const name = (JSON.parse(await readFile(join(SITE_GAMES_DIR, `${page.id}.json`), "utf8")) as { name: string }).name;
      expect(html).toContain(`<title>${name}: questions and answers · Game Table</title>`);
      expect(html).not.toMatch(/\{\{\w+\}\}/);
      const main = html.slice(html.indexOf("<main>\n"), html.indexOf("</main>"));
      const qa = [...main.matchAll(/<div class="qa(?: has-pic)?" id="([^"]+)"><div><h4><a class="qa-link" href="#([^"]+)">([^<]+)<\/a><\/h4>/g)];
      const items = page.faq!.groups.flatMap((g) => g.items);
      expect(qa.map((m) => m[1]), page.id).toEqual(items.map((i) => i.id));
      for (const m of qa) expect(m[2]).toBe(m[1]);
      const ids = [...main.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, `${page.id}: ids on the page`).toBe(ids.length);
      for (const g of page.faq!.groups) {
        expect(main).toContain(`<div class="faq-group" id="${g.id}">`);
        expect(main).toContain(`<a href="#${g.id}">${g.title}</a>`);
      }
      // Back to the game's page (the crumbs, the text and the end), and to the general questions.
      expect(main.match(new RegExp(`href="/games/${page.id}"`, "g"))!.length, page.id).toBeGreaterThanOrEqual(2);
      expect(main).toContain('href="/faq"');
      expect(main).toContain('<a href="/games">Games</a>');
      // Games is the top bar's place for it.
      expect(html).toMatch(/<a class="on" href="\/#games">Games<\/a>/);
    }
    const nx = await (await get("/games/nebula-express/faq")).text();
    for (const q of ["A Spaceport passenger says &quot;You could fly it&quot; in red. What does that mean?", "What do the rings round the stars mean?", "The game ended before the last round."]) expect(nx).toContain(q);
    expect(nx.match(/<div class="qa[" ]/g)).toHaveLength(15);
  });

  it("gives every picture its width, height and alternative text, small files that are what they say", async () => {
    await start();
    for (const page of withFaq) {
      const html = await (await get(faqPath(page.id))).text();
      const main = html.slice(html.indexOf("<main>\n"), html.indexOf("</main>"));
      const imgs = main.match(/<img\b[^>]*>/g) ?? [];
      const pictures = page.faq!.groups.flatMap((g) => g.items).flatMap((i) => (i.picture ? [i.picture] : []));
      expect(imgs, page.id).toHaveLength(pictures.length);
      for (const img of imgs) {
        expect(img).toMatch(/\salt="[^"]{20,}"/);
        expect(img).toMatch(/\swidth="\d+"[^>]*\sheight="\d+"/);
      }
      for (const p of pictures) {
        expect(p.src.startsWith(`/site/games/${page.id}/faq/`), p.src).toBe(true);
        const file = await readFile(join(SITE, p.src.slice("/site/".length)));
        expect(pictureSize(file, p.src), p.src).toEqual({ width: p.width, height: p.height });
        expect(file.length, p.src).toBeLessThan(60_000);
        const r = await get(p.src);
        expect(r.status, p.src).toBe(200);
        expect(r.headers.get("content-type")).toBe("image/webp");
      }
    }
  });

  it("is linked first under More about on the game's page, and from the general FAQ's question about it", async () => {
    await start();
    for (const page of withFaq) {
      const html = await (await get(`/games/${page.id}`)).text();
      const more = html.slice(html.indexOf('id="more"'), html.indexOf("</aside>", html.indexOf('id="more"')));
      const first = more.match(/<li><a href="([^"]+)"[^>]*>([^<]+)<\/a>/)!;
      expect(first[1], page.id).toBe(faqPath(page.id));
      expect(first[2]).toBe("Questions and answers");
      // A page of this website: the same tab, no arrow.
      expect(first[0]).not.toContain("target=");
    }
    const faq = await (await get("/faq")).text();
    const q = faq.match(/<div class="qa" id="faq-nebula-express-order">.*?<\/div>/)![0];
    expect(q).toContain('href="/games/nebula-express/faq"');
    expect(faq.match(/<div class="qa" id="faq-lights-on-lay">.*?<\/div>/)![0]).toContain('href="/games/lights-on/faq"');
  });

  it("has no such page for a game without questions, nor under another name", async () => {
    await start();
    const without = GAME_PAGES.find((g) => !g.faq)!;
    for (const path of [faqPath(without.id), "/games/nebula-express/faq/", "/games/nebula-express/faq/x", "/games/nobody/faq"]) {
      expect((await get(path)).status, path).toBe(404);
      expect(gameRoute(path), path).toBeNull();
    }
    expect(gameRoute("/games/nebula-express")).toMatchObject({ faq: false });
    expect(gameRoute("/games/nebula-express/faq")).toMatchObject({ faq: true });
  });
});
