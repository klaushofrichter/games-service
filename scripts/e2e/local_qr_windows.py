"""Browser check: the local address's QR code in the windows with a code to join (D-585).
  python3 scripts/e2e/local_qr_windows.py out/

A cloud service (port 8211) and a Table Host connected to it (8212). Ann and an AI player play Casino, which takes
people as it goes on. Three windows show a code: a free seat › Someone at the table, Settings › Show join code, and an
exchange › Someone at the table. In each the QR code is the service's, and a tap on the address under it opens the QR
code of the table's own address (read back from the picture, as a camera would), as in the lobby (D-409). ✕, a tap on
it, a tap beside it and Escape close that, and the window stays. It fits at the board's edges.
"""
import os, re, sys, tempfile
from playwright.sync_api import sync_playwright
from common import errors, join_deck, pair_table, players, qr_text, start_cloud, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ADMIN = "admin-token-for-e2e-0001"
CLOUD, TABLE = "http://127.0.0.1:8211", "http://127.0.0.1:8212"
# Everything the local window shows is inside it, and it is inside the screen; ✕ is clear of the QR code and the text.
FITS = """(win) => { const w = document.querySelector(win + ' .local-qr'), box = (e) => e.getBoundingClientRect();
  const inside = (x, y) => x.left >= y.left - 1 && x.right <= y.right + 1 && x.top >= y.top - 1 && x.bottom <= y.bottom + 1;
  const apart = (x, y) => x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top;
  const q = box(w.querySelector('img')), t = box(w.querySelector('.local-qr-text')), x = box(w.querySelector('.local-qr-x')), e = box(w.querySelector('.eyebrow'));
  return { parts: [q, t, x, e].every((b) => inside(b, box(w)) && b.width > 0), screen: inside(box(w), { left: 0, top: 0, right: innerWidth, bottom: innerHeight }),
    clear: apart(x, q) && apart(x, t) && apart(x, e) && apart(q, t) && apart(q, e), qr: Math.min(q.width, q.height) }; }"""

cloud = start_cloud(8211, ADMIN_TOKEN=ADMIN, PUBLIC_URL=CLOUD, ICE_SERVERS="[]", DATA_DIR=tempfile.mkdtemp(prefix="e2e-cloud-"), JOIN_LINKS="1")
table = start_table(8212, PUBLIC_URL=TABLE, TABLE_KEY="k", TABLE_NAME="Den", CLOUD_URL=CLOUD, CLOUD_HEARTBEAT_MS="1000", AI_DELAY_MS="200")
a = table_api(TABLE)
state = lambda: a("GET", "/state")


def check(board, win, name, url):
    """The window `win` (a selector), open with its QR code: the service's; its address opens the table's own, `url()`."""
    svg = lambda sel: qr_text(board.evaluate("(src) => fetch(src).then((r) => r.text())", board.get_attribute(f"{win} {sel}", "src")))
    opener, panel = f"{win} button[data-local-qr]", f"{win} .local-qr"
    gone = lambda: (board.wait_for_selector(panel, state="detached"), board.wait_for_selector(f"{win} .join-big > img"))
    board.wait_for_selector(opener)
    assert svg(".join-big > img").startswith(CLOUD + "/t/"), f"{name}: the window's QR code is the service's"
    board.click(opener)
    board.wait_for_selector(f"{panel} img")
    assert svg(".local-qr img") == url() and url().startswith(TABLE + "/j/"), f"{name}: {svg('.local-qr img')}"
    assert board.inner_text(f"{panel} .url").replace("\n", "") == url()
    for edge in ("north", "south"):
        a("POST", "/face", {"edge": edge})
        wait(lambda: state()["frontEdge"] == edge, 5, f"facing {edge}")
        board.wait_for_timeout(600)
        f = board.evaluate(FITS, win)
        assert f["parts"] and f["screen"] and f["clear"] and f["qr"] >= 200, f"{name} facing {edge}: {f}"
    board.screenshot(path=os.path.join(OUT, f"local-qr-{name}.png"))
    board.click(f"{panel} .local-qr-x")
    gone()
    board.click(opener)
    board.click(f"{panel} img")
    gone()
    board.click(opener)
    board.wait_for_selector(panel)
    board.click(f"{win} h2")
    gone()
    board.click(opener)
    board.wait_for_selector(panel)
    board.keyboard.press("Escape")
    gone()


try:
    pair_table(CLOUD, ADMIN, a)
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(TABLE + "/board/")
        wait(lambda: (state().get("joinAnywhere") or {}).get("url"), 20, "the link through the service")
        ann = br.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
        watch(ann, "Ann", ignore=("navigator.vibrate",))
        join_deck(ann, a("GET", "/join")["url"], "Ann")
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "casino", "settings": {}})
        start_game([ann], a)

        board.locator(".cs-free button").first.click()
        board.click(".free-seat [data-in=local]")
        check(board, ".free-seat", "free-seat", lambda: state()["joinUrl"])
        board.click(".free-seat [data-close-overlay]")
        board.wait_for_selector(".free-seat", state="detached")

        board.click("#settings-button")
        board.click(".overlay.settings button[data-join-code]")
        check(board, ".overlay.join-code", "join-code", lambda: state()["joinUrl"])
        board.click(".overlay.join-code [data-close-overlay]")

        ai = next(x for x in state()["players"] if x["kind"] == "ai")
        board.click(f".overlay.settings [data-exchange='{ai['id']}']")
        board.click(".overlay.exchange [data-ex=local]")
        check(board, ".overlay.exchange", "exchange", lambda: state()["exchange"]["url"])
        assert state()["exchange"]["url"] != state()["joinUrl"], "an exchange has a code of its own"
        br.close()
    if errors:
        raise AssertionError("browser errors:\n" + "\n".join(errors))
    print("local_qr_windows: ok")
finally:
    table.kill()
    cloud.kill()
