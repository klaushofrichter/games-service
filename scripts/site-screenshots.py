"""Screenshots of the public games for the website (D-176): a Table Host with the built-in games and the games of
extra-games plays each game with AI players (and a phone where a game has one), and the boards (1600 x 900), the phones
(500 px wide), the statistics window after a game of Hold'em (D-178) and the Game Viewer with a simulation (D-180)
are saved as WebP in apps/cloud/public/site/.
Needs Pillow and a checkout of extra-games.
  python3 scripts/site-screenshots.py ../extra-games            # every game
  python3 scripts/site-screenshots.py ../extra-games chess      # only some
  python3 scripts/site-screenshots.py ../extra-games copper-pipes && \
    python3 scripts/site-screenshots.py ../extra-games pages copper-pipes && \
    node scripts/site-games.ts --extra ../extra-games copper-pipes   # Copper Pipes alone: pictures, page, rules
  python3 scripts/site-screenshots.py ../extra-games nebula-express && \
    python3 scripts/site-screenshots.py ../extra-games pages nebula-express && \
    node scripts/site-games.ts --extra ../extra-games nebula-express # Nebula Express alone, the same way
  python3 scripts/site-screenshots.py ../extra-games pages mahjong && \
    node scripts/site-games.ts --extra ../extra-games mahjong        # Mahjong alone: its page's recipe also takes the landing pictures
  python3 scripts/site-screenshots.py ../extra-games pages lights-on && \
    node scripts/site-games.ts --extra ../extra-games lights-on      # Lights On alone, the same way
  python3 scripts/site-screenshots.py ../extra-games lobby      # the landing page's lobby, board and phone
  python3 scripts/site-screenshots.py ../extra-games statistics # the statistics window after a game of Hold'em
  python3 scripts/site-screenshots.py ../extra-games viewer     # the Game Viewer with a Hold'em simulation
  python3 scripts/site-screenshots.py ../extra-games pages [game ...] [--minor=../minor-games] [--synth=../synth-game] [--ge150=../ge150pro-game]
                                                                 # the carousels of the games' pages (D-344)
"""
import json, os, re, shutil, sys, tempfile, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "e2e"))
from PIL import Image
from playwright.sync_api import sync_playwright
from common import call, join_phone, pair_table, public_games, reset as reset_table, start_cloud, start_table, table_api, wait

if len(sys.argv) > 2 and sys.argv[2] == "pages":
    # The games' own pages (D-344): their carousels, in scripts/site_game_pages.py.
    import runpy
    runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "site_game_pages.py"), run_name="__main__")
    sys.exit(0)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
EXTRA = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(REPO, "..", "extra-games")
MINOR = os.path.abspath(next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--minor=")), os.path.join(REPO, "..", "minor-games")))
ONLY = [a for a in sys.argv[2:] if not a.startswith("--minor=")] or None
SITE = os.path.join(REPO, "apps", "cloud", "public", "site")
OUT = tempfile.mkdtemp(prefix="site-shots-")
GAMES = tempfile.mkdtemp(prefix="site-games-")
# The public games of this repository, extra-games and minor-games (synth-game's and ge150pro-game's only for their pages).
for g in public_games():
    root = {"built-in": REPO, "extra": EXTRA, "minor": MINOR}.get(g["from"])
    if root:
        os.symlink(os.path.join(root, "games", g["id"]), os.path.join(GAMES, g["id"]))
PORT = 8177
BASE = f"http://127.0.0.1:{PORT}"
proc = start_table(PORT, TABLE_KEY="k", PUBLIC_URL="http://192.168.1.20:8080", AI_DELAY_MS="350",
                   GAMES_DIR=GAMES, TABLE_NAME="Game Table")


# The board as on a table without the developer setting (D-118), which the AI-only games need here: no DEV tag on the
# tools button and none of its brass; and no "Tap to turn the sound on" (D-195), which no one taps here.
HIDE_DEV = """#tools-button.dev::after, #sound-hint { display: none !important; }
  #tools-button.dev:not(:hover) { opacity: .6; color: var(--ink-soft, #cfd8d3); border-color: var(--felt-line); }"""


def a(method, path, body=None):
    return call(BASE, method, "/api/v1" + path, body, {"x-table-key": "k"})


def reset():
    reset_table(BASE, "k")


def phone(name="Klaus"):
    """A phone that joins the table by name."""
    return join_phone(b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2), name, BASE, "k")


