"""Browser check of Hold'em on the night train (D-468): what fingers do on the phone and on the board.
  python3 scripts/e2e/holdem_train.py out/

A Table Host of its own (port 8152): Ann and Ben with a phone each, nobody else, so that the cards never decide what happens.
- Cards lie face down; a tap turns them over, a finger that only lies on them shows nothing; the order can be chosen.
- While cards are dealt none of them disappears again; bets glide to the pot before its number grows; the words about who won
  stand where they stay from the first moment.
- Chips pushed over the edge call; two knocks on the phone's table check; cards pushed over the edge fold.
- On the board: chips dragged to the middle bet or raise, to the right of the cards they call; two taps on one's cards check, cards
  dragged to the middle fold. The bets that count are announced before the first hand.
- The result says who won and why to both sides of the table; the pot goes home; a player shows cards after a fold.
- The players' window has the ranking; a portrait chosen on the phone is on the board; the card design goes to the phones.
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import errors, join_phone, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
TABLE = "http://127.0.0.1:8152"
host = start_table(8152, PUBLIC_URL=TABLE, TABLE_KEY="k", CLOUD_URL="", AI_DELAY_MS="100")
a = table_api(TABLE)
view = lambda: a("GET", "/game/board")["view"]


def drag(page, x, y, to_x, to_y, steps=8):
    page.mouse.move(x, y)
    page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(x + (to_x - x) * i / steps, y + (to_y - y) * i / steps)
        page.wait_for_timeout(16)
    page.mouse.up()


def still(page):
    """The phone's cards have settled (a tap lifts them a little, too)."""
    page.wait_for_function("() => { const e = document.querySelector('.he-mine'); return !e.style.transform && !e.classList.contains('sling-drag'); }")


