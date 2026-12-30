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
function runbook(failUrl = "", extra: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "runbook-"));
  dirs.push(root);
  const work = join(root, "work");
  const bin = join(root, "bin");
  for (const d of [join(work, "deploy", "local"), join(work, "games", "four-in-a-row"), bin]) mkdirSync(d, { recursive: true });
  exe(join(work, "deploy", "local", "setup.sh"), `printf 'PUBLIC_URL=http://192.168.1.5:8080\\nTABLE_KEY=k\\n' > deploy/local/.env`);
  exe(join(bin, "docker"), `echo "docker $*" >> "${root}/calls"`);
  exe(join(bin, "sleep"), "true");
  exe(join(bin, "python3"), "true");
  exe(join(bin, "git"), `echo "git $*" >> "${root}/calls"\nmkdir -p ../extra-games/games/chess`);
  exe(
    join(bin, "curl"),
    `url="\${@: -1}"
for a in "$@"; do case "$a" in http*) url="$a";; esac; done
echo "curl $url" >> "${root}/calls"
if [ -n "$FAIL_URL" ] && [ "$url" = "$FAIL_URL" ]; then exit 22; fi
case "$url" in
  */api/v1/simulation) echo '{"endReasons":{"finished":20},"verified":true}';;
  */api/v1/games) for g in four-in-a-row holdem pachisi roulette backgammon chess skat; do printf '{"id":"%s"},' "$g"; done;;
  *) echo ok;;
esac`,
  );
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAIL_URL: failUrl, EXTRA_GAMES_SHA: "", ...extra };
  const r = spawnSync("bash", [SCRIPT], { cwd: work, env, encoding: "utf8" });
  return { status: r.status, out: r.stdout + r.stderr, calls: readFileSync(join(root, "calls"), "utf8") };
}