# game, settings, seats, humans (phone names), ais, seconds to wait after start
PLAN = [
    ("roulette", {}, 6, ["Klaus"], 4, 9),
    ("holdem", {}, 6, ["Klaus"], 5, 4),
    ("pachisi", {}, 4, [], 4, 25),
    ("coin-flip", {"rounds": 5}, 6, ["Klaus"], 4, 4),
    ("chess", {}, 2, [], 2, 9),
    ("liars-dice", {}, 4, ["Klaus"], 3, 6),
    ("backgammon", {}, 2, [], 2, 11),
    ("mexican-train", {"rounds": 3, "turnSeconds": 0}, 6, ["Klaus"], 5, 240),
    ("last-card", {"turnSeconds": 0, "tapToPlay": True}, 6, ["Klaus"], 5, 60),
    ("skat", {"hands": "3", "turnSeconds": 0, "nextSeconds": 0}, 3, ["Klaus"], 2, 240),
    ("copper-pipes", {"mode": "scoring", "boiler": True, "hand": "3", "teams": False, "turnSeconds": "30"}, 6, ["Klaus"], 5, 300),
    ("nebula-express", {"map": "auto", "length": "standard", "roundSeconds": "0", "events": True, "modules": True, "toll": "1"}, 4, ["Klaus"], 3, 400),
]

# The card library's designs (D-469), as /shared/cards.js names them
CARD_DESIGNS = ["classic", "modern", "travel", "sky", "english", "berlin", "mosaic", "botanical", "linea", "speakeasy"]

# game, seats, AI players, seconds to wait after start: board and phone from one game with Klaus (AI-only above)
PHONE_ONLY = [("chess", 2, 1, 4), ("backgammon", 2, 1, 4), ("pachisi", 4, 3, 4)]

# Last Card (extra-games): a point of a card on the phone that no other card covers (the hand overlaps).
SPOT = """e => { const r = e.getBoundingClientRect();
  for (const fy of [0.3, 0.5, 0.15]) for (const fx of [0.3, 0.15, 0.5]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy, t = document.elementFromPoint(x, y);
    if (t && e.contains(t)) return [x, y]; }
  return null; }"""


def cp_turn(ph, place=True):
    """Copper Pipes (extra-games): on Klaus's turn, pick a fitting and turn it until the phone's preview says his
    front stays in play (else the last one tried); then Place unless `place` is False (the preview stays on show)."""
    for i in range(ph.locator(".cpd-fit").count()):
        ph.locator(".cpd-fit").nth(i).click()  # pick it (a second tap would turn it)
        for _ in range(6):
            time.sleep(0.25)  # the turn's animation, then the preview
            say = ph.locator(".cpd-say").get_attribute("class") or ""
            if not any(end in say for end in ("vented", "burst", "sealed")):  # (in play: no Boiler yet either)
                if place:
                    ph.locator(".cpd-place").click()
                return
            ph.locator(".cpd-right").click()
    if place:
        ph.locator(".cpd-place").click()


def ne_order(ph):
    """Nebula Express (extra-games): Klaus's order for the round, as a simple player gives it: Fly the passengers he can
    afford, else claim the first lane offered, else Recruit from the deck (Pass when booked out). As in
    site_game_pages.py."""
    if not ph.locator(".ned-change").count() and ph.locator(".ned-back").count():
        ph.locator(".ned-back").click()  # (a lock the rules refused leaves the phone on its order)
    if ph.locator(".ned-change").count() or not ph.locator(".ned-tile").count():
        return False
    fly = ph.locator(".ned-tile.t-fly")
    if fly.count() and fly.is_enabled():
        fly.click()
        pick = ph.locator(".ned-pickbtn:not([disabled])")
        for i in range(min(pick.count(), 2)):
            if pick.nth(i).is_enabled():
                pick.nth(i).click()
        if ph.locator(".ned-lock").is_enabled():
            ph.locator(".ned-lock").click()
            return True
        ph.locator(".ned-back").click()
    build = ph.locator(".ned-tile.t-build")
    if build.count() and build.is_enabled():
        build.click()
        if ph.locator(".ned-lanerow").count():
            ph.locator(".ned-lanerow").first.click()
            if ph.locator(".ned-lock").is_enabled():
                ph.locator(".ned-lock").click()
                return True
        ph.locator(".ned-back").click()
    if ph.locator(".ned-tile.t-pass").count():
        ph.locator(".ned-tile.t-pass").click()
    else:
        ph.locator(".ned-tile.t-recruit").click()
        take = int(re.search(r"take (\d+)", ph.locator(".ned-h").inner_text()).group(1))
        for _ in range(take):
            ph.locator(".ned-port.deck").click()
    ph.locator(".ned-lock").click()
    return True


