// The website's news (D-394): the page "/news" and its RSS feed "/news.xml", both from the entries in site-news.ts.
// Drafts are on neither; every entry has a date, a title, an author, a link to more and, for its picture, alt text.
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { esc } from "../apps/cloud/src/auth.ts";
import { startCloud } from "../apps/cloud/src/server.ts";
import { ARCHIVE_PATH, FEED_PATH, fillArticle, fillNews, NEWS, NEWS_AUTHOR, NEWS_PAGE_SIZE, newsDay, fillNewsPreview, newsEntry, newsFeed, newsHref, newsPages, publishedNews, rssDate, type NewsEntry } from "../apps/cloud/src/site-news.ts";
import { readFile } from "node:fs/promises";

let cloud: Awaited<ReturnType<typeof startCloud>> | null = null;
let base = "";
afterEach(async () => {
  await cloud?.close();
  cloud = null;
});
async function start() {
  cloud = await startCloud({ port: 0, host: "127.0.0.1", publicUrl: "https://games.example.org", adminToken: "t".repeat(20) } as never);
  base = `http://127.0.0.1:${cloud.port}`;
}
const get = (path: string) => fetch(base + path, { redirect: "manual" });

/**
 * Well-formed XML, checked without a library: every element closed in order, attributes quoted, no stray "<" or "&"
 * in text or attributes, CDATA sections closed. (The browser check parses the feed with a real XML parser too.)
 */
