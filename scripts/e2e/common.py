"""Helpers shared by the browser end-to-end checks (play.py, layout.py, admin.py, remote.py, …) and the website's
screenshot scripts. The scripts run as `python3 scripts/e2e/<name>.py`, so this module is importable as `common`.
"""
import contextlib, json, os, re, shutil, socket, subprocess, tempfile, threading, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# the dev Table Host that run-all.sh starts for play.py and layout.py
BASE = os.environ.get("BASE", "http://127.0.0.1:8090")
KEY = os.environ.get("TABLE_KEY", "devkey")
# browser console errors and uncaught exceptions, collected by watch()
errors = []
# What a browser reports while the table it talks to is gone (table_down): requests refused, reset or cut off, and
# sockets closed.
GONE = ("net::ERR_", "WebSocket", "Failed to load resource", "Failed to fetch")
_down = {"depth": 0, "until": 0.0}


def call(base, method, path, body=None, headers=None):
    """A JSON request; returns the parsed answer ({} when empty)."""
    req = urllib.request.Request(base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"content-type": "application/json", **(headers or {})})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"{}")


def api(method, path, body=None, base=BASE, key=KEY):
    """The board control API of a Table Host."""
    return call(base, method, "/api/v1" + path, body, {"x-table-key": key})


def table_api(base, key="k"):
    """The board control API of the Table Host at base, as a function: a(method, path, body=None)."""
    return lambda method, path, body=None: api(method, path, body, base=base, key=key)


def players(a):
    """The players at the table of `a` (a table_api), by name."""
    return {p["name"]: p for p in a("GET", "/state")["players"]}


def pair_table(cloud, admin, a, settle=1.0):
    """Approve the table of `a` in the cloud service by its pairing code, as the console does, and wait until it is
    online; then `settle` seconds more, for its signaling socket, which opens right after."""
    code = wait(lambda: a("GET", "/state")["cloud"].get("pairingCode"), 20, "the pairing code")
    call(cloud, "POST", f"/admin/api/tables/pair/{code}", {}, {"authorization": f"Bearer {admin}"})
    wait(lambda: a("GET", "/state")["cloud"]["status"] == "online", 20, "the table to be online")
    time.sleep(settle)
    return code


def start_game(decks, a, secs=10):
    """Everyone ready (each deck, a phone page or the frame of a remote one, taps Ready) and the game started."""
    for d in decks:
        d.locator("#ready").click()
    wait(lambda: all(p["ready"] for p in a("GET", "/state")["players"] if p["seat"] is not None), secs, "everyone ready")
    a("POST", "/game/start", {})


@contextlib.contextmanager
def table_down(grace=3):
    """The table stops or restarts on purpose (or a page's connection to it goes): inside, and `grace` seconds after
    (a browser's reports can arrive late), errors of the requests and sockets that cuts off (GONE) are expected.
    Every other error still counts, and those errors outside the window too."""
    _down["depth"] += 1
    try:
        yield
    finally:
        _down["depth"] -= 1
        _down["until"] = time.time() + grace


def _expected(text):
    return (_down["depth"] > 0 or time.time() < _down["until"]) and any(g in text for g in GONE)


def watch(page, label, ignore=()):
    """Record the page's console errors and uncaught exceptions in `errors`, except messages containing an `ignore` text
    and what a table that is down causes (table_down)."""
    def console(m):
        if m.type == "error" and not any(i in m.text for i in ignore) and not _expected(m.text):
            errors.append(f"{label}: {m.text}")

    def pageerror(e):
        if not _expected(str(e)):
            errors.append(f"{label}: {e}")
    page.on("console", console)
    page.on("pageerror", pageerror)


def open_board(page, url):
    """Open the board and wait until its script has drawn it (seat plates or the centre panel).

    #311: on the Docker runbook's fresh host the container's network comes up while the browser loads the page;
    Chromium then aborts the requests in flight (net::ERR_NETWORK_CHANGED), the board's module never runs and the page
    stays blank. Only in that case, reported by the browser itself, the board is loaded once more; anything else fails.
    """
    drawn = "() => document.querySelectorAll('#seats .seat').length > 0 || (document.getElementById('center')?.children.length ?? 0) > 0"
    page.goto(url)
    try:
        page.wait_for_function(drawn, timeout=15000)
        return
    except Exception:
        changed = [e for e in errors if "ERR_NETWORK_CHANGED" in e]
        if not changed:
            raise AssertionError(f"the board at {url} never drew itself; browser errors {errors[-5:]}")
    for e in changed:
        errors.remove(e)
    print(f"notice: the network changed while the board loaded (#311); loading it again: {changed}")
    page.reload()
    page.wait_for_function(drawn, timeout=15000)


