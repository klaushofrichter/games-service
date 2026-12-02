"""Browser check of the picture choice (D-373), with the test game Orchard (tests/fixtures/picture-choice): a choice
setting with `pictures` opens a window of cards (picture, name, size) instead of a pulldown.
  python3 scripts/e2e/picture_choice.py out/

A Table Host of its own (port 8162), the board at 1920 x 1080, facing each edge in turn (south, east, north, west):
- The window that chooses the game is in the middle of the screen and on it, also with its 24-week pulldown open
  (a long list grew the window past the screen's height; facing east or west it then left the middle, D-373).
- A tap on the orchard opens the window of cards: in the middle, on the screen, facing the board's edge, one card per
  orchard with its picture loaded, the chosen one marked. Its cards don't fit, so it scrolls: the wide bar (D-306), and a
  drag across the cards moves them the way the fingers go, whichever way the window lies, without picking a card.
- Its turn buttons turn it to each edge, centred each time; a tap on a card picks that orchard and closes the window.
Then the settings window, before the start: the same button and window change the table's setting; ✕, Escape and a
tap beside the window close it without a change; it follows the board's turn until turned by hand; Baskets to win shows
only for a harvest (D-245); once the game starts the window goes and the row is locked.
"""
import math, os, sys
from playwright.sync_api import sync_playwright
from common import REPO, api, errors, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8162
BASE = f"http://127.0.0.1:{PORT}"
KEY = "pick"
W, H = 1920, 1080
ROT = {"south": 0, "west": 90, "north": 180, "east": -90}
ORCHARDS = 20


def a(method, path, body=None):
    return api(method, path, body, base=BASE, key=KEY)


def box(page, sel):
    return page.evaluate("(s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }", sel)


def settled(page, sel):
    wait(lambda: page.evaluate("(s) => document.querySelector(s).getAnimations().length === 0", sel), 5, f"{sel} to stop turning")


def centred(page, sel, what):
    """In the middle of the screen (within 2 px) and wholly on it."""
    settled(page, sel)
    l, t, r, b = box(page, sel)
    assert abs((l + r) / 2 - W / 2) <= 2 and abs((t + b) / 2 - H / 2) <= 2, f"{what} is not centred: {l, t, r, b}"
    assert l >= -1 and t >= -1 and r <= W + 1 and b <= H + 1, f"{what} leaves the screen: {l, t, r, b}"


def on_screen(edge, x, y):
    """A movement in a window's own frame (x right, y down as it reads), on the screen of a window facing `edge`."""
    t = math.radians(ROT[edge])
    return x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t)


def drag(page, edge, sel, lx, ly):
    l, t, r, b = box(page, sel)
    cx, cy = (l + r) / 2, (t + b) / 2
    dx, dy = on_screen(edge, lx, ly)
    page.mouse.move(cx, cy)
    page.mouse.down()
    for k in range(1, 11):
        page.mouse.move(cx + dx * k / 10, cy + dy * k / 10)
    page.mouse.up()


def check_window(page, edge, chosen):
    """The window of cards as it opens, facing `edge`, with `chosen` marked."""
    win = page.locator(".overlay.picture-choice")
    win.wait_for()
    frame = ".overlay.picture-choice .pc-frame"
    assert page.locator(frame).evaluate("e => e.style.transform") == f"rotate({ROT[edge]}deg)", page.locator(frame).evaluate("e => e.style.transform")
    centred(page, frame, f"the window of cards facing {edge}")
    cards = win.locator(".pc-card")
    assert cards.count() == ORCHARDS, cards.count()
    assert win.locator(".pc-card.on").get_attribute("data-pc-value") == chosen
    assert win.locator(".pc-card.on .pc-chosen").count() == 1
    # A picture for each orchard but the random one, each loaded; name and size on the card.
    wait(lambda: win.evaluate("w => [...w.querySelectorAll('.pc-card img')].every((i) => i.complete && i.naturalWidth > 0)"), 10, "the pictures to load")
    # Every picture whole and centred in its box, whatever its shape: a square one is not stretched to the card's width
    # and cut (Klaus: "the one square should show in the middle, centered").
    cut = win.evaluate("""w => [...w.querySelectorAll('.pc-card')].filter((c) => c.querySelector('img')).map((c) => {
      const p = c.querySelector('.pc-pic').getBoundingClientRect(), i = c.querySelector('img'), r = i.getBoundingClientRect();
      const k = Math.min(r.width / i.naturalWidth, r.height / i.naturalHeight), dw = i.naturalWidth * k, dh = i.naturalHeight * k;
      const inside = r.left >= p.left - 0.5 && r.right <= p.right + 0.5 && r.top >= p.top - 0.5 && r.bottom <= p.bottom + 0.5;
      const centred = Math.abs((r.left + r.right) / 2 - (p.left + p.right) / 2) < 1 && Math.abs((r.top + r.bottom) / 2 - (p.top + p.bottom) / 2) < 1;
      return inside && centred && getComputedStyle(i).objectFit === 'contain' && dw <= p.width + 0.5 && dh <= p.height + 0.5 ? null : c.dataset.pcValue; }).filter(Boolean)""")
    assert not cut, f"pictures cut or off centre in their cards: {cut}"
    assert win.locator(".pc-card img").count() == ORCHARDS - 1
    gold = win.locator(".pc-card[data-pc-value='Gold Terrace']")
    assert gold.locator(".pc-name").inner_text() == "Gold Terrace" and gold.locator(".pc-detail").inner_text() == "2 fields · 16 × 8"
    # More cards than fit: the wide bar (D-306), and the turn buttons on the board's side.
    scroller = win.locator(".pc-scroll")
    assert "scrolls" in scroller.get_attribute("class"), "the cards should scroll"
    bar = win.locator(".pc-scroll .scroll-bar")
    assert bar.is_visible() and bar.evaluate("e => e.offsetWidth") == 28, "no wide bar"
    turns = win.locator(".pc-turn")
    assert turns.count() == 4
    assert win.locator(".pc-turn.current").get_attribute("data-pc-turn") == edge


