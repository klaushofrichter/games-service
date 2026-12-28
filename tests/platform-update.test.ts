// An installed package brings its platform up to date by itself, with a way back (D-502). The platforms here are small
// stand-ins; scripts/package/platform-check.ts does it with the real one.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
// @ts-expect-error
import { bootStatus } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/boot-progress.mjs";
import { compareVersions } from "../packages/protocol/src/game-version.ts";
import { checkInfo, handOver, platformDir, platforms, STARTER } from "../scripts/package/platform-update.ts";

let dir = "", home = "", url = "", server: Server, said: string[] = [], files = new Map<string, Buffer>(), asked: string[] = [];
const sha = (n: number) => String(n).repeat(40).slice(0, 40), day = (n: number) => `2026-12-0${n}T12:00:00Z`;
const own = { commit: sha(1), commitDate: day(1) };
const WORKS = 'import { writeFileSync } from "node:fs"; writeFileSync(process.env.GAME_TABLE_PLATFORM_ANSWERED!, "ok"); process.exit(Number(process.argv[2] ?? 0));';
const FAILS = "process.exit(1);";

/** Publish platform n (its day is its commit's date), with this starter. */
async function publish(n: number, starter: string, more: object = {}) {
  const root = join(dir, `p${n}`);
  for (const [f, text] of Object.entries({ "scripts/package/launch.ts": starter, "apps/table-host/src/main.ts": "", "MANIFEST.json": "{}", VERSION: `v${n}\n`, "package.json": '{"type":"module"}' })) {
    await mkdir(join(root, f, ".."), { recursive: true });
    await writeFile(join(root, f), text);
  }
  const file = `game-table-platform-${sha(n)}.tar.gz`;
  execFileSync("tar", ["-C", root, "-czf", join(dir, file), "."]);
  const gz = await readFile(join(dir, file));
  files.set(file, gz);
  files.set("game-table-platform.json", Buffer.from(JSON.stringify({ format: "game-table-platform/1", version: `v${n}`, commit: sha(n), commitDate: day(n), node: 26, starter: STARTER, file, size: gz.length, sha256: createHash("sha256").update(gz).digest("hex"), ...more })));
}
const start = (download = true, by = own) => platforms({ home, own: by, download, url, say: (t) => said.push(t), note: (t) => said.push(t) });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "platform-"));
  await mkdir((home = join(dir, "home")));
  (said = []), (files = new Map()), (asked = []);
  server = createServer((q, r) => {
    asked.push(q.url!.slice(1));
    const f = files.get(q.url!.slice(1));
    r.writeHead(f ? 200 : 404).end(f);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

it("downloads a newer platform once, starts it, and uses it without the internet from then on", async () => {
  await publish(2, WORKS);
  expect((await start()).map((p) => p.version)).toEqual(["v2"]);
  expect(await handOver(home, sha(2), ["7"])).toBe(7); // its options and its exit code go through
  asked = [];
  expect((await start()).map((p) => p.version)).toEqual(["v2"]);
  expect(asked).toEqual(["game-table-platform.json"]);
  server.close();
  expect((await start(false)).map((p) => p.version)).toEqual(["v2"]);
  expect((await start()).map((p) => p.version)).toEqual(["v2"]);
  expect(said.at(-1)).toMatch(/could not be updated/);
});

it("never goes back: not to the package's own version, nor to an older one", async () => {
  await publish(1, WORKS);
  expect(await start()).toEqual([]);
  expect(existsSync(join(home, "platform"))).toBe(false);
  await publish(3, WORKS);
  await start();
  await handOver(home, sha(3), []);
  await publish(2, WORKS);
  expect((await start()).map((p) => p.version)).toEqual(["v3"]);
  // A newer package was installed: its own platform, and the downloaded one goes.
  expect(await start(false, { commit: sha(4), commitDate: day(4) })).toEqual([]);
  expect(await readdir(join(home, "platform"))).toEqual(["state.json"]);
});

it("a platform that doesn't start: the one before it, and after three starts it is given up until there is a newer one", async () => {
  await publish(2, WORKS);
  await start();
  await handOver(home, sha(2), []);
  await publish(3, FAILS);
  for (let i = 0; i < 3; i++) {
    expect((await start()).map((p) => p.version)).toEqual(["v3", "v2"]);
    expect(await handOver(home, sha(3), [])).toBeNull();
  }
  expect((await start()).map((p) => p.version)).toEqual(["v2"]);
  expect(existsSync(platformDir(home, sha(3)))).toBe(false);
  await publish(4, WORKS);
  expect((await start()).map((p) => p.version)).toEqual(["v4", "v2"]);
  expect(await handOver(home, sha(4), [])).toBe(0);
  expect((await readdir(join(home, "platform"))).filter((f) => /^\d{40}$/.test(f))).toEqual([sha(4)]); // the old one went
});

it("refuses a damaged or unsuitable platform and keeps what works", async () => {
  await publish(2, WORKS, { sha256: "0".repeat(64) });
  expect(await start()).toEqual([]);
  expect(said.at(-1)).toMatch(/checksum/);
  await publish(2, WORKS, { node: 99 });
  expect(await start()).toEqual([]);
  expect(said.at(-1)).toMatch(/needs a newer package/);
  await publish(2, WORKS, { starter: STARTER + 1 });
  expect(await start()).toEqual([]);
  expect(() => checkInfo({ format: "game-table-platform/1", commit: "../x" })).toThrow(/damaged/);
  await mkdir(join(home, "platform"), { recursive: true });
  await writeFile(join(home, "platform", "state.json"), ""); // a power cut
  await publish(2, WORKS);
  expect((await start()).map((p) => p.version)).toEqual(["v2"]);
});

it("compares versions number by number", () => {
  expect(compareVersions("2026.12.2.10", "2026.12.2.9")).toBeGreaterThan(0);
  expect(compareVersions("2026.12.2.1", "2026.12.10.1")).toBeLessThan(0);
  expect(compareVersions("2026.12.2.1", "2026.12.2.1")).toBe(0);
  expect(compareVersions("0.1.0", "2026.1.1.1")).toBeLessThan(0);
});

it("the stick's starting page says what is being updated", () => {
  expect(bootStatus("## session\n## online\n## starter\nUpdating Game Table itself to v2026.12.29.1 (abc) (22 MB) ...\n").now).toBe("Updating Game Table itself…");
});