def wait(fn, secs=20, what="condition"):
    """Poll fn until it returns something truthy and return that; fail after secs."""
    end = time.time() + secs
    while True:
        v = fn()
        if v:
            return v
        if time.time() > end:
            raise AssertionError(f"timed out waiting for {what}")
        time.sleep(0.1)


def wait_http(url, secs=15):
    """Wait until url answers (e.g. a service's /health)."""
    def up():
        try:
            urllib.request.urlopen(url, timeout=1)
            return True
        except Exception:
            return False
    wait(up, secs, url)


def start_cloud(port, **env):
    """Start a cloud service on port and wait for its /health. No deploy-time game repositories unless a check asks
    for them (GAME_REPOS_FILE), so the checks never reach the real GitHub."""
    env.setdefault("GAME_REPOS_FILE", "none")
    proc = subprocess.Popen(["node", "apps/cloud/src/main.ts"], cwd=REPO, env=dict(os.environ, PORT=str(port), **env))
    wait_http(f"http://127.0.0.1:{port}/health")
    return proc


def test_games(copy=False):
    """The built-in games and the tests' own (tests/games: Coin Flip, D-491, and Roulette, D-570) in one folder, links or copies."""
    root = os.path.join(tempfile.mkdtemp(prefix="e2e-games-"), "games")
    os.mkdir(root)
    for folder in (os.path.join(REPO, "games"), os.path.join(REPO, "tests", "games")):
        for game in os.listdir(folder):
            (shutil.copytree if copy else os.symlink)(os.path.join(folder, game), os.path.join(root, game))
    return root


def games_with(edits):
    """A copy of the games (test_games) with some files changed, for GAMES_DIR: {"coin-flip/deck.js": text -> text}. A copy
    outside this repository imports the SDK by its name, not by its path."""
    root = test_games(copy=True)
    for folder, _, files in os.walk(root):
        for f in files:
            path = os.path.join(folder, f)
            edit = edits.get(os.path.relpath(path, root))
            if not (edit or f.endswith(".ts")):
                continue
            with open(path, encoding="utf-8") as h:
                text = re.sub(r"[./]*/packages/sdk/src/index\.ts", "@game-table/sdk", h.read())
            text = re.sub(r"[./]*/packages/sdk/src/cards\.ts", "@game-table/sdk/cards", text)
            with open(path, "w", encoding="utf-8") as h:
                h.write(edit(text) if edit else text)
    return root


def start_table(port, **env):
    """Start a Table Host on port with a fresh data directory and wait for its /health."""
    env.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="e2e-table-"))
    env.setdefault("GAMES_DIR", os.environ.get("GAMES_DIR") or test_games())
    proc = subprocess.Popen(["node", "apps/table-host/src/main.ts"], cwd=REPO, env=dict(os.environ, PORT=str(port), **env))
    wait_http(f"http://127.0.0.1:{port}/health")
    return proc


def device_relay(port, table_port, source="127.0.0.2"):
    """`source`:port → the table on `table_port`, connecting from `source` (HTTP and WebSockets alike): a browser that
    opens http://127.0.0.2:port is another device on the table's network as far as the table can tell, not its own
    computer (the board on another screen, D-190)."""
    srv = socket.socket()
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((source, port))
    srv.listen(32)

    def pipe(a, b):
        try:
            while data := a.recv(65536):
                b.sendall(data)
        except OSError:
            pass
        finally:
            for x in (a, b):
                try:
                    x.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass

    def serve():
        while True:
            c, _ = srv.accept()
            u = socket.socket()
            u.bind((source, 0))
            try:
                u.connect(("127.0.0.1", table_port))
            except OSError:  # the table is down for a moment (a restart): this connection fails, the relay stays
                c.close()
                u.close()
                continue
            threading.Thread(target=pipe, args=(c, u), daemon=True).start()
            threading.Thread(target=pipe, args=(u, c), daemon=True).start()

    threading.Thread(target=serve, daemon=True).start()


def join_deck(page, url, name, on_form=None):
    """Open a join URL on a phone page, join by name and wait for the lobby (name line). on_form(page) runs on the join form."""
    page.goto(url)
    if on_form:
        on_form(page)
    page.fill("input[name=name]", name)
    page.click("button[type=submit]")
    page.wait_for_selector(".who h1")
    return page


