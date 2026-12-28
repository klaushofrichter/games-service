// The real platform package, tried the way an installed package uses it (D-502), before it is published:
//   node scripts/package/build.ts --os platform --out dist && node scripts/package/platform-check.ts dist
// A package with an older platform (this one, dated back) updates itself from a server here, hands over and starts its
// table; the next start does it offline. Then a game in two packages: Quartet, built in, is also in a game repository,
// once newer and once older; the newer one has to be on the table each time. Last, a platform that can't start.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { PlatformInfo } from "./platform-update.ts";

const dist = resolve(process.argv[2] ?? "dist"), work = await mkdtemp(join(tmpdir(), "platform-check-"));
const info = JSON.parse(await readFile(join(dist, "game-table-platform.json"), "utf8")) as PlatformInfo;
const pkg = join(work, "package"), home = join(work, "home"), repo = "klaushofrichter/minor-games", port = Number(process.env.PORT ?? 8391);
const must = (ok: unknown, what: string, out = "") => {
  if (ok) return console.log(`ok: ${what}`);
  console.error(`${out}\nFAILED: ${what}`);
  process.exit(1);
};
await cp(join(dist, "platform", "runtime"), pkg, { recursive: true });
const m = JSON.parse(await readFile(join(pkg, "MANIFEST.json"), "utf8"));
Object.assign(m.gamesService, { commit: "0".repeat(40), commitDate: "2026-01-01T00:00:00Z" });
await writeFile(join(pkg, "MANIFEST.json"), JSON.stringify(m));
await writeFile(join(pkg, "VERSION"), "old package\n");

let served = info, archive = await readFile(join(dist, info.file));
const server = createServer((q, r) => void r.end(q.url!.endsWith(".json") ? JSON.stringify(served) : archive));
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

/** One start of the package, with its smoke test; its output. */
async function start(...more: string[]) {
  const c = spawn(process.execPath, [join(pkg, "scripts", "package", "launch.ts"), "--smoke-test", "--repos", "none", "--port", String(port), "--home", home, "--expect-games", "holdem", ...more], { env: { ...process.env, GAME_TABLE_PLATFORM_URL: url, GAME_TABLE_PUBLIC_REPOS: repo } });
  let out = "";
  for (const s of [c.stdout, c.stderr]) s.on("data", (d) => (out += d));
  const code = await new Promise((done) => c.on("exit", done));
  must(code === 0 && out.includes("SMOKE TEST PASSED"), `starts ${more.join(" ")}`, out);
  return out;
}
const quartet = async () => (JSON.parse(await readFile(join(home, "games.json"), "utf8")).games as { id: string; version: string; repository: string }[]).find((g) => g.id === "quartet")!;

// Quartet's copy in the repository, as an earlier download left it.
const copy = join(home, "repos", ...repo.split("/"), "games", "quartet"), own = JSON.parse(await readFile(join(pkg, "games", "quartet", "manifest.json"), "utf8"));
const put = async (version: string) => {
  await mkdir(join(copy, ".."), { recursive: true });
  await cp(join(pkg, "games", "quartet"), copy, { recursive: true });
  await writeFile(join(copy, "manifest.json"), JSON.stringify({ ...own, version }));
  await writeFile(join(home, "repos", `${repo}.json`), JSON.stringify({ repository: repo, branch: "production", commit: "1".repeat(40), downloaded: "2026-12-01T00:00:00Z" }));
};

let out = await start();
must(out.includes(`Updating Game Table itself to ${info.version}`) && out.includes(`Game Table ${info.version} on this computer`), `an old package updates itself to ${info.version} and starts it`, out);
await put("2099.1.1.1");
out = await start("--no-update");
must(out.includes(`Game Table ${info.version} on this computer`), "the next start, without the internet, uses it too", out);
let q = await quartet();
must(q.version === "2099.1.1.1" && q.repository.endsWith(repo), `Quartet in two packages: the newer one from ${repo} is on the table`, JSON.stringify(q));
await put("2020.1.1.1");
await start("--no-update");
q = await quartet();
must(q.version === own.version && q.repository.endsWith("games-service"), "Quartet in two packages: the newer, built-in one is on the table", JSON.stringify(q));
await put(own.version);
await start("--no-update");
q = await quartet();
must(q.repository.endsWith("games-service"), "Quartet in two packages, the same version: the built-in one", JSON.stringify(q));

// A platform whose table can't start: the one before it.
const broken = join(work, "broken");
await cp(join(dist, "platform", "runtime"), broken, { recursive: true });
await writeFile(join(broken, "apps", "table-host", "src", "main.ts"), 'throw new Error("broken on purpose");\n');
execFileSync("tar", ["-C", broken, "-czf", "broken.tar.gz", "."], { cwd: work }); // (a name without a drive letter: Windows' tar)
archive = await readFile(join(work, "broken.tar.gz"));
served = { ...info, version: "broken", commit: "f".repeat(40), commitDate: "2099-01-01T00:00:00Z", file: `game-table-platform-${"f".repeat(40)}.tar.gz`, size: archive.length, sha256: createHash("sha256").update(archive).digest("hex") };
out = await start();
must(out.includes("Game Table broken did not start") && out.includes(`Game Table ${info.version} on this computer`), "a platform that can't start: back to the one before it", out);
server.close();
await rm(work, { recursive: true, force: true }).catch(() => {});
console.log("ok: the platform package");
process.exit(0);
