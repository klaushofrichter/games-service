// CI scripts run with stand-ins for the tools they call (D-357). The local Docker runbook's step used `a && b && c`
// lists under `set -e`: a failing health check before the last command neither stopped the step nor fired its ERR
// trap, so the step passed. Now every failing command fails it.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "..", "scripts", "ci", "local-docker-runbook.sh");
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const exe = (file: string, text: string) => {
  writeFileSync(file, `#!/usr/bin/env bash\n${text}\n`);
  chmodSync(file, 0o755);
};

/** A checkout with a stand-in setup.sh, and stand-ins for docker, curl, git, python3 and sleep; FAIL_URL fails curl there. */
function runbook(failUrl = "") {
  const root = mkdtempSync(join(tmpdir(), "runbook-"));
  dirs.push(root);
  const work = join(root, "work");
  const bin = join(root, "bin");
  for (const d of [join(work, "deploy", "local"), join(work, "games", "coin-flip"), bin]) mkdirSync(d, { recursive: true });
  exe(join(work, "deploy", "local", "setup.sh"), `printf 'PUBLIC_URL=http://192.168.1.5:8080\\nTABLE_KEY=k\\n' > deploy/local/.env`);
  exe(join(bin, "docker"), `echo "docker $*" >> "${root}/calls"`);
  exe(join(bin, "sleep"), "true");
  exe(join(bin, "python3"), "true");
  exe(join(bin, "git"), `mkdir -p ../extra-games/games/chess`);
  exe(
    join(bin, "curl"),
    `url="\${@: -1}"
for a in "$@"; do case "$a" in http*) url="$a";; esac; done
echo "curl $url" >> "${root}/calls"
if [ -n "$FAIL_URL" ] && [ "$url" = "$FAIL_URL" ]; then exit 22; fi
case "$url" in
  */api/v1/simulation) echo '{"endReasons":{"finished":20},"verified":true}';;
  */api/v1/games) for g in coin-flip holdem pachisi roulette backgammon chess liars-dice; do printf '{"id":"%s"},' "$g"; done;;
  *) echo ok;;
esac`,
  );
  const r = spawnSync("bash", [SCRIPT], { cwd: work, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAIL_URL: failUrl }, encoding: "utf8" });
  return { status: r.status, out: r.stdout + r.stderr };
}

describe("the local Docker runbook's CI script (D-357)", () => {
  it("passes when every step passes, and runs Part C to the end", () => {
    const r = runbook();
    expect(r.out).not.toContain("::error::");
    expect(r.status).toBe(0);
  });

  for (const url of ["http://localhost:8081/health", "http://localhost:8080/health", "http://192.168.1.5:8080/health"]) {
    it(`fails when ${url} never answers, naming the line`, () => {
      const r = runbook(url);
      expect(r.status).not.toBe(0);
      expect(r.out).toMatch(/::error::local Docker runbook: line \d+/);
    });
  }
});

describe("the packages' publish step (D-357)", () => {
  const wf = readFileSync(join(import.meta.dirname, "..", ".github", "workflows", "local-table-packages.yml"), "utf8");
  it("publishes only all three packages together, and refuses a single platform at once", () => {
    const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  notes:"));
    expect(publish).toMatch(/if: inputs\.publish && \(inputs\.os \|\| 'all'\) == 'all'/);
    expect(publish).not.toContain("2>/dev/null > game-table-SHA256SUMS.txt"); // a missing package fails the sums
    expect(wf).toMatch(/name: Publishing needs every package\n\s+if: inputs\.publish && \(inputs\.os \|\| 'all'\) != 'all'/);
  });

  it("tags the commit the build checked out, not the ref's commit at publish time", () => {
    const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  notes:"));
    expect(wf).toMatch(/outputs:\n\s+sha: \$\{\{ steps\.commit\.outputs\.sha \}\}/);
    expect(wf).toMatch(/id: commit[\s\S]*?git rev-parse HEAD/);
    expect(publish).toContain("SHA: ${{ needs.build.outputs.sha }}");
    expect(publish).not.toContain("commits/$REF");
  });
});
