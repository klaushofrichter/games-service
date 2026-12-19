"""The screenshots of the games' pages on the website (D-344), started by scripts/site-screenshots.py:
  python3 scripts/site-screenshots.py ../extra-games pages                    # every game
  python3 scripts/site-screenshots.py ../extra-games pages skat chess         # only some
  python3 scripts/site-screenshots.py ../extra-games pages copper-pipes       # Copper Pipes alone
  python3 scripts/site-screenshots.py ../extra-games pages nebula-express     # Nebula Express alone
  python3 scripts/site-screenshots.py ../extra-games pages --synth=../synth-game --ge150=../ge150pro-game
A Table Host with the fifteen public games (built in, extra-games, synth-game, ge150pro-game) plays each game with
AI players, and a phone where it has one, and saves 3 to 12 pictures per game for the carousel on its page: the
settings window, the lobby, boards at several moments and player counts, phones, AI players' windows, the end. They go
to apps/cloud/public/site/games/<id>/ as WebP (boards 1600 x 900, phones 500 px wide), and their order and captions to
apps/cloud/public/site-games/shots.json. A carousel may also show one of the pictures the other modes of
site-screenshots.py make (`reuse`): they are as real as these.

FM-1 Synth plays firmwares downloaded from their authors' sites: a firmware the network here cannot reach is fetched
from its author's GitHub repository instead, the same file, when one is named below (FIRMWARE_MIRRORS). GE150 Pro runs
against ge150pro-game's simulated pedal (scripts/e2e/fake_pedal.js), as its own browser check does.
"""
import json, os, re, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(HERE, "e2e"))
from PIL import Image  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from common import call, join_phone, pick_game, public_games, reset as reset_table, start_table, wait  # noqa: E402

ARGS = [x for x in sys.argv[3:] if not x.startswith("--")]
OPTS = dict(x[2:].split("=", 1) for x in sys.argv[3:] if x.startswith("--") and "=" in x)
EXTRA = os.path.abspath(sys.argv[1])
SYNTH = os.path.abspath(OPTS.get("synth", os.path.join(REPO, "..", "synth-game")))
GE150 = os.path.abspath(OPTS.get("ge150", os.path.join(REPO, "..", "ge150pro-game")))
SITE = os.path.join(REPO, "apps", "cloud", "public", "site")
SHOTS = os.path.join(REPO, "apps", "cloud", "public", "site-games", "shots.json")
OUT = os.environ.get("SITE_PAGES_OUT") or tempfile.mkdtemp(prefix="site-pages-")
GAMES = tempfile.mkdtemp(prefix="site-pages-games-")
ROOTS = {"built-in": REPO, "extra": EXTRA, "synth": SYNTH, "ge150": GE150}
SOURCES = {g["id"]: os.path.join(ROOTS[g["from"]], "games", g["id"]) for g in public_games()}
for g, path in SOURCES.items():
    os.symlink(path, os.path.join(GAMES, g))
PORT = 8177
BASE = f"http://127.0.0.1:{PORT}"
# The same file as on the author's site, from the author's GitHub repository (the site the catalog names is not always
# reachable from where this runs).
FIRMWARE_MIRRORS = {
    "https://genkigenki.github.io/smk37/firmware/": "https://raw.githubusercontent.com/genkigenki/smk37/main/firmware/",
}


def a(method, path, body=None):
    return call(BASE, method, "/api/v1" + path, body, {"x-table-key": "k"})


# The board as on a table without the developer setting (D-118), which the AI-only games need here: no DEV tag on the
# tools button and none of its brass; and no "Tap to turn the sound on" (D-195), which no one taps here.
HIDE_DEV = """#tools-button.dev::after, #sound-hint { display: none !important; }
  #tools-button.dev:not(:hover) { opacity: .6; color: var(--ink-soft, #cfd8d3); border-color: var(--felt-line); }"""


