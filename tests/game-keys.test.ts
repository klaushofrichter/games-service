// Game keys (D-362): the console issues a key for some or all private repositories; the packages' starter downloads the
// current bundles the key reaches and installs them, and keeps the games when the key expires or the service is gone.
// Repositories here are invented ("acme/…"): no private repository of the project is named in a test.
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startCloud } from "../apps/cloud/src/server.ts";
import { hashKey, keyExpiry, keyStale, normalizeKey, parseKeyScope, parseMonths, type GameKey } from "../apps/cloud/src/game-keys.ts";
import { decodeBundle } from "../packages/protocol/src/bundle.ts";
import { forgetGameKey, installedPackages, pickBundles, resolveGameKey, saveGameKey, syncGameKey, type OfferedBundle } from "../scripts/package/game-keys.ts";
import { packageLines, parseArgs, readmeText } from "../scripts/package/launch.ts";
import { githubTarball } from "./tar.ts";

const ADMIN = "admin-token-for-tests-123";
const TOKEN = "github_pat_reads_private_repos";
const LAUNCH = join(import.meta.dirname, "../scripts/package/launch.ts");

const manifest = (id: string, version: string) =>
  JSON.stringify({
    id, name: id.replace(/-/g, " "), version, sdk: "^0.1", description: "A test game.",
    players: { min: 1, max: 4 }, turnModel: "simultaneous", seatLayouts: [2, 4], edges: ["north", "south", "east", "west"],
    seatConstraints: null, dynamicPlayers: false, saveGame: false, settings: [],
    ai: { supported: false, options: [], hostConfig: [] }, simulation: { supported: false, headless: true },
    remoteBoardControl: true, lobbyButton: "bottom-right", permissions: [],
  });
const game = (id: string, version = "2026.11.1.1") => ({
  [`games/${id}/manifest.json`]: manifest(id, version),
  [`games/${id}/rules.ts`]: `import { defineGame } from "@game-table/sdk"; export default defineGame({ setup() { return {}; }, onIntent(s) { return { state: s }; }, view() { return {}; }, boardView() { return {}; }, isOver() { return null; } });`,
  [`games/${id}/board.js`]: "export function mount(){return{update(){},destroy(){}}}",
  [`games/${id}/deck.js`]: "export function mount(){return{update(){},destroy(){}}}",
});

// ----- a fake GitHub with invented repositories -----
let github: Server;
const gh = new Map<string, { sha: string; files: Record<string, string>; private: boolean }>();
let cloud: Awaited<ReturnType<typeof startCloud>> | null = null;
let base = "";
let port = 0;
let now = Date.now();
let dataDir: string | undefined;

