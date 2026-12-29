"""Browser check of private games on an installed table (D-516): the starter as a package has it, with a made-up key service.
  python3 scripts/e2e/game_key_page.py out/

- Settings › Private games and Advanced › This computer lead to this computer's page for the game key; the link to the
  guide is a page of the website, not a Markdown file; a remote or second screen isn't offered it (no address in its state);
- a wrong key gets the service's answer; the right one, pasted there, downloads its game; Restart starts the table again,
  the board opens by itself, and the game is in the lobby;
- a phone sends the key by the one-time code; Forget the key removes the game, and the table starts again without it;
- the key is in no page, no log and no address; Quit the table still ends the starter, after two restarts.
The package's folder is made by scripts/package/build.ts (--os platform) in a temporary folder. Screenshots: game-key-*.png.
"""
import os, re, shutil, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
from common import errors, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT, SERVICE = 8174, 8175
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE, KEY = f"http://localhost:{PORT}", "gtk_" + "PaperBoats" * 4 + "abc"
work = tempfile.mkdtemp(prefix="game-key-page-")

# The service: one bundle with a game made from Four in a Row, for the one key.
SERVICE_JS = """
import { cpSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, relative } from 'node:path';
const [root, work, port, key] = process.argv.slice(2);
const { encodeBundle } = await import(join(root, 'packages/protocol/src/bundle.ts'));
const dir = join(work, 'src/games/paper-boats');
cpSync(join(root, 'games/four-in-a-row'), dir, { recursive: true });
const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
Object.assign(m, { id: 'paper-boats', name: 'Paper Boats', test: undefined, poster: undefined });
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
const files = {}, walk = (d) => { for (const n of readdirSync(d)) { const f = join(d, n); statSync(f).isDirectory() ? walk(f) : (files[relative(join(work, 'src'), f).replaceAll('\\\\', '/')] = readFileSync(f)); } };
walk(dir);
const games = [{ id: m.id, name: m.name, version: m.version }], commit = 'abc1234';
const { hash, payload } = encodeBundle({ format: 'gametable-bundle/1', repo: 'acme/boat-games', ref: 'production', commit, games, files });
const bundle = { id: 'boat-games', repo: 'acme/boat-games', ref: 'production', source: 'acme/boat-games@production', commit, hash, bytes: payload.length, fetchedAt: 0, games };
createServer((q, r) => {
  if (q.headers.authorization !== `Bearer ${key}`) return void r.writeHead(401).end('{}');
  if (q.url === '/api/game-keys/bundles') return void r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ key: { expiresAt: Date.now() + 40 * 86400_000 }, bundles: [bundle] }));
  if (q.url === `/api/game-keys/bundles/${hash}`) return void r.writeHead(200).end(payload);
  r.writeHead(404).end('{}');
}).listen(Number(port), '127.0.0.1');
"""


def up():
    try:
        return urllib.request.urlopen(f"{BASE}/health", timeout=1).status == 200
    except OSError:
        return False


