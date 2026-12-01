"""Browser check of "Play from the board" (D-175), a developer setting: switched on under Developer settings, the
board moves into a page with one player's deck beside it, laid out like a remote player's page; the deck takes a seat
without a phone or join code, its name typed on the board's name keyboard (D-367; Change name too, and a real keyboard
still types), also with a stale session saved (no warning, D-218); the QR code goes and a phone with the code is turned away; the player plays a game of
Coin Flip from the deck against an AI, handed to an AI player mid-game and taking the seat back as before (D-222); Hide and Show fold the deck; Fullscreen takes the whole page, deck included
(D-184), and switching it on or off in fullscreen asks for a tap to return to fullscreen (D-299); switched off, the board is alone again and the
player stays at the table.
A Table Host of its own (port 8139), without the cloud service.
  python3 scripts/e2e/board_deck.py out/
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import errors, players, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
BASE = "http://127.0.0.1:8139"
proc = start_table(8139, TABLE_KEY="k", PUBLIC_URL=BASE, AI_DELAY_MS="200")


a = table_api(BASE)


try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page(viewport={"width": 1600, "height": 900}, has_touch=True)   # the table's screen is a touchscreen
        watch(page, "board")
        page.goto(BASE + "/board/")
        page.wait_for_selector("text=Pick a game")
        assert page.locator("aside.join img").count() == 1, "the QR code shows before"
        # A session saved by an earlier run that the table no longer knows (it restarted): the deck shows its name form
        # without "session expired; scan the QR code" (D-218).
        page.evaluate("() => localStorage.setItem('gametable.board-deck.' + location.host, 'from-an-earlier-run')")

        # Developer settings › Play from the board: the board moves into the page with the deck beside it. Switched on in
        # fullscreen, the new page asks for a tap to return to fullscreen, and that tap does nothing else (D-299).
        # With "Hide the mouse pointer in fullscreen" on (D-296), the deck beside the board hides it too.
        page.evaluate("() => localStorage.setItem('gametable.hidePointer', '1')")
        page.evaluate("() => document.documentElement.requestFullscreen()")
        wait(lambda: page.evaluate("() => !!document.fullscreenElement"), 5, "the board to go fullscreen")
        page.click("#tools-button")
        page.click(".overlay.advanced [data-adv=board-deck]")
        page.wait_for_url("**/board/play.html", timeout=10000)
        board = page.frame_locator("#board")
        deck = page.frame_locator("#deck")
        board.locator("text=Pick a game").wait_for(timeout=15000)
        board.locator("#fullscreen-hint").wait_for(timeout=5000)
        assert page.evaluate("() => document.fullscreenElement") is None
        # With a finger, as at the table: a browser lets a page go fullscreen when the finger lifts, not when it touches.
        tile = board.locator("button.tile").first.bounding_box()
        page.touchscreen.tap(tile["x"] + tile["width"] / 2, tile["y"] + tile["height"] / 2)
        wait(lambda: page.evaluate("() => document.fullscreenElement === document.documentElement"), 5, "a finger's tap to bring fullscreen back")
        board.locator("#fullscreen-hint").wait_for(state="detached", timeout=5000)  # (it goes on fullscreenchange, a moment later)
        page.wait_for_timeout(300)
        assert board.locator("#overlay-root > *").count() == 0, "the tap that returned to fullscreen also chose a game"
        deck_cursor = lambda: page.evaluate("() => { const d = document.getElementById('deck').contentDocument; return getComputedStyle(d.body).cursor; }")
        wait(lambda: deck_cursor() == "none", 5, "the deck to hide the mouse pointer in fullscreen")
        page.evaluate("() => document.exitFullscreen()")
        wait(lambda: page.evaluate("() => document.fullscreenElement === null"), 5, "the page to leave fullscreen")
        wait(lambda: deck_cursor() != "none", 5, "the deck to show the mouse pointer again out of fullscreen")
        assert board.locator("aside.join img").count() == 0, "no QR code while played from the board"
        board.locator("aside.join.board-deck").wait_for()
        assert board.locator("aside.join.board-deck button").count() == 0, "the lobby's own invite is enough (D-240)"

        # The deck takes a seat with a name, without a join code.
        deck.locator("input[name=name]").wait_for(timeout=10000)
        page.wait_for_timeout(300)
        assert deck.locator("#top").inner_text().strip() == "", f"a warning over the name form: {deck.locator('#top').inner_text()}"
        # A name to start with (D-245), as a phone that scans the code gets.
        wait(lambda: deck.locator("input[name=name]").input_value().startswith("Player "), 5, "the name field to start with Player N")
        # The table's touchscreen has no keyboard of its own: a tap on the deck's name field opens the board's name
        # keyboard, and "Use this name" there takes the seat (D-367).
        deck.locator("input[name=name]").click()
        pad = board.locator(".key-pad.name-pad")
        pad.wait_for(timeout=5000)
        assert pad.locator("h2").inner_text() == "Your name"
        pad.locator("[data-clear]").click()
        for k in "Dev":
            pad.locator(f'[data-key="{k}"]').click()
        page.screenshot(path=os.path.join(OUT, "board-deck-name-keyboard.png"))
        pad.locator("[data-save]").click()
        wait(lambda: "Dev" in players(a), 10, "Dev at the table")
        assert pad.count() == 0, "the board's name keyboard is still open"
        assert players(a)["Dev"]["location"] == "local"
        page.screenshot(path=os.path.join(OUT, "board-deck-lobby.png"))
        # Before a game is chosen, Leave sits beside Change name (D-245); Change name opens at the top, so a phone's
        # keyboard leaves its field in view, with room for the field's focus frame.
        assert deck.locator(".who-actions [data-leave]").count() == 1, "no Leave beside Change name"
        deck.locator("[data-rename]").click()
        field = deck.locator(".rules-modal.top input[name=name]")
        field.wait_for(timeout=5000)
        box, vh = field.bounding_box(), page.viewport_size["height"]
        assert box["y"] < vh / 3, f"the name field at {box['y']:.0f} of {vh}, not in the top third"
        clipped = deck.locator(".rules-modal .rules-body").evaluate("""b => { const i = b.querySelector('input').getBoundingClientRect(), r = b.getBoundingClientRect();
          return i.top - 3 < r.top || i.left - 3 < r.left || i.right + 3 > r.right; }""")
        assert not clipped, "the field's focus frame is cut off by the sheet"
        page.screenshot(path=os.path.join(OUT, "board-deck-rename.png"))
        # Change name opens the board's name keyboard at once (D-367); its name is saved, and the sheet closes.
        pad.wait_for(timeout=5000)
        pad.locator("[data-clear]").click()
        for k in "Deb":
            pad.locator(f'[data-key="{k}"]').click()
        pad.locator("[data-save]").click()
        wait(lambda: "Deb" in players(a) and "Dev" not in players(a), 10, "Dev renamed Deb on the board's keyboard")
        wait(lambda: deck.locator(".rules-modal").count() == 0, 5, "the Change name sheet to close")
        # A real keyboard still types in the deck's field; once the sheet is gone, so is the board's keyboard.
        deck.locator("[data-rename]").click()
        pad.wait_for(timeout=5000)
        deck.locator(".rules-modal input[name=name]").fill("Dev")
        deck.locator(".rules-modal button[type=submit]").click()
        wait(lambda: "Dev" in players(a), 10, "Deb renamed Dev on a real keyboard")
        wait(lambda: pad.count() == 0, 5, "the board's name keyboard to close with the sheet")
        # Closing the sheet without a name closes the board's keyboard too.
        deck.locator("[data-rename]").click()
        pad.wait_for(timeout=5000)
        deck.locator(".rules-modal [data-close]").first.click()
        wait(lambda: pad.count() == 0, 5, "the board's name keyboard to close with the sheet")

        # A phone with the join code is turned away.
        phone = b.new_page(viewport={"width": 390, "height": 844})
        watch(phone, "phone")
        phone.goto(a("GET", "/join")["url"])
        phone.fill("input[name=name]", "Phone")
        phone.click("button[type=submit]")
        phone.wait_for_selector("text=played from its board", timeout=10000)
        assert "Phone" not in players(a)

        # A game of Coin Flip, played from the deck beside the board.
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 3, "roundSeconds": 0}})
        deck.locator("#ready").click()
        wait(lambda: all(x["ready"] for x in players(a).values()), 10, "everyone ready")
        a("POST", "/game/start", {})
        deck.locator("[data-guess=heads]:not([disabled])").first.click(timeout=20000)
        page.wait_for_timeout(1500)
        # D-222: the board hands Dev's seat to an AI player ("Dev (AI)"); the deck offers the seat back, and takes it as
        # Dev, without the name form.
        seat = players(a)["Dev"]["seat"]
        a("POST", "/exchange", {"seat": seat, "kind": "ai"})
        deck.locator("[data-board-again]:has-text('Take your seat back')").wait_for(timeout=10000)
        page.screenshot(path=os.path.join(OUT, "board-deck-seat-back.png"))
        deck.locator("[data-board-again]").click()
        wait(lambda: players(a).get("Dev", {}).get("seat") == seat and "Dev (AI)" not in players(a), 15, "Dev back in the seat")
        assert deck.locator("input[name=name]").count() == 0, "the name form after taking the seat back"
        end = time.time() + 60
        while a("GET", "/state")["phase"] != "finished" and time.time() < end:
            guess = deck.locator("[data-guess=heads]:not([disabled])")
            if guess.count():
                guess.first.click()
            page.wait_for_timeout(500)
        wait(lambda: a("GET", "/state")["phase"] == "finished", 5, "the game to finish")
        page.screenshot(path=os.path.join(OUT, "board-deck-game.png"))

        # The deck scrolls for a finger (D-306): the table's touchscreen may reach the browser as a mouse, so a drag
        # with the mouse scrolls the deck's page, and is not a tap on what it started on.
        size = page.viewport_size
        page.set_viewport_size({"width": size["width"], "height": 380})
        frame = page.frame(url=lambda u: "/deck/" in u)
        frame.evaluate("() => { const f = document.createElement('div'); f.id = 'e2e-tall'; f.style.height = '900px'; document.getElementById('app').appendChild(f); scrollTo(0, 0); }")
        box = page.locator("#deck").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] - 40
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y - 150, steps=6)
        page.mouse.up()
        moved = frame.evaluate("() => document.scrollingElement.scrollTop")
        assert moved >= 100, f"a drag on the deck beside the board scrolled it by {moved}"
        frame.evaluate("() => { document.getElementById('e2e-tall').remove(); scrollTo(0, 0); }")
        page.set_viewport_size(size)

        # Hide and Show fold the deck, as on a remote player's page.
        page.click("#deck-min")
        page.wait_for_selector("#play.deck-min")
        page.click("#deck-min")
        page.wait_for_selector("#play:not(.deck-min)")

        # Fullscreen from the board's settings takes the whole page, board and deck (D-184), not just the board's frame,
        # which would cover the deck.
        board.locator("#settings-button").click()
        board.locator(".overlay.settings [data-fs]").click()
        wait(lambda: page.evaluate("() => document.fullscreenElement === document.documentElement"), 5, "the page to go fullscreen")
        box = page.locator("#deck-wrap").bounding_box()
        assert box and box["width"] > 300 and box["x"] + box["width"] <= 1600, f"the deck is not on screen in fullscreen: {box}"
        board.locator(".overlay.settings [data-fs]", has_text="Leave fullscreen").wait_for()  # (drawn anew when the page has gone fullscreen)
        page.screenshot(path=os.path.join(OUT, "board-deck-fullscreen.png"))
        board.locator(".overlay.settings [data-fs]").click()
        wait(lambda: page.evaluate("() => document.fullscreenElement === null"), 5, "the page to leave fullscreen")
        board.locator(".overlay.settings [data-close-overlay]").first.click()

        # Switched off in fullscreen: the board is alone again, with its QR code, and a key returns to fullscreen; the
        # player stays.
        page.evaluate("() => document.documentElement.requestFullscreen()")
        wait(lambda: page.evaluate("() => !!document.fullscreenElement"), 5, "the page to go fullscreen")
        a("POST", "/developer", {"boardDeck": False})
        page.wait_for_url("**/board/", timeout=10000)
        page.wait_for_selector("aside.join img", timeout=15000)
        page.wait_for_selector("#fullscreen-hint")
        page.keyboard.press("Space")
        wait(lambda: page.evaluate("() => document.fullscreenElement === document.documentElement"), 5, "a key to bring fullscreen back")
        # (the hint goes on the browser's fullscreenchange event, a moment after the page is fullscreen)
        page.wait_for_selector("#fullscreen-hint", state="detached", timeout=5000)
        assert players(a)["Dev"]["location"] == "local"
        b.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("board-deck: ok")
