"""Browser check: what is on screen fits what happens (D-489).
  python3 scripts/e2e/stale_windows.py [out-dir]

A Table Host of its own (port 8129). An AI player's window open in the lobby closes when the game starts. The board
tells the table that it is ready only once the game's own board has loaded (it is held back here). A phone on its Table
tab whose deck opens in a second window says so.
"""
import sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, start_table, table_api, wait, watch

BASE = "http://127.0.0.1:8129"
KEY = "stalek"
a = table_api(BASE, KEY)
proc = start_table(8129, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.add_init_script("""window.idles = 0; const send = WebSocket.prototype.send;
          WebSocket.prototype.send = function (d) { if (String(d).includes('"idle"')) idles++; return send.call(this, d); };""")
        board.goto(BASE + "/board/")
        ctx = br.new_context(viewport={"width": 390, "height": 680})
        phone = ctx.new_page()
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {}})
        phone.click("#ready")
        wait(lambda: next(x for x in a("GET", "/state")["players"] if x["name"] == "Ann")["ready"], 5, "Ann to be ready")
        board.locator(".seat.ai").click()
        board.locator("[data-config]").first.click()
        window = board.locator(".dialog-backdrop")
        window.wait_for()
        held = []
        board.route("**/games/coin-flip/board.js*", lambda r: held.append(r))
        before = board.evaluate("idles")
        with board.expect_request("**/games/coin-flip/board.js*", timeout=5000):
            a("POST", "/game/start")
        wait(lambda: window.count() == 0, 5, "the AI player's window to close over the running game")
        board.wait_for_timeout(500)
        assert board.evaluate("idles") == before, "the board said it was ready before the game's board had loaded"
        held[0].continue_()
        wait(lambda: board.evaluate("idles") > before, 5, "the board to be ready")

        phone.click("#tab-table")
        phone.wait_for_selector("#body", state="hidden")
        second = ctx.new_page()
        watch(second, "second")
        second.goto(BASE + "/deck/")
        phone.get_by_text("Your deck is open in another window").wait_for(state="visible", timeout=5000)
        assert not phone.locator("#table").is_visible(), "the table's tab stayed"
        phone.click("[data-action=deck-here]")
        phone.wait_for_selector("#tab-game")
        second.get_by_text("Your deck is open in another window").wait_for(state="visible", timeout=5000)
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: windows and notices follow the game")
