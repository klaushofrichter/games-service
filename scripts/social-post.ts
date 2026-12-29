#!/usr/bin/env node
// Game Table's accounts on Bluesky and Instagram.
//
//   node scripts/social-post.ts check     # logs in to both and reads who they are; posts nothing
//   node scripts/social-post.ts bluesky   # posts what social/bluesky.json lists and the account doesn't have yet, in its order
//   node scripts/social-post.ts remove <key> …   # takes posts off Bluesky; a key is the end of a post's address
//
// social/bluesky.json holds approved posts only. A post has the time it goes out, as on Instagram, and names its
// entry's date in the title; its picture is the one of the
// branch instagram-pictures.
// The keys come from the environment (on GitHub: the repository's secrets) and are never printed: BLUESKY_APP_PASSWORD, an
// app password without access to direct messages, and INSTAGRAM_TOKEN, a token of Meta's app.
import { readFile } from "node:fs/promises";

const BLUESKY = "skylar-technology.bsky.social";
const INSTAGRAM = { id: "17841463776742670", name: "games.skylar.technology" };
const GRAPH = "https://graph.facebook.com/v27.0";

/** An answer as JSON; a refusal is an error that says what the service said, without what was sent. */
async function ask(what: string, url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const e = body.error, says = typeof e === "object" && e ? (e as { message?: string }).message : [e, body.message].filter(Boolean).join(": ");
    throw new Error(`${what}: ${r.status} ${says ?? ""}`.trim());
  }
  return body;
}

/** A session on the account's own server: what every other call needs. */
async function bluesky(password: string) {
  const s = await ask("Bluesky login", "https://bsky.social/xrpc/com.atproto.server.createSession", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: BLUESKY, password }) });
  const doc = s.didDoc as { service?: { id: string; serviceEndpoint: string }[] } | undefined;
  return { did: String(s.did), handle: String(s.handle), token: String(s.accessJwt), server: doc?.service?.find((x) => x.id.endsWith("#atproto_pds"))?.serviceEndpoint ?? "https://bsky.social" };
}

