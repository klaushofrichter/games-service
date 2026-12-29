"""Browser check: starting without waiting for everyone's Ready (D-499).
  python3 scripts/e2e/force_start.py out/

A Table Host of its own (port 8134). Ann is ready, Ben is not, Cleo's phone is away. Start game is grey: a tap says who it
waits for, a drawing of the screen anew doesn't end a long press, and that asks, naming both. Cancel leaves everything as
it was; Start anyway starts the game: Ben's phone says so and plays, Ann's says nothing, and the board offers to exchange
Cleo. What the game itself needs can't be forced: with nobody seated there is nothing to hold.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
BASE = "http://127.0.0.1:8134"
a = table_api(BASE, "forcek")

proc = start_table(8134, TABLE_KEY="forcek", PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 5, "roundSeconds": 0}})
        board.wait_for_selector("[data-start][disabled]")
        assert board.locator(".hold-start:not([data-short])").count() == 0, "a game without players can be forced"
        phones = {}
        for name in ("Ann", "Ben", "Cleo"):
            ctx = br.new_context(viewport={"width": 390, "height": 844})
            phones[name] = ctx.new_page()
            watch(phones[name], name)
            join_deck(phones[name], a("GET", "/join")["url"], name)
        phones["Ann"].click("#ready")
        phones["Cleo"].context.close()
        wait(lambda: any(x["name"] == "Cleo" and not x["connected"] for x in a("GET", "/state")["players"]), 10, "Cleo's phone to be away")
        board.wait_for_selector(".hold-start:not([data-short])")
        # A tap: who it waits for.
        r = board.locator(".hold-start").bounding_box()
        x, y = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
        board.mouse.click(x, y)
        board.wait_for_selector(".toast:has-text('Waiting for Ben and Cleo')")
        board.screenshot(path=os.path.join(OUT, "force-hint.png"))

        def hold(n):
            board.mouse.move(x, y)
            board.mouse.down()
            board.wait_for_timeout(200)
            a("POST", "/game/settings", {"settings": {"rounds": 5 + n % 2}})  # the screen is drawn anew
            board.wait_for_timeout(600)
            board.mouse.up()
            d = board.locator(".dialog:has-text('Start without waiting?')")
            d.wait_for(timeout=3000)
            return d

        d = hold(1)
        words = d.inner_text()
        assert "Ben has not tapped Ready" in words and "Cleo is away" in words and "Ann" not in words, words
        board.screenshot(path=os.path.join(OUT, "force-ask.png"))
        d.locator("[data-x=no]").click()
        assert a("GET", "/state")["phase"] == "ready", "Cancel started the game"
        hold(2).locator("[data-x=yes]").click()
        wait(lambda: a("GET", "/state")["phase"] == "active", 5, "the game to start")
        phones["Ben"].wait_for_selector(".deck-toast.on:has-text('The game was started at the table')", timeout=3000)
        phones["Ben"].screenshot(path=os.path.join(OUT, "force-phone.png"))
        assert "started" not in phones["Ann"].locator(".deck-toast").inner_text(), "Ann was ready and needs no word"
        phones["Ben"].wait_for_selector("[data-guess=heads]")
        board.wait_for_selector("#away-layer .away-card:has-text('Cleo')", timeout=5000)
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("force_start: ok")
