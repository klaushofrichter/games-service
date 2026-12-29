"""Browser check: what is on screen fits what happens (D-489, D-490).
  python3 scripts/e2e/stale_windows.py [out-dir]

A Table Host of its own (port 8129). An AI player's window open in the lobby closes when the game starts. The board
tells the table that it is ready only once the game's own board has loaded (it is held back here). A phone on its Table
tab whose deck opens in a second window says so. A tap on a seat counts when the lobby changes under the finger. The
board loads its page anew for another version of a game it has shown. Windows name themselves to a screen reader.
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
        newer = []  # with something in it, the board hears of another version of Coin Flip
        def table(ws):
            server = ws.connect_to_server()
            version = next(g for g in a("GET", "/games") if g["id"] == "coin-flip")["version"]
            server.on_message(lambda m: ws.send(m.replace(f'"version":"{version}"', '"version":"2099.1.1.1"') if newer else m))
        board.route_web_socket("**/ws", table)
        board.goto(BASE + "/board/")
        ctx = br.new_context(viewport={"width": 390, "height": 680})
        phone = ctx.new_page()
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {}})
        phone.click("#ready")
        wait(lambda: next(x for x in a("GET", "/state")["players"] if x["name"] == "Ann")["ready"], 5, "Ann to be ready")
        box = board.locator(".seat.ai").bounding_box()
        board.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        board.mouse.down()
        ai = next(x for x in a("GET", "/state")["players"] if x["kind"] == "ai")
        a("POST", f"/players/{ai['id']}/color", {"color": next(c for c in ("#5fb7e8", "#9d6bf0") if c != ai.get("color"))})
        a("POST", "/ai", {})
        board.wait_for_function("document.querySelectorAll('.seat.ai').length === 2")
        board.mouse.up()
        board.locator(".seat.selected").wait_for(timeout=3000)
        board.locator("#seat-menu [data-remove]").click()  # (asks first, in a window)
        window = board.locator(".dialog-backdrop")
        window.wait_for()
        assert board.get_by_role("dialog", name=ai["name"]).count() == 1, "the window has no name for a screen reader"
        held = []
        board.route("**/games/coin-flip/board.js*", lambda r: held.append(r))
        before = board.evaluate("idles")
        with board.expect_request("**/games/coin-flip/board.js*", timeout=5000):
            a("POST", "/game/start")
        wait(lambda: window.count() == 0, 5, "the AI player's window to close over the running game")
        board.wait_for_timeout(500)
        assert board.evaluate("idles") == before, "the board said it was ready before the game's board had loaded"
        held[0].continue_()
        board.unroute("**/games/coin-flip/board.js*")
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

        a("POST", "/game/end")
        a("POST", "/game/close")
        board.wait_for_selector(".sc-card")
        board.evaluate("window.same = true")
        newer.append(True)
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {}})
        board.wait_for_selector(".waiting")
        assert board.evaluate("window.same === true"), "the board loaded anew before the game was shown"
        phone.click("#tab-game", timeout=2000) if phone.locator("#tab-game").count() else None
        phone.click("#ready")
        wait(lambda: next(x for x in a("GET", "/state")["players"] if x["name"] == "Ann")["ready"], 5, "Ann to be ready")
        a("POST", "/game/start")
        board.wait_for_function("window.same === undefined && document.querySelector('#game-layer')?.childElementCount > 0", timeout=8000)
        board.wait_for_timeout(700)
        board.evaluate("window.same = 'still'")
        board.wait_for_timeout(700)
        assert board.evaluate("window.same") == "still", "the board loads its page again and again"
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: windows and notices follow the game")
