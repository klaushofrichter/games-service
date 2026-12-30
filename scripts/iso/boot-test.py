#!/usr/bin/env python3
"""Boots Game Table's USB stick image in QEMU and proves what it promises (D-414). As root (losetup, mount):

    sudo python3 scripts/iso/boot-test.py game-table-usb-stick.iso OUT_DIR

The virtual PC has an internal disk like a real one: GPT with an ext4 partition holding a marker file, a swap partition
and an EFI system partition. The ext4 partition is flagged "needs journal recovery", so even a read-only mount of it
would write to it (the kernel replays the journal). Its sha256 before and after all starts must be the same: the stick
never mounted, changed or used the computer's disk.

  A  UEFI with Secure Boot on (OVMF with Microsoft's keys), the image on a 4 GB USB stick, no internet: the first
     start makes the memory partition and restarts once; the table answers; a screenshot of the board.
     Then, from outside: the stick has partition "persistence" with persistence.conf and the table's data in it.
  B  The same stick again, with the internet: the table answers; its starter updated the games from GitHub; the
     table's key from start A is still there (the memory works).
     A phone at the table (a request like the join page's, D-420) says its time zone: the stick takes it.
     While it starts, the screen is looked at every few seconds: never white, the felt colour of the starting page
     before the table answers, and the page asked the computer page for the start's progress (D-442).
  D  The same stick again, offline: the time zone from B is kept (the memory), and the hardware clock is still in UTC.
  E  The same stick, its memory partition's file system wiped (a first start switched off half way, D-445): the start
     makes it again and restarts once; the table answers; the memory is there.
  C  Legacy BIOS, the image as a CD (not a USB stick): the table answers; no memory partition is made.
  M  The boot menus (UEFI and legacy BIOS), held open by the arrow-up key: both show Game Table's picture (D-507).
     Nothing is started from them.
Screenshots: OUT_DIR/screen-*.png. Logs: OUT_DIR/*.log.
"""
import datetime
import hashlib
import json
import re
import os
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import zlib

ISO, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
WORK = os.path.join(OUT, "work")
os.makedirs(WORK, exist_ok=True)
PORT = 18080
FAILED = []


def sh(cmd, check=True, **kw):
    print("+", cmd, flush=True)
    r = subprocess.run(cmd, shell=True, text=True, capture_output=True, **kw)
    if check and r.returncode:
        print(r.stdout + r.stderr, flush=True)  # what it said, or nobody knows why it failed
        r.check_returncode()
    return r


def attach(image, options=""):
    """The image as a loop device, once its third partition is there: the kernel and udev take a moment to make them."""
    loop = sh(f"losetup -P {options} --show -f {image}").stdout.strip()
    sh("udevadm settle --timeout=10", check=False)
    for _ in range(50):
        if os.path.exists(f"{loop}p3"):
            break
        time.sleep(0.2)
    return loop


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def expect(ok, what):
    print(("PASS " if ok else "FAIL ") + what, flush=True)
    if not ok:
        FAILED.append(what)