describe("the local Docker runbook's CI script (D-357)", () => {
  it("passes when every step passes, and runs Part C to the end", () => {
    const r = runbook();
    expect(r.out).not.toContain("::error::");
    expect(r.status).toBe(0);
  });

  it("checks out the extra-games commit the run recorded, or production's tip without one (D-376)", () => {
    expect(runbook().calls).not.toContain("git -C ../extra-games fetch");
    const r = runbook("", { EXTRA_GAMES_SHA: "0123456789abcdef0123456789abcdef01234567" });
    expect(r.status).toBe(0);
    expect(r.calls).toContain("git -C ../extra-games fetch -q --depth 1 origin 0123456789abcdef0123456789abcdef01234567");
    expect(r.calls).toContain("git -C ../extra-games checkout -q FETCH_HEAD");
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
  it("publishes only all packages together, from a run that built and tested them all", () => {
    const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  publish-stick:"));
    expect(publish).not.toContain("2>/dev/null > game-table-SHA256SUMS.txt"); // a missing package fails the sums
    expect(publish).toContain('gh run download "$FROM_RUN" --name tested-commits --dir tested ||');
    const tested = wf.slice(wf.indexOf("\n  tested:"), wf.indexOf("\n  publish:"));
    expect(tested).toMatch(/if: \$\{\{ !inputs\.notes_only && !inputs\.publish && \(inputs\.os \|\| 'all'\) == 'all' \}\}/);
  });

  it("publishes nothing it built itself: a person starts the stick on a real computer first (D-542)", () => {
    const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  publish-stick:"));
    // A publishing run builds and tests nothing; it has no job before it.
    expect(wf).toMatch(/\n  build:\n    if: \$\{\{ !inputs\.notes_only && !inputs\.publish \}\}/);
    expect(publish).not.toMatch(/\n    needs:/);
    expect(publish).toMatch(/if: \$\{\{ inputs\.publish && !inputs\.notes_only && inputs\.os != 'usb-stick' \}\}/);
    // It refuses without the run to publish and without who started that run's stick where.
    expect(publish).toContain("publish needs from_run");
    expect(publish).toContain("publish needs stick_confirmed");
    expect(publish).toContain('if [ "$conclusion" != "success" ]');
    // The checks come before anything is written to the release.
    expect(publish.indexOf("publish needs stick_confirmed")).toBeLessThan(publish.indexOf("gh release upload"));
    expect(publish.indexOf("tested-commits")).toBeLessThan(publish.indexOf("gh release upload"));
    // A person's words never reach a shell unquoted.
    expect(publish).not.toMatch(/run: [^\n]*\$\{\{ inputs\.(stick_confirmed|from_run)/);
    expect(publish.match(/\$\{\{ inputs\.stick_confirmed \}\}/g)).toHaveLength(1);
  });

  it("publishes the stick alone from a run that built and tested it, with the same confirmation (D-545)", () => {
    const alone = wf.slice(wf.indexOf("\n  publish-stick:"), wf.indexOf("\n  notes:"));
    expect(alone).toMatch(/if: \$\{\{ inputs\.publish && !inputs\.notes_only && inputs\.os == 'usb-stick' \}\}/);
    const upload = alone.indexOf("gh release upload");
    for (const guard of ["publish needs from_run", "publish needs stick_confirmed", 'if [ "$conclusion" != "success" ]', 'if [ "$passed" != 2 ]', '[ "$(wc -l < sums)" = 3 ]']) {
      expect(alone).toContain(guard);
      expect(alone.indexOf(guard)).toBeLessThan(upload);
    }
    expect(alone).not.toMatch(/run: [^\n]*\$\{\{ inputs/);
    // The packages on the release stay: only the image, its manifest and the checksums are uploaded.
    expect(alone.match(/gh release upload local-table (.*)/)![1]).toBe("new/game-table-usb-stick.iso rel/game-table-usb-stick.manifest.json rel/game-table-SHA256SUMS.txt --clobber");
  });

  it("tags the commit the build checked out, not the ref's commit at publish time", () => {
    const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  publish-stick:"));
    expect(wf).toMatch(/outputs:\n\s+sha: \$\{\{ steps\.commit\.outputs\.sha \}\}/);
    expect(wf).toMatch(/id: commit[\s\S]*?git rev-parse HEAD/);
    const tested = wf.slice(wf.indexOf("\n  tested:"), wf.indexOf("\n  publish:"));
    expect(tested).toContain("SHA: ${{ needs.build.outputs.sha }}");
    expect(publish).toContain('sha="$(cat tested/commit.txt)"');
    expect(publish).not.toContain("commits/$REF");
  });
});

describe("the Windows package's game-key step (D-364)", () => {
  const wf = readFileSync(join(import.meta.dirname, "..", ".github", "workflows", "local-table-packages.yml"), "utf8");
  // GitHub ends a PowerShell step with "exit $LASTEXITCODE", so the step resets it at its end. That reset must never
  // hide a failure: every call of the starter is followed at once by a check of its exit code that throws, and the
  // reset comes after the last of them.
  const problems = (step: string): string[] => {
    const lines = step.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    const out: string[] = [];
    const reset = lines.findIndex((l) => l === "$global:LASTEXITCODE = 0");
    if (reset !== lines.length - 1) out.push("the reset is not the step's last line");
    lines.forEach((l, i) => {
      if (!l.includes('& "$app\\game-table.cmd"')) return;
      if (!/^if \(\$LASTEXITCODE -ne \d+\) \{ throw /.test(lines[i + 1] ?? "")) out.push(`no exit-code check after: ${l}`);
      if (reset !== -1 && reset < i) out.push(`a call after the reset: ${l}`);
    });
    return out;
  };
  const step = wf.slice(wf.indexOf("# A stand-in for the service that refuses every key"), wf.indexOf("\n  test-macos:"));

  it("checks every exit code with a throw and resets $LASTEXITCODE only at the end", () => {
    expect(step).toContain('& "$app\\game-table.cmd" download-games');
    expect(problems(step)).toEqual([]);
  });

  it("would catch a check removed, or the reset moved before a call", () => {
    const noCheck = step.replace(/\n\s*if \(\$LASTEXITCODE -ne 3\) \{ throw "download-games with GAME_KEY[^\n]*/, "");
    expect(problems(noCheck)).toEqual([expect.stringContaining("no exit-code check after")]);
    const early = step.replace(/\n\s*\$global:LASTEXITCODE = 0/, "").replace("Remove-Item Env:CI", "$global:LASTEXITCODE = 0\n          Remove-Item Env:CI");
    expect(problems(early)).toContain("the reset is not the step's last line");
  });
});

describe("the registry sign-in for the main build (D-377)", () => {
  const LOGIN = join(import.meta.dirname, "..", "scripts", "ci", "registry-login.sh");
  /** Runs the sign-in with a stand-in docker that fails its first `failures` calls; returns its exit code and the calls. */
  function signIn(failures: number) {
    const root = mkdtempSync(join(tmpdir(), "login-"));
    dirs.push(root);
    const bin = join(root, "bin");
    mkdirSync(bin);
    exe(join(bin, "docker"), `n=$(cat "${root}/n" 2>/dev/null || echo 0); n=$((n + 1)); echo $n > "${root}/n"
echo "docker $* token=$(cat)" >> "${root}/calls"; [ $n -gt ${failures} ]`);
    exe(join(bin, "sleep"), `echo "sleep $*" >> "${root}/calls"`);
    const r = spawnSync("bash", [LOGIN, "ghcr.io"], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, REGISTRY_USER: "bot", REGISTRY_TOKEN: "t0ken" }, encoding: "utf8" });
    return { status: r.status, calls: readFileSync(join(root, "calls"), "utf8").trim().split("\n"), out: r.stdout };
  }

  it("signs in once when the registry answers", () => {
    expect(signIn(0)).toMatchObject({ status: 0, calls: ["docker login ghcr.io -u bot --password-stdin token=t0ken"] });
  });

  it("tries again after a failed sign-in (ghcr.io's 503), and gives up after three", () => {
    const twice = signIn(2);
    expect(twice.status).toBe(0);
    expect(twice.calls.filter((c) => c.startsWith("docker login"))).toHaveLength(3);
    expect(twice.calls.filter((c) => c.startsWith("sleep"))).toEqual(["sleep 15", "sleep 30"]);
    const down = signIn(99);
    expect(down.status).toBe(1);
    expect(down.calls.filter((c) => c.startsWith("docker login"))).toHaveLength(3);
    expect(down.out).toContain("could not sign in to ghcr.io after 3 attempts");
  });

  it("is how the main build signs in, retrying the sign-in only", () => {
    const wf = readFileSync(join(import.meta.dirname, "..", ".github", "workflows", "build-push.yml"), "utf8");
    expect(wf).toContain("run: scripts/ci/registry-login.sh ghcr.io");
    expect(wf).not.toContain("docker/login-action");
  });
});

describe("the registry push of the production deploy (D-377)", () => {
  const PUSH = join(import.meta.dirname, "..", "scripts", "ci", "registry-push.sh");
  /** Runs the push with a stand-in docker that fails its first `failures` calls ("unknown blob"); returns its exit code and the calls. */
  function push(failures: number) {
    const root = mkdtempSync(join(tmpdir(), "push-"));
    dirs.push(root);
    const bin = join(root, "bin");
    mkdirSync(bin);
    exe(join(bin, "docker"), `n=$(cat "${root}/n" 2>/dev/null || echo 0); n=$((n + 1)); echo $n > "${root}/n"
echo "docker $*" >> "${root}/calls"; [ $n -gt ${failures} ] || { echo "unknown blob" >&2; exit 1; }`);
    exe(join(bin, "sleep"), `echo "sleep $*" >> "${root}/calls"`);
    const r = spawnSync("bash", [PUSH, "ghcr.io/o/games-cloud:abc"], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });
    return { status: r.status, calls: readFileSync(join(root, "calls"), "utf8").trim().split("\n"), out: r.stdout };
  }

  it("pushes once when the registry takes it", () => {
    expect(push(0)).toMatchObject({ status: 0, calls: ["docker push ghcr.io/o/games-cloud:abc"] });
  });

  it("pushes again after a failed push (\"unknown blob\"), with a pause that grows, and gives up after three", () => {
    const twice = push(2);
    expect(twice.status).toBe(0);
    expect(twice.calls).toEqual(["docker push ghcr.io/o/games-cloud:abc", "sleep 15", "docker push ghcr.io/o/games-cloud:abc", "sleep 30", "docker push ghcr.io/o/games-cloud:abc"]);
    const down = push(99);
    expect(down.status).toBe(1);
    expect(down.calls.filter((c) => c.startsWith("docker push"))).toHaveLength(3);
    expect(down.out).toContain("could not push ghcr.io/o/games-cloud:abc after 3 attempts");
  });

  it("is how the deploy pushes every tag, and only the push is retried", () => {
    const wf = readFileSync(join(import.meta.dirname, "..", ".github", "workflows", "deploy-production.yml"), "utf8");
    expect(wf).not.toMatch(/^\s*docker push /m);
    expect(wf.match(/scripts\/ci\/registry-push\.sh /g)).toHaveLength(2);
    expect(wf).not.toMatch(/for i in [^\n]*\n[^\n]*docker (build|tag)/); // (no retry loop around anything else)
  });
});