class Game:
    """One game's pictures: taken into OUT/<id>/, listed with their captions."""

    def __init__(self, browser, gid):
        self.browser, self.id, self.list = browser, gid, []
        self.dir = os.path.join(OUT, gid)
        os.makedirs(self.dir, exist_ok=True)
        self.phones = []
        self.board = None

    def new_board(self, init_script=None, route=None):
        if self.board:
            self.board.context.close()
        reset()
        ctx = self.browser.new_context(viewport={"width": 1920, "height": 1080}, has_touch=True)
        if init_script:
            ctx.add_init_script(init_script)
        if route:
            route(ctx)
        self.board = ctx.new_page()
        self.board.goto(BASE + "/board/")
        self.board.wait_for_selector("button.tile")
        # (no DEV tag on the tools and no brass on their button, as on a table without the developer setting; and no
        # "Tap to turn the sound on": a browser here has no one to tap, D-195)
        self.board.add_style_tag(content=HIDE_DEV)
        return self.board

    def phone(self, name):
        ctx = self.browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True)
        ph = join_phone(ctx.new_page(), name, BASE, "k")
        self.phones.append(ph)
        return ph

    def close_phones(self):
        for ph in self.phones:
            ph.context.close()
        self.phones = []

    def shot(self, name, caption, page=None, kind="board", clip=None):
        page = page or self.board
        page.screenshot(path=os.path.join(self.dir, f"{name}.png"), clip=clip)
        self.list.append({"name": name, "caption": caption, "kind": kind})
        print("  shot", self.id, name)

    def landing(self, file, page=None, kind="board"):
        """One of the pictures the landing page and the build page show (apps/cloud/public/site/<file>), taken here
        where site-screenshots.py has no recipe for the game; the carousel can then reuse it."""
        page = page or self.board
        path = os.path.join(self.dir, f"landing-{file}.png")
        page.screenshot(path=path)
        im = Image.open(path).convert("RGB")
        im.thumbnail((500, 1100) if kind == "phone" else (1600, 900))
        im.save(os.path.join(SITE, file), "WEBP", quality=80, method=6)
        print("  landing", self.id, file)

    def reuse(self, file, caption, kind="board"):
        """A picture the other modes of site-screenshots.py make (apps/cloud/public/site/<file>)."""
        assert os.path.exists(os.path.join(SITE, file)), file
        self.list.append({"reuse": file, "caption": caption, "kind": kind})

    def dialog(self, name, caption):
        """The settings window as the board shows it when the game's tile is tapped: the window and the lobby around it."""
        box = self.board.locator(".dialog").bounding_box()
        w, h = 1280, 720
        if box["height"] + 60 > h:  # a tall window (the new AI players' part, D-392): more of the lobby, still 16:9
            h = min(1080, int(box["height"]) + 60)
            w = h * 16 // 9
        cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        x, y = min(max(cx - w / 2, 0), 1920 - w), min(max(cy - h / 2, 0), 1080 - h)
        self.shot(name, caption, clip={"x": x, "y": y, "width": w, "height": h}, kind="window")

    def setup(self, seats, humans=(), ais=0, settings=None, dialog=None, ai_options=None):
        """An empty table with `seats`, people joined by phone, AI players, the game chosen (its settings window shot
        first when `dialog` is a caption), everyone ready."""
        reset()
        self.close_phones()
        a("POST", "/layout", {"seats": seats})
        for name in humans:
            self.phone(name)
        for _ in range(ais):
            a("POST", "/ai", {})
        if dialog:
            pick_game(self.board, self.id)
            self.board.wait_for_selector(".dialog")
            time.sleep(0.8)
            self.dialog("settings", dialog)
            self.board.locator(".dialog [data-x=yes]").click()
            time.sleep(0.5)
        a("POST", "/game/select", {"gameId": self.id, "settings": settings or {}})
        ai_ids = [p["id"] for p in a("GET", "/state")["players"] if p["kind"] == "ai"]
        for pid, opts in zip(ai_ids, ai_options or []):
            if opts:
                a("POST", f"/players/{pid}/ai-options", {"options": opts})
        for ph in self.phones:
            ph.click("#ready")
        time.sleep(1.5)
        return ai_ids

    def start(self, secs=0):
        a("POST", "/game/start", {})
        time.sleep(secs)

    def finish(self, secs):
        wait(lambda: a("GET", "/state")["phase"] == "finished", secs, f"{self.id} to end")
        time.sleep(2)

    def stats(self, name, caption):
        """Awards and Results, as the board opens it after the game."""
        self.board.click("#stats-button", timeout=60000)
        self.board.wait_for_selector(".overlay.statistics .stats-panel")
        time.sleep(1.2)
        self.shot(name, caption)
        self.board.locator(".overlay.statistics button:has-text('Done')").first.click()

    def ai_window(self, name, caption, pid):
        """An AI player's window from the lobby (D-342): how it plays in this game."""
        self.board.locator(f"button.chip[data-chip='{pid}']").click()
        self.board.wait_for_selector(".dialog")
        time.sleep(0.8)
        self.dialog(name, caption)
        self.board.locator(".dialog [data-x=no], .dialog button:has-text('Cancel')").first.click()
        time.sleep(0.5)

    def prefs(self, prefs):
        a("POST", "/game/prefs", {"prefs": prefs})
        time.sleep(2)


def reset():
    reset_table(BASE, "k")


def phase():
    return a("GET", "/state")["phase"]


# ---------- the games ----------

def holdem(g):
    ids = g.setup(8, ["Klaus"], 7, {"turnSeconds": 0}, dialog="Hold'em's settings window, as the board opens it: points, bets, hands, time limits, how new AI players play.",
                  ai_options=[{"style": s} for s in ["tight", "loose"] * 4])
    g.shot("lobby", "Up next: eight players, Klaus by phone and seven AI players, everyone ready.")
    g.start(10)
    try:
        g.phones[0].locator(".he-call:not([disabled])").click(timeout=30000)
    except Exception as e:
        print("call", e)
    time.sleep(5)
    g.shot("eight", "A hand with eight players: the shared cards and the pot in the middle, bets at each seat.")
    g.reuse("holdem.webp", "Six players at the table, the board turned toward each seat.")
    g.reuse("holdem-phone.webp", "Your two cards and your buttons stay on your phone.", "phone")
    g.setup(2, ["Klaus"], 1, {"turnSeconds": 0})
    g.start(8)
    g.shot("heads-up", "Heads-up: two players, Klaus against one AI player.")
    g.shot("heads-up-phone", "Klaus's phone in the heads-up game: two cards, Call, Raise or Fold.", g.phones[0], "phone")
    g.reuse("statistics.webp", "Awards and Results after eight hands with six AI players.")


