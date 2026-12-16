// Forgetting a game key with its games (D-417): `game-table --forget-game-key --remove-games` removes the packages
// installed with a game key, found by their own records, and the key and what the starter remembers of it; nothing
// else: repositories downloaded from GitHub stay, and so does a record that doesn't name its own folder.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installedPackages, removeKeyPackages } from "../scripts/package/game-keys.ts";

const LAUNCH = join(import.meta.dirname, "../scripts/package/launch.ts");
const KEY = "gtk_" + "MadeUpForTheTest0000000000000000000000000x"; // no real key
let home = "";
afterEach(async () => void (home && (await rm(home, { recursive: true, force: true }))));

/** A starter's folder: a saved key, its state, two packages from a game key, two repositories from GitHub, and a stray record. */
async function folder() {
  home = await mkdtemp(join(tmpdir(), "remove-key-games-"));
  const repos = join(home, "repos");
  const repo = async (owner: string, name: string, info: Record<string, unknown>) => {
    await mkdir(join(repos, owner, name, "games", "g1"), { recursive: true });
    await writeFile(join(repos, owner, name, "games", "g1", "manifest.json"), "{}");
    await writeFile(join(repos, owner, `${name}.json`), JSON.stringify(info));
  };
  const pkg = (repository: string, games: { id: string; version: string }[]) => ({ repository, branch: "production", commit: "a".repeat(40), downloaded: "2026-12-16T00:00:00Z", via: "game-key", service: "https://example.invalid", hash: "h", package: repository, games });
  await repo("acme", "card-games", pkg("acme/card-games", [{ id: "rummy", version: "2026.12.1.1" }]));
  await repo("acme", "puzzle-game", pkg("acme/puzzle-game", [{ id: "tiles", version: "2026.12.2.1" }]));
  await repo("klaushofrichter", "extra-games", { repository: "klaushofrichter/extra-games", branch: "production", commit: "b".repeat(40), downloaded: "2026-12-16T00:00:00Z" });
  await repo("acme", "via-github", { repository: "acme/via-github", branch: "main", commit: "c".repeat(40), downloaded: "2026-12-16T00:00:00Z" });
  // A record that says "game-key" but names another repository: not this folder's, so left alone.
  await repo("acme", "stray", pkg("klaushofrichter/extra-games", []));
  await writeFile(join(home, "game-key"), KEY + "\n", { mode: 0o600 });
  await writeFile(join(home, "game-key.json"), JSON.stringify({ service: "https://example.invalid", keyPrefix: KEY.slice(0, 9), expiresAt: null, checked: null }));
  return repos;
}

const run = (args: string[]) =>
  new Promise<{ code: number; out: string; err: string }>((done) => {
    execFile(process.execPath, [LAUNCH, ...args], { env: { ...process.env, GAME_KEY: "" } }, (e, out, err) => done({ code: (e as { code?: number } | null)?.code ?? 0, out, err }));
  });

describe("forgetting a game key with its games (D-417)", () => {
  it("removes only the packages installed with a game key", async () => {
    const repos = await folder();
    // (the stray record is listed by what it says, but it isn't its folder's: removal leaves it)
    expect((await installedPackages(repos)).map((p) => p.repository)).toEqual(["acme/card-games", "acme/puzzle-game", "klaushofrichter/extra-games"]);
    const removed = await removeKeyPackages(repos);
    expect(removed.map((p) => p.repository)).toEqual(["acme/card-games", "acme/puzzle-game"]);
    for (const gone of ["acme/card-games", "acme/card-games.json", "acme/puzzle-game", "acme/puzzle-game.json"]) expect(existsSync(join(repos, gone))).toBe(false);
    for (const stays of ["klaushofrichter/extra-games/games/g1/manifest.json", "klaushofrichter/extra-games.json", "acme/via-github/games", "acme/stray/games", "acme/stray.json"]) expect(existsSync(join(repos, stays))).toBe(true);
    expect((await installedPackages(repos)).map((p) => p.repository)).toEqual(["klaushofrichter/extra-games"]);
  });

  it("the starter: --forget-game-key --remove-games removes the key, its state and its games, and prints no key", async () => {
    const repos = await folder();
    const r = await run(["--forget-game-key", "--remove-games", "--home", home]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("The saved game key is deleted");
    expect(r.out).toMatch(/Removed the games installed with a game key \(2 packages\)/);
    expect(r.out).toContain("acme/card-games: rummy 2026.12.1.1");
    expect(r.out + r.err).not.toContain(KEY);
    expect(existsSync(join(home, "game-key"))).toBe(false);
    expect(existsSync(join(home, "game-key.json"))).toBe(false);
    expect(existsSync(join(repos, "acme", "card-games"))).toBe(false);
    expect(existsSync(join(repos, "klaushofrichter", "extra-games", "games"))).toBe(true);
    // again: nothing left to remove
    const again = await run(["--forget-game-key", "--remove-games", "--home", home]);
    expect(again.out).toContain("No game key was saved.");
    expect(again.out).toContain("No games were installed with a game key.");
  });

  it("the starter: --forget-game-key alone keeps the games; --remove-games alone is refused", async () => {
    const repos = await folder();
    const r = await run(["--forget-game-key", "--home", home]);
    expect(r.out).toContain("The games it downloaded stay installed.");
    expect(existsSync(join(repos, "acme", "card-games", "games"))).toBe(true);
    const alone = await run(["--remove-games", "--home", home]);
    expect(alone.code).toBe(1);
    expect(alone.err).toContain("--remove-games goes with --forget-game-key");
  });
});
