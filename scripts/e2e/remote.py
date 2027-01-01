"""Browser end-to-end check of remote play (phase 1c): the local board creates an invite, a second
browser opens the invite page, joins by name, and gets the board and its private deck over a WebRTC
data channel to the table. Also checks the board-control switch and reconnecting after a reload.
  python3 scripts/e2e/remote.py out/
"""
import os, re, sys, time
from playwright.sync_api import sync_playwright
from common import errors, games_with, join_deck, open_invite, pair_table, pick_game, start_cloud, start_game, start_table, table_api, wait, watch, show_game

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ADMIN = "admin-token-for-e2e-0001"
CLOUD, TABLE = "http://127.0.0.1:8095", "http://127.0.0.1:8096"

cloud = start_cloud(8095, ADMIN_TOKEN=ADMIN, PUBLIC_URL=CLOUD, ICE_SERVERS="[]")
# Coin Flip notes on its board whether that is a remote one (`info.remote`, D-487), in a copy made for this check.
GAMES = games_with({"coin-flip/board.js": lambda s: s.replace("    update(v, events, i) {\n", "    update(v, events, i) {\n      document.body.dataset.remote = String(i.remote);\n", 1)})
host = start_table(8096, GAMES_DIR=GAMES, PUBLIC_URL=TABLE, TABLE_KEY="k", TABLE_NAME="Living room", CLOUD_URL=CLOUD)


a = table_api(TABLE)


def state():
    return a("GET", "/state")


