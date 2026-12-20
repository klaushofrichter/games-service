"""Browser check of the lobby's pages of games moving with the finger (D-382, after D-295), with the built-in games.
  python3 scripts/e2e/lobby_swipe.py out/

A Table Host of its own (port 8163), the board at 1920 x 1080 (device scale 2 for the screenshots), facing south; the
games make three pages. Checked with the mouse, which drives the same pointer events as a finger:
- mid-drag the next page's tiles are drawn beside the page shown and move with the pointer, four titles in sight (two
  whole, two cut at the edges); a redraw of the lobby during the drag keeps the strip where it was;
- let go past half a page: the next page; a short slow drag: back to the page it started on; a quick short flick: the
  next page; the strip comes to rest, nothing beside it;
- a first movement up or down is no swipe (and not a tap); the arrows and a dot slide the pages the same way and the
  dots follow; a tap on a tile still opens it, a drag that starts on it does not; after a resize of the window the
  strip still follows the pointer 1:1;
- with reduce motion the arrows and a let-go swipe jump: no slide.
Screenshots: lobby-swipe-mid.png (mid-drag), lobby-swipe-button.png (an arrow's slide under way).
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import api, errors, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8163
BASE = f"http://127.0.0.1:{PORT}"
KEY = "swipek"
GAP = 6  # games-pager.js PAGE_GAP


def a(method, path, body=None):
    return api(method, path, body, base=BASE, key=KEY)


DOT = "() => document.querySelector('.pager .dot.on').dataset.pageTo"
# The strip's state: the track's x, the pages beside it, the first tile shown, and every title in sight in the view.
STRIP = """() => {
  const view = document.querySelector('.games-view'), track = view.querySelector('.games-track');
  const v = view.getBoundingClientRect();
  const tiles = [...track.querySelectorAll('.tile')].map((t) => ({ r: t.getBoundingClientRect(), title: t.querySelector('.title').textContent, peek: !!t.closest('.games-peek') }));
  const seen = tiles.filter(({ r }) => r.right > v.left + 1 && r.left < v.right - 1);
  return {
    x: new DOMMatrix(getComputedStyle(track).transform).m41,
    peeks: [...track.querySelectorAll('.games-peek')].map((p) => p.dataset.side),
    first: document.querySelector('.games .tile').dataset.game ?? document.querySelector('.games .tile').dataset.room,
    whole: seen.filter(({ r }) => r.left >= v.left - 1 && r.right <= v.right + 1).length,
    cut: seen.filter(({ r }) => r.left < v.left - 1 || r.right > v.right + 1).length,
    seen: seen.map(({ title, peek, r }) => ({ title, peek, left: Math.round(r.left - v.left) })),
    gridWidth: document.querySelector('.games').offsetWidth,
  };
}"""


def at_rest(page):
    s = page.evaluate(STRIP)
    return s if abs(s["x"]) < 0.5 and not s["peeks"] else None


def centre(page):
    box = page.locator(".games-view").bounding_box()
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, box["width"]


def drag(page, dx, dy=0, steps=12, hold_ms=0, release=True):
    """Press in the middle of the tiles and move by (dx, dy); hold still `hold_ms` before letting go (no flick)."""
    x, y, _ = centre(page)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=steps)
    if hold_ms:
        page.wait_for_timeout(hold_ms)
    if release:
        page.mouse.up()


def settled(page, what):
    return wait(lambda: at_rest(page), 3, f"the strip to come to rest ({what})")


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE, SHOW_TEST_GAMES="1", ALLOW_NO_LOCAL_PLAYER="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=2)
        board = ctx.new_page()
        watch(board, "board")
        board.goto(BASE + "/board/")
        board.locator(".games .tile").first.wait_for()
        pages = board.locator(".pager .dot").count()
        assert pages >= 3, f"expected at least three pages of games, got {pages}"
        assert board.evaluate(DOT) == "0"
        start = at_rest(board)
        assert start, "the strip is not at rest at the start"
        page0 = start["first"]

        # Mid-drag: the next page beside the one shown, moving with the pointer; four titles in sight.
        width = start["gridWidth"]
        drag(board, -width * 0.3, release=False)
        mid = board.evaluate(STRIP)
        assert sorted(mid["peeks"]) == ["-1", "1"], f"mid-drag the pages beside: {mid['peeks']}"
        assert abs(mid["x"] + width * 0.3) < 2, f"the strip does not follow the pointer: x {mid['x']}, moved {-width * 0.3}"
        assert any(s["peek"] for s in mid["seen"]), f"mid-drag no tile of the next page in sight: {mid['seen']}"
        assert len(mid["seen"]) == 4 and mid["whole"] == 2 and mid["cut"] == 2, f"mid-drag in sight: {mid['seen']}"
        nxt = next(s for s in mid["seen"] if s["peek"])
        x, y, _ = centre(board)
        board.mouse.move(x - width * 0.3 - 80, y, steps=4)
        later = board.evaluate(STRIP)
        moved = next(s for s in later["seen"] if s["title"] == nxt["title"])
        assert abs(moved["left"] - (nxt["left"] - 80)) < 3, f"the next page's tile did not move with the pointer: {nxt} -> {moved}"
        board.mouse.move(x - width * 0.45, y)  # about half way, for the picture
        board.screenshot(path=os.path.join(OUT, "lobby-swipe-mid.png"))
        if os.environ.get("SHOTS"):  # another folder for the picture too
            board.screenshot(path=os.path.join(os.environ["SHOTS"], "lobby-swipe-mid.png"))
        board.mouse.move(x - width * 0.3 - 80, y)
        # A redraw of the lobby during the drag (an AI player joins) keeps the strip under the pointer.
        a("POST", "/ai", {})
        wait(lambda: board.locator(".seat .pname, .seat").count() and board.evaluate(STRIP)["peeks"], 3, "the strip after a redraw")
        board.wait_for_timeout(300)
        again = board.evaluate(STRIP)
        assert sorted(again["peeks"]) == ["-1", "1"] and abs(again["x"] - later["x"]) < 2, f"a redraw mid-drag lost the strip: {later['x']} -> {again}"
        # Let go past half a page: the next page.
        board.mouse.move(x - width * 0.6, y, steps=6)
        board.wait_for_timeout(150)  # held still: no flick
        board.mouse.up()
        assert board.evaluate(DOT) == "1", "let go past half a page: not the next page"
        rest = settled(board, "past half")
        assert rest["first"] != page0, "the next page shows the same games"
        page1 = rest["first"]

        # A short slow drag springs back.
        drag(board, -width * 0.25, steps=10, hold_ms=200)
        board.wait_for_timeout(40)
        assert board.evaluate(STRIP)["x"] < -5, "the strip did not slide back from where it was let go"
        assert settled(board, "short drag")["first"] == page1 and board.evaluate(DOT) == "1", "a short slow drag turned the page"
        # The other way past half: the page before.
        drag(board, width * 0.6, hold_ms=150)
        settled(board, "back past half")
        assert board.evaluate(DOT) == "0", "let go past half toward the right: not the page before"

        # A quick short flick: the next page.
        drag(board, -70, steps=3)
        settled(board, "flick")
        assert board.evaluate(DOT) == "1", "a flick did not turn the page"
        # A flick toward the right from the first page goes round to the last.
        board.click(".pager .dot[data-page-to='0']")
        settled(board, "dot")
        drag(board, 70, steps=3)
        settled(board, "flick round")
        assert board.evaluate(DOT) == str(pages - 1), "a flick toward the right from the first page is not the last"

        # Up or down first: no swipe, and no tap either.
        before = board.evaluate(DOT)
        x, y, _ = centre(board)
        board.mouse.move(x, y)
        board.mouse.down()
        board.mouse.move(x, y + 40, steps=4)
        board.mouse.move(x - width * 0.6, y + 40, steps=10)
        assert at_rest(board), "a drag that began up or down moved the pages"
        board.mouse.up()
        board.wait_for_timeout(300)
        assert board.evaluate(DOT) == before and at_rest(board), "a drag that began up or down turned the page"
        assert board.locator(".dialog.form").count() == 0, "a drag up and down chose a game"

        # The arrows and the dots slide the pages the same way, and the dots follow at once.
        board.click(".pager .dot[data-page-to='0']")
        settled(board, "dot to 0")
        board.click(".pager button[data-page='1']")
        assert board.evaluate(DOT) == "1"
        sliding = board.evaluate(STRIP)
        assert sliding["peeks"] == ["-1"] and sliding["x"] > 0, f"the arrow's page does not slide in: {sliding}"
        assert sliding["first"] == page1, "the arrow's page is not drawn at once"
        board.screenshot(path=os.path.join(OUT, "lobby-swipe-button.png"))
        if os.environ.get("SHOTS"):
            board.screenshot(path=os.path.join(os.environ["SHOTS"], "lobby-swipe-button.png"))
        settled(board, "arrow")
        board.click(".pager button[data-page='-1']")
        s = board.evaluate(STRIP)
        assert board.evaluate(DOT) == "0" and s["peeks"] == ["1"] and s["x"] < 0, f"the back arrow: {s}"
        settled(board, "back arrow")
        board.click(f".pager .dot[data-page-to='{pages - 1}']")
        assert board.evaluate(STRIP)["peeks"] == ["-1"], "a later dot's page does not slide in from the right"
        settled(board, "last dot")
        board.click(".pager button[data-page='1']")
        assert board.evaluate(DOT) == "0", "the next page after the last is not the first"
        settled(board, "round")

        # A tap on a tile opens it; a drag that starts on it does not.
        tile = None
        for i in range(pages):
            board.click(f".pager .dot[data-page-to='{i}']")
            settled(board, f"dot {i}")
            if board.locator(".games .tile.selectable").count():
                tile = board.locator(".games .tile.selectable").first
                break
        assert tile, "no game can be chosen on any page"
        here = board.evaluate(DOT)
        box = tile.bounding_box()
        board.mouse.move(box["x"] + 30, box["y"] + 30)
        board.mouse.down()
        board.mouse.move(box["x"] + 30 + 60, box["y"] + 30, steps=6)
        board.wait_for_timeout(150)
        board.mouse.move(box["x"] + 30, box["y"] + 30, steps=6)
        board.wait_for_timeout(150)
        board.mouse.up()
        settled(board, "drag back on a tile")
        board.wait_for_timeout(200)
        assert board.locator(".dialog.form").count() == 0, "a drag that started on a tile chose the game"
        assert board.evaluate(DOT) == here
        tile.click()
        board.locator(".dialog.form").wait_for()
        board.keyboard.press("Escape")
        if board.locator(".dialog.form").count():
            board.locator(".dialog.form button", has_text="Cancel").first.click()
        board.locator(".dialog.form").wait_for(state="detached")

        # After a resize (the board is scaled to the window) the strip still moves 1:1 with the pointer, and the pages
        # are a grid's width apart.
        board.set_viewport_size({"width": 1280, "height": 800})
        board.wait_for_timeout(300)
        grid = board.evaluate(STRIP)["gridWidth"]
        drag(board, -100, release=False)
        s = board.evaluate(STRIP)
        drag_x, _, _ = centre(board)
        board.mouse.move(drag_x - 100 - 60, centre(board)[1], steps=4)
        t = board.evaluate(STRIP)
        a_tile = next(x for x in s["seen"] if x["peek"])
        b_tile = next(x for x in t["seen"] if x["title"] == a_tile["title"])
        assert abs(b_tile["left"] - (a_tile["left"] - 60)) < 3, f"after a resize the strip does not follow 1:1: {a_tile} -> {b_tile}"
        offset = board.evaluate("""() => { const p = document.querySelector('.games-peek[data-side="1"]');
          return new DOMMatrix(getComputedStyle(p).transform).m41; }""")
        assert abs(offset - (grid + GAP)) < 1, f"after a resize the next page is {offset}px along, the grid {grid}px wide"
        board.mouse.up()
        settled(board, "after the resize")
        ctx.close()

        # Reduce motion: the arrows and a let-go swipe jump.
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, reduced_motion="reduce")
        board = ctx.new_page()
        watch(board, "board, reduce motion")
        board.goto(BASE + "/board/")
        board.locator(".games .tile").first.wait_for()
        board.click(".pager .dot[data-page-to='0']")
        board.click(".pager button[data-page='1']")
        assert board.evaluate(DOT) == "1" and at_rest(board), "with reduce motion the arrow's page slid"
        width = board.evaluate(STRIP)["gridWidth"]
        drag(board, -width * 0.3, release=False)
        assert board.evaluate(STRIP)["peeks"], "with reduce motion the strip should still follow the pointer"
        x, y, _ = centre(board)
        board.mouse.move(x - width * 0.6, y, steps=4)
        board.wait_for_timeout(150)
        board.mouse.up()
        assert board.evaluate(DOT) == "2" and at_rest(board), "with reduce motion a let-go swipe slid"
        # Nothing on the board selects as text (D-438).
        assert board.evaluate("() => getComputedStyle(document.querySelector('.games .tile .title')).userSelect") == "none"
        assert board.evaluate("() => String(getSelection())") == "", "a drag selected text on the board"
        # The test games come last, each tile marked "Test game" (D-437); Coin Flip keeps "Developer example".
        last = board.locator(".pager .dot").count() - 1
        board.click(f".pager .dot[data-page-to='{last}']")
        board.locator(':is(.games .tile[data-game="quartet"], .games .tile[data-room="quartet"])').wait_for(timeout=5000)
        mark = board.inner_text(':is(.games .tile[data-game="quartet"], .games .tile[data-room="quartet"]) .place').strip().lower()
        assert mark == "test game", f"quartet's tile is marked {mark!r}"
        marks = board.evaluate("""() => [...document.querySelectorAll('.games .tile')].map(t => [t.dataset.game ?? t.dataset.room, t.querySelector('.place')?.textContent ?? ''])""")
        assert all(m.lower() == "test game" for g, m in marks if g in ("quartet", "lamps", "card-sling")), marks
        assert not any(m.lower() == "test game" for g, m in marks if g not in ("quartet", "lamps", "card-sling")), marks
        ctx.close()
        br.close()
finally:
    proc.terminate()
    proc.wait()

if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: the lobby's pages move with the finger, snap, flick, page by arrows and dots, and jump with reduce motion")
