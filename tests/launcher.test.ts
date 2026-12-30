// The packages' starter (scripts/package/launch.ts): `--repos all` (D-314) finds the game repositories instead of
// being told them. The starter as a whole is checked by the packages' workflow, on clean computers.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allGameRepos, downloadedGameRepos, kioskExitMeans, kioskProfile, onPath, publicRepos, snapOf, stopKioskOnWindows } from "../scripts/package/launch.ts";

afterEach(() => vi.unstubAllGlobals());
const repo = (full: string, extra: Record<string, unknown> = {}) => ({ full_name: full, name: full.split("/")[1], owner: { login: full.split("/")[0] }, ...extra });

describe("the starter's --repos all", () => {
  it("takes the owner's repositories named …-game or …-games that the sign-in can read, without the public ones the table has anyway", async () => {
    const asked: { url: string; auth: string | null }[] = [];
    const pages = [
      [...Array.from({ length: 97 }, (_, i) => repo(`klaushofrichter/notes-${i}`)), repo("klaushofrichter/traders-game"), repo("klaushofrichter/extra-games"), repo("someone-else/other-game")],
      [repo("klaushofrichter/loopy-game"), repo("klaushofrichter/old-game", { archived: true }), repo("KlausHofrichter/pedal-game"), repo("klaushofrichter/ge150pro-game"), repo("klaushofrichter/smartbox-game"), repo("klaushofrichter/games-service"), repo("klaushofrichter/gameplan")],
    ];
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string> }) => {
      asked.push({ url, auth: init.headers.Authorization ?? null });
      const page = Number(new URL(url).searchParams.get("page"));
      return new Response(JSON.stringify(pages[page - 1] ?? []), { status: 200 });
    });
    expect(await allGameRepos("tok")).toEqual(["klaushofrichter/loopy-game", "klaushofrichter/pedal-game", "klaushofrichter/traders-game"]); // (the owner in one spelling; ge150pro-game and smartbox-game are public, D-365, D-388)
    expect(asked.map((a) => new URL(a.url).searchParams.get("page"))).toEqual(["1", "2"]); // a short page is the last
    expect(asked.every((a) => a.auth === "Bearer tok" && a.url.startsWith("https://api.github.com/user/repos?"))).toBe(true);
  });

  it("says so when GitHub refuses, so the starter can fall back on what it has", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    await expect(allGameRepos("bad")).rejects.toThrow(/401/);
  });

  it("without the network: the game repositories downloaded before", async () => {
    const dir = mkdtempSync(join(tmpdir(), "starter-repos-"));
    for (const [name, games] of [["traders-game", true], ["loopy-game", true], ["half-game", false], ["notes", true], ["extra-games", true]] as const) {
      mkdirSync(join(dir, "klaushofrichter", name, games ? "games" : "other"), { recursive: true });
    }
    writeFileSync(join(dir, "klaushofrichter", "traders-game.json"), "{}");
    expect(await downloadedGameRepos(dir)).toEqual(["klaushofrichter/loopy-game", "klaushofrichter/traders-game"]);
    expect(await downloadedGameRepos(join(dir, "nothing-here"))).toEqual([]);
  });
});

