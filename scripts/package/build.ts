// Builds the folder of one platform's package (D-256): node scripts/package/build.ts --os windows|macos|linux --out DIR
// From this checkout: the table host, the SDK, the protocol, the built-in games and their runtime packages
// (npm ci --omit=dev, pure JavaScript, the same on every platform), the launcher, and Node.js 26 for x64 and arm64
// from nodejs.org (checksums checked). The workflow wraps the folder: an Inno Setup installer (Windows), a .pkg with
// "Game Table.app" (macOS), a .tar.gz (Linux).
//   DIR/windows:  game-table.cmd, game-table.ico, runtime/, node/win-x64/node.exe, node/win-arm64/node.exe
//   DIR/macos:    Game Table.app/Contents/{Info.plist, MacOS/game-table, Resources/{game-table.command, game-table.icns, runtime/, node/darwin-*/node}}
//   DIR/linux:    game-table/{game-table, game-table.png, runtime/, node/linux-*/node}
//   DIR/platform: runtime/, and the two files installed packages update themselves with (D-502):
//                 DIR/game-table-platform-<commit>.tar.gz and its description, DIR/game-table-platform.json
// Each holds MANIFEST.json beside the starter (and in runtime/): the package's version and build time, the
// games-service commit with its GitHub link, the Node.js versions, and every built-in game with its version.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { readTarGz } from "../../packages/protocol/src/bundle.ts";
// The public repositories the starter downloads (GAME_TABLE_PUBLIC_REPOS narrows them, as the USB stick does, D-414).
import { publicRepos } from "./launch.ts";
import { PLATFORM_FORMAT, STARTER, type PlatformInfo } from "./platform-update.ts";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const os = opt("os");
const out = resolve(opt("out") ?? "dist");
if (os !== "windows" && os !== "macos" && os !== "linux" && os !== "platform") throw new Error("--os windows|macos|linux|platform");
const NODE_MAJOR = 26;

const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
const commit = git("rev-parse", "--short", "HEAD");
const fullCommit = git("rev-parse", "HEAD");
const commitDate = new Date(git("log", "-1", "--format=%cI")).toISOString().replace(/\.\d+Z$/, "Z");
const built = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const date = built.slice(0, 10);
const REPO_URL = "https://github.com/klaushofrichter/games-service";
const nodeVersions: Record<string, string> = {};
// The games-service release this build is (its tag, like v2026.11.02.8, when the checkout has it), so the package's
// version matches the release the website names (Linux review, 2026-11-02); otherwise the build date.
const release = (() => {
  try {
    return git("tag", "--points-at", "HEAD").split("\n").find((t) => /^v\d{4}\.\d{2}\.\d{2}\.\d+$/.test(t)) ?? "";
  } catch {
    return "";
  }
})();
const version = process.env.PACKAGE_VERSION || `${release || date} (${commit})`;

