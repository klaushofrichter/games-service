// The USB stick's clock (D-417): the system clock follows the network (measured with chronyd -Q; once the HTTP Date header where NTP
// is blocked), the computer's hardware clock is never written, and a certificate time error says the clock is wrong.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLOCK_ERRORS, clockWrong } from "../scripts/package/game-keys.ts";
// @ts-expect-error: plain ES modules without types (they run on the stick with the package's Node.js)
import { clockError, clockSet, waitForClock } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/game-key-page.mjs";
// @ts-expect-error: as above
import { pick } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/http-date.mjs";

const iso = (p: string) => readFileSync(join(import.meta.dirname, "..", "scripts", "iso", p), "utf8");

describe("the stick's clock (D-417)", () => {
  it("measures the clock against well-known servers, steps it with date, and never lets the kernel write the RTC", () => {
    const conf = iso("config/includes.chroot/etc/chrony/chrony.conf").split("\n").filter((l) => l && !l.startsWith("#"));
    expect(conf).toContain("pool 2.debian.pool.ntp.org iburst");
    expect(conf).toContain("server time.cloudflare.com iburst nts");
    expect(conf.some((l) => /^(rtcsync|rtcfile|rtcautotrim|hwclockfile)/.test(l))).toBe(false);
    const hook = iso("config/hooks/live/0100-game-table.hook.chroot");
    // no chrony daemon: running, it marks the kernel's clock synchronised, and the kernel then writes the RTC
    expect(hook).toContain("systemctl mask chrony.service chronyd.service chrony-wait.service");
    expect(hook).toContain("systemctl enable game-table-clock.service");
    expect(hook).toContain("systemd-timesyncd.service"); // masked: it would mark the clock synchronised
    expect(iso("config/package-lists/game-table.list.chroot").split("\n")).toContain("chrony");
    const sync = iso("config/includes.chroot/usr/lib/game-table-iso/clock-sync");
    expect(sync.split("\n").filter((l) => !l.startsWith("#")).join("\n")).not.toMatch(/hwclock|systohc/);
    expect(sync).toContain("chronyd -Q");
    expect(sync).toMatch(/date -u -s "@\$\(awk/);
    // the starter waits for the clock before it asks GitHub, when online
    expect(iso("config/includes.chroot/usr/lib/game-table-iso/session")).toMatch(/grep -qE '\^\(synced\|set\)' \/run\/game-table-clock/);
  });

  it("takes the HTTP Date only when it makes sense: after the image was built, two answers within 2 minutes", () => {
    const built = Date.parse("2026-12-16T00:00:00Z");
    const now = Date.parse("2026-12-16T18:00:00Z");
    expect(pick([now, now + 30_000], built)).toBe(now + 30_000);
    expect(pick([now, null], built)).toBe(now);
    expect(pick([now, now + 600_000], built)).toBeNull(); // they disagree
    expect(pick([Date.parse("2020-01-01T00:00:00Z")], built)).toBeNull(); // before the image
    expect(pick([null, null], built)).toBeNull();
  });

  it("waits for the clock only while it is online and not yet set", async () => {
    const dir = mkdtempSync(join(tmpdir(), "clock-"));
    const file = join(dir, "state");
    const naps: number[] = [];
    const sleep = async (t: number) => void naps.push(t);
    writeFileSync(file, "offline (the clock is the hardware clock read as UTC: x)\n");
    expect(await waitForClock(5000, { file, sleep })).toMatch(/^offline/);
    expect(naps).toEqual([]);
    writeFileSync(file, "waiting (online; NTP hasn't answered yet; the clock: x)\n");
    await waitForClock(2000, { file, sleep });
    expect(naps.length).toBe(4); // bounded
    writeFileSync(file, "synced (NTP) 1.2.3.4\n");
    expect(clockSet(await waitForClock(5000, { file, sleep }))).toBe(true);
    expect(await waitForClock(1000, { file: join(dir, "none"), sleep })).toBe(""); // not on the stick
  });

  it("says a certificate time error is this computer's clock, for every table and on the stick's page", () => {
    expect(CLOCK_ERRORS).toEqual(["CERT_NOT_YET_VALID", "CERT_HAS_EXPIRED"]);
    const said = clockWrong("CERT_NOT_YET_VALID", new Date("2026-12-16T06:00:00Z"));
    expect(said).toBe("this computer's clock seems wrong (it says 2026-12-16T06:00:00Z UTC), so the service's certificate looks not yet valid (CERT_NOT_YET_VALID); set the clock, or let it set itself from the internet, and try again");
    expect(clockError(`The Game Table service (https://games.skylar.technology) can't be reached: ${said}.`)).toBe(true);
    expect(clockError("can't be reached: no answer (CERT_NOT_YET_VALID)")).toBe(true);
    expect(clockError("can't be reached: no answer (ENOTFOUND)")).toBe(false);
  });
});