describe("the starter's programs and kiosk browser (D-357)", () => {
  it("on Windows, finds only an .exe on the PATH: Node can't spawn gh.cmd without a shell", () => {
    const a = mkdtempSync(join(tmpdir(), "starter-path-"));
    const b = mkdtempSync(join(tmpdir(), "starter-path-"));
    writeFileSync(join(a, "gh.cmd"), "");
    expect(onPath("gh", true, a)).toBeNull();
    writeFileSync(join(b, "gh.exe"), "");
    expect(onPath("gh", true, `${a};${b}`)).toBe(join(b, "gh.exe"));
    expect(onPath("gh", false, a)).toBeNull(); // elsewhere: the plain name
  });

  it("a snap Chromium gets a profile in its snap's folder; others keep theirs in the table's home", () => {
    const dir = mkdtempSync(join(tmpdir(), "starter-kiosk-"));
    const wrapper = join(dir, "chromium-browser");
    writeFileSync(wrapper, "#!/bin/sh\nexec /snap/bin/chromium \"$@\"\n");
    const plain = join(dir, "google-chrome");
    writeFileSync(plain, "\x7fELF binary");
    expect(snapOf("/snap/bin/chromium")).toBe("chromium");
    expect(snapOf(wrapper)).toBe("chromium");
    expect(snapOf(plain)).toBeNull();
    if (process.platform === "linux") {
      expect(kioskProfile("/home/ann/.local/share/game-table", "/snap/bin/chromium", "/home/ann")).toBe("/home/ann/snap/chromium/common/game-table-kiosk");
      expect(kioskProfile("/home/ann/.local/share/game-table", plain, "/home/ann")).toBe("/home/ann/.local/share/game-table/kiosk-browser");
    }
  });

  it("a kiosk browser gone right after its start falls back to the usual browser; later it ends the table", () => {
    expect(kioskExitMeans(800)).toBe("fallback");
    expect(kioskExitMeans(60_000)).toBe("end");
  });

  it("on Windows, stops a kiosk browser left from an earlier start by its profile, quoted for PowerShell", () => {
    const cmd = stopKioskOnWindows("C:\\Users\\O'Brien\\AppData\\Local\\GameTable\\kiosk-browser");
    expect(cmd).toContain("Contains('--user-data-dir=C:\\Users\\O''Brien\\AppData\\Local\\GameTable\\kiosk-browser')");
    expect(cmd).toMatch(/Stop-Process -Id \$_\.ProcessId/);
  });
});

describe("the public game repositories (D-365)", () => {
  const read = (...p: string[]) => readFileSync(join(import.meta.dirname, "..", ...p), "utf8");
  it("are the same in the starter, the Windows script and the package's notes, ge150pro-game and smartbox-game included", () => {
    const launch = [...read("scripts", "package", "launch.ts").match(/const ALL_PUBLIC_REPOS = \[([^\]]*)\]/)![1]!.matchAll(/\$\{OWNER\}\/([\w.-]+)/g)].map((m) => m[1]);
    const ps1 = [...read("scripts", "windows", "game-table.ps1").match(/\$PublicRepos = @\(([^)]*)\)/)![1]!.matchAll(/\$Owner\/([\w.-]+)/g)].map((m) => m[1]).filter((r) => r !== "games-service");
    // The package's notes list what the starter downloads: the same list, narrowed only by GAME_TABLE_PUBLIC_REPOS (D-414).
    expect(read("scripts", "package", "build.ts")).toMatch(/downloadedAtStart: \[\.\.\.publicRepos\(\)\.map/);
    const notes = publicRepos(undefined).map((r) => r.split("/")[1]);
    expect(launch).toEqual(["extra-games", "minor-games", "synth-game", "ge150pro-game", "smartbox-game"]);
    expect(ps1).toEqual(launch);
    expect(notes).toEqual(launch);
    for (const os of ["linux", "macos", "windows"]) for (const r of launch) expect(read("docs", "install", `${os}.md`), `${os}: ${r}`).toContain(`https://github.com/klaushofrichter/${r}`);
  });
});

describe("a start that finds the table running (D-538)", () => {
  it("opens that table's board; a check, a start without a browser or another program on the port fails as before", async () => {
    const { secondStart } = await import("../scripts/package/launch.ts");
    const plain = { open: true, smokeTest: false };
    expect(secondStart("table", plain)).toBe("open");
    expect(secondStart("other", plain)).toBe("fail");
    expect(secondStart("table", { ...plain, open: false })).toBe("fail");
    expect(secondStart("table", { ...plain, smokeTest: true })).toBe("fail");
    expect(secondStart("table", { ...plain, command: "installed-games" })).toBe("fail");
  });
});
