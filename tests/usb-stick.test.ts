// Game Table on a USB stick (D-414): what the image may carry and how it starts, checked from its sources (the image
// itself is built and started in QEMU with the installers by .github/workflows/local-table-packages.yml), the starter's narrowed public repositories,
// the table's link to a page of its computer, and that page's parsing and request checks.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { computerPageOf } from "../apps/table-host/src/table.ts";
import { downloadingLine, publicRepos, STICK_REPOS } from "../scripts/package/launch.ts";
// @ts-expect-error: a plain ES module without types (it runs on the stick with the package's Node.js)
import { allowed, bootStatusJson, parseSavedWifi, parseWifiList, splitTerse } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs";
// @ts-expect-error: a plain ES module without types (it runs on the stick with the package's Node.js)
import { cookieOf, displayNumber, LIMIT_WITH_MESSAGE_MS, textRects, textWidth, wrap } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/cover.mjs";
// @ts-expect-error
import { bootStatus, plainLine, statusJson } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/boot-progress.mjs";
import { testHost } from "./helpers.ts";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const files = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((n) => (n === "__pycache__" ? [] : statSync(join(root, dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));

const ON_STICK = ["klaushofrichter/extra-games", "klaushofrichter/minor-games", "klaushofrichter/synth-game", "klaushofrichter/ge150pro-game", "klaushofrichter/smartbox-game"];
/** In the image itself (D-544); the others need a device or firmware, and come with the first start that has the internet. */
const IN_IMAGE = ON_STICK.slice(0, 2);

describe("the USB stick's sources (D-414)", () => {
  const sources = [...files("scripts/iso"), ".github/workflows/local-table-packages.yml", "docs/install/usb-stick.md"];

  it("name only games-service and the public game repositories", () => {
    for (const f of sources) {
      const named = new Set([...read(f).matchAll(/klaushofrichter\/([A-Za-z0-9._-]+)/g)].map((m) => `klaushofrichter/${m[1]}`));
      for (const r of named) expect([...ON_STICK, "klaushofrichter/games-service"], `${f} names ${r}`).toContain(r);
    }
  });

  it("the workflow, the prefill and the session agree on what is in the image and what a start with the internet brings", () => {
    const list = (text: string) => (text.match(/GAME_TABLE_PUBLIC_REPOS[:=] ?"?([^"\n]+)"?/)?.[1] ?? "").trim().split(/\s+/);
    expect(list(read(".github/workflows/local-table-packages.yml"))).toEqual(IN_IMAGE);
    expect(list(read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session"))).toEqual(ON_STICK);
    expect(read("scripts/iso/prefill.sh")).toContain(`PUBLIC_REPOS="${IN_IMAGE.join(" ")}"`);
    expect(STICK_REPOS).toEqual(ON_STICK);
  });

  it("boot with the safety options: no swap, no resume, memory only on a removable USB stick, the medium by its name", () => {
    const line = read("scripts/iso/build-iso.sh").match(/^BOOTAPPEND="([^"]+)"/m)?.[1].split(" ") ?? [];
    for (const o of ["boot=live", "live-media=/dev/disk/by-label/GAMETABLE", "persistence", "persistence-label=persistence", "persistence-media=removable-usb", "persistence-storage=filesystem", "noswap", "noresume", "systemd.swap=0", "systemd.gpt_auto=0", "consoleblank=0", "quiet", "loglevel=3"]) {
      expect(line).toContain(o);
    }
    expect(line).not.toContain("toram");
    // live-boot never goes on to mount the computer's disks when the named medium isn't there yet (D-414)
    expect(read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot")).toMatch(/the named medium only, never a scan[\s\S]*return 1[\s\S]*grep -q 'Game Table \(D-414\): the named medium only'/);
    expect(read("scripts/iso/build-iso.sh")).toMatch(/--iso-volume GAMETABLE/);
  });

  it("the touchpad scrolls as the fingers move; mouse wheels and touchscreens are left alone (D-506)", () => {
    const conf = read("scripts/iso/config/includes.chroot/etc/X11/xorg.conf.d/50-game-table-touchpad.conf");
    expect(conf).toMatch(/MatchIsTouchpad "on"[\s\S]*Option "NaturalScrolling" "on"/);
    expect(conf).not.toMatch(/MatchIsPointer|MatchIsTouchscreen/);
  });
  it("carry nothing that installs boot loaders, writes firmware variables, mounts disks or sets the clock", () => {
    const packages = files("scripts/iso/config/package-lists").flatMap((f) => read(f).split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
    for (const p of packages) expect(p).not.toMatch(/^(grub|os-prober|efibootmgr|udisks2|gvfs|systemd-timesyncd|ntp|fake-hwclock|mdadm|lvm2|live-config)/);
    expect(packages).toEqual(expect.arrayContaining(["live-boot", "chromium", "network-manager", "firmware-iwlwifi", "firmware-sof-signed"]));
    const hook = read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot");
    for (const u of ["systemd-timesyncd.service", "hibernate.target", "systemd-hibernate-resume.service", "systemd-boot-random-seed.service", "swap.target", "ldconfig.service"]) expect(hook).toContain(u);
    expect(read("scripts/iso/config/includes.chroot/etc/fstab")).toMatch(/^efivarfs \/sys\/firmware\/efi\/efivars efivarfs ro,/m);
    expect(read("scripts/iso/config/includes.chroot/etc/adjtime")).toMatch(/^UTC$/m);
    expect(read("scripts/iso/config/includes.chroot/etc/systemd/logind.conf.d/50-game-table.conf")).toMatch(/^HandleLidSwitch=ignore$/m);
    expect(read("scripts/iso/config/includes.chroot/etc/polkit-1/rules.d/50-game-table.rules")).toContain('"org.freedesktop.udisks2."');
  });

  it("make the memory partition only on the boot stick, after checks, and keep only /home, the Wi-Fi networks and the journal", () => {
    const s = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/make-persistence");
    for (const check of ["/run/live/medium", "/sys/block/$disk/removable", "lsblk -dno TRAN", "CD001", "EFI PART", '"$type" != ee', '"$VOLID"', "free_slot", "MIN_MB"]) expect(s).toContain(check);
    // It writes to one device only, the one found from the live medium: every write goes to "$dev" or its new partition.
    const writes = s.split("\n").filter((l) => /\bof=|mkfs|partx --add/.test(l));
    expect(writes.length).toBe(3);
    for (const w of writes) expect(w).toMatch(/of="\$dev"|"\$part"|"\$dev"/);
    expect(s).toContain("printf '/home union\\n/etc/NetworkManager/system-connections union\\n/var/log/journal union\\n' > \"$mnt/persistence.conf.new\"");
    // Quick (D-445): no discard, a small journal and inode table, written now.
    expect(s).toContain("-N 262144 -J size=64 -E nodiscard,lazy_itable_init=0");
    // Cut short (D-445): remade only when it is the script's own entry, holding no file system or the script's.
    for (const check of ['"$ours_start" = "$first"', '[ -z "$fs" ] || { [ "$fs" = ext4 ] && [ "$fl" = "$LABEL" ]; }', "has persistence.conf but live-boot did not use it"]) expect(s).toContain(check);
  });
});

describe("the stick's boot menus show Game Table's picture (D-507)", () => {
  const hook = "scripts/iso/config/hooks/live/0200-game-table-menus.hook.binary";
  const pictures = { "boot/grub/splash.png": ["boot-grub.png", 1280, 720], "isolinux/splash.png": ["boot-isolinux.png", 640, 480] } as const;
  /** An image's folder as live-build leaves it for the hook, with Debian's pictures (here: a few bytes). */
  function image(without = "") {
    const dir = mkdtempSync(join(tmpdir(), "stick-menus-"));
    mkdirSync(join(dir, "boot/grub"), { recursive: true });
    mkdirSync(join(dir, "isolinux"));
    writeFileSync(join(dir, "boot/grub/grub.cfg"), "menuentry \"Live system (amd64)\" {\n\tlinux\t/live/vmlinuz boot=live persistence quiet\n\tinitrd\t/live/initrd.img\n}\nsubmenu 'Utilities...' {\n}\n");
    writeFileSync(join(dir, "isolinux/live.cfg"), "label live\n\tlinux /live/vmlinuz\n\tappend boot=live persistence quiet\n");
    writeFileSync(join(dir, "isolinux/isolinux.cfg"), "timeout 0\n");
    writeFileSync(join(dir, "isolinux/menu.cfg"), "menu title Boot menu\n");
    for (const to of Object.keys(pictures)) if (to !== without) writeFileSync(join(dir, to), "debian");
    return dir;
  }
  const run = (dir: string) => spawnSync("sh", [join(root, hook)], { cwd: dir, encoding: "utf8" });

  it("the pictures are ones both boot loaders read: PNG, 8 bits a colour, no alpha, not interlaced, small", () => {
    for (const [name, w, h] of Object.values(pictures)) {
      const png = readFileSync(join(root, "scripts/iso/config/boot-pictures", name));
      expect(png.subarray(0, 8).toString("latin1"), name).toBe("\x89PNG\r\n\x1a\n");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([w, h]);
      expect([...png.subarray(24, 29)], `${name}: depth, colour type, compression, filter, interlace`).toEqual([8, 2, 0, 0, 0]);
      expect(png.length, name).toBeLessThan(200_000);
    }
  });

  it("the hook puts them in place of Debian's, under the names the menus ask for", () => {
    const dir = image();
    try {
      const r = run(dir);
      expect(r.status, r.stderr).toBe(0);
      for (const [to, [name]] of Object.entries(pictures)) expect(readFileSync(join(dir, to)).equals(readFileSync(join(root, "scripts/iso/config/boot-pictures", name))), to).toBe(true);
      expect(readFileSync(join(dir, "boot/grub/grub.cfg"), "utf8")).toContain('menuentry "Game Table"');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("the build stops when live-build keeps its picture elsewhere", () => {
    for (const gone of Object.keys(pictures)) {
      const dir = image(gone);
      try {
        const r = run(dir);
        expect(r.status, gone).not.toBe(0);
        expect(r.stderr, gone).toContain(`no ${gone} in the image`);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  });

  it("the boot test looks at both menus", () => {
    const test = read("scripts/iso/boot-test.py");
    expect(test).toContain('"M: the UEFI boot menu shows Game Table\'s picture (D-507)"');
    expect(test).toContain('"M: the legacy BIOS boot menu shows Game Table\'s picture (D-507)"');
  });
});

describe("the stick in the installers' workflow (D-416)", () => {
  const wf = read(".github/workflows/local-table-packages.yml");
  const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  publish-stick:"));
  it("is built and tested with os all or usb-stick, and published only when both succeeded on the packages' commit", () => {
    expect(wf).toMatch(/options: \[all, windows, macos, linux, usb-stick\]/);
    expect(wf).toMatch(/\n  stick:\n    if: \$\{\{ !inputs\.notes_only && !inputs\.publish && \(\(inputs\.os \|\| 'all'\) == 'all' \|\| inputs\.os == 'usb-stick'\) \}\}/);
    expect(wf).toMatch(/\n  stick-test:\n    needs: stick/);
    expect(wf).toContain("sudo python3 scripts/iso/boot-test.py iso/game-table-usb-stick.iso boot-test");
    // Built, tested and from one commit: only then the run keeps "tested-commits", which a publishing run asks for (D-542).
    const tested = wf.slice(wf.indexOf("\n  tested:"), wf.indexOf("\n  publish:"));
    expect(tested).toMatch(/needs: \[build, test-windows, test-macos, test-linux, stick, stick-test\]/);
    expect(tested).toContain('if [ "$STICK_SHA" != "$SHA" ]');
    expect(tested).toMatch(/name: tested-commits/);
    expect(publish).toContain("sha256sum game-table-windows.exe game-table-macos.pkg game-table-linux.tar.gz game-table-usb-stick.iso > game-table-SHA256SUMS.txt");
    // only the image is in the published artifact; the package list and notes aren't game-table-* files
    expect(wf).toMatch(/name: package-usb-stick\n\s+path: out\/pub\/game-table-usb-stick\.iso/);
  });
  it("the guide links the stable download", () => {
    expect(read("docs/install/usb-stick.md")).toContain("https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-usb-stick.iso");
    for (const os of ["linux", "macos", "windows"]) expect(read(`docs/install/${os}.md`)).toContain("[Game Table on a USB stick](usb-stick.md)");
  });
});

describe("the starter's public repositories (GAME_TABLE_PUBLIC_REPOS, D-414)", () => {
  it("all of them without the variable; only those named with it; never one that isn't public", () => {
    expect(publicRepos(undefined)).toEqual(expect.arrayContaining(ON_STICK));
    expect(publicRepos("")).toEqual(publicRepos(undefined));
    expect(publicRepos(ON_STICK.join(" "))).toEqual(ON_STICK);
    expect(publicRepos("KlausHofrichter/Extra-Games, someone/else")).toEqual(["klaushofrichter/extra-games"]);
  });
});

describe("a page of the table's computer (TABLE_COMPUTER_PAGE, D-414)", () => {
  let t: Awaited<ReturnType<typeof testHost>> | undefined;
  afterEach(async () => t?.close());

  it("only an http page on this computer", () => {
    expect(computerPageOf(undefined, undefined)).toBeUndefined();
    expect(computerPageOf("http://127.0.0.1:8090/", "Wi-Fi")).toEqual({ url: "http://127.0.0.1:8090/", label: "Wi-Fi" });
    expect(computerPageOf("http://localhost:8090", "")).toEqual({ url: "http://localhost:8090/", label: "Settings of this computer" });
    for (const bad of ["https://example.com/", "http://192.168.1.2:8090/", "file:///etc/passwd", "javascript:alert(1)", "http://u:p@127.0.0.1/", "nonsense"]) expect(() => computerPageOf(bad, "x")).toThrow();
  });

  it("is in the table's own state, not in a remote board's", async () => {
    t = await testHost({ computerPage: { url: "http://127.0.0.1:8090/", label: "Wi-Fi, keyboard and power" } });
    expect((await t.ok("GET", "/state")).computerPage).toEqual({ url: "http://127.0.0.1:8090/", label: "Wi-Fi, keyboard and power" });
    await t.close();
    t = await testHost();
    expect((await t.ok("GET", "/state")).computerPage).toBeUndefined();
  });
});

describe("the stick's computer page", () => {
  it("reads nmcli's terse output", () => {
    expect(splitTerse("*:My\\:Net:80:WPA2")).toEqual(["*", "My:Net", "80", "WPA2"]);
    const list = parseWifiList([" :Cafe:40:WPA2", " :Cafe:70:WPA2", "*:Home:55:WPA2 WPA3", " ::90:WPA2", " :Open:30:--", ""].join("\n"));
    expect(list.map((n: { ssid: string }) => n.ssid)).toEqual(["Home", "Cafe", "Open"]);
    expect(list[1]).toMatchObject({ signal: 70, secure: true, inUse: false });
    expect(list[2]).toMatchObject({ secure: false });
    expect(parseSavedWifi("Wired connection 1:802-3-ethernet\nHome:802-11-wireless\n")).toEqual(["Home"]);
  });

  it("opens the browser on the starting page, a file of the stick, dark from its first frame (D-442)", () => {
    const html = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/starting.html");
    expect(html).toContain("Game Table is starting");
    expect(html).toContain("Stay tuned");
    // The felt colour before any style sheet or script, and nothing from anywhere else (it shows offline).
    expect(html).toMatch(/^<!doctype html>\n<html lang="en" style="background:#0a1d19">/);
    expect(html.match(/https?:\/\/[^"'\s)]+/g) ?? []).toEqual(["http://localhost:8080/board/", "http://127.0.0.1:8090/boot-status.json"]);
    expect(html).toContain('new URL("/health", BOARD)');
    expect(html).toContain("location.replace(BOARD)");
    const session = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session");
    expect(session).toContain("file:///usr/lib/game-table-iso/starting.html");
    expect(session).toContain("--force-dark-mode");
    expect(session).toMatch(/xsetroot -solid '#0a1d19'/);
    // The cover (D-467) is on the screen before the browser opens, and goes when the page is drawn.
    expect(session).toContain('cover.mjs --until "$DRAWN"');
    // The stick's clock is set while it starts: neither measures time by it.
    for (const text of [html, read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/cover.mjs")]) expect(text).not.toMatch(/[^:] Date\.now\(\) - |= Date\.now/);
    expect(session).toContain('--drawn "$DRAWN"');
    expect(session).toContain('rm -f "$DRAWN"');
    expect(session).toContain("--disable-backgrounding-occluded-windows");
    expect(session.indexOf("cover.mjs --until")).toBeLessThan(session.indexOf("/usr/bin/chromium --kiosk"));
    // X's background is set before anything else draws; the progress file is new at every start and lives in /run.
    expect(session.indexOf("xsetroot")).toBeLessThan(session.indexOf("matchbox-window-manager"));
    expect(session).toContain('PROGRESS="${XDG_RUNTIME_DIR:-/tmp}/game-table-iso-progress"');
    expect(session).toContain('--progress "$PROGRESS"');
    expect(session).toMatch(/game-table --kiosk --no-open --repos none \$update 2>&1 \| stamp \| progress_lines \| tee -a "\$LOGDIR\/starter.log"/);
    for (const step of ['progress "network $wait"', "progress online", "progress offline", "progress starter", 'progress "attempt $attempt"']) expect(session).toContain(step);
    // The public repositories are known to the computer page, which starts before the browser.
    expect(session.indexOf("export GAME_TABLE_PUBLIC_REPOS")).toBeLessThan(session.indexOf("computer-page.mjs --port"));
  });

  it("reads the display's cookie for the cover's window (D-467)", () => {
    const field = (v: string | Buffer) => { const b = Buffer.from(v), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
    const entry = (family: number, address: string, number: string, name: string, data: Buffer) => { const f = Buffer.alloc(2); f.writeUInt16BE(family); return Buffer.concat([f, field(address), field(number), field(name), field(data)]); };
    const key = Buffer.from("00112233445566778899aabbccddeeff", "hex"), other = Buffer.alloc(16);
    const file = Buffer.concat([entry(256, "else", "0", "MIT-MAGIC-COOKIE-1", other), entry(256, "game-table", "1", "MIT-MAGIC-COOKIE-1", other), entry(256, "game-table", "0", "MIT-MAGIC-COOKIE-1", key)]);
    expect(cookieOf(file, 0, "game-table")).toEqual(key);
    expect(cookieOf(file, 2, "game-table")).toBeNull();
    expect(cookieOf(file.subarray(0, 9), 0, "game-table")).toBeNull();
    expect([":0", ":1.0", "unix:0", "far:0", ""].map(displayNumber)).toEqual([0, 1, 0, null, null]);
  });
  it("answers only its own page: the Host is the page, and a form comes from it", () => {
    expect(allowed({ method: "GET", host: "127.0.0.1:8090" }, 8090)).toBe(true);
    expect(allowed({ method: "GET", host: "evil.example:8090" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: "http://127.0.0.1:8090" }, 8090)).toBe(true);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: "http://localhost:8080" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090" }, 8090)).toBe(false);
  });
});

describe("the stick's starting page: the start's progress (D-442)", () => {
  const stamp = (t: number, l: string) => `[${t.toFixed(2).padStart(7)}s] ${l}`;
  const states = (s: { steps: { id: string; state: string }[] }) => Object.fromEntries(s.steps.map((x) => [x.id, x.state]));

  it("starts with nothing to say but that it is starting", () => {
    for (const text of ["", "## session\n", undefined]) {
      const s = bootStatus(text, ON_STICK);
      expect(s.title).toBe("Game Table is starting");
      expect(s.now).toBe("Getting ready…");
      expect(states(s)).toEqual({ network: "todo", games: "todo", table: "todo" });
    }
  });

  it("follows a start with the internet: network, clock, each download with its number, the table", () => {
    let text = "## session\n## network 20\n";
    expect(bootStatus(text, ON_STICK)).toMatchObject({ now: "Connecting to the network…" });
    expect(states(bootStatus(text, ON_STICK))).toMatchObject({ network: "now" });
    text += "## online\n";
    expect(bootStatus(text, ON_STICK)).toMatchObject({ now: "Connected. Setting the clock…" });
    expect(states(bootStatus(text, ON_STICK))).toMatchObject({ network: "done", games: "todo" });
    text += "## starter\n";
    expect(bootStatus(text, ON_STICK).now).toBe("Updating the games…");
    text += stamp(23.9, "Game key gtk_AbCdE… (saved key): asking games.skylar.technology for new versions of the private games ...") + "\n";
    expect(bootStatus(text, ON_STICK).now).toBe("Looking for new versions of the private games…");
    text += stamp(24.3, "  someone/secret-game: downloaded abc1234") + "\n";
    text += stamp(24.4, downloadingLine("klaushofrichter/extra-games", 0, 3)) + "\n";
    expect(bootStatus(text, ON_STICK)).toMatchObject({ now: "Downloading extra-games (1 of 3)…", count: 1, of: 3 });
    text += stamp(26.9, "klaushofrichter/extra-games (production): backgammon 2026.11.30.3, chess 2026.11.30.3") + "\n";
    text += stamp(27.0, downloadingLine("klaushofrichter/synth-game", 1, 3)) + "\n";
    expect(bootStatus(text, ON_STICK)).toMatchObject({ now: "Downloading synth-game (2 of 3)…", count: 2, of: 3 });
    text += stamp(28.8, "klaushofrichter/synth-game (production): fm1-synth 2026.12.14.1") + "\n" + stamp(28.9, downloadingLine("klaushofrichter/ge150pro-game", 2, 3)) + "\n";
    expect(bootStatus(text, ON_STICK).now).toBe("Downloading ge150pro-game (3 of 3)…");
    text += stamp(29.3, "Games from games-service: coin-flip, freecell") + "\n" + stamp(29.4, "Game Table v2026.12.20.6 (177f85f) on this computer") + "\n";
    expect(bootStatus(text, ON_STICK).now).toBe("Starting the table…");
    expect(states(bootStatus(text, ON_STICK))).toEqual({ network: "done", games: "done", table: "now" });
    text += stamp(30.6, "[table-host] Game Table on port 8080") + "\n";
    expect(bootStatus(text, ON_STICK).now).toBe("Almost there: opening the board…");
    expect(bootStatus(text, ON_STICK).note).toBe("");
  });

  it("never names a repository the stick doesn't name as public", () => {
    const text = ["## session", "## online", "## starter", downloadingLine("someone/secret-game", 3, 4), "someone/secret-game could not be downloaded (HTTP 404); using the copy from last time."].join("\n");
    const s = bootStatus(text, ON_STICK);
    expect(s.now).toBe("Downloading private games (4 of 4)…");
    expect(s.note).toBe("GitHub did not answer, so some games come from the stick.");
    expect(JSON.stringify(s)).not.toMatch(/secret|someone/);
    // and the stick's own, by name, when GitHub doesn't answer
    const t = bootStatus(["## online", "## starter", "\x1b[33mklaushofrichter/synth-game could not be downloaded (timeout); using the copy from last time.\x1b[0m"].join("\n"), ON_STICK);
    expect(t.note).toBe("synth-game: GitHub did not answer, so its games come from the stick.");
    // without the list, nothing has a name
    expect(bootStatus(downloadingLine("klaushofrichter/extra-games", 0, 3)).now).toBe("Downloading private games (1 of 3)…");
  });

  it("says so without the internet, and starts with the stick's games", () => {
    const text = "## session\n## network 1\n";
    expect(bootStatus(text, ON_STICK).now).toBe("Looking for a network…");
    const s = bootStatus(text + "## offline\n## starter\n" + stamp(19.5, "Games from games-service: coin-flip") + "\n", ON_STICK);
    expect(s.note).toBe("No internet: starting with the games on the stick.");
    expect(s.offline).toBe(true);
    expect(states(s)).toEqual({ network: "skipped", games: "skipped", table: "now" });
    expect(s.steps.find((x: { id: string }) => x.id === "games").label).toBe("Updating the games: not now");
    expect(s.now).toBe("Starting the table…");
  });

  it("reads only the last start of the file, and a second attempt says so", () => {
    const s = bootStatus("## session\n## offline\n## session\n## network 20\n", ON_STICK);
    expect(s.offline).toBe(false);
    expect(s.note).toBe("");
    expect(bootStatus("## session\n## online\n## starter\n## attempt 2\n", ON_STICK).note).toBe("The table is starting again.");
    expect(plainLine("[  23.16s] \x1b[33mhello\x1b[0m  ")).toBe("hello");
  });

  it("answers the page with JSON, which the page reads and never runs, from the session's file", async () => {
    expect(JSON.parse(statusJson({ now: "</script><b>", steps: [] })).now).toBe("</script><b>");
    const dir = mkdtempSync(join(tmpdir(), "boot-progress-"));
    const file = join(dir, "progress");
    writeFileSync(file, "## session\n## network 20\n## online\n## starter\n" + stamp(24.4, downloadingLine("klaushofrichter/extra-games", 0, 3)) + "\n");
    let got: { now?: string } = {};
    got = JSON.parse(await bootStatusJson(file, ON_STICK));
    expect(got.now).toBe("Downloading extra-games (1 of 3)…");
    got = JSON.parse(await bootStatusJson(join(dir, "missing"), ON_STICK));
    expect(got.now).toBe("Getting ready…");
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("the stick's diagnostics and their way off the stick (D-540)", () => {
  const script = "scripts/iso/config/includes.chroot/usr/lib/game-table-iso/diagnostics";
  it("writes one file per start and the newest as latest.txt, and keeps six starts", () => {
    const dir = mkdtempSync(join(tmpdir(), "stick-diag-"));
    try {
      for (let i = 0; i < 8; i++) writeFileSync(join(dir, `start-2026010${i}T000000Z-0000000${i}.txt`), "old");
      const env = { ...process.env, GAME_TABLE_DIAGNOSTICS_DIR: dir };
      execFileSync("bash", [script, "stop"], { env });
      execFileSync("bash", [script, "stop"], { env }); // again in the same start: the same file
      const files = readdirSync(dir).filter((f) => f.startsWith("start-"));
      expect(files).toHaveLength(6);
      const latest = readFileSync(join(dir, "latest.txt"), "utf8");
      expect(latest).toMatch(/^Game Table USB stick diagnostics \(D-540\)/);
      for (const part of ["## the memory partition and the disks", "## the display manager", "## windows on the screen", "## the session's log, its end", "## the journal's errors of this start"]) expect(latest).toContain(part);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is started by a timer early in a start and once more at shutdown, and is on the stick", () => {
    const hook = read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot");
    expect(hook).toContain("systemctl enable game-table-diagnostics.timer game-table-diagnostics-last.service");
    expect(read("scripts/iso/config/includes.chroot/etc/systemd/system/game-table-diagnostics.timer")).toMatch(/OnBootSec=45\nOnUnitActiveSec=120/);
    expect(read("scripts/iso/config/includes.chroot/etc/systemd/system/game-table-diagnostics-last.service")).toMatch(/ExecStop=\/usr\/lib\/game-table-iso\/diagnostics stop/);
    expect(read(script)).toMatch(/\[ "\$up" -le 900 \] \|\| exit 0/); // not for hours
  });

  it("stick-logs.sh collects the logs from a memory partition and leaves passwords, keys and the browser's profile out", () => {
    const dir = mkdtempSync(join(tmpdir(), "stick-logs-"));
    try {
      const own = join(dir, "p/home/rw/table/.local/share/game-table-iso");
      for (const d of [join(own, "diagnostics"), join(dir, "p/home/rw/table/.local/share/game-table/kiosk-browser"), join(dir, "p/etc/NetworkManager/system-connections/rw"), join(dir, "p/var/log/journal/rw")]) mkdirSync(d, { recursive: true });
      writeFileSync(join(dir, "p/persistence.conf"), "/home union\n");
      writeFileSync(join(own, "session.log"), "=== session starts\n");
      writeFileSync(join(own, "diagnostics/latest.txt"), "Game Table USB stick diagnostics\n");
      writeFileSync(join(own, "game-key"), "gtk_secret\n");
      writeFileSync(join(dir, "p/etc/NetworkManager/system-connections/rw/home.nmconnection"), "psk=hunter2\n");
      writeFileSync(join(dir, "p/home/rw/table/.local/share/game-table/kiosk-browser/cookies.log"), "cookie\n");
      execFileSync("bash", [join(process.cwd(), "scripts/iso/stick-logs.sh"), "--dir", join(dir, "p")], { cwd: dir, stdio: "pipe" });
      const tgz = readdirSync(dir).find((f) => /^game-table-stick-logs-.*\.tar\.gz$/.test(f))!;
      const names = execFileSync("tar", ["tzf", join(dir, tgz)], { encoding: "utf8" });
      expect(names).toContain("logs/game-table-iso/session.log");
      expect(names).toContain("logs/game-table-iso/diagnostics/latest.txt");
      expect(names).toContain("logs/memory-partition.txt");
      expect(names).not.toMatch(/game-key|nmconnection|kiosk-browser/);
      const all = execFileSync("tar", ["xzf", join(dir, tgz), "-O"], { encoding: "utf8" });
      expect(all).not.toMatch(/hunter2|gtk_secret|cookie/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a browser that never loads its page (D-541)", () => {
  const session = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session");
  it("keeps what the browser says, and starts it anew: as it was, then with software drawing", () => {
    expect(session).toContain('>>"$LOGDIR/browser.log"');
    expect(session).not.toMatch(/starting\.html >\/dev\/null/);
    expect(session).toContain('--asked "$ASKED"');
    expect(session).toMatch(/try=1 limit=90/);
    expect(session).toMatch(/more=""; \[ "\$try" = 3 \] && more="--disable-gpu"/);
    // The browser's end during a new start is not the table's end.
    expect(session).toMatch(/browser_alive\(\) \{ \[ -e "\$AGAIN" \] \|\|/);
    expect(session).not.toMatch(/kill -0 "\$browser"/);
    // Never without the browser's sandbox.
    expect(session).not.toContain("--no-sandbox");
  });

  it("the computer page tells the session when the starting page first asks", async () => {
    const dir = mkdtempSync(join(tmpdir(), "stick-asked-"));
    const { start } = await import("../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs" as string);
    const asked = join(dir, "asked");
    const port = 20000 + (process.pid % 20000); // (the page answers only requests that name its own port)
    const server = start(port, "http://localhost:8080/board/", { asked, progress: join(dir, "progress"), env: {} });
    try {
      await new Promise((r) => (server.listening ? r(null) : server.once("listening", r)));
      expect(() => statSync(asked)).toThrow();
      expect((await fetch(`http://127.0.0.1:${port}/boot-status.json`)).status).toBe(200);
      expect(readFileSync(asked, "utf8")).toBe("asked\n");
      rmSync(asked); // the session takes it away before it starts the browser anew
      await fetch(`http://127.0.0.1:${port}/boot-status.json`);
      expect(readFileSync(asked, "utf8")).toBe("asked\n");
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the clock's service says offline once in the journal, not every 2 s", () => {
    const sync = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/clock-sync");
    expect(sync).toMatch(/\[ "\$kind" = "\$said" \] && \[ "\$kind" = offline \] \|\| echo "game-table-clock: \$1"/);
  });
});

describe("a start that says what it is doing, and games from memory (D-543)", () => {
  const lib = "scripts/iso/config/includes.chroot/usr/lib/game-table-iso";
  const session = read(`${lib}/session`);
  it("draws the cover's words itself: every character the session uses has dots, and long lines are broken", () => {
    const said = [...session.matchAll(/says ((?:"[^"]*" ?)+)/g)].flatMap((m) => [...m[1].matchAll(/"([^"]*)"/g)].map((q) => q[1])).filter((t) => !t.startsWith("$"));
    expect(said.length).toBeGreaterThanOrEqual(6);
    for (const text of ["Game Table is starting", ...said])
      for (const ch of text.replaceAll(" ", "")) expect(textRects(ch, 0, 0, 2).length, `"${ch}" in "${text}"`).toBeGreaterThan(0);
    expect(textWidth("AB", 3)).toBe(33);
    for (const line of wrap(said.find((t) => t.includes("that this can") || t.includes("slow stick")), 30)) expect(line.length).toBeLessThanOrEqual(30);
  });
  it("keeps the cover for as long as the watchdog works, says each new try, and leaves a lasting word at the end", () => {
    expect(session).toContain('cover.mjs --until "$DRAWN" --message "$SAYS"');
    expect(LIMIT_WITH_MESSAGE_MS).toBeGreaterThan((90 + 90 + 90) * 1000);
    expect(session).toMatch(/says "The browser is taking long on this computer\." "Starting it again\."/);
    expect(session).toMatch(/says "The browser did not start on this computer\."[^\n]*\n\s+"\$NODE" [^\n]*--limit 86400000/);
    // The cover goes when the page is drawn, never when it has only asked: the window is still white then (D-442).
    expect(session).not.toMatch(/browser has loaded the starting page[^\n]*\n\s+: >"\$DRAWN"/);
    // The cover never hides the browser completely.
    expect(read(`${lib}/cover.mjs`)).toMatch(/height -= 2;/);
  });
  it("reads the stick into memory only with memory to spare, after the board is up, and never writes anywhere", () => {
    expect(session).toMatch(/sleep 30\n\s+\/usr\/lib\/game-table-iso\/warm 2>&1 \| stamp/);
    expect(read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot")).toMatch(/chmod 755 [^\n]*game-table-iso\/warm/);
    const warm = read(`${lib}/warm`);
    expect(warm.replace(/^\s*#.*$/gm, "")).not.toMatch(/(^|[\s;|])(cp|dd|mount|rsync|tee) |tmpfs|>\s*[^\/&\s]/m);
    const home = mkdtempSync(join(tmpdir(), "warm-"));
    try {
      mkdirSync(join(home, ".local/share/game-table/table-games"), { recursive: true });
      writeFileSync(join(home, ".local/share/game-table/table-games/a.bin"), Buffer.alloc(2 << 20));
      const run = (env: Record<string, string>, ...args: string[]) => execFileSync("bash", [join(root, lib, "warm"), ...args], { env: { ...process.env, HOME: home, ...env }, encoding: "utf8" });
      expect(run({ GAME_TABLE_WARM_RESERVE_MB: "1" })).toMatch(/memory: \d+ MB in this computer[\s\S]*read into memory in/);
      expect(run({ GAME_TABLE_WARM_RESERVE_MB: "1" }, "--plan")).toMatch(/would read \d+ MB/);
      expect(run({ GAME_TABLE_WARM_RESERVE_MB: "99999999" })).toMatch(/not read into memory: -?\d+ MB would stay free/);
      expect(run({ GAME_TABLE_WARM: "off" })).toMatch(/switched off/);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it("writes the computer's size and the stick's speed into the diagnostics", () => {
    const d = read(`${lib}/diagnostics`);
    for (const t of ["## the computer", "MemTotal|MemAvailable", "/speed", "iflag=direct", "of=/dev/null"]) expect(d.includes(t) || d.includes(`sec "${t.slice(3)}"`), t).toBe(true);
    expect(d).not.toMatch(/dd [^\n]*of=\/dev\/(?!null)/);
  });
});

describe("the notices without a board (D-544)", () => {
  const lib = "scripts/iso/config/includes.chroot/usr/lib/game-table-iso";
  it("draws a title and lines in the middle of the text screen, and never fails its caller", () => {
    const dir = mkdtempSync(join(tmpdir(), "notice-")), tty = join(dir, "tty");
    try {
      writeFileSync(tty, "");
      const run = (t: string, ...args: string[]) => spawnSync("bash", [join(root, lib, "notice"), ...args], { env: { ...process.env, GAME_TABLE_NOTICE_TTY: t }, encoding: "utf8" });
      expect(run(tty, "Preparing the stick", "Once").status).toBe(0);
      const out = readFileSync(tty, "utf8");
      expect(out.startsWith("\x1b[0m\x1b[2J")).toBe(true);
      expect(out).toContain("\x1b[10;31H\x1b[1;33mPreparing the stick"); // 25 rows, 80 columns
      expect(out).toContain("\x1b[12;39H\x1b[1;37mOnce");
      expect(run(join(dir, "none"), "x").status).toBe(0);
      const t0 = Date.now();
      run(tty, "goodbye");
      expect(Date.now() - t0).toBeGreaterThan(1900); // it stays long enough to be read
      expect(readFileSync(tty, "utf8")).toMatch(/Game Table is switching off[\s\S]*still being written to/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("shows them at the first start, before its restart, and after the board has gone at the end", () => {
    const make = read(`${lib}/make-persistence`);
    expect(make).toMatch(/say_wait\(\) \{[\s\S]*?notice "Preparing the stick"[^\n]*restarts by itself/);
    expect(make.indexOf('notice "The stick is ready"')).toBeLessThan(make.indexOf("systemctl reboot --no-block"));
    const unit = read("scripts/iso/config/includes.chroot/etc/systemd/system/game-table-goodbye.service");
    // Units stop in the reverse order of their start: this one after the display manager and the login prompt.
    expect(unit).toMatch(/Before=display-manager\.service getty@tty1\.service/);
    expect(unit).toMatch(/ExecStop=\/usr\/lib\/game-table-iso\/notice goodbye/);
    const hook = read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot");
    expect(hook).toMatch(/chmod 755 [^\n]*game-table-iso\/notice/);
    expect(hook).toContain("systemctl enable game-table-goodbye.service");
    expect(read("scripts/iso/config/package-lists/game-table.list.chroot")).toMatch(/^kbd$/m);
  });
});

describe("the browser works in memory (D-546)", () => {
  const lib = "scripts/iso/config/includes.chroot/usr/lib/game-table-iso";
  it("keeps what pages keep, not the caches, and survives a save that was cut short", () => {
    const dir = mkdtempSync(join(tmpdir(), "browser-memory-")), kept = join(dir, "kept"), profile = join(dir, "profile");
    const run = (what: string) => spawnSync("bash", [join(root, lib, "browser-memory"), what], { env: { ...process.env, GAME_TABLE_BROWSER_KEPT: kept, GAME_TABLE_BROWSER_PROFILE: profile }, encoding: "utf8" });
    try {
      expect(run("load").stdout).toMatch(/works in the computer's memory/);
      expect(run("save").status).toBe(0);
      expect(() => statSync(kept)).toThrow(); // no browser ran: nothing written
      mkdirSync(join(profile, "Default/Local Storage/leveldb"), { recursive: true });
      mkdirSync(join(profile, "Default/Cache"), { recursive: true });
      writeFileSync(join(profile, "Local State"), "one");
      writeFileSync(join(profile, "Default/Local Storage/leveldb/000003.log"), "kept");
      writeFileSync(join(profile, "Default/Cache/big"), "cache");
      expect(run("save").status).toBe(0);
      expect(readdirSync(join(kept, "Default"))).toEqual(["Local Storage"]);
      // The next start, after a save that stopped between its two renames.
      execFileSync("mv", [kept, `${kept}.old`]);
      run("load");
      expect(readFileSync(join(profile, "Default/Local Storage/leveldb/000003.log"), "utf8")).toBe("kept");
      expect(readFileSync(join(profile, "Local State"), "utf8")).toBe("one");
      expect(run("save").status).toBe(0);
      expect(readdirSync(dir).sort()).toEqual(["kept", "profile"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("has company there: the folder with all games, written anew at every start", () => {
    expect(read(`${lib}/session`)).toMatch(/^export GAME_TABLE_GAMES_FOLDER=\/tmp\/game-table\/games$/m);
    expect(read("scripts/package/launch.ts")).toContain('process.env.GAME_TABLE_GAMES_FOLDER || join(runtime, "table-games")');
  });
  it("is loaded before the browser starts and saved after it has gone", () => {
    const session = read(`${lib}/session`);
    expect(session).toContain("PROFILE=/tmp/game-table-browser");
    expect(session.indexOf("browser-memory load")).toBeLessThan(session.indexOf('start_browser "$first"'));
    const unit = read("scripts/iso/config/includes.chroot/etc/systemd/system/game-table-browser.service");
    expect(unit).toMatch(/Before=display-manager\.service user@1000\.service/);
    expect(unit).toMatch(/User=table[\s\S]*ExecStop=\/usr\/lib\/game-table-iso\/browser-memory save/);
    const hook = read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot");
    expect(hook).toMatch(/chmod 755 [^\n]*game-table-iso\/browser-memory/);
    expect(hook).toContain("systemctl enable game-table-browser.service");
  });
});

describe("pedals and the screen's size on the stick (D-549)", () => {
  const root = "scripts/iso/config/includes.chroot";
  it("lets the board's browser open the GE150 Pro, and nothing else, without asking", () => {
    const rules = read(`${root}/etc/udev/rules.d/70-game-table-pedals.rules`).split("\n").filter((l) => l && !l.startsWith("#"));
    expect(rules).toEqual(['SUBSYSTEM=="hidraw", ATTRS{idVendor}=="0483", ATTRS{idProduct}=="5703", MODE="0660", TAG+="uaccess"']);
    const policy = JSON.parse(read(`${root}/etc/chromium/policies/managed/game-table.json`));
    expect(policy).toEqual({ WebHidAllowDevicesForUrls: [{ devices: [{ vendor_id: 0x0483, product_id: 0x5703 }], urls: ["http://localhost:8080", "http://127.0.0.1:8080"] }] });
  });
  it("writes the screen's size into the session's log", () => {
    const line = read(`${root}/usr/lib/game-table-iso/session`).match(/awk '([^']+\*[^']+)'/)![1];
    const out = execFileSync("awk", [line], { input: "Screen 0: minimum 320 x 200, current 2560 x 1600\neDP-1 connected primary 2560x1600+0+0 (normal) 344mm x 215mm\n   2560x1600    120.00*+  60.00\n   1920x1080     60.00\nHDMI-1 disconnected (normal)\n", encoding: "utf8" });
    expect(out.trim()).toBe("eDP-1 2560x1600");
  });
});

describe("two fingers on a touchpad that also shows up as a mouse (D-550)", () => {
  it("turns the direction of both, and never of a mouse that is plugged in", () => {
    const rule = read("scripts/iso/config/includes.chroot/etc/udev/rules.d/71-game-table-touchpad.rules").split("\n").filter((l) => l && !l.startsWith("#"));
    expect(rule).toHaveLength(1);
    expect(rule[0]).toContain('SUBSYSTEMS=="i2c", ENV{ID_INPUT_MOUSE}=="1", ENV{ID_INPUT.tags}="game-table-touchpad"');
    const conf = read("scripts/iso/config/includes.chroot/etc/X11/xorg.conf.d/50-game-table-touchpad.conf");
    const classes = conf.split('Section "InputClass"').slice(1);
    expect(classes).toHaveLength(2);
    for (const c of classes) expect(c).toMatch(/(MatchIsTouchpad "on"|MatchTag "game-table-touchpad")[\s\S]*Option "NaturalScrolling" "on"/);
  });
});