def ppm_to_png(ppm, png):
    data = open(ppm, "rb").read()
    parts, i = [], 0
    while len(parts) < 4:  # P6, width, height, maxval (no comments from QEMU)
        while data[i:i + 1].isspace():
            i += 1
        j = i
        while not data[j:j + 1].isspace():
            j += 1
        parts.append(data[i:j])
        i = j
    i += 1
    w, h = int(parts[1]), int(parts[2])
    px = data[i:i + w * h * 3]
    raw = b"".join(b"\x00" + px[y * w * 3:(y + 1) * w * 3] for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    open(png, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def is_notice(ppm):
    """A notice on the text screen (D-544): almost all black, with the yellow letters of its title."""
    raw = open(ppm, "rb").read()
    w, h = (int(x) for x in raw.split(None, 3)[1:3])
    px = raw[len(raw) - w * h * 3:]
    n = black = yellow = 0
    for k in range(0, len(px) - 2, 3 * 7):
        r, g, b = px[k], px[k + 1], px[k + 2]
        n += 1
        black += r < 12 and g < 12 and b < 12
        yellow += r > 200 and g > 200 and b < 130
    return n > 0 and black / n > 0.9 and yellow / n > 0.0004


def ppm_stats(ppm):
    """How much of a screendump is white, and how much the board's felt (the starting page, D-442): fractions 0..1."""
    data = open(ppm, "rb").read()
    parts, i = [], 0
    while len(parts) < 4:
        while data[i:i + 1].isspace():
            i += 1
        j = i
        while not data[j:j + 1].isspace():
            j += 1
        parts.append(data[i:j])
        i = j
    i += 1
    w, h = int(parts[1]), int(parts[2])
    px = data[i:i + w * h * 3]
    white = felt = n = 0
    for k in range(0, len(px) - 2, 3 * 211):  # a sample of the pixels
        r, g, b = px[k], px[k + 1], px[k + 2]
        n += 1
        white += r > 225 and g > 225 and b > 225
        felt += r < 40 and 15 < g < 70 and 10 < b < 60 and g > r
    return (white / n, felt / n, w, h) if n else (0.0, 0.0, w, h)


def ppm_mark(ppm):
    """How much of a screendump is the boot picture's name and line (D-507): their cream and gold, a fraction 0..1."""
    data = open(ppm, "rb").read()
    w, h = (int(v) for v in data.split(None, 3)[1:3])
    px = data[len(data) - w * h * 3:]
    mark = n = 0
    for k in range(0, len(px) - 2, 3 * 53):
        r, g, b = px[k], px[k + 1], px[k + 2]
        n += 1
        mark += (r > 225 and g > 220 and 190 < b < 240) or (r > 190 and 140 < g < 200 and b < 110)
    return mark / n if n else 0.0


class Vm:
    def __init__(self, name, args):
        self.name = name
        self.mon = os.path.join(WORK, f"{name}.mon")
        cmd = ["qemu-system-x86_64", "-enable-kvm", "-cpu", "host", "-m", "4096", "-smp", "2", "-display", "none", "-vga", "std",
               "-monitor", f"unix:{self.mon},server=on,wait=off", "-serial", f"file:{os.path.join(OUT, name + '-serial.log')}", *args]
        print("+", " ".join(cmd), flush=True)
        self.proc = subprocess.Popen(cmd)
        self.t0 = time.time()
        self.notice, self.notices = 0, 0  # when a notice was seen on the text screen (D-544), and how many
        time.sleep(2)

    def monitor(self, command):
        s = socket.socket(socket.AF_UNIX)
        s.connect(self.mon)
        s.settimeout(10)
        s.recv(4096)
        s.sendall((command + "\n").encode())
        time.sleep(1)
        got = b""
        try:
            got = s.recv(65536)
        except socket.timeout:
            pass
        s.close()
        return got.decode(errors="replace")

    def rtc(self):
        """The virtual PC's hardware clock (QEMU's mc146818 RTC), as a UTC datetime, or None."""
        text = self.monitor("qom-get /machine rtc-time")
        f = {k: int(v) for k, v in re.findall(r'"?(tm_\w+)"?\s*[:=]\s*(-?\d+)', text)}
        try:
            return datetime.datetime(f["tm_year"] + 1900, f["tm_mon"] + 1, f["tm_mday"], f["tm_hour"], f["tm_min"], f["tm_sec"], tzinfo=datetime.timezone.utc)
        except KeyError:
            print(f"no RTC from the monitor: {text!r}", flush=True)
            return None

    def power_off_and_read_rtc(self):
        """With -no-shutdown: the guest powers off (and may write its RTC on the way); then QEMU's RTC is read."""
        self.monitor("system_powerdown")
        for _ in range(90):
            if "shutdown" in self.monitor("info status"):
                break
            time.sleep(2)
        clock = self.rtc()
        self.monitor("quit")
        self.proc.wait(timeout=30)
        return clock

    def screenshot(self, label):
        ppm = os.path.join(WORK, f"{label}.ppm")
        try:
            self.monitor(f"screendump {ppm}")
            time.sleep(2)
            ppm_to_png(ppm, os.path.join(OUT, f"screen-{label}.png"))
            print(f"screenshot screen-{label}.png", flush=True)
        except Exception as e:  # a picture is a help, not a check
            print(f"no screenshot {label}: {e}", flush=True)

    def frame(self, label):
        """A screendump now: (seconds since power on, white fraction, felt fraction), the PPM kept as label.ppm."""
        ppm = os.path.join(WORK, f"{label}.ppm")
        try:
            os.path.exists(ppm) and os.remove(ppm)
            self.monitor(f"screendump {ppm}")
            for _ in range(10):
                if os.path.exists(ppm) and os.path.getsize(ppm) > 0:
                    break
                time.sleep(0.2)
            white, felt, w, h = ppm_stats(ppm)
            if not self.notice and is_notice(ppm):
                self.notice = time.time() - self.t0
                ppm_to_png(ppm, os.path.join(WORK, f"{self.name}-notice{self.notices}.png"))
                self.notices += 1
            return (time.time() - self.t0, white, felt, w, h, ppm)
        except Exception as e:  # no display yet (firmware), or the dump not finished
            print(f"no frame {label}: {e}", flush=True)
            return None

    def wait_table(self, minutes, frames=None):
        """Until the table answers /health. With a list for `frames`, the screen is looked at every few seconds (D-442)."""
        end = time.time() + minutes * 60
        n = 0
        while time.time() < end and self.proc.poll() is None:
            if frames is not None:
                f = self.frame(f"{self.name}-frame-{len(frames)}")
                if f:
                    # Only the first felt frame and the last one are kept as files (a slow start takes many).
                    if frames and frames[-1][2] <= 0.5 or len([x for x in frames if x[2] > 0.5]) > 1:
                        frames[-1][5] and os.path.exists(frames[-1][5]) and os.remove(frames[-1][5])
                    frames.append(f)
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2) as r:
                        if r.status == 200 and '"ok"' in r.read().decode():
                            print(f"{self.name}: the table answers after {time.time() - self.t0:.0f} s from power on", flush=True)
                            return True
                except Exception:
                    pass
                time.sleep(1)
                continue
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=5) as r:
                    body = r.read().decode()
                    if r.status == 200 and '"ok"' in body:
                        print(f"{self.name}: the table answers after {time.time() - self.t0:.0f} s from power on: {body}", flush=True)
                        return True
            except Exception:
                pass
            time.sleep(10)
            n += 1
            if n % 12 == 0:
                self.screenshot(f"{self.name}-waiting-{n // 6}min")
        return False

    def board_page(self):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=10) as r:
                return r.status, r.read().decode(errors="replace")
        except Exception as e:
            return 0, str(e)

    def serial_log(self):
        try:
            text = open(os.path.join(OUT, self.name + "-serial.log"), errors="replace").read()
        except OSError:
            return ""
        lines = [l for l in text.splitlines() if "game-table" in l]
        print(f"{self.name}: serial lines from the stick:\n  " + "\n  ".join(lines), flush=True)
        return text

    def power_off(self, look=False):
        """The power button. `look`: also whether the notice for the end is on the screen on the way (D-544)."""
        self.monitor("system_powerdown")
        self.notice = 0
        while look and self.proc.poll() is None and not self.notice and time.time() - self.t0 < 7200:
            self.frame(f"{self.name}-off")
            time.sleep(0.3)
        try:
            self.proc.wait(timeout=180)
            return True
        except subprocess.TimeoutExpired:
            self.monitor("quit")
            self.proc.wait(timeout=30)
            return False


