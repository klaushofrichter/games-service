import { expect, it } from "vitest";
import { type Approved, due, facets, faults, mentions, wrong } from "../scripts/social-post.ts";

const post = (more: Partial<Approved> = {}): Approved => ({ id: "2026-12-18-nebula-express", at: "2027-01-01T21:30Z", alt: "The board.", bluesky: "Nebula Express (18 December 2026)\n\ngames.skylar.technology/news/2026-12-18-nebula-express", instagram: "Nebula Express\n\ngames.skylar.technology/news/2026-12-18-nebula-express", ...more });
it("a post goes out at its time or a little later, never before and never the day after", () => {
  const at = (t: string) => due([post()], Date.parse(t)).length;
  expect([at("2027-01-01T21:29Z"), at("2027-01-01T21:30Z"), at("2027-01-02T02:00Z"), at("2027-01-02T09:30Z")]).toEqual([0, 1, 1, 0]);
});
it("says what is wrong with an approved post", () => {
  expect(wrong(post())).toEqual([]);
  expect(wrong(post({ at: "tomorrow" }))).toHaveLength(1);
  expect(wrong(post({ alt: "" }))).toEqual(["its picture has no description"]);
  expect(wrong(post({ instagram: "Nebula Express" }))).toHaveLength(1);
  expect(wrong(post({ instagram: `${post().instagram}${"x".repeat(2200)}` }))).toHaveLength(1);
  expect(faults({ id: "2026-12-18-nebula-express", text: `${post().bluesky}${"x".repeat(300)}`, alt: "The board." })[0]).toMatch(/300 are the most/);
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