try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        board = b.new_page(viewport={"width": 1920, "height": 1080})
        board.goto(BASE + "/board/")
        board.wait_for_selector("text=Pick a game")
        board.add_style_tag(content=HIDE_DEV)  # (the AI-only games below need the developer setting)
        # A lobby with free seats and the QR code, on a table connected to a game service (D-405, D-409): one QR code
        # that works from anywhere, with the table's local address and its 4 digits under it, as the website's tables
        # have. A table of its own for this, approved by a service of its own; its QR code holds the service's link
        # (games.skylar.technology over http: a local service without Google sign-in), the address under it is the
        # table's own on its Wi-Fi.
        if not ONLY or "lobby" in ONLY:
            CLOUD_PORT, LOBBY_PORT, ADMIN = 8175, 8176, "site-lobby-token-0123456789"
            cloud = start_cloud(CLOUD_PORT, PUBLIC_URL="http://games.skylar.technology", ADMIN_TOKEN=ADMIN, ICE_SERVERS="[]",
                                JOIN_LINKS="1", DATA_DIR=tempfile.mkdtemp(prefix="site-lobby-cloud-"))
            lobby = start_table(LOBBY_PORT, TABLE_KEY="k", PUBLIC_URL="http://192.168.1.20:8080", AI_DELAY_MS="350", GAMES_DIR=GAMES,
                                TABLE_NAME="Game Table", CLOUD_URL=f"http://127.0.0.1:{CLOUD_PORT}", CLOUD_HEARTBEAT_MS="1000")
            try:
                la = table_api(f"http://127.0.0.1:{LOBBY_PORT}")
                pair_table(f"http://127.0.0.1:{CLOUD_PORT}", ADMIN, la)
                wait(lambda: (la("GET", "/state").get("joinAnywhere") or {}).get("url"), 20, "the QR code's link through the service")
                lb = b.new_page(viewport={"width": 1920, "height": 1080})
                lb.goto(f"http://127.0.0.1:{LOBBY_PORT}/board/")
                lb.wait_for_selector("text=Pick a game")
                lb.add_style_tag(content=HIDE_DEV)
                lb.wait_for_selector("aside.join .join-note >> text=Scan to join from anywhere")
                la("POST", "/layout", {"seats": 8})
                ph = join_phone(b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2), "Klaus", f"http://127.0.0.1:{LOBBY_PORT}", "k")
                for _ in range(3):
                    la("POST", "/ai", {})
                la("POST", "/game/select", {"gameId": "holdem", "settings": {}})
                time.sleep(2)
                lb.screenshot(path=os.path.join(OUT, "lobby-open.png"))
                ph.screenshot(path=os.path.join(OUT, "lobby-phone.png"))
                ph.close()
                lb.close()
            finally:
                lobby.terminate()
                cloud.terminate()
        a("POST", "/developer", {"allowNoLocalPlayer": True})
        for game, settings, seats, humans, ais, secs in PLAN:
            if ONLY and game not in ONLY:
                continue
            reset()
            try:
                a("POST", "/layout", {"seats": seats})
            except Exception as e:
                print("layout", game, e)
            phones = []
            for name in humans:
                ph = phone(name)
                phones.append(ph)
            for _ in range(ais):
                a("POST", "/ai", {})
            a("POST", "/game/select", {"gameId": game, "settings": settings})
            for ph in phones:
                ph.click("#ready")
            time.sleep(1.5)
            board.screenshot(path=os.path.join(OUT, f"{game}-lobby.png"))
            if phones:
                phones[0].screenshot(path=os.path.join(OUT, f"{game}-phone-lobby.png"))
            a("POST", "/game/start", {})
            if game == "mexican-train":
                # Klaus plays from the phone (a tile that fits, then a highlighted train, else Draw or Done) until the
                # trains have grown, then stops on a turn of theirs with a tile picked: with no turn limit the game
                # waits there, so both looks below show the same moment.
                ph, end = phones[0], time.time() + secs
                while time.time() < end:
                    if ph.locator(".mtd-status.go").count():
                        ok = ph.locator(".mtd-tile.ok")
                        if ok.count():
                            ok.first.click()
                            if board.locator(".mt-root .mt-tile").count() >= 40:
                                break
                            hit = ph.locator(".mtd-train.hit")
                            (hit.first.click(force=True) if hit.count() else ok.first.click())
                        elif ph.locator(".mtd-done:not([hidden])").count():
                            ph.locator(".mtd-done").click()
                        elif ph.locator(".mtd-draw:not([hidden]):not([disabled])").count():
                            ph.locator(".mtd-draw").click()
                    time.sleep(0.4)
                time.sleep(1.5)
            elif game == "last-card":
                # Klaus plays from the phone (a tap plays a card that fits; a wild takes the first colour; else Draw,
                # then Keep) for a while, then stops on a turn of theirs with cards that fit: with no turn limit the
                # game waits there.
                ph, end, plays = phones[0], time.time() + secs, 0
                while time.time() < end:
                    pick = ph.locator(".lcd-pick:not([hidden]) [data-color]")
                    if pick.count():
                        pick.first.click()
                    elif ph.locator(".lcd-card.ok").count() and not ph.locator(".lcd-result:not([hidden])").count():
                        if plays >= 4 and board.locator(".lc-pile > div").count() >= 6:
                            break
                        spot = ph.locator(".lcd-card.ok").first.evaluate(SPOT)
                        if spot:
                            ph.mouse.click(*spot)
                            plays += 1
                    elif ph.locator(".lcd-keep:not([hidden])").count():
                        ph.locator(".lcd-keep").click()
                    elif ph.locator(".lcd-status.go").count() and ph.locator(".lcd-draw:not([hidden])").count():
                        ph.locator(".lcd-draw").click()
                    time.sleep(0.5)
                time.sleep(2)
            elif game == "skat":
                # Klaus passes in the bidding and plays from the phone (a card that may be played, pushed off the top),
                # then stops on a turn of theirs with a trick on the board and tricks on the piles: with no turn limit
                # the game waits there. A hand that ends waits for Next hand, which the board taps.
                ph, end = phones[0], time.time() + secs
                while time.time() < end:
                    nxt = board.locator(".sk-go")
                    if nxt.count():
                        nxt.first.click()
                    elif ph.locator(".skd-status.go").count():
                        act = ph.locator(".skd-actions button[data-a=pass]")
                        if act.count():
                            act.first.click()
                        elif ph.locator(".skd-card.ok").count():
                            if board.locator(".sk-trick .sk-card").count() >= 2 and board.locator(".sk-stacks .sk-stack:not(.sk-skat-by)").count() >= 2:
                                break
                            spot = ph.locator(".skd-card.ok").first.evaluate(SPOT)
                            if spot:
                                x, y = spot
                                ph.mouse.move(x, y)
                                ph.mouse.down()
                                for k in range(1, 21):
                                    ph.mouse.move(x + k, y + (-120 - y) * k / 20)
                                    time.sleep(0.012)
                                ph.mouse.up()
                    time.sleep(0.5)
                time.sleep(2.5)
            elif game == "liars-dice":
                # A bid in the middle on Klaus's turn: when he has to open, he bids from the phone and waits until the
                # bidding comes round to him again (the time per turn runs, so the picture is taken at once then).
                ph, end = phones[0], time.time() + 90
                time.sleep(secs)
                while time.time() < end:
                    if ph.locator(".ld-liar:visible:not([disabled])").count():
                        time.sleep(1.5)
                        break
                    if ph.locator(".ld-bid:visible:not([disabled])").count():
                        ph.locator(".ld-bid").click()
                    time.sleep(0.5)
            elif game == "copper-pipes":
                # The board starts the game (Who starts: Start draws), then Klaus plays from the phone, keeping his
                # front in play, until about thirty fittings lie on the board. He stops on a turn of his with a fitting
                # picked and its route on show, and lets the pressure gauge of the time per turn rise beside his plate.
                ph, end = phones[0], time.time() + secs
                board.locator(".cp-start:not([hidden])").click(timeout=20000)
                while time.time() < end and a("GET", "/state")["phase"] == "active":
                    if ph.locator(".cpd-status.go").count():
                        laid = board.locator(".cp-tiles > *").count()
                        cp_turn(ph, place=laid < 32)
                        if laid >= 32:
                            break
                        time.sleep(1)
                    time.sleep(0.4)
                time.sleep(11)  # (of the 30 s per turn: the gauge shows after 2 s, its needle a third of the way round)
            elif game == "nebula-express":
                # Who goes first: Start draws (the light show). Klaus plays from the phone until the middle of the game,
                # then opens Build on a round of his and picks a lane: it pulses on the board in his colour, and the
                # phone shows it on his map, in the list, with its cost. With no time per round the game waits there.
                ph, end = phones[0], time.time() + secs
                board.locator(".ne-start").click(timeout=20000)
                ph.wait_for_selector(".ned-tile", timeout=20000)
                while time.time() < end and a("GET", "/state")["phase"] == "active":
                    m = re.search(r"Round (\d+) of", ph.locator(".ned-head").inner_text())
                    if m and int(m.group(1)) >= 7 and ph.locator(".ned-tile.t-build:not([disabled])").count() and not ph.locator(".ned-change").count():
                        ph.locator(".ned-tile.t-build").click()
                        if ph.locator(".ned-lanerow").count():
                            ph.locator(".ned-lanerow").first.click()
                            time.sleep(0.4)
                            ph.evaluate("() => window.scrollTo(0, 0)")
                            break
                        ph.locator(".ned-back").click()
                    ne_order(ph)
                    time.sleep(0.5)
                time.sleep(2.5)  # (the board shows the last round, then the picked lane pulses)
            else:
                time.sleep(secs)
            if game == "holdem":
                for _ in range(2):
                    try:
                        phones[0].locator(".he-call:not([disabled])").click(timeout=20000)
                    except Exception as e:
                        print("call", e)
                    time.sleep(4)
            board.screenshot(path=os.path.join(OUT, f"{game}-board.png"))
            if game == "mexican-train":
                # The same moment with other preferences, for the website's demo block (D-186).
                a("POST", "/game/prefs", {"prefs": {"background": "lava", "faces": "numbers"}})
                time.sleep(2.5)
                board.screenshot(path=os.path.join(OUT, "mexican-train-lava-board.png"))
            for ph in phones:
                ph.screenshot(path=os.path.join(OUT, f"{game}-phone.png"))
            if game == "last-card" and phones:
                # The sling (D-189), for the website: a card held half off the top of the phone, and the board showing it
                # coming in at Klaus's seat while the finger is still down.
                ph, end = phones[0], time.time() + 60
                while time.time() < end and not ph.locator(".lcd-card.ok").count():  # until a turn with a card that fits
                    if ph.locator(".lcd-keep:not([hidden])").count():
                        ph.locator(".lcd-keep").click()
                    elif ph.locator(".lcd-status.go").count() and ph.locator(".lcd-draw:not([hidden])").count():
                        ph.locator(".lcd-draw").click()
                    time.sleep(0.5)
                time.sleep(1.5)
                spot = ph.locator(".lcd-card.ok").first.evaluate(SPOT) if ph.locator(".lcd-card.ok").count() else None
                if spot:
                    x, y = spot
                    ph.mouse.move(x, y)
                    ph.mouse.down()
                    top = 46  # past the top of the phone: the board shows only the part that has left it
                    for k in range(1, 21):
                        ph.mouse.move(x + k * 2, y + (top - 40 - y) * k / 20)
                        time.sleep(0.03)
                    time.sleep(0.8)
                    ph.screenshot(path=os.path.join(OUT, "last-card-sling-phone.png"))
                    board.screenshot(path=os.path.join(OUT, "last-card-sling-board.png"))
                    box = board.evaluate("(() => { const r = document.querySelector('.sling-item')?.getBoundingClientRect(); return r && r.width ? [r.x, r.y, r.width, r.height] : null; })()")
                    with open(os.path.join(OUT, "last-card-sling.json"), "w") as f:
                        json.dump(box, f)
                    for k in range(20, -1, -1):  # back down into the hand: nothing is played
                        ph.mouse.move(x + k * 2, y + (top - 40 - y) * k / 20)
                        time.sleep(0.02)
                    ph.mouse.up()
            for ph in phones:
                ph.close()
            print("shot", game, a("GET", "/state")["phase"])
        # Board and phone of the games that are played with AI players only above: they come from ONE game with Klaus
        # at the table, so the two pictures show the same moment (the names, the seats, the position). The game waits
        # at Klaus's turn; Chess plays a few opening moves first by tapping on the board.
        for game, seats, ais, secs in PHONE_ONLY:
            if ONLY and game not in ONLY:
                continue
            reset()
            a("POST", "/layout", {"seats": seats})
            ph = phone("Klaus")
            for _ in range(ais):
                a("POST", "/ai", {})
            a("POST", "/game/select", {"gameId": game, "settings": {}})
            ph.click("#ready")
            time.sleep(1.5)
            a("POST", "/game/start", {})
            time.sleep(secs)
            if game == "chess":
                for src, dst in [("e2", "e4"), ("g1", "f3"), ("f1", "c4"), ("d2", "d3")]:
                    try:
                        wait(lambda: "your move" in ph.inner_text("body").lower(), 30, "Klaus's turn")
                        board.click(f'.ch-pc[data-sq="{src}"]')
                        board.click(f'.ch-sq[data-sq="{dst}"]')
                    except Exception as e:
                        print("chess move", src, dst, e)
                wait(lambda: "your move" in ph.inner_text("body").lower(), 30, "Klaus's turn")
                time.sleep(1.5)
            board.screenshot(path=os.path.join(OUT, f"{game}-board.png"))
            ph.screenshot(path=os.path.join(OUT, f"{game}-phone.png"))
            ph.close()
            print("shot board and phone", game, a("GET", "/state")["phase"])
        # The statistics window (D-140, D-178): eight hands of Hold'em with six AI players, played to the end.
        if not ONLY or "statistics" in ONLY:
            reset()
            a("POST", "/layout", {"seats": 6})
            for _ in range(6):
                a("POST", "/ai", {})
            a("POST", "/game/select", {"gameId": "holdem", "settings": {"hands": 8}})
            time.sleep(1)
            a("POST", "/game/start", {})
            wait(lambda: a("GET", "/state")["phase"] == "finished", 600, "the Hold'em game to end")
            board.click("#stats-button", timeout=60000)
            board.wait_for_selector(".overlay.statistics .stats-panel")
            time.sleep(1)
            board.screenshot(path=os.path.join(OUT, "statistics-board.png"))
            print("shot statistics", [x["title"] for x in a("GET", "/state")["summary"].get("awards", [])])
        # The Game Viewer (D-180): the move list of a Hold'em simulation, twenty games with six AI players, at move 19.
        if not ONLY or "viewer" in ONLY:
            reset()
            a("POST", "/simulation", {"gameId": "holdem", "players": 6, "games": 20, "seed": 42, "settings": {"hands": 10}})
            board.click("#tools-button")
            board.click(".overlay.advanced button[data-adv=logs]")
            board.wait_for_selector(".vtable.logs tbody tr")
            board.locator(".vtable.logs tbody tr").nth(0).click()
            board.wait_for_selector(".vtable.moves tbody tr[data-line]")
            # The page where the second hand starts: the timer between hands moves the game's clock on (D-181).
            board.fill("form.goto input", "19")
            board.click("form.goto button")
            board.wait_for_selector(".vtable.moves tr.target td.n:text-is('19')")
            time.sleep(0.5)
            board.screenshot(path=os.path.join(OUT, "viewer-board.png"))
            board.click("button[data-close]")
            print("shot viewer")
        # FreeCell (D-308): the solo game played on the board. Klaus follows the hints for a while (each hinted card
        # dragged to its place), then one more hint is on show.
        if not ONLY or "freecell" in ONLY:
            reset()
            ph = phone("Klaus")
            a("POST", "/game/select", {"gameId": "freecell", "settings": {}})
            ph.click("#ready")
            time.sleep(1)
            a("POST", "/game/start", {})
            board.wait_for_selector(".fc-root .fc-card")
            time.sleep(2.5)
            HINT = """() => { const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top, r.top + r.height / 2]; };
              const from = document.querySelector('.fc-hint-from'), to = [...document.querySelectorAll('.fc-hint')].find((e) => e !== from);
              return from && to ? { from: mid(from), to: mid(to) } : null; }"""
            for k in range(14):
                board.click(".fc-btn[data-do=hint]")
                board.wait_for_selector(".fc-hint-from")
                h = board.evaluate(HINT)
                board.mouse.move(h["from"][0], h["from"][1] + 20)
                board.mouse.down()
                board.mouse.move(h["to"][0], h["to"][2] + 30, steps=5)
                board.mouse.up()
                board.wait_for_selector(".fc-hint-from", state="detached")
                time.sleep(0.9)
            board.click(".fc-btn[data-do=hint]")
            board.wait_for_selector(".fc-hint-from")
            time.sleep(0.6)
            board.screenshot(path=os.path.join(OUT, "freecell-board.png"))
            ph.close()
            print("shot freecell")
            # The card library's designs (D-311, D-472): five cards of each as a fan, on nothing (the website puts them on
            # its own background). Drawn by the library, served by this table.
            cards_page = """<!doctype html><meta charset=utf-8><link rel=stylesheet href=/shared/theme.css><link rel=stylesheet href=/shared/cards.css>
              <style>html, body { background: transparent !important; margin: 0; } #fan { --w: 140px; position: relative; width: 560px; height: 330px; }
              #fan .gtc { position: absolute; left: 210px; top: 50px; }</style><div id=fan></div>
              <script type=module>import { DESIGNS, cardSet } from "/shared/cards.js";
              const CARDS = cardSet({ designs: DESIGNS.map((d) => d.id) });
              window.show = (design) => { const f = document.getElementById("fan"); f.innerHTML = ["7c", "Ad", "Ks", "Qh", "Jc"].map((c) => CARDS.card(c, { design })).join("");
                [...f.children].forEach((e, i) => (e.style.transform = `translate(${(i - 2) * 84}px, ${(i - 2) ** 2 * 7}px) rotate(${(i - 2) * 7}deg)`)); };</script>"""
            cp = b.new_page(viewport={"width": 560, "height": 330}, device_scale_factor=2)
            cp.route("**/__cards.html", lambda route: route.fulfill(content_type="text/html", body=cards_page))
            cp.goto(BASE + "/__cards.html")
            cp.wait_for_function("typeof window.show === 'function'")
            for d in CARD_DESIGNS:
                cp.evaluate("(d) => window.show(d)", d)
                cp.wait_for_function("() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)")
                cp.wait_for_timeout(700)
                cp.locator("#fan").screenshot(path=os.path.join(OUT, f"cards-{d}.png"), omit_background=True)
            cp.close()
            print("shot freecell cards")
        b.close()
        # The admin console (D-186): a service with extra-games, two tables (one approved by its pairing code, one by
        # an access code), a spare code, a download token, and logs of games and simulations from both tables.
        if not ONLY or "admin" in ONLY:
            CLOUD, ADMIN = "http://127.0.0.1:8178", "site-admin-token-0123456789"
            AUTH = {"authorization": f"Bearer {ADMIN}"}
            repos = os.path.join(OUT, "repos.json")
            with open(repos, "w") as f:
                json.dump({"repos": [{"repo": "klaushofrichter/extra-games", "ref": "production"}]}, f)
            cloud = start_cloud(8178, PUBLIC_URL=CLOUD, ADMIN_TOKEN=ADMIN, GAME_REPOS_FILE=repos, NODE_USE_ENV_PROXY="1",
                                DATA_DIR=tempfile.mkdtemp(prefix="site-cloud-"))
            ad = lambda m, path, body=None: call(CLOUD, m, "/admin/api" + path, body, AUTH)
            wait(lambda: ad("GET", "/repos")["repos"][0].get("bundle"), 60, "extra-games at the service")
            code = ad("POST", "/codes", {"label": "Den", "validity": "year", "scope": {"kind": "repos", "repos": ["klaushofrichter/extra-games"]}})["code"]
            ad("POST", "/codes", {"label": "Office", "validity": "month", "scope": {"kind": "none"}})
            living = start_table(8179, TABLE_KEY="k", TABLE_NAME="Living room", CLOUD_URL=CLOUD, AI_DELAY_MS="100", PUBLIC_URL="http://127.0.0.1:8179")
            den = start_table(8180, TABLE_KEY="k", TABLE_NAME="Den", CLOUD_URL=CLOUD, AI_DELAY_MS="100", TABLE_CODE=code, PUBLIC_URL="http://127.0.0.1:8180")
            tb = lambda port, m, path, body=None: call(f"http://127.0.0.1:{port}", m, "/api/v1" + path, body, {"x-table-key": "k"})
            pairing = wait(lambda: tb(8179, "GET", "/state")["cloud"].get("pairingCode"), 20, "the pairing code")
            ad("POST", f"/tables/pair/{pairing}", {"repos": ["extra-games"]})
            for port in (8179, 8180):
                wait(lambda: tb(port, "GET", "/state")["cloud"]["status"] == "online", 20, "the table to be online")
                wait(lambda: any(g["id"] == "mexican-train" for g in tb(port, "GET", "/games")), 60, "extra-games on the table")
            # A game of AI players on each table, then simulations.
            for port, game, settings in ((8179, "roulette", {"rounds": 2, "bettingSeconds": 5, "resultSeconds": 3}), (8180, "liars-dice", {"startDice": 3, "revealSeconds": 3})):
                tb(port, "POST", "/developer", {"allowNoLocalPlayer": True})
                for _ in range(4):
                    tb(port, "POST", "/ai", {})
                tb(port, "POST", "/game/select", {"gameId": game, "settings": settings})
                tb(port, "POST", "/game/start", {})
            tb(8179, "POST", "/simulation", {"gameId": "holdem", "players": 6, "games": 3, "seed": 7})
            tb(8180, "POST", "/simulation", {"gameId": "mexican-train", "players": 4, "games": 2, "seed": 7})
            tb(8179, "POST", "/simulation", {"gameId": "backgammon", "players": 2, "games": 2, "seed": 7})
            wait(lambda: len([l for l in ad("GET", "/logs") if not l["simulation"]]) >= 2, 180, "the played games' logs")
            wait(lambda: all(t["metrics"]["gamesPlayed"] for t in ad("GET", "/tables")), 60, "both tables' games counted")
            ad("POST", "/download-tokens", {"label": "Claude session", "gameId": "mexican-train", "hours": 168})
            ab = p.chromium.launch()  # a fresh browser: the board's has been animating for minutes
            page = ab.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
            page.goto(CLOUD + "/admin")
            page.fill("#token", ADMIN)
            page.click("#signin-form button")
            page.wait_for_selector("#tables tr")
            page.wait_for_timeout(1500)
            # The overview and the tables, then the game logs (the access codes and repositories in between are left
            # out, to keep the picture short).
            # (down to the end of the Tables section, whose text grew: a fixed height cut its rows off)
            bottom = page.evaluate("Math.ceil(document.querySelector('#tables').closest('section').getBoundingClientRect().bottom) + 18")
            page.set_viewport_size({"width": 1440, "height": max(900, bottom)})
            page.screenshot(path=os.path.join(OUT, "admin-top.png"), clip={"x": 0, "y": 0, "width": 1440, "height": bottom})
            page.locator("section:has(#logs)").screenshot(path=os.path.join(OUT, "admin-logs.png"))
            ab.close()
            for pr in (living, den, cloud):
                pr.terminate()
            print("shot admin")