# --- The PC's internal disk -------------------------------------------------------------------------------------
internal = os.path.join(WORK, "internal-disk.img")
sh(f"rm -f {internal} && truncate -s 1G {internal}")
sh(f"printf 'label: gpt\\nsize=600MiB, type=L, name=data\\nsize=200MiB, type=S, name=swap\\ntype=U, name=esp\\n' | sfdisk -q {internal}")
loop = attach(internal)
sh(f"mkfs.ext4 -q -L pc-data {loop}p1 && mkswap -L pc-swap {loop}p2 && mkfs.vfat -n PCESP {loop}p3")
sh(f"mkdir -p {WORK}/m && mount {loop}p1 {WORK}/m && echo the-pc-owners-file > {WORK}/m/marker.txt && umount {WORK}/m")
sh(f"debugfs -w -R 'feature needs_recovery' {loop}p1")  # any mount now writes: the journal is "recovered"
sh(f"losetup -d {loop}")
before = sha(internal)
print("internal disk sha256 before:", before, flush=True)
DISK = ["-drive", f"if=none,id=pc,format=raw,file={internal}", "-device", "ahci,id=ahci", "-device", "ide-hd,drive=pc,bus=ahci.0"]

# --- The stick ----------------------------------------------------------------------------------------------------
stick = os.path.join(WORK, "stick.img")
shutil.copyfile(ISO, stick)
sh(f"truncate -s 4G {stick}")
STICK = ["-device", "qemu-xhci,id=xhci", "-drive", f"if=none,id=stick,format=raw,file={stick}", "-device", "usb-storage,bus=xhci.0,drive=stick,removable=on,bootindex=0"]

