import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { NEWS } from "../apps/cloud/src/site-news.ts";
import { facets, faults, record, type Post } from "../scripts/social-post.ts";

const posts = JSON.parse(readFileSync(new URL("../social/bluesky.json", import.meta.url), "utf8")) as Post[];
it("every approved post fits Bluesky and links to a news entry that exists", () => {
  for (const p of posts) {
    expect(faults(p), p.id).toEqual([]);
    if (p.entry === false) continue;
    expect(NEWS.some((n) => n.id === p.id), p.id).toBe(true);
    expect(record(p, {}).createdAt.startsWith(NEWS.find((n) => n.id === p.id)!.date)).toBe(true);
  }
  expect(new Set(posts.map((p) => p.id)).size).toBe(posts.length);
});
it("marks links and hashtags by their bytes, also after letters of several bytes", () => {
  const text = "Zwölf – games.skylar.technology/news/x\n#boardgames", all = facets(text), raw = Buffer.from(text);
  expect(all.map((f) => raw.subarray(f.index.byteStart, f.index.byteEnd).toString())).toEqual(["games.skylar.technology/news/x", "#boardgames"]);
  expect(all.map((f) => f.features[0])).toEqual([{ $type: "app.bsky.richtext.facet#link", uri: "https://games.skylar.technology/news/x" }, { $type: "app.bsky.richtext.facet#tag", tag: "boardgames" }]);
});
