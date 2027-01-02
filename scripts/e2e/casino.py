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
from common import REPO, errors, join_deck, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("PORT", "8371"))
BASE, KEY = f"http://127.0.0.1:{PORT}", "k"
a = table_api(BASE, KEY)


def mid(e):
    """The middle of an element; looked up again when the board has just drawn it anew."""
    b = e.bounding_box()
    for _ in range(20):
        if b:
            break
        time.sleep(0.05)
        b = e.bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


WIDE = "() => [...document.querySelectorAll('.cd *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName).concat(document.documentElement.scrollWidth > innerWidth ? ['the page'] : [])"
ONE = ".cs-chips > .cs-chip[data-seat='SEAT'], .cs-wait > .cs-chip[data-seat='SEAT'], .cs-held > .cs-chip[data-seat='SEAT']"


def pull(page, frm, to, steps=10):
    page.mouse.move(*frm)
    page.mouse.down()
    for k in range(1, steps + 1):
        page.mouse.move(frm[0] + (to[0] - frm[0]) * k / steps, frm[1] + (to[1] - frm[1]) * k / steps)
        page.wait_for_timeout(12)
    page.mouse.up()


def main():
    proc = start_table(PORT, TABLE_KEY=KEY, GAMES_DIR=os.path.join(REPO, "games"), AI_DELAY_MS="150", PUBLIC_URL=BASE)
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
            start_game(phones, a, 5)
            board.wait_for_selector(".cs-tray.own")
            # The music of the look, and the room; both go when the table wants none.
            board.mouse.click(960, 12)
            heard = lambda: board.evaluate("window.casinoMusic")
            wait(lambda: heard() and heard()["track"] in {"velvet": ("salon", "harbour", "midnight", "terrace", "vibes", "trio", "flute"), "silver": ("piano", "closing", "cafe", "clarinet", "cello", "waltz", "trumpet")}[os.environ.get("LOOK", "velvet")] and heard()["room"], 8, "the music")
            t0 = heard()["at"]
            wait(lambda: heard()["at"] > t0 + 1, 8, "the music to go on")
            a("POST", "/game/prefs", {"prefs": {"music": "off"}})
            wait(lambda: heard()["track"] is None and heard()["room"], 5, "the room alone")
            a("POST", "/game/prefs", {"prefs": {"music": "off", "room": "off"}})
            wait(lambda: heard()["room"] is None and heard()["music"] == 0, 5, "silence")
            a("POST", "/game/prefs", {"prefs": {"music": "quiet", "room": "quiet"}})
            wait(lambda: heard()["track"], 5, "the music again")
            # One piece fades into the next.
            first = heard()["track"]
            wait(lambda: heard()["at"] > 0.5, 5, "the piece to begin")
            board.evaluate("window.casinoMusic.hurry()")
            wait(lambda: heard()["track"] is None, 12, "the piece to fade")
            wait(lambda: heard()["track"] not in (None, first), 8, "the next piece")
            # A hand turns the ring of numbers for fun: it goes on a little, and stands; the middle and the rim don't.
            disc = board.locator(".cs-wheel").bounding_box()
            cx, cy, rad = disc["x"] + disc["width"] / 2, disc["y"] + disc["height"] / 2, disc["width"] / 2
            pic = lambda: board.evaluate("getComputedStyle(document.querySelector('.cs-wheel .rotor')).transform")
            def still(sec):
                end = time.time() + sec
                was = pic()
                while time.time() < end:
                    board.wait_for_timeout(300)
                    now = pic()
                    if now == was:
                        return True
                    was = now
                return False
            assert still(20), "the wheel does not come to rest"
            stood = pic()
            pull(board, (cx + rad * 0.9, cy - 20), (cx + rad * 0.9, cy + 90))
            board.wait_for_timeout(200)
            assert pic() == stood, "the rim is not for turning"
            pull(board, (cx + rad * 0.5, cy - 60), (cx + rad * 0.5, cy + 90), 7)
            board.wait_for_timeout(150)
            one = pic()
            board.wait_for_timeout(250)
            assert one != stood and pic() != one, "the wheel does not go on turning"
            assert still(8), "a pushed wheel turns too long"
            # The words of a dozen begin at the same distance from their line, and end before the next.
            words = board.evaluate("() => [...document.querySelectorAll('.cs-cell[data-s^=dozen]')].map((c) => { const a = c.getBoundingClientRect(), b = c.firstElementChild.getBoundingClientRect(); return [Math.round(b.left - a.left), Math.round(a.right - b.right)]; })")
            assert len({w[0] for w in words}) == 1 and words[0][0] > 8 and min(w[1] for w in words) > 50, words
            # The settings: no choice is cut off, whichever is on.
            board.click("#settings-button")
            asks = board.locator(".overlay.settings [data-setting=confirm]")
            if asks.count() == 0:
                asks = board.locator(".overlay.settings .row", has_text="Ask the phone").locator(".seg button")
            asks.first.wait_for()
            for text in ("Yes", "No", "Automatic"):
                asks.filter(has_text=text).first.click()
                board.wait_for_timeout(350)
                cut = board.evaluate("() => [...document.querySelectorAll('.overlay.settings .seg')].flatMap((g) => { const o = g.getBoundingClientRect(); return [...g.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (b.scrollWidth > b.clientWidth + 1 || r.right > o.right + 1 || r.left < o.left - 1); }).map((b) => b.innerText); })")
                assert not cut, f"with {text}: {cut} cut off"
                board.locator(".overlay.settings .row", has_text="Ask the phone").first.scroll_into_view_if_needed()
                board.screenshot(path=f"{OUT}/settings-{text}.png")
            board.keyboard.press("Escape")
            if board.locator(".overlay.settings").count():
                board.locator(".overlay.settings").click(position={"x": 5, "y": 5})
            board.locator(".overlay.settings").wait_for(state="detached")
            # Two people in the south: every number is printed once, as on a real table.
            assert board.locator(".cs-root").get_attribute("data-num") == "one" and not board.locator(".cs-cell[data-n='17'] i").is_visible()
            seat = {x["name"]: x["seat"] for x in a("GET", "/state")["players"]}
            tray = lambda n: board.locator(f".cs-tray[data-seat='{seat[n]}']")
            cell = lambda n: board.locator(f".cs-cloth [data-n='{n}']")
            view = lambda d: d.locator(".cd-pts b").inner_text()
            wait(lambda: board.locator(".cs-tray.ready").count() == 4, 30, "the AI players to bet, one chip after the other")
            board.wait_for_timeout(900)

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
            # Moved on to red by a finger, no; and again, yes. Meanwhile the old bet stays, faintly.
            own = board.locator(f".cs-chips .cs-chip.own[data-seat='{seat['Klaus']}']")
            red = mid(board.locator(".cs-cell em.red"))
            for answer, lies in (("no", "17"), ("yes", "red")):
                board.wait_for_timeout(700)  # (it may still be gliding back)
                pull(board, mid(own), red)
                klaus.locator(".cd-ask", has_text="Move 100 from 17 to Red").wait_for()
                wait(lambda: board.locator(".cs-ring").count() == 1, 3, "a ring where the bet was")
                chips = board.locator(ONE.replace("SEAT", str(seat["Klaus"]))).evaluate_all("(l) => l.map((e) => [e.className, e.dataset.spot, e.parentElement.className, e.textContent])")
                assert len(chips) == 1, f"the chip is there twice: {chips}"
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/asking.png")
                klaus.click(f".cd-ask [data-yes={answer}][data-ask]")
                wait(lambda: own.evaluate_all("(l) => l.map((e) => e.dataset.spot)") == [lies], 4, f"the chip on {lies} after {answer}")
            # Pulled off the cloth the chip waits beside the tray: one chip, never two, whatever is said.
            one = ONE.replace("SEAT", str(seat["Klaus"]))
            most = lambda ms: board.evaluate("([q, ms]) => new Promise((ok) => { let m = 0; const t0 = performance.now(), f = () => { m = Math.max(m, [...document.querySelectorAll(q)].filter((e) => getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity > 0.05).length); performance.now() - t0 < ms ? requestAnimationFrame(f) : ok(m); }; f(); })", [one, ms])
            for answer in ("no", "yes"):
                board.wait_for_timeout(700)
                pull(board, mid(own), (870, 910))
                assert most(900) == 1, "the chip moved twice"
                klaus.locator(".cd-ask", has_text="Take 100 off Red").wait_for()
                assert board.locator(".cs-wait > .cs-chip").count() == 1 and board.locator(".cs-ring").count() == 1
                board.screenshot(path=f"{OUT}/beside.png")
                klaus.click(f".cd-ask [data-yes={answer}][data-ask]")
                assert most(900) == 1, f"the chip was there twice after {answer}"
                wait(lambda: board.locator(one).count() == (1 if answer == "no" else 0) and board.locator(".cs-ring").count() == 0, 3, f"the chip after {answer}")
            wait(lambda: view(klaus) == "1000", 3, "the points to be back")
            # What can't be is said in the player's own field.
            pull(board, mid(tray("Klaus").locator("[data-v='100']")), red)
            klaus.click(".cd-ask [data-yes=yes][data-ask]")
            wait(lambda: view(klaus) == "900", 3, "the bet on red")
            pull(board, mid(tray("Klaus").locator("[data-v='100']")), mid(board.locator("[data-s=black]")))
            board.locator(f".cs-seats [data-of='{seat['Klaus']}'] .cs-why", has_text="together").wait_for()
            assert board.locator(".toast").count() == 0, "the table says it, too"
            board.screenshot(path=f"{OUT}/refused.png")
            assert most(700) <= 2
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
            # (It may change its own mind meanwhile: what counts is that no finger holds it, and nobody is asked.)
            board.mouse.move(*mid(other)); board.mouse.down(); board.mouse.move(900, 700, steps=6)
            assert board.locator(".cs-held .cs-chip").count() == 0, "an AI player's chip was taken"
            board.mouse.move(900, 850, steps=4); board.mouse.up()
            board.wait_for_timeout(300)
            assert board.locator(".cs-chip.ask").count() == 0, "an AI player's chip was moved"
            # A tap on a chip, then on the cloth; whoever trusts the board isn't asked.
            mira.locator(".cd-locker").click()
            tray("Mira").locator("[data-do=spin]").wait_for()
            tray("Mira").locator("[data-v='50']").click()
            cell(8).click()
            wait(lambda: view(mira) == "950", 4, "the tapped bet")
            tray("Mira").locator("[data-do=undo]").click()
            wait(lambda: view(mira) == "1000", 4, "the bet to come back")
            # The phone bets with a tap; near a line it is for both numbers.
            mira.evaluate("scrollTo(0, document.querySelector('.cd-chips').getBoundingClientRect().top + scrollY - 90)")
            # With an empty hand a tap only looks; the 10 is chosen at first, tapped again it is let go.
            assert "sel" in mira.locator(".cd-chips [data-v='10']").get_attribute("class")
            mira.click(".cd-chips [data-v='10']")
            mira.click(".cd-cloth", position={"x": 150, "y": 120})
            mira.locator(".cd-card .cd-few").wait_for()
            assert view(mira) == "1000" and mira.locator(".cd-cell.on").count() > 0
            mira.wait_for_timeout(300)
            mira.screenshot(path=f"{OUT}/look.png")
            mira.click(".cd-card h4 span")
            wait(lambda: not mira.locator(".cd-card").is_visible(), 3, "a tap on the card to put it away")
            assert view(mira) == "1000"
            mira.click(".cd-chips [data-v='50']")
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
            # The pictures to choose from follow the look, also while they are open (D-585).
            own_look = os.environ.get("LOOK", "velvet")
            for look in ("silver" if own_look == "velvet" else "velvet", own_look):
                board.click("#settings-button")
                board.locator(".overlay.settings .row", has_text="Look").locator("button", has_text="Silver" if look == "silver" else "Velvet").first.click()
                board.locator(".overlay.settings [data-close-overlay]").click()
                wait(lambda: klaus.evaluate("(l) => [...document.querySelectorAll('.cd-sheet img')].every((i) => i.getAttribute('src').includes(`/${l}/`) && i.complete && i.naturalWidth)", look), 5, f"the pictures of the look {look}")
            free = klaus.locator(".cd-sheet [data-face]:not([disabled]):not(.own)").first
            face = free.get_attribute("data-face")
            free.click()
            board.locator(f".cs-face[src*='{face}.webp']").wait_for()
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
            # It goes again, in the settings (D-586): only AI players can be removed, a person has no such choice.
            before = {x["id"] for x in a("GET", "/state")["players"]}
            board.click("#settings-button")
            person = next(x for x in a("GET", "/state")["players"] if x["kind"] == "human")
            board.click(f".overlay.settings [data-exchange='{person['id']}']")
            board.locator(".overlay.exchange [data-ex=ai]").wait_for()
            assert board.locator(".overlay.exchange [data-ex=remove]").count() == 0, "a person can be removed"
            board.click(".overlay.exchange [data-close-overlay]")
            gone = a("GET", "/state")["removable"][-1]
            board.click(f".overlay.settings [data-exchange='{gone}']")
            board.locator(".overlay.exchange [data-ex=remove]").wait_for()
            board.screenshot(path=f"{OUT}/remove.png")
            board.click(".overlay.exchange [data-ex=remove]")
            wait(lambda: {x["id"] for x in a("GET", "/state")["players"]} == before - {gone}, 5, "the AI player to leave")
            board.locator(".overlay.exchange").wait_for(state="detached")
            board.click(".overlay.settings [data-close-overlay]")
            wait(lambda: board.locator(".cs-free button").count() == 2 and board.locator(".cs-tray").count() == 6, 5, "its seat to be free")
            board.screenshot(path=f"{OUT}/removed.png")
            a("POST", "/ai", {})
            wait(lambda: board.locator(".cs-free button").count() == 1, 5, "one free seat again")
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
                # On the wheel, or on a phone: the ball sets out, and everybody has a last moment.
                if n == 0:
                    board.locator(".cs-hub [data-do=spin]").click()
                else:
                    klaus.locator(".cd-spin", has_text="Spin").click()
                board.locator(".cs-sign.near", has_text="Last bets").wait_for(timeout=3000)
                wait(lambda: klaus.locator(".cd-spin.last").count() and mira.locator(".cd-spin.last").count(), 3, "the phones to count down")
                klaus.screenshot(path=f"{OUT}/last-bets.png")
                assert tray("Mira").locator("[data-do=spin]").is_disabled()
                cutoff = "Rien ne va plus" if os.environ.get("LOOK") == "silver" else "No more bets"
                board.locator(".cs-sign.near", has_text=cutoff).wait_for(timeout=12000)
                if n == 0:
                    board.wait_for_timeout(3500)
                    board.screenshot(path=f"{OUT}/run.png")
                wait(lambda: cutoff in klaus.locator(".cd-say").inner_text(), 3, "the phone to say it, too")
                assert board.locator(".cs-sign.near").inner_text().startswith(cutoff)
                bets = board.evaluate("() => { const n = () => document.querySelectorAll('.cs-chips > .cs-chip').length; window.fewest = n(); clearInterval(window.counting); window.counting = setInterval(() => (window.fewest = Math.min(window.fewest, n())), 30); return n(); }")
                board.locator(".cs-number").wait_for(timeout=16000)
                won = board.locator(".cs-number").inner_text()
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/number-{n}.png")
                # The slip: bet by bet, and what each player won or lost; a tapped line shows its chips and whose they were.
                slip = board.locator(".cs-bill.out")
                slip.wait_for(timeout=9000)
                assert board.locator(".cs-seats em").count() >= 5, "the name fields say what the spin brought"
                # The chips never left: they tell who won, and go once, with the slip (D-583).
                assert board.evaluate("() => window.fewest") >= bets, f"{bets} chips lay there, and for a while only {board.evaluate('() => window.fewest')}"
                net = a("GET", "/game/board")["view"]["log"][-1]["net"]
                best = max([0, *net.values()])
                up = [s for s, x in net.items() if x > 0]
                assert board.locator(".cs-seats .kit-plate.win").count() == len(up) and board.locator(".cs-seats .kit-plate.top").count() == sum(x == best for x in net.values() if x > 0), net
                say = board.locator(".cs-sign.near .cs-say").inner_text()
                assert (f"{best}" in say and "win" in say) if best else "house wins" in say, say
                wins = a("GET", "/game/board")["view"]["paid"]
                assert board.locator(".cs-chips .past.won").count() == len(wins) and board.locator(".cs-chips .past.lost").count() == len(a("GET", "/game/board")["view"]["bill"]["bets"]) - len(wins)
                assert board.locator(".cs-pays span").count() == len({w["spot"] for w in wins}), "one note for each field that won"
                board.wait_for_timeout(800)
                slip.locator("[data-by=bets]").click()
                line = slip.locator(".cs-rows > button", has_text="Klaus" if n == 0 else "").first
                line.click()
                board.locator(".cs-chips .past.sel").wait_for()
                top = board.locator(".cs-chips .past.sel").first.evaluate("(e) => { const r = e.getBoundingClientRect(), l = [...document.querySelectorAll('.cs-chips .cs-chip')].filter((c) => c !== e && Math.hypot(c.getBoundingClientRect().x - r.x, c.getBoundingClientRect().y - r.y) < 50); return l.every((c) => Number(c.style.zIndex || 0) < Number(e.style.zIndex)); }")
                assert top, "the tapped chip is not on top of its pile"
                assert board.locator(".cs-seats .kit-plate.lit").count() == 1 and board.locator(".cs-cell.on").count() > 0
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/slip-{n}.png")
                slip.locator("[data-by=net]").click()
                assert slip.locator(".cs-rows > button").count() == 8
                slip.locator(".cs-rows > button", has_text="Klaus").click()
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/slip-net-{n}.png")
                # The standings: everybody, by what they have; the three choices fit their buttons.
                slip.locator("[data-by=place]").click()
                has = [int(x) for x in slip.locator(".cs-place > b").all_inner_texts()]
                assert has == sorted((x["points"] - x["owed"] + x["staked"] for x in a("GET", "/game/board")["view"]["players"]), reverse=True), has
                assert slip.locator(".cs-place > i").first.inner_text() == "1"
                assert slip.locator("nav button").evaluate_all("(l) => l.every((e) => e.scrollWidth <= e.clientWidth)"), "a choice is cut off"
                board.wait_for_timeout(300)
                board.screenshot(path=f"{OUT}/slip-place-{n}.png")
                # A tap on somebody's picture shows their evening; another one puts it away.
                board.locator(f".cs-seats [data-of='{seat['Klaus']}'] .cs-face").click()
                board.locator(".cs-seats .cs-face").nth(4).click()
                wait(lambda: board.locator(".cs-drawer.out").count() == 2, 3, "two players' evenings")
                board.wait_for_timeout(700)
                board.screenshot(path=f"{OUT}/people-{n}.png")
                texts = board.locator(".cs-drawer.out .graph text").all_text_contents()
                assert "1" in texts and any(len(t) > 2 for t in texts), f"the graph has no scale: {texts}"
                for card in board.locator(".cs-drawer.out button").all()[::-1]:
                    card.click()
                board.wait_for_timeout(100)
                assert board.locator(".cs-drawer.out").count() == 0
                if n == 0:
                    klaus.screenshot(path=f"{OUT}/klaus-stats.png", full_page=True)
                    assert board.locator(".cs-cell.win").get_attribute("data-n") == won
                    # A tapped field says what each bet brought, and takes the place of what was tapped in the slip (D-577).
                    slip.locator("[data-by=bets]").click()
                    slip.locator(".cs-rows > button", has_text="Mira").first.click()
                    board.locator(".cs-chips .past.sel").wait_for()
                    board.locator(".cs-cell[data-s=red]").click(position={"x": 6, "y": 6})
                    assert board.locator(".cs-chips .past.sel, .cs-chips .past.dim, .cs-rows > .sel, .cs-seats .kit-plate.lit").count() == 0, "two things are chosen at the same time"
                    assert board.locator(".cs-cell.on[data-s=red]").count() == 1
                    slip.locator(".cs-rows > button", has_text="Mira").first.click()
                    assert board.locator(".cs-info.show").count() == 0 and board.locator(".cs-chips .past.sel").count() == 1, "the note stays beside the slip's choice"
                    board.locator(".cs-cell[data-s=red]").click(position={"x": 6, "y": 6})
                    said = board.locator(".cs-info.show p", has_text="Klaus").locator("b small").inner_text()
                    assert said == ("won 100" if board.locator(f".cs-cell.red[data-n='{won}']").count() else "lost"), said
                    board.wait_for_timeout(600)
                    board.screenshot(path=f"{OUT}/info-won.png")
                    board.mouse.click(520, 1010)
                    slip.locator("[data-slip=close]").click()
                    wait(lambda: not board.locator(".cs-bill").is_visible() and board.locator(".cs-chips .past").count() == 0, 3, "the slip to slide back")
                assert n == 0 or won in board.locator(".cs-sign.near .cs-say").inner_text(), "the sign doesn't say the number"
                if n < 1:
                    # Put away, it opened the next round; the tab at the frame brings it back.
                    board.locator(".cs-hub [data-do=spin]").wait_for(timeout=5000)
                    board.locator(".cs-slot:not(.right) .cs-pull").click()
                    slip.wait_for()
                    past = board.locator(".cs-chips .past").count()
                    wait(lambda: board.locator(".cs-tray.ready").count() >= 5, 30, "the AI players to bet again")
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
                    mine = board.locator(f".cs-drawer.out[data-of='{seat['Klaus']}'] button")
                    assert "No bet on this spin yet" in mine.inner_text(), mine.inner_text()
                    mine.evaluate("(e) => (e.same = 1)")
                    board.locator(".cs-seats .cs-face").nth(5).click()
                    assert "On the cloth" in board.locator(".cs-drawer.out button").nth(1).inner_text()
                    assert mine.evaluate("(e) => e.same") == 1, "the first card was made anew"
                    board.wait_for_timeout(700)
                    board.screenshot(path=f"{OUT}/cards.png")
            # The evening is over: the winner's slip from the right, and both can be brought back.
            final = board.locator(".cs-final.out")
            board.wait_for_timeout(2600)  # (it comes by itself; a line tapped in the other slip sends it away)
            if not final.count():
                board.locator(".cs-pull.right.show").click()
            final.wait_for(timeout=9000)
            board.wait_for_timeout(2600)
            board.screenshot(path=f"{OUT}/final.png")
            evening = a("GET", "/game/board")["view"]
            assert "tonight" in final.locator("[data-key=bank]").inner_text()
            # Nobody is the winner who has no more than at the start: then it is the house (D-584).
            ahead = max(x["points"] - x["owed"] for x in evening["players"]) > evening["start"]
            assert (len(evening["winners"]) > 0) == ahead == (board.locator(".cs-badge").count() > 0) == (final.locator(".house").count() == 0), evening["winners"]
            # Shifted in for the player at the east side, the panel covers the cloth's edge and leaves the tray free (D-576).
            edge = [board.locator(q).evaluate("(e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }") for q in (".cs-cloth", ".cs-final.out", f".cs-tray[data-seat='{next(x['seat'] for x in a('GET', '/state')['players'] if a('GET', '/state')['seatEdges'][x['seat']] == 'east')}']")]
            assert edge[0][1] <= edge[1][1] < edge[2][0], edge
            for k in ("bank", "top", "fav"):
                final.locator(f"[data-key={k}]").click()
                final.locator(".cs-more").wait_for()
                if k == "bank":
                    board.screenshot(path=f"{OUT}/final-bank.png")
                final.locator(".cs-more").click(position={"x": 4, "y": 4})
            # The look can still be changed when the evening is over (D-574), and back.
            now = os.environ.get("LOOK", "velvet")
            for other in ("silver" if now == "velvet" else "velvet", now):
                board.click("#settings-button")
                board.locator(".overlay.settings .row", has_text="Look").locator("button", has_text="Silver" if other == "silver" else "Velvet").first.click()
                board.locator(f".cs-root[data-look={other}]").wait_for(timeout=3000)
                board.locator(".overlay.settings [data-close-overlay]").click()
                assert f"/{other}/" in final.locator("img").first.get_attribute("src"), "the winner's picture is of the other look"
                wait(lambda: a("GET", "/game-data/casino")["settings"]["look"] == other, 3, "the next game to begin with this look")
                board.wait_for_timeout(900)
                board.screenshot(path=f"{OUT}/final-{other}.png")
            final.locator("[data-key=all]").click()
            board.wait_for_timeout(300)
            assert final.locator(".graph polyline").count() == 8, "everybody's points in one graph"
            assert final.locator(".sel").count() == 1
            board.screenshot(path=f"{OUT}/final-all.png")
            final.locator("[data-key^=s]").first.click()
            board.wait_for_timeout(300)
            board.screenshot(path=f"{OUT}/final-player.png")
            final.locator("[data-close]").click()
            board.locator(".cs-pull.right.show").wait_for()
            # Read from the north: the signs on the tabs and the falling chips turn with the board.
            a("POST", "/face", {"edge": "north"})
            board.locator(".cs-root[data-front=north]").wait_for()
            board.locator(".cs-pull.right.show").click()
            board.wait_for_timeout(1900)
            turned = board.evaluate("() => ['.cs-pull svg', '.cs-pull.right svg', '.cs-rain > div'].filter((q) => document.querySelector(q)).map((q) => getComputedStyle(document.querySelector(q)).rotate)")
            board.screenshot(path=f"{OUT}/final-north.png")
            assert turned == ["180deg"] * (3 if ahead else 2), turned
            final.locator("[data-close]").click()
            a("POST", "/face", {"edge": "south"})
            board.locator(".cs-root[data-front=south]").wait_for()
            board.wait_for_timeout(700)
            slip.locator("[data-slip=close]").click()
            board.locator(".cs-slot:not(.right) .cs-pull.show").click()
            slip.wait_for()
            board.locator(".cs-pull.right.show").click()
            final.wait_for()
            board.locator("#stats-button").wait_for(timeout=15000)
            board.wait_for_timeout(500)
            board.screenshot(path=f"{OUT}/end.png")
            # Nothing slid the board aside (the fan of the silver look is larger than the board).
            board.evaluate("() => { for (const e of [document.querySelector('.cs-root'), ...document.querySelectorAll('.cs-slot')]) { e.scrollLeft = 200; e.scrollTop = 200; } }")
            moved = board.evaluate("() => { const at = [...document.querySelectorAll('.cs-root, .cs-root *')].filter((e) => (e.scrollLeft || e.scrollTop) && getComputedStyle(e).overflowY !== 'auto').map((e) => e.className); return at.concat(document.querySelector('.cs-room').getBoundingClientRect().x ? ['the room'] : []); }")
            assert not moved, f"scrolled: {moved}"
            badge = board.locator(".cs-seats .cs-badge").first
            assert badge.evaluate("(e) => Number(getComputedStyle(e).zIndex) > 0"), "the winner's badge lies on the ring"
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