async function get(url: string): Promise<Buffer> {
  const r = await fetch(url, { headers: { "User-Agent": "game-table-build" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/**
 * How a Windows .cmd starter ends (D-362): it keeps the starter's exit code (`exit /b`, so a script or an AI agent sees
 * 3, 4 or 5 from download-games), and holds the window open on a failure only for a person who double-clicked it:
 * not in CI, not with GAME_TABLE_NO_PAUSE, and never for the commands (download-games, installed-games), which
 * scripts and agents run. Shared with scripts/windows/game-table.ps1's own starter (tests/game-keys.test.ts).
 */
export const WINDOWS_CMD_EXIT = [
  'set "RC=%ERRORLEVEL%"',
  'set "HOLD=1"',
  'if "%RC%"=="0" set "HOLD="',
  'if defined CI set "HOLD="',
  'if defined GAME_TABLE_NO_PAUSE set "HOLD="',
  'if /i "%~1"=="download-games" set "HOLD="',
  'if /i "%~1"=="installed-games" set "HOLD="',
  "if defined HOLD pause",
  "exit /b %RC%",
];

/** The runtime: what the table host needs, nothing for development. */
async function runtime(dest: string) {
  await rm(dest, { recursive: true, force: true });
  for (const p of ["apps/table-host", "packages", "games", "package.json", "package-lock.json", "LICENSE", "scripts/package/launch.ts", "scripts/package/game-keys.ts", "scripts/package/platform-update.ts", "scripts/package/games-page.ts", "scripts/iso/config/includes.chroot/usr/lib/game-table-iso/game-key-page.mjs"]) {
    try {
      await cp(join(repo, p), join(dest, p), { recursive: true, filter: (src) => !/[\\/](node_modules|data)([\\/]|$)/.test(src.slice(repo.length)) });
    } catch (e) {
      if (p !== "LICENSE") throw e;
    }
  }
  await writeFile(join(dest, "VERSION"), version + "\n");
  execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error"], {
    cwd: dest,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}

/** Node.js NODE_MAJOR's newest release for a platform ("win-x64", "darwin-arm64", "linux-x64", ...), its binary only. */
async function node(platform: string, dest: string) {
  const index = JSON.parse((await get("https://nodejs.org/dist/index.json")).toString("utf8")) as { version: string; files: string[] }[];
  const zip = platform.startsWith("win");
  const key = zip ? `${platform}-zip` : platform.startsWith("darwin") ? `osx-${platform.split("-")[1]}-tar` : platform;
  const rel = index.find((r) => r.version.startsWith(`v${NODE_MAJOR}.`) && r.files.includes(key));
  if (!rel) throw new Error(`no Node.js ${NODE_MAJOR} for ${platform}`);
  const name = `node-${rel.version}-${platform}.${zip ? "zip" : "tar.gz"}`;
  const archive = await get(`https://nodejs.org/dist/${rel.version}/${name}`);
  const sums = (await get(`https://nodejs.org/dist/${rel.version}/SHASUMS256.txt`)).toString("utf8");
  const line = sums.split("\n").find((l) => l.trim().endsWith(`  ${name}`));
  if (!line || line.slice(0, 64) !== createHash("sha256").update(archive).digest("hex")) throw new Error(`checksum mismatch for ${name}`);
  const want = zip ? "node.exe" : "bin/node";
  let bin: Buffer | undefined;
  if (zip) {
    const z = await JSZip.loadAsync(archive);
    const f = Object.values(z.files).find((f) => f.name.endsWith(`/${want}`) && f.name.split("/").length === 2);
    bin = f && (await f.async("nodebuffer"));
  } else {
    for (const [p, data] of readTarGz(archive, 1024 * 1024 * 1024)) if (p.endsWith(`/${want}`) && p.split("/").length === 3) bin = data;
  }
  if (!bin) throw new Error(`${want} not found in ${name}`);
  const file = join(dest, zip ? "node.exe" : "node");
  await mkdir(dest, { recursive: true });
  await writeFile(file, bin);
  await chmod(file, 0o755);
  nodeVersions[platform] = rel.version;
  console.log(`${platform}: Node.js ${rel.version}`);
}

/** MANIFEST.json: what this package holds (D-256). Downloaded games are listed at each start in games.json. */
async function manifest(runtimeDir: string, besideStarter: string) {
  const games = [];
  for (const id of (await readdir(join(runtimeDir, "games"))).sort()) {
    let m: { id: string; name: string; version: string; test?: boolean };
    try {
      m = JSON.parse(await readFile(join(runtimeDir, "games", id, "manifest.json"), "utf8"));
    } catch {
      continue;
    }
    games.push({ id: m.id, name: m.name, version: m.version, ...(m.test ? { test: true } : {}), url: `${REPO_URL}/tree/${fullCommit}/games/${id}` });
  }
  const text =
    JSON.stringify(
      {
        format: "game-table-package/1",
        package: { version, platform: os, built },
        gamesService: { repository: REPO_URL, ref: process.env.PACKAGE_REF || null, commit: fullCommit, commitDate },
        node: nodeVersions,
        games,
        downloadedAtStart: [...publicRepos().map((r) => `https://github.com/${r}`), "the private game repositories you name"],
      },
      null,
      2,
    ) + "\n";
  await writeFile(join(runtimeDir, "MANIFEST.json"), text);
  await writeFile(join(besideStarter, "MANIFEST.json"), text);
  await writeFile(join(out, `game-table-${os}.manifest.json`), text); // published beside the package
}

async function exec(file: string, text: string) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
  await chmod(file, 0o755);
}

const root = join(out, os);
/** The package's icon (D-518), drawn from the website's by scripts/package/icons/make.py. */
const icon = (kind: "ico" | "icns" | "png", dir: string) => cp(join(repo, "scripts/package/icons", `game-table.${kind}`), join(dir, `game-table.${kind}`));
await rm(root, { recursive: true, force: true });
if (os === "windows") {
  await runtime(join(root, "runtime"));
  for (const cpu of ["x64", "arm64"]) await node(`win-${cpu}`, join(root, "node", `win-${cpu}`));
  await icon("ico", root);
  await manifest(join(root, "runtime"), root);
  await writeFile(
    join(root, "game-table.cmd"),
    [
      "@echo off",
      "rem Starts Game Table (games-service scripts\\package\\launch.ts, D-256). Options go to it, e.g. --no-update.",
      "setlocal",
      'set "NODE=%~dp0node\\win-x64\\node.exe"',
      'if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "NODE=%~dp0node\\win-arm64\\node.exe"',
      '"%NODE%" "%~dp0runtime\\scripts\\package\\launch.ts" %*',
      ...WINDOWS_CMD_EXIT,
      "",
    ].join("\r\n"),
  );
} else if (os === "macos") {
  const contents = join(root, "Game Table.app", "Contents");
  const res = join(contents, "Resources");
  await runtime(join(res, "runtime"));
  for (const cpu of ["x64", "arm64"]) await node(`darwin-${cpu}`, join(res, "node", `darwin-${cpu}`));
  await manifest(join(res, "runtime"), res);
  await icon("icns", res);
  await exec(
    join(res, "game-table.command"),
    `#!/bin/bash
# Starts Game Table (games-service scripts/package/launch.ts, D-256). Options go to it, e.g. --no-update.
DIR="$(cd "$(dirname "$0")" && pwd)"
case "$(uname -m)" in arm64) N=darwin-arm64 ;; *) N=darwin-x64 ;; esac
exec "$DIR/node/$N/node" "$DIR/runtime/scripts/package/launch.ts" "$@"
`,
  );
  // The app opens a Terminal window with the table's log; closing it stops the table.
  await exec(join(contents, "MacOS", "game-table"), `#!/bin/bash\nopen -a Terminal "$(cd "$(dirname "$0")/../Resources" && pwd)/game-table.command"\n`);
  await writeFile(
    join(contents, "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Game Table</string>
  <key>CFBundleDisplayName</key><string>Game Table</string>
  <key>CFBundleIdentifier</key><string>technology.skylar.game-table</string>
  <key>CFBundleVersion</key><string>${built.slice(0, 10).replace(/-/g, "")}.${built.slice(11, 16).replace(":", "")}</string>
  <key>CFBundleShortVersionString</key><string>${date.replace(/-/g, ".")}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>game-table</string>
  <key>CFBundleIconFile</key><string>game-table</string>
  <key>LSMinimumSystemVersion</key><string>13.5</string>
</dict>
</plist>
`,
  );
} else if (os === "platform") {
  // No Node.js, nothing of one system: the same file for every package.
  await runtime(join(root, "runtime"));
  await manifest(join(root, "runtime"), root);
  await rm(join(out, "game-table-platform.manifest.json"), { force: true }); // (its description says it)
  const file = `game-table-platform-${fullCommit}.tar.gz`;
  execFileSync("tar", ["-C", join(root, "runtime"), "--exclude=./node_modules/.bin", "-czf", join(out, file), "."]);
  const gz = await readFile(join(out, file));
  const info: PlatformInfo = { format: PLATFORM_FORMAT, version, commit: fullCommit, commitDate, node: NODE_MAJOR, starter: STARTER, file, size: gz.length, sha256: createHash("sha256").update(gz).digest("hex") };
  await writeFile(join(out, "game-table-platform.json"), JSON.stringify(info, null, 2) + "\n");
} else {
  const top = join(root, "game-table");
  await runtime(join(top, "runtime"));
  for (const cpu of ["x64", "arm64"]) await node(`linux-${cpu}`, join(top, "node", `linux-${cpu}`));
  await manifest(join(top, "runtime"), top);
  await icon("png", top);
  await exec(
    join(top, "game-table"),
    `#!/bin/sh
# Starts Game Table (games-service scripts/package/launch.ts, D-256). Options go to it, e.g. --no-update.
DIR="$(cd "$(dirname "$0")" && pwd)"
case "$(uname -m)" in x86_64|amd64) N=linux-x64 ;; aarch64|arm64) N=linux-arm64 ;; *) echo "Game Table runs on x64 and arm64 Linux, not $(uname -m)." >&2; exit 1 ;; esac
NODE="$DIR/node/$N/node"
# Node.js needs libatomic, which minimal systems leave out: say what to install instead of a loader error.
if ! err=$("$NODE" -e 0 2>&1); then
  case "$err" in
    *libatomic*)
      echo "Game Table needs the system library libatomic. Install it, then start again:" >&2
      echo "  Debian, Ubuntu, Raspberry Pi OS:  sudo apt install libatomic1" >&2
      echo "  Fedora, RHEL:                     sudo dnf install libatomic" >&2
      echo "  Arch:                             sudo pacman -S gcc-libs" >&2 ;;
    *) echo "$err" >&2 ;;
  esac
  exit 1
fi
exec "$NODE" "$DIR/runtime/scripts/package/launch.ts" "$@"
`,
  );
}
console.log(`${os}: ${root} (${version})`);