try:
    pair_table(CLOUD, ADMIN, a)

    with sync_playwright() as p:
        # Chromium hides host candidates behind mDNS names by default; the table's WebRTC stack
        # resolves real addresses only, and the test has no STUN server.
        b = p.chromium.launch(args=["--disable-features=WebRtcHideLocalIpsWithMdns"])
        board = b.new_page(viewport={"width": 1600, "height": 900})
        watch(board, "local board")
        board.goto(TABLE + "/board/")
        board.wait_for_selector("text=Pick a game")
        board.click("button[data-invite]")
        board.wait_for_selector(".invite-body .code")
        invite = board.inner_text(".invite-body .code").strip()
        assert board.inner_html(".invite-body .qr").startswith("<svg"), "invite QR missing"
        # the invite link has a copy button that puts exactly that link on the clipboard (D-094)
        board.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=TABLE)
        board.click(".invite-body button[data-copy]")
        board.wait_for_selector(".invite-body button.copy.done")
        assert board.evaluate("() => navigator.clipboard.readText()") == board.inner_text(".invite-body .url").strip()
        board.screenshot(path=os.path.join(OUT, "remote-invite-dialog.png"))

        remote_ctx = b.new_context(viewport={"width": 1440, "height": 900})
        remote = open_invite(remote_ctx, f"{CLOUD}/i/{invite}", "Rita", "remote")
        deck = remote.frame_locator("#deck")
        rboard = remote.frame_locator("#board")
        deck.locator("text=Rita").first.wait_for(timeout=20000)
        rboard.locator("text=Pick a game").wait_for(timeout=20000)
        assert rboard.locator("aside.join").count() == 0, "remote board must not show the local join code"
        # A remote board is the player's own browser: its context menu stays (D-294).
        assert not rboard.locator("body").evaluate("""() => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
          document.body.dispatchEvent(e); return e.defaultPrevented; }"""), "a remote board keeps its context menu"
        assert rboard.locator("button[data-sim], button[data-adv=sim]").count() == 0, "remote board must not offer simulations"
        players = wait(lambda: [x for x in state()["players"] if x["name"] == "Rita"])
        assert players[0]["location"] == "remote" and players[0]["seat"] is not None, players
        # D-164: the invite brought Rita, so its dialog closes by itself and says who joined.
        board.wait_for_selector(".overlay .invite", state="detached", timeout=10000)
        board.locator(".toast >> text=Rita joined through the invite").wait_for(timeout=5000)
        remote.wait_for_timeout(600)
        remote.screenshot(path=os.path.join(OUT, "remote-player.png"))

        # Make room asks before a remote player becomes a watcher, and not for an AI player (D-579).
        for _ in range(2):
            a("POST", "/ai", {})
        wait(lambda: len(state()["players"]) == 3, 5, "two AI players")
        show_game(board, "four-in-a-row")
        board.click(".sc-cta [data-room=four-in-a-row]")
        room = board.locator(".dialog.room")
        room.locator(".row", has_text="Rita").locator("[data-out]").click()
        asks = board.locator(".dialog", has_text="Make Rita a watcher?")
        asks.wait_for()
        assert "keeps watching the board" in asks.inner_text(), asks.inner_text()
        board.screenshot(path=os.path.join(OUT, "remote-make-room.png"))
        asks.locator("[data-x=no]").click()
        asks.wait_for(state="detached")
        assert any(x["name"] == "Rita" and x["seat"] is not None for x in state()["players"]), "cancelled, and Rita lost the seat"
        for left in (2, 1):
            room.locator(".row", has_text="(AI)").first.locator("[data-out]").click()
            wait(lambda: len(state()["players"]) == left, 5, f"{left} at the table")
        room.locator("[data-x=no]").click()

        # D-095: the deck window sits top right and is as tall as its content, so it has no scrollbar when the
        # window has room; in a short window it stops at the window and scrolls.
        FIT = """() => { const w = document.getElementById('deck-wrap').getBoundingClientRect();
          const d = document.getElementById('deck').contentDocument.scrollingElement;
          return { top: w.top, bottom: w.bottom, inner: innerHeight, scrolls: d.scrollHeight > d.clientHeight + 1 }; }"""
        f = remote.evaluate(FIT)
        assert abs(f["top"] - 16) < 2, f
        assert f["bottom"] < f["inner"] - 16 - 40, f"lobby deck should be shorter than the window: {f}"
        assert not f["scrolls"], f"deck scrolls although the window has room: {f}"
        remote.set_viewport_size({"width": 1440, "height": 360})
        remote.wait_for_timeout(400)
        f = remote.evaluate(FIT)
        assert abs(f["top"] - 16) < 2 and abs(f["bottom"] - (f["inner"] - 16)) < 2, f"short window: deck should fill it: {f}"
        assert f["scrolls"], f"short window: the deck needs its scrollbar: {f}"
        remote.set_viewport_size({"width": 1440, "height": 900})
        remote.wait_for_timeout(300)

        # the remote board turns so Rita's own seat is at the bottom of her screen
        rita = players[0]
        a("POST", "/seats/move", {"playerId": rita["id"], "seat": 2})  # a north seat
        bframe = remote.frame(url=re.compile(r".*/board/.*"))
        wait(lambda: "rotate(-180deg)" in bframe.evaluate("() => document.getElementById('surface').style.transform"), 10)
        assert state()["frontEdge"] == "south", "turning the remote view must not turn the table"
        rboard.locator("text=Pick a game").wait_for()
        remote.wait_for_timeout(500)
        remote.screenshot(path=os.path.join(OUT, "remote-north-seat.png"))
        assert rboard.locator("#corners button[data-face]").count() == 0, "remote boards don't turn the table"
        assert not rboard.locator("#settings-button").is_visible(), "settings stay with the table (D-088)"
        # Advanced (D-128): with board control, the game logs only; no simulations, no developer setting.
        rboard.locator("#tools-button").click()
        rboard.locator(".overlay.advanced button[data-adv=logs]").wait_for()
        assert rboard.locator(".overlay.advanced button[data-adv=sim], .overlay.advanced [data-dev-no-local]").count() == 0, "remote Advanced: game logs only (and versions)"
        # ... and the versions of the platform and the games (D-182).
        rboard.locator(".overlay.advanced .versions .vlist .v:text-matches('^dev')").wait_for()
        rv = rboard.locator(".overlay.advanced .versions").inner_text()
        assert all(g["version"] in rv for g in a("GET", "/games")), rv
        rboard.locator(".overlay.advanced [data-close-overlay]").click()
        assert not rboard.locator("#view-button").is_visible(), "the full-width view is only for east and west seats (D-101)"

        # remote board control: change the layout from the remote board, then the table switches control off
        rboard.locator("button[data-layout='6']").click()
        wait(lambda: state()["layout"] == 6)
        # the board-control switch is in the invite dialog: a new invite shows it (and counts Rita)
        board.click("button[data-invite]")
        board.wait_for_selector(".invite-body >> text=1 of 4 remote places in use")
        board.uncheck(".invite input[name=control]")
        wait(lambda: not state()["remote"]["boardControl"])
        rboard.locator("text=view only").wait_for(timeout=10000)
        # View only: the seat layout shows but can't be changed (D-277, D-293: no control the table would refuse).
        assert rboard.locator("button[data-layout='4']").is_disabled(), "a view-only board's layout buttons are off"
        assert state()["layout"] == 6
        remote.screenshot(path=os.path.join(OUT, "remote-view-only.png"))
        board.check(".invite input[name=control]")
        board.click(".invite button[data-x=close]")

        # reload: the session reconnects and the deck resumes the same player
        remote.reload()
        remote.wait_for_selector("#play:not([hidden])", timeout=30000)
        remote.frame_locator("#deck").locator("text=Rita").first.wait_for(timeout=20000)
        time.sleep(1.0)
        ritas = [x for x in state()["players"] if x["name"] == "Rita"]
        assert len(ritas) == 1 and ritas[0]["connected"], state()["players"]

        # a sideways seat (east): the remote surface turns a quarter and still fits the frame
        a("POST", "/layout", {"seats": 8})
        rita_id = [x for x in state()["players"] if x["name"] == "Rita"][0]["id"]
        a("POST", "/seats/move", {"playerId": rita_id, "seat": 6})
        bframe = remote.frame(url=re.compile(r".*/board/.*"))
        wait(lambda: "rotate(90deg)" in bframe.evaluate("() => document.getElementById('surface').style.transform"), 10)
        box = bframe.evaluate("() => { const r = document.getElementById('surface').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; }")
        assert box[0] >= -1 and box[1] >= -1 and box[2] <= box[4] + 1 and box[3] <= box[5] + 1, f"sideways board overflows its frame: {box}"
        remote.wait_for_timeout(500)
        remote.screenshot(path=os.path.join(OUT, "remote-east-seat.png"))
        # on a side seat the remote player may put the board upright to use the full width (D-101), and back
        view = rboard.locator("#view-button")
        assert view.is_visible() and "full width" in view.inner_text(), "east seat: the full-width button is missing"
        view.click()
        wait(lambda: "rotate(0deg)" in bframe.evaluate("() => document.getElementById('surface').style.transform"), 5)
        box = bframe.evaluate("() => { const r = document.getElementById('surface').getBoundingClientRect(); return [r.right - r.left, innerWidth]; }")
        assert box[0] >= box[1] - 2, f"the upright board should use the full width: {box}"
        assert "bottom" in view.inner_text()
        assert state()["frontEdge"] == "south", "the remote view choice must not turn the table"
        remote.wait_for_timeout(400)
        remote.screenshot(path=os.path.join(OUT, "remote-east-seat-full-width.png"))
        view.click()
        wait(lambda: "rotate(90deg)" in bframe.evaluate("() => document.getElementById('surface').style.transform"), 5)

        # a real game: Ana at the table, Rita remote, Pachisi; Rita plays from her deck in the invite page
        a("POST", "/layout", {"seats": 4})
        local = b.new_context(viewport={"width": 390, "height": 844}, has_touch=True).new_page()
        watch(local, "Ana")
        join_deck(local, a("GET", "/join")["url"], "Ana")
        pick_game(rboard, "pachisi")  # the remote board picks the game
        rboard.locator(".dialog button.primary").click()          # settings dialog: defaults
        wait(lambda: state()["phase"] == "ready")
        local.click("#ready")
        deck = remote.frame_locator("#deck")
        deck.locator("#ready").click()
        wait(lambda: all(p["ready"] for p in state()["players"] if p["kind"] == "human"))
        rboard.locator("button[data-start]").click()                # and starts it
        wait(lambda: state()["phase"] == "active")
        seats = {p["seat"]: p["name"] for p in state()["players"]}
        moves = {"Ana": 0, "Rita": 0}
        taps = {"Ana": 0, "Rita": 0}  # D-102: moves made by tapping a token on a board
        token_moves = {"Ana": 0, "Rita": 0}  # every other token move is a tap
        for _ in range(160):
            v = a("GET", "/game/board")["view"]
            if v["over"] or (moves["Rita"] >= 4 and moves["Ana"] >= 4 and min(taps.values()) >= 2):
                break
            who = seats.get(v["turn"])
            page = deck if who == "Rita" else local
            if v["phase"] == "roll":
                page.locator(".pc-roll:not([hidden])").click(timeout=5000)
            elif token_moves[who] % 2:
                # Rita taps on her own board, Ana on the table's board. Rita's board never offers Ana's tokens, and
                # the table's board never offers Rita's (she is remote).
                here, other = (rboard, board) if who == "Rita" else (board, rboard)
                here.locator(".pc-token.tap").first.wait_for(timeout=5000)
                assert other.locator(".pc-token.tap").count() == 0, f"{who}'s tokens answer taps on the other board"
                seats_offered = here.locator(".pc-token.tap").evaluate_all("(els) => els.map((e) => Number(e.dataset.seat))")
                assert set(seats_offered) == {v["turn"]}, seats_offered
                before = v["players"]
                here.locator(".pc-token.tap").first.click(force=True)  # it bobs
                wait(lambda: a("GET", "/game/board")["view"]["players"] != before, 5)
                taps[who] += 1
                token_moves[who] += 1
            else:
                page.locator("button[data-token]").first.click(timeout=5000)
                token_moves[who] += 1
            moves[who] += 1
            time.sleep(0.3)
        assert moves["Rita"] >= 4, moves
        assert taps["Rita"] >= 1 and taps["Ana"] >= 1, taps
        rboard.locator(".pc-wrap").wait_for(timeout=5000)
        remote.wait_for_timeout(600)
        remote.screenshot(path=os.path.join(OUT, "remote-pachisi.png"))
        # D-131: during a game the deck window is a phone screen. It takes the window's height on both of the deck's
        # tabs, and coming back to the game's tab gives the game the same room as before (a game's card shrank there once).
        GAME = """() => { const w = document.getElementById('deck-wrap').getBoundingClientRect(); const f = document.getElementById('deck');
          const d = f.contentDocument.scrollingElement;
          return { bottom: Math.round(w.bottom), inner: innerHeight, frame: f.contentWindow.innerHeight, scrolls: d.scrollHeight > d.clientHeight + 1 }; }"""
        def game_deck(what):
            remote.wait_for_timeout(400)
            g = remote.evaluate(GAME)
            assert abs(g["bottom"] - (g["inner"] - 16)) < 2, f"{what}: the deck should fill the window's height: {g}"
            return g
        g = game_deck("in a game")
        deck.locator("#tab-table").click()
        t = game_deck("own tab")
        assert abs(t["frame"] - g["frame"]) < 2, f"the own tab changed the deck's size: {g} -> {t}"
        deck.locator("#tab-game").click()
        back = game_deck("back to the game")
        assert abs(back["frame"] - g["frame"]) < 2 and not back["scrolls"], f"back on the game tab: {g} -> {back}"
        remote.locator("#deck-min").click()
        remote.wait_for_timeout(300)
        assert remote.evaluate("() => document.getElementById('deck-wrap').getBoundingClientRect().height") < 80, "Hide should fold the deck"
        remote.locator("#deck-min").click()
        assert abs(game_deck("after Hide and Show")["frame"] - g["frame"]) < 2
        remote.set_viewport_size({"width": 1180, "height": 600})
        assert game_deck("a shorter window")["frame"] < g["frame"]
        remote.set_viewport_size({"width": 1440, "height": 900})
        game_deck("the window back to its size")
        # D-108: the terms open in a window on the remote board and a sheet on the remote deck, never a new tab
        tabs = len(remote_ctx.pages)
        rboard.locator("#lobby-button").click()
        rboard.locator(".overlay [data-terms]").click()
        rboard.locator(".overlay.terms .md >> text=entertainment").wait_for(timeout=5000)
        rboard.locator(".overlay.terms .terms-close").click()
        rboard.locator(".overlay.terms").wait_for(state="detached")
        rboard.locator("[data-close-overlay]").click()
        # During a game the terms sit on the player's own tab (D-123), not in the footer.
        deck.locator("#tab-table").click()
        deck.locator(".table-tab a[data-terms]").click()
        deck.locator(".rules-modal .md >> text=entertainment").wait_for(timeout=5000)
        deck.locator(".rules-modal .rules-close").click()
        deck.locator(".rules-modal").wait_for(state="detached")
        assert len(remote_ctx.pages) == tabs, "the terms opened a new tab"

        # D-357: Rita's exchange window (Lobby › Exchange… on her own seat) holds the game; when the table switches board
        # control off, her window closes and the game goes on at once (her close needs no control any more).
        assert not a("GET", "/game/board")["view"]["over"], "the Pachisi game ended before the exchange check"
        rboard.locator("#lobby-button").click()
        rboard.locator(f".overlay [data-exchange='{rita_id}']").click()
        rboard.locator(".overlay.exchange").wait_for(timeout=5000)
        wait(lambda: (state().get("pause") or {}).get("reason") == "exchange", 10, "Rita's exchange window to hold the game")
        a("POST", "/remote", {"boardControl": False})
        rboard.locator(".overlay.exchange").wait_for(state="detached", timeout=10000)
        wait(lambda: state()["phase"] == "active", 10, "the game to go on without Rita's hold")
        a("POST", "/remote", {"boardControl": True})
        if rboard.locator(".overlay [data-close-overlay]").count():
            rboard.locator(".overlay [data-close-overlay]").first.click()
        # D-145: Rita remote on a north seat when a game ends by itself (Coin Flip, one round). Her board stands on its
        # head; the game's corner (Coin Flip: bottom-right) is her bottom right, Show result and Statistics read
        # upright, the tools stay at her bottom left, and the statistics window opens upright (the overlay root is not
        # turned with the surface).
        a("POST", "/game/end", {})
        wait(lambda: state()["phase"] == "finished")
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 1, "roundSeconds": 5}})
        north = state()["seatEdges"].index("north")
        a("POST", "/seats/move", {"playerId": rita_id, "seat": north})
        bframe = remote.frame(url=re.compile(r".*/board/.*"))
        wait(lambda: "rotate(-180deg)" in bframe.evaluate("() => document.getElementById('surface').style.transform"), 10)
        start_game([local, deck], a)
        wait(lambda: state()["phase"] == "active")
        wait(lambda: bframe.evaluate("() => document.body.dataset.remote") == "true", 10, "the remote board to know that it is one")
        assert board.evaluate("() => document.body.dataset.remote") == "false", "the table's board takes itself for a remote one"
        local.locator("[data-guess=heads]").click()
        deck.locator("[data-guess=tails]").click()
        wait(lambda: state()["phase"] == "finished", 20, "the end of Coin Flip")
        rboard.locator("#stats-button:not([hidden])").wait_for(timeout=15000)
        # Where each button lands on Rita's screen, and which way it turns.
        WHERE = """(id) => { const e = document.getElementById(id); const r = e.getBoundingClientRect();
          return { x: (r.left + r.right) / 2 / innerWidth, y: (r.top + r.bottom) / 2 / innerHeight, cls: e.className }; }"""
        sts, tools = (bframe.evaluate(WHERE, i) for i in ("stats-button", "tools-button"))
        # The one way on, Awards and Results, in the game's corner at Rita's bottom right (D-216).
        assert sts["x"] > 0.6 and sts["y"] > 0.6 and "turned" in sts["cls"], f"Awards and Results is not at Rita's bottom right: {sts}"
        assert rboard.locator("#result-button").is_hidden(), "Show result besides Awards and Results"
        assert tools["x"] < 0.3 and tools["y"] > 0.6, f"the tools are not at Rita's bottom left: {tools}"
        remote.screenshot(path=os.path.join(OUT, "remote-north-finished.png"))
        rboard.locator("#stats-button").click()
        rboard.locator(".overlay.statistics .stats-panel").wait_for(timeout=5000)
        turn = bframe.evaluate("() => document.querySelector('.overlay.statistics .stats-panel').style.transform")
        assert turn in ("", "rotate(0deg)"), f"the statistics window is turned on Rita's screen: {turn}"
        remote.screenshot(path=os.path.join(OUT, "remote-north-statistics.png"))
        rboard.locator("[data-close-stats]").click()
        b.close()
finally:
    host.terminate()
    cloud.terminate()

# the remote page deliberately triggers one 403 (control switched off)
errors = [e for e in errors if "status of 403" not in e]
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: remote play")