def roulette(g):
    g.setup(4, ["Klaus"], 3, {"bettingSeconds": 25}, dialog="Roulette's settings window: spins, points, bet limits, betting time, and how new AI players play.")
    g.shot("lobby", "Up next: Klaus and three AI players, each with a play style of its own.")
    g.reuse("roulette.webp", "The wheel and the betting layout: everyone's chips in their colour.")
    g.reuse("roulette-phone.webp", "Betting from the phone: pick a chip, tap a spot.", "phone")
    g.setup(6, [], 6, {"rounds": 2, "bettingSeconds": 5, "resultSeconds": 3},
            ai_options=[{"style": s} for s in ["conservative", "aggressive", "erratic"] * 2])
    g.start(0)
    # The bets are down and the wheel spins: the moment the board says so.
    wait(lambda: "no more bets" in g.board.inner_text("body").lower(), 60, "the wheel to spin")
    time.sleep(1.2)
    g.shot("spin", "Six AI players: the bets are down and the wheel spins.")
    g.finish(120)
    g.stats("results", "Awards and Results after two spins with six AI players.")


def pachisi(g):
    g.setup(4, [], 4, {"turnSeconds": 0}, dialog="Pachisi's settings window: tokens per player, a time limit per move, and the level of new AI players.",
            ai_options=[{"level": s} for s in ["average", "beginner", "average", "beginner"]])
    g.shot("lobby", "Four AI players at the table, two of them beginners.")
    g.reuse("pachisi.webp", "Four players racing round the board.")
    g.reuse("pachisi-phone.webp", "Klaus's phone: roll the die, then touch a token on the board.", "phone")
    g.setup(2, [], 2, {"tokens": 2, "turnSeconds": 0})
    g.start(0)
    g.prefs({"pieces": "icons"})
    g.finish(400)
    g.shot("two-icons", "Two players at the end of a race, with the board's other look: icons on the tokens instead of numbers.")
    g.prefs({"pieces": "numbers"})


FC_HINT = """() => { const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top, r.top + r.height / 2]; };
  const from = document.querySelector('.fc-hint-from'), to = [...document.querySelectorAll('.fc-hint')].find((e) => e !== from);
  return from && to ? { from: mid(from), to: mid(to) } : null; }"""


def freecell(g):
    g.setup(1, ["Klaus"], 0, {}, dialog="FreeCell's settings window: one house rule, whether cards may be taken back from the foundations.")
    g.start(0)
    g.board.wait_for_selector(".fc-root .fc-card")
    time.sleep(2.5)
    ph = g.phones[0]
    ph.locator(".fcd-design[data-design=speakeasy]").click()
    time.sleep(2.5)
    g.shot("deal", "A new deal in the Speakeasy design, chosen on the phone.")
    g.shot("phone", "The phone picks the cards' design; the game itself is played on the board.", ph, "phone")
    g.reuse("freecell.webp", "Halfway through a deal, Classic design, a hint on show.")
    ph.locator(".fcd-design[data-design=botanical]").click()
    time.sleep(1.5)
    for k in range(160):
        if phase() != "active":
            break
        try:
            g.board.click(".fc-btn[data-do=hint]")
            g.board.wait_for_selector(".fc-hint-from", timeout=4000)
        except Exception:
            break
        h = g.board.evaluate(FC_HINT)
        if not h:
            break
        g.board.mouse.move(h["from"][0], h["from"][1] + 20)
        g.board.mouse.down()
        g.board.mouse.move(h["to"][0], h["to"][2] + 30, steps=5)
        g.board.mouse.up()
        time.sleep(0.7)
        if k == 40:
            g.shot("botanical", "Following the hints in the Botanical design: the foundations fill up.")
    time.sleep(3)
    if phase() == "finished":
        g.shot("won", "Every card home: the deal is solved.")


def coin_flip(g):
    g.setup(8, ["Klaus"], 7, {"rounds": 3, "roundSeconds": 10}, dialog="Coin Flip's settings window: rounds and seconds to guess.")
    g.shot("lobby", "Up next: eight players, the most a table seats.")
    g.reuse("coin-flip.webp", "Six players guessing, the coin waiting.")
    g.reuse("coin-flip-phone.webp", "Heads or Tails on the phone.", "phone")
    g.start(3)
    g.phones[0].locator("button:has-text('Heads')").first.click()
    time.sleep(8)
    g.shot("flip", "Eight players: the coin lands, and every pick shows with ✓ or ✗.")
    g.finish(120)
    g.stats("results", "Awards and Results: correct guesses and heads percentage per player.")


