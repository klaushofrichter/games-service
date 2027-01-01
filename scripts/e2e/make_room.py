"""Browser check of a table that has removed one player too many (D-519), as Klaus had it.
  python3 scripts/e2e/make_room.py out/

Five players; one goes by the window beside their name, two more in Make room for Four in a Row, which takes exactly two:
- Make room asks before a person goes, and not for an AI player (D-579);
- Make room says that one more is needed, and + AI player there adds one; removed again, the game can be chosen all the same;
- the phone says why it can't start although its player is ready, and the chosen game's screen offers + AI player in brass;
- *Start game*, tapped or held, says that a player is missing and can add an AI player;
- with the AI player added there, the words go and the game starts.
A Table Host of its own (port 8176).
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, show_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
BASE, KEY = "http://127.0.0.1:8176", "roomk"
a = table_api(BASE, KEY)
seated = lambda: len(a("GET", "/state")["players"])
proc = start_table(8176, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        a("POST", "/layout", {"seats": 6})
        board.goto(BASE + "/board/")
        phone = br.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        ben = br.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
        watch(ben, "ben")
        join_deck(ben, a("GET", "/join")["url"], "Ben")
        for _ in range(3):
            a("POST", "/ai", {})
        wait(lambda: board.locator(".seat.ai").count() == 3, 5, "three AI players at the table")
        board.locator(".seat.ai").first.click()
        board.click("#seat-menu [data-remove]")
        board.click(".dialog [data-x=yes]")
        wait(lambda: seated() == 4, 5, "the first to be gone")

        show_game(board, "four-in-a-row")
        board.click(".sc-cta [data-room=four-in-a-row]")
        room = board.locator(".dialog.room")

        # A person: asked first. Cancelled, they stay; confirmed, they go.
        for answer, left in (("no", 4), ("yes", 3)):
            room.locator(".row", has_text="Ben").locator("[data-out]").click()
            asks = board.locator(".dialog", has_text="Remove Ben?")
            asks.wait_for()
            assert seated() == 4 and "scan the QR code again" in asks.inner_text(), asks.inner_text()
            board.screenshot(path=os.path.join(OUT, "make-room-asks.png"))
            asks.locator(f"[data-x={answer}]").click()
            asks.wait_for(state="detached")
            wait(lambda: seated() == left and room.locator("[data-out]").count() == left, 5, f"{left} at the table")

        def out(left):
            room.locator("[data-out]").last.click()
            wait(lambda: seated() == left and room.locator("[data-out]").count() == left, 5, f"{left} at the table")

        out(2)
        assert "The players fit now" in room.inner_text() and room.locator("[data-x=ai]").count() == 0, room.inner_text()
        out(1)
        assert "One more player is needed" in room.inner_text() and "fit now" not in room.inner_text(), room.inner_text()
        board.screenshot(path=os.path.join(OUT, "make-room-one-more.png"))
        room.locator("[data-x=ai]").click()
        wait(lambda: "The players fit now" in room.inner_text(), 5, "the AI player added in the window")
        out(1)
        room.locator("[data-x=choose]").click()
        board.click(".dialog [data-x=yes]")

        # Chosen with one player: ready, and told why nothing starts.
        board.locator(".main.waiting").wait_for()
        phone.locator("#ready").click()
        phone.wait_for_selector(".ready-status.ok")
        assert "It can't start yet" in phone.inner_text(".ready-needs") and "one more" in phone.inner_text(".ready-needs"), phone.inner_text(".ready-needs")
        assert board.locator("[data-start]").is_disabled() and board.locator(".main.waiting [data-add-ai].primary").count() == 1
        phone.screenshot(path=os.path.join(OUT, "make-room-phone.png"))
        # Start, tapped or held: it says what is missing, and can add the AI player (cancelled the first time).
        for hold in (60, 900):
            r = board.locator(".hold-start").bounding_box()
            board.mouse.move(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
            board.mouse.down()
            board.wait_for_timeout(hold)
            board.mouse.up()
            said = board.locator(".dialog-backdrop .dialog")
            said.wait_for()
            assert "A player is missing" in said.inner_text() and "one more" in said.inner_text(), said.inner_text()
            assert board.locator(".dialog-backdrop").count() == 1, "it says so twice"
            board.screenshot(path=os.path.join(OUT, "make-room-start.png"))
            said.locator("[data-x=no]" if hold < 500 else "[data-x=yes]").click()
        phone.wait_for_selector(".ready-needs", state="detached", timeout=5000)
        assert phone.locator(".ready-status.ok").count() == 1
        board.locator(".main.waiting [data-start]:not([disabled])").click()
        wait(lambda: a("GET", "/state")["phase"] == "active", 10, "the game to start")
        br.close()
finally:
    proc.terminate()
    proc.wait()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: one player short, said in the window, on the phone and on the board")