async function checkBluesky(password: string) {
  const s = await bluesky(password);
  const p = await ask("Bluesky profile", `${s.server}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(s.did)}`, { headers: { authorization: `Bearer ${s.token}` } });
  // The profile as people see it, the newest on top.
  const feed = (await ask("Bluesky feed", `${s.server}/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(s.did)}&limit=10`, { headers: { authorization: `Bearer ${s.token}` } })).feed as { post: { uri: string; indexedAt: string; record: { text?: string; createdAt?: string } } }[];
  for (const { post } of feed) console.log(`  ${post.record.createdAt} (seen ${post.indexedAt}) ${post.uri.split("/").at(-1)} ${post.record.text?.split("\n")[0]}`);
  // A session made with an app password says so in its token; the main password must not be used here.
  const scope = String((JSON.parse(Buffer.from(s.token.split(".")[1] ?? "", "base64url").toString() || "{}") as { scope?: string }).scope ?? "");
  if (!scope.includes("appPass")) throw new Error("Bluesky: this is not an app password; use one, not the account's main password");
  return `Bluesky: @${s.handle}, ${String(p.postsCount ?? 0)} posts, app password${scope.includes("Privileged") ? " WITH access to direct messages (not needed)" : " without access to direct messages"}`;
}
async function checkInstagram(token: string) {
  // What a wrong paste looks like, said without showing any of it.
  const odd = [/^bearer/i.test(token) && 'it begins with "Bearer"', /\s/.test(token) && "it has a space or a line break inside", /["']/.test(token) && "it has quotation marks", /[^\x21-\x7e\s]/.test(token) && "it has characters no token has", !/^EAA/.test(token) && "it doesn't begin with EAA", token.length < 100 && "it is shorter than Meta's tokens"].filter(Boolean);
  if (odd.length) throw new Error(`Instagram: the token looks wrong: ${odd.join(", ")}`);
  const headers = { authorization: `Bearer ${token}` };
  const a = await ask("Instagram account", `${GRAPH}/${INSTAGRAM.id}?fields=username,media_count`, { headers });
  if (a.username !== INSTAGRAM.name) throw new Error("Instagram: the token reads another account");
  const may = ((await ask("Instagram permissions", `${GRAPH}/me/permissions`, { headers })).data as { permission: string; status: string }[]).some((p) => p.permission === "instagram_content_publish" && p.status === "granted");
  if (!may) throw new Error("Instagram: the token may not publish");
  const all = ((await ask("Instagram accounts", `${GRAPH}/me/assigned_instagram_accounts?fields=id`, { headers })).data as unknown[]).length;
  return `Instagram: ${INSTAGRAM.name}, ${String(a.media_count)} posts, may publish${all > 1 ? `; the token reaches ${all} accounts` : ", reaches this account only"}`;
}

/** `entry: false`: a post without a news entry, such as the introduction; its id begins with its day all the same. */
export interface Post { id: string; text: string; alt: string; entry?: false }
/** The accounts a text names. */
export const mentions = (text: string) => [...text.matchAll(/(?<=^|\s)@((?:[a-z0-9-]+\.)+[a-z]+)/g)].map((m) => m[1]!);
/** The parts of a text that can be tapped: its links, hashtags and mentions, by their place in bytes, as Bluesky wants them. `dids`: the accounts behind the handles. */
export function facets(text: string, dids: Record<string, string> = {}) {
  const bytes = (s: string) => Buffer.byteLength(s), out: { index: { byteStart: number; byteEnd: number }; features: Record<string, string>[] }[] = [];
  for (const m of text.matchAll(/(?<=^|\s)(?:games\.skylar\.technology[^\s]*|#[A-Za-z]\w*|@(?:[a-z0-9-]+\.)+[a-z]+)/g)) {
    const did = m[0].startsWith("@") ? dids[m[0].slice(1)] : "";
    if (did === undefined) throw new Error(`nobody is known as ${m[0]}`);
    const byteStart = bytes(text.slice(0, m.index)), index = { byteStart, byteEnd: byteStart + bytes(m[0]) };
    out.push({ index, features: [did ? { $type: "app.bsky.richtext.facet#mention", did } : m[0].startsWith("#") ? { $type: "app.bsky.richtext.facet#tag", tag: m[0].slice(1) } : { $type: "app.bsky.richtext.facet#link", uri: `https://${m[0]}` }] });
  }
  return out;
}
/** A day as a post's title names it. */
const day = (id: string) => new Date(`${id.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** What is wrong with a post before it goes out. */
export function faults(p: Post): string[] {
  const long = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(p.text)].length;
  return [
    ...(/^\d{4}-\d\d-\d\d-[a-z0-9-]+$/.test(p.id) ? [] : ["its id is not a news entry's"]),
    ...(long > 300 ? [`${long} characters, 300 are the most`] : []),
    ...(p.text.includes(p.entry === false ? "games.skylar.technology" : `games.skylar.technology/news/${p.id}`) ? [] : ["it doesn't link to its entry"]),
    ...(p.entry === false || p.text.split("\n")[0]!.endsWith(`(${day(p.id)})`) ? [] : ["its title doesn't name the entry's date"]),
    ...(p.alt ? [] : ["its picture has no description"]),
  ];
}
/** The post as Bluesky keeps it. */
export const record = (p: Post, image: unknown, dids: Record<string, string> = {}) => ({
  $type: "app.bsky.feed.post", text: p.text, createdAt: new Date().toISOString(), langs: ["en"], facets: facets(p.text, dids),
  embed: { $type: "app.bsky.embed.images", images: [{ image, alt: p.alt, aspectRatio: { width: 1080, height: 1350 } }] },
});

async function postBluesky(password: string) {
  const posts = JSON.parse(await readFile(new URL("../social/bluesky.json", import.meta.url), "utf8")) as Post[];
  const bad = posts.flatMap((p) => faults(p).map((f) => `${p.id}: ${f}`));
  if (bad.length) throw new Error(bad.join("; "));
  const s = await bluesky(password), authorization = `Bearer ${s.token}`, have = new Set<string>();
  // What the account has already: never twice.
  for (let cursor = ""; ; ) {
    const r = await ask("Bluesky posts", `${s.server}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(s.did)}&collection=app.bsky.feed.post&limit=100${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { headers: { authorization } });
    const list = r.records as { value: { text?: string } }[];
    for (const p of posts) if (list.some((x) => (p.entry === false ? x.value.text === p.text : x.value.text?.includes(`/news/${p.id}`)))) have.add(p.id);
    if (!r.cursor || !list.length) break;
    cursor = String(r.cursor);
  }
  for (const p of posts) {
    if (have.has(p.id)) { console.log(`there already: ${p.id}`); continue; }
    const dids: Record<string, string> = {};
    for (const h of mentions(p.text)) dids[h] = String((await ask(`Bluesky: who is @${h}`, `${s.server}/xrpc/com.atproto.identity.resolveHandle?handle=${h}`, { headers: { authorization } })).did);
    const pic = await fetch(`https://raw.githubusercontent.com/klaushofrichter/games-service/instagram-pictures/${p.id}.jpg`, { signal: AbortSignal.timeout(30_000) });
    if (!pic.ok) throw new Error(`${p.id}: no picture on the branch instagram-pictures (${pic.status})`);
    const bytes = await pic.arrayBuffer();
    if (bytes.byteLength > 2_000_000) throw new Error(`${p.id}: its picture is larger than 2 MB`);
    const { blob } = await ask("Bluesky picture", `${s.server}/xrpc/com.atproto.repo.uploadBlob`, { method: "POST", headers: { authorization, "content-type": "image/jpeg" }, body: bytes });
    const made = await ask("Bluesky post", `${s.server}/xrpc/com.atproto.repo.createRecord`, { method: "POST", headers: { authorization, "content-type": "application/json" }, body: JSON.stringify({ repo: s.did, collection: "app.bsky.feed.post", record: record(p, blob, dids) }) });
    console.log(`posted: ${p.id} https://bsky.app/profile/${s.handle}/post/${String(made.uri).split("/").at(-1)}`);
  }
}

async function removeBluesky(password: string, keys: string[]) {
  if (!keys.length || keys.some((k) => !/^[a-z2-7]{13}$/.test(k))) throw new Error("remove: which posts? A key is the end of a post's address");
  const s = await bluesky(password);
  for (const rkey of keys) {
    await ask("Bluesky removal", `${s.server}/xrpc/com.atproto.repo.deleteRecord`, { method: "POST", headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" }, body: JSON.stringify({ repo: s.did, collection: "app.bsky.feed.post", rkey }) });
    console.log(`removed: ${rkey}`);
  }
}

async function main(what: string | undefined) {
  const env = (name: string) => { const v = process.env[name]?.trim(); if (!v) throw new Error(`${name} is not set`); return v; };
  if (what === "bluesky") return postBluesky(env("BLUESKY_APP_PASSWORD"));
  if (what === "remove") return removeBluesky(env("BLUESKY_APP_PASSWORD"), process.argv.slice(3));
  if (what !== "check") throw new Error("node scripts/social-post.ts check | bluesky | remove <key> …");
  const done = await Promise.allSettled([(async () => checkBluesky(env("BLUESKY_APP_PASSWORD")))(), (async () => checkInstagram(env("INSTAGRAM_TOKEN")))()]);
  for (const r of done) console.log(r.status === "fulfilled" ? `ok: ${r.value}` : `FAILED: ${(r.reason as Error).message}`);
  if (done.some((r) => r.status === "rejected")) process.exitCode = 1;
}
if (import.meta.main) await main(process.argv[2]).catch((e: Error) => { console.error(`FAILED: ${e.message}`); process.exitCode = 1; });
