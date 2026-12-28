// Private games with a game key on the USB stick (D-417): the computer page's key handling and the phone's one-time
// page. The key's format, the token's expiry and single use, the rate limit, the network check, and that the key is
// never on a command line, in a log or in a page (only its first characters).
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GAME_KEY_RE as STARTER_RE } from "../scripts/package/game-keys.ts";
// @ts-expect-error: plain ES modules without types (they run on the stick with the package's Node.js)
import { start } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs";
// @ts-expect-error: as above
import { cleanKey, downloads, GAME_KEY_RE, isLan, keyPrefix, phoneServer, phoneTokens, rateLimit } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/game-key-page.mjs";
import { freePort, until } from "./helpers.ts";

const KEY = "gtk_" + "AbC12dEf34GhI56jKl78MnO90pQrStUvWxYz-_0123"; // 47 characters, made up: no real key
const close: (() => unknown)[] = [];
afterEach(async () => {
  for (const c of close.splice(0)) await c();
  vi.restoreAllMocks();
});

/** A stand-in for the table's starter: writes its arguments and whether GAME_KEY reached it, answers like the real one. */
function fakeStarter(answer: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), "fake-starter-"));
  const seen = join(dir, "seen.txt");
  const file = join(dir, "game-table");
  writeFileSync(file, `#!/bin/sh\nprintf 'args: %s\\n' "$*" >> ${JSON.stringify(seen)}\nprintf 'env: %s\\n' "\${GAME_KEY:+set}" >> ${JSON.stringify(seen)}\n[ -n "$GAME_KEY" ] && printf '%s' "$GAME_KEY" > ${JSON.stringify(join(dir, "key.txt"))}\ncat <<'JSON'\n${JSON.stringify(answer)}\nJSON\n`);
  chmodSync(file, 0o755);
  return { file, seen: () => readFileSync(seen, "utf8"), keyGot: () => readFileSync(join(dir, "key.txt"), "utf8") };
}

describe("the game key (D-417)", () => {
  it("has the starter's format, and is shown by its start only", () => {
    expect(GAME_KEY_RE.source).toBe(STARTER_RE.source);
    expect(GAME_KEY_RE.test(KEY)).toBe(true);
    for (const bad of ["", "gtk_short", "GTK_" + KEY.slice(4), KEY + "!", "abc " + KEY, "gtk_" + "a".repeat(120)]) expect(GAME_KEY_RE.test(bad)).toBe(false);
    expect(cleanKey(` ${KEY.slice(0, 20)}\n${KEY.slice(20)} `)).toBe(KEY);
    expect(keyPrefix(KEY)).toBe("gtk_AbC12…");
  });
});

describe("the phone's token (D-417)", () => {
  it("is valid once, until it expires or is cancelled", () => {
    let t = 1000;
    const tokens = phoneTokens({ ttlMs: 60_000, now: () => t });
    const a = tokens.create();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(tokens.valid(a.token)).toBe(true);
    expect(tokens.valid(a.token.slice(1))).toBe(false);
    expect(tokens.valid("x".repeat(24))).toBe(false);
    expect(tokens.use(a.token)).toBe(true);
    expect(tokens.use(a.token)).toBe(false); // one key only
    expect(tokens.active()).toBeNull();
    const b = tokens.create();
    expect(tokens.valid(a.token)).toBe(false); // a new code ends the old one
    t += 60_000;
    expect(tokens.valid(b.token)).toBe(false); // expired
    const c = tokens.create();
    tokens.cancel();
    expect(tokens.valid(c.token)).toBe(false);
  });

  it("is limited per address, and only for this table's network", () => {
    let t = 0;
    const allow = rateLimit({ max: 3, windowMs: 1000, now: () => t });
    expect([allow("a"), allow("a"), allow("a"), allow("a"), allow("b")]).toEqual([true, true, true, false, true]);
    t = 1500;
    expect(allow("a")).toBe(true);
    for (const ip of ["192.168.1.20", "10.0.0.3", "172.16.4.4", "172.31.0.1", "::ffff:192.168.0.7", "127.0.0.1", "::1", "fe80::1", "fd00::2"]) expect(isLan(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "100.64.0.1", "2001:db8::1", "", undefined]) expect(isLan(ip)).toBe(false);
  });
});

