// What a second code review found, by another AI (D-489, D-490), each as it was reproduced.
import { get } from "node:http";
import { createServer } from "node:http";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import WebSocket, { WebSocketServer } from "ws";
import { AiCancelled, AiWorker } from "../apps/table-host/src/ai.ts";
import { CloudLink } from "../apps/table-host/src/cloud.ts";
import { GameData } from "../apps/table-host/src/game-data.ts";
import { PhoneTimeZones } from "../apps/table-host/src/time-zone.ts";
import { writeWhole } from "../apps/table-host/src/write-whole.ts";
import { GameRepoStore, parseRepoSpec } from "../apps/cloud/src/game-repos.ts";
import { manifestSchema } from "../packages/protocol/src/index.ts";
import { bestHand, newDeck } from "../packages/sdk/src/cards.ts";
import { testHost, until } from "./helpers.ts";
import { githubTarball } from "./tar.ts";

let dir: string;
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), "review2-"))));
afterEach(() => rm(dir, { recursive: true, force: true }));

const manifest = { id: "dice", name: "Dice", version: "0.1.0", sdk: "^0.1", description: "x", players: { min: 1, max: 2 }, turnModel: "sequential", seatLayouts: [2], edges: ["north", "south", "east", "west"], seatConstraints: null, dynamicPlayers: false, saveGame: false, settings: [], ai: { supported: false, options: [], hostConfig: [] }, simulation: { supported: false, headless: false }, remoteBoardControl: true, lobbyButton: "bottom-right", permissions: [] };

it("the board's page, with the table key, only under a name of this computer", async () => {
  const t = await testHost({ publicUrl: "http://table.example.org:8080" });
  const board = (host: string) =>
    new Promise<string>((ok, no) =>
      get({ host: "127.0.0.1", port: t.host.port, path: "/board/", headers: { host } }, (r) => {
        let b = "";
        r.on("data", (c) => (b += c)).on("end", () => ok(`${r.statusCode} ${b.includes("test-key")}`));
      }).on("error", no));
  try {
    for (const h of ["localhost:8080", "127.0.0.1", "[::1]:8080", "192.168.1.20:8080", "gametable", "table.local:8080", "table.example.org:8080"]) expect([h, await board(h)]).toEqual([h, "200 true"]);
    for (const h of ["evil.example:8080", "127.0.0.1.evil.example", "localhost.evil.example", "evil.example."]) expect([h, await board(h)]).toEqual([h, "403 false"]);
  } finally {
    await t.close();
  }
});

it("display choices are measured as they are when they are read again: 4 KB", async () => {
  const t = await testHost();
  try {
    for (let i = 0; i < 2; i++) await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip" });
    expect((await t.api("POST", "/game/prefs", { prefs: { note: "桌".repeat(2000) } })).status).toBe(413);
    expect((await t.api("POST", "/game/prefs", { prefs: { note: "桌".repeat(1300) } })).status).toBe(200);
  } finally {
    await t.close();
  }
});

it("a connection says hello once", async () => {
  const t = await testHost();
  const ws = new WebSocket(`${t.base.replace("http", "ws")}/ws`);
  const got: any[] = [];
  try {
    ws.on("message", (m) => got.push(JSON.parse(String(m))));
    await new Promise((ok) => ws.on("open", ok));
    const hello = () => ws.send(JSON.stringify({ v: 1, ch: "system", type: "hello", payload: { role: "board", key: "test-key" } }));
    hello();
    await until(async () => got.some((m) => m.type === "welcome"));
    hello();
    await until(async () => got.some((m) => m.type === "error" && m.payload.status === 409));
    expect(got.filter((m) => m.type === "welcome")).toHaveLength(1);
  } finally {
    ws.close();
    await t.close();
  }
});

it("an AI player's worker stopped while it loads ends its move", async () => {
  const w = new AiWorker(join(import.meta.dirname, "../games/coin-flip/rules.ts"));
  const move = w.decide({}, 0, {}, 1, Date.now() + 1000);
  w.terminate();
  await expect(move).rejects.toBeInstanceOf(AiCancelled);
});

it("a file is replaced whole, or stays as it was", async () => {
  const f = join(dir, "table.json");
  await writeWhole(f, "one", 0o600);
  await writeWhole(f, "two", 0o600);
  expect(await readFile(f, "utf8")).toBe("two");
  expect((await stat(f)).mode & 0o777).toBe(0o600);
  await expect(writeWhole(dir, "x")).rejects.toThrow(); // can't take a folder's place
  expect(await readdir(dir)).toEqual(["table.json"]);
  expect((await readdir(join(dir, ".."))).filter((x) => x.startsWith(`${dir.split("/").at(-1)}.`))).toEqual([]);
});

