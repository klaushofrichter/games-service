// The website's news (D-394): the page "/news" and its RSS feed "/news.xml", both from the entries in site-news.ts.
// Drafts are on neither; every entry has a date, a title, an author, a link to more and, for its picture, alt text.
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { startCloud } from "../apps/cloud/src/server.ts";
import { FEED_PATH, NEWS, NEWS_AUTHOR, newsFeed, publishedNews, rssDate, type NewsEntry } from "../apps/cloud/src/site-news.ts";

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
    expect(rssDate("2026-11-01")).toBe("Sun, 01 Nov 2026 12:00:00 -0600");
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
    const published = publishedNews();
    expect(items).toHaveLength(published.length);
    expect(items.length).toBeGreaterThanOrEqual(5);
    const dates = items.map((i) => Date.parse(tag(i, "pubDate")[0]!));
    for (let k = 1; k < dates.length; k++) expect(dates[k]!).toBeLessThanOrEqual(dates[k - 1]!);
    items.forEach((item, k) => {
      const e = published[k]!;
      expect(tag(item, "title")[0]).toBe(e.title.replaceAll("&", "&amp;").replaceAll("'", "&#39;"));
      expect(tag(item, "link")[0]).toBe(`https://games.example.org/news#${e.id}`);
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
    const articles = [...page.matchAll(/<article class="nw-entry rv" id="([^"]+)"[\s\S]*?<\/article>/g)];
    expect(articles.map((m) => m[1])).toEqual(publishedNews().map((e) => e.id));
    for (const [html, id] of articles) {
      const e = NEWS.find((x) => x.id === id)!;
      expect(html).toContain(`<time datetime="${e.date}">`);
      expect(html).toContain(`<span class="nw-author">by ${e.author ?? NEWS_AUTHOR}</span>`);
      expect(html).toContain(`<a href="#${e.id}">`); // its own anchor, which the feed links to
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
  });
});
