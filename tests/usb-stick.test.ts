// Game Table on a USB stick (D-414): what the image may carry and how it starts, checked from its sources (the image
// itself is built and started in QEMU with the installers by .github/workflows/local-table-packages.yml), the starter's narrowed public repositories,
// the table's link to a page of its computer, and that page's parsing and request checks.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { computerPageOf } from "../apps/table-host/src/table.ts";
import { publicRepos } from "../scripts/package/launch.ts";
// @ts-expect-error: a plain ES module without types (it runs on the stick with the package's Node.js)
import { allowed, parseSavedWifi, parseWifiList, splitTerse, startingPage } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs";
import { testHost } from "./helpers.ts";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const files = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((n) => (n === "__pycache__" ? [] : statSync(join(root, dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));

const ON_STICK = ["klaushofrichter/extra-games", "klaushofrichter/synth-game", "klaushofrichter/ge150pro-game"];

describe("the USB stick's sources (D-414)", () => {
  const sources = [...files("scripts/iso"), ".github/workflows/local-table-packages.yml", "docs/install/usb-stick.md"];

  it("name only games-service and the three public game repositories on the stick", () => {
    for (const f of sources) {
      const named = new Set([...read(f).matchAll(/klaushofrichter\/([A-Za-z0-9._-]+)/g)].map((m) => `klaushofrichter/${m[1]}`));
      for (const r of named) expect([...ON_STICK, "klaushofrichter/games-service"], `${f} names ${r}`).toContain(r);
    }
  });

  it("the workflow, the prefill and the session give the starter the same three", () => {
    const list = (text: string) => (text.match(/GAME_TABLE_PUBLIC_REPOS[:=] ?"?([^"\n]+)"?/)?.[1] ?? "").trim().split(/\s+/);
    expect(list(read(".github/workflows/local-table-packages.yml"))).toEqual(ON_STICK);
    expect(list(read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session"))).toEqual(ON_STICK);
    expect(read("scripts/iso/prefill.sh")).toContain(`PUBLIC_REPOS="${ON_STICK.join(" ")}"`);
  });

  it("boot with the safety options: no swap, no resume, memory only on a removable USB stick, the medium by its name", () => {
    const line = read("scripts/iso/build-iso.sh").match(/^BOOTAPPEND="([^"]+)"/m)?.[1].split(" ") ?? [];
    for (const o of ["boot=live", "live-media=/dev/disk/by-label/GAMETABLE", "persistence", "persistence-label=persistence", "persistence-media=removable-usb", "persistence-storage=filesystem", "noswap", "noresume", "systemd.swap=0", "systemd.gpt_auto=0", "consoleblank=0"]) {
      expect(line).toContain(o);
    }
    expect(line).not.toContain("toram");
    // live-boot never goes on to mount the computer's disks when the named medium isn't there yet (D-414)
    expect(read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot")).toMatch(/the named medium only, never a scan[\s\S]*return 1[\s\S]*grep -q 'Game Table \(D-414\): the named medium only'/);
    expect(read("scripts/iso/build-iso.sh")).toMatch(/--iso-volume GAMETABLE/);
  });

  it("carry nothing that installs boot loaders, writes firmware variables, mounts disks or sets the clock", () => {
    const packages = files("scripts/iso/config/package-lists").flatMap((f) => read(f).split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
    for (const p of packages) expect(p).not.toMatch(/^(grub|os-prober|efibootmgr|udisks2|gvfs|systemd-timesyncd|ntp|chrony|fake-hwclock|mdadm|lvm2|live-config)/);
    expect(packages).toEqual(expect.arrayContaining(["live-boot", "chromium", "network-manager", "firmware-iwlwifi", "firmware-sof-signed"]));
    const hook = read("scripts/iso/config/hooks/live/0100-game-table.hook.chroot");
    for (const u of ["systemd-timesyncd.service", "hibernate.target", "systemd-hibernate-resume.service", "systemd-boot-random-seed.service", "swap.target", "ldconfig.service"]) expect(hook).toContain(u);
    expect(read("scripts/iso/config/includes.chroot/etc/fstab")).toMatch(/^efivarfs \/sys\/firmware\/efi\/efivars efivarfs ro,/m);
    expect(read("scripts/iso/config/includes.chroot/etc/adjtime")).toMatch(/^UTC$/m);
    expect(read("scripts/iso/config/includes.chroot/etc/systemd/logind.conf.d/50-game-table.conf")).toMatch(/^HandleLidSwitch=ignore$/m);
    expect(read("scripts/iso/config/includes.chroot/etc/polkit-1/rules.d/50-game-table.rules")).toContain('"org.freedesktop.udisks2."');
  });

  it("make the memory partition only on the boot stick, after checks, and keep only /home and the Wi-Fi networks", () => {
    const s = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/make-persistence");
    for (const check of ["/run/live/medium", "/sys/block/$disk/removable", "lsblk -dno TRAN", "CD001", "EFI PART", '"$type" != ee', '"$VOLID"', "free_slot", "MIN_MB"]) expect(s).toContain(check);
    // It writes to one device only, the one found from the live medium: every write goes to "$dev" or its new partition.
    const writes = s.split("\n").filter((l) => /\bof=|mkfs|partx --add/.test(l));
    expect(writes.length).toBe(3);
    for (const w of writes) expect(w).toMatch(/of="\$dev"|"\$part"|"\$dev"/);
    expect(s).toContain("printf '/home union\\n/etc/NetworkManager/system-connections union\\n'");
  });
});

describe("the stick in the installers' workflow (D-416)", () => {
  const wf = read(".github/workflows/local-table-packages.yml");
  const publish = wf.slice(wf.indexOf("\n  publish:"), wf.indexOf("\n  notes:"));
  it("is built and tested with os all or usb-stick, and published only when both succeeded on the packages' commit", () => {
    expect(wf).toMatch(/options: \[all, windows, macos, linux, usb-stick\]/);
    expect(wf).toMatch(/\n  stick:\n    if: \$\{\{ !inputs\.notes_only && \(\(inputs\.os \|\| 'all'\) == 'all' \|\| inputs\.os == 'usb-stick'\) \}\}/);
    expect(wf).toMatch(/\n  stick-test:\n    needs: stick/);
    expect(wf).toContain("sudo python3 scripts/iso/boot-test.py iso/game-table-usb-stick.iso boot-test");
    expect(publish).toMatch(/needs: \[build, test-windows, test-macos, test-linux, stick, stick-test\]/);
    expect(publish).toContain("needs.stick.result == 'success' && needs.stick-test.result == 'success'");
    expect(publish).toContain('if [ "$STICK_SHA" != "$sha" ]');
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

  it("shows a starting page that goes to the board once the table answers", () => {
    const html = startingPage("http://localhost:8080/board/");
    expect(html).toContain("Game Table is starting");
    expect(html).toContain('"http://localhost:8080/health"');
    expect(html).toContain('location.href = "http://localhost:8080/board/"');
    const session = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session");
    expect(session).toContain("http://127.0.0.1:8090/starting");
    expect(session).toMatch(/game-table --kiosk --no-open --repos none/);
  });

  it("answers only its own page: the Host is the page, and a form comes from it", () => {
    expect(allowed({ method: "GET", host: "127.0.0.1:8090" }, 8090)).toBe(true);
    expect(allowed({ method: "GET", host: "evil.example:8090" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: "http://127.0.0.1:8090" }, 8090)).toBe(true);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: "http://localhost:8080" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090" }, 8090)).toBe(false);
  });
});
