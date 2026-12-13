"""Browser check of the time per move (D-395): the time a player had their move in front of them.
  python3 scripts/e2e/pace.py out/

A Table Host of its own (port 8147). Ann on a phone and an AI player play Coin Flip, three rounds. Ann guesses round 1
at once; her phone goes away right after (the page closes, as a locked phone's does) and the AI player guesses round 2
while she is away. Eight seconds later her phone is back and she guesses at once, then round 3 at once. Awards and
Results on the board shows a short time per move and longest move for Ann: the eight seconds away are not counted
(before D-395 her round-2 move took them all). The log has her phone going away and coming back.
"""
import json, os, re, sys, time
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

# ---------- the turn clock waits for the board (D-396) ----------
BASE2 = "http://127.0.0.1:8148"
KEY2 = "pacek2"
ROUND_S = 8
BOARD_S = 6
b2 = table_api(BASE2, KEY2)
# The AI player waits 2 s before its first guess, so Ann guesses round 1 first and its guess ends the round.
proc = start_table(8148, TABLE_KEY=KEY2, PUBLIC_URL=BASE2, AI_DELAY_MS="2000")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board 2")
        # The board's socket through the page: its "idle" for the flip that ends round 1 is held back (a slow board).
        slow = {"seq": None, "held": [], "server": None}

        def route(ws):
            server = ws.connect_to_server()
            slow["server"] = server

            def down(m):
                d = json.loads(m) if isinstance(m, str) else None
                if d and d.get("ch") == "game" and d.get("type") == "board" and slow["seq"] is None:
                    if any(e.get("name") == "coinFlipped" for e in d["payload"].get("events") or []):
                        slow["seq"] = d["payload"]["seq"]
                ws.send(m)

            def up(m):
                d = json.loads(m) if isinstance(m, str) else None
                if d and d.get("ch") == "game" and d.get("type") == "idle" and slow["seq"] is not None and d["payload"]["seq"] >= slow["seq"] and slow["held"] is not None:
                    slow["held"].append(m)
                    return
                server.send(m)

            server.on_message(down)
            ws.on_message(up)

        board.route_web_socket("**/ws", route)
        board.goto(BASE2 + "/board/")
        ann = br.new_page(viewport={"width": 390, "height": 844})
        watch(ann, "Ann 2")
        join_deck(ann, b2("GET", "/join")["url"], "Ann")
        b2("POST", "/ai", {})
        b2("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 3, "roundSeconds": ROUND_S}})
        start_game([ann], b2)
        ann.click("[data-guess=heads]:not([disabled])")  # Ann first; the AI player's guess ends round 1
        # (Waiting in the browser, so the socket's messages go through meanwhile.)
        for _ in range(100):
            if slow["seq"] is not None:
                break
            board.wait_for_timeout(100)
        assert slow["seq"] is not None, "the flip on the board"
        board.wait_for_timeout(BOARD_S * 1000)  # the board shows the flip for 6 s
        assert "round 1" in ann.text_content(".cf-round").lower(), "the phone gets round 2 only once the board has shown the flip"
        held, slow["held"] = slow["held"], None
        assert held, "the board's idle for the flip was held back"
        for m in held:
            slow["server"].send(m)
        ann.wait_for_selector(".cf-round:has-text('Round 2')")
        clock = lambda: int(re.search(r"(\d+) s", ann.text_content(".cf-clock")).group(1))
        ann.wait_for_selector(".cf-clock span", timeout=3000)
        first = clock()
        print(f"pace: round 2 reaches the phone with {first} s on its countdown")
        assert first >= ROUND_S - 1, f"the 6 s on the board took time from round 2: {first} s"
        # The countdown is the time really left: at 3 s the round is still open and her guess counts for round 2.
        ann.wait_for_function("() => /(^|\\D)3 s/.test(document.querySelector('.cf-clock')?.textContent ?? '')", timeout=ROUND_S * 1000)
        ann.click("[data-guess=tails]:not([disabled])")
        ann.wait_for_selector(".cf-last:has-text('Round 2 came up')", timeout=5000)
        last = ann.inner_text(".cf-last")
        ann.screenshot(path=os.path.join(OUT, "pace-turn-clock.png"))
        assert "you picked tails" in last, f"round 2 ran out before the phone's countdown did: {last}"
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("pace: ok")