# Games without a person at the table: an AI player starts the game at the end.
proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE, GAMES_DIR=os.path.join(REPO, "tests", "fixtures", "picture-choice"), SHOW_TEST_GAMES="1", ALLOW_NO_LOCAL_PLAYER="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": W, "height": H})
        watch(board, "board")
        board.goto(BASE + "/board/")
        board.locator(".tile[data-game=orchard]").wait_for()
        picked = "Any orchard"
        for edge, pick in [("south", "Gold Terrace"), ("east", "Kestrel Rise"), ("north", "Amber Hill"), ("west", "Sorrel Patch")]:
            a("POST", "/face", {"edge": edge})
            board.click(".tile[data-game=orchard]")
            form = board.locator(".dialog.form")
            form.wait_for()
            wait(lambda: form.evaluate("e => e.style.transform") == f"rotate({ROT[edge]}deg)", 5, f"the window to face {edge}")
            centred(board, ".dialog.form", f"the window that chooses the game, facing {edge}")
            # The board's own pulldown, with a long list open: the window stays in the middle and on the screen, and
            # scrolls inside (request 3, D-373).
            board.click(".dialog.form .pick:has(select[name=week]) .pick-cover")
            form.locator(".pick-menu").wait_for()
            assert form.locator(".pick-menu button").count() == 24
            centred(board, ".dialog.form", f"the window with its pulldown open, facing {edge}")
            # With the list open it is longer than the screen is high. Facing north or south it scrolls inside, with the
            # wide bar (D-306); lying across the screen it has the screen's width, and keeps the middle.
            if edge in ("south", "north"):
                assert form.evaluate("e => e.scrollHeight > e.clientHeight"), "the window should scroll with the list open"
                # The bar comes with the list, whatever else the board does meanwhile (D-374: it once waited for a redraw).
                wait(lambda: form.locator(":scope > .scroll-rail .scroll-bar").is_visible(), 1, "the wide bar on the window")
            else:
                assert form.evaluate("e => e.offsetHeight") > H, "the list should make the window longer than the screen is high"
            board.screenshot(path=os.path.join(OUT, f"picture-choice-pulldown-{edge}.png"))
            form.locator(".pick-menu button[data-val='Week 17']").click()
            assert board.input_value(".dialog.form select[name=week]") == "Week 17"
            # The picture choice: a button with the chosen orchard's picture and name, then the window of cards.
            button = form.locator("[data-pictures=orchard]")
            assert form.locator("select[name=orchard]").count() == 0, "the orchard should not be a pulldown"
            assert button.locator(".pc-face-name").inner_text() == "Any orchard"
            button.click()
            check_window(board, edge, "Any orchard")
            board.screenshot(path=os.path.join(OUT, f"picture-choice-{edge}.png"))
            # A drag across the cards moves them as the fingers go (up in the window's frame: on), and picks nothing.
            scroller = board.locator(".pc-scroll")
            top = scroller.evaluate("e => e.scrollTop")
            drag(board, edge, ".pc-scroll", 0, -300)
            wait(lambda: scroller.evaluate("e => e.scrollTop") > top + 150, 5, f"the cards to follow the drag facing {edge}")
            assert board.locator(".overlay.picture-choice").count() == 1, "a drag picked a card"
            assert board.locator(".dialog.form input[name=orchard]").input_value() == "Any orchard"
            if edge == "east":
                board.screenshot(path=os.path.join(OUT, "picture-choice-east-scrolled.png"))
            # Each turn button turns the window to its edge, centred each time; it reads from there.
            for to in ["north", "west", "south", "east", edge]:
                board.click(f".pc-turn[data-pc-turn={to}]")
                frame = board.locator(".pc-frame")
                assert frame.evaluate("e => e.style.transform") == f"rotate({ROT[to]}deg)", (to, frame.evaluate("e => e.style.transform"))
                assert board.locator(".pc-turn.current").get_attribute("data-pc-turn") == to
                centred(board, ".pc-frame", f"the window turned to {to}")
            # A tap on a card picks it and closes the window; the button shows it, and so does the description.
            board.locator(f".pc-card[data-pc-value='{pick}']").scroll_into_view_if_needed()
            board.locator(f".pc-card[data-pc-value='{pick}']").click()
            board.locator(".overlay.picture-choice").wait_for(state="detached")
            assert board.input_value(".dialog.form input[name=orchard]") == pick
            assert button.locator(".pc-face-name").inner_text() == pick
            assert f"Orchard: {pick}." in form.locator(".form-intro").inner_text()
            # A dependent setting (D-245): Baskets to win only for a harvest.
            baskets = form.locator("label:has(input[name=baskets])")
            assert baskets.is_hidden()
            board.select_option(".dialog.form select[name=mode]", "harvest")
            assert baskets.is_visible()
            board.select_option(".dialog.form select[name=mode]", "stroll")
            assert baskets.is_hidden()
            picked = pick
            if edge != "west":
                board.click(".dialog.form [data-x=no]")
                form.wait_for(state="detached")
        # The last one is chosen: the table gets the orchard picked in the window.
        board.click(".dialog.form [data-x=yes]")
        wait(lambda: (a("GET", "/state").get("game") or {}).get("settings", {}).get("orchard") == picked, 5, "the orchard chosen")
        assert a("GET", "/state")["game"]["settings"]["week"] == "Week 17"

        # The settings window: the same button and window change the table's setting.
        a("POST", "/face", {"edge": "south"})
        board.click("#settings-button")
        row = board.locator(".game-rules [data-setting-pictures=orchard]")
        row.wait_for()
        assert row.locator(".pc-face-name").inner_text() == picked
        row.click()
        check_window(board, "south", picked)
        board.click(".pc-card[data-pc-value='Ivy Court']")
        board.locator(".overlay.picture-choice").wait_for(state="detached")
        wait(lambda: a("GET", "/state")["game"]["settings"]["orchard"] == "Ivy Court", 5, "the setting to change")
        wait(lambda: row.locator(".pc-face-name").inner_text() == "Ivy Court", 5, "the row to show the new orchard")
        # ✕, Escape and a tap beside the window close it without a change.
        for how in ("x", "escape", "beside"):
            row.click()
            board.locator(".overlay.picture-choice").wait_for()
            if how == "x":
                board.click(".pc-close")
            elif how == "escape":
                board.keyboard.press("Escape")
            else:
                board.mouse.click(8, 8)
            board.locator(".overlay.picture-choice").wait_for(state="detached")
            assert board.locator(".overlay.settings").count() == 1, f"closing the window by {how} closed the settings"
        assert a("GET", "/state")["game"]["settings"]["orchard"] == "Ivy Court"
        # It follows the board's turn until it is turned by hand.
        row.click()
        frame = board.locator(".pc-frame")
        frame.wait_for()
        a("POST", "/face", {"edge": "west"})
        wait(lambda: frame.evaluate("e => e.style.transform") == "rotate(90deg)", 5, "the window to follow the board")
        board.click(".pc-turn[data-pc-turn=east]")
        a("POST", "/face", {"edge": "north"})
        wait(lambda: board.locator(".overlay.settings .panel").evaluate("e => e.style.transform") == "rotate(180deg)", 5, "the settings to turn")
        assert frame.evaluate("e => e.style.transform") == "rotate(-90deg)", "the window turned by hand should stay"
        centred(board, ".pc-frame", "the window turned by hand")
        board.screenshot(path=os.path.join(OUT, "picture-choice-settings.png"))
        # A dependent setting in the settings window (D-245): Baskets to win only for a harvest.
        board.keyboard.press("Escape")
        frame.wait_for(state="detached")
        a("POST", "/face", {"edge": "south"})
        assert board.locator(".game-rules .row", has_text="Baskets to win").count() == 0
        board.click(".game-rules [data-setting=mode][data-value=harvest]")
        board.locator(".game-rules .row", has_text="Baskets to win").wait_for()
        board.click(".game-rules [data-setting=mode][data-value=stroll]")
        board.locator(".game-rules .row", has_text="Baskets to win").wait_for(state="detached")
        # Once the game starts the window goes, and the row is locked: the orchard as text, no button.
        row.click()
        board.locator(".overlay.picture-choice").wait_for()
        a("POST", "/ai", {})
        wait(lambda: a("GET", "/state")["phase"] == "ready" and all(pl["ready"] for pl in a("GET", "/state")["players"] if pl["seat"] is not None), 5, "the AI player ready")
        a("POST", "/game/start", {})
        board.locator(".overlay.picture-choice").wait_for(state="detached")
        board.locator(".game-rules.locked").wait_for()
        assert board.locator(".game-rules [data-setting-pictures]").count() == 0
        assert "Ivy Court" in board.locator(".game-rules.locked .row", has_text="Orchard").inner_text()
        a("POST", "/game/end", {})
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: the picture choice opens a window of cards that turns, scrolls and picks, centred at every edge; the pulldown stays centred")