vars_fd = os.path.join(WORK, "OVMF_VARS.fd")
shutil.copyfile("/usr/share/OVMF/OVMF_VARS_4M.ms.fd", vars_fd)
UEFI_SB = ["-machine", "q35,smm=on,accel=kvm", "-global", "driver=cfi.pflash01,property=secure,value=on",
           "-drive", "if=pflash,format=raw,unit=0,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.secboot.fd",
           "-drive", f"if=pflash,format=raw,unit=1,file={vars_fd}"]
OFFLINE = ["-netdev", f"user,id=n0,restrict=on,hostfwd=tcp:127.0.0.1:{PORT}-:8080", "-device", "e1000,netdev=n0"]
ONLINE = ["-netdev", f"user,id=n0,hostfwd=tcp:127.0.0.1:{PORT}-:8080", "-device", "e1000,netdev=n0"]


def stick_files(label):
    """The stick's memory partition, read-only from outside: its files, copied to OUT."""
    loop = attach(stick, "-r")
    try:
        table = sh(f"sfdisk -d {loop}", check=False).stdout
        print(table, flush=True)
        labels = sh(f"blkid -o export {loop}p3", check=False).stdout
        if "LABEL=persistence" not in labels:
            return None
        m = os.path.join(WORK, "p")
        os.makedirs(m, exist_ok=True)
        sh(f"mount -o ro,noload {loop}p3 {m}")
        try:
            got = {}
            for rel in ["persistence.conf", "game-table-persistence.log", "home/rw/table/.local/share/game-table/data/table-key",
                        "home/rw/table/.local/share/game-table-iso/starter.log", "home/rw/table/.local/share/game-table-iso/session.log",
                        "home/rw/table/.local/share/game-table-iso/computer-page.log", "home/rw/table/.local/share/game-table-iso/keys.log",
                        "home/rw/table/.local/share/game-table-iso/diagnostics/latest.txt", "home/rw/table/.local/share/game-table/kiosk-browser/Local State"]:
                p = os.path.join(m, rel)
                if os.path.exists(p):
                    got[rel] = open(p, errors="replace").read()
                    shutil.copyfile(p, os.path.join(OUT, f"{label}-{os.path.basename(rel)}"))
            got["_tree"] = sh(f"cd {m} && find . -maxdepth 4 | head -40").stdout
            print(got["_tree"], flush=True)
            # The stages of the last start, from the session's and the starter's own logs (uptime in seconds).
            last = lambda text: text[text.rfind("=== "):] if "=== " in text else text
            sess = last(got.get("home/rw/table/.local/share/game-table-iso/session.log", ""))
            print(f"{label}: stages of the last start (seconds since power on of that start):", flush=True)
            for line in sess.splitlines():
                if "---" in line or "analyze:" in line or "===" in line:
                    print("  " + line, flush=True)
            start = got.get("home/rw/table/.local/share/game-table-iso/starter.log", "")
            start = start[start.rfind("Setting up") if "Setting up" in start else 0:]
            for line in start.splitlines()[-60:]:
                if any(k in line for k in ("(production):", "Games from", "could not", "[table-host] games", "on this computer", "board:")):
                    print("  starter " + line, flush=True)
            return got
        finally:
            sh(f"umount {m}")
    finally:
        sh(f"losetup -d {loop}")


# --- A: UEFI, Secure Boot, stick, offline -------------------------------------------------------------------------
vm = Vm("A-uefi-secureboot-offline", [*UEFI_SB, *STICK, *DISK, *OFFLINE])
up = vm.wait_table(15, [])
expect(up, "A: the table answers on /health (UEFI, Secure Boot on, offline, after the first start's restart)")
if up:
    code, html = vm.board_page()
    expect(code == 200, f"A: / answers ({code})")
    time.sleep(40)  # the kiosk browser draws the board
