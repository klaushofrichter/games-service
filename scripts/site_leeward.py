"""Leeward's pictures for the website (D-520): its page's carousel, the landing page's and the FAQ's.
  python3 scripts/site_leeward.py ../extra-games shots/      (then look at them, and save the good ones as WebP, quality 80, in the size of the old)

Mira's phone plays with AI players on a Table Host of its own until each picture's moment has come: a tile tried on the
phone, letters after laying one, a long map, a finished island that two share, a lighthouse's sign, and the end with the
winner, the sea and the awards. What a caption says in numbers is printed, for site-games/shots.json.
"""
import os, re, sys, time
sys.path.insert(0, os.environ.get("E2E", os.path.join(os.path.dirname(os.path.abspath(__file__)), "e2e")))
from playwright.sync_api import sync_playwright
from common import join_deck, start_table, table_api, wait

GAMES, OUT = os.path.join(os.path.abspath(sys.argv[1]), "games"), sys.argv[2]
os.makedirs(OUT, exist_ok=True)
WANT = set((sys.argv[3] if len(sys.argv) > 3 else "long phone letters settings shared lighthouse end").split())
PORT = int(os.environ.get("PORT", "8198"))
BASE = f"http://127.0.0.1:{PORT}"
a = table_api(BASE, "k")
# As on a table without the developer setting, and without what nobody taps here (scripts/site-screenshots.py).
CLEAN = "#tools-button.dev::after, #sound-hint { display: none !important; }"
STEP = """() => { const b = document.querySelector('.cqd-bar [data-part]') && Math.random() < 0.6 ? document.querySelector('.cqd-bar [data-part]') : document.querySelector('[data-do=pass]') ?? document.querySelector('[data-do=lay]:not([disabled])') ?? document.querySelector("[data-go='1']"); b?.click(); return !!b; }"""
proc = start_table(PORT, TABLE_KEY="k", PUBLIC_URL=BASE, GAMES_DIR=GAMES, AI_DELAY_MS="1500" if WANT == {"shared"} else "250", BOARD_PACE_TIMEOUT_MS="2500", TABLE_NAME="Game Table")
try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
        board = br.new_page(viewport={"width": 1600, "height": 900})
        board.goto(BASE + "/board/")
        board.add_style_tag(content=CLEAN)
        phone = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True).new_page()
        join_deck(phone, a("GET", "/join")["url"], "Mira")
        end = time.time() + float(os.environ.get("SECONDS_", "100"))
        round_ = shares = 0
        while WANT and time.time() < end:
            round_ += 1
            ais = 3 if "long" in WANT else 2
            seated = [x for x in a("GET", "/state")["players"] if x["kind"] == "ai"]
            for _ in range(ais - len(seated)):
                a("POST", "/ai", {})
            for x in seated[ais:]:
                a("DELETE", f"/players/{x['id']}")
            a("POST", "/layout", {"seats": 4})
            a("POST", "/game/select", {"gameId": "leeward", "settings": {"land": "full" if "long" in WANT else "short", "river": True}})
            phone.click("#ready")
            wait(lambda: all(x["ready"] for x in a("GET", "/state")["players"]), 8, "everyone to be ready")
            a("POST", "/game/start")
            board.click(".cq-bar [data-start]", timeout=20000)

            def shot(name, page=board, say=""):
                page.screenshot(path=os.path.join(OUT, f"{name}-{round_}-{int(time.time()) % 10000}.png"))
                print(name, round_, say, flush=True)

            told, letters = set(), 0
            while time.time() < end and a("GET", "/state")["phase"] == "active":
                if not WANT:
                    break
                left = int(re.sub(r"\D", "", board.locator(".cq-count b").inner_text()) or 99)
                mine = phone.locator("[data-do=lay]").count() or phone.locator("[data-do=pass]").count()
                story = board.locator(".cq-lines").inner_text()
                if "shared" in WANT and "Island finished, shared" in story[:220].replace("\n", " ") and story[:90] not in told:
                    told.add(story[:90])
                    shot("shared", say=story[:200].replace("\n", " "))
                    # A picture takes a moment: it counts only while the story still begins with it.
                    if board.locator(".cq-lines").inner_text()[:90] == story[:90]:
                        print("shared", round_, "good", flush=True)
                        shares += 1
                        if shares > 2:
                            WANT.discard("shared")
                if not mine:
                    time.sleep(0.05)
                    continue
                if "phone" in WANT and left < 46 and phone.locator("[data-do=lay]:not([disabled])").count():
                    time.sleep(0.9)
                    shot("phone", phone)
                    WANT.discard("phone")
                if phone.locator("[data-do=pass]").count() and phone.locator(".cqd-bar [data-part]").count() >= 2:
                    time.sleep(0.8)
                    if "letters" in WANT:
                        shot("letters", phone)
                        letters += 1
                        if letters > 3:
                            WANT.discard("letters")
                    if "long" in WANT and left <= 14:
                        shot("long", say=f"{left} left")
                if "settings" in WANT and left < 38:
                    phone.evaluate("() => document.querySelector('.cqd-gear').click()")
                    time.sleep(0.6)
                    shot("settings", phone)
                    WANT.discard("settings")
                    phone.evaluate("() => document.querySelector('.cqd-gear').click()")
                if "lighthouse" in WANT and left < 24:
                    for t in board.locator(".cq-tile").all()[-40:]:
                        r = t.bounding_box()
                        if not r:
                            continue
                        board.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
                        time.sleep(0.35)
                        s = board.locator(".cq-sign:not(.cq-gone)")
                        m = re.search(r"Lighthouse\s*\n?sees (\d+)", s.inner_text()) if s.count() else None
                        if m and int(m.group(1)) >= 6:
                            time.sleep(0.5)
                            shot("lighthouse", say=f"sees {m.group(1)}")
                            WANT.discard("lighthouse")
                            break
                phone.evaluate(STEP)
                time.sleep(0.3)
            if a("GET", "/state")["phase"] == "finished":
                WANT.discard("long")
                if "end" in WANT:
                    board.locator(".cqw-sign").wait_for(timeout=40000)
                    time.sleep(4)
                    shot("winner")
                    wait(lambda: board.locator(".cqw").count() == 0, 40, "the celebration to end")
                    time.sleep(6)
                    shot("sea")
                    board.locator("#stats-button").click()
                    board.locator(".overlay.statistics .panel").wait_for()
                    time.sleep(1.5)
                    shot("awards")
                    WANT.discard("end")
            else:
                a("POST", "/game/end", {})
            time.sleep(1)
            a("POST", "/game/close", {})
            time.sleep(1)
        print("missing:", WANT or "nothing")
        br.close()
finally:
    proc.terminate()
    proc.wait()
