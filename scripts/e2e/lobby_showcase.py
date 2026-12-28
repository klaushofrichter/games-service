"""Browser check of the lobby's other look, the showcase (an experiment, off by default), with the built-in games.
  python3 scripts/e2e/lobby_showcase.py out/

A Table Host of its own (port 8168), the board at 1920 x 1080 (device scale 2 for the screenshots). Checked with the
mouse, which drives the same pointer events as a finger:
- without `?lobby=showcase` the board is the classic lobby and loads nothing of the showcase;
- with it: a card for every game, in the lobby's order; the first game in view, with its name, the goal from its rules
  for players, its players, and a picture; a tap on another card brings that game into view; the classic lobby's marks
  (Test game, what a game still needs) show;
- the ribbon follows the pointer 1:1 and runs on when let go (a flick), round and round with no card twice in sight; a
  drag is not a tap; a first movement across the ribbon is no drag; the arrows move it; a redraw of the lobby (an AI
  player joins) keeps the ribbon's cards and its place; facing east it follows the lobby's own left and right;
- Choose this game… opens the classic window with the game's settings; a setting changed there reaches the game; the
  chosen game's screen shows its picture and "In short"; + AI player seats one, Start game starts the game, and back
  in the lobby the game that was played is in view;
- nobody at the board for a while: the lobby shows the next game, and a touch ends that; with reduce motion it does
  not, and the arrows jump;
- the browser keeps the look until `?lobby=classic`.
Screenshots: lobby-showcase.png, lobby-showcase-east.png, lobby-showcase-chosen.png.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import errors, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8168
BASE = f"http://127.0.0.1:{PORT}"
KEY = "showk"
STRIDE, GAP, LEAD = 214, 14, 60  # lobby-showcase.js CARD_STRIDE, CARD_GAP, RIBBON_LEAD

a = table_api(BASE, KEY)

# The ribbon: where it is, and the cards in sight (their game and left edge in the view), left to right.
RIBBON = """() => {
  const view = document.querySelector('.sc-view'), track = view.querySelector('.sc-track');
  const k = view.getBoundingClientRect().width / view.clientWidth;  // the board's scale on this screen
  const v = view.getBoundingClientRect();
  const cards = [...track.querySelectorAll('.sc-card')].map((c) => ({ id: c.dataset.scFocus, left: Math.round((c.getBoundingClientRect().left - v.left) / k) }));
  return {
    x: -new DOMMatrix(getComputedStyle(track).transform).m41,
    width: view.clientWidth,
    count: cards.length,
    order: cards.map((c) => c.id),
    seen: cards.filter((c) => c.left > -200 && c.left < view.clientWidth).sort((p, q) => p.left - q.left),
    moving: track.classList.contains('moving'),
    inView: document.querySelector('.sc-card.on')?.dataset.scFocus,
    title: document.querySelector('.sc-title')?.textContent,
  };
}"""


def ribbon(page):
    return page.evaluate(RIBBON)


def at_rest(page):
    r = ribbon(page)
    return None if r["moving"] else r


def settled(page, what):
    return wait(lambda: at_rest(page), 4, f"the ribbon to come to rest ({what})")


def no_gaps(r, what):
    """In sight: a card every stride from the left edge to the right one, no game twice."""
    seen = r["seen"]
    assert len({c["id"] for c in seen}) == len(seen), f"{what}: a game twice in sight: {seen}"
    assert seen[0]["left"] <= GAP and seen[-1]["left"] + STRIDE >= r["width"], f"{what}: the ribbon does not fill the view: {seen}"
    assert all(abs(q["left"] - p["left"] - STRIDE) <= 1 for p, q in zip(seen, seen[1:])), f"{what}: a gap between cards: {seen}"


def drag(page, dx, dy=0, steps=12, hold_ms=0, release=True, at=0.5):
    """Press on the ribbon (`at` of its width along, on a card's picture) and move by (dx, dy)."""
    box = page.locator(".sc-view").bounding_box()
    x, y = box["x"] + box["width"] * at, box["y"] + box["height"] * 0.4
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=steps)
    if hold_ms:
        page.wait_for_timeout(hold_ms)
    if release:
        page.mouse.up()
    return x, y