finally:
    proc.terminate()
    shutil.rmtree(GAMES, ignore_errors=True)


def save(name, out, size):
    path = os.path.join(OUT, name)
    if os.path.exists(path):
        im = Image.open(path).convert("RGB")
        im.thumbnail(size)
        im.save(os.path.join(SITE, out), "WEBP", quality=80, method=6)


for game, *_ in PLAN:
    save(f"{game}-board.png", f"{game}.webp", (1600, 900))
    save(f"{game}-phone.png", f"{game}-phone.webp", (500, 1100))
save("freecell-board.png", "freecell.webp", (1600, 900))
for d in CARD_DESIGNS:  # with their transparency
    path = os.path.join(OUT, f"cards-{d}.png")
    if os.path.exists(path):
        im = Image.open(path).convert("RGBA").crop((10, 40, 1110, 600))  # (the same frame for all of them, so they lie on each other)
        im.save(os.path.join(SITE, f"cards-{d}.webp"), "WEBP", quality=84, method=6)
save("mexican-train-lava-board.png", "mexican-train-lava.webp", (1600, 900))
save("last-card-sling-phone.png", "last-card-sling-phone.webp", (500, 1100))
# The board around the incoming card: its seat, and toward the middle of the table (the board is 1920 x 1080).
if os.path.exists(os.path.join(OUT, "last-card-sling.json")):
    box = json.load(open(os.path.join(OUT, "last-card-sling.json")))
    if box:
        cx, cy = box[0] + box[2] / 2, box[1] + box[3] / 2
        cx, cy = cx + (960 - cx) * 0.35, cy + (540 - cy) * 0.35  # a little toward the pile
        w, h = 1120, 630
        l = int(min(max(cx - w / 2, 0), 1920 - w)); t = int(min(max(cy - h / 2, 0), 1080 - h))
        im = Image.open(os.path.join(OUT, "last-card-sling-board.png")).convert("RGB").crop((l, t, l + w, t + h))
        im.save(os.path.join(SITE, "last-card-sling.webp"), "WEBP", quality=82, method=6)
