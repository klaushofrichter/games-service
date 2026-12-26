"""Check of the cover over the USB stick's browser at the start (D-467), on a screen of its own (Xvfb):

  - the cover is felt-coloured, on top, and stays on top of a browser window that opens after it;
  - it goes when the starting page, under it, has said that it is drawn, and the starting page is what is seen then;
  - no moment is white on the way;
  - without a word from the page it goes by itself.

The computer page on port 8249. Needs Xvfb; without it the check is skipped, except in CI.
  python3 scripts/e2e/stick_cover.py out/
"""
import os, shutil, subprocess, sys, tempfile, time
from PIL import ImageGrab
from playwright.sync_api import sync_playwright
from common import wait_http

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ISO = os.path.join(ROOT, "scripts/iso/config/includes.chroot/usr/lib/game-table-iso")
PORT, FELT = 8249, (10, 29, 25)
if not shutil.which("Xvfb"):
    assert not os.environ.get("CI"), "Xvfb is missing"
    print("SKIP stick_cover (no Xvfb)")
    sys.exit(0)

work = tempfile.mkdtemp(prefix="stick-cover-")
drawn, log = os.path.join(work, "drawn"), open(os.path.join(OUT, "stick-cover.log"), "w")
r, w = os.pipe()
procs = [subprocess.Popen(["Xvfb", "-displayfd", str(w), "-screen", "0", "1280x800x24"], pass_fds=[w], stderr=subprocess.DEVNULL)]
os.close(w)
display = ":" + os.read(r, 16).decode().strip()
env = {**os.environ, "DISPLAY": display}


def look():
    """The share of white and of felt pixels on the screen, and the picture."""
    im = ImageGrab.grab(xdisplay=display).convert("RGB")
    raw = im.resize((160, 100), 0).tobytes()
    px = [tuple(raw[i:i + 3]) for i in range(0, len(raw), 3)]
    return sum(min(p) > 230 for p in px) / len(px), px.count(FELT) / len(px), im


def cover(*args):
    p = subprocess.Popen(["node", os.path.join(ISO, "cover.mjs"), *args], env=env, stdout=log, stderr=log)
    procs.append(p)
    end = time.time() + 10
    while look()[1] < 0.98:
        assert time.time() < end and p.poll() is None, "the cover is not on the screen"
        time.sleep(0.05)
    return p


try:
    # Nobody says that anything is drawn: it goes by itself.
    p = cover("--until", drawn, "--limit", "1500")
    assert p.wait(10) == 0
    assert look()[1] < 0.02, "the cover stayed"

    script = f"""
    import {{ start }} from {repr('file://' + os.path.join(ISO, 'computer-page.mjs'))};
    start({PORT}, "http://127.0.0.1:8250/board/", {{ zones: {{ restore: async () => {{}}, state: async () => ({{}}), report: async () => {{}} }}, drawn: {repr(drawn)}, env: {{}}, phonePort: 8251 }});
    """
    procs.append(subprocess.Popen(["node", "--input-type=module", "-e", script], cwd=ROOT, stdout=log, stderr=log))
    wait_http(f"http://127.0.0.1:{PORT}/boot-status.json")
    p = cover("--until", drawn)
    with sync_playwright() as pw:
        chrome = os.environ.get("E2E_CHROME") or pw.chromium.executable_path
    url = "file://" + os.path.join(ISO, "starting.html") + f"?status=http://127.0.0.1:{PORT}/boot-status.json&board=http://127.0.0.1:8250/board/&longest=20000"
    # The session's browser: its window opens over the cover, and the cover comes to the top again.
    procs.append(subprocess.Popen([chrome, "--no-sandbox", "--kiosk", "--window-position=0,0", "--window-size=1280,800", f"--user-data-dir={work}/profile", "--no-first-run", "--password-store=basic", "--force-dark-mode", "--disable-backgrounding-occluded-windows", url], env=env, stdout=log, stderr=log))
    t0, frames, gone = time.time(), [], None
    while time.time() - t0 < 60 and not (gone and time.time() - gone > 1.5):
        white, felt, im = look()
        frames.append((time.time() - t0, white, felt))
        if gone is None and p.poll() is not None:
            gone = time.time()
    for t, white, felt in [f for f in frames if f[1] > 0.05][:20]:
        print(f"at {t:.2f} s: white {white:.2f}, felt {felt:.2f}")
    im.save(os.path.join(OUT, "stick-cover-after.png"))
    assert gone, "the cover never went"
    assert os.path.exists(drawn), "the page never said that it is drawn"
    assert max(f[1] for f in frames) < 0.3, "the screen was white"
    assert gone - t0 < 30, "the cover stayed too long"
    colours = im.convert("RGB").getcolors(1 << 24)
    assert len(colours) > 50, "the starting page is not on the screen"
    # It went because the page's frames came under the cover, not because the page had waited long enough: that wait is 20 s
    # here (3 s on the stick), so that a slow computer, whose first frame may take 3 s, is no failure and no excuse.
    waited = float(open(drawn).read().split()[0])
    assert waited < 15, f"the page drew no frame under the cover ({waited} s)"
    print(f"stick cover: gone after {gone - t0:.1f} s, the page's frames came after {waited:.1f} s, {len(frames)} looks at the screen, never white")
    print("PASS stick_cover")
finally:
    for p in reversed(procs):
        if p.poll() is None:
            p.terminate()
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()
    shutil.rmtree(work, ignore_errors=True)