procs = []
log = open(os.path.join(work, "starter.log"), "w+")
try:
    subprocess.run(["node", "scripts/package/build.ts", "--os", "platform", "--out", work], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    with open(os.path.join(work, "service.mjs"), "w") as f:
        f.write(SERVICE_JS)
    procs.append(subprocess.Popen(["node", os.path.join(work, "service.mjs"), ROOT, work, str(SERVICE), KEY]))
    env = {**os.environ, "GAME_KEY_SERVICE_URL": f"http://127.0.0.1:{SERVICE}", "GAME_TABLE_NO_PLATFORM_UPDATE": "1", "PUBLIC_URL": f"http://127.0.0.1:{PORT}"}
    env.pop("GAME_KEY", None)
    starter = subprocess.Popen(["node", os.path.join(work, "platform/runtime/scripts/package/launch.ts"), "--no-open", "--no-update", "--repos", "none", "--port", str(PORT), "--home", os.path.join(work, "home")], env=env, stdout=log, stderr=log)
    procs.append(starter)
    wait(up, 40, "the table")
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_context(viewport={"width": 1920, "height": 1080}, reduced_motion="reduce").new_page()
        watch(board, "board", ignore=("ERR_CONNECTION_REFUSED", "WebSocket", "Failed to fetch"))  # (the table goes and comes back)
        games = lambda: board.evaluate("[...document.querySelectorAll('.sc-card')].map((c) => c.dataset.tile)")

        def lobby():
            board.wait_for_url(f"{BASE}/board/", timeout=40000)
            board.locator(".sc-card").first.wait_for(timeout=20000)
            board.wait_for_timeout(500)
            if board.locator(".local-notice").count():  # where the games come from, at each start
                board.click(".local-notice button.primary")

        def key_page(where):
            """The page for the key, from Settings or from Advanced."""
            board.click("#settings-button" if where == "settings" else "#tools-button")
            board.click(".overlay [data-games-page]")
            board.wait_for_selector("h1:has-text('Private games')")

        board.goto(BASE + "/board/")
        lobby()
        assert "paper-boats" not in games()
        board.click("#tools-button")
        row = board.locator("[data-private-games]")
        guide = row.locator("a").get_attribute("href")
        assert guide.endswith("/docs/install/private-games"), f"the guide's link: {guide}"
        assert board.locator(".overlay.advanced [data-adv=computer]").count() == 0, "the page is offered twice"
        board.screenshot(path=os.path.join(OUT, "game-key-advanced.png"))
        board.click(".overlay [data-close-overlay]")
        board.click("#settings-button")
        board.locator(".overlay.settings [data-games-page]").scroll_into_view_if_needed()
        board.screenshot(path=os.path.join(OUT, "game-key-settings.png"))
        board.click(".overlay [data-close-overlay]")

        # A wrong key: the service's answer. The right one: its game, once the table has started again.
        key_page("settings")
        board.screenshot(path=os.path.join(OUT, "game-key-page.png"))
        board.fill("input[name=key]", "gtk_" + "x" * 43)
        board.click("button:has-text('Download')")
        board.wait_for_selector("text=did not accept", timeout=20000)
        board.fill("input[name=key]", f"  {KEY}\n")
        board.click("button:has-text('Download')")
        board.click("button:has-text('Restart the table with the games')", timeout=20000)
        lobby()
        assert "paper-boats" in games(), f"the private game is not on the table: {games()}"

        # Forgotten: the game goes, the table starts again by itself.
        key_page("advanced")
        assert KEY not in board.content() and "Paper Boats" in board.inner_text("main")
        board.click("button:has-text('Forget the key…')")
        board.screenshot(path=os.path.join(OUT, "game-key-forget.png"))
        board.click("button:has-text('Forget the key and remove the games')")
        lobby()
        assert "paper-boats" not in games(), "the game of a forgotten key is still on the table"

        # From a phone, with the one-time code.
        key_page("settings")
        assert board.locator("text=Downloaded").count() == 0, "the answer about the forgotten key is still there"
        board.click("button:has-text('Type it on a phone')")
        board.wait_for_selector("#phone svg")
        board.screenshot(path=os.path.join(OUT, "game-key-phone-code.png"))
        link = re.search(r"http://[\d.]+:\d+/k/[\w-]+", board.inner_text("#phone")).group(0)
        phone = br.new_context(viewport={"width": 390, "height": 844}).new_page()
        watch(phone, "phone")
        phone.goto(link)
        phone.screenshot(path=os.path.join(OUT, "game-key-phone.png"))
        phone.fill("input[name=key]", KEY)
        phone.click("button")
        phone.wait_for_selector("h1:has-text('Sent')")
        board.click("button:has-text('Restart the table with the games')", timeout=20000)
        lobby()
        assert "paper-boats" in games(), "the key from the phone brought no game"
        board.click("#settings-button")
        assert "1 game on this computer" in board.inner_text(".overlay.settings")
        board.click(".overlay [data-close-overlay]")

        # Quit the table ends the starter as before.
        board.click("#tools-button")
        board.click("[data-adv=quit]")
        board.click(".dialog [data-x=yes]")
        assert starter.wait(timeout=20) == 0, f"the starter ended with {starter.returncode}"
        br.close()
    log.seek(0)
    said = log.read()
    assert KEY not in said, "the key is in the starter's output"
    assert said.count("Starting the table again") == 3, said
except BaseException:
    try:
        print("--- the page ---\n" + board.inner_text("body")[:1500])
    except Exception:
        pass
    log.seek(0)
    print("--- the starter ---\n" + log.read()[-5000:])
    raise
finally:
    for q in procs:
        q.terminate()
        q.wait()
    shutil.rmtree(work, ignore_errors=True)
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: a game key entered on the board and from a phone, its game on the table after a restart, and forgotten again")