def chess(g):
    ids = g.setup(2, [], 2, {"timeControl": "5+3", "aiEval": "on"}, dialog="Chess's settings window: clocks, who plays White, the AI's evaluation, and new AI players' engine and Elo.",
                  ai_options=[{"engine": "own engine", "elo": 1600}, {"engine": "own engine", "elo": 1100}])
    g.ai_window("ai", "An AI player's window: the engine and its strength, Elo 400 to 2200.", ids[0])
    g.reuse("chess.webp", "A game under way, the last move marked.")
    g.reuse("chess-phone.webp", "The phone shows whose move it is, the clocks and the captured pieces.", "phone")
    g.start(0)
    # Early in the game, some eight moves played (the engines move quickly, and a game can be over in fifteen).
    wait(lambda: re.search(r"(^|\s)([89]|1\d)\.\s", g.board.inner_text("body")) or phase() != "active", 120, "eight moves")
    time.sleep(0.5)
    g.shot("clocks", "Two AI players at 5 + 3 with clocks, the evaluation of each move on show.")
    g.finish(600)
    g.shot("end", "The game is over: the board names the winner and how the game ended.")


def liars_dice(g):
    g.setup(6, ["Klaus"], 5, {"revealSeconds": 0, "turnSeconds": 0}, dialog="Liar's Dice's settings window: dice per player, wild ones, time limits, how new AI players play.",
            ai_options=[{"style": s} for s in ["cautious", "bold"] * 3])
    g.shot("lobby", "Up next: six players, Klaus and five AI players.")
    g.reuse("liars-dice.webp", "Bidding: the last bid in the middle, the dice hidden under the cups.")
    g.reuse("liars-dice-phone.webp", "Your dice and your bid on the phone.", "phone")
    g.start(3)
    ph, end = g.phones[0], time.time() + 120
    while time.time() < end:
        if g.board.locator("button:has-text('Next round')").count():
            break
        call_ = ph.locator(".ld-liar:visible:not([disabled])")
        if call_.count():
            call_.first.click()
        elif ph.locator(".ld-bid:visible:not([disabled])").count():  # Klaus opens: a bid, then the next one is called
            ph.locator(".ld-bid").click()
        time.sleep(1)
    time.sleep(2)
    g.shot("call", "A bid called a lie: every die shows, and the matching ones are counted.")
    g.shot("call-phone", "Klaus's phone after the call.", ph, "phone")
    g.setup(4, [], 3, {"startDice": 2, "revealSeconds": 3, "turnSeconds": 0})
    g.start(0)
    g.finish(300)
    g.stats("results", "Awards and Results with three AI players.")


def backgammon(g):
    ids = g.setup(2, [], 2, {"matchLength": 1}, dialog="Backgammon's settings window: match length, the cube, time limit, undo, automatic rolls, AI strength.",
                  ai_options=[{"level": "wildbg club"}, {"level": "strong"}])
    g.ai_window("ai", "An AI player's window: six strengths, three from the wildbg neural-network engine.", ids[0])
    g.reuse("backgammon.webp", "A game under way: checkers on the points, the dice and the doubling cube.")
    g.reuse("backgammon-phone.webp", "The phone: roll, undo and the cube; the checkers move on the board.", "phone")
    g.start(30)
    g.shot("race", "wildbg against the game's own strong AI, early in the game.")
    g.finish(600)
    g.stats("results", "Awards and Results after a one-point match.")


def mexican_train(g):
    g.setup(8, ["Klaus"], 7, {"turnSeconds": 0}, dialog="Mexican Train's settings window: rounds, the opening run, the double blank, time limits, AI play style.")
    g.shot("lobby", "Up next: eight players, the most Mexican Train seats.")
    g.reuse("mexican-train.webp", "Six players, the trains grown from the hub; the Mexican train for everyone.")
    g.reuse("mexican-train-lava.webp", "The same moment with another look: the lava lamp background and numbered tiles.")
    g.reuse("mexican-train-phone.webp", "Your tiles on the phone: tap one, then a train.", "phone")
    g.setup(4, [], 4, {"rounds": 1, "turnSeconds": 0, "roundSeconds": 30}, ai_options=[{"style": s} for s in ["planner", "steady"] * 2])
    g.start(0)
    g.prefs({"background": "aurora", "faces": "classic"})
    time.sleep(40)
    g.shot("aurora", "Four AI players with the aurora background and classic tile faces.")
    wait(lambda: phase() == "finished", 900, "the round to end")
    time.sleep(2)
    g.shot("scores", "The round is over: the tiles left in each hand count against their player.")
    g.prefs({"background": "lava", "faces": "colour"})


def last_card(g):
    g.setup(8, [], 8, {"target": 50, "turnSeconds": 0, "roundSeconds": 60}, dialog="Last Card's settings window: points to win, time limits, the deals' seed, tap to play, new AI players' level.")
    g.shot("lobby", "Up next: eight AI players.")
    g.reuse("last-card.webp", "Six players round the pile; the arrow shows which way play goes.")
    g.reuse("last-card-phone.webp", "Your hand on the phone; the cards that fit lift.", "phone")
    g.reuse("last-card-sling.webp", "A card pushed off the top of the phone comes in at its seat on the board.")
    g.reuse("last-card-sling-phone.webp", "The same moment on the phone: the card half off the top.", "phone")
    g.start(30)
    g.shot("eight", "Eight players: skips, reverses and draw cards on the pile.")
    wait(lambda: phase() == "finished", 900, "the game to end")
    time.sleep(1.5)
    g.shot("scores", "A round's end: the points of the cards left in the others' hands go to the winner.")


