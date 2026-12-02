// A game-key package replaces the installed one without a moment where a half-deleted games folder looks installed
// (D-368). The old folder is moved aside in one rename, never deleted in place: on Windows a deletion stops half way
// when another program holds a file open, and the package's <name>.json still names the old hash, so the starter took
// the half-deleted folder for the current package ("unchanged") at every later download.
// Repositories here are invented ("acme/…").
import { createServer, type Server } from "node:http";
import { existsSync } from "node:fs";
import * as fsp from "node:fs/promises";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeBundle } from "../packages/protocol/src/bundle.ts";

/** While set, removing exactly this folder deletes one file in it and then fails, as Windows does with a held file. */
const failing = vi.hoisted(() => ({ dir: "" }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    rm: async (path: string, o?: Parameters<typeof real.rm>[1]) => {
      if (failing.dir && path === failing.dir) {
        await real.rm(join(path, "games", "tile-twist", "rules.ts"), { force: true });
        throw Object.assign(new Error(`EBUSY: resource busy or locked, rmdir '${path}'`), { code: "EBUSY" });
      }
      return real.rm(path, o);
    },
  };
});
const { installedPackages, syncGameKey } = await import("../scripts/package/game-keys.ts");

const KEY = `gtk_${"k".repeat(43)}`;
const bundle = (version: string, commit: string) => {
  const files = {
    "games/tile-twist/manifest.json": Buffer.from(JSON.stringify({ id: "tile-twist", version })),
    "games/tile-twist/rules.ts": Buffer.from(`export default "${version}";`),
  };
  const games = [{ id: "tile-twist", name: "tile twist", version }];
  const { hash, payload } = encodeBundle({ format: "gametable-bundle/1", repo: "acme/puzzle-games", ref: "main", commit, games, files });
  return { offer: { id: "puzzle-games", repo: "acme/puzzle-games", ref: "main", source: "acme/puzzle-games@main", commit, hash, bytes: payload.length, fetchedAt: 0, games }, payload };
};

let server: Server;
let service = "";
let current = bundle("2026.11.1.1", "aaa0001");
let home = "";
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "key-install-"));
  server = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${KEY}`) return void res.writeHead(401).end("{}");
    if (req.url === "/api/game-keys/bundles") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ key: { expiresAt: Date.now() + 86400_000 }, bundles: [current.offer] }));
    if (req.url === `/api/game-keys/bundles/${current.offer.hash}`) return void res.writeHead(200, { "content-type": "application/gzip" }).end(current.payload);
    res.writeHead(404).end("{}");
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  service = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  failing.dir = "";
  await new Promise((ok) => server.close(ok));
  await rm(home, { recursive: true, force: true });
});

describe("game keys: installing a newer package (D-368)", () => {
  it("keeps the old games whole when the old folder can't be deleted, and installs the new one", async () => {
    const reposDir = join(home, "repos");
    const dir = join(reposDir, "acme", "puzzle-games");
    const sync = () => syncGameKey({ key: KEY, home, reposDir, branch: "main", service });
    current = bundle("2026.11.1.1", "aaa0001");
    expect((await sync()).status).toBe("ok");
    expect(await readFile(join(dir, "games", "tile-twist", "rules.ts"), "utf8")).toContain("2026.11.1.1");

    // A newer package, while the old folder can't be deleted in place.
    current = bundle("2026.12.1.1", "aaa0002");
    failing.dir = dir;
    const r = await sync();
    expect(r.status, r.message).toBe("ok");
    // Never a half-deleted folder that the next download would take for the installed package.
    expect(await readFile(join(dir, "games", "tile-twist", "rules.ts"), "utf8")).toContain("2026.12.1.1");
    expect((await installedPackages(reposDir)).map((p) => p.commit)).toEqual(["aaa0002"]);
    // The old folder, moved aside, goes when it can: here at once; nothing else is left beside the package.
    failing.dir = "";
    expect(await sync()).toMatchObject({ status: "ok", repos: [{ result: "unchanged" }] });
    expect((await fsp.readdir(join(reposDir, "acme"))).sort()).toEqual(["puzzle-games", "puzzle-games.json"]);
    expect(existsSync(`${dir}.new`)).toBe(false);
  });
});
