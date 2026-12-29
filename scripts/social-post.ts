#!/usr/bin/env node
// Game Table's accounts on Bluesky and Instagram.
//
//   node scripts/social-post.ts check     # logs in to both and reads who they are; posts nothing
//
// The keys come from the environment (on GitHub: the repository's secrets) and are never printed: BLUESKY_APP_PASSWORD, an
// app password without access to direct messages, and INSTAGRAM_TOKEN, a token of Meta's app.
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

if (process.argv[2] !== "check") {
  console.error("node scripts/social-post.ts check");
  process.exit(2);
}
const env = (name: string) => process.env[name]?.trim() || Promise.reject(new Error(`${name} is not set`));
const done = await Promise.allSettled([(async () => checkBluesky(await env("BLUESKY_APP_PASSWORD")))(), (async () => checkInstagram(await env("INSTAGRAM_TOKEN")))()]);
for (const r of done) console.log(r.status === "fulfilled" ? `ok: ${r.value}` : `FAILED: ${(r.reason as Error).message}`);
if (done.some((r) => r.status === "rejected")) process.exit(1);