vm.screenshot("A-board")
expect(vm.notice, "A: the first start shows on the screen that it prepares the stick and restarts (D-544)")
expect(vm.power_off(look=True), "A: powers off cleanly (power button)")
expect(vm.notice, "A: the end says on the screen that the stick is still being written to (D-544)")
vm.serial_log()
a = stick_files("A")
expect(a is not None, "A: the stick has its memory partition (label persistence)")
if a:
    expect(a.get("persistence.conf", "").split() == ["/home", "union", "/etc/NetworkManager/system-connections", "union", "/var/log/journal", "union"], "A: persistence.conf keeps /home, the Wi-Fi networks and the system's journal")
    expect("home/rw/table/.local/share/game-table/data/table-key" in a, "A: the table's data is on the memory partition")
    print(a.get("game-table-persistence.log", ""), flush=True)

# --- B: the same stick, with the internet, the hardware clock 6 hours behind (D-417) --------------------------------
# A Windows PC in US Central keeps its RTC in local time: read as UTC, the stick's clock starts 6 hours behind, and
# certificates look not yet valid. The stick must set its system clock from the network, never the RTC. A made-up
# game key (no real key) is saved on the stick, so the start asks the service: a refusal, not a TLS error.
FAKE_KEY = "gtk_" + "QemuCheckOnlyNotARealKey000000000000000000x"
loop = attach(stick)
m = os.path.join(WORK, "p")
os.makedirs(m, exist_ok=True)
sh(f"mount {loop}p3 {m}")
home_dir = os.path.join(m, "home/rw/table/.local/share/game-table")
st = os.stat(os.path.join(m, "home/rw/table"))
with open(os.path.join(home_dir, "game-key"), "w") as f:
    f.write(FAKE_KEY + "\n")
os.chown(os.path.join(home_dir, "game-key"), st.st_uid, st.st_gid)
os.chmod(os.path.join(home_dir, "game-key"), 0o600)
sh(f"umount {m} && losetup -d {loop}")
BEHIND = datetime.timedelta(hours=6)
rtc_base = datetime.datetime.now(datetime.timezone.utc) - BEHIND
# A sound card (Intel HD Audio, no output on the runner), so the board has a sound output and the keys can turn it.
SOUND = ["-audiodev", "none,id=snd0", "-device", "intel-hda", "-device", "hda-output,audiodev=snd0"]
vm = Vm("B-uefi-secureboot-online", [*UEFI_SB, *STICK, *DISK, *ONLINE, *SOUND, "-rtc", f"base={rtc_base.strftime('%Y-%m-%dT%H:%M:%S')},clock=host", "-no-shutdown"])
frames = []
up = vm.wait_table(10, frames)
expect(up, "B: the table answers on /health (with the internet, the hardware clock 6 hours behind)")
# The screen while the stick starts (D-442): never white, and the board's felt colour (X's background, then the
# starting page) before the table answers. The frames as pictures: the first felt one and the last one.
for t, white, felt, w, h, _ in frames:
    print(f"B: frame at {t:5.1f} s ({w}x{h}): white {white:.2f}, felt {felt:.2f}", flush=True)
expect(bool(frames), "B: the screen could be looked at while the stick starts")
expect(all(white < 0.5 for _, white, *_ in frames), "B: the screen is never white while the stick starts (D-442)")
felt_frames = [f for f in frames if f[2] > 0.5]
expect(bool(felt_frames), "B: the screen shows the felt colour (the starting page) before the table answers (D-442)")
for label, f in (("B-starting", felt_frames[0] if felt_frames else None), ("B-starting-last", frames[-1] if frames else None)):
    if f:
        ppm_to_png(f[5], os.path.join(OUT, f"screen-{label}.png"))
t_up = datetime.datetime.now(datetime.timezone.utc)
PHONE_ZONE = "America/Chicago"
if up:
    # A phone at the table opens the join page (D-420): its time zone is the only thing it says. From QEMU's network
    # (10.0.2.2, a private address, like a phone on the Wi-Fi), with the current join code (the table's key from A).
    key = ((a or {}).get("home/rw/table/.local/share/game-table/data/table-key") or "").strip()
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/v1/join", headers={"x-table-key": key})
        token = json.loads(urllib.request.urlopen(req, timeout=10).read())["token"]
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/j/{token}/seat?opened=1&tz={urllib.parse.quote(PHONE_ZONE, safe='')}", timeout=10) as r:
            expect(r.status == 200, "B: a phone's look at the join page, with its time zone, is answered")
    except Exception as e:
        expect(False, f"B: a phone's look at the join page ({e})")
    time.sleep(40)
    # The laptop's keys (D-418): volume down twice, mute, unmute (the keyboard's media keys, as a laptop's Fn keys send them).
    for k in ["volumedown", "volumedown", "audiomute", "audiomute"]:
        vm.monitor(f"sendkey {k}")
        time.sleep(1.5)
    time.sleep(3)