/** fetch, retried once: after a restart on the same port, a kept-alive connection to the old server is closed. */
const get = async (url: string, init?: RequestInit) => {
  try {
    return await fetch(url, init);
  } catch {
    return await fetch(url, init);
  }
};
const admin = async (method: string, path: string, body?: unknown) => {
  const r = await get(`${base}${path}`, { method, headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
};
/** A request with a game key, from one client address unless `ip` (X-Forwarded-For is trusted from loopback here). */
const withKey = (path: string, key: string, ip = "198.51.100.7") => get(`${base}${path}`, { headers: { authorization: `Bearer ${key}`, "x-forwarded-for": ip } });
const start = async () => {
  cloud = await startCloud({ port, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.skylar.technology", githubApiUrl: `http://127.0.0.1:${(github.address() as { port: number }).port}`, gameRepoToken: TOKEN, gameRepoRefreshMs: 0, trustProxy: true, dataDir, now: () => now });
  port = cloud.port;
  base = `http://127.0.0.1:${port}`;
};
const stop = async () => {
  await cloud?.close();
  cloud = null;
};
const addRepo = async (repo: string) => {
  const r = await admin("POST", "/admin/api/repos", { repo, ref: "main" });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { id: string; bundle: { hash: string; private?: boolean } };
};
const newKey = async (o: Record<string, unknown> = {}) => {
  const r = await admin("POST", "/admin/api/game-keys", { name: "Anna", ...o });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { id: string; key: string; prefix: string; expiresAt: number; months: number; scope: unknown; reaches: string[] };
};
/** The service again with a DATA_DIR of its own (D-114), and the private repositories listed. */
const persistent = async () => {
  await stop();
  dataDir = await mkdtemp(join(tmpdir(), "gamekeys-"));
  port = 0;
  await start();
  for (const r of ["acme/puzzle-games", "acme/card-games"]) await addRepo(r);
};
const keyRow = async (id: string) => ((await admin("GET", "/admin/api/game-keys")).body as any[]).find((k) => k.id === id);
const offered = async (key: string) => {
  const r = await withKey("/api/game-keys/bundles", key);
  return { status: r.status, body: (await r.json()) as { key: { expiresAt: number }; bundles: OfferedBundle[]; error?: string } };
};

beforeEach(async () => {
  now = Date.now();
  port = 0;
  dataDir = undefined;
  gh.clear();
  gh.set("acme/puzzle-games@main", { sha: "aaa0001", files: game("tile-twist"), private: true });
  gh.set("acme/card-games@main", { sha: "bbb0001", files: { ...game("snap-race"), ...game("high-low") }, private: true });
  gh.set("acme/open-games@main", { sha: "ccc0001", files: game("free-roll"), private: false });
  github = createServer((req, res) => {
    const info = req.url!.match(/^\/repos\/([^/]+\/[^/]+)$/);
    const tar = req.url!.match(/^\/repos\/([^/]+\/[^/]+)\/tarball\/(.+)$/);
    const name = info?.[1] ?? tar?.[1];
    const r = name ? gh.get(`${name}@${tar ? decodeURIComponent(tar[2]) : "main"}`) : undefined;
    if (!r || (r.private && req.headers.authorization !== `Bearer ${TOKEN}`)) return void res.writeHead(404).end('{"message":"Not Found"}');
    if (info) return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ full_name: name, private: r.private }));
    res.writeHead(200, { "content-type": "application/x-gzip" }).end(githubTarball(name!, r.sha, r.files));
  });
  await new Promise<void>((ok) => github.listen(0, "127.0.0.1", ok));
  await start();
  for (const r of ["acme/puzzle-games", "acme/card-games", "acme/open-games"]) await addRepo(r);
});
afterEach(async () => {
  await stop();
  await new Promise((ok) => github.close(ok));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

describe("game keys: the pieces", () => {
  it("validity is 1, 3, 6 or 12 calendar months, one by default; nothing else, no forever", () => {
    expect(parseMonths(undefined)).toBe(1);
    for (const m of [1, 3, 6, 12]) expect(parseMonths(m)).toBe(m);
    expect(parseMonths("6")).toBe(6);
    for (const bad of [0, 2, 24, -1, "forever", "month", 1.5, "x"]) expect(() => parseMonths(bad)).toThrow(/1, 3, 6, 12/);
    const from = Date.UTC(2026, 0, 31, 12);
    expect(new Date(keyExpiry(1, from)).toISOString()).toBe("2026-03-03T12:00:00.000Z"); // as access codes count a month
    expect(new Date(keyExpiry(12, from)).toISOString()).toBe("2027-01-31T12:00:00.000Z");
  });

  it("a scope is all, or one or more repositories by owner/name", () => {
    expect(parseKeyScope({ kind: "all" })).toEqual({ kind: "all" });
    expect(parseKeyScope({ kind: "repos", repos: ["acme/b-games", "Acme/A-Games", "acme/b-games"] })).toEqual({ kind: "repos", repos: ["acme/a-games", "acme/b-games"] });
    for (const bad of [null, {}, { kind: "none" }, { kind: "repos", repos: [] }, { kind: "repos", repos: ["b-games"] }, { kind: "repos", repos: ["acme/../x"] }, { kind: "repos" }]) expect(() => parseKeyScope(bad)).toThrow();
  });

  it("only takes what looks like a key; a stale key goes after a year", () => {
    expect(normalizeKey("  gtk_" + "a".repeat(43) + " ")).toBe("gtk_" + "a".repeat(43));
    for (const bad of ["", "gtk_short", "ABCD-EFGH", 42, "Bearer gtk_" + "a".repeat(43)]) expect(normalizeKey(bad)).toBeNull();
    const k = { revokedAt: null, expiresAt: Date.UTC(2025, 0, 1) } as GameKey;
    expect(keyStale(k, Date.UTC(2025, 6, 1))).toBe(false);
    expect(keyStale(k, Date.UTC(2026, 0, 2))).toBe(true);
  });
});

describe("game keys: the console", () => {
  it("creates a key shown once, one month by default, listed by its prefix only", async () => {
    const k = await newKey();
    expect(k.key).toMatch(/^gtk_[A-Za-z0-9_-]{43}$/);
    expect(k.prefix).toBe(k.key.slice(0, 9));
    expect(k.months).toBe(1);
    expect(k.expiresAt).toBe(keyExpiry(1, now));
    expect(k.scope).toEqual({ kind: "all" });
    const list = (await admin("GET", "/admin/api/game-keys")).body as any[];
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(k.key);
    expect(list[0]).toMatchObject({ name: "Anna", prefix: k.prefix, state: "active", downloads: 0, lastUsedAt: null, reaches: ["acme/puzzle-games", "acme/card-games"] });
  });

  it("takes each validity and refuses others", async () => {
    for (const months of [1, 3, 6, 12]) expect((await newKey({ months })).expiresAt).toBe(keyExpiry(months as 1, now));
    for (const months of [0, 2, 24, "forever"]) expect((await admin("POST", "/admin/api/game-keys", { months })).status).toBe(400);
  });

  it("takes only private repositories on the list", async () => {
    expect((await newKey({ scope: { kind: "repos", repos: ["acme/card-games"] } })).reaches).toEqual(["acme/card-games"]);
    const pub = await admin("POST", "/admin/api/game-keys", { scope: { kind: "repos", repos: ["acme/open-games"] } });
    expect(pub.status).toBe(400);
    expect(pub.body.error).toMatch(/not a private repository.*acme\/open-games/);
    expect((await admin("POST", "/admin/api/game-keys", { scope: { kind: "repos", repos: ["acme/no-such-games"] } })).status).toBe(400);
    expect((await admin("POST", "/admin/api/game-keys", { scope: { kind: "repos", repos: [] } })).status).toBe(400);
  });

  it("edits name and scope, never the validity; revokes and deletes", async () => {
    const k = await newKey();
    const e = await admin("PATCH", `/admin/api/game-keys/${k.id}`, { name: "Anna's table", scope: { kind: "repos", repos: ["acme/puzzle-games"] } });
    expect(e.body).toMatchObject({ name: "Anna's table", scope: { kind: "repos", repos: ["acme/puzzle-games"] }, reaches: ["acme/puzzle-games"] });
    expect((await admin("PATCH", `/admin/api/game-keys/${k.id}`, { months: 12 })).status).toBe(400);
    expect((await admin("PATCH", `/admin/api/game-keys/${k.id}`, { scope: { kind: "repos", repos: ["acme/open-games"] } })).status).toBe(400);
    expect((await keyRow(k.id)).scope).toEqual({ kind: "repos", repos: ["acme/puzzle-games"] }); // a refused edit changes nothing
    expect((await admin("POST", `/admin/api/game-keys/${k.id}/revoke`)).body.state).toBe("revoked");
    expect((await admin("DELETE", `/admin/api/game-keys/${k.id}`)).status).toBe(200);
    expect(await keyRow(k.id)).toBeUndefined();
  });

  it("needs the console's sign-in", async () => {
    expect((await fetch(`${base}/admin/api/game-keys`)).status).toBe(401);
    expect((await fetch(`${base}/admin/api/game-keys`, { method: "POST", body: "{}" })).status).toBe(401);
  });
});

describe("game keys: downloads", () => {
  it("lists the current bundles of the private repositories the key covers, never a public one", async () => {
    const k = await newKey();
    const r = await offered(k.key);
    expect(r.status).toBe(200);
    expect(r.body.key.expiresAt).toBe(k.expiresAt);
    expect(r.body.bundles.map((b) => b.id)).toEqual(["puzzle-games", "card-games"]);
    expect(r.body.bundles[1]).toMatchObject({ repo: "acme/card-games", ref: "main", source: "acme/card-games@main", commit: "bbb0001", games: [{ id: "high-low" }, { id: "snap-race" }] });
    const one = await newKey({ scope: { kind: "repos", repos: ["acme/card-games"] } });
    expect((await offered(one.key)).body.bundles.map((b) => b.id)).toEqual(["card-games"]);
  });

  it("serves a bundle in scope in the format tables unpack, and counts it", async () => {
    const k = await newKey({ scope: { kind: "repos", repos: ["acme/card-games"] } });
    const [b] = (await offered(k.key)).body.bundles;
    const r = await withKey(`/api/game-keys/bundles/${b.hash}`, k.key);
    expect(r.status).toBe(200);
    expect(Object.keys(decodeBundle(Buffer.from(await r.arrayBuffer()), b.hash).files)).toContain("games/snap-race/rules.ts");
    const row = await keyRow(k.id);
    expect(row).toMatchObject({ downloads: 1, lastUsedAt: now, recent: [{ repo: "acme/card-games@main", commit: "bbb0001", at: now }] });
  });

  it("refuses a bundle outside the key's scope like an unknown one", async () => {
    const all = await newKey();
    const hashes = Object.fromEntries((await offered(all.key)).body.bundles.map((b) => [b.id, b.hash]));
    const one = await newKey({ scope: { kind: "repos", repos: ["acme/card-games"] } });
    const out = await withKey(`/api/game-keys/bundles/${hashes["puzzle-games"]}`, one.key);
    const unknown = await withKey(`/api/game-keys/bundles/${"0".repeat(64)}`, one.key);
    expect([out.status, unknown.status]).toEqual([404, 404]);
    expect(await out.json()).toEqual(await unknown.json());
    // A public repository's bundle isn't served with a key either.
    const pub = ((await admin("GET", "/admin/api/repos")).body.repos as any[]).find((r) => r.id === "open-games").bundle.hash;
    expect((await withKey(`/api/game-keys/bundles/${pub}`, all.key)).status).toBe(404);
    expect((await keyRow(one.id)).downloads).toBe(0);
  });

  it('"all" covers a private repository added after the key; a scope edit counts at once', async () => {
    const k = await newKey();
    gh.set("acme/word-games@main", { sha: "ddd0001", files: game("word-chain"), private: true });
    await addRepo("acme/word-games");
    expect((await offered(k.key)).body.bundles.map((b) => b.id)).toContain("word-games");
    await admin("PATCH", `/admin/api/game-keys/${k.id}`, { scope: { kind: "repos", repos: ["acme/word-games"] } });
    expect((await offered(k.key)).body.bundles.map((b) => b.id)).toEqual(["word-games"]);
  });

  it("an older key gets the newer bundle, and the old one is gone", async () => {
    const k = await newKey({ scope: { kind: "repos", repos: ["acme/puzzle-games"] } });
    const [old] = (await offered(k.key)).body.bundles;
    gh.set("acme/puzzle-games@main", { sha: "aaa0002", files: game("tile-twist", "2026.12.1.1"), private: true });
    await admin("POST", "/admin/api/repos/puzzle-games/refresh");
    const [fresh] = (await offered(k.key)).body.bundles;
    expect(fresh.hash).not.toBe(old.hash);
    expect(fresh).toMatchObject({ commit: "aaa0002", games: [{ id: "tile-twist", version: "2026.12.1.1" }] });
    expect((await withKey(`/api/game-keys/bundles/${old.hash}`, k.key)).status).toBe(404);
    expect((await withKey(`/api/game-keys/bundles/${fresh.hash}`, k.key)).status).toBe(200);
  });

  it("answers a wrong, expired and revoked key alike, with 401", async () => {
    const expiring = await newKey();
    const revoked = await newKey({ months: 12 });
    await admin("POST", `/admin/api/game-keys/${revoked.id}/revoke`);
    now = keyExpiry(1, now) + 1;
    const answers = [];
    for (const key of [`gtk_${"x".repeat(43)}`, "not a key", expiring.key, revoked.key]) {
      const r = await withKey("/api/game-keys/bundles", key, `203.0.113.${answers.length + 1}`);
      answers.push({ status: r.status, body: await r.json() });
    }
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    expect(answers[0].status).toBe(401);
    expect((await keyRow(expiring.id)).state).toBe("expired");
    expect((await withKey("/api/game-keys/bundles", revoked.key)).status).toBe(401); // also a bundle: nothing at all
  });

  it("revoking takes effect at the next request", async () => {
    const k = await newKey();
    const [b] = (await offered(k.key)).body.bundles;
    await admin("POST", `/admin/api/game-keys/${k.id}/revoke`);
    expect((await withKey(`/api/game-keys/bundles/${b.hash}`, k.key)).status).toBe(401);
  });

  it("stops an address after ten refused keys in a minute, even with a good one", async () => {
    const k = await newKey();
    for (let i = 0; i < 10; i++) expect((await withKey("/api/game-keys/bundles", `gtk_${String(i).padEnd(43, "y")}`, "192.0.2.50")).status).toBe(401);
    expect((await withKey("/api/game-keys/bundles", k.key, "192.0.2.50")).status).toBe(429);
    expect((await withKey("/api/game-keys/bundles", k.key, "192.0.2.51")).status).toBe(200); // another address
    now += 61_000;
    expect((await withKey("/api/game-keys/bundles", k.key, "192.0.2.50")).status).toBe(200);
  });
});

describe("game keys: the store (D-114)", () => {
  it("keeps keys across a restart, with no plain key on disk", async () => {
    await persistent();
    const k = await newKey({ months: 3, scope: { kind: "repos", repos: ["acme/card-games"] } });
    const [b] = (await offered(k.key)).body.bundles;
    await withKey(`/api/game-keys/bundles/${b.hash}`, k.key);
    await stop(); // checkpoints the WAL and writes the snapshot
    const bytes = Buffer.concat(["state.db", "snapshots/state.db"].map((f) => readFileSync(join(dataDir!, f))));
    expect(bytes.includes(k.key)).toBe(false);
    expect(bytes.includes(k.key.slice(4))).toBe(false);
    expect(bytes.includes(hashKey(k.key))).toBe(true);
    await start();
    await admin("POST", "/admin/api/repos/card-games/refresh");
    expect(await keyRow(k.id)).toMatchObject({ months: 3, downloads: 1, scope: { kind: "repos", repos: ["acme/card-games"] } });
    expect((await offered(k.key)).status).toBe(200);
  });
});

describe("game keys: a scope stays with its repository", () => {
  it("names repositories, not the short ids that a restart or a re-added repository renumbers", async () => {
    // Two owners' repositories of the same name: the list's ids are "puzzle-games" and "puzzle-games-2", in the order
    // the deploy list has them. A restart with the other order swaps the ids; a key must stay with acme's.
    gh.set("other/puzzle-games@main", { sha: "eee0001", files: game("other-twist"), private: true });
    await stop();
    dataDir = await mkdtemp(join(tmpdir(), "gamekeys-"));
    port = 0;
    const deploy = async (order: string[]) => {
      cloud = await startCloud({ port, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.skylar.technology", githubApiUrl: `http://127.0.0.1:${(github.address() as { port: number }).port}`, gameRepoToken: TOKEN, gameRepoRefreshMs: 0, trustProxy: true, dataDir, now: () => now, gameRepos: order });
      port = cloud.port;
      base = `http://127.0.0.1:${port}`;
      for (const r of order) await admin("POST", `/admin/api/repos/${((await admin("GET", "/admin/api/repos")).body.repos as any[]).find((x) => `${x.repo}@${x.ref}` === r).id}/refresh`);
    };
    const idOf = async (repo: string) => ((await admin("GET", "/admin/api/repos")).body.repos as any[]).find((x) => x.repo === repo).id;
    await deploy(["acme/puzzle-games@main", "other/puzzle-games@main"]);
    expect(await idOf("acme/puzzle-games")).toBe("puzzle-games");
    const k = await newKey({ scope: { kind: "repos", repos: ["acme/puzzle-games"] } });
    const games = async () => (await offered(k.key)).body.bundles.flatMap((b) => b.games.map((g) => `${b.repo}:${g.id}`));
    expect(await games()).toEqual(["acme/puzzle-games:tile-twist"]);
    await stop();
    await deploy(["other/puzzle-games@main", "acme/puzzle-games@main"]); // the ids swap
    expect(await idOf("acme/puzzle-games")).toBe("puzzle-games-2");
    expect(await games()).toEqual(["acme/puzzle-games:tile-twist"]);
    expect((await keyRow(k.id)).reaches).toEqual(["acme/puzzle-games"]);
    // Removed from the list, the key reaches nothing (never the other one); added again, under a new id, it is back.
    await stop();
    await deploy(["other/puzzle-games@main"]);
    expect(await games()).toEqual([]);
    const again = await addRepo("acme/puzzle-games");
    expect(again.id).toBe("puzzle-games-2");
    expect(await games()).toEqual(["acme/puzzle-games:tile-twist"]);
  });
});

describe("game keys: the packages' starter", () => {
  /** The starter as a program: its exit code and what it printed. */
  const run = (args: string[], env: Record<string, string> = {}) =>
    new Promise<{ code: number; out: string; err: string }>((done) => {
      execFile(process.execPath, [LAUNCH, ...args], { env: { ...process.env, GAME_KEY: "", GAME_KEY_SERVICE_URL: base, ...env }, timeout: 60_000 }, (e, out, err) =>
        done({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out, err }),
      );
    });

  it("downloads with a key into its folder, only what changed, and keeps the games when the service is gone or the key expired", async () => {
    await persistent(); // the service restarts in the middle
    const home = await mkdtemp(join(tmpdir(), "starter-keys-"));
    const k = await newKey({ months: 1 });
    // A first download: both private repositories, installed where private repositories go.
    const first = await run(["download-games", "--home", home, "--json", "--save-game-key"], { GAME_KEY: k.key });
    expect(first.code, first.out + first.err).toBe(0);
    const j = JSON.parse(first.out);
    expect(j).toMatchObject({ status: "ok", exitCode: 0, key: { prefix: k.prefix, from: "env", saved: true } });
    expect(j.packages.map((p: any) => [p.repository, p.downloadedNow])).toEqual([["acme/card-games", true], ["acme/puzzle-games", true]]);
    expect(existsSync(join(home, "repos", "acme", "puzzle-games", "games", "tile-twist", "rules.ts"))).toBe(true);
    expect(JSON.parse(await readFile(join(home, "repos", "acme", "puzzle-games.json"), "utf8"))).toMatchObject({ repository: "acme/puzzle-games", branch: "main", commit: "aaa0001", via: "game-key", package: "puzzle-games" });
    // The key was saved for later, readable by this user only, and is in no other file.
    expect((await readFile(join(home, "game-key"), "utf8")).trim()).toBe(k.key);
    if (process.platform !== "win32") expect(statSync(join(home, "game-key")).mode & 0o777).toBe(0o600);
    expect(await readFile(join(home, "game-key.json"), "utf8")).not.toContain(k.key.slice(9));

    // Again, with the saved key: nothing changed, nothing downloaded; then one repository changes.
    const again = JSON.parse((await run(["download-games", "--home", home, "--json"])).out);
    expect(again.offered.map((x: any) => x.result)).toEqual(["unchanged", "unchanged"]);
    expect((await keyRow(k.id)).downloads).toBe(2);
    gh.set("acme/puzzle-games@main", { sha: "aaa0002", files: game("tile-twist", "2026.12.1.1"), private: true });
    await admin("POST", "/admin/api/repos/puzzle-games/refresh");
    const newer = await run(["download-games", "--home", home]);
    expect(newer.code).toBe(0);
    expect(newer.out).toMatch(/acme\/puzzle-games \(main, commit aaa0002\): downloaded/);
    expect(newer.out).toMatch(/acme\/card-games \(main, commit bbb0001\): up to date/);
    expect((await keyRow(k.id)).downloads).toBe(3);

    // The service gone: exit 4, the games still installed and reported.
    await stop();
    const offline = await run(["download-games", "--home", home, "--json"]);
    expect(offline.code).toBe(4);
    expect(JSON.parse(offline.out)).toMatchObject({ status: "unreachable", packages: [{ repository: "acme/card-games" }, { repository: "acme/puzzle-games", commit: "aaa0002" }] });
    const list = await run(["installed-games", "--home", home]);
    expect(list.code).toBe(0);
    expect(list.out).toMatch(/acme\/puzzle-games \(main, commit aaa0002\): tile-twist 2026\.12\.1\.1 — installed package from 127\.0\.0\.1:\d+ \(game key\), downloaded 20\d\d-.*not from the live GitHub sources/);

    // Back, but the key has expired (on the service's clock): exit 3, and the games stay.
    await start();
    now = k.expiresAt + 1000;
    const expired = await run(["download-games", "--home", home]);
    expect(expired.code).toBe(3);
    expect(expired.out).toMatch(/did not accept the game key gtk_\S+… \(wrong, expired or revoked\)\. No downloads; the games installed before keep working/);
    expect((await installedPackages(join(home, "repos"))).map((p) => p.repository)).toEqual(["acme/card-games", "acme/puzzle-games"]);

    // Forgetting the key leaves the games; with none given, download-games says how to get one (exit 1).
    expect((await run(["--forget-game-key", "--home", home])).code).toBe(0);
    expect(existsSync(join(home, "game-key"))).toBe(false);
    const none = await run(["download-games", "--home", home]);
    expect(none.code).toBe(1);
    expect(none.err).toMatch(/No game key.*ask Klaus Hofrichter/);
    expect((await run(["installed-games", "--home", home, "--json"])).code).toBe(0);
    await rm(home, { recursive: true, force: true });
  });

  it("exits 3 for a wrong key and 5 when nothing is installed", async () => {
    const home = await mkdtemp(join(tmpdir(), "starter-keys-"));
    const wrong = await run(["download-games", "--home", home, "--game-key", `gtk_${"z".repeat(43)}`, "--save-game-key"]);
    expect(wrong.code).toBe(3);
    expect(existsSync(join(home, "game-key"))).toBe(false); // a refused key isn't saved
    expect((await run(["download-games", "--home", home, "--game-key", "ABCD-EFGH"])).code).toBe(3); // an access code isn't a game key
    expect((await run(["installed-games", "--home", home])).code).toBe(5);
    // A key file that can't be read: with --json, still one JSON object on stdout (D-368).
    const unreadable = await run(["download-games", "--home", home, "--json", "--game-key-file", join(home, "missing.txt")]);
    expect(unreadable.code).toBe(1);
    expect(JSON.parse(unreadable.out)).toMatchObject({ status: "no-key", exitCode: 1, message: expect.stringMatching(/--game-key-file .* can't be read/) });
    // A key that reaches nothing: the private repositories went from the list.
    const k = await newKey({ scope: { kind: "repos", repos: ["acme/card-games"] } });
    await admin("DELETE", "/admin/api/repos/card-games");
    expect((await run(["download-games", "--home", home, "--json"], { GAME_KEY: k.key })).code).toBe(5);
    await rm(home, { recursive: true, force: true });
  });

  it("takes the key from the option, a file, GAME_KEY or the saved file, in that order", async () => {
    const home = await mkdtemp(join(tmpdir(), "starter-keys-"));
    expect(await resolveGameKey({ home })).toBeNull();
    await saveGameKey(home, "gtk_saved");
    expect(await resolveGameKey({ home })).toEqual({ key: "gtk_saved", from: "saved" });
    expect(await resolveGameKey({ home, env: "gtk_env" })).toEqual({ key: "gtk_env", from: "env" });
    await writeFile(join(home, "k.txt"), "# for the den\n\ngtk_file\n");
    expect(await resolveGameKey({ home, env: "gtk_env", file: join(home, "k.txt") })).toEqual({ key: "gtk_file", from: "file" });
    expect(await resolveGameKey({ home, env: "gtk_env", file: join(home, "k.txt"), option: "gtk_opt" })).toEqual({ key: "gtk_opt", from: "option" });
    await expect(resolveGameKey({ home, file: join(home, "missing.txt") })).rejects.toThrow(/can't be read/);
    expect(await forgetGameKey(home)).toBe(true);
    expect(await forgetGameKey(home)).toBe(false);
    await rm(home, { recursive: true, force: true });
  });

  it("an unreachable service is said in one line, and the starter's report names installed packages", async () => {
    const home = await mkdtemp(join(tmpdir(), "starter-keys-"));
    const closed = createServer();
    await new Promise<void>((ok) => closed.listen(0, "127.0.0.1", ok));
    const nobody = `http://127.0.0.1:${(closed.address() as { port: number }).port}`;
    await new Promise((ok) => closed.close(ok));
    const r = await syncGameKey({ key: `gtk_${"q".repeat(43)}`, home, reposDir: join(home, "repos"), branch: "production", service: nobody });
    expect(r.status).toBe("unreachable");
    expect(r.message).toMatch(/can't be reached: no answer \(ECONNREFUSED\)\. No downloads; the games installed before keep working\.$/);
    // Refused after the expiry the service named last time: the starter says when it expired.
    const k = await newKey();
    await writeFile(join(home, "game-key.json"), JSON.stringify({ service: base, keyPrefix: k.prefix, expiresAt: "2026-01-01T00:00:00Z", checked: "2025-12-01T00:00:00Z" }));
    await admin("POST", `/admin/api/game-keys/${k.id}/revoke`);
    const gone = await syncGameKey({ key: k.key, home, reposDir: join(home, "repos"), branch: "production", service: base });
    expect(gone).toMatchObject({ status: "refused", message: expect.stringMatching(/did not accept the game key gtk_\S+…: it expired on 2026-01-01\. No downloads/) });
    expect(packageLines([{ repository: "acme/x-games", branch: "production", commit: "0123456789", downloaded: "2026-12-01T10:00:00Z", via: "game-key", service: "https://games.skylar.technology", hash: "h", package: "x-games", games: [{ id: "a", name: "A", version: "2026.12.1.1" }] }]))
      .toEqual(["acme/x-games (production, commit 0123456): a 2026.12.1.1 — installed package from games.skylar.technology (game key), downloaded 2026-12-01T10:00:00Z; not from the live GitHub sources"]);
    await rm(home, { recursive: true, force: true });
  });

  it("takes one package per repository, the one on the start's branch", () => {
    const b = (repo: string, ref: string) => ({ id: `${repo}-${ref}`, repo, ref }) as OfferedBundle;
    expect(pickBundles([b("acme/a", "main"), b("acme/a", "production"), b("acme/b", "main")], "production").map((x) => x.id)).toEqual(["acme/a-production", "acme/b-main"]);
    expect(pickBundles([b("acme/a", "main"), b("acme/a", "beta")], "production").map((x) => x.id)).toEqual(["acme/a-main"]);
  });

  it("names the game-key options and commands in --help, with exit codes and environment", () => {
    const help = readmeText();
    for (const s of ["--game-key", "--game-key-file", "--save-game-key", "--forget-game-key", "--json", "download-games", "installed-games", "GAME_KEY", "Exit codes", "ask Klaus Hofrichter"]) expect(help).toContain(s);
    expect(parseArgs(["download-games", "--game-key", "gtk_x", "--json"])).toMatchObject({ command: "download-games", gameKey: "gtk_x", json: true });
  });
});

describe("game keys: the package", () => {
  it("copies the starter's game-key client into the runtime beside launch.ts", () => {
    const build = readFileSync(join(import.meta.dirname, "../scripts/package/build.ts"), "utf8");
    expect(build).toContain('"scripts/package/launch.ts", "scripts/package/game-keys.ts"');
    // The starter imports nothing else from scripts/: what build.ts copies is all it needs.
    const imports = [...readFileSync(LAUNCH, "utf8").matchAll(/from "\.\/([^"]+)"/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["game-keys.ts", "games-page.ts", "platform-update.ts"]);
    for (const f of ["platform-update.ts", "games-page.ts"]) expect(build).toContain(`"scripts/package/${f}"`);
  });

  it("the public guide is served and names no private repository", async () => {
    const r = await fetch(`${base}/docs/install/private-games.md`);
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).toContain("ask **Klaus Hofrichter**".replace("ask ", "Ask "));
    const listed = JSON.parse(readFileSync(join(import.meta.dirname, "../deploy/game-repos.json"), "utf8")).repos.map((x: { repo: string }) => x.repo.split("/")[1]);
    for (const name of listed.filter((n: string) => !["extra-games", "minor-games", "synth-game"].includes(n))) {
      expect(text.toLowerCase()).not.toContain(name.replace(/-games?$/, ""));
    }
  });
});

describe("game keys on Windows (static: no Windows runner for the script in these tests)", () => {
  const ps1 = readFileSync(join(import.meta.dirname, "../scripts/windows/game-table.ps1"), "utf8");
  const build = readFileSync(join(import.meta.dirname, "../scripts/package/build.ts"), "utf8");

  it("the script takes the game key every way the starter does, and its commands", () => {
    for (const p of ["[Parameter(Position = 0)][string]$Command", "[string]$GameKey", "[string]$GameKeyFile", "[switch]$SaveGameKey", "[switch]$ForgetGameKey", "[switch]$Json", "ValueFromRemainingArguments"]) expect(ps1).toContain(p);
    // The packages' spellings, from the remaining arguments.
    for (const n of ["gamekey", "gamekeyfile", "savegamekey", "forgetgamekey", "json", "noupdate", "repos", "branch"]) expect(ps1).toMatch(new RegExp(`^\\s+"${n}" \\{`, "m"));
    expect(ps1).toContain('@("", "download-games", "installed-games") -notcontains $Command');
    expect(ps1).toContain("$env:GAME_KEY"); // a key in the environment counts as known (no GitHub question)
  });

  it("a wrong command line is said on stderr, so -Json leaves stdout empty (D-368)", () => {
    expect(ps1).toContain("function Stop-Usage([string]$Text) { [Console]::Error.WriteLine($Text); exit 1 }");
    // Everything from the parameters to the first use of Say is argument checking: nothing there writes to stdout.
    const parsing = ps1.slice(ps1.indexOf("function Stop-Usage"), ps1.indexOf('$Owner = "klaushofrichter"'));
    expect(parsing.match(/Stop-Usage "/g)?.length).toBe(4);
    expect(parsing).not.toContain("Write-Host");
  });

  it("forwards to games-service's starter with its home and branch, and exits with its code", () => {
    expect(ps1).toContain('$launch = Join-Path $gs "scripts\\package\\launch.ts"');
    expect(ps1).toContain('$all = @($launch) + $ArgList + @("--home", $InstallDir, "--branch", $Branch)');
    expect(ps1).toMatch(/Start-Process -FilePath \$nodeExe [^\n]*-NoNewWindow -PassThru/); // its own process: output untouched, environment inherited
    expect(ps1).toContain("exit (Invoke-Starter $cmdArgs)");
    expect(ps1).toContain('if ($Json) { $cmdArgs += "--json" }');
    expect(ps1).toContain('if ($GameKey) { $keyArgs += @("--game-key", $GameKey) }');
    expect(ps1).toContain('if ($GameKeyFile) { $keyArgs += @("--game-key-file", $GameKeyFile) }');
    expect(ps1).toContain('if ($SaveGameKey) { $keyArgs += "--save-game-key" }');
    // Every option the starter's download-games and installed-games take is one the script passes on or sets.
    const starterOptions = ["game-key", "game-key-file", "save-game-key", "json", "home", "branch"];
    for (const o of starterOptions) expect(ps1).toContain(`"--${o}"`);
    // Windows PowerShell 5.1 reads a script without a byte-order mark as ANSI: ASCII only.
    expect(/[^\x00-\x7f]/.test(ps1)).toBe(false);
  });

  it("both Windows starters pass the exit code on and don't wait for a key press in a script or for the commands", () => {
    const block = build.match(/^export const WINDOWS_CMD_EXIT = \[([\s\S]*?)\];/m)![1];
    // Each line of the array: '…' or "…" (a .cmd line), in order.
    const lines = [...block.matchAll(/^\s*(['"])(.*)\1,?$/gm)].map((m) => m[2]);
    expect(lines.length).toBe(9);
    expect(lines.at(-1)).toBe("exit /b %RC%");
    expect(lines).toContain('if /i "%~1"=="download-games" set "HOLD="');
    expect(build).toContain("...WINDOWS_CMD_EXIT,");
    expect(build).not.toContain("if errorlevel 1 if not defined CI pause");
    // The script's own starter has the same lines, in the same order.
    let at = 0;
    for (const l of lines) {
      at = ps1.indexOf(l, at);
      expect(at, l).toBeGreaterThan(0);
    }
    expect(ps1).not.toContain("if errorlevel 1 if not defined CI pause");
  });

  it("uses the newer one of two copies of a game, as the starter does (D-502, D-581)", () => {
    const loop = ps1.slice(ps1.indexOf("foreach ($fo in $folders)"), ps1.indexOf("if ($sources.Count -gt 0)"));
    const at = ["$newer = (Compare-GameVersion $version $versions[$g.Name]) -gt 0", "if (-not $newer) { continue }", "Remove-Item -Recurse -Force $dest", "$versions[$g.Name] = $version", "Copy-Item -Recurse"].map((l) => loop.indexOf(l));
    expect(at.every((x, i) => x > (at[i - 1] ?? 0)), at.join()).toBe(true);
  });

  it("the help names the commands, options, exit codes and where to get a key", () => {
    for (const s of [".PARAMETER Command", ".PARAMETER GameKey", ".PARAMETER GameKeyFile", ".PARAMETER SaveGameKey", ".PARAMETER ForgetGameKey", ".PARAMETER Json", "download-games", "installed-games", "Exit codes", "Klaus Hofrichter", "GAME_KEY"]) expect(ps1).toContain(s);
  });
});
