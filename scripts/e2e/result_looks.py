"""Browser check: a game's own result on the phone gets the display choices (D-487), also after a reload.
  python3 scripts/e2e/result_looks.py [out-dir]

A Table Host of its own (port 8128) with a copy of Coin Flip whose deck.js shows the `prefs` its `result()` gets. A
choice made during the game shows on the phone's result, and still does when the phone loads its page anew.
"""
import json, sys
from playwright.sync_api import sync_playwright
from common import errors, games_with, join_deck, start_table, table_api, wait, watch

BASE = "http://127.0.0.1:8128"
KEY = "looksk"
a = table_api(BASE, KEY)
GAMES = games_with({"coin-flip/deck.js": lambda s: s + "\nexport function result(summary, { prefs }) { return `<div id=\"looks\">${JSON.stringify(prefs)}</div>`; }\n"})

proc = start_table(8128, TABLE_KEY=KEY, PUBLIC_URL=BASE, GAMES_DIR=GAMES, AI_DELAY_MS="50")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        phone = br.new_page(viewport={"width": 402, "height": 680})
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Ann")
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 1, "roundSeconds": 5}})
        phone.click("#ready")
        wait(lambda: next(x for x in a("GET", "/state")["players"] if x["name"] == "Ann")["ready"], 5, "Ann to be ready")
        a("POST", "/game/start")
        a("POST", "/game/prefs", {"prefs": {"field": "glass"}})
        wait(lambda: a("GET", "/state")["phase"] == "finished", 40, "the round to end")
        shown = lambda: json.loads(phone.locator("#looks").inner_text(timeout=8000))
        assert shown() == {"field": "glass"}, shown()
        phone.reload()
        assert shown() == {"field": "glass"}, f"after the reload: {shown()}"
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: the game's own result on the phone gets the display choices, also after a reload")