vm.screenshot("B-board")
rtc_after = vm.power_off_and_read_rtc()
now = datetime.datetime.now(datetime.timezone.utc)
if rtc_after:
    behind = now - rtc_after
    print(f"B: QEMU's RTC after the start: {rtc_after.isoformat()} ({behind} behind the real time)", flush=True)
    expect(abs(behind - BEHIND) < datetime.timedelta(minutes=3), "B: the hardware clock was never written (still 6 hours behind after power off)")
else:
    expect(False, "B: QEMU's RTC could be read after power off")
vm.serial_log()
b = stick_files("B")
if b and a:
    expect(b.get("home/rw/table/.local/share/game-table/data/table-key") == a.get("home/rw/table/.local/share/game-table/data/table-key"), "B: the table's key from start A is kept (memory between starts)")
    log = b.get("home/rw/table/.local/share/game-table-iso/starter.log", "")
    for repo in ["extra-games", "minor-games", "synth-game", "ge150pro-game", "smartbox-game"]:
        expect(f"klaushofrichter/{repo} (production):" in log, f"B: {repo} updated from GitHub at the start")
    expect("could not be downloaded" not in log, "B: no repository failed to update")
    expect("kiosk-browser/Local State" in " ".join(b), "B: what the browser keeps is on the stick after the end (D-546)")
    expect("browser: works in the computer's memory" in b.get("home/rw/table/.local/share/game-table-iso/session.log", ""), "B: the browser works in the computer's memory (D-546)")
    # The start's diagnostics (D-540): on the memory partition, with the last snapshot written at shutdown.
    diag = b.get("home/rw/table/.local/share/game-table-iso/diagnostics/latest.txt", "")
    print("  diagnostics: " + diag.splitlines()[0] if diag else "  no diagnostics", flush=True)
    expect("Game Table USB stick diagnostics" in diag and "## the display manager" in diag and "port 8080:" in diag, "B: the start's diagnostics are on the memory partition (D-540)")
    # The clock (D-417): set from the network, the RTC left alone.
    sess = b.get("home/rw/table/.local/share/game-table-iso/session.log", "")
    sess = sess[sess.rfind("=== "):]
    # The cover over the browser (D-467): on the screen, and gone because the page was drawn, not by its time limit.
    print("  " + "\n  ".join(line for line in sess.splitlines() if "cover:" in line), flush=True)
    expect("cover: on the screen" in sess and "(the starting page is drawn)" in sess, "B: the cover went when the starting page was drawn (D-467)")
    said = re.findall(r"clock: date -u: (\S+)", sess)
    if said:
        t = datetime.datetime.fromisoformat(said[-1].replace("Z", "+00:00"))
        print(f"B: the stick's clock said {said[-1]} about a minute after the table answered at {t_up.isoformat()}", flush=True)
        expect(abs(t - t_up) < datetime.timedelta(minutes=5), "B: the stick's system clock was set from the network (6 hours corrected)")
    else:
        expect(False, "B: the session logged the clock")
    expect(re.search(r"clock-sync: (synced|set)", sess) is not None, "B: clock-sync says the clock is synced (NTP) or set (HTTP Date)")
    expect("System clock synchronized: no" in sess, "B: the kernel's clock is not marked synchronised (so the kernel never writes the RTC)")
    expect("did not accept the game key gtk_QemuC" in log, "B: the saved made-up key got the service's refusal")
    expect("CERT_NOT_YET_VALID" not in log and "clock seems wrong" not in log, "B: no certificate time error (the clock was right before the starter asked)")
    for line in sess.splitlines():
        if "clock:" in line or "the clock" in line:
            print("  " + line, flush=True)
    # Sound and keys (D-418): the output at 90 % at the start, the keys turn it, "About this computer" knows the machine.
    start = re.findall(r"--- sound: Volume: ([\d.]+)(\s*\[MUTED\])?", sess)
    expect(bool(start) and float(start[-1][0]) >= 0.9 and not start[-1][1], "B: the board's sound output starts at 90 % or more, unmuted")
    keys = b.get("home/rw/table/.local/share/game-table-iso/keys.log", "")
    print("B: keys.log:\n  " + "\n  ".join(keys.splitlines()[-6:]), flush=True)
    downs = [float(v) for v in re.findall(r"volume-down: sound Volume: ([\d.]+)", keys)]
    expect(bool(start) and len(downs) >= 2 and abs(downs[-2] - (float(start[-1][0]) - 0.05)) < 0.001 and abs(downs[-1] - (downs[-2] - 0.05)) < 0.001, "B: the volume-down key turns the sound down by 5 % each press")
    mutes = re.findall(r"mute: sound Volume: [\d.]+( \[MUTED\])?", keys)
    expect(len(mutes) >= 2 and mutes[-2] == " [MUTED]" and mutes[-1] == "", "B: the mute key mutes, and again unmutes")
    expect(re.search(r"about: Computer: QEMU", sess) is not None, "B: About this computer names the machine (DMI)")
    for line in sess.splitlines():
        if "about:" in line or "--- sound" in line:
            print("  " + line, flush=True)
    page = b.get("home/rw/table/.local/share/game-table-iso/computer-page.log", "")
    expect("starting page: on the screen" in page, "B: the starting page was on the screen and asked for the start's progress (D-442)")
    expect("QR codes for the phone's game key page: ok" in page, "B: the computer page runs, with QR codes for the phone's game key page (D-417)")
    # The time zone (D-420): the phone's taken, the system's set (the session's timedatectl), the RTC untouched (above).
    expect(f"time zone: {PHONE_ZONE}, from a phone at the table" in page, "B: the stick took the first phone's time zone")
    for line in page.splitlines():
        if "time zone" in line:
            print("  page: " + line, flush=True)

