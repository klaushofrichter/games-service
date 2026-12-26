"""Browser check: a game started from elsewhere (the board control API) closes a window still choosing a game (D-486).
  python3 scripts/e2e/choosing.py [out-dir]

A Table Host of its own (port 8127) with one phone. Pachisi's window is open on the board while Coin Flip is chosen
and started over the API: the window goes, Coin Flip runs, and the window's settings are not sent.
"""
import sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, pick_game, start_table, table_api, wait, watch

BASE = "http://127.0.0.1:8127"
KEY = "choosek"
a = table_api(BASE, KEY)
proc = start_table(8127, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        phone = br.new_page(viewport={"width": 402, "height": 680})
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        a("POST", "/ai", {})
        pick_game(board, "pachisi")
        window = board.locator(".dialog-backdrop", has_text="Choose this game")
        window.wait_for()
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {}})
        assert window.count() == 1, "the window went before the game started"
        phone.click("#ready")
        wait(lambda: next(x for x in a("GET", "/state")["players"] if x["name"] == "Ann")["ready"], 5, "Ann to be ready")
        a("POST", "/game/start")
        wait(lambda: window.count() == 0, 5, "the choosing window to close over the running game")
        st = a("GET", "/state")
        assert (st["phase"], st["game"]["id"]) == ("active", "coin-flip"), st["phase"]
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: a game started from elsewhere closes the window that was choosing one")