def shot(page, name):
    page.screenshot(path=os.path.join(OUT, name))
    if os.environ.get("SHOTS"):  # another folder for the picture too
        page.screenshot(path=os.path.join(os.environ["SHOTS"], name))


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE, SHOW_TEST_GAMES="1", ALLOW_NO_LOCAL_PLAYER="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=2)
        board = ctx.new_page()
        watch(board, "board")
        asked = []
        board.on("request", lambda r: asked.append(r.url))

        # Off by default: the classic lobby, and nothing of the showcase is loaded.
        board.goto(BASE + "/board/")
        board.locator(".games .tile").first.wait_for()
        assert board.locator(".sc-card").count() == 0 and board.locator(".pager .dot").count() >= 3
        assert not board.evaluate("document.documentElement.classList.contains('lobby-showcase')")
        loaded = [u for u in asked if "showcase" in u and not u.endswith("/board/lobby-showcase.js")]
        assert not loaded, f"the classic lobby loaded parts of the showcase: {loaded}"

        # Asked for: a card for every game, in the lobby's order; the first game in view.
        games = a("GET", "/games")
        board.goto(BASE + "/board/?lobby=showcase")
        board.locator(".sc-card").first.wait_for()
        assert board.locator(".games .tile").count() == 0 and board.locator(".pager").count() == 0
        r = settled(board, "the start")
        assert r["order"] == [g["id"] for g in games], f"the ribbon's order: {r['order']}"
        assert r["count"] >= 8, "this check needs a ribbon that goes round"
        first = games[0]
        assert r["inView"] == first["id"] and r["title"] == first["name"], f"in view at the start: {r['inView']}, {r['title']}"
        assert r["x"] == -LEAD and r["seen"][1]["id"] == first["id"] and r["seen"][1]["left"] == LEAD, f"the ribbon's start: {r}"
        no_gaps(r, "at the start")
        wait(lambda: board.locator(".sc-goal").count(), 5, "the goal from the rules for players")
        assert len(board.locator(".sc-goal").inner_text()) > 10
        facts = board.locator(".sc-facts").inner_text()
        assert "player" in facts, f"the game in view does not say its players: {facts}"
        wait(lambda: board.evaluate("document.querySelector('.sc-art img.on')?.naturalWidth > 0"), 5, "the picture of the game in view")
        assert board.locator(".sc-join .join img").count() == 1, "the QR code is not beside the showcase"
        assert board.locator(".sc-tools [data-layout]").count() >= 2 and board.locator(".sc-tools [data-add-ai]").count() == 1
        # The classic lobby's marks (D-437): a test game says so, on its card and in view.
        test = next(g for g in games if g.get("test"))
        assert board.locator(f".sc-card[data-sc-focus='{test['id']}'] .sc-flag").inner_text().lower() == "test game"
        board.wait_for_timeout(400)  # the pictures
        shot(board, "lobby-showcase.png")

        # A tap on another card brings that game into view; its button is the classic tile's.
        other = r["seen"][3]["id"]
        board.click(f".sc-card[data-sc-focus='{other}']")
        r = ribbon(board)
        assert r["inView"] == other and r["title"] == next(g["name"] for g in games if g["id"] == other)
        assert board.locator(f".sc-cta [data-game='{other}'], .sc-cta [data-room='{other}'], .sc-cta button[disabled]").count() == 1
        assert board.locator(".dialog.form").count() == 0, "a tap on a card that was not in view chose the game"

        # The ribbon follows the pointer 1:1; a redraw of the lobby meanwhile keeps its cards and its place.
        settled(board, "before the drag")
        x0 = ribbon(board)["x"]
        board.evaluate("document.querySelector('.sc-card').dataset.kept = '1'")
        px, py = drag(board, -300, release=False)
        mid = ribbon(board)
        assert abs(mid["x"] - (x0 + 300)) < 2, f"the ribbon does not follow the pointer: {x0} -> {mid['x']}"
        no_gaps(mid, "mid-drag")
        a("POST", "/ai", {})
        wait(lambda: board.locator(".seat.ai").count(), 5, "the AI player's seat")
        board.wait_for_timeout(200)
        again = ribbon(board)
        assert abs(again["x"] - mid["x"]) < 2 and board.evaluate("document.querySelector('.sc-card').dataset.kept") == "1", f"a redraw mid-drag lost the ribbon: {mid['x']} -> {again['x']}"
        board.mouse.move(px - 380, py, steps=4)
        assert abs(ribbon(board)["x"] - (x0 + 380)) < 2, "after a redraw the ribbon no longer follows the pointer"
        board.wait_for_timeout(150)  # held still: no flick
        board.mouse.up()
        r = settled(board, "a slow drag")
        assert abs(r["x"] - (x0 + 380)) < 2, f"a ribbon let go at rest moved on: {r['x']}"
        assert r["inView"] == other and board.locator(".dialog.form").count() == 0, "a drag chose a game"

        # A flick runs on, round and round: after the last game the first again, no game twice in sight.
        length = r["count"] * STRIDE
        travelled = 0
        for _ in range(6):
            before = ribbon(board)["x"]
            drag(board, -260, steps=3)
            board.wait_for_timeout(60)
            no_gaps(ribbon(board), "gliding")
            r = settled(board, "a flick")
            step = (r["x"] - before) % length
            assert step > 300, f"a flick did not run on: {step}px for a drag of 260"
            travelled += step
            no_gaps(r, "after a flick")
            assert -LEAD <= r["x"] < length - LEAD, f"at rest the ribbon is not within one round: {r['x']}"
        assert travelled > length, "this check did not go round the ribbon"
        # A first movement across the ribbon is no drag, and not a tap.
        before = ribbon(board)
        box = board.locator(".sc-view").bounding_box()
        board.mouse.move(box["x"] + 400, box["y"] + 60)
        board.mouse.down()
        board.mouse.move(box["x"] + 400, box["y"] + 110, steps=4)
        board.mouse.move(box["x"] + 100, box["y"] + 110, steps=8)
        board.mouse.up()
        board.wait_for_timeout(200)
        after = ribbon(board)
        assert after["x"] == before["x"] and after["inView"] == before["inView"] and board.locator(".dialog.form").count() == 0, "a drag across the ribbon moved or chose"

        # The arrows move it by what shows, less a card, to a card's start.
        board.click(".sc-arrow.next")
        r2 = settled(board, "the arrow")
        assert 2.5 * STRIDE <= (r2["x"] - before["x"]) % length <= 3.5 * STRIDE, f"the arrow: {before['x']} -> {r2['x']}"
        assert (r2["x"] + LEAD) % STRIDE == 0, f"after an arrow no card starts at the lead: {r2['x']}"
        board.click(".sc-arrow.prev")
        r3 = settled(board, "the arrow back")
        assert (r2["x"] - r3["x"]) % length == 3 * STRIDE, f"the arrow back: {r2['x']} -> {r3['x']}"

        # Facing east the ribbon follows the lobby's own left and right: down the screen there.
        a("POST", "/face", {"edge": "east"})
        wait(lambda: board.evaluate("document.getElementById('center').classList.contains('sideways')"), 3, "the lobby to face east")
        board.wait_for_timeout(700)  # the turn
        r = settled(board, "facing east")
        box = board.locator(".sc-view").bounding_box()
        assert box["height"] > box["width"], "facing east the ribbon does not run down the screen"
        x, y = box["x"] + box["width"] * 0.6, box["y"] + box["height"] * 0.5
        board.mouse.move(x, y)
        board.mouse.down()
        board.mouse.move(x, y + 150, steps=8)
        moved = ribbon(board)["x"] - r["x"]
        board.wait_for_timeout(150)
        board.mouse.up()
        assert abs(abs(moved) - 150) < 2, f"facing east the ribbon moved {moved}px for 150px along it"
        settled(board, "the drag facing east")
        board.wait_for_timeout(300)
        shot(board, "lobby-showcase-east.png")
        a("POST", "/face", {"edge": "south"})
        wait(lambda: not board.evaluate("document.getElementById('center').classList.contains('sideways')"), 3, "the lobby to face south")
        board.wait_for_timeout(700)

        # Choose this game…: the classic window with the game's settings; a setting changed there reaches the game.
        game = next(g for g in games if g["id"] == "coin-flip")
        board.click(".sc-arrow.prev")  # any arrow: the card comes into sight when tapped
        settled(board, "before choosing")
        board.evaluate("document.querySelector(\".sc-card[data-sc-focus='coin-flip']\").click()")
        wait(lambda: ribbon(board)["inView"] == "coin-flip", 3, "Coin Flip in view")
        r = settled(board, "Coin Flip into sight")
        mine = next((c for c in r["seen"] if c["id"] == "coin-flip"), None)
        assert mine and LEAD - 1 <= mine["left"] <= r["width"] - LEAD - 200 + 1, f"the game in view is not whole in sight: {mine}"
        assert board.locator(".sc-status").inner_text() == "Ready to play"
        board.click(".sc-cta [data-game='coin-flip']")
        board.locator(".dialog.form").wait_for()
        assert board.locator(".dialog.form h2").inner_text() == game["name"]
        board.click(".dialog [name=rounds]")  # typed on the board's number pad (D-252)
        pad = board.locator(".overlay.number-pad")
        pad.wait_for()
        pad.locator("[data-clear]").click()
        pad.locator("[data-key='2']").click()
        pad.locator("[data-enter]").click()
        pad.wait_for(state="detached")
        board.click(".dialog [data-x=yes]")
        board.locator(".main.waiting").wait_for()
        assert a("GET", "/state")["game"]["settings"]["rounds"] == 2, "the setting changed in the window did not reach the game"
        # The chosen game's screen: its name, its picture, and "In short" from its rules for players.
        assert board.locator(".main.waiting h1").inner_text() == game["name"]
        wait(lambda: board.evaluate("document.querySelector('.sc-ready-art img')?.naturalWidth > 0"), 5, "the chosen game's picture")
        assert board.locator(".sc-short li").count() >= 2, "the chosen game's screen has no In short"
        # + AI player seats one; Start game starts the game.
        seated = len(a("GET", "/state")["players"])
        board.click(".main.waiting [data-add-ai]")
        wait(lambda: len(a("GET", "/state")["players"]) == seated + 1, 5, "the AI player")
        wait(lambda: board.locator(".ready-list .chip").count() == seated + 1, 5, "the AI player's chip")
        board.wait_for_timeout(300)
        shot(board, "lobby-showcase-chosen.png")
        board.locator(".main.waiting [data-start]:not([disabled])").click()
        wait(lambda: a("GET", "/state")["phase"] == "active", 10, "the game to start")
        board.locator("#game-layer:not([hidden])").wait_for()
        a("POST", "/game/end", {})
        wait(lambda: a("GET", "/state")["phase"] == "finished", 10, "the game to end")
        a("POST", "/game/close", {})
        board.locator(".sc-card").first.wait_for()
        assert ribbon(board)["inView"] == "coin-flip", "back in the lobby the game that was played is not in view"

        # The browser keeps the look; ?lobby=classic ends it.
        board.goto(BASE + "/board/")
        board.locator(".sc-card").first.wait_for()
        board.goto(BASE + "/board/?lobby=classic")
        board.locator(".games .tile").first.wait_for()
        board.goto(BASE + "/board/")
        board.locator(".games .tile").first.wait_for()
        assert board.locator(".sc-card").count() == 0
        ctx.close()

        # Nobody at the board for a while: the lobby shows the next game; a touch ends that.
        ctx = br.new_context(viewport={"width": 1920, "height": 1080})
        board = ctx.new_page()
        watch(board, "board, the tour")
        board.clock.install()
        board.goto(BASE + "/board/?lobby=showcase")
        board.locator(".sc-card").first.wait_for()
        start = ribbon(board)["inView"]
        board.clock.run_for(20_000)
        assert ribbon(board)["inView"] == start, "the tour began before the board was left alone long enough"
        board.clock.run_for(8_000)
        wait(lambda: ribbon(board)["inView"] != start, 3, "the tour's first game")
        second = ribbon(board)["inView"]
        assert board.locator(".sc-hero.touring").count() == 1
        board.clock.run_for(10_000)
        wait(lambda: ribbon(board)["inView"] not in (start, second), 3, "the tour's next game")
        toured = ribbon(board)["inView"]
        assert not next(g for g in games if g["id"] == toured).get("test"), "the tour shows a test game"
        board.mouse.move(900, 500)
        board.mouse.move(905, 505)
        assert board.locator(".sc-hero.touring").count() == 0, "a touch did not end the tour"
        board.clock.run_for(12_000)
        assert ribbon(board)["inView"] == toured, "the tour went on right after a touch"
        ctx.close()

        # Reduce motion: no tour, and the arrows jump.
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, reduced_motion="reduce")
        board = ctx.new_page()
        watch(board, "board, reduce motion")
        board.clock.install()
        board.goto(BASE + "/board/?lobby=showcase")
        board.locator(".sc-card").first.wait_for()
        r = ribbon(board)
        board.click(".sc-arrow.next")
        jumped = ribbon(board)
        assert not jumped["moving"] and jumped["x"] == r["x"] + 3 * STRIDE, f"with reduce motion the arrow slid: {jumped}"
        board.clock.run_for(60_000)
        assert ribbon(board)["inView"] == r["inView"], "with reduce motion the lobby went on a tour"
        ctx.close()
        br.close()
finally:
    proc.terminate()
    proc.wait()

if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: the showcase lobby shows every game, its ribbon follows the finger round and round, a game is chosen, set up and started from it, and the classic lobby is the default")
