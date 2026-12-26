// A repository that hasn't changed isn't downloaded again: by the service every hour, and by the packages' starter.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameRepoStore } from "../apps/cloud/src/game-repos.ts";
import { fetchGames } from "../scripts/package/launch.ts";
import { githubTarball } from "./tar.ts";

let server: Server, base = "", etag = '"one"', label = "one", asked: string[] = [], dir = "";
const manifest = { id: "dice", name: "Dice", version: "0.1.0", sdk: "^0.1", description: "x", players: { min: 1, max: 2 }, turnModel: "sequential", seatLayouts: [2], edges: ["north", "south", "east", "west"], seatConstraints: null, dynamicPlayers: false, saveGame: false, settings: [], ai: { supported: false, options: [], hostConfig: [] }, simulation: { supported: false, headless: false }, remoteBoardControl: true, lobbyButton: "bottom-right", permissions: [] };
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "etag-"));
  asked = [];
  server = createServer((q, r) => {
    if (!q.url!.includes("tar")) return void r.writeHead(200).end('{"private":false}');
    asked.push(String(q.headers["if-none-match"] ?? "-"));
    if (q.headers["if-none-match"] === etag) return void r.writeHead(304).end();
    r.writeHead(200, { etag }).end(githubTarball("o/r", "abc1234", { "games/dice/manifest.json": JSON.stringify(manifest), "games/dice/rules.ts": `// ${label}` }));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  server.close();
  await rm(dir, { recursive: true, force: true });
});

it("the service keeps its bundle until the repository changes", async () => {
  const s = new GameRepoStore({ apiUrl: base });
  const { id } = s.add("o/r");
  const first = (await s.refresh(id)).bundle!;
  const again = await s.refresh(id);
  expect(again.error).toBeNull();
  expect(again.bundle!.hash).toBe(first.hash);
  expect(again.bundle!.payload).toBe(first.payload);
  (etag = '"two"'), (label = "two");
  expect((await s.refresh(id)).bundle!.hash).not.toBe(first.hash);
  expect(asked).toEqual(["-", '"one"', '"one"']);
});

it("the starter keeps the folder until the repository changes, and loads it when it is gone", async () => {
  (etag = '"one"'), (label = "one");
  const real = fetch;
  vi.stubGlobal("fetch", (_u: string, o: RequestInit) => real(`${base}/tar`, o));
  const rules = () => readFile(join(dir, "o", "r", "games", "dice", "rules.ts"), "utf8");
  await fetchGames("o/r", "main", dir, null);
  await fetchGames("o/r", "main", dir, null);
  expect(await rules()).toBe("// one");
  (etag = '"two"'), (label = "two");
  await fetchGames("o/r", "main", dir, null);
  expect(await rules()).toBe("// two");
  await rm(join(dir, "o", "r", "games"), { recursive: true });
  await fetchGames("o/r", "main", dir, null);
  expect(await rules()).toBe("// two");
  expect(asked).toEqual(["-", '"one"', '"one"', "-"]);
});
