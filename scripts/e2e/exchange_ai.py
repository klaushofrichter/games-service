"""Browser check: the exchange window holds the game and chooses the incoming AI player's character (D-352).
  python3 scripts/e2e/exchange_ai.py out/            (PORT=… for another port than 8352)

A Table Host of its own. Ann, Ben and an AI player play Roulette (AI option: Character). On the board, Settings ›
Players › Ann opens the exchange window: the game holds (state `paused`, reason `exchange`; the board's card at Ann's
seat, Ann's phone says so, the betting time stands still, no AI bets) until it is closed, then goes on. Again, "An AI
player": a form with Roulette's character, preset as for a new AI player; "erratic" and Exchange: "Ann (AI)" plays
the seat with that style, and the game goes on. The AI player's own seat: "How … plays" shows its current style; changed
to "aggressive" and saved, it plays so. Someone at the table for Ben: Close lets the game go on while the seat waits;
Cancel ends that exchange. A board reloaded with the window open lets the game go on.
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import errors, join_deck, players, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
SHOTS = os.environ.get("SHOTS", OUT)
os.makedirs(OUT, exist_ok=True)
os.makedirs(SHOTS, exist_ok=True)
PORT = int(os.environ.get("PORT", "8352"))
BASE = f"http://127.0.0.1:{PORT}"
KEY = "exai"

a = table_api(BASE, KEY)
state = lambda: a("GET", "/state")
held = lambda: state()["phase"] == "paused" and (state()["pause"] or {}).get("reason") == "exchange"
running = lambda: state()["phase"] == "active"


def open_window(board, name):
    if not board.locator(".overlay.settings").count():
        board.click("#settings-button")
    board.click(f".overlay.settings [data-exchange='{players(a)[name]['id']}']")
    board.wait_for_selector(".overlay.exchange .choices")


def close_settings(board):
    if board.locator(".overlay.settings").count():
        board.click(".overlay.settings [data-close-overlay]")
    board.wait_for_selector(".overlay", state="detached")


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE, AI_DELAY_MS="200")
try:
    with sync_playwright() as p:
        br = p.chromium.launch(**({"executable_path": os.environ["PW_CHROMIUM"]} if os.environ.get("PW_CHROMIUM") else {}))
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        ann = br.new_page(viewport={"width": 390, "height": 844})
        watch(ann, "Ann")
        join_deck(ann, a("GET", "/join")["url"], "Ann")
        ben = br.new_page(viewport={"width": 390, "height": 844})
        watch(ben, "Ben")
        join_deck(ben, a("GET", "/join")["url"], "Ben")
        ai_id = a("POST", "/ai", {})["playerId"]
        a("POST", "/game/select", {"gameId": "roulette", "settings": {"bettingSeconds": 5, "resultSeconds": 2, "rounds": 20}})
        start_game([ann, ben], a)
        wait(running, 10, "the game to run")
        ann_seat = players(a)["Ann"]["seat"]

        # 1. The window holds the game; Cancel lets it go on.
        open_window(board, "Ann")
        wait(held, 5, "the game to hold")
        assert state()["pause"]["exchange"] == {"seat": ann_seat, "name": "Ann"}, state()["pause"]
        assert "holds while this window is open" in board.inner_text(".overlay.exchange")
        board.wait_for_selector("#pause-layer .exchange-hold", state="attached")
        ann.wait_for_selector("text=is being exchanged on the board", timeout=5000)
        ann.screenshot(path=os.path.join(SHOTS, "exchange-held-phone.png"))
        board.screenshot(path=os.path.join(SHOTS, "exchange-window-held.png"))
        # Held for longer than a betting window (5 s): the round, its phase and every bet stay as they were.
        v1 = a("GET", "/game/board")["view"]
        time.sleep(6.5)
        v2 = a("GET", "/game/board")["view"]
        assert v1 == v2, (v1, v2)
        assert held()
        board.click(".overlay.exchange [data-close-overlay]")
        wait(running, 5, "the game to go on after the window closed")
        wait(lambda: a("GET", "/game/board")["view"] != v2, 12, "the game to move on (bets, the betting time)")
        close_settings(board)
        board.wait_for_selector("#pause-layer .exchange-hold", state="detached")

        # 2. Ann for an AI player, with its character chosen.
        open_window(board, "Ann")
        wait(held, 5, "the game to hold")
        board.click(".overlay.exchange [data-ex=ai]")
        board.wait_for_selector(".dialog.form select[name=character]")
        assert "Exchange Ann for an AI player" in board.inner_text(".dialog.form")
        preset = board.eval_on_selector(".dialog.form select[name=character]", "e => e.value")
        assert preset == "conservative", preset  # Roulette's default, as for a new AI player
        board.select_option(".dialog.form select[name=character]", "erratic")
        board.screenshot(path=os.path.join(SHOTS, "exchange-ai-options.png"))
        assert held(), "the game went on while the window was open"
        board.locator(".dialog.form button", has_text="Exchange").click()
        wait(lambda: players(a).get("Ann (AI)", {}).get("seat") == ann_seat, 10, "Ann (AI) in the seat")
        assert players(a)["Ann (AI)"]["aiOptions"]["character"] == "erratic", players(a)["Ann (AI)"]
        board.wait_for_selector(".overlay.exchange", state="detached", timeout=5000)
        wait(running, 5, "the game to go on after the exchange")
        close_settings(board)

        # 3. An AI player's seat: the same choices, preset to how it plays now.
        ai_name = next(n for n, q in players(a).items() if q["id"] == ai_id)
        before = (players(a)[ai_name].get("aiOptions") or {}).get("character", "conservative")
        open_window(board, ai_name)
        wait(held, 5, "the game to hold")
        board.click(".overlay.exchange [data-ex=ai-options]")
        board.wait_for_selector(".dialog.form select[name=character]")
        shown = board.eval_on_selector(".dialog.form select[name=character]", "e => e.value")
        assert shown == before, (shown, before)
        new = "aggressive" if before != "aggressive" else "conservative"
        board.select_option(".dialog.form select[name=character]", new)
        board.screenshot(path=os.path.join(SHOTS, "exchange-ai-seat-options.png"))
        board.locator(".dialog.form button", has_text="Save").click()
        wait(lambda: players(a)[ai_name]["aiOptions"]["character"] == new, 5, "the AI player's new style")
        board.wait_for_selector(".overlay.exchange", state="detached", timeout=5000)
        wait(running, 5, "the game to go on")
        close_settings(board)

        # 4. Someone at the table for Ben: while the window waits the game holds; Close lets it go on and the seat still
        # waits for them (the exchange stays open); the window opened again shows it, and cancelling ends it.
        ben_seat = players(a)["Ben"]["seat"]
        open_window(board, "Ben")
        board.click(".overlay.exchange [data-ex=local]")
        board.wait_for_selector(".overlay.exchange .join-big img")
        assert held()
        board.click(".overlay.exchange [data-close-overlay]")
        wait(running, 5, "the game to go on after Close")
        assert state()["exchange"]["seat"] == ben_seat, state()["exchange"]
        board.click(f".overlay.settings [data-exchange='{players(a)['Ben']['id']}']")
        board.wait_for_selector(".overlay.exchange .join-big img")
        wait(held, 5, "the game to hold again")
        board.click(".overlay.exchange [data-ex-cancel]")
        wait(running, 5, "the game to go on after the exchange was cancelled")
        assert state()["exchange"] is None
        close_settings(board)

        # 5. A board reloaded with the window open: the game goes on.
        open_window(board, "Ben")
        wait(held, 5, "the game to hold")
        board.reload()
        wait(running, 10, "the game to go on after the board reloaded")
        v3 = a("GET", "/game/board")["view"]
        wait(lambda: a("GET", "/game/board")["view"] != v3, 12, "the game to move on after the reload")
        board.wait_for_selector("#settings-button")
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("exchange_ai: ok")
