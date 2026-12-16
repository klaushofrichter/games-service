// The stick's computer page with the table's real starter and the real Game Table service (D-417), with a made-up
// game key (never a real one): the service refuses it, the page shows the service's answer, and the key appears
// nowhere (not in the page, the page's output, the starter's folder).
//   node scripts/iso/game-key-check.mjs PACKAGE_DIR
// The workflow's stick job runs it on the Linux package it puts on the stick. Exits 1 on a failed check.
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const pkg = resolve(process.argv[2] ?? "dist/linux/game-table");
const home = mkdtempSync(join(tmpdir(), "game-key-check-"));
process.env.HOME = home; // the starter's folder (and the page's) in a fresh home
delete process.env.XDG_DATA_HOME;
const { start } = await import("./config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs");

// Made up for this check: the right form, no real key.
const KEY = "gtk_" + "Ch3ckOnlyN0tARealKey0000000000000000000000x";
const out = [];
for (const m of ["log", "error", "warn", "info"]) {
  const orig = console[m].bind(console);
  console[m] = (...a) => (out.push(a.join(" ")), orig(...a));
}
const problems = [];
const check = (ok, what) => (console.log(`${ok ? "PASS" : "FAIL"} ${what}`), ok || problems.push(what));

const port = 18090;
const server = start(port, "http://localhost:8080/board/", { starter: join(pkg, "game-table"), phonePort: 18091 });
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 40; i++) {
  if (await fetch(`${base}/status`).then((r) => r.ok, () => false)) break;
  await new Promise((ok) => setTimeout(ok, 250));
}
const r = await fetch(`${base}/games/download`, { method: "POST", headers: { origin: base }, body: new URLSearchParams({ key: KEY }), redirect: "manual" });
check(r.status === 303, `the download starts (${r.status})`);
let job = null;
for (let i = 0; i < 240; i++) {
  job = (await (await fetch(`${base}/status`)).json()).job;
  if (job && !job.running) break;
  await new Promise((ok) => setTimeout(ok, 500));
}
check(job && !job.running, "the download finished");
const html = await (await fetch(`${base}/`)).text();
const msg = html.match(/<div class="msg">([^<]*)/)?.[1] ?? "";
console.log(`the page says: ${msg.trim()}`);
check(/did not accept the game key gtk_Ch3ck/.test(html), "the page shows the service's refusal, with the key's start");
check(!html.includes(KEY), "the page never shows the whole key");
check(/No game key is saved/.test(html), "a refused key is not saved");
check(!out.join("\n").includes(KEY), "the page's output never has the key");
// Forget: the real starter's --forget-game-key --remove-games (nothing was installed, so nothing to restart).
const f = await fetch(`${base}/games/forget`, { method: "POST", headers: { origin: base }, body: "", redirect: "manual" });
const said = decodeURIComponent(f.headers.get("location") ?? "");
console.log(`forget: ${said}`);
check(f.status === 303 && said.includes("The game key is forgotten."), "Forget the key works with the real starter (--forget-game-key --remove-games)");
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) walk(f);
    else if (statSync(f).size < 4_000_000) files.push(f);
  }
};
walk(home);
check(!files.some((f) => readFileSync(f, "utf8").includes(KEY)), `no file in the starter's folder has the key (${files.length} files)`);
server.close();
console.log(problems.length ? `FAILED: ${problems.join("; ")}` : "ALL PASSED");
process.exit(problems.length ? 1 : 0);
