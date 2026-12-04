"""Browser check of Request to join (D-379): a phone without the code asks the board, which answers Yes or No.
  python3 scripts/e2e/request_join.py out/

A Table Host of its own (port 8146), with requests that end unanswered after 8 seconds (JOIN_REQUEST_TTL_MS). The
phones all reach it from this computer's address, and a phone (an address) asks at most once in 10 seconds and 4 times
a minute (D-379), so the check waits for that between requests.
- The code screen of a phone without a code takes 4 digits on the number pad and offers *Request to join*, only in the
  lobby with a free seat: it goes when the seats fill and during a game, and comes back after.
- The request sheet starts with the suggested name; Request is disabled with the reason for a name taken at the table.
- Cleo asks; the board asks "Let Cleo join the board?" over its QR code, facing south; Yes seats her and her phone
  opens the deck with its session kept (a reload stays in).
- Dora asks with the board facing east: the question turns with the lobby; No, and her phone says she was declined;
  OK goes back to the code screen.
- Eve asks and nobody answers: her phone says so after the request's time, and OK goes back. She asks again and
  cancels while the request is on its way: it is taken back when it arrives, and her phone asks no more (D-384).
- Finn asks and the last seat goes to an AI player: his phone says why the request ended.
Screenshots: request-join-code.png, -sheet.png, -taken.png, -board-south.png, -board-east.png, -waiting.png,
-seated.png, -declined.png, -expired.png.
"""
import os, re, sys, time
from playwright.sync_api import sync_playwright
from common import api, errors, join_deck, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8146
BASE = f"http://127.0.0.1:{PORT}"
KEY = "askk"
TTL = 8


def a(method, path, body=None):
    return api(method, path, body, base=BASE, key=KEY)


asked_at = []


def ask(pg):
    """Tap Request on the phone's sheet, within D-379's limits for this computer: at least 10 s after its last request
    and at most 4 a minute."""
    wait_until = asked_at[-1] + 10.5 if asked_at else 0.0
    if len(asked_at) >= 4:
        wait_until = max(wait_until, asked_at[-4] + 60.5)
    time.sleep(max(0.0, wait_until - time.time()))
    pg.click(".ask-sheet button[type=submit]")
    asked_at.append(time.time())


problems = []


