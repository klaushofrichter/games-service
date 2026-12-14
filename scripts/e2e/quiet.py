"""Browser check of quiet intents (D-403) with the test game Lamps: a tap on the phone lights the player's lamp on the
board, with its sound, and picks a colour, without a move (the board still waits for the player's move); a tap on the
lamp on the board switches it off again; when the turn time runs out the colour the player picked is placed. The Game
Viewer's log shows the quiet intents as unnumbered rows and counts only the move.
  python3 scripts/e2e/quiet.py out/
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import api, errors, join_deck, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8165
BASE = f"http://127.0.0.1:{PORT}"
CHROMIUM = os.environ.get("CHROMIUM_PATH")
GREEN = "#7fd18b"


def a(m, p, b=None):
    return api(m, p, b, base=BASE, key="k")


proc = start_table(PORT, TABLE_KEY="k", PUBLIC_URL=BASE, AI_DELAY_MS="300", SHOW_TEST_GAMES="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch(**({"executable_path": CHROMIUM} if CHROMIUM else {}))
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        board.wait_for_selector("button.tile")
        phone = br.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Klaus")
        a("POST", "/layout", {"seats": 2})
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "lamps", "settings": {"rounds": 1, "turnSeconds": 8}})
        phone.click("#ready")
        time.sleep(0.4)
        a("POST", "/game/start", {})
        seat = next(x["seat"] for x in a("GET", "/state")["players"] if x["name"] == "Klaus")
        lamp = f'.lp-lamp[data-seat="{seat}"]'
        phone.wait_for_selector(".lp-light")
        board.wait_for_selector(lamp)
        assert "Klaus places" in board.inner_text(".lp-turn"), board.inner_text(".lp-turn")

        # 1. The phone lights the lamp: on the board at once, with its sound; no move was made.
        phone.click(".lp-light")
        board.wait_for_selector(f"{lamp}.lit", timeout=3000)
        heard = board.evaluate("(window.gameTableSounds || []).concat(window.gameTableSoundsDropped || []).some((s) => s.startsWith('lamp'))")
        assert heard, "the lamp's sound was not asked for"
        # 2. The phone picks green: the board rings the lamp in green; still Klaus's move.
        phone.click('[data-color="2"]')
        wait(lambda: GREEN in (board.get_attribute(lamp, "style") or ""), 3, "the board shows the picked colour")
        assert "Klaus places" in board.inner_text(".lp-turn"), "a quiet intent was taken for a move"
        assert board.locator(".lp-chip").count() == 0
        time.sleep(0.3)
        phone.screenshot(path=os.path.join(OUT, "quiet-1-phone.png"))
        board.screenshot(path=os.path.join(OUT, "quiet-1-board-lit.png"))
        # 3. Klaus taps his lamp on the board: a board intent, quiet as well: it goes dark.
        board.click(lamp)
        wait(lambda: "lit" not in (board.get_attribute(lamp, "class") or ""), 3, "the lamp goes dark from the board")
        assert phone.inner_text(".lp-light") == "Light my lamp"
        # 4. The turn time runs out: the colour Klaus picked is placed for him (dashed: by the timer).
        board.wait_for_selector(".lp-chip.auto", timeout=12000)
        assert GREEN in board.get_attribute(".lp-chip.auto", "style"), board.get_attribute(".lp-chip.auto", "style")
        board.screenshot(path=os.path.join(OUT, "quiet-2-board-timeout.png"))
        # 5. The AI player picks (quiet) and places: the game ends.
        wait(lambda: a("GET", "/state")["phase"] == "finished", 15, "the game ends")
        logs = wait(lambda: a("GET", "/history"), 10, "the log in the Game Viewer's list")
        log = logs[0]
        info = a("GET", f"/history/{log['id']}")
        rows = a("GET", f"/history/{log['id']}/1/moves?limit=200")["rows"]
        quiet = [r for r in rows if r["kind"] == "quiet"]
        moves = [r for r in rows if r["kind"] == "move"]
        print("quiet rows:", [(r["player"], r["text"]) for r in quiet], "moves:", [(r["player"], r["text"]) for r in moves])
        assert len(quiet) >= 4 and all(r["n"] is None for r in quiet), quiet  # light, pick, light (board), the AI's pick
        assert [r["player"] for r in moves] != ["Klaus"] and len(moves) == 1, moves  # only the AI's place
        assert info["gameList"][0]["moves"] == 1, info["gameList"]
        assert log["counts"]["intents"] == 1 and log["counts"]["quiet"] >= 4, log["counts"]
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: quiet intents")
