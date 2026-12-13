"""Browser check of the time per move (D-395): the time a player had their move in front of them.
  python3 scripts/e2e/pace.py out/

A Table Host of its own (port 8147). Ann on a phone and an AI player play Coin Flip, three rounds. Ann guesses round 1
at once; her phone goes away right after (the page closes, as a locked phone's does) and the AI player guesses round 2
while she is away. Eight seconds later her phone is back and she guesses at once, then round 3 at once. Awards and
Results on the board shows a short time per move and longest move for Ann: the eight seconds away are not counted
(before D-395 her round-2 move took them all). The log has her phone going away and coming back.
"""
import json, os, sys, time
from playwright.sync_api import sync_playwright
from common import errors, join_deck, start_game, start_table, table_api, table_down, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
BASE = "http://127.0.0.1:8147"
KEY = "pacek"
AWAY_S = 8

a = table_api(BASE, KEY)


def seconds(cell):
    """ "1.3 s" or "12 s" → 1.3, 12.0."""
    return float(cell.split()[0])


proc = start_table(8147, TABLE_KEY=KEY, PUBLIC_URL=BASE, AI_DELAY_MS="200")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        ann_ctx = br.new_context(viewport={"width": 390, "height": 844})
        ann = ann_ctx.new_page()
        watch(ann, "Ann")
        join_deck(ann, a("GET", "/join")["url"], "Ann")
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 3, "roundSeconds": 0}})
        start_game([ann], a)
        ann.click("[data-guess=heads]:not([disabled])")

        # Her phone goes away before her next turn; the AI player guesses round 2 meanwhile.
        with table_down():
            ann.close()
        wait(lambda: any(pl["name"] == "Ann" and not pl["connected"] for pl in a("GET", "/state")["players"]), 5, "Ann's phone away")
        time.sleep(AWAY_S)

        # Back (the same browser, so the same session), and she guesses at once: rounds 2 and 3.
        ann = ann_ctx.new_page()
        watch(ann, "Ann again")
        ann.goto(BASE + "/deck/")
        ann.click("[data-guess=tails]:not([disabled])", timeout=15000)
        wait(lambda: a("GET", "/state")["phase"] in ("active", "finished"), 5, "the game going on")
        ann.click("[data-guess=heads]:not([disabled])", timeout=15000)
        wait(lambda: a("GET", "/state")["phase"] == "finished", 20, "the game to end")

        board.wait_for_selector("#stats-button:not([hidden])", timeout=20000)
        board.click("#stats-button")
        board.wait_for_selector(".overlay.statistics .stats-table.play")
        rows = board.evaluate("""() => [...document.querySelectorAll('.overlay.statistics .stats-table.play tr')]
            .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())).filter((r) => r.length)""")
        board.screenshot(path=os.path.join(OUT, "pace-statistics.png"))
        ann_row = next(r for r in rows if r[0] == "Ann")
        print("pace: Ann's row", json.dumps(ann_row))
        assert ann_row[1] == "3", f"three moves for Ann: {ann_row}"
        # Each guess came within moments of her phone having the round in front of it; the time away is not counted.
        assert seconds(ann_row[3]) < AWAY_S / 2, f"Ann's longest move counts her time away: {ann_row}"
        assert seconds(ann_row[2]) < AWAY_S / 3, f"Ann's time per move counts her time away: {ann_row}"
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("pace: ok")
