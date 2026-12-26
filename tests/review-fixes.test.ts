// The problems of the code review of 26 December 2026 (D-483), each as it was found.
import { connect } from "node:net";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startCloud } from "../apps/cloud/src/server.ts";
import { GameRepoStore } from "../apps/cloud/src/game-repos.ts";
import { ExtraGames, type BundleRef } from "../apps/table-host/src/extra-games.ts";
import { BUNDLE_FORMAT, encodeBundle } from "../packages/protocol/src/bundle.ts";
import { restoreSwap, swapIn } from "../scripts/package/game-keys.ts";
import { tableKeyOf } from "../scripts/package/launch.ts";
import { testHost, until } from "./helpers.ts";

const ADMIN = "admin-token-for-tests-123";
let dir: string;
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), "review-"))));
afterEach(() => rm(dir, { recursive: true, force: true }));

/** Opens a WebSocket by hand and sends bytes that are no frame; resolves when the server closed it. */
const badFrame = (port: number, path: string) =>
  new Promise<string>((done, fail) => {
    let got = "";
    const s = connect(port, "127.0.0.1", () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    s.on("data", (d) => {
      if (!got) s.write(Buffer.from([0xff, 0x80, 1, 2, 3, 4]));
      got += d.toString("latin1");
    });
    s.on("error", fail);
    s.on("close", () => done(got));
  });

describe("a message that is no WebSocket frame ends that connection only", () => {
  it("on a table", async () => {
    const t = await testHost();
    try {
      expect(await badFrame(t.host.port, "/ws")).toContain("101 Switching");
      expect((await t.api("GET", "/state")).status).toBe(200);
    } finally {
      await t.close();
    }
  });
  it("on the service, also on a connection it refuses", async () => {
    const c = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.example" });
    try {
      expect(await badFrame(c.port, "/api/remote/ws?join=ABCDEF")).toContain("101 Switching");
      expect((await fetch(`http://127.0.0.1:${c.port}/health`)).status).toBe(200);
    } finally {
      await c.close();
    }
  });
});

it("no answer to a remote board holds the join code", async () => {
  const t = await testHost();
  try {
    const code = (await t.ok("GET", "/state")).joinUrl;
    expect(code).toMatch(/\/j\/\d{4}$/);
    const r = await t.remoteApi("a-watcher", "POST", "/exchange/hold", { id: "x", open: false });
    expect(r.status).toBe(200);
    expect(r.body.joinUrl).toBe("");
    expect(JSON.stringify(r.body)).not.toContain(code);
  } finally {
    await t.close();
  }
});

it("an empty table key is none: the table makes one", async () => {
  await writeFile(join(dir, "table-key"), "");
  const key = await tableKeyOf(dir);
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  expect((await readFile(join(dir, "table-key"), "utf8")).trim()).toBe(key);
  expect(await tableKeyOf(dir)).toBe(key);
  const t = await testHost({ tableKey: "" });
  try {
    expect((await t.api("GET", "/state", undefined, "")).status).toBe(401);
    expect(t.host.tableKey).not.toBe("");
  } finally {
    await t.close();
  }
});

describe("a table keeps its extra games", () => {
  const bundle = (label: string) => {
    const files = {
      "games/dice-duel/manifest.json": JSON.stringify({ id: "dice-duel", name: "Dice Duel", version: "0.1.0", sdk: "^0.1", description: label, players: { min: 1, max: 2 }, turnModel: "sequential", seatLayouts: [2], edges: ["north", "south", "east", "west"], seatConstraints: null, dynamicPlayers: false, saveGame: false, settings: [], ai: { supported: false, options: [], hostConfig: [] }, simulation: { supported: false, headless: false }, remoteBoardControl: true, lobbyButton: "bottom-right", permissions: [] }),
      "games/dice-duel/rules.ts": `export default { setup: () => ({ label: ${JSON.stringify(label)} }), onIntent: (s) => ({ state: s }), view: (s) => s, boardView: (s) => s, isOver: () => null };`,
    };
    const b = encodeBundle({ format: BUNDLE_FORMAT, repo: "o/r", ref: "main", commit: label, games: [{ id: "dice-duel", name: "Dice Duel", version: "0.1.0" }], files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)])) });
    return { payload: b.payload, ref: { repo: "r", source: "o/r@main", hash: b.hash, commit: label, games: [] } as BundleRef };
  };
  it("while the service doesn't have them, and when an update can't be downloaded", async () => {
    const t = await testHost();
    try {
      const one = bundle("one"), two = bundle("two");
      let down = false;
      const x = new ExtraGames(t.host.table, dir, async (h) => {
        if (down) throw new Error("no connection");
        return h === one.ref.hash ? one.payload : two.payload;
      });
      const has = () => t.host.table.games.get("dice-duel")?.manifest.description;
      await x.sync([one.ref]);
      expect(has()).toBe("one");
      await x.sync([], ["r"]);
      expect(has()).toBe("one");
      down = true;
      await x.sync([two.ref]);
      expect(has()).toBe("one");
      expect(x.errors.get("r")).toBe("no connection");
      // Also after a restart without the service.
      const again = new ExtraGames(t.host.table, dir, async () => Promise.reject(new Error("no connection")));
      await again.restore();
      expect(has()).toBe("one");
      down = false;
      await x.sync([two.ref]);
      expect(has()).toBe("two");
      await x.sync([]); // taken away in the console
      expect(has()).toBeUndefined();
      expect((await readdir(x.dir)).filter((f) => f.length === 64)).toEqual([]);
    } finally {
      await t.close();
    }
  });
  it("the service names the repositories it couldn't fetch", async () => {
    const s = new GameRepoStore({ githubApiUrl: "http://127.0.0.1:9" } as ConstructorParameters<typeof GameRepoStore>[0]);
    const { id } = s.add("o/r");
    const p = s.refreshAll();
    expect(s.pending([id])).toEqual({ ids: [id], fetching: true });
    await p;
    expect(s.pending([id, "gone"])).toEqual({ ids: [id], fetching: false });
  });
});

