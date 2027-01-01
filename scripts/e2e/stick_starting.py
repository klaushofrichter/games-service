"""Browser check of the USB stick's starting page (D-442): the kiosk browser's first page while the stick starts.

  - it is a file of the stick, dark from the first frame, and says "Game Table is starting…" before anything answers;
  - it shows the start's steps as the session writes them (the real computer page reads a progress file here):
    connecting to the network, each download with its number, starting the table, and no internet;
  - it never names a repository that isn't one of the stick's public ones;
  - it goes to the board as soon as the table answers /health.

The computer page on port 8246 (with a stand-in for the time zone), a stand-in table on port 8247.
  python3 scripts/e2e/stick_starting.py out/
"""
import http.server, os, subprocess, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
from common import wait, wait_http

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ISO = os.path.join(ROOT, "scripts/iso/config/includes.chroot/usr/lib/game-table-iso")
PAGE_PORT, TABLE_PORT = 8246, 8247
PUBLIC = "klaushofrichter/extra-games klaushofrichter/minor-games klaushofrichter/synth-game klaushofrichter/ge150pro-game"
work = tempfile.mkdtemp(prefix="stick-starting-")
progress = os.path.join(work, "progress")
page_log = os.path.join(OUT, "stick-starting-computer-page.log")


def write(text, append=True):
    with open(progress, "a" if append else "w") as f:
        f.write(text)


def stamp(t, line):
    return f"[{t:7.2f}s] {line}\n"


write("## session\n", append=False)
script = f"""
import {{ start }} from {repr('file://' + os.path.join(ISO, 'computer-page.mjs'))};
start({PAGE_PORT}, "http://127.0.0.1:{TABLE_PORT}/board/", {{
  zones: {{ restore: async () => {{}}, state: async () => ({{}}), report: async () => {{}} }},
  progress: {repr(progress)}, env: {{ GAME_TABLE_PUBLIC_REPOS: {repr(PUBLIC)} }}, phonePort: 8248,
}});
"""
page_proc = subprocess.Popen(["node", "--input-type=module", "-e", script], cwd=ROOT, stdout=open(page_log, "w"), stderr=subprocess.STDOUT)


class Table(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b'{"ok":true}' if self.path.startswith("/health") else b"<!doctype html><title>Board</title><body style='background:#0a1d19;color:#fff'>the board</body>"
        self.send_response(200)
        self.send_header("content-type", "application/json" if self.path.startswith("/health") else "text/html")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


table = None
try:
    wait_http(f"http://127.0.0.1:{PAGE_PORT}/boot-status.json")
    # The same page at /starting of the computer page (the stick opens the file).
    import urllib.request
    assert "Game Table is starting" in urllib.request.urlopen(f"http://127.0.0.1:{PAGE_PORT}/starting").read().decode()
    url = "file://" + os.path.join(ISO, "starting.html") + f"?status=http://127.0.0.1:{PAGE_PORT}/boot-status.json&board=http://127.0.0.1:{TABLE_PORT}/board/"
    with sync_playwright() as p:
        br = p.chromium.launch()
        page = br.new_page(viewport={"width": 1920, "height": 1080})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        shots = []

        def shot(name):
            path = os.path.join(OUT, f"stick-starting-{name}.png")
            page.screenshot(path=path)
            shots.append(path)

        def now_is(text):
            wait(lambda: page.inner_text("#now") == text, 10, f"the page to say {text!r} (it says {page.inner_text('#now')!r})")

        # Nothing has answered yet (no table): it is dark and says that Game Table is starting.
        page.goto(url)
        assert page.inner_text("h1") == "Game Table is starting…"
        assert "Stay tuned" in page.inner_text("body")
        bg = page.evaluate("getComputedStyle(document.documentElement).backgroundColor")
        assert bg == "rgb(10, 29, 25)", bg

        write("## network 20\n")
        now_is("Connecting to the network…")
        wait(lambda: page.get_attribute("body", "data-state") == "now,todo,todo", 5, "the network step")
        shot("network")

        write("## online\n## starter\n")
        write(stamp(23.5, "Updating Game Table itself to v2026.12.29.1 (177f85f) (22 MB) ..."))
        now_is("Updating Game Table itself…")
        page.wait_for_timeout(300)
        shot("platform")
        write(stamp(23.9, "Game key gtk_AbCdE… (saved key): asking games.skylar.technology for new versions of the private games ..."))
        write(stamp(24.3, "  someone/secret-game: downloaded abc1234"))
        write(stamp(24.4, "Downloading klaushofrichter/extra-games (1 of 3) ..."))
        write(stamp(26.9, "klaushofrichter/extra-games (production): backgammon 2026.11.30.3, chess 2026.11.30.3"))
        write(stamp(27.0, "Downloading klaushofrichter/synth-game (2 of 3) ..."))
        now_is("Downloading synth-game (2 of 3)…")
        assert page.get_attribute("body", "data-state") == "done,now,todo"
        assert page.is_visible("#bar"), "no progress bar while the games download"
        assert "secret" not in page.inner_text("body")
        page.wait_for_timeout(700)  # the bar's transition
        shot("updating")

        write(stamp(28.8, "klaushofrichter/synth-game (production): fm1-synth 2026.12.14.1"))
        write(stamp(28.9, "Downloading someone/secret-game (3 of 3) ..."))
        now_is("Downloading private games (3 of 3)…")
        assert "secret" not in page.inner_text("body")
        write(stamp(29.3, "Games from games-service: casino, chess, four-in-a-row, freecell, holdem, pachisi"))
        write(stamp(29.4, "Game Table v2026.12.20.6 (177f85f) on this computer"))
        now_is("Starting the table…")
        assert page.get_attribute("body", "data-state") == "done,done,now"
        assert not page.is_visible("#bar")
        shot("starting")

        # A start without the internet (the session's progress file is new at every start).
        write("## session\n## network 1\n## offline\n## starter\n", append=False)
        page.reload()
        now_is("Starting the table…")
        assert page.inner_text("#note") == "No internet: starting with the games on the stick."
        assert page.get_attribute("body", "data-state") == "skipped,skipped,now"
        shot("offline")

        # The table answers: the board.
        table = http.server.ThreadingHTTPServer(("127.0.0.1", TABLE_PORT), Table)
        threading.Thread(target=table.serve_forever, daemon=True).start()
        page.wait_for_url(f"http://127.0.0.1:{TABLE_PORT}/board/", timeout=10000)
        assert page.inner_text("body") == "the board"
        assert not errors, errors
        br.close()
    log = open(page_log).read()
    assert "starting page: on the screen" in log, log
    print("stick starting page: " + ", ".join(os.path.basename(s) for s in shots))
    print("PASS stick_starting")
finally:
    page_proc.terminate()
    if table:
        table.shutdown()