SKAT_SPOT = """e => { const r = e.getBoundingClientRect();
  for (const fy of [0.3, 0.5, 0.15]) for (const fx of [0.3, 0.15, 0.5]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy, t = document.elementFromPoint(x, y);
    if (t && e.contains(t)) return [x, y]; }
  return null; }"""


def skat(g):
    ids = g.setup(4, ["Klaus"], 3, {"hands": "3", "turnSeconds": 0, "nextSeconds": 0}, dialog="Skat's settings window: hands on the list, time limits, the deals' seed, hints, new AI players' style.",
                  ai_options=[{"style": "expert"}, {"style": "strong"}, {"style": "basic"}])
    g.ai_window("ai", "An AI player's window: three play styles, Basic, Strong and Expert.", ids[0])
    g.shot("lobby", "Up next with four: Klaus and three AI players; each hand the dealer sits out.")
    g.reuse("skat.webp", "Three players: a trick in the middle, the tricks taken on the piles.")
    g.reuse("skat-phone.webp", "Up to four rows of large cards on the phone; push one off the top.", "phone")
    g.prefs({"design": "english", "colours": "tournament", "back": "skylar"})
    g.start(0)
    ph, end, shot = g.phones[0], time.time() + 300, False
    while time.time() < end:
        nxt = g.board.locator(".sk-go")
        if nxt.count():
            nxt.first.click()
        elif ph.locator(".skd-status.go").count():
            act = ph.locator(".skd-actions button[data-a=pass]")
            if act.count():
                act.first.click()
            elif ph.locator(".skd-card.ok").count():
                if g.board.locator(".sk-trick .sk-card").count() >= 2:
                    break
                spot = ph.locator(".skd-card.ok").first.evaluate(SKAT_SPOT)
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
    g.shot("four", "Four at the table, the English pattern with the tournament's four suit colours.")
    g.shot("four-phone", "Klaus's hand in the English pattern and four colours.", ph, "phone")
    g.prefs({"design": "berlin", "colours": "classic", "back": "classic"})
    g.setup(4, [], 3, {"hands": "1", "turnSeconds": 0, "nextSeconds": 0}, ai_options=[{"style": "basic"}] * 3)
    g.start(0)
    # The hand's result waits for the board's button (no time set between hands); then the game ends.
    g.board.locator(".sk-go").first.wait_for(timeout=600000)
    time.sleep(1.5)
    g.shot("list", "Three AI players after a one-hand game: the declarer's result, the skat and the list.")
    g.board.locator(".sk-go").first.click()
    g.finish(60)
    g.stats("results", "Awards and Results after a hand among three AI players.")


def fm1_synth(g):
    cache = tempfile.mkdtemp(prefix="site-fw-")

    def route(ctx):
        def handle(r):
            url = r.request.url
            for site, mirror in FIRMWARE_MIRRORS.items():
                if url.startswith(site):
                    path = os.path.join(cache, url.rsplit("/", 1)[1])
                    if not os.path.exists(path):
                        subprocess.run(["curl", "-sfL", "-o", path, mirror + url[len(site):]], check=False)
                    if os.path.exists(path):
                        return r.fulfill(status=200, body=open(path, "rb").read(), headers={"access-control-allow-origin": "*", "content-type": "application/octet-stream"})
            r.continue_()
        ctx.route("https://genkigenki.github.io/**", handle)
    g.new_board(route=route)
    g.setup(1, ["Klaus"], 0, {"device": "smk37"}, dialog="FM-1 Synth's settings window: which synthesizer the board starts with.")
    g.start(0)
    g.board.wait_for_selector(".fs-panel")
    wait(lambda: "running" in g.board.locator(".fs-status").inner_text(), 120, "the SMK-37 firmware to run")
    time.sleep(3)
    g.shot("smk37", "The SMK-37 running erik37, its default firmware, played by touch on the board.")
    g.landing("fm1-synth-smk37.webp")  # (the FM-1's own pictures need its firmware from thefirmwarehub.com)
    ph = g.phones[0]
    if ph.locator("#tab-game").count():
        ph.locator("#tab-game").click()
    time.sleep(1)
    g.shot("smk37-phone", "The phone names the firmware and picks another.", ph, "phone")
    g.board.click(".fs-pick")
    time.sleep(2)
    g.shot("firmwares", "The firmware window: the community's firmwares for each device, with stars and ratings.")
    g.board.click(".fs-close")
    g.reuse("fm1-synth.webp", "The FM-1: knobs, the screen running Felucca, buttons and two rows of keys.")
    g.reuse("fm1-synth-smk37.webp", "The SMK-37: wheels, knobs, pads, faders and 37 keys.")
    g.reuse("fm1-synth-phone.webp", "The FM-1's firmware on the phone.", "phone")
    g.new_board()