function wellFormed(xml: string): string[] {
  const problems: string[] = [];
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')) problems.push("no XML declaration first");
  let rest = xml.replace(/^<\?xml[^?]*\?>/, "");
  rest = rest.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  if (rest.includes("<![CDATA[") || rest.includes("]]>")) problems.push("a CDATA section not closed");
  const stack: string[] = [];
  const text = (t: string) => {
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(t)) problems.push(`a bare & in "${t.trim().slice(0, 60)}"`);
  };
  let at = 0;
  for (const m of rest.matchAll(/<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    const between = rest.slice(at, m.index);
    if (between.includes("<") || between.includes(">")) problems.push(`a stray bracket in "${between.trim().slice(0, 60)}"`);
    text(between);
    text(m[3] ?? "");
    if (m[1]) {
      const open = stack.pop();
      if (open !== m[2]) problems.push(`</${m[2]}> closes <${open}>`);
    } else if (!m[4]) stack.push(m[2]!);
    at = m.index! + m[0].length;
  }
  if (rest.slice(at).trim()) problems.push("text after the root element");
  if (stack.length) problems.push(`not closed: ${stack.join(", ")}`);
  return problems;
}
const tag = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}(?: [^>]*)?>([\\s\\S]*?)</${name}>`, "g"))].map((m) => m[1]!);
// The text between the tags (the entries are our own HTML; this only counts their sentences).
const textOf = (html: string) => html.split("<").map((part, i) => (i ? part.slice(part.indexOf(">") + 1) : part)).join("");
const sentences = (html: string) => textOf(html).split(/(?<=[.!?])\s+(?=[A-Z0-9"“(<])/).filter((s) => s.trim()).length;

describe("the news (D-394)", () => {
  it("keeps its entries as data: ids unique, dates real, newest first, 5 to 20 sentences, a link and alt text each", () => {
    const ids = NEWS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of NEWS) {
      expect(e.id, e.id).toMatch(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/);
      expect(e.id.startsWith(e.date), e.id).toBe(true);
      expect(new Date(`${e.date}T12:00:00Z`).toISOString().slice(0, 10), e.id).toBe(e.date);
      expect(e.title.length, e.id).toBeGreaterThan(5);
      const n = sentences(e.body.join(" "));
      expect(n, `${e.id}: ${n} sentences`).toBeGreaterThanOrEqual(5);
      expect(n, `${e.id}: ${n} sentences`).toBeLessThanOrEqual(20);
      expect(e.links.length, e.id).toBeGreaterThan(0);
      for (const l of e.links) expect(l.href, e.id).toMatch(/^(\/[a-z0-9/#.-]*|https:\/\/[^\s"]+)$/);
      for (const p of e.body) for (const [, href] of p.matchAll(/href="([^"]+)"/g)) expect(href, e.id).toMatch(/^(\/|https:\/\/)/);
      // Only links, italics and bold in the paragraphs.
      for (const p of e.body) for (const [t] of p.matchAll(/<\/?([a-z]+)/g)) expect(["<a", "</a", "<i", "</i", "<b", "</b"], `${e.id}: ${t}`).toContain(t);
      if (e.image) {
        expect(e.image.alt.length, e.id).toBeGreaterThan(20);
        expect(e.image.src, e.id).toMatch(/^\/site\/[a-z0-9/-]+\.(webp|jpg)$/);
      }
    }
    // The list is written newest first.
    expect(NEWS.map((e) => e.date)).toEqual([...NEWS.map((e) => e.date)].sort().reverse());
    // Every published entry's picture is one of the website's (a draft's may come with its own pull request).
    for (const e of publishedNews()) if (e.image && !e.image.src.startsWith("/site/wallpapers/")) expect(existsSync(new URL(`../apps/cloud/public${e.image.src}`, import.meta.url)), e.image.src).toBe(true);
    // Nothing of the private games or the private research repository.
    const all = JSON.stringify(NEWS).toLowerCase();
    for (const word of ["traders", "loopy", "starforge", "klaushofrichter/smartbox\"", "klaushofrichter/smartbox/", "opus", "sonnet", "haiku"]) expect(all, word).not.toContain(word);
  });

  it("leaves drafts out and sorts the published entries newest first", () => {
    const e = (id: string, date: string, draft = false): NewsEntry => ({ id: `${date}-${id}`, date, title: id, body: ["x"], links: [{ href: "/", text: "x" }], draft });
    const list = publishedNews([e("b", "2026-12-01"), e("a", "2026-12-03"), e("d", "2026-12-04", true), e("c", "2026-12-03")]);
    expect(list.map((x) => x.id)).toEqual(["2026-12-03-a", "2026-12-03-c", "2026-12-01-b"]);
    // The Copper Pipes entry waited for games-service PR #577 (its page and pictures) as a draft; it is out now.
    expect(publishedNews().map((x) => x.id)).toContain("2026-12-12-copper-pipes");
    expect(rssDate("2026-12-12")).toBe("Sat, 12 Dec 2026 12:00:00 -0600");
    expect(rssDate("2027-07-04")).toBe("Sun, 04 Jul 2027 12:00:00 -0500"); // summer time (D-490)
    expect(rssDate("2026-10-31")).toBe("Sat, 31 Oct 2026 12:00:00 -0500");
    expect(rssDate("2026-11-01")).toBe("Sun, 01 Nov 2026 12:00:00 -0600");
  });

  it("shows an entry by itself at 9:00 on its day, US Central time, on a running server (D-454)", async () => {
    // Winter time (-06:00), summer time (-05:00).
    for (const [at, day] of [["2026-12-24T14:59:59Z", "2026-12-23"], ["2026-12-24T15:00:00Z", "2026-12-24"], ["2026-12-25T06:30:00Z", "2026-12-24"], ["2026-07-01T13:59:59Z", "2026-06-30"], ["2026-07-01T14:00:00Z", "2026-07-01"]])
      expect(newsDay(new Date(at!)), at).toBe(day);
    const last = NEWS.find((e) => !e.draft)!, nine = new Date(`${last.date}T15:00:00Z`).getTime();
    vi.useFakeTimers({ toFake: ["Date"], now: nine - 1000 });
    try {
      await start();
      const shown = async () => [(await (await get("/news")).text()).includes(`id="${last.id}"`), (await (await get(FEED_PATH)).text()).includes(last.id)];
      expect(await shown()).toEqual([false, false]);
      vi.setSystemTime(nine);
      expect(await shown()).toEqual([true, true]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("previews what is not out yet on a secret address only an admin is led to (D-454)", async () => {
    const last = NEWS.find((e) => !e.draft)!;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${last.date}T14:00:00Z`).getTime() });
    try {
      await start();
      const api = "/admin/api/news-preview";
      expect((await get(api)).status).toBe(401);
      const r = await fetch(base + api, { redirect: "manual", headers: { authorization: `Bearer ${"t".repeat(20)}` } });
      expect(r.status).toBe(302);
      const to = r.headers.get("location")!;
      expect(to).toMatch(/^https:\/\/games\.example\.org\/news\/preview\/[\w-]{32}$/);
      const path = new URL(to).pathname, p = await get(path), html = await p.text();
      expect(p.status).toBe(200);
      expect([p.headers.get("x-robots-tag"), p.headers.get("cache-control"), p.headers.get("referrer-policy")]).toEqual(["noindex, nofollow", "no-store", "no-referrer"]);
      expect(html).toContain(`id="${last.id}"`);
      expect(html).toContain("9:00 AM US Central");
      // A list of all that waits stands first, each leading to its entry.
      const list = html.slice(html.indexOf('id="nw-waiting"'), html.indexOf('class="nw-entry'));
      expect(list).toContain(`<a href="#${last.id}">`);
      const shown = fillNewsPreview("{{entries}}", undefined, "2026-12-27"), ids = (re: RegExp) => [...shown.matchAll(re)].map((m) => m[1]!);
      for (const re of [/<a href="#([^"]+)">[^<]+<\/a><\/li>/g, /<article [^>]*id="([^"]+)"/g]) { expect(ids(re).length).toBeGreaterThan(3); expect(ids(re)).toEqual([...ids(re)].sort().reverse()); }
      expect(html).not.toMatch(/\{\{\w+\}\}/);
      expect(html).not.toContain('id="2026-12-12-copper-pipes"');
      // Any other address is an ordinary 404, and the public pages don't give this one away.
      for (const wrong of ["/news/preview", "/news/preview/", `${path.slice(0, -1)}${path.endsWith("A") ? "B" : "A"}`, `${path}x`]) expect((await get(wrong)).status, wrong).toBe(404);
      for (const open of ["/news", FEED_PATH, "/"]) expect(await (await get(open)).text(), open).not.toContain("news/preview");
    } finally {
      vi.useRealTimers();
    }
  });

  it("serves the feed: RSS 2.0, well-formed, newest first, absolute links, guid, pubDate, author, pictures, no drafts", async () => {
    await start();
    const r = await get(FEED_PATH);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
    const xml = await r.text();
    expect(xml).toBe(newsFeed("https://games.example.org"));
    expect(wellFormed(xml)).toEqual([]);
    expect(wellFormed("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss><a>x & y</a></rss>")).not.toEqual([]); // (the check itself finds faults)
    expect(wellFormed("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss><a></b></rss>")).not.toEqual([]);
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
    const channel = xml.slice(xml.indexOf("<channel>"), xml.indexOf("<item>"));
    expect(tag(channel, "title")[0]).toBe("Game Table news");
    expect(tag(channel, "link")[0]).toBe("https://games.example.org/news");
    expect(channel).toContain('<atom:link href="https://games.example.org/news.xml" rel="self" type="application/rss+xml"/>');
    // The disclosure, in the channel's description.
    expect(tag(channel, "description")[0]).toContain("All entries are written by Claude, an AI model, unless an entry says otherwise.");
    const items = tag(xml, "item");
    const published = newsPages().latest;
    expect(items).toHaveLength(Math.min(publishedNews().length, NEWS_PAGE_SIZE));
    expect(items.length).toBeGreaterThanOrEqual(5);
    const dates = items.map((i) => Date.parse(tag(i, "pubDate")[0]!));
    for (let k = 1; k < dates.length; k++) expect(dates[k]!).toBeLessThanOrEqual(dates[k - 1]!);
    items.forEach((item, k) => {
      const e = published[k]!;
      expect(tag(item, "title")[0]).toBe(e.title.replaceAll("&", "&amp;").replaceAll("'", "&#39;"));
      expect(tag(item, "link")[0]).toBe(`https://games.example.org/news/${e.id}`);
      expect(item).toContain(`<guid isPermaLink="true">https://games.example.org/news#${e.id}</guid>`);
      expect(tag(item, "pubDate")[0]).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} 12:00:00 -0600$/);
      expect(tag(item, "dc:creator")[0]).toBe(e.author ?? NEWS_AUTHOR);
      const html = tag(item, "description")[0]!.replace(/^<!\[CDATA\[|\]\]>$/g, "");
      // Every link and picture is absolute, and the picture is there with its alt text.
      for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) expect(url, e.id).toMatch(/^https:\/\//);
      if (e.image) expect(html).toContain(`<img src="https://games.example.org${e.image.src}" alt="`);
      expect(html).toContain(`Written by ${e.author ?? NEWS_AUTHOR}.`);
    });
    for (const e of NEWS.filter((x) => x.draft)) {
      expect(xml, e.id).not.toContain(e.id);
      expect(xml, e.id).not.toContain(e.title);
    }
  });

  it("serves the page: the entries newest first with date, author, picture and links; the feed linked; no drafts", async () => {
    await start();
    const r = await get("/news");
    expect(r.status).toBe(200);
    const page = await r.text();
    expect(page).toContain("<title>News · Game Table</title>");
    expect(page).not.toMatch(/\{\{\w+\}\}/);
    // The feed: in the head of every page, and as a link on the page.
    expect(page).toContain('<link rel="alternate" type="application/rss+xml" title="Game Table news" href="/news.xml">');
    expect(page).toMatch(/<a class="btn" href="\/news\.xml" type="application\/rss\+xml">/);
    expect(page).toContain("All entries are written by Claude, an AI model, unless an entry says otherwise");
    // Today fewer than NEWS_PAGE_SIZE entries: nothing archived, no link to the archive; the archive answers and says so.
    if (!newsPages().archived.length) {
      expect(page).not.toContain('id="nw-older"');
      const archive = await (await get(ARCHIVE_PATH)).text();
      expect(archive).toContain("<title>Older news · Game Table</title>");
      expect(archive).toContain('id="nw-empty"');
      expect(archive).not.toContain('<article class="nw-entry');
      expect(archive).not.toMatch(/\{\{\w+\}\}/);
    }
    const articles = [...page.matchAll(/<article class="nw-entry rv" id="([^"]+)"[\s\S]*?<\/article>/g)];
    expect(articles.map((m) => m[1])).toEqual(newsPages().latest.map((e) => e.id));
    for (const [html, id] of articles) {
      const e = NEWS.find((x) => x.id === id)!;
      expect(html).toContain(`<time datetime="${e.date}">`);
      expect(html).toContain(`<span class="nw-author">by ${e.author ?? NEWS_AUTHOR}</span>`);
      expect(html).toContain(`<a class="nw-perma" href="/news/${e.id}">Permalink</a>`); // (D-496)
      expect(html.match(/<p class="nw-more">[\s\S]*?<\/p>/)![0].match(/<a href=/g)!.length).toBe(e.links.length);
      for (const [img] of html.matchAll(/<img [^>]*>/g)) expect(img, id).toMatch(/ alt="[^"]{20,}"/);
      if (e.image) expect(html).toContain(`src="${e.image.src}"`);
      for (const [a, href] of html.matchAll(/<a href="(https?:[^"]+)"[^>]*>/g)) expect(a, href).toContain('target="_blank" rel="noopener noreferrer"');
    }
    for (const e of NEWS.filter((x) => x.draft)) expect(page, e.id).not.toContain(e.id);
    // Every picture of the page answers, and every link within the website leads somewhere.
    for (const [, src] of page.matchAll(/<img src="(\/site\/[^"]+)"/g)) expect((await get(src!)).status, src).toBe(200);
    for (const [, href] of page.matchAll(/<a [^>]*href="(\/[^"#]*)/g)) expect((await get(href!)).status, href).toBeLessThan(400);
    // The foot of every page leads here.
    const home = await (await get("/")).text();
    expect(home.slice(home.indexOf("<footer>"))).toContain('<a href="/news">News</a>');
    // The Instagram account (D-529), in the foot and beside the feed.
    expect(home.slice(home.indexOf("<footer>"))).toContain('href="https://www.instagram.com/games.skylar.technology/"');
  });
  it("keeps the 15 latest on the page and in the feed; the others on the archive, linked, their old permalinks led there (D-398)", async () => {
    // Test data: 18 published entries a day apart and a draft; the newest first.
    const many: NewsEntry[] = Array.from({ length: 18 }, (_, k) => {
      const date = `2026-11-${String(28 - k).padStart(2, "0")}`;
      return { id: `${date}-entry-${k}`, date, title: `Entry ${k}`, body: ["One. Two. Three. Four. Five."], links: [{ href: "/games", text: "Games" }] };
    });
    many.push({ id: "2026-11-29-draft", date: "2026-11-29", title: "Draft", draft: true, body: ["x"], links: [{ href: "/", text: "x" }] });
    expect(NEWS_PAGE_SIZE).toBe(15);
    const { latest, archived } = newsPages(many);
    expect(latest.map((e) => e.id)).toEqual(many.slice(0, 15).map((e) => e.id));
    expect(archived.map((e) => e.id)).toEqual(many.slice(15, 18).map((e) => e.id));
    expect(newsHref(many[0]!)).toBe(`/news/${many[0]!.id}`); // (the same on News and in the archive, D-496)
    expect(newsHref(many[16]!)).toBe(`/news/${many[16]!.id}`);
    await start();
    const template = await readFile(new URL("../apps/cloud/public/site-pages/news.html", import.meta.url), "utf8");
    const ids = (html: string) => [...html.matchAll(/<article class="nw-entry rv" id="([^"]+)"/g)].map((m) => m[1]);
    // The page: the 15 latest, then Older news with the link to the archive and every archived entry under its old id.
    const page = fillNews(template, many);
    expect(ids(page)).toEqual(latest.map((e) => e.id));
    expect(page).toContain(`<a class="btn" href="${ARCHIVE_PATH}">All older news →</a>`);
    for (const e of archived) expect(page).toContain(`<li class="nw-moved" id="${e.id}"><time datetime="${e.date}">`);
    for (const e of archived) expect(page).toContain(`<a href="/news/${e.id}">${e.title}</a>`);
    expect(page).toContain('moved.classList.contains("nw-moved")'); // (and the page's script follows that link at once)
    expect(page).not.toContain("2026-11-29-draft");
    // The archive: the rest, newest first, in the same look, with its own title; no link to itself.
    const archive = fillNews(template, many, true);
    expect(ids(archive)).toEqual(archived.map((e) => e.id));
    expect(archive).toContain("<!--\ntitle: News · Game Table"); // (the file's head comment; the shell gives the page its title)
    expect(archive).not.toContain('id="nw-older"');
    expect(archive).toContain(">Older news<");
    // The feed: the 15 latest, each linked where it lives.
    const xml = newsFeed("https://games.example.org", many);
    expect(tag(xml, "item")).toHaveLength(15);
    expect(tag(xml, "item").map((i) => tag(i, "link")[0])).toEqual(latest.map((e) => `https://games.example.org/news/${e.id}`));
    expect(wellFormed(xml)).toEqual([]);
    // Without anything archived: no Older news on the page, and the archive says it is empty.
    expect(fillNews(template, many.slice(0, 3))).not.toContain('id="nw-older"');
    expect(fillNews(template, many.slice(0, 3), true)).toContain('id="nw-empty"');
  });
  it("gives every entry a page of its own, archived ones too, and says so when there is none (D-496)", async () => {
    await start();
    const template = await readFile(new URL("../apps/cloud/public/site-pages/news.html", import.meta.url), "utf8");
    for (const e of publishedNews()) {
      const r = await get(`/news/${e.id}`);
      expect(r.status, e.id).toBe(200);
      const html = await r.text();
      expect(html).toContain(`<title>${esc(e.title)} · Game Table</title>`);
      expect(html).toContain(`<link rel="canonical" href="https://games.example.org/news/${e.id}">`);
      if (e.image) expect(html).toContain(`<meta property="og:image" content="https://games.example.org${e.image.src}">`);
      expect([...html.matchAll(/<article class="nw-entry rv" id="([^"]+)"/g)].map((m) => m[1])).toEqual([e.id]);
      expect(html).toContain(`<a class="nw-perma" href="/news/${e.id}">Permalink</a>`);
      expect(html).not.toMatch(/\{\{\w+\}\}/);
      expect(html.match(/<\/main>/g)).toHaveLength(1);
    }
    // Unknown, not out yet and nonsense get the same answer, which doesn't say that something waits.
    const gone = await (await get("/news/2020-01-01-never")).text();
    expect(gone).toContain("This article is not available");
    expect(gone).toContain('<meta name="robots" content="noindex">');
    expect(gone).not.toMatch(/\{\{\w+\}\}/);
    const waiting = NEWS.filter((e) => e.draft || e.date > newsDay()).map((e) => e.id);
    for (const id of [...waiting, "%3Cb%3E", "gone", "constructor", "%E0%A4%A"]) {
      const r = await get(`/news/${id}`);
      expect(r.status, id).toBe(404);
      expect(await r.text(), id).toBe(gone);
    }
    // One that left News for the archive keeps its page.
    const many: NewsEntry[] = Array.from({ length: 18 }, (_, k) => ({ id: `e-${k}`, date: `2026-11-${String(28 - k).padStart(2, "0")}`, title: `Entry ${k}`, body: ["One."], links: [{ href: "/games", text: "Games" }] }));
    expect(newsEntry("e-17", many)?.title).toBe("Entry 17");
    expect(fillArticle(template, many[17]!, many)).toContain('<a href="/news/e-16">Entry 16</a>');
    // Its beginning is the page's description: plain text, escaped once.
    const told = { ...many[0]!, body: ['<b>Salt &amp; pepper</b> on <a href="/games">the table</a>.'] };
    const shell = template.replace("<style>", '<title>x</title>\n<meta name="description" content="x">\n<style>');
    expect(fillArticle(shell, told, [told])).toContain('<meta name="description" content="Salt &amp; pepper on the table.">');
  });
  it("has the prompts of the two articles about Gemini: whole on their own pages, a link on News (D-500)", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-12T18:00:00Z") });
    try {
      await start();
      const news = await (await get("/news")).text();
      for (const [id, words] of [["2027-01-04-tictactoe-by-another-ai", "Create a Tic-Tac-Toe game for Game Table in a new public GitHub repository,"], ["2027-01-12-four-in-a-row", "TOUCH ON THE BOARD"]]) {
        const own = await (await get(`/news/${id}`)).text();
        expect(own.match(/<details class="prompt" id="prompt">[\s\S]*?<\/details>/)![0]).toContain(words);
        expect(news).toContain(`<a href="/news/${id}#prompt">The prompt, word for word</a>`);
      }
      expect(news).not.toContain("<details");
      expect(await (await get("/games/four-in-a-row")).text()).toContain('<details class="prompt" id="prompt">');
      // A prompt is what the other AI got: with our public addresses, and nothing private.
      const xml = newsFeed("https://games.example.org");
      expect(xml).toContain("TOUCH ON THE BOARD");
      expect(wellFormed(xml)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("names the game in the title of an entry about it; a round-up in its item's heading (D-399)", async () => {
    const name = async (id: string) => (JSON.parse(await readFile(new URL(`../apps/cloud/public/site-games/${id}.json`, import.meta.url), "utf8")) as { name: string }).name;
    let tied = 0;
    for (const e of NEWS) {
      // Tied to a game: a link to its page (/games/<id>) or to its folder in a repository (…/tree/main/games/<id>).
      const hrefs = [...e.links.map((l) => l.href), ...e.body.flatMap((p) => [...p.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!))];
      const games = new Set(hrefs.flatMap((h) => [...h.matchAll(/^(?:\/games\/|https:\/\/github\.com\/[^/]+\/[^/]+\/tree\/main\/games\/)([a-z0-9-]+)\/?$/g)].map((m) => m[1]!)));
      for (const id of games) {
        tied++;
        const game = await name(id);
        if (e.roundup) expect(e.body.some((p) => [...p.matchAll(/<b>([^<]+)<\/b>/g)].some((m) => m[1]!.includes(game))), `${e.id}: a heading naming ${game}`).toBe(true);
        else expect(e.title, `${e.id}: the title names ${game}`).toContain(game);
      }
    }
    expect(tied).toBeGreaterThanOrEqual(4); // (Copper Pipes, Last Card, Skat, FreeCell today: the rule is checked, not skipped)
  });
});