save("lobby-open.png", "lobby.webp", (1600, 900))
save("lobby-phone.png", "lobby-phone.webp", (500, 1100))
# The window and a little of the table around it (the board is 1920 x 1080).
if os.path.exists(os.path.join(OUT, "statistics-board.png")):
    im = Image.open(os.path.join(OUT, "statistics-board.png")).convert("RGB").crop((350, 30, 1570, 1050))
    im.save(os.path.join(SITE, "statistics.webp"), "WEBP", quality=80, method=6)
# The viewer's panel, down to its fifteenth move (the board is 1920 x 1080).
if os.path.exists(os.path.join(OUT, "viewer-board.png")):
    im = Image.open(os.path.join(OUT, "viewer-board.png")).convert("RGB").crop((181, 45, 1739, 820))
    im.thumbnail((1400, 800))
    im.save(os.path.join(SITE, "game-viewer.webp"), "WEBP", quality=82, method=6)
# The console: its overview and tables, and its game logs below.
if os.path.exists(os.path.join(OUT, "admin-logs.png")):
    top = Image.open(os.path.join(OUT, "admin-top.png")).convert("RGB")
    logs = Image.open(os.path.join(OUT, "admin-logs.png")).convert("RGB")
    im = Image.new("RGB", (top.width, top.height + logs.height + 22), top.getpixel((5, top.height - 5)))
    im.paste(top, (0, 0))
    im.paste(logs, ((top.width - logs.width) // 2, top.height))
    im.thumbnail((1440, 1600))
    im.save(os.path.join(SITE, "admin.webp"), "WEBP", quality=82, method=6)
print(f"saved in {SITE}")