def ge150_pro(g):
    fake = open(os.path.join(GE150, "scripts", "e2e", "fake_pedal.js")).read()
    g.new_board(init_script="window.__fakePedalOptions = {};\n" + fake)
    g.setup(1, ["Klaus"], 0, {})
    ph = g.phones[0]
    g.start(0)
    g.board.wait_for_selector(".gp-root")
    wait(lambda: g.board.locator(".gp-dot[data-state=on]").count(), 20, "the board to connect to the simulated pedal")
    time.sleep(2)
    g.landing("ge150-pro.webp")
    g.reuse("ge150-pro.webp", "The board: the pedal's signal chain across the top, the open module's faders and the presets.")
    g.board.locator(".gp-now").click()
    g.board.wait_for_selector(".gp-sheet .gp-cfg-mod")
    time.sleep(0.6)
    g.shot("preset", "Tap the preset's name: every module of the preset with its settings (a simulated pedal).")
    g.board.locator(".gp-sheet .gp-no").click()
    g.board.locator(".gp-tab[data-tab=configs]").click()
    g.board.locator(".gp-capture").click()
    g.board.wait_for_selector(".gp-sheet")
    time.sleep(0.6)
    g.shot("save", "Save configuration: a sound on a quick slot of the phone, or on a footswitch preset.")
    g.board.locator(".gp-sheet .gp-yes").click()
    time.sleep(1)
    # A few more, as a guitarist would keep them: on the phone a preset goes to the favorites and ▶ steps to the next;
    # on the board the next one is saved as a configuration on the next free quick slot.
    if ph.locator("#tab-game").count():
        ph.locator("#tab-game").click()
    for _ in range(5):
        ph.locator(".gd-fav-add").click()
        ph.locator(".gd-next").click()
        time.sleep(1.5)
        g.board.locator(".gp-capture").click()
        g.board.wait_for_selector(".gp-sheet .gp-yes")
        g.board.locator(".gp-sheet .gp-yes").click()
        time.sleep(1)
    ph.locator(".gd-fav-add").click()
    g.board.locator(".gp-tab[data-tab=presets]").click()
    time.sleep(1.5)
    g.landing("ge150-pro-phone-play.webp", ph, "phone")
    g.reuse("ge150-pro-phone-play.webp", "The phone on the music stand: the current preset, previous and next, and your favorite presets.", "phone")
    ph.locator(".gd-tab[data-tab=rhythm]").click()
    time.sleep(1)
    g.shot("rhythm", "The Rhythm tab: the pedal's drum machine and the table's click.", ph, "phone")
    ph.locator(".gd-start").click()
    time.sleep(1.5)
    g.landing("ge150-pro-phone.webp", ph, "phone")  # (the landing page's card: the click running)
    ph.locator(".gd-start").click()
    ph.locator(".gd-tab[data-tab=config]").click()
    time.sleep(1)
    g.shot("config", "The Config tab: saved configurations on quick slots, each loaded on the pedal with one tap.", ph, "phone")
    g.new_board()


def cp_turn(ph, place=True):
    """Copper Pipes: on this phone's turn, pick a fitting and turn it until the preview keeps the front in play and out of the Boiler (else
    the last one tried); then Place unless `place` is False (the route stays on show). As in site-screenshots.py."""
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


def cp_laid(g):
    return g.board.locator(".cp-tiles > *").count()