def join_url(base=BASE, key=KEY):
    """The table's join link, on `base`: a table may announce another address (its PUBLIC_URL, a LAN address)."""
    url = api("GET", "/join", base=base, key=key)["url"]
    return base + url[url.index("/", url.index("//") + 2):]


def join_phone(page, name, base=BASE, key=KEY):
    """A phone page joins the table at `base` by name, through its join link (join_url), and waits for the lobby."""
    return join_deck(page, join_url(base, key), name)


def open_invite(ctx, url, name, label=None):
    """A remote player opens an invite link in a new page of `ctx`, joins by name and waits for the table's board and
    deck to open; the page's errors are watched (as `label`, else the name)."""
    page = ctx.new_page()
    watch(page, label or name)
    page.goto(url)
    page.fill("#join input[name=name]", name)
    page.click("#join button[type=submit]")
    page.wait_for_selector("#play:not([hidden])", timeout=30000)
    return page


def reset(base=BASE, key=KEY):
    """Back to an empty idle lobby facing south: end and close any game, remove every player."""
    st = api("GET", "/state", base=base, key=key)
    if st["phase"] in ("active", "paused"):
        api("POST", "/game/end", {}, base=base, key=key)
        wait(lambda: api("GET", "/state", base=base, key=key)["phase"] not in ("active", "paused"), 5, "the game to end")
    if api("GET", "/state", base=base, key=key)["phase"] != "idle":
        api("POST", "/game/close", {}, base=base, key=key)
    for p in api("GET", "/state", base=base, key=key)["players"]:
        api("DELETE", f"/players/{p['id']}", base=base, key=key)
    if api("GET", "/state", base=base, key=key)["frontEdge"] != "south":
        api("POST", "/face", {"edge": "south"}, base=base, key=key)


def public_games():
    """The website's public games ({id, from, repo}, in the landing page's order): GAME_PAGES in
    apps/cloud/src/site-games.ts, through scripts/site-games.ts --list."""
    return json.loads(subprocess.check_output(["node", "scripts/site-games.ts", "--list"], cwd=REPO))


def show_game(page, game_id):
    """Bring a game into view in the lobby (D-509): a tap on its card on the ribbon, wherever that is. `page` may be a frame."""
    card = page.locator(f"button.tile[data-tile={game_id}]")
    card.first.wait_for(state="attached")
    # Found and tapped in one step: the ribbon draws a card anew when somebody joins, and a tap on the old one is lost.
    page.locator("body").evaluate("""(b, id) => { const e = b.querySelector(`button.tile[data-tile="${id}"]`);
      if (e.getAttribute("aria-pressed") !== "true") e.click(); }""", game_id)
    page.locator(f"button.tile[data-tile={game_id}].on").wait_for(state="attached")


def pick_game(page, game_id):
    """Choose a game on the board: bring it into view and press its button."""
    from playwright.sync_api import TimeoutError as PlaywrightTimeout
    # The showcase may move on to the next game between the two: then bring it back, rather than wait for a button that is gone.
    for left in range(5, -1, -1):
        show_game(page, game_id)
        try:
            return page.locator(f".sc-cta [data-game={game_id}], .sc-cta [data-room={game_id}]").click(timeout=5000)
        except PlaywrightTimeout:
            if not left:
                raise