def check(ok, what):
    if not ok:
        problems.append(what)


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE, JOIN_REQUEST_TTL_MS=str(TTL * 1000), SHOW_TEST_GAMES="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        board.wait_for_selector("aside.join img")
        a("POST", "/layout", {"seats": 4})

        # Ann joins with the code, as usual; an AI player sits down too.
        ann = br.new_context(viewport={"width": 390, "height": 844}).new_page()
        watch(ann, "Ann")
        join_deck(ann, a("GET", "/join")["url"], "Ann")
        ai = a("POST", "/ai", {})["playerId"]

        def phone(label):
            pg = br.new_context(viewport={"width": 390, "height": 844}).new_page()
            watch(pg, label)
            pg.goto(BASE + "/deck/")
            pg.wait_for_selector("#code input[name=code]")
            return pg

        # 1. The code screen: 4 digits on the number pad, and Request to join in the lobby with a free seat.
        cleo = phone("Cleo")
        field = cleo.locator("#code input[name=code]")
        check(field.get_attribute("inputmode") == "numeric", "the code field does not open the number pad")
        check(field.get_attribute("maxlength") == "4", "the code field takes more than 4 digits")
        check("Type the 4 digits the board shows" in cleo.inner_text("#code"), "the code screen does not ask for 4 digits")
        cleo.wait_for_selector("#ask-join:visible", timeout=6000)
        cleo.screenshot(path=os.path.join(OUT, "request-join-code.png"))

        # Only with a free seat: every seat taken hides it, a free one brings it back.
        a("POST", "/ai", {})
        a("POST", "/ai", {})
        cleo.wait_for_selector("#ask-join", state="hidden", timeout=8000)
        check(cleo.locator("#code .ask-or").is_hidden(), "the line above Request to join stays without the button")
        extra = [pl["id"] for pl in a("GET", "/state")["players"] if pl["kind"] == "ai" and pl["id"] != ai]
        for pid in extra:
            a("DELETE", f"/players/{pid}")
        cleo.wait_for_selector("#ask-join:visible", timeout=8000)
        # Only in the lobby: not during a game, back after it.
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 20, "roundSeconds": 0}})
        ann.locator("#ready").click()
        wait(lambda: all(pl["ready"] for pl in a("GET", "/state")["players"]), 10, "everyone ready")
        a("POST", "/game/start", {})
        cleo.wait_for_selector("#ask-join", state="hidden", timeout=8000)
        a("POST", "/game/end", {})
        wait(lambda: a("GET", "/state")["phase"] == "finished", 10, "the game to end")
        a("POST", "/game/close", {})
        cleo.wait_for_selector("#ask-join:visible", timeout=8000)

        # 2. The sheet: the suggested name, Request disabled for a name taken at the table.
        cleo.click("#ask-join")
        sheet = cleo.locator(".ask-sheet")
        sheet.wait_for()
        name = sheet.locator("input[name=name]")
        suggested = a("GET", "/state")["suggestedName"]
        check(name.input_value() == suggested, f"the sheet's name is {name.input_value()!r}, not the suggested {suggested!r}")
        request = sheet.locator("button[type=submit]")
        wait(lambda: request.is_enabled(), 5, "Request to be enabled for the suggested name")
        name.fill("ann")
        wait(lambda: "already at this table" in sheet.locator("#ask-error").inner_text(), 5, "the reason for a taken name")
        check(request.is_disabled(), "Request is enabled for a taken name")
        cleo.screenshot(path=os.path.join(OUT, "request-join-taken.png"))
        name.fill("")
        wait(lambda: "Type your name" in sheet.locator("#ask-error").inner_text(), 5, "the reason for an empty name")
        check(request.is_disabled(), "Request is enabled for an empty name")
        name.fill("Cleo")
        wait(lambda: request.is_enabled(), 5, "Request to be enabled for Cleo")
        cleo.screenshot(path=os.path.join(OUT, "request-join-sheet.png"))

        # 3. Yes: the board asks over its QR code, facing south; Cleo is seated and her deck opens.
        ask(cleo)
        cleo.wait_for_selector("#ask-wait :text('Let Cleo join the board?')")
        cleo.screenshot(path=os.path.join(OUT, "request-join-waiting.png"))
        pop = board.locator("aside.join .join-ask")
        pop.wait_for(timeout=5000)
        check("Let Cleo join the board?" in pop.inner_text(), f"the board asks {pop.inner_text()!r}")
        qr = board.locator("aside.join img").bounding_box()
        box = pop.bounding_box()
        check(box["x"] <= qr["x"] and box["y"] <= qr["y"] and box["x"] + box["width"] >= qr["x"] + qr["width"], "the question does not lie over the QR code")
        check(board.locator("button[data-add-ai]").is_enabled(), "the rest of the lobby is blocked by the question")
        board.screenshot(path=os.path.join(OUT, "request-join-board-south.png"))
        pop.locator("button[data-join-ask=yes]").click()
        cleo.wait_for_selector(".who h1:has-text('Cleo')", timeout=8000)
        pop.wait_for(state="detached", timeout=5000)
        seated = {pl["name"]: pl for pl in a("GET", "/state")["players"]}
        check(seated.get("Cleo", {}).get("seat") is not None and seated["Cleo"]["connected"], f"Cleo is not seated: {seated.get('Cleo')}")
        check(cleo.evaluate(f"() => !!localStorage.getItem('gametable.session.127.0.0.1:{PORT}')"), "Cleo's phone kept no session")
        check(cleo.evaluate("() => localStorage.getItem('gametable.name')") == "Cleo", "Cleo's phone did not keep her name (D-307)")
        cleo.screenshot(path=os.path.join(OUT, "request-join-seated.png"))
        cleo.reload()
        cleo.wait_for_selector(".who h1:has-text('Cleo')", timeout=8000)

        # 4. No, with the board facing east: the question turns with the lobby; Dora's phone says she was declined.
        a("POST", "/face", {"edge": "east"})
        board.wait_for_selector("#center.sideways")
        dora = phone("Dora")
        dora.wait_for_selector("#ask-join:visible", timeout=6000)
        dora.click("#ask-join")
        dora.locator(".ask-sheet input[name=name]").fill("Dora")
        wait(lambda: dora.locator(".ask-sheet button[type=submit]").is_enabled(), 5, "Request for Dora")
        ask(dora)
        pop.wait_for(timeout=5000)
        check("Let Dora join the board?" in pop.inner_text(), f"the board asks {pop.inner_text()!r}")
        turned = board.evaluate("() => getComputedStyle(document.getElementById('center')).transform")
        check(turned not in ("none", "matrix(1, 0, 0, 1, 0, 0)"), f"the lobby facing east is not turned: {turned}")
        box = pop.bounding_box()
        check(box["height"] > box["width"], f"the question does not face east with the lobby: {box}")
        board.screenshot(path=os.path.join(OUT, "request-join-board-east.png"))
        pop.locator("button[data-join-ask=no]").click()
        dora.wait_for_selector("#ask-declined :text('Your request was declined')", timeout=6000)
        dora.screenshot(path=os.path.join(OUT, "request-join-declined.png"))
        dora.click("#ask-declined button")
        dora.wait_for_selector(".ask-sheet", state="detached")
        dora.wait_for_selector("#code input[name=code]")
        check("Dora" not in [pl["name"] for pl in a("GET", "/state")["players"]], "Dora was seated after No")
        a("POST", "/face", {"edge": "south"})

        # 5. Nobody answers: Eve's phone says so after the request's time, and OK goes back.
        eve = phone("Eve")
        eve.wait_for_selector("#ask-join:visible", timeout=6000)
        eve.click("#ask-join")
        eve.locator(".ask-sheet input[name=name]").fill("Eve")
        wait(lambda: eve.locator(".ask-sheet button[type=submit]").is_enabled(), 5, "Request for Eve")
        ask(eve)
        pop.wait_for(timeout=5000)
        eve.wait_for_selector("#ask-done :text('Nobody answered')", timeout=(TTL + 6) * 1000)
        check("in time" in eve.inner_text("#ask-done"), "Eve's phone does not say why")
        pop.wait_for(state="detached", timeout=3000)
        eve.screenshot(path=os.path.join(OUT, "request-join-expired.png"))
        eve.click("#ask-done button")
        eve.wait_for_selector("#code input[name=code]")
        check(eve.locator(".ask-sheet").count() == 0, "the sheet stayed after OK")

        # Cancel while the request is still on its way (D-384): it is taken back once it arrives, and the phone does
        # not go on asking about it (it was left on the board, and a Yes seated the phone that had cancelled).
        held, polls = [], []
        eve.route("**/join-requests", lambda route: held.append(route) if route.request.method == "POST" else route.continue_())
        eve.on("request", lambda r: r.method == "GET" and re.search(r"/join-requests/[0-9a-f]{32}$", r.url) and polls.append(r.url))
        eve.click("#ask-join")
        eve.locator(".ask-sheet input[name=name]").fill("Eve")
        wait(lambda: eve.locator(".ask-sheet button[type=submit]").is_enabled(), 5, "Request for Eve again")
        ask(eve)
        wait(lambda: held, 5, "the request on its way")
        eve.keyboard.press("Escape")
        eve.wait_for_selector(".ask-sheet", state="detached")
        held[0].continue_()
        eve.wait_for_timeout(4000)  # the answer arrives; the sheet asked every 1.5 s
        check(a("GET", "/state")["joinRequest"] is None, "a request cancelled on its way stays on the board")
        check(not polls, f"the phone asks about a request it cancelled: {len(polls)} times")
        eve.unroute("**/join-requests")

        # 6. The seats fill while Finn asks: his request ends with the reason.
        finn = phone("Finn")
        finn.wait_for_selector("#ask-join:visible", timeout=6000)
        finn.click("#ask-join")
        finn.locator(".ask-sheet input[name=name]").fill("Finn")
        wait(lambda: finn.locator(".ask-sheet button[type=submit]").is_enabled(), 5, "Request for Finn")
        ask(finn)
        pop.wait_for(timeout=5000)
        a("POST", "/ai", {})
        finn.wait_for_selector("#ask-done :text('no free seat')", timeout=6000)
        pop.wait_for(state="detached", timeout=3000)
        finn.click("#ask-done button")
        finn.wait_for_selector("#ask-join", state="hidden", timeout=6000)
        br.close()
finally:
    proc.terminate()

problems += errors
if problems:
    print("request-join: FAILED\n  " + "\n  ".join(problems))
    sys.exit(1)
print("request-join: ok")
