// The e2e suite runs in shards side by side (D-375): run-all.sh's table puts each browser check in one shard, and
// production-checks.yml starts one job per shard. A check in no shard would silently never run in CI; one in two
// would run twice. These tests fail before that can happen.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const dir = join(root, "scripts", "e2e");
const RUN_ALL = join(dir, "run-all.sh");
// Modules the checks import, not checks themselves.
const HELPERS = ["common.py", "game_check.py"];
// Checks that run on demand and weekly in a workflow of their own, not with every release (D-535).
const ON_DEMAND = ["board_moves.py"];

const text = readFileSync(RUN_ALL, "utf8");
const table = text.slice(text.indexOf("CHECKS=("), text.indexOf("\n)\n", text.indexOf("CHECKS=(")));
const rows = [...table.matchAll(/^\s*"(\d+)\s+(\d+)\s+(.+?)"\s*$/gm)].map((m) => ({ shard: +m[1], secs: +m[2], check: m[3] }));
const shards = +(text.match(/^SHARDS=(\d+)$/m)?.[1] ?? 0);
const list = (...args: string[]) =>
  execFileSync("bash", [RUN_ALL, "--list", ...args], { encoding: "utf8" }).split("\n").filter(Boolean);

describe("the e2e shards (D-375)", () => {
  it("reads the table", () => {
    expect(rows.length).toBeGreaterThan(40);
    expect(shards).toBeGreaterThanOrEqual(2);
  });

  it("puts every check in exactly one shard, and every shard has checks", () => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(r.check, (seen.get(r.check) ?? 0) + 1);
    expect([...seen].filter(([, n]) => n > 1), "checks listed twice").toEqual([]);
    for (const r of rows) expect(r.shard, r.check).toBeGreaterThanOrEqual(1);
    for (const r of rows) expect(r.shard, r.check).toBeLessThanOrEqual(shards);
    for (let n = 1; n <= shards; n++) expect(list("--shard", `${n}/${shards}`).length, `shard ${n}`).toBeGreaterThan(0);
  });

  it("runs every script of scripts/e2e/ in some shard (helpers aside)", () => {
    const scripts = readdirSync(dir).filter((f) => f.endsWith(".py") && !HELPERS.includes(f) && !ON_DEMAND.includes(f));
    const listed = new Set(rows.map((r) => r.check.split(/\s+/)[0]));
    expect(scripts.filter((f) => !listed.has(f)), "scripts in no shard (add them to run-all.sh's CHECKS)").toEqual([]);
    expect([...listed].filter((f) => !scripts.includes(f)), "checks without a script").toEqual([]);
  });

  it("the shards together run what run-all.sh runs without one, each check once", () => {
    const all = list();
    const sharded = Array.from({ length: shards }, (_, i) => list("--shard", `${i + 1}/${shards}`)).flat();
    expect(sharded.slice().sort()).toEqual(all.slice().sort());
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(rows.length);
  });

  it("runs the checks kept for a workflow of their own there, and in no shard", () => {
    const wf = readFileSync(join(root, ".github", "workflows", "board-moves.yml"), "utf8");
    for (const f of ON_DEMAND) {
      expect(wf, f).toContain(`scripts/e2e/${f}`);
      expect(rows.map((r) => r.check.split(/\s+/)[0])).not.toContain(f);
    }
    expect(wf).toMatch(/workflow_dispatch:/);
    expect(wf).toMatch(/schedule:/);
    // And with the installers (D-536), for the ref they are built from, without holding them back.
    const packages = readFileSync(join(root, ".github", "workflows", "local-table-packages.yml"), "utf8");
    expect(wf).toMatch(/workflow_call:/);
    expect(packages).toMatch(/board-moves:\n\s+if: [^\n]+\n\s+uses: \.\/\.github\/workflows\/board-moves\.yml\n/);
    expect(wf).not.toMatch(/ref: \$\{\{ inputs/); // never a named ref: this workflow also runs on a schedule
    expect(packages.match(/\n  tested:\n\s+needs: \[([^\]]+)\]/)![1]).not.toContain("board-moves");
  });

  it("refuses a shard that does not exist", () => {
    for (const bad of [`0/${shards}`, `${shards + 1}/${shards}`, `1/${shards + 1}`, "x"]) {
      expect(() => execFileSync("bash", [RUN_ALL, "--list", "--shard", bad], { stdio: "pipe" }), bad).toThrow();
    }
  });

  it("production-checks.yml runs each shard once, and one job named e2e needs them all", () => {
    const wf = readFileSync(join(root, ".github", "workflows", "production-checks.yml"), "utf8");
    const job = wf.slice(wf.indexOf("\n  e2e-shard:\n"), wf.indexOf("\n  e2e:\n"));
    expect(job).toContain(`name: e2e (\${{ matrix.shard }}/${shards})`);
    expect(job.match(/^\s+shard: \[([\d, ]+)\]$/m)?.[1].split(",").map(Number)).toEqual(Array.from({ length: shards }, (_, i) => i + 1));
    expect(job).toContain(`scripts/e2e/run-all.sh --shard \${{ matrix.shard }}/${shards} e2e-out`);
    expect(job).toContain("name: e2e-screenshots-${{ matrix.shard }}");
    const gate = wf.slice(wf.indexOf("\n  e2e:\n"), wf.indexOf("\n  windows:\n"));
    expect(gate).toContain("if: always()");
    expect(gate).toContain("needs: e2e-shard");
    expect(gate).toMatch(/\[ "\$RESULT" = "success" \]/);
  });

  it("ends an ended try's apt-get before retrying the browser's system packages, so it cannot hold dpkg's lock (D-404)", () => {
    const wf = readFileSync(join(root, ".github", "workflows", "production-checks.yml"), "utf8");
    expect(wf).toMatch(/sleep \$\(\(\(i - 1\) \* 15\)\)\n\s+\$SUDO pkill -TERM -x apt-get \|\| true\n[^\n]*pgrep -x apt-get[^\n]*\n\s+\$SUDO pkill -KILL -x apt-get \|\| true\n\s+\$SUDO timeout -k 5 90 sh -c/);
    expect(wf).not.toMatch(/for i in [^\n]*\n[^\n]*run-all\.sh/); // only the setup is retried, never a check
  });

  it("release PRs gate every shard, and record the base image the Dockerfiles build from (D-376)", () => {
    const wf = readFileSync(join(root, ".github", "workflows", "production-checks.yml"), "utf8");
    const names = /^  GATE_CHECKS: (.*)$/m.exec(wf)?.[1].split(",").map((s) => s.trim()) ?? [];
    expect(names.filter((n) => n.startsWith("e2e ("))).toEqual(Array.from({ length: shards }, (_, i) => `e2e (${i + 1}/${shards})`));
    const image = /^    node-image docker (\S+)$/m.exec(wf)?.[1];
    for (const f of ["cloud.Dockerfile", "table-host.Dockerfile"]) {
      expect(readFileSync(join(root, "deploy", f), "utf8")).toMatch(new RegExp(`^FROM ${image}$`, "m"));
    }
  });
});