# ---------- reading a QR code the table drew (D-409) ----------
# The table draws QR codes as SVG with the `qrcode` package: one path of horizontal runs, a row each. qr_text() reads
# the modules back and decodes them (versions 1 to 6, numeric, alphanumeric and byte segments, as the package writes
# links), without trusting the drawing's own library: a check reads what a phone's camera would.
_QR_BLOCKS = {  # version: {level: (EC codewords per block, [(blocks, data codewords each), ...])}
    1: {"L": (7, [(1, 19)]), "M": (10, [(1, 16)]), "Q": (13, [(1, 13)]), "H": (17, [(1, 9)])},
    2: {"L": (10, [(1, 34)]), "M": (16, [(1, 28)]), "Q": (22, [(1, 22)]), "H": (28, [(1, 16)])},
    3: {"L": (15, [(1, 55)]), "M": (26, [(1, 44)]), "Q": (18, [(2, 17)]), "H": (22, [(2, 13)])},
    4: {"L": (20, [(1, 80)]), "M": (18, [(2, 32)]), "Q": (26, [(2, 24)]), "H": (16, [(4, 9)])},
    5: {"L": (26, [(1, 108)]), "M": (24, [(2, 43)]), "Q": (18, [(2, 15), (2, 16)]), "H": (22, [(2, 11), (2, 12)])},
    6: {"L": (18, [(2, 68)]), "M": (16, [(4, 27)]), "Q": (24, [(4, 19)]), "H": (28, [(4, 15)])},
}
_QR_MASKS = [
    lambda x, y: (x + y) % 2 == 0, lambda x, y: y % 2 == 0, lambda x, y: x % 3 == 0, lambda x, y: (x + y) % 3 == 0,
    lambda x, y: (x // 3 + y // 2) % 2 == 0, lambda x, y: x * y % 2 + x * y % 3 == 0,
    lambda x, y: (x * y % 2 + x * y % 3) % 2 == 0, lambda x, y: ((x + y) % 2 + x * y % 3) % 2 == 0,
]
_ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"


def qr_modules(svg):
    """The dark modules of a QR code in the table's SVG, as rows of booleans (the quiet zone left out)."""
    import re
    side = int(re.search(r'viewBox="0 0 (\d+) \d+"', svg).group(1))
    path = re.search(r'<path stroke="[^"]+" d="([^"]+)"', svg).group(1)
    cells, x, y = set(), 0.0, 0.0
    for cmd, a, b in re.findall(r"([Mmh])(-?[\d.]+)(?: (-?[\d.]+))?", path):
        if cmd == "M":
            x, y = float(a), float(b)
        elif cmd == "m":
            x += float(a)
        else:
            cells.update((int(x) + i, int(y)) for i in range(int(a)))
            x += float(a)
    margin = min(c[0] for c in cells)  # the finder pattern's top left corner is dark
    size = side - 2 * margin
    return [[(c + margin, r + margin) in cells for c in range(size)] for r in range(size)]


def qr_text(svg):
    """The text a QR code in the table's SVG holds."""
    m = qr_modules(svg)
    size = len(m)
    version = (size - 17) // 4
    assert 1 <= version <= 6 and size == 17 + 4 * version, f"QR code of {size} modules: versions 1 to 6 only"
    # Format: error correction level and mask, beside the top left finder pattern.
    spots = [(8, i) for i in range(6)] + [(8, 7), (8, 8), (7, 8)] + [(14 - i, 8) for i in range(9, 15)]
    bits = sum(m[y][x] << i for i, (x, y) in enumerate(spots)) ^ 0x5412
    level, mask = "MLHQ"[bits >> 13], (bits >> 10) & 7
    # The modules that carry data: all but the finders (with separators and format), timing and the alignment pattern.
    def function(x, y):
        if (x < 9 and y < 9) or (x >= size - 8 and y < 9) or (x < 9 and y >= size - 8) or x == 6 or y == 6:
            return True
        p = 4 * version + 10
        return version >= 2 and abs(x - p) <= 2 and abs(y - p) <= 2
    raw, right = [], size - 1
    while right >= 1:
        if right == 6:
            right = 5
        for vert in range(size):
            for j in (0, 1):
                x = right - j
                y = size - 1 - vert if ((right + 1) & 2) == 0 else vert
                if not function(x, y):
                    raw.append(int(m[y][x] != _QR_MASKS[mask](x, y)))
        right -= 2
    words = [int("".join(map(str, raw[i:i + 8])), 2) for i in range(0, len(raw) // 8 * 8, 8)]
    # The data codewords, interleaved block by block.
    _, groups = _QR_BLOCKS[version][level]
    blocks = [[] for _ in range(sum(n for n, _ in groups))]
    sizes = [d for n, d in groups for _ in range(n)]
    i = 0
    for k in range(max(sizes)):
        for b, d in enumerate(sizes):
            if k < d:
                blocks[b].append(words[i])
                i += 1
    stream = "".join(f"{w:08b}" for b in blocks for w in b)
    pos, out = 0, b""

    def take(n):
        nonlocal pos
        v = int(stream[pos:pos + n] or "0", 2)
        pos += n
        return v
    while pos + 4 <= len(stream):
        mode = take(4)
        if mode == 0:
            break
        if mode == 1:  # numeric
            n = take(10)
            for left in range(n, 0, -3):
                k = min(left, 3)
                out += str(take({3: 10, 2: 7, 1: 4}[k])).zfill(k).encode()
        elif mode == 2:  # alphanumeric
            n = take(9)
            for _ in range(n // 2):
                v = take(11)
                out += (_ALNUM[v // 45] + _ALNUM[v % 45]).encode()
            if n % 2:
                out += _ALNUM[take(6)].encode()
        elif mode == 4:  # bytes
            out += bytes(take(8) for _ in range(take(8)))
        else:
            raise AssertionError(f"QR segment mode {mode} is not read here")
    return out.decode()
