import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { NEWS } from "../apps/cloud/src/site-news.ts";
import { facets, faults, mentions, record, type Post } from "../scripts/social-post.ts";

const posts = JSON.parse(readFileSync(new URL("../social/bluesky.json", import.meta.url), "utf8")) as Post[];
it("every approved post fits Bluesky and links to a news entry that exists", () => {
  for (const p of posts) {
    expect(faults(p), p.id).toEqual([]);
    if (p.entry === false) continue;
    expect(NEWS.some((n) => n.id === p.id), p.id).toBe(true);
    expect(record(p, {}, Object.fromEntries(mentions(p.text).map((h) => [h, "did:plc:x"]))).createdAt.startsWith(NEWS.find((n) => n.id === p.id)!.date)).toBe(true);
  }
  expect(new Set(posts.map((p) => p.id)).size).toBe(posts.length);
});
it("marks links and hashtags by their bytes, also after letters of several bytes", () => {
  const text = "Zwölf – games.skylar.technology/news/x\n#boardgames", all = facets(text), raw = Buffer.from(text);
  expect(all.map((f) => raw.subarray(f.index.byteStart, f.index.byteEnd).toString())).toEqual(["games.skylar.technology/news/x", "#boardgames"]);
  expect(all.map((f) => f.features[0])).toEqual([{ $type: "app.bsky.richtext.facet#link", uri: "https://games.skylar.technology/news/x" }, { $type: "app.bsky.richtext.facet#tag", tag: "boardgames" }]);
});
it("a mention links to the account, and an unknown one stops the post", () => {
  const text = "with @ann.bsky.social's help";
  expect(mentions(text)).toEqual(["ann.bsky.social"]);
  expect(facets(text, { "ann.bsky.social": "did:plc:a" })).toEqual([{ index: { byteStart: 5, byteEnd: 21 }, features: [{ $type: "app.bsky.richtext.facet#mention", did: "did:plc:a" }] }]);
  expect(() => facets(text)).toThrow("nobody is known as @ann.bsky.social");
});
