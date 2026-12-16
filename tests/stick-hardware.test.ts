// The USB stick on real laptops (D-418): sound at a level that is heard, the volume and brightness keys without a
// desktop, sound and brightness on the computer page, and "About this computer" for finding hardware problems.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain ES module without types (it runs on the stick with the package's Node.js)
import { parseBrightness, parseVolume, wavTone } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs";

const iso = (p: string) => readFileSync(join(import.meta.dirname, "..", "scripts", "iso", p), "utf8");
const lib = (f: string) => iso(`config/includes.chroot/usr/lib/game-table-iso/${f}`);

describe("the stick's sound, keys and hardware (D-418)", () => {
  it("brings the packages: the sound card's controls, a key handler without a desktop, the backlight", () => {
    const list = iso("config/package-lists/game-table.list.chroot").split("\n");
    for (const p of ["alsa-utils", "triggerhappy", "brightnessctl", "pipewire-audio", "firmware-sof-signed"]) expect(list).toContain(p);
    expect(iso("config/hooks/live/0100-game-table.hook.chroot")).toContain("systemctl enable triggerhappy.service");
  });

  it("turns the sound up and unmutes it at the start, the card's own controls first", () => {
    const s = lib("session");
    expect(s).toMatch(/amixer -q -c "\$n" sset "\$ctl" 100% unmute/);
    expect(s).toContain('wpctl set-mute "$sink" 0');
    expect(s).toContain('wpctl set-volume "$sink" 0.9');
    expect(s.indexOf("amixer -q")).toBeLessThan(s.indexOf('wpctl set-volume "$sink" 0.9'));
  });

  it("binds the volume and brightness keys, pressed and held, to the keys script, which sets the user's sound", () => {
    const t = iso("config/includes.chroot/etc/triggerhappy/triggers.d/game-table.conf");
    for (const [key, what] of [["KEY_VOLUMEUP", "volume-up"], ["KEY_VOLUMEDOWN", "volume-down"], ["KEY_BRIGHTNESSUP", "brightness-up"], ["KEY_BRIGHTNESSDOWN", "brightness-down"]]) {
      for (const v of [1, 2]) expect(t).toMatch(new RegExp(`^${key}\\s+${v}\\s+/usr/lib/game-table-iso/keys ${what}$`, "m"));
    }
    expect(t).toMatch(/^KEY_MUTE\s+1\s+\/usr\/lib\/game-table-iso\/keys mute$/m);
    const k = lib("keys");
    expect(k).toContain('runuser -u "$user" -- env XDG_RUNTIME_DIR="/run/user/$uid"');
    expect(k).toContain("wpctl set-volume -l 1.0"); // never above 100 %
    expect(k).toContain("brightnessctl -q -c backlight -n 5% set 10%-"); // the screen only, never dark
    expect(k).not.toMatch(/brightnessctl -q set/);
    // thd runs the commands as root (not "nobody"): no --user in its command line
    const unit = iso("config/includes.chroot/etc/systemd/system/triggerhappy.service.d/game-table.conf");
    expect(unit).toMatch(/^ExecStart=\/usr\/sbin\/thd /m);
    expect(unit).not.toMatch(/--user/);
  });

  it("reads the sound output's volume and the backlight, and makes a test tone", () => {
    expect(parseVolume("Volume: 0.90")).toEqual({ volume: 0.9, muted: false });
    expect(parseVolume("Volume: 0.40 [MUTED]")).toEqual({ volume: 0.4, muted: true });
    expect(parseVolume("")).toBeNull();
    expect(parseBrightness("intel_backlight,backlight,120,47%,255\n")).toEqual({ device: "intel_backlight", percent: 47 });
    expect(parseBrightness("input3::capslock,leds,0,0%,1")).toBeNull(); // a keyboard LED is no screen
    expect(parseBrightness("")).toBeNull();
    const w = wavTone(660, 100, 8000);
    expect(w.subarray(0, 4).toString()).toBe("RIFF");
    expect(w.subarray(8, 12).toString()).toBe("WAVE");
    expect(w.readUInt32LE(24)).toBe(8000);
    expect(w.length).toBe(44 + 800 * 2);
  });

  it("keeps the sound device powered while idle: no WirePlumber suspend, no codec or controller power saving", () => {
    const wp = iso("config/includes.chroot/etc/wireplumber/wireplumber.conf.d/50-game-table-no-suspend.conf");
    expect(wp).toMatch(/node\.name = "~alsa_output\.\*"/);
    expect(wp).toMatch(/session\.suspend-timeout-seconds = 0/);
    expect(iso("config/includes.chroot/etc/modprobe.d/game-table-audio.conf")).toMatch(/^options snd_hda_intel power_save=0 power_save_controller=N$/m);
    const udev = iso("config/includes.chroot/etc/udev/rules.d/91-game-table-audio-power.rules");
    for (const c of ['ATTR{class}=="0x0403*"', 'ATTR{class}=="0x0401*"', 'SUBSYSTEM=="hdaudio"']) expect(udev).toContain(c);
    expect(udev).toMatch(/ATTR\{power\/control\}="on"/);
  });

  it("About this computer reads only (DMI, /proc, /sys, PipeWire) and names what the hardware needs", () => {
    const a = lib("about");
    for (const label of ["Computer:", "Kernel:", "Started with:", "Graphics:", "Sound cards:", "Sound output:", "Speaker controls:", "Backlight:", "Wi-Fi:", "Keyboards:", "Last keys:"]) expect(a).toContain(`echo "${label}`);
    expect(a).not.toMatch(/\bsset\b|set-volume|set-mute|> *\/sys|tee /);
  });
});