def middle(loc):
    b = loc.bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        board = b.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(TABLE + "/board/")
        board.wait_for_selector("text=Pick a game")
        a("POST", "/layout", {"seats": 2})
        decks = {}
        for name in ("Ann", "Ben"):
            d = b.new_context(viewport={"width": 390, "height": 760}, has_touch=True).new_page()
            watch(d, name)
            join_phone(d, name, base=TABLE, key="k")
            decks[name] = d
        a("POST", "/game/select", {"gameId": "holdem", "settings": {"hands": 6, "turnSeconds": 0, "showdownSeconds": 30, "showFolded": False}})
        start_game(list(decks.values()), a)
        who = lambda seat: next(x["name"] for x in view()["players"] if x["seat"] == seat)
        turn = lambda: decks[who(view()["toAct"])]
        settled = lambda: board.wait_for_function("() => !document.querySelector('.he-fly, .sling-flight')", timeout=20000)
        acted = lambda before: wait(lambda: len(view()["log"]) != before[0] or view()["street"] != before[1] or view()["phase"] != before[2], 8, "the move to count")
        now = lambda: (len(view()["log"]), view()["street"], view()["phase"])
        ready = lambda d: d.locator(".he-actions:not([hidden])").wait_for(timeout=15000)

        # The bets that count. The board speaks to the side it faces: one half of the sign, one corner; the table may have both sides.
        sign = board.locator(".he-sign")
        sign.wait_for(timeout=15000)
        seen = lambda s: board.locator(f"{s}:visible").count()
        assert seen(".he-sign h2") == 1 and seen(".he-count") == 1 and board.locator(".he-count-south").is_visible(), "one side"
        cards = lambda: board.evaluate("document.querySelector('.he-board').getBoundingClientRect().top")
        high = cards()
        board.screenshot(path=os.path.join(OUT, "holdem-sign-one.png"))
        a("POST", "/game/prefs", {"prefs": {"bothSides": True}})
        wait(lambda: seen(".he-sign h2") == 2 and seen(".he-count") == 2, 5, "the words for both sides")
        wait(lambda: 25 < cards() - high < 45, 5, "the middle in its place between both lines")
        # A tap closes it.
        assert sign.locator("h2").count() == 2 and "Blinds 5 and 10" in sign.inner_text(), sign.inner_text()
        board.wait_for_timeout(400)
        board.screenshot(path=os.path.join(OUT, "holdem-sign.png"))
        assert "Tap to continue" in sign.inner_text() and not view()["players"][0]["folded"] and view()["toAct"] is None
        for d in decks.values():  # the phones say it, too, and can go on; the cards come after it
            d.locator(".hed-sign:not([hidden]) [data-go]").wait_for()
        d.screenshot(path=os.path.join(OUT, "holdem-phone-sign.png"))
        board.wait_for_timeout(6000)
        assert sign.is_visible(), "without a time the sign waits"
        # One phone is ready: it waits for the other one, and the board says so. A tap on the board goes on.
        d.click("[data-go]")
        d.locator("[data-go][disabled]:text('Waiting for')").wait_for(timeout=5000)
        sign.locator(":text('1 of 2 ready')").first.wait_for(timeout=5000)
        assert view()["sign"]
        sign.click()
        sign.wait_for(state="detached")
        for d in decks.values():
            d.locator(".hed-card").nth(1).wait_for(timeout=10000)

        # Face down; a finger that lies on them or moves them shows nothing; a tap turns them over.
        d = turn()
        ready(d)
        settled()
        x, y = middle(d.locator(".he-mine"))
        assert "Tap your cards" in d.inner_text(".hed-help") and d.locator(".hed-sort.later").count() == 1
        d.mouse.move(x, y)
        d.mouse.down()
        d.wait_for_timeout(700)
        assert "Tap your cards" in d.inner_text(".hed-help") and not d.locator(".he-mine.open").count()
        d.mouse.up()
        d.wait_for_timeout(100)
        assert not d.locator(".he-mine.open").count(), "a finger held on the cards showed them"
        place = lambda: [round(v) for v in d.locator(".he-mine").bounding_box().values()]
        still(d)
        closed = place()
        d.mouse.click(x, y)
        d.locator(".he-mine.open").wait_for()
        still(d)
        assert place() == closed, f"the cards move or change their size when they are opened: {closed}, {place()}"
        assert not d.locator(".hed-sort.later").count() and "Tap your cards" not in d.inner_text(".hed-help")
        d.wait_for_timeout(600)
        d.screenshot(path=os.path.join(OUT, "holdem-phone-open.png"))
        # Open and moved, they are covered at once.
        still(d)
        d.mouse.move(x, y)
        d.mouse.down()
        d.mouse.move(x, y - 40, steps=4)
        assert not d.locator(".he-mine.open").count(), "seen while they are pushed"
        d.mouse.move(x, y, steps=4)
        d.mouse.up()
        still(d)
        d.mouse.click(x, y)
        d.locator(".he-mine.open").wait_for()

        still(d)

        # Hand 1. Chips over the phone's edge: a call. Then two knocks on the phone's table: a check, and the flop.
        before = now()
        cx, cy = middle(d.locator(".he-call .hed-chips"))
        drag(d, cx, cy, cx, 40)
        acted(before)
        d.wait_for_timeout(900)
        assert place() == closed, f"the cards move when the buttons go: {closed}, {place()}"
        assert view()["log"][-1]["action"] == "call", view()["log"]
        d = turn()
        ready(d)
        settled()
        before = now()
        # The board says why cards pushed up now come back.
        x, y = middle(d.locator(".he-mine"))
        d.mouse.move(x, y)
        d.mouse.down()
        d.mouse.move(x, 40, steps=12)
        board.locator(".he-hint:text('Nothing to pay: you can check')").wait_for(timeout=4000)
        board.screenshot(path=os.path.join(OUT, "holdem-no-fold.png"))
        d.mouse.up()
        board.locator(".he-hint").wait_for(state="detached", timeout=4000)
        still(d)
        assert now() == before
        sx, sy = middle(d.locator(".hed-strip"))
        d.mouse.click(sx, sy)
        d.mouse.click(sx, sy)
        acted(before)
        assert view()["street"] == "flop", view()["street"]
        settled()

        # The order of the cards: with the cards open, one row of five to seven, high to low.
        d = turn()
        ready(d)
        if not d.locator(".he-mine.open").count():
            d.mouse.click(*middle(d.locator(".he-mine")))
            still(d)
        d.click("[data-sort=value]")
        names = d.eval_on_selector_all(".he-board .gtc", "els => els.map((e) => e.getAttribute('aria-label').split(' of ')[0])")
        rank = {**{str(n): n for n in range(2, 11)}, "jack": 11, "queen": 12, "king": 13, "ace": 14}
        assert len(names) == 5 and [rank[n] for n in names] == sorted((rank[n] for n in names), reverse=True), names
        assert d.locator(".he-board .own").count() == 2
        d.click("[data-sort=best]")
        assert len(d.eval_on_selector_all(".he-board .best", "e => e")) == 5

        # On the board: two taps on one's own cards check; chips to the middle bet; chips to the right of the cards call.
        seat = view()["toAct"]
        spot = board.locator(f'.he-spot[data-seat="{seat}"]')
        spot.locator(".he-hole.mine").wait_for(timeout=8000)
        before = now()
        hx, hy = middle(spot.locator(".he-hole"))
        board.mouse.click(hx, hy)
        board.mouse.click(hx, hy)
        acted(before)
        assert view()["log"][-1]["action"] == "check", view()["log"]
        for want in ("bet", "call"):
            settled()
            seat = view()["toAct"]
            board.locator(f'.he-spot[data-seat="{seat}"] .he-stack.mine').wait_for(timeout=8000)
            before = now()
            x, y = middle(board.locator(f'.he-spot[data-seat="{seat}"] .he-stack .he-pile'))
            # As the player sees it: over their cards, from their left to their right.
            cx, cy = middle(board.locator(f'.he-spot[data-seat="{seat}"] .he-hole'))
            logged = len(view()["log"])
            drag(board, x, y, *((960, 540) if want == "bet" else (2 * cx - x, 2 * cy - y)), 12)
            acted(before)
            assert view()["street"] == "turn" if want == "call" else view()["log"][-1]["action"] == want and len(view()["log"]) == logged + 1, view()["log"]
        assert view()["street"] == "turn", view()["street"]
        board.wait_for_function("() => document.querySelectorAll('.he-board .gtc:not(.empty)').length === 4", timeout=15000)
        settled()

        # A tap on one's chips shows where they may go; dropped elsewhere they come back, in the middle they bet.
        seat = view()["toAct"]
        board.locator(f'.he-spot[data-seat="{seat}"] .he-stack.mine').wait_for(timeout=8000)
        x, y = middle(board.locator(f'.he-spot[data-seat="{seat}"] .he-stack .he-pile'))
        board.mouse.click(x, y)
        board.locator(".he-zones:not([hidden]) .he-zone").first.wait_for()
        assert board.locator(".he-zone").all_inner_texts() == ["Check", "Bet 20"], board.locator(".he-zone").all_inner_texts()
        board.screenshot(path=os.path.join(OUT, "holdem-zones.png"))
        before = now()
        drag(board, x, y, x + 40, y, 5)
        board.wait_for_timeout(500)
        assert now() == before and board.locator(".he-zones").is_hidden()
        drag(board, x, y, 960, 540, 12)
        acted(before)
        assert view()["log"][-1]["action"] == "bet" and view()["log"][-1]["to"] == 20, view()["log"]

        # What the table shows, frame by frame, to the end: the pot, the bets, the words about who won and where they stand.
        board.evaluate("""() => { window.film = []; const box = document.querySelector('.he-table'), num = (e) => Number(e?.textContent ?? 0), look = () => {
          const w = document.querySelector('.he-below .he-won'), r = w?.getBoundingClientRect(), f = { pot: num(document.querySelector('.he-pot b')), bets: [...document.querySelectorAll('.he-bet > span:last-child')].reduce((n, e) => n + num(e), 0), flying: document.querySelectorAll('.he-fly .he-pile').length,
            won: r ? [r.left, r.top, r.right].map(Math.round) : null, words: document.querySelector('.he-below').innerText, cards: document.querySelectorAll('.he-board .gtc:not(.empty)').length };
          const last = window.film.at(-1); if (JSON.stringify(f) !== JSON.stringify(last)) window.film.push(f); requestAnimationFrame(look); }; look(); }""")
        # To the end with the buttons: who won and why, readable from both sides; the winner's plate has the badge.
        while view()["phase"] == "betting":
            d = turn()
            ready(d)
            before = now()
            d.click(".he-call")
            acted(before)
        board.locator(".he-verdict.far:not([hidden]) h3").first.wait_for(timeout=15000)
        r = view()["result"]
        says = board.eval_on_selector_all(".he-verdict", "els => els.map((e) => [e.innerText, e.getBoundingClientRect().top < 540])")
        assert len(says) == 2 and says[0][1] != says[1][1], says
        for text, _ in says:
            # Chance deals the cards: equal hands share the pot, and one line says so for both.
            why = r["winners"][0]["why"] if len(r["winners"]) == 1 else "their hands are equal"
            assert all(who(w["seat"]) in text for w in r["winners"]) and why and why in text, (text, r)
        assert board.locator(".he-badge").count() == len(r["winners"])
        assert board.locator(".he-board .win, .he-hole .win").count() >= 5
        board.wait_for_timeout(600)
        board.screenshot(path=os.path.join(OUT, "holdem-result.png"))
        d = decks[who(r["winners"][0]["seat"])]
        assert "You win" in d.inner_text(".he-result")
        d.screenshot(path=os.path.join(OUT, "holdem-phone-result.png"))
        # A closer look: the pause stops, both hands are listed with the winner first; it turns to the other side.
        board.locator(".he-below .he-pause").click()
        board.locator(".he-look:not([hidden]) .he-hands section.won").first.wait_for()
        wait(lambda: view()["held"], 5, "the result to be held")
        assert board.locator(".he-hands section").count() == 2
        board.wait_for_timeout(600)
        board.screenshot(path=os.path.join(OUT, "holdem-look.png"))
        board.click("[data-look=turn]")
        board.wait_for_timeout(600)
        board.click("[data-look=close]")
        d.click("[data-after=look]")
        assert d.locator(".hed-all li").count() == 2
        d.screenshot(path=os.path.join(OUT, "holdem-phone-look.png"))
        d.click(".hed-sheet [data-close]")
        # The pot goes home by itself.
        board.wait_for_function("() => document.querySelector('.he-heap').hidden && !document.querySelector('.he-fly')", timeout=12000)
        film = board.evaluate("window.film")
        won = [f for f in film if f["won"]]
        assert won and all(f["won"] == won[0]["won"] and "In the pot" not in f["words"] for f in won), won
        assert all(f["won"] for f in film[film.index(won[0]):]), "the words about who won went away"
        # The pot grows only when bets have arrived, and there is a moment when they fly.
        grew = [(p, q) for p, q in zip(film, film[1:]) if q["pot"] > p["pot"]]
        assert grew and all(p["bets"] == 0 and p["flying"] for p, _ in grew), grew

        # Hand 2: cards over the phone's edge fold; whoever won shows theirs the same way. While they are dealt none disappears.
        board.evaluate("""() => { window.dealing = []; const look = () => { window.dealing.push([...document.querySelectorAll('.he-hole .gtc')].filter((e) => e.offsetWidth).length); if (window.dealing.length < 2000) requestAnimationFrame(look); }; look(); }""")
        board.locator(".he-after.far .he-next").click()
        wait(lambda: view()["hand"] == 2, 5, "hand 2")
        d = turn()
        ready(d)
        settled()
        board.wait_for_function("() => { const n = window.dealing, at = n.indexOf(0); return at >= 0 && n.indexOf(4, at) > 0; }", timeout=20000)
        settled()
        lying = board.evaluate("window.dealing")
        lying = lying[lying.index(0):]
        assert max(lying) == 4 and lying == sorted(lying) and {1, 2, 3} & set(lying), lying
        assert board.locator(".he-bet small").count() == 2, "who paid the blinds"
        before = now()
        x, y = middle(d.locator(".he-mine"))
        drag(d, x, y, x, 30)
        acted(before)
        assert view()["phase"] == "handOver" and view()["result"]["byFold"]
        winner = view()["result"]["winners"][0]["seat"]
        d = decks[who(winner)]
        d.locator(".he-result:not([hidden])").wait_for()
        assert not view()["result"]["shown"]
        d.wait_for_timeout(300)
        x, y = middle(d.locator(".he-mine"))
        drag(d, x, y, x, 30)
        # They come together on their way up, as they will lie on the board.
        wait(lambda: str(winner) in view()["result"]["shown"], 5, "the cards to be shown")
        board.locator(f'.he-spot[data-seat="{winner}"] .he-hole .gtc:not(.back)').first.wait_for(timeout=8000)

        settled()
        board.wait_for_timeout(900)
        left = board.eval_on_selector_all(".sling-item", "els => els.filter((e) => getComputedStyle(e).visibility !== 'hidden').length")
        assert left == 0, "cards pushed over still lie at the table's edge"

        # Hand 3: cards dragged to the board's middle fold.
        board.locator(".he-after.far .he-next").click()
        wait(lambda: view()["hand"] == 3, 5, "hand 3")
        # What was pushed over the edge is back: the new cards of both, and the chips on the buttons.
        for name, d in decks.items():
            assert not d.locator(".he-mine.open").count(), "new cards lie face down"
            d.wait_for_function("() => document.querySelectorAll('.he-mine .hed-card').length === 2", timeout=5000)
            d.wait_for_timeout(2000)
            hidden = d.eval_on_selector_all(".he-mine, .he-actions .hed-chips", "els => els.filter((e) => getComputedStyle(e).visibility === 'hidden' || e.style.transform).map((e) => e.className)")
            assert not hidden, f"{name}'s phone still hides {hidden}"
        ready(turn())
        settled()
        seat = view()["toAct"]
        board.locator(f'.he-spot[data-seat="{seat}"] .he-hole.mine .gtc').first.wait_for(timeout=8000)
        before = now()
        # Folded cards fly to the pile and stay there: where the flight ends the pile has them, and nothing moves after that.
        board.evaluate("""() => { const at = (sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
          window.pile = []; let last = null; const look = () => { const fly = at('.he-fly .gtc'), lies = at('.he-muck .gtc'); if (lies.length) window.pile.push({ last, lies }); if (fly.length) last = fly; if (window.pile.length < 40) requestAnimationFrame(look); }; look(); }""")
        drag(board, *middle(board.locator(f'.he-spot[data-seat="{seat}"] .he-hole')), 960, 540, 12)
        acted(before)
        assert view()["phase"] == "handOver", view()["phase"]
        board.wait_for_function("() => window.pile.length >= 40", timeout=15000)
        pile = board.evaluate("window.pile")
        assert all(p["lies"] == pile[0]["lies"] for p in pile), pile
        gap = max(abs(x - y) for one, two in zip(pile[0]["last"], pile[0]["lies"]) for x, y in zip(one, two))
        assert len(pile[0]["last"]) == 2 and gap <= 6, (gap, pile[0])

        # The players' window: the ranking. A portrait and a card design.
        d = decks["Ann"]
        d.click(".hed-who")
        assert d.locator(".hed-list li").count() == 2 and d.locator(".hed-list .place").first.inner_text() == "1"
        d.click("[data-close]")
        d.click(".hed-me")
        assert not d.locator("[data-design]").count(), "the phones have the table's cards"
        d.screenshot(path=os.path.join(OUT, "holdem-phone-sheet.png"))
        # One that nobody has: everybody begins with a picture by chance.
        face = d.locator('[data-face]:not([data-face=""]):not([disabled]):not(.on):has(.he-pic:not(.cast))').first
        chosen = face.get_attribute("data-face")
        face.click()
        ann = next(x["seat"] for x in view()["players"] if x["name"] == "Ann")
        wait(lambda: chosen in (board.locator(f'.he-face[data-seat="{ann}"] .he-pic').get_attribute("style") or ""), 6, "the portrait on the board")
        a("POST", "/game/prefs", {"prefs": {"cards": "modern"}})
        wait(lambda: d.locator(".he-mine .gtc-modern").count() == 2, 6, "the table's design on the phone")
        hand_no = view()["hand"]
        # A tap on a character (a person may be one, too) brings out one of its habits; otherwise it stands still.
        d.click(".hed-me")
        d.locator("[data-face]:not([disabled]):not(.on):has(.he-pic.cast)").first.click()
        pic = board.locator(f'.he-face[data-seat="{ann}"] .he-pic.cast:not(.over)')
        pic.wait_for(timeout=6000)
        over = board.locator(f'.he-face[data-seat="{ann}"] .he-pic.over')
        assert not over.count() or not float(over.evaluate("(e) => getComputedStyle(e).opacity"))
        pic.click()
        # It comes softly over the calm picture, stays a second, and goes.
        seen = [float(over.evaluate("(e) => getComputedStyle(e).opacity")) for _ in range(6) if not board.wait_for_timeout(35)]
        assert any(0 < x < 1 for x in seen), seen
        board.wait_for_timeout(400)
        assert float(over.evaluate("(e) => getComputedStyle(e).opacity")) == 1
        board.wait_for_timeout(1500)
        assert float(over.evaluate("(e) => getComputedStyle(e).opacity")) == 0
        # The Fold button does what a finger does: the cards turn face down, go up together, come in on the board and lie on the pile.
        board.locator(".he-below .he-next").click()
        wait(lambda: view()["hand"] == hand_no + 1, 5, "the next hand")
        sign.click()  # a station
        wait(lambda: view()["toAct"] is not None, 8, "the cards after the station")
        d = turn()
        ready(d)
        settled()
        d.wait_for_timeout(1500)
        d.locator(".he-mine").click()
        d.locator(".he-mine.open").wait_for()
        still(d)
        d.evaluate("""() => { window.up = []; const el = document.querySelector('.he-mine'), top = el.getBoundingClientRect().top, look = () => { window.up.push([Math.round(top - el.getBoundingClientRect().top), Number(el.style.getPropertyValue('--near')), el.classList.contains('open')]); if (window.up.length < 90) requestAnimationFrame(look); }; look(); }""")
        board.evaluate("""() => { window.edge = 0; const look = () => { window.edge = Math.max(window.edge, [...document.querySelectorAll('.sling-item, .sling-flight')].filter((e) => getComputedStyle(e).visibility !== 'hidden').length); requestAnimationFrame(look); }; look(); }""")
        before = now()
        d.click(".he-fold")
        acted(before)
        assert view()["phase"] == "handOver"
        d.wait_for_function("() => window.up.length >= 90")
        up = d.evaluate("window.up")
        went = [u for u in up if u[0] > 20]
        assert went and max(u[1] for u in up) > 0.95 and not any(u[2] for u in went), up
        assert board.evaluate("window.edge") > 0, "the cards did not come in on the board"
        settled()
        # Ben's phone goes away: Ann alone is everybody who is here, and the table goes on when she is ready.
        assert view()["phase"] == "handOver"
        hand = view()["hand"]
        decks["Ben"].context.close()
        wait(lambda: not next(x for x in a("GET", "/state")["players"] if x["name"] == "Ben")["connected"], 30, "Ben to be away")
        decks["Ann"].locator("[data-after=next]").first.click()
        wait(lambda: view()["hand"] == hand + 1, 10, "the next hand without Ben")
        b.close()
    assert not errors, errors
    print("PASS holdem_train")
finally:
    host.terminate()
