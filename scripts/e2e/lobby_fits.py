"""Browser check that the lobby's words fit (D-509): every game in view on each edge, at the tables that ask most of it.
  python3 scripts/e2e/lobby_fits.py out/          (GAMES_DIR=…: another folder of games)

Three Table Hosts of its own (ports 8169, 8172, and 8170 with a game service on 8171; PARTS="few full together" runs some), the board at 1920 x 1080.
The tables: nobody there; games without a player at the table allowed; eight seats full (too many for most games); a
player selected, with their window beside the plate; one playing from the board without a phone; and connected to a game
service with a player at the table and a remote one, on the table's board and on the remote player's. At each, for every
game facing south, east, north and west:
- nothing in the frame is cut off: the button is whole, and a chip shows all its words;
- the frame, the ribbon, the buttons and the QR code don't overlap, and stay clear of the seats and the corner arrows.
And the chosen game's screen the same way, for the game with the longest rules "In short".
Screenshots: lobby-fits-<table>-<edge>.png.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, open_invite, pair_table, start_cloud, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
KEY, ADMIN = "fitk", "admin-token-for-e2e-0001"
EDGES = ("south", "east", "north", "west")

# What does not fit, for each game in turn: in the page, so that a table's 24 games take a second, not a minute.
FITS = """async () => {
  const bad = [], $ = (s) => document.querySelector(s), box = (e) => e.getBoundingClientRect();
  const over = (p, q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1;
  const inside = (p, q) => p.left >= q.left - 1 && p.right <= q.right + 1 && p.top >= q.top - 1 && p.bottom <= q.bottom + 1;
  for (const id of [...document.querySelectorAll('.sc-card')].map((c) => c.dataset.tile)) {
    const card = document.querySelector(`.sc-card[data-tile="${id}"]`);
    if (!card.classList.contains('on')) card.click();
    await new Promise((ok) => setTimeout(ok, 15));
    const say = (what) => bad.push(`${id}: ${what}`), hero = box($('.sc-hero')), copy = $('.sc-copy');
    const last = copy.lastElementChild, space = copy.clientHeight - last.offsetTop - last.offsetHeight;
    if (space < 18) say(`only ${space} px under the button`);
    if (copy.scrollHeight > copy.clientHeight + 1) say(`the words need ${copy.scrollHeight} px of ${copy.clientHeight}`);
    for (const e of copy.querySelectorAll('button, .chip, .sc-title, .sc-goal, .sc-desc, .sc-marks')) if (e.offsetHeight && !inside(box(e), hero)) say(`cut off: ${e.className} ${e.textContent}`);
    for (const e of copy.querySelectorAll('.chip, button, .sc-title')) if (e.scrollWidth > e.clientWidth + 1) say(`too long: ${e.textContent}`);
    const own = ['.sc-head', '.sc-hero', '.sc-ribbon', '.sc-tools', '.sc-join > *'].map((s) => [s, $(s)]).filter(([, e]) => e?.offsetHeight);
    own.forEach(([n, e], i) => own.slice(i + 1).forEach(([m, f]) => over(box(e), box(f)) && say(`${n} lies on ${m}`)));
    for (const [n, e] of own) for (const s of document.querySelectorAll('#seats > .seat, #corners button')) if (!s.hidden && s.offsetHeight && over(box(e), box(s))) say(`${n} lies on ${s.className || s.dataset.face} ${s.textContent.trim().slice(0, 20)}`);
    for (const b of document.querySelectorAll('.sc-tools button')) if (b.scrollWidth > b.clientWidth + 1) say(`too long: ${b.textContent}`);
  }
  return [...new Set(bad)];
}"""
READY = """() => {
  const bad = [], box = (e) => e.getBoundingClientRect(), main = document.querySelector('.main.waiting'), top = main.firstElementChild, frame = box(top), c = box(document.getElementById('center'));
  if (top.scrollHeight > top.clientHeight + 1) bad.push(`the words need ${top.scrollHeight} px of ${top.clientHeight}`);
  for (const e of main.querySelectorAll('button, .chip, li, h1, .sub')) { const b = box(e); if (b.left < c.left - 1 || b.right > c.right + 1 || b.top < c.top - 1 || b.bottom > c.bottom + 1) bad.push(`cut off: ${e.textContent.trim().slice(0, 60)}`); }
  return bad;
}"""

problems = []


def look(board, a, table, edges=EDGES):
    for edge in edges:
        if a:
            a("POST", "/face", {"edge": edge})
        board.wait_for_timeout(100)
        board.evaluate("() => Promise.all(document.getAnimations().filter((x) => x.effect.getComputedTiming().iterations < 9).map((x) => x.finished.catch(() => {})))")  # the board turns
        found = board.evaluate(FITS)
        problems.extend(f"{table}, facing {edge}: {f}" for f in found)
        board.wait_for_timeout(500)
        board.screenshot(path=os.path.join(OUT, f"lobby-fits-{table}-{edge}.png"), animations="disabled")
        print(table, edge, "ok" if not found else f"{len(found)} problems", flush=True)
    if a:
        a("POST", "/face", {"edge": "south"})


def ready(board, a, table):
    """The chosen game's screen, for the two games that say most."""
    games = [g for g in a("GET", "/games") if g["selectable"]]
    for g in sorted(games, key=lambda g: -len(g.get("description") or ""))[:2] + [g for g in games if g["id"] == "holdem"]:
        a("POST", "/game/select", {"gameId": g["id"], "settings": {}})
        for edge in ("south", "west"):
            a("POST", "/face", {"edge": edge})
            board.locator(".main.waiting").wait_for()
            board.wait_for_timeout(600)
            problems.extend(f"{table}, {g['id']} chosen, facing {edge}: {f}" for f in board.evaluate(READY))
            board.screenshot(path=os.path.join(OUT, f"lobby-fits-{table}-chosen-{g['id']}-{edge}.png"), animations="disabled")
        a("POST", "/game/close", {})
    a("POST", "/face", {"edge": "south"})
    board.locator(".sc-card").first.wait_for()


def table_open(br, port, label):
    ctx = br.new_context(viewport={"width": 1920, "height": 1080})
    board = ctx.new_page()
    watch(board, label)
    board.goto(f"http://127.0.0.1:{port}/board/")
    board.locator(".sc-card").first.wait_for()
    board.wait_for_timeout(800)  # the rules for players are read, the pictures come
    return board


def close_all(br):
    """Every page, before its table goes: they would go on asking for it."""
    for c in list(br.contexts):
        c.close()


def own_table(port, **env):
    return start_table(port, TABLE_KEY=KEY, PUBLIC_URL=f"http://127.0.0.1:{port}", SHOW_TEST_GAMES="1", **env), table_api(f"http://127.0.0.1:{port}", KEY)


def few(br):
    """Nobody at the table; games without anyone at it; and one person playing on the board, without a phone."""
    proc, a = own_table(8169)
    try:
        board = table_open(br, 8169, "the table's board")
        look(board, a, "nobody")
        a("POST", "/developer", {"allowNoLocalPlayer": True})
        look(board, a, "no-local-player", ("south", "west"))
        a("POST", "/developer", {"allowNoLocalPlayer": False, "boardDeck": True})
        look(board, a, "from-the-board")
        close_all(br)
    finally:
        proc.terminate()
        proc.wait()


def full(br):
    """Eight at the table, too many for most games; and with one of them selected."""
    proc, a = own_table(8172)
    try:
        board = table_open(br, 8172, "the full table's board")
        a("POST", "/layout", {"seats": 8})
        phone = br.new_context(viewport={"width": 390, "height": 844}).new_page()
        watch(phone, "Ann's phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        for _ in range(7):
            a("POST", "/ai", {})
        look(board, a, "full")
        board.locator(".seat.ai").first.click()  # selected: their window beside the plate (D-512)
        look(board, a, "selected", ("south", "east"))
        ready(board, a, "full")
        close_all(br)
    finally:
        proc.terminate()
        proc.wait()


def together(br):
    cloud = start_cloud(8171, ADMIN_TOKEN=ADMIN, PUBLIC_URL="http://127.0.0.1:8171", ICE_SERVERS="[]")
    proc = start_table(8170, TABLE_KEY="k", PUBLIC_URL="http://127.0.0.1:8170", TABLE_NAME="A table with quite a long name", CLOUD_URL="http://127.0.0.1:8171", SHOW_TEST_GAMES="1")
    try:
        a = table_api("http://127.0.0.1:8170")
        pair_table("http://127.0.0.1:8171", ADMIN, a)
        board = table_open(br, 8170, "the table's board")
        phone = br.new_context(viewport={"width": 390, "height": 844}).new_page()
        watch(phone, "Ann's phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        board.click("button[data-invite]")
        board.wait_for_selector(".invite-body .url")
        link = board.inner_text(".invite-body .url").strip()
        page = open_invite(br.new_context(viewport={"width": 1440, "height": 900}), link, "Rita", "Rita's screen")
        remote = next(f for f in wait(lambda: [f for f in page.frames if "/board/" in f.url], 20, "the remote board"))
        remote.locator(".sc-card").first.wait_for(timeout=20000)
        wait(lambda: any(x["name"] == "Rita" for x in a("GET", "/state")["players"]), 10, "Rita at the table")
        wait(lambda: board.locator(".overlay").count() == 0, 10, "the invite's window to close")
        look(board, a, "remote-player")
        remote.wait_for_timeout(500)
        found = remote.evaluate(FITS)
        problems.extend(f"the remote board: {f}" for f in found)
        page.screenshot(path=os.path.join(OUT, "lobby-fits-remote-board.png"), animations="disabled")
        ready(board, a, "remote-player")
        close_all(br)
    finally:
        proc.terminate()
        cloud.terminate()
        proc.wait()
        cloud.wait()


with sync_playwright() as p:
    br = p.chromium.launch(args=["--disable-features=WebRtcHideLocalIpsWithMdns"])
    for part in os.environ.get("PARTS", "few full together").split():
        {"few": few, "full": full, "together": together}[part](br)
    br.close()

if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
if problems:
    print(f"{len(problems)} PROBLEMS:\n" + "\n".join(problems))
if errors or problems:
    sys.exit(1)
print("ok: the lobby's words fit for every game, edge and table")