it("removing an entry nobody wrote says so, whatever its name", () => {
  expect(new GameData().set({ id: "dice", name: "Dice", version: "1" } as never, "toString", null)).toBeNull();
});

it("a connection to the service that no longer answers is opened again", async () => {
  let opened = 0;
  const server = createServer((q, r) => {
    q.resume();
    r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(q.url!.endsWith("hello") ? { status: "approved", tableToken: "tok", config: {} } : { config: {} }));
  });
  const wss = new WebSocketServer({ server, autoPong: false });
  wss.on("connection", () => opened++);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const t = await testHost();
  const link = new CloudLink(t.host.table, t.host.logs, { cloudUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`, dataDir: dir, pollMs: 50, heartbeatMs: 100, socketPingMs: 100 });
  link.gateway = t.host.gateway;
  try {
    await link.start();
    await until(async () => opened >= 2);
  } finally {
    link.stop();
    wss.clients.forEach((c) => c.terminate());
    wss.close();
    server.close();
    await t.close();
  }
});

it("a private repository stays private while GitHub can't say", async () => {
  let known = true, n = 0;
  const server = createServer((q, r) => {
    if (!q.url!.includes("tarball")) return void (known ? r.writeHead(200).end('{"private":true}') : r.writeHead(502).end());
    r.writeHead(200).end(githubTarball("o/r", "abc1234", { "games/dice/manifest.json": JSON.stringify(manifest), "games/dice/rules.ts": `// ${++n}` }));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    const s = new GameRepoStore({ apiUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
    const { id } = s.add("o/r");
    const first = (await s.refresh(id)).bundle!;
    known = false;
    const b = (await s.refresh(id)).bundle!;
    expect(b.hash).not.toBe(first.hash);
    expect(b.private).toBe(true);
    expect(s.forGameKey(null)).toHaveLength(1);
  } finally {
    server.close();
  }
  expect(() => parseRepoSpec("o/r@main@x")).toThrow();
});

it("a manifest that can never work says why", () => {
  const why = (settings: unknown[]) => manifestSchema.safeParse({ ...manifest, settings }).error?.issues.map((i) => i.message);
  expect(why([{ key: "a", type: "enum" }])).toEqual(["a: a choice (enum) needs values"]);
  expect(why([{ key: "a", type: "int", min: 5, max: 1 }])).toEqual(["a: min is larger than max"]);
  expect(why([{ key: "a", type: "bool" }, { key: "a", type: "bool" }])).toEqual(["a: the key is used twice"]);
  expect(why([{ key: "a", type: "int", min: 1, max: 5 }])).toBeUndefined();
});

it("who joins during a game of fixed players gets a seat after it (D-490)", async () => {
  const t = await testHost({ aiDelayMs: 100_000 });
  const seats = async () => (await t.ok("GET", "/state")).players.map((p: any) => `${p.name}:${p.seat}`).sort().join(" ");
  try {
    await t.ok("POST", "/layout", { seats: 4 });
    const ann = await t.joinDeck("Ann");
    await t.ok("POST", "/game/select", { gameId: "lamps" });
    ann.ws.send(JSON.stringify({ v: 1, ch: "lobby", type: "ready", payload: { ready: true } }));
    await until(async () => (await t.ok("GET", "/state")).players[0].ready);
    await t.ok("POST", "/game/start");
    await t.joinDeck("Bob");
    expect(await seats()).toBe("Ann:0 Bob:null");
    await t.ok("POST", "/game/end");
    await t.ok("POST", "/game/select", { gameId: "lamps" }); // play again
    expect(await seats()).toBe("Ann:0 Bob:1");
    await t.ok("POST", "/game/close");
    expect(await seats()).toBe("Ann:0 Bob:1");
  } finally {
    await t.close();
  }
});

it("a phone's time zone the computer's page didn't take is sent again (D-490)", async () => {
  let up = false;
  const posts: string[] = [];
  const z = new PhoneTimeZones({
    url: "http://127.0.0.1:1/time-zone",
    pollMs: 20,
    fetch: (async (_u: string, init: RequestInit) => {
      if (!up) throw new Error("not there");
      if (init.method === "POST") posts.push(String(init.body));
      return new Response('{"timeZone":"UTC","source":"none"}');
    }) as unknown as typeof fetch,
  });
  z.start();
  try {
    await z.report("Europe/Berlin");
    expect(posts).toEqual([]);
    up = true;
    await until(async () => posts.length > 0);
    await new Promise((r) => setTimeout(r, 100));
    expect(posts).toEqual(['{"timeZone":"Europe/Berlin"}']);
  } finally {
    z.stop();
  }
});

it("the card helpers say what is wrong (D-490)", () => {
  expect(() => bestHand(["As", "Ks"])).toThrow("at least 5 cards, not 2");
  expect(() => newDeck(40 as never)).toThrow("no deck of 40 cards");
});
