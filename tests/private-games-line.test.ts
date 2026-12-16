// The board's "Private games" line in Advanced › This computer (D-417): the starter's summary carries the saved key's
// first characters and expiry and the games installed with a game key, never the key; the table host takes only a
// short prefix, and only the table's own board gets it.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { privateGamesOf } from "../apps/table-host/src/table.ts";
import { privateGamesSummary } from "../scripts/package/launch.ts";
import { testHost } from "./helpers.ts";

const KEY = "gtk_" + "MadeUpForTheBoardLine000000000000000000000x"; // no real key
let home = "";
let t: Awaited<ReturnType<typeof testHost>> | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
  if (home) await rm(home, { recursive: true, force: true });
});

describe("the board's private games line (D-417)", () => {
  it("the starter's summary has the key's first 9 characters, its expiry and the games, never the key", async () => {
    home = await mkdtemp(join(tmpdir(), "pg-line-"));
    const repos = join(home, "repos");
    await mkdir(join(repos, "acme", "card-games", "games", "rummy"), { recursive: true });
    await writeFile(join(repos, "acme", "card-games.json"), JSON.stringify({ repository: "acme/card-games", via: "game-key", branch: "production", commit: "a", downloaded: "x", service: "s", hash: "h", package: "p", games: [{ id: "rummy", name: "Rummy", version: "1.2" }] }));
    await mkdir(join(repos, "klaushofrichter", "extra-games", "games"), { recursive: true });
    await writeFile(join(repos, "klaushofrichter", "extra-games.json"), JSON.stringify({ repository: "klaushofrichter/extra-games", branch: "production", commit: "b", downloaded: "x" }));
    expect(await privateGamesSummary(home, repos)).toEqual({ key: null, packages: [{ repository: "acme/card-games", games: [{ name: "Rummy", version: "1.2" }] }] });
    await writeFile(join(home, "game-key"), KEY + "\n");
    await writeFile(join(home, "game-key.json"), JSON.stringify({ service: "s", keyPrefix: KEY.slice(0, 9), expiresAt: "2027-01-31T00:00:00Z", checked: null }));
    const s = await privateGamesSummary(home, repos);
    expect(s.key).toEqual({ prefix: "gtk_MadeU", expiresAt: "2027-01-31T00:00:00Z" });
    expect(JSON.stringify(s)).not.toContain(KEY.slice(0, 12));
  });

  it("the table host keeps only a short prefix: a whole key given by mistake is dropped", () => {
    const pg = privateGamesOf(JSON.stringify({ key: { prefix: KEY, expiresAt: "2027-01-31T00:00:00Z" }, packages: [{ repository: "acme/card-games", games: [{ name: "Rummy", version: "1.2" }] }, { repository: "../etc", games: [] }] }));
    expect(pg).toEqual({ key: null, packages: [{ repository: "acme/card-games", games: [{ name: "Rummy", version: "1.2" }] }] });
    expect(privateGamesOf(JSON.stringify({ key: { prefix: "gtk_AbC12", expiresAt: "soon" }, packages: [] }))).toEqual({ key: { prefix: "gtk_AbC12", expiresAt: null }, packages: [] });
    expect(privateGamesOf("not json")).toBeUndefined();
    expect(privateGamesOf(undefined)).toBeUndefined();
  });

  it("is in the table's own state, never in a remote board's", async () => {
    const privateGames = { key: { prefix: "gtk_AbC12", expiresAt: null }, packages: [{ repository: "acme/card-games", games: [{ name: "Rummy", version: "1.2" }] }] };
    t = await testHost({ privateGames });
    expect((await t.ok("GET", "/state")).privateGames).toEqual(privateGames);
    const remote = await t.remoteApi("remote-session-1", "GET", "/state");
    expect(remote.body.privateGames).toBeUndefined();
    expect(remote.body.computerPage).toBeUndefined();
  });

  it("the board draws the line on its own board only, with the guide's link and never more than the key's start", () => {
    const js = readFileSync(join(import.meta.dirname, "..", "apps", "table-host", "public", "board", "board.js"), "utf8");
    const row = js.slice(js.indexOf("function privateGamesRow()"), js.indexOf("function privateGamesRow()") + 1400);
    expect(row).toContain("if (!pg || REMOTE) return \"\";");
    expect(row).toContain("pg.key.prefix");
    expect(row).toContain("PRIVATE_GAMES_GUIDE");
    expect(js).toContain('const PRIVATE_GAMES_GUIDE = "https://games.skylar.technology/docs/install/private-games.md";');
  });
});