it("a table whose approval got lost on the way gets another token, until it has used one", async () => {
  const c = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.example" });
  try {
    const base = `http://127.0.0.1:${c.port}`;
    const post = async (path: string, body: unknown, key?: string) => {
      const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };
    const hello = () => post("/api/tables/hello", { tableId: "table-12345678", name: "T" });
    const { pairingCode } = (await hello()).body;
    expect((await post(`/admin/api/tables/pair/${pairingCode}`, {}, ADMIN)).status).toBeLessThan(300);
    const lost = (await hello()).body.tableToken, second = (await hello()).body.tableToken;
    expect(second).toBeTruthy();
    expect(second).not.toBe(lost);
    expect((await post("/api/tables/heartbeat", {}, lost)).status).toBe(401);
    expect((await post("/api/tables/heartbeat", {}, second)).status).toBe(200);
    expect((await hello()).body).toEqual({ status: "approved", tokenIssued: true });
    expect((await post("/api/tables/heartbeat", {}, second)).status).toBe(200);
  } finally {
    await c.close();
  }
});

it("an answer that is no approval is a missed beat, not \"disconnected by an admin\"", async () => {
  const { createServer } = await import("node:http");
  const s = createServer((_q, r) => r.writeHead(503, { "content-type": "application/json" }).end('{"error":"full"}'));
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const t = await testHost({ cloudUrl: `http://127.0.0.1:${(s.address() as { port: number }).port}`, cloudPollMs: 20 });
  try {
    await until(() => t.host.table.cloud.status === "offline");
  } finally {
    await t.close();
    s.close();
  }
});

it("games that can't be put in place leave the ones from before", async () => {
  const at = join(dir, "repo");
  await mkdir(at);
  await writeFile(join(at, "game"), "old");
  await expect(swapIn(join(dir, "not-there.new"), at)).rejects.toThrow();
  expect(await readFile(join(at, "game"), "utf8")).toBe("old");
  // Cut short between the two renames: the next start brings them back.
  await mkdir(join(dir, "other.old"));
  await restoreSwap(join(dir, "other"));
  expect((await readdir(dir)).sort()).toEqual(["other", "repo"]);
});
