"""Browser check for Casino on a real Table Host: the board and two phones (390 and 320 px) with AI players.

  - a chip dragged or tapped onto the cloth, or on from there, waits for a yes on its player's phone; no leaves all as it was;
  - two hands drag two chips at once; an AI player's chips stay where they are; whoever trusts the board isn't asked;
  - the ball runs and comes to rest in the pocket of the number that is then paid, in both looks;
  - a free seat on the board invites an AI player, and somebody with a phone, into the running game;
  - the phone keeps to its width, bets with a tap, and shows what has been; no error on any page.

  python3 scripts/e2e/casino.py out/
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import errors, join_deck, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("PORT", "8371"))
BASE, KEY = f"http://127.0.0.1:{PORT}", "k"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
a = table_api(BASE, KEY)
mid = lambda e: (lambda b: (b["x"] + b["width"] / 2, b["y"] + b["height"] / 2))(e.bounding_box())
WIDE = "() => [...document.querySelectorAll('.cd *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName).concat(document.documentElement.scrollWidth > innerWidth ? ['the page'] : [])"
CHIPS = "() => [...document.querySelectorAll('.cs-chips .cs-chip')].length"


def pull(page, frm, to, steps=10):
    page.mouse.move(*frm)
    page.mouse.down()
    for k in range(1, steps + 1):
        page.mouse.move(frm[0] + (to[0] - frm[0]) * k / steps, frm[1] + (to[1] - frm[1]) * k / steps)
        page.wait_for_timeout(12)
    page.mouse.up()


def main():
    proc = start_table(PORT, TABLE_KEY=KEY, GAMES_DIR=os.path.join(ROOT, "games"), AI_DELAY_MS="150", PUBLIC_URL=BASE)
    try:
        with sync_playwright() as p:
            br = p.chromium.launch()
            board = br.new_page(viewport={"width": 1920, "height": 1080})
            watch(board, "board")
            board.goto(BASE + "/board/")
            phones = []
            for name, w in (("Klaus", 390), ("Mira", 320)):
                d = br.new_context(viewport={"width": w, "height": 780}, device_scale_factor=2, has_touch=True).new_page()
                watch(d, name, ignore=("navigator.vibrate",))
                phones.append(join_deck(d, a("GET", "/join")["url"], name))
            klaus, mira = phones
            a("POST", "/game/select", {"gameId": "casino", "settings": {"rounds": 2, "resultSeconds": 0, "look": os.environ.get("LOOK", "velvet")}})
            for _ in range(4):
                a("POST", "/ai", {})
            for d in phones:
                d.click("#ready")
            wait(lambda: all(x["ready"] for x in a("GET", "/state")["players"]), 5, "everyone to be ready")
            a("POST", "/game/start")
            board.wait_for_selector(".cs-tray.own")
            # The music of the look, and the room; both go when the table wants none.
            board.mouse.click(960, 12)
            heard = lambda: board.evaluate("window.casinoMusic")
            wait(lambda: heard() and heard()["track"] in {"velvet": ("salon", "harbour", "midnight"), "silver": ("piano", "closing", "cafe")}[os.environ.get("LOOK", "velvet")] and heard()["room"], 8, "the music")
            t0 = heard()["at"]
            wait(lambda: heard()["at"] > t0 + 1, 8, "the music to go on")
            a("POST", "/game/prefs", {"prefs": {"background": "room"}})
            wait(lambda: heard()["track"] is None and heard()["room"], 5, "the room alone")
            a("POST", "/game/prefs", {"prefs": {"background": "off"}})
            wait(lambda: heard()["room"] is None and heard()["level"] == 0, 5, "silence")
            a("POST", "/game/prefs", {"prefs": {"background": "music"}})
            wait(lambda: heard()["track"], 5, "the music again")
            # One piece fades into the next.
            first = heard()["track"]
            wait(lambda: heard()["at"] > 0.5, 5, "the piece to begin")
            board.evaluate("window.casinoMusic.hurry()")
            wait(lambda: heard()["track"] is None, 12, "the piece to fade")
            wait(lambda: heard()["track"] not in (None, first), 8, "the next piece")
            # Two people in the south: every number is printed once, as on a real table.
            assert board.locator(".cs-root").get_attribute("data-num") == "one" and not board.locator(".cs-cell[data-n='17'] i").is_visible()
            seat = {x["name"]: x["seat"] for x in a("GET", "/state")["players"]}
            tray = lambda n: board.locator(f".cs-tray[data-seat='{seat[n]}']")
            cell = lambda n: board.locator(f".cs-cloth [data-n='{n}']")
            view = lambda d: d.locator(".cd-pts b").inner_text()
            wait(lambda: board.locator(".cs-tray.ready").count() == 4, 12, "the AI players to bet")
            board.wait_for_timeout(900)
            before = board.evaluate(CHIPS)

            # From the own tray onto a number: a proposal, until the phone says yes. The chip stays under the pointer as it was taken.
            x, y = mid(cell(17))
            pull(board, mid(tray("Klaus").locator("[data-v='100']")), (x, y))
            board.locator(".cs-chips .cs-chip.ask").wait_for()
            klaus.locator(".cd-ask", has_text="100 on 17").wait_for()
            assert board.locator(".cs-info.show").count() == 0, "a chip that was dragged was taken for a tap"
            # Tapped, the field says that the chip waits.
            board.mouse.click(x, y)
            board.locator(".cs-info.show p.asks", has_text="waiting for a yes").wait_for()
            board.mouse.click(x, y)
            # Let go beside the cloth, a chip glides back into its tray. Held off its middle, it stays off the pointer's.
            ten = mid(tray("Klaus").locator("[data-v='10']"))
            board.mouse.move(ten[0] + 12, ten[1] + 8)
            board.mouse.down()
            board.mouse.move(700, 700, steps=6)
            h = mid(board.locator(".cs-held .cs-chip"))
            assert abs(h[0] - 688) < 2 and abs(h[1] - 692) < 2, f"the chip jumped to the pointer: {h}"
            board.mouse.up()
            seen = board.evaluate("() => new Promise((ok) => { const l = [], t = setInterval(() => { const c = document.querySelector('.cs-held .cs-chip'); if (!c) { clearInterval(t); return ok(l); } l.push(c.getBoundingClientRect().x + c.offsetWidth / 2); }, 20); })")
            assert len(seen) > 4 and abs(seen[-1] - ten[0]) < 60, f"the chip did not glide back: {seen}"
            assert view(klaus) == "1000", "a chip counts before the player said yes"
            klaus.screenshot(path=f"{OUT}/ask.png")
            klaus.click(".cd-ask [data-yes=yes][data-ask]")
            wait(lambda: view(klaus) == "900", 4, "the bet to count")
            wait(lambda: board.locator(".cs-chips .cs-chip.ask").count() == 0, 4, "the chip to lie still")
            # Spin is the yes and the ready in one; once more, and it is taken back.
            pull(board, mid(tray("Klaus").locator("[data-v='10']")), mid(cell(5)))
            klaus.locator(".cd-ask", has_text="10 on 5").wait_for()
            klaus.click(".cd-spin")
            board.locator(f".cs-tray.ready[data-seat='{seat['Klaus']}']").wait_for()
            wait(lambda: view(klaus) == "890" and klaus.locator(".cd-ask").is_hidden(), 3, "Spin to be the yes, too")
            klaus.click(".cd-spin")
            wait(lambda: not klaus.locator(".cd-spin.on").count(), 3, "the phone to bet again")
            klaus.click("[data-do=undo]")
            wait(lambda: view(klaus) == "900", 3, "the ten to come back")
            # Moved on to red by a finger, no; and again, yes. Meanwhile the old bet stays, faintly.
            own = board.locator(f".cs-chips .cs-chip.own[data-seat='{seat['Klaus']}']")
            red = mid(board.locator(".cs-cell em.red"))
            for answer, lies in (("no", "17"), ("yes", "red")):
                pull(board, mid(own), red)
                klaus.locator(".cd-ask", has_text="Move 100 from 17 to Red").wait_for()
                wait(lambda: board.locator(".cs-chips .leaving").count() == 1, 3, "the old bet, faintly")
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/asking.png")
                klaus.click(f".cd-ask [data-yes={answer}][data-ask]")
                wait(lambda: own.evaluate_all("(l) => l.map((e) => e.dataset.spot)") == [lies], 4, f"the chip on {lies} after {answer}")
            # Two hands at once: two players each drag a chip of their own.
            cdp = board.context.new_cdp_session(board)
            hands = [(mid(tray("Klaus").locator("[data-v='10']")), mid(cell(5))), (mid(tray("Mira").locator("[data-v='50']")), mid(cell(32)))]
            at = lambda k: [{"x": a_[0] + (b_[0] - a_[0]) * k, "y": a_[1] + (b_[1] - a_[1]) * k, "id": i} for i, (a_, b_) in enumerate(hands)]
            cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": at(0)})
            for k in range(1, 9):
                cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": at(k / 8)})
                board.wait_for_timeout(16)
            assert board.locator(".cs-held .cs-chip").count() == 2, "two chips in two hands"
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            klaus.locator(".cd-ask", has_text="10 on 5").wait_for()
            mira.locator(".cd-ask", has_text="50 on 32").wait_for()
            klaus.click(".cd-ask [data-yes=no][data-ask]")
            mira.click(".cd-ask [data-yes=no][data-ask]")
            wait(lambda: board.locator(".cs-chips .ask").count() == 0, 4, "both chips to go back")
            # Another player's phone is not asked, and an AI player's chips stay where they are.
            other = board.locator(".cs-chips .cs-chip:not(.own)").first
            was = other.get_attribute("data-spot"), board.evaluate(CHIPS)
            pull(board, mid(other), (900, 850))
            board.wait_for_timeout(300)
            assert (other.get_attribute("data-spot"), board.evaluate(CHIPS)) == was, "an AI player's chip was moved"
            # A tap on a chip, then on the cloth; whoever trusts the board isn't asked.
            mira.locator(".cd-locker").click()
            tray("Mira").locator("[data-do=done]").wait_for()
            tray("Mira").locator("[data-v='50']").click()
            cell(8).click()
            wait(lambda: view(mira) == "950", 4, "the tapped bet")
            tray("Mira").locator("[data-do=undo]").click()
            wait(lambda: view(mira) == "1000", 4, "the bet to come back")
            # The phone bets with a tap; near a line it is for both numbers.
            mira.evaluate("scrollTo(0, document.querySelector('.cd-chips').getBoundingClientRect().top + scrollY - 90)")
            r = mira.locator(".cd-cloth [data-n='20']").bounding_box()
            mira.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
            wait(lambda: view(mira) == "950", 4, "the phone's bet")
            mira.mouse.click(r["x"] + r["width"] / 2, r["y"] + 1)
            wait(lambda: "17 and 20" in mira.locator(".cd-hint").inner_text(), 4, "the bet on two numbers")
            # And a chip pulled there: onto the cloth it is a bet, beside it it goes back.
            ten = mira.locator(".cd-chip[data-v='10']")
            had = int(view(mira))
            pull(mira, mid(ten), mid(mira.locator(".cd-cloth [data-n='2']")))
            wait(lambda: int(view(mira)) == had - 10 and mira.locator(".cd-held").count() == 0, 4, "the pulled chip to be a bet")
            assert "2 <b>10</b>" in mira.locator(".cd-hint").inner_html(), mira.locator(".cd-hint").inner_html()
            pull(mira, mid(ten), (160, 30))
            wait(lambda: mira.locator(".cd-held").count() == 0, 3, "the chip to go back")
            assert int(view(mira)) == had - 10, "a chip let go beside the cloth became a bet"
            # A tap on an own bet shows who is there, and takes it back.
            twenty = mid(mira.locator(".cd-cloth [data-n='20']"))
            mira.mouse.click(*twenty)
            mira.locator(".cd-card p", has_text="You").first.wait_for()
            mira.wait_for_timeout(350)
            mira.screenshot(path=f"{OUT}/card.png")
            lies, field = mid(mira.locator(".cd-bets [data-at='2'] b")), mid(mira.locator(".cd-cloth [data-n='2']"))
            assert abs(lies[0] - field[0]) < 2 and abs(lies[1] - field[1]) < 2, f"the chip lies beside its field: {lies} {field}"
            mira.click(".cd-card [data-take='20']")
            wait(lambda: int(view(mira)) == had + 40 and not mira.locator(".cd-card").is_visible(), 4, "the bet to come back")
            # On the board a tap on a field says what it is and who has bet there, also under chips.
            for held in board.locator(".cs-tray .cs-chip.armed").all():
                held.click()
            for place in (red, mid(cell(25))):  # (the first is a chip of Klaus: a tap does not pick it up)
                board.mouse.click(*place)
                board.locator(".cs-info.show h4").wait_for()
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/info.png" if place is red else f"{OUT}/info-25.png")
            assert "35 to 1" in board.locator(".cs-info h4").inner_text()
            board.mouse.click(*place)
            wait(lambda: board.locator(".cs-info.show").count() == 0, 3, "the note to go")
            # Another picture, one nobody has.
            klaus.click(".cd-me")
            klaus.screenshot(path=f"{OUT}/faces.png")
            free = klaus.locator(".cd-sheet [data-face]:not([disabled]):not(.own)").first
            face = free.get_attribute("data-face")
            free.click()
            board.locator(f".cs-face[src*='{face}']").wait_for()
            for d, n in ((klaus, "klaus"), (mira, "mira")):
                d.evaluate("scrollTo(0, 0)")
                d.screenshot(path=f"{OUT}/{n}-bets.png", full_page=True)
                assert not d.evaluate(WIDE), f"{n}: {d.evaluate(WIDE)}"
            board.screenshot(path=f"{OUT}/bets.png")

            # An AI player on a free seat, chosen on the board.
            free = board.locator(".cs-free button")
            assert free.count() == 2, f"{free.count()} free seats"
            free.first.click()
            board.locator(".free-seat [data-in=ai]").wait_for()
            board.screenshot(path=f"{OUT}/invite.png")
            board.click(".free-seat [data-in=ai]")
            board.get_by_role("button", name="Sit down").click()
            wait(lambda: len(a("GET", "/state")["players"]) == 7, 5, "the AI player to sit down")
            wait(lambda: board.locator(".cs-free button").count() == 1, 5, "one free seat")
            board.locator(".cs-free button").click()
            board.click(".free-seat [data-in=local]")
            board.locator(".free-seat .join-big img").wait_for()
            late = br.new_context(viewport={"width": 390, "height": 780}, has_touch=True).new_page()
            watch(late, "late", ignore=("navigator.vibrate",))
            late.goto(a("GET", "/join")["url"])
            late.fill("input[name=name]", "Bea")
            late.click("button[type=submit]")
            late.locator(".cd-cloth").wait_for()
            wait(lambda: board.locator(".free-seat").count() == 0, 5, "the window to close")
            assert board.locator(".cs-tray").count() == 8
            a("POST", "/game/prefs", {"prefs": {"cloth": "both"}})
            board.locator(".cs-root[data-num=both]").wait_for()
            board.locator(".cs-cell[data-n='17'] i").wait_for()
            board.screenshot(path=f"{OUT}/both.png")
            for side in ("north", "south"):
                a("POST", "/game/prefs", {"prefs": {"cloth": side}})
                board.locator(f".cs-root[data-num=one][data-face={side}]").wait_for()
                assert not board.locator(".cs-cell[data-n='17'] i").is_visible()
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/cloth-{side}.png")
            a("POST", "/game/prefs", {"prefs": {"cloth": "auto"}})

            for n in range(2):
                board.locator(".cs-hub [data-do=spin]").click()
                board.locator(".cs-sign.near", has_text="No more bets").wait_for(timeout=12000)
                if n == 0:
                    board.wait_for_timeout(3500)
                    board.screenshot(path=f"{OUT}/run.png")
                assert "No more bets" in klaus.locator(".cd-say").inner_text()
                assert board.locator(".cs-sign.near").inner_text().startswith("No more bets")
                board.locator(".cs-number").wait_for(timeout=16000)
                board.wait_for_timeout(500)
                board.screenshot(path=f"{OUT}/number-{n}.png")
                won = board.locator(".cs-number").inner_text()
                # The slip: bet by bet, and what each player won or lost; a tapped line shows its chips and whose they were.
                slip = board.locator(".cs-bill.out")
                slip.wait_for(timeout=9000)
                board.wait_for_timeout(800)
                slip.locator("[data-by=bets]").click()
                line = slip.locator(".cs-rows > button", has_text="Klaus" if n == 0 else "").first
                line.click()
                board.locator(".cs-chips .past.sel").wait_for()
                top = board.locator(".cs-chips .past.sel").first.evaluate("(e) => { const r = e.getBoundingClientRect(), l = [...document.querySelectorAll('.cs-chips .cs-chip')].filter((c) => c !== e && Math.hypot(c.getBoundingClientRect().x - r.x, c.getBoundingClientRect().y - r.y) < 50); return l.every((c) => Number(c.style.zIndex || 0) < Number(e.style.zIndex)); }")
                assert top, "the tapped chip is not on top of its pile"
                assert board.locator(".cs-lit i").count() == 1 and board.locator(".cs-cell.on").count() > 0
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/slip-{n}.png")
                slip.locator("[data-by=net]").click()
                assert slip.locator(".cs-rows > button").count() == 8
                slip.locator(".cs-rows > button", has_text="Klaus").click()
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/slip-net-{n}.png")
                # A tap on somebody's picture shows their evening; another one puts it away.
                board.locator(f".cs-seats [data-of='{seat['Klaus']}'] .cs-face").click()
                board.locator(".cs-seats .cs-face").nth(4).click()
                wait(lambda: board.locator(".cs-people button").count() == 2, 3, "two players' evenings")
                board.wait_for_timeout(350)
                board.screenshot(path=f"{OUT}/people-{n}.png")
                for card in board.locator(".cs-people button").all()[::-1]:
                    card.click()
                assert board.locator(".cs-people button").count() == 0
                if n == 0:
                    slip.locator("[data-slip=close]").click()
                    wait(lambda: not board.locator(".cs-bill").is_visible() and board.locator(".cs-chips .past").count() == 0, 3, "the slip to slide back")
                    board.locator(".cs-pull").click()
                    slip.wait_for()
                assert board.locator(".cs-cell.win").get_attribute("data-n") == won
                assert won in board.locator(".cs-sign.near .cs-say").inner_text(), "the sign doesn't say the number"
                if n == 0:  # (after the last spin the phone goes to its results)
                    wait(lambda: won in klaus.locator(".cd-say").inner_text(), 3, "the number on the phone")
                if n < 1:
                    slip.locator("[data-do=next]").wait_for(timeout=9000)
                    if n == 0:
                        klaus.screenshot(path=f"{OUT}/klaus-stats.png", full_page=True)
                    past = board.locator(".cs-chips .past").count()
                    slip.locator("[data-do=next]").click()
                    slip.locator("[data-do=spin]").wait_for(timeout=5000)
                    wait(lambda: board.locator(".cs-tray.ready").count() >= 5, 12, "the AI players to bet again")
                    # Still looking back: the new bets lie there only when the slip is put away.
                    assert board.locator(".cs-chips .past").count() == past and board.locator(".cs-chips .cs-chip:not(.past)").count() == 0
                    assert "Looking back" in board.locator(".cs-sign.near").inner_text()
                    board.screenshot(path=f"{OUT}/back.png")
                    a("POST", "/face", {"edge": "north"})
                    board.locator(".cs-root[data-front=north]").wait_for()
                    board.wait_for_timeout(700)
                    board.screenshot(path=f"{OUT}/back-north.png")
                    a("POST", "/face", {"edge": "south"})
                    board.locator(".cs-root[data-front=south]").wait_for()
                    board.wait_for_timeout(600)
                    slip.locator("[data-slip=close]").click()
                    wait(lambda: board.locator(".cs-chips .past").count() == 0 and board.locator(".cs-chips .cs-chip").count() > 3, 4, "the bets of now")
                    board.wait_for_timeout(700)
                    board.screenshot(path=f"{OUT}/now.png")
                    # A player's card tells what lies there now, and stays as it is when another one opens.
                    board.locator(f".cs-seats [data-of='{seat['Klaus']}'] .cs-face").click()
                    mine = board.locator(f".cs-people [data-of='{seat['Klaus']}'] button")
                    assert "No bet on this spin yet" in mine.inner_text(), mine.inner_text()
                    mine.evaluate("(e) => (e.same = 1)")
                    board.locator(".cs-seats .cs-face").nth(5).click()
                    assert "On the cloth" in board.locator(".cs-people button").nth(1).inner_text()
                    assert mine.evaluate("(e) => e.same") == 1, "the first card was made anew"
                    board.wait_for_timeout(300)
                    board.screenshot(path=f"{OUT}/cards.png")
            board.locator("#stats-button").wait_for(timeout=15000)
            board.wait_for_timeout(500)
            board.screenshot(path=f"{OUT}/end.png")
            board.click("#stats-button")
            board.locator(".of-game .award").first.wait_for()
            board.wait_for_timeout(600)
            board.screenshot(path=f"{OUT}/awards.png")
            klaus.wait_for_timeout(500)
            klaus.screenshot(path=f"{OUT}/klaus-end.png")
            br.close()
    finally:
        proc.terminate()
        proc.wait()
    if errors:
        print("BROWSER ERRORS:\n" + "\n".join(errors))
        sys.exit(1)
    print("casino: ok")


if __name__ == "__main__":
    main()