# --- D: the same stick again, offline: the time zone kept, the hardware clock in UTC (D-420) -------------------------
vm = Vm("D-uefi-secureboot-offline-again", [*UEFI_SB, *STICK, *DISK, *OFFLINE, "-no-shutdown"])
up = vm.wait_table(10)
expect(up, "D: the table answers on /health (the stick's third start)")
if up:
    time.sleep(45)  # the session logs the clock (timedatectl) 20 s after the table answers
vm.screenshot("D-board")
rtc_d = vm.power_off_and_read_rtc()
now = datetime.datetime.now(datetime.timezone.utc)
if rtc_d:
    print(f"D: QEMU's RTC after the start: {rtc_d.isoformat()} ({now - rtc_d} behind the real time)", flush=True)
    expect(abs(now - rtc_d) < datetime.timedelta(minutes=3), "D: the hardware clock is still in UTC after a start in America/Chicago (never written)")
else:
    expect(False, "D: QEMU's RTC could be read after power off")
vm.serial_log()
d = stick_files("D")
if d:
    sess = d.get("home/rw/table/.local/share/game-table-iso/session.log", "")
    sess = sess[sess.rfind("=== "):]
    expect(re.search(r"--- time zone: America/Chicago \(\{\"timeZone\":\"America/Chicago\",\"source\":\"phone\"", sess) is not None, "D: the phone's time zone is kept on the stick and set at the start, before the browser")
    expect(re.search(r"clock: +Time zone: America/Chicago", sess) is not None, "D: the system's time zone is the phone's (timedatectl)")
    expect(re.search(r"clock: +RTC in local TZ: no", sess) is not None, "D: the hardware clock stays in UTC (timedatectl: RTC in local TZ: no)")
    for line in sess.splitlines():
        if "time zone" in line.lower():
            print("  " + line, flush=True)
else:
    expect(False, "D: the stick's memory partition could be read")

# --- E: the same stick, its memory lost half way (D-445) -----------------------------------------------------------
# A first start switched off while the memory partition was being made: the partition entry is there, its file system
# not. The next start makes it again, and restarts once; then the table answers and the memory is there.
loop = attach(stick)
try:
    sh(f"wipefs -a {loop}p3")
    sh(f"dd if=/dev/zero of={loop}p3 bs=1M count=16 conv=fsync status=none")
finally:
    sh(f"losetup -d {loop}")