def copper_pipes(g):
    # Kept apart from the others so that it can be taken again alone (the game is still growing in extra-games):
    #   python3 scripts/site-screenshots.py ../extra-games pages copper-pipes
    base = {"mode": "scoring", "boiler": True, "hand": "3", "teams": False, "turnSeconds": "0"}
    ids = g.setup(8, ["Klaus"], 7, base, dialog="The settings window: how to win, the Boiler, fittings in each hand, teams, and a time per turn up to 120 s.",
                  ai_options=[{"character": c, "level": "normal"} for c in ["cautious", "longpipe", "boiler", "saboteur"] * 2])
    g.ai_window("ai", "An AI player's window: four characters at three levels.", ids[3])
    # Who starts: the board asks; a tap on Klaus's plate picks him, Start begins.
    g.start(0)
    g.board.locator(".cp-start:not([hidden])").wait_for(timeout=20000)
    g.board.locator(".cp-root .kit-plate").first.click()
    time.sleep(1.5)
    g.shot("starter", "Who starts? A random draw, or a tap on a player's plate; Start on the board begins.")
    g.reuse("copper-pipes.webp", "Six players mid-game: the player scales beside the hex, the pressure gauge beside the player on turn.")
    g.reuse("copper-pipes-phone.webp", "Your fittings stay on your phone; the one you turn stands out on the map, with your steam's route.", "phone")
    # Eight AI players, a little past the middle of a game without the Boiler.
    g.setup(8, [], 8, {**base, "boiler": False},
            ai_options=[{"character": c, "level": "hard"} for c in ["cautious", "longpipe", "boiler", "saboteur"] * 2])
    g.start(0)
    wait(lambda: cp_laid(g) >= 30 or phase() != "active", 300, "thirty fittings on the board")
    time.sleep(2.5)
    g.shot("eight", "Eight AI players, Boiler off: lamps lit while a front runs, a gold frame on the leader's dial.")
    # Teams of two with four: Klaus and his partner opposite against two AI players.
    g.setup(4, ["Klaus"], 3, {**base, "teams": True})
    g.start(0)
    g.board.locator(".cp-start:not([hidden])").click(timeout=20000)
    ph, end = g.phones[0], time.time() + 300
    while time.time() < end and phase() == "active":
        if ph.locator(".cpd-status.go").count():
            laid = cp_laid(g)
            cp_turn(ph, place=laid < 20)
            if laid >= 20:
                break
            time.sleep(1)
        time.sleep(0.4)
    time.sleep(2)
    g.shot("teams", "Teams of two, partners opposite: the letter on each plate shows who plays with whom.")
    box = ph.locator(".cpd-map").bounding_box()
    ph.mouse.dblclick(box["x"] + box["width"] * 0.8, box["y"] + box["height"] * 0.2)  # a double-tap on the map: the whole board
    time.sleep(1.2)
    g.shot("teams-phone", "A double-tap shows the whole board on the phone, the partner's pipe dashed.", ph, "phone")
    # Klaus and seven AI players, two of each character, to the end of a game of Longest pipe: the end text, the
    # ranking of all eight beside the board, the winning pipe glowing and the brass Awards and Results button.
    g.setup(8, ["Klaus"], 7, base, ai_options=[{"character": c, "level": l} for c, l in zip(["longpipe", "boiler", "saboteur", "cautious", "longpipe", "boiler", "saboteur"], ["hard", "normal", "hard", "normal", "easy", "hard", "normal"])])
    g.start(0)
    g.board.locator(".cp-start:not([hidden])").click(timeout=20000)
    ph, end = g.phones[0], time.time() + 900
    while time.time() < end and phase() == "active":
        if ph.locator(".cpd-status.go").count():
            cp_turn(ph)
            time.sleep(1)
        time.sleep(0.4)
    g.finish(60)
    g.board.locator(".cp-rank:not([hidden])").wait_for(timeout=30000)
    time.sleep(3)
    g.shot("end", "The end of a game for eight: utilization in the status, the ranking, the winning pipe glowing.")
    g.stats("results", "Awards and Results after the game for eight: awards such as Master Plumber and Survivor.")
    # Klaus alone, for points: mid-game, his pipe winding over the board. A player alone begins at once, with no
    # Who starts? and no Start to press (extra-games E-111).
    g.setup(1, ["Klaus"], 0, base)
    g.start(0)
    ph, end = g.phones[0], time.time() + 300
    while time.time() < end and phase() == "active":
        if ph.locator(".cpd-status.go").count():
            laid = cp_laid(g)
            cp_turn(ph, place=laid < 16)
            if laid >= 16:
                break
            time.sleep(1)
        time.sleep(0.4)
    time.sleep(2.5)
    g.shot("solo", "One player, for points: Klaus begins at once; the pile thermometer stands beside his scale.")


def ne_order(ph):
    """Nebula Express (extra-games): this phone's order for the round, as a simple player gives it: Fly the passengers
    it can afford, else claim the first lane offered, else Recruit from the deck (Pass when booked out). False when the
    phone has nothing to choose (locked in, or between rounds)."""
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


def ne_round(ph):
    """The round the phone shows (its company banner says "Round 6 of 14"), 0 before the first."""
    m = re.search(r"Round (\d+) of", ph.locator(".ned-head").inner_text() if ph.locator(".ned-head").count() else "")
    return int(m.group(1)) if m else 0


def ne_touch(ph, points, gap=0.016):
    """A finger on the phone (Chromium's touch input), as Nebula Express' own browser check moves one."""
    cdp = ph.context.new_cdp_session(ph)
    (x, y), rest = points[0], points[1:]
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    for x, y in rest:
        time.sleep(gap)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    cdp.detach()


