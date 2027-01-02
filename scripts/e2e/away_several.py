"""Browser check: several players gone from a game at once, each with a panel at their seat (D-588).
  python3 scripts/e2e/away_several.py out/

A Table Host of its own (port 8138). Eight people play Casino, one at each seat. Three leave on their phones: their
panels say "left the game" at once, and so do their name plates. Four phones lose the connection: theirs say "connection
lost" after a while. All seven are on the screen, and none covers another, for both sides the board can face. One is
exchanged for an AI player from its panel; the other panels stay.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import errors, join_deck, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
BASE = "http://127.0.0.1:8138"
NAMES = "Ann Ben Cleo Dan Eva Finn Gus Hana".split()
LEAVE, LOSE = NAMES[1:4], NAMES[4:]
# Each panel on the screen, and which of them overlap.
FITS = """() => { const all = [...document.querySelectorAll('#away-layer .away-card')].map((e) => ({ n: e.querySelector('.who').innerText.trim(), b: e.getBoundingClientRect() }));
  return { off: all.filter(({ b }) => b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight).map((x) => x.n),
    over: all.flatMap((x, i) => all.slice(i + 1).filter((y) => x.b.left < y.b.right && y.b.left < x.b.right && x.b.top < y.b.bottom && y.b.top < x.b.bottom).map((y) => `${x.n} and ${y.n}`)) }; }"""

a = table_api(BASE, "k")
proc = start_table(8138, TABLE_KEY="k", PUBLIC_URL=BASE, GRACE_MS="1500")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        a("POST", "/layout", {"seats": 8})
        phones = {}
        for n in NAMES:
            ctx = br.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            phones[n] = ctx.new_page()
            join_deck(phones[n], a("GET", "/join")["url"], n)
        a("POST", "/game/select", {"gameId": "casino", "settings": {}})
        start_game(list(phones.values()), a)
        card = lambda n: board.locator("#away-layer .away-card", has_text=f"Exchange {n}…")
        for n in LEAVE:
            d = phones[n]
            d.click("#tab-table")
            d.click("[data-leave=game]")
            d.click(".leave-confirm")
            d.wait_for_selector("text=You left the game")
            card(n).wait_for(timeout=5000)
            assert "left the game" in card(n).inner_text() and "connection" not in card(n).inner_text(), card(n).inner_text()
        for n in LOSE:
            phones[n].context.close()
        wait(lambda: board.locator("#away-layer .away-card").count() == 7, 25, "a panel for each of the seven")
        for n in LOSE:
            assert "connection lost" in card(n).inner_text(), card(n).inner_text()
        plates = board.locator(".kit-plate", has_text="Left the game").all_inner_texts()
        assert sorted(x.split("\n")[0] for x in plates) == LEAVE, plates
        for edge in ("south", "north"):
            a("POST", "/face", {"edge": edge})
            board.wait_for_timeout(800)
            f = board.evaluate(FITS)
            assert not f["off"] and not f["over"], f"facing {edge}: {f}"
            board.screenshot(path=os.path.join(OUT, f"away-several-{edge}.png"))
        # One of them is replaced from the panel, the others wait on.
        card(LEAVE[0]).locator("button").click()
        board.click(".overlay.exchange [data-ex=ai]")
        board.locator(".dialog button", has_text="Exchange").last.click()
        wait(lambda: board.locator("#away-layer .away-card").count() == 6, 8, "the panel of the seat with a new player to go")
        assert card(LEAVE[0]).count() == 0
        assert a("GET", "/state")["phase"] == "active"
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("away_several: ok")