describe("the phone's page (D-417)", () => {
  async function phonePage() {
    const tokens = phoneTokens();
    const keys: string[] = [];
    const dl = { running: () => false, start: (k: string) => (keys.push(k), true) };
    const server = phoneServer({ tokens, dl });
    const port = await freePort();
    await server.open(port);
    close.push(() => server.close());
    const t = tokens.create();
    const url = `http://127.0.0.1:${port}/k/${t.token}`;
    const post = (key: string) => fetch(url, { method: "POST", body: new URLSearchParams({ key }) });
    return { tokens, keys, url, port, post };
  }

  it("takes one key in the gtk_ format, never shows it back in full, and then expires", async () => {
    const p = await phonePage();
    expect((await fetch(p.url)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${p.port}/k/${"z".repeat(24)}`)).status).toBe(410);
    expect((await fetch(`http://127.0.0.1:${p.port}/`)).status).toBe(404);
    const bad = await p.post("my password");
    expect(bad.status).toBe(400);
    expect(p.keys).toEqual([]); // not a key: the code stays for a second try
    const ok = await p.post(`  ${KEY}\n`);
    const text = await ok.text();
    expect(ok.status).toBe(200);
    expect(text).toContain("gtk_AbC12…");
    expect(text).not.toContain(KEY);
    expect(p.keys).toEqual([KEY]);
    expect((await p.post(KEY)).status).toBe(410); // used
    expect((await fetch(p.url)).status).toBe(410);
  });

  it("stops answering after too many tries", async () => {
    const p = await phonePage();
    const codes = [];
    for (let i = 0; i < 14; i++) codes.push((await fetch(`http://127.0.0.1:${p.port}/k/${"w".repeat(24)}`)).status);
    expect(codes.slice(0, 12).every((c) => c === 410)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("the download on the computer page (D-417)", () => {
  it("gives the key to the starter in GAME_KEY only, and keeps only its start", async () => {
    const s = fakeStarter({ status: "refused", exitCode: 3, message: "The service did not accept the game key gtk_AbC12…: unknown key.", key: { prefix: "gtk_AbC12" }, packages: [] });
    const dl = downloads(s.file);
    expect(dl.start("not a key")).toBe(false);
    expect(dl.start(KEY)).toBe(true);
    await until(() => dl.state()?.running === false);
    expect(s.seen()).toContain("args: download-games --save-game-key --json");
    expect(s.seen()).toContain("env: set");
    expect(s.seen()).not.toContain(KEY);
    expect(s.keyGot()).toBe(KEY);
    const state = dl.state();
    expect(state).toMatchObject({ status: "refused", exitCode: 0, key: "gtk_AbC12…" });
    expect(state.message).toContain("did not accept");
    expect(JSON.stringify(state)).not.toContain(KEY);
  });

  it("the page shows the service's answer, never the key, and logs nothing of it", async () => {
    const s = fakeStarter({ status: "refused", exitCode: 3, message: "The service did not accept the game key gtk_AbC12…: unknown key.", key: { prefix: "gtk_AbC12" }, packages: [] });
    const logs: string[] = [];
    for (const m of ["log", "error", "warn", "info"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.join(" ")));
    const port = await freePort();
    const server = start(port, "http://localhost:8080/board/", { starter: s.file, phonePort: port + 1 });
    close.push(() => new Promise((ok) => server.close(ok)));
    const base = `http://127.0.0.1:${port}`;
    await until(() => fetch(`${base}/status`).then((r) => r.ok, () => false));
    const r = await fetch(`${base}/games/download`, { method: "POST", headers: { origin: base }, body: new URLSearchParams({ key: KEY }), redirect: "manual" });
    expect(r.status).toBe(303);
    await until(async () => (await (await fetch(`${base}/status`)).json()).job?.running === false);
    const html = await (await fetch(`${base}/`)).text();
    expect(html).toContain("did not accept the game key gtk_AbC12…");
    expect(html).not.toContain(KEY);
    expect(logs.join("\n")).not.toContain(KEY);
    // a form from anywhere else is refused (the page's own Origin only)
    expect((await fetch(`${base}/games/download`, { method: "POST", headers: { origin: "http://localhost:8080" }, body: new URLSearchParams({ key: KEY }) })).status).toBe(403);
  });
});

describe("forgetting the key on the computer page (D-417)", () => {
  it("asks first, naming the games; then forgets the key, removes its games and restarts the table", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fake-starter-"));
    const seen = join(dir, "seen.txt");
    const file = join(dir, "game-table");
    const installed = { savedKey: true, key: { prefix: "gtk_AbC12", expiresAt: "2027-01-31T00:00:00Z" }, packages: [{ repository: "acme/card-games", games: [{ id: "rummy", name: "Rummy", version: "1.2" }, { id: "solo", name: "Solo", version: "3.4" }] }] };
    writeFileSync(file, `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(seen)}\ncase "$*" in\n  installed-games*) cat <<'JSON'\n${JSON.stringify(installed)}\nJSON\n;;\n  *) echo done ;;\nesac\n`);
    chmodSync(file, 0o755);
    let restarts = 0;
    const logs: string[] = [];
    for (const m of ["log", "error", "warn", "info"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.join(" ")));
    const port = await freePort();
    const server = start(port, "http://localhost:8080/board/", { starter: file, phonePort: port + 1, restartTable: async () => void restarts++ });
    close.push(() => new Promise((ok) => server.close(ok)));
    const base = `http://127.0.0.1:${port}`;
    await until(() => fetch(`${base}/status`).then((r) => r.ok, () => false));

    const plain = await (await fetch(`${base}/`)).text();
    expect(plain).toContain("Forget the key…");
    expect(plain).toContain("A game key comes from whoever runs the Game Table service");
    expect(plain).not.toContain("remove its 2 games");
    const ask = await (await fetch(`${base}/?confirm=forget`)).text();
    expect(ask).toContain("Forget the key and remove its 2 games from this stick?");
    expect(ask).toContain("Rummy 1.2");
    expect(ask).toContain("Solo 3.4");
    expect(readFileSync(seen, "utf8")).not.toContain("--forget-game-key"); // asking changes nothing

    const r = await fetch(`${base}/games/forget`, { method: "POST", headers: { origin: base }, body: "", redirect: "manual" });
    expect(r.status).toBe(303);
    expect(decodeURIComponent(r.headers.get("location") ?? "")).toContain("its 2 games are removed from this stick: Rummy 1.2, Solo 3.4. The table restarts without them.");
    expect(readFileSync(seen, "utf8")).toContain("--forget-game-key --remove-games");
    expect(restarts).toBe(1);
    expect(logs.join("\n")).not.toContain("gtk_");
  });
});

describe("restarting the table with the games (D-506)", () => {
  /** The page with a table that answers until it is restarted. */
  async function page(restartTable: (table: ReturnType<typeof createServer>) => unknown) {
    const table = createServer((_q, r) => void r.end("ok"));
    await new Promise<void>((ok) => table.listen(0, "127.0.0.1", ok));
    const board = `http://127.0.0.1:${(table.address() as { port: number }).port}/board/`, port = await freePort();
    const server = start(port, board, { starter: "/bin/true", phonePort: port + 1, restartTable: async () => restartTable(table) });
    close.push(() => new Promise((ok) => server.close(ok)), () => new Promise((ok) => (table.closeAllConnections(), table.close(ok))));
    const base = `http://127.0.0.1:${port}`;
    await until(() => fetch(`${base}/status`).then((r) => r.ok, () => false));
    return { base, board, tap: () => fetch(`${base}/games/restart`, { method: "POST", headers: { origin: base }, body: "", redirect: "manual" }) };
  }
  it("goes to the starting page, which opens the board, once the table of before has stopped", async () => {
    let stopped = 0;
    const { base, board, tap } = await page((table) => void setTimeout(() => ((stopped = Date.now()), table.closeAllConnections(), table.close()), 700));
    const r = await tap(), to = new URL(r.headers.get("location")!, base);
    expect(r.status).toBe(303);
    expect(stopped).toBeGreaterThan(0); // not before: the starting page would open the old board
    expect([to.pathname, to.searchParams.get("board"), to.searchParams.get("status")]).toEqual(["/starting", board, `${base}/boot-status.json`]);
    expect(await (await fetch(to)).text()).toContain("Game Table is starting");
  });
  it("says so when the table can't be restarted", async () => {
    const r = await (await page(() => false)).tap();
    expect(decodeURIComponent(r.headers.get("location")!)).toMatch(/^\/\?m=The table could not be restarted/);
  });
});