def nebula_express(g):
    # Kept apart from the others so that it can be taken again alone (the game is still growing in extra-games):
    #   python3 scripts/site-screenshots.py ../extra-games pages nebula-express
    # A draft (D-427): placeholders that Klaus may replace.
    base = {"map": "auto", "length": "standard", "roundSeconds": "0", "events": True, "modules": True, "toll": "1"}
    chars = ["tycoon", "guide", "baron", "explorer", "shuttle", "tycoon", "baron"]
    levels = ["hard", "normal", "hard", "normal", "easy", "normal", "hard"]
    ids = g.setup(8, ["Klaus"], 7, base, dialog="The settings window: the star map, the game's length, a time per round, events, modules, the toll.",
                  ai_options=[{"character": c, "level": l} for c, l in zip(chars, levels)])
    g.ai_window("ai", "An AI player's window: five characters at three levels.", ids[2])
    # Who goes first: Start with no plate picked draws one, and a light runs round the plates until it stops.
    g.start(0)
    g.board.locator(".ne-start").click(timeout=20000)
    g.board.wait_for_selector(".kit-plate.ne-lit", timeout=5000)
    time.sleep(0.6)
    g.shot("first", "Who goes first? A light runs round the plates and stops on the company drawn.")
    g.reuse("nebula-express.webp", "Four companies on a midsize star map: this round's event and the next, the log, the Spaceport.")
    g.reuse("nebula-express-phone.webp", "Build on your phone: the lanes you may claim, on your map and in a list, with their cost.", "phone")
    # Klaus and seven AI players on an eight-player map (Suited to the players picks one of two): Klaus plays from the phone.
    ph = g.phones[0]
    ph.wait_for_selector(".ned-tile", timeout=20000)
    done = set()
    end = time.time() + 900
    while time.time() < end and phase() == "active":
        r = ne_round(ph)
        if r >= 7 and "orders" not in done and ph.locator(".ned-tile").count() and not ph.locator(".ned-change").count():
            time.sleep(1)
            g.shot("orders", "Your phone each round: the events, what happened to you last round, and the four orders.", ph, "phone")
            g.shot("eight", "Eight companies on an eight-player star map mid-game, each company's lanes in its colour.")
            done.add("orders")
        if r >= 8 and "card" not in done and ph.locator(".ned-tile").count() and not ph.locator(".ned-change").count():
            ph.locator(".ned-main .ned-pass .ned-face").first.click()
            ph.wait_for_selector(".ned-info:not([hidden]) .ned-infocard")
            time.sleep(0.8)
            g.shot("card", "A passenger's card: who it is, its wish explained, and the kinds of star.", ph, "phone")
            # Pushed up and off the top of the phone, the whole card glides onto the board.
            ph.evaluate("() => { const o = document.querySelector('.ned-info'); o.scrollTop = o.scrollHeight; o.dispatchEvent(new Event('scroll')); }")
            time.sleep(0.3)
            bb = ph.locator(".ned-info .ned-portrait").bounding_box()
            x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
            ne_touch(ph, [(x + i * 10, y - i * (y + 150) / 8) for i in range(9)])
            try:
                g.board.wait_for_selector(".ne-shownwrap", timeout=6000)
                time.sleep(1.5)
                g.shot("fling", "A passenger's card flung from a phone onto the board, turned the way it came.")
                g.board.locator(".ne-shownwrap").click()
            except Exception as e:
                print("  no card on the board", repr(e)[:200])
            if ph.locator(".ned-info:not([hidden]) [data-infoclose]").count():
                ph.locator(".ned-info [data-infoclose]").click()
            done.add("card")
            continue
        ne_order(ph)
        time.sleep(0.5)
    g.finish(120)
    g.board.wait_for_selector(".ne-win", timeout=60000)
    time.sleep(1.5)
    g.shot("end", "The end: the winner's announcement, how the Smiles added up, and everyone else's.")
    g.board.locator(".ne-win").click()
    time.sleep(0.8)
    g.stats("results", "Awards and Results: awards such as Space Tycoon, Toll Baron and Grand Tour.")

RECIPES = {"holdem": holdem, "roulette": roulette, "pachisi": pachisi, "freecell": freecell, "coin-flip": coin_flip,
           "backgammon": backgammon, "liars-dice": liars_dice, "chess": chess, "mexican-train": mexican_train,
           "last-card": last_card, "skat": skat, "copper-pipes": copper_pipes, "nebula-express": nebula_express, "fm1-synth": fm1_synth, "ge150-pro": ge150_pro}


def save(g):
    """The PNGs as WebP in apps/cloud/public/site/games/<id>/, and the list in shots.json."""
    dest = os.path.join(SITE, "games", g.id)
    shutil.rmtree(dest, ignore_errors=True)
    os.makedirs(dest)
    out = []
    # The carousel opens on the picture the landing page shows for the game.
    first = [s for s in g.list if s.get("reuse") == f"{g.id}.webp"]
    for s in first + [s for s in g.list if s not in first]:
        if "reuse" in s:
            src = f"/site/{s['reuse']}"
        else:
            im = Image.open(os.path.join(g.dir, f"{s['name']}.png")).convert("RGB")
            im.thumbnail((500, 1100) if s["kind"] == "phone" else (1600, 900))
            im.save(os.path.join(dest, f"{s['name']}.webp"), "WEBP", quality=78, method=6)
            src = f"/site/games/{g.id}/{s['name']}.webp"
        w, h = Image.open(os.path.join(SITE, src[len("/site/"):])).size
        out.append({"src": src, "width": w, "height": h, "kind": s["kind"], "caption": s["caption"]})
    return out


proc = start_table(PORT, TABLE_KEY="k", PUBLIC_URL="http://192.168.1.20:8080", AI_DELAY_MS="300", GAMES_DIR=GAMES, TABLE_NAME="Game Table")
try:
    shots = json.load(open(SHOTS)) if os.path.exists(SHOTS) else {}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        a("POST", "/developer", {"allowNoLocalPlayer": True})
        for gid, recipe in RECIPES.items():
            if ARGS and gid not in ARGS:
                continue
            print("game", gid)
            g = Game(browser, gid)
            try:
                g.new_board()
                recipe(g)
            except Exception as e:
                print("FAILED", gid, repr(e)[:400])
                if g.board:
                    g.board.screenshot(path=os.path.join(OUT, f"{gid}-failed.png"))
                if len([s for s in g.list]) < 3:
                    continue
            g.close_phones()
            if g.board:
                g.board.context.close()
            shots[gid] = save(g)
            os.makedirs(os.path.dirname(SHOTS), exist_ok=True)
            with open(SHOTS, "w") as f:
                json.dump({k: shots[k] for k in RECIPES if k in shots}, f, indent=1, ensure_ascii=False)
                f.write("\n")
            print("saved", gid, len(shots[gid]))
        browser.close()
finally:
    proc.terminate()
    shutil.rmtree(GAMES, ignore_errors=True)
print(f"pictures in {OUT}, saved under {SITE}/games/")