vm = Vm("E-memory-cut-short", [*UEFI_SB, *STICK, *DISK, *OFFLINE])
up = vm.wait_table(15)
expect(up, "E: the table answers after a start that remakes a memory partition cut short")
vm.power_off()
e = stick_files("E")
expect(e is not None and "/var/log/journal" in e.get("persistence.conf", ""), "E: the memory partition was made again, with persistence.conf (D-445)")
expect("cut short" in vm.serial_log(), "E: the memory script says it remade a partition cut short")
expect(e is not None and "home/rw/table/.local/share/game-table/data/table-key" in e, "E: the table's data is on the remade memory partition")

# --- C: legacy BIOS, the image as a CD ------------------------------------------------------------------------------
vm = Vm("C-bios-cd-offline", ["-machine", "pc,accel=kvm", "-cdrom", ISO, "-boot", "d", *DISK, *OFFLINE])
up = vm.wait_table(10)
expect(up, "C: the table answers on /health (legacy BIOS, from a CD: no memory partition)")
if up:
    time.sleep(40)
vm.screenshot("C-board")
vm.power_off()
expect("no memory partition" in vm.serial_log(), "C: from a CD, the memory script refuses (it writes only to a USB stick)")

# --- M: the boot menus' picture ------------------------------------------------------------------------------------
def menu_picture(name, args):
    """Holds a boot menu open (arrow up: the first entry stays chosen, the countdown stops) and looks for Game Table's
    picture on it: its name's cream and its line's gold on a glow of felt. Nothing is started; the VM is ended."""
    vm = Vm(name, args)
    seen = held = False
    shots = []
    try:
        for _ in range(40):
            vm.monitor("sendkey up")
            f = vm.frame(f"{name}-frame-{len(shots)}")
            if not f:
                continue
            mark = ppm_mark(f[5])
            menu = mark > 0.008 and 0.08 < f[2] < 0.5
            print(f"{name}: at {f[0]:5.1f} s ({f[3]}x{f[4]}): felt {f[2]:.2f}, name and line {mark:.3f}{', the picture' if menu else ''}", flush=True)
            if menu:
                seen = True
                shots.append(f)
                if len(shots) == 5:  # some 12 s on the menu, whose countdown is 3 s: it is held
                    held = True
                    break
            elif seen:
                break  # it went on to start: the key came too late for the countdown
    finally:
        vm.monitor("quit")
        try:
            vm.proc.wait(timeout=30)
        except subprocess.TimeoutExpired:
            vm.proc.kill()
    # The menu when first seen and when last seen (held: with its lines, the countdown stopped).
    for label, f in (("first", shots[0] if shots else None), ("last", shots[-1] if len(shots) > 1 else None)):
        if f:
            ppm_to_png(f[5], os.path.join(OUT, f"screen-{name}-{label}.png"))
    print(f"{name}: the menu was {'held open' if held else 'not held open'} ({len(shots)} looks at it)", flush=True)
    return seen


menu_vars = os.path.join(WORK, "OVMF_VARS_menu.fd")
shutil.copyfile("/usr/share/OVMF/OVMF_VARS_4M.ms.fd", menu_vars)
# The stick as it is now, never written (snapshot=on); no internal disk: nothing is started from the menu.
expect(menu_picture("M-uefi-menu", ["-machine", "q35,smm=on,accel=kvm", "-global", "driver=cfi.pflash01,property=secure,value=on",
                                    "-drive", "if=pflash,format=raw,unit=0,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.secboot.fd",
                                    "-drive", f"if=pflash,format=raw,unit=1,file={menu_vars}",
                                    "-device", "qemu-xhci,id=xhci", "-drive", f"if=none,id=stick,format=raw,file={stick},snapshot=on",
                                    "-device", "usb-storage,bus=xhci.0,drive=stick,removable=on,bootindex=0", "-net", "none"]),
       "M: the UEFI boot menu shows Game Table's picture (D-507)")
expect(menu_picture("M-bios-menu", ["-machine", "pc,accel=kvm", "-cdrom", ISO, "-boot", "d", "-net", "none"]),
       "M: the legacy BIOS boot menu shows Game Table's picture (D-507)")

after = sha(internal)
print("internal disk sha256 after: ", after, flush=True)
expect(after == before, "the PC's internal disk is byte for byte unchanged after all starts")
open(os.path.join(OUT, "internal-disk.sha256"), "w").write(f"before {before}\nafter  {after}\n")
shutil.rmtree(WORK, ignore_errors=True)
print("\nFAILED:\n  " + "\n  ".join(FAILED) if FAILED else "\nALL PASSED", flush=True)
sys.exit(1 if FAILED else 0)
