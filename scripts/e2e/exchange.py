"""Browser check: exchanging a seat's player during a game (D-159).
  python3 scripts/e2e/exchange.py out/

A Table Host of its own (port 8137, or PORT). Ann and Ben play Coin Flip. On the board, Settings › Players › Ben (the name, D-166):
"Someone at the table" shows a QR code and its link, and the window waits; a new phone opens the link, joins as Cleo
and takes Ben's seat (colour kept), and the window closes by itself. Then Cleo's name, "An AI player", confirmed:
"Cleo (AI)" plays the seat. Ann, now the last player at the table, for an AI: the board asks first and switches on
games without a player at the table (D-223). The board can't remove a player of the running game. Ben's phone is told why it lost the seat.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, players, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("PORT", "8137"))
BASE = f"http://127.0.0.1:{PORT}"
KEY = "exk"


a = table_api(BASE, KEY)


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        ann = br.new_page(viewport={"width": 390, "height": 844})
        watch(ann, "Ann")
        join_deck(ann, a("GET", "/join")["url"], "Ann")
        ben = br.new_page(viewport={"width": 390, "height": 844})
        join_deck(ben, a("GET", "/join")["url"], "Ben")
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 20, "roundSeconds": 0}})
        start_game([ann, ben], a)
        ben.wait_for_selector("[data-guess=heads]")
        ben_seat, ben_color = players(a)["Ben"]["seat"], players(a)["Ben"]["color"]
        # A running game keeps its players.
        try:
            a("DELETE", f"/players/{players(a)['Ben']['id']}")
            raise AssertionError("the board removed a player of the running game")
        except AssertionError:
            raise
        except Exception:
            pass  # refused (409): a running game keeps its players

        # D-272: a board opened during the game (a reload) still knows the game's AI, so the exchange offers one, and
        # Advanced › Versions names the game being played first.
        board.reload()
        board.wait_for_selector("#settings-button")
        board.click("#settings-button")
        board.click(f".overlay.settings [data-exchange='{players(a)['Ben']['id']}']")
        board.wait_for_selector(".overlay.exchange [data-ex=ai]", timeout=5000)
        board.click(".overlay.exchange [data-close-overlay]")
        board.click(".overlay.settings [data-close-overlay]")
        board.wait_for_selector(".overlay", state="detached")
        board.click("#tools-button")
        board.wait_for_selector(".overlay .versions")
        v = board.inner_text(".overlay .versions")
        assert "This game" in v and "Coin Flip" in v, v
        board.click(".overlay [data-close-overlay]")
        board.wait_for_selector(".overlay", state="detached")

        board.click("#settings-button")
        board.wait_for_selector(".overlay.settings [data-exchange]")
        board.screenshot(path=os.path.join(OUT, "exchange-settings.png"))
        board.click(f".overlay.settings [data-exchange='{players(a)['Ben']['id']}']")
        board.wait_for_selector(".overlay.exchange [data-ex=local]")
        board.screenshot(path=os.path.join(OUT, "exchange-choices.png"))
        board.click(".overlay.exchange [data-ex=local]")
        board.wait_for_selector(".overlay.exchange .join-big img")
        board.wait_for_timeout(400)
        board.screenshot(path=os.path.join(OUT, "exchange-qr.png"))
        url = a("GET", "/state")["exchange"]["url"]
        assert a("GET", "/state")["pause"]["reason"] == "exchange"  # the game holds while the window is open (D-352)
        assert board.locator(".overlay.exchange").inner_text().count("Waiting for the new player") == 1
        cleo = br.new_page(viewport={"width": 390, "height": 844})
        watch(cleo, "Cleo")
        cleo.goto(url)
        cleo.fill("input[name=name]", "Cleo")
        cleo.click("button[type=submit]")
        cleo.wait_for_selector("#tab-table")  # straight into the game
        board.wait_for_selector(".overlay.exchange", state="detached", timeout=5000)
        cl = players(a)["Cleo"]
        assert cl["seat"] == ben_seat and cl["color"] == ben_color, cl
        assert "Ben" not in players(a)
        ben.wait_for_selector("text=Your seat went to someone else", timeout=5000)  # Ben's phone: told why it lost the seat
        cleo.wait_for_selector("[data-guess=heads]", timeout=5000)
        # Cleo for an AI player.
        if not board.locator(".overlay.settings").count():
            board.click("#settings-button")
        board.click(f".overlay.settings [data-exchange='{cl['id']}']")
        board.click(".overlay.exchange [data-ex=ai]")
        board.locator("button", has_text="Exchange").last.click()
        wait(lambda: players(a).get("Cleo (AI)", {}).get("seat") == ben_seat, 10, "Cleo (AI) in the seat")
        wait(lambda: a("GET", "/state")["phase"] == "active", 5, "the game to go on once the exchange window closed (D-352)")
        # D-223: Ann is now the last player at the table. Exchanging her asks first, says the developer setting goes on,
        # and switches it on with the exchange, so the next game can start without anyone at the table.
        assert a("GET", "/state")["developer"]["allowNoLocalPlayer"] is False
        if not board.locator(".overlay.settings").count():
            board.click("#settings-button")
        board.click(f".overlay.settings [data-exchange='{players(a)['Ann']['id']}']")
        # The choice itself says so before it is picked (D-272).
        board.wait_for_selector(".overlay.exchange [data-ex=ai]")
        assert "switches on the developer setting" in board.inner_text(".overlay.exchange [data-ex=ai]")
        board.click(".overlay.exchange [data-ex=ai]")
        board.wait_for_selector(".dialog >> text=the last player at the table", timeout=5000)
        assert "“Games without a player at the table”, so it is switched on now" in board.inner_text(".dialog")
        board.screenshot(path=os.path.join(OUT, "exchange-last-player.png"))
        board.locator("button", has_text="Exchange").last.click()
        wait(lambda: "Ann (AI)" in players(a), 10, "Ann (AI) in the seat")
        assert a("GET", "/state")["developer"]["allowNoLocalPlayer"] is True, "the developer setting stayed off"
        wait(lambda: a("GET", "/state")["phase"] == "active", 5, "the game to go on once the exchange window closed (D-352)")
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("exchange: ok")
