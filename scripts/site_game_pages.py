"""The screenshots of the games' pages on the website (D-344), started by scripts/site-screenshots.py:
  python3 scripts/site-screenshots.py ../extra-games pages                    # every game
  python3 scripts/site-screenshots.py ../extra-games pages skat chess         # only some
  python3 scripts/site-screenshots.py ../extra-games pages copper-pipes       # Copper Pipes alone
  python3 scripts/site-screenshots.py ../extra-games pages nebula-express     # Nebula Express alone
  python3 scripts/site-screenshots.py ../extra-games pages mahjong            # Mahjong alone (solo, then four players)
  python3 scripts/site-screenshots.py ../extra-games pages lights-on          # Lights On alone (six players, two rounds)
  python3 scripts/site-screenshots.py ../extra-games pages orbit-burn         # Orbit Burn alone (four pilots over three races, then eight)
  python3 scripts/site-screenshots.py ../extra-games pages casino             # Casino alone (an evening of six spins, then the other look)
  python3 scripts/site-screenshots.py ../extra-games pages --minor=../minor-games --synth=../synth-game --ge150=../ge150pro-game
A Table Host with the nineteen public games (built in, extra-games, minor-games, synth-game, ge150pro-game) plays each game with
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
MINOR = os.path.abspath(OPTS.get("minor", os.path.join(REPO, "..", "minor-games")))
SYNTH = os.path.abspath(OPTS.get("synth", os.path.join(REPO, "..", "synth-game")))
GE150 = os.path.abspath(OPTS.get("ge150", os.path.join(REPO, "..", "ge150pro-game")))
SITE = os.path.join(REPO, "apps", "cloud", "public", "site")
SHOTS = os.path.join(REPO, "apps", "cloud", "public", "site-games", "shots.json")
OUT = os.environ.get("SITE_PAGES_OUT") or tempfile.mkdtemp(prefix="site-pages-")
GAMES = tempfile.mkdtemp(prefix="site-pages-games-")
ROOTS = {"built-in": REPO, "extra": EXTRA, "minor": MINOR, "synth": SYNTH, "ge150": GE150}
SOURCES = {g["id"]: os.path.join(ROOTS[g["from"]], "games", g["id"]) for g in public_games() if g["from"] in ROOTS}  # (Smart Box's pictures have no recipe here)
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

    def keep(self, name, caption, kind="board"):
        """A picture already in the game's folder that no recipe here takes: it stays as it is."""
        self.list.append({"name": name, "kept": True, "caption": caption, "kind": kind})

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
        """The small window beside an AI player's box in the lobby (D-523): how it plays in this game."""
        seat = self.board.locator("#seats > .seat").nth(next(p["seat"] for p in a("GET", "/state")["players"] if p["id"] == pid))
        seat.click()
        self.board.wait_for_selector("#seat-menu .seat-menu-box")
        time.sleep(0.8)
        self.shot(name, caption)
        seat.click()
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
    g.setup(8, ["Clara"], 7, {}, dialog="Hold'em's settings window, as the board opens it: fixed or free bets, stations, points, hands, time limits, and how new AI players play.")
    g.shot("lobby", "Up next: eight players, Clara by phone and seven AI players, everyone ready.")
    # The others were taken from a game with chosen cards (D-471), so that they show what the page tells: kept as they are.
    g.reuse("holdem.webp", "Who won, with what, and why, for both long sides of the table. The five cards of the best hand are lit.")
    g.reuse("holdem-phone.webp", "Your two cards, what you have, what it may become, and which cards help.", "phone")
    g.keep("faces", "Thirty-two pictures to choose from: who are you tonight?", "phone")
    g.keep("deal", "Eight players, everybody's cards dealt; the folded ones gather in a pile.")
    g.keep("push", "Chips on their way: pushed off the top of the phone, they arrive on the table.", "phone")
    g.keep("station", "A station: the bets go up. Signs can be read from the south and from the north.")
    g.keep("final", "The end of the line: the winner of the journey, and everybody's place.")
    g.keep("final-phone", "The same on the phone: your points from hand to hand, and anybody else's at a tap.", "phone")
    g.reuse("statistics.webp", "Awards and Results, in the look of the train: twelve awards, with the pictures of those who earned them.")
    order = ["holdem.webp", "holdem-phone.webp", "deal", "push", "station", "faces", "final", "final-phone", "statistics.webp", "lobby", "settings"]
    g.list.sort(key=lambda s: order.index(s.get("name", s.get("reuse"))))


def roulette(g):
    g.setup(4, ["Klaus"], 3, {"bettingSeconds": 25}, dialog="Roulette's settings window: spins, points, bet limits, betting time, and how new AI players play.")
    g.shot("lobby", "Up next: Klaus and three AI players, each with a character of its own.")
    g.reuse("roulette.webp", "The wheel and the betting layout: everyone's chips in their colour.")
    g.reuse("roulette-phone.webp", "Betting from the phone: pick a chip, tap a spot.", "phone")
    g.setup(6, [], 6, {"rounds": 2, "bettingSeconds": 5, "resultSeconds": 3},
            ai_options=[{"character": s} for s in ["conservative", "aggressive", "erratic"] * 2])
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
    for d, says in (("sky", "The same deal in Night sky: constellations on a dark sky."), ("travel", "And in Travel posters: every suit is another journey.")):
        ph.locator(f".fcd-design[data-design={d}]").click()
        time.sleep(1.5)
        g.shot(d, says)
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


FIAR_LOOKS = {"table": "mahogany", "field": "glass", "discs": "coins"}


def four_in_a_row(g):
    """Klaus (south) by touch on the board against an AI player, then two AI players in other looks."""
    ids = g.setup(2, ["Klaus"], 1, {"games": 1}, dialog="Four in a Row's settings window: games in a match, who starts, seconds per turn, and how strong new AI players are.",
                  ai_options=[{"level": "easy"}])
    g.ai_window("ai", "An AI player's window: easy, medium or hard.", ids[0])
    g.start(1)
    b, ph = g.board, g.phones[0]
    filled = lambda: b.locator(".fiar-discs .fiar-disc").count()

    def at(col):
        r = b.locator(".fiar-grid-ref").bounding_box()
        return r["x"] + r["width"] * (col + 0.5) / 7, r["y"] + r["height"] / 2
    for k, col in enumerate((3, 4, 2, 5)):
        ph.locator("text=/your turn/i").first.wait_for(timeout=20000)
        time.sleep(1)
        n = filled()
        b.mouse.move(*at(col))
        b.mouse.down()
        time.sleep(0.4)
        if k == 3:
            g.shot("aim", "A finger on a column: your disc waits above it, and the hole it will land in is marked.")
            g.landing("four-in-a-row.webp")
            g.shot("phone", "The phone shows whose turn it is and the field in the same looks.", ph, "phone")
            g.landing("four-in-a-row-phone.webp", ph, "phone")
        b.mouse.up()
        wait(lambda: filled() > n or phase() != "active", 10, "the disc")
    a("POST", "/game/end")
    g.setup(2, [], 2, {"games": 1}, ai_options=[{"level": "hard"}, {"level": "medium"}])
    g.prefs(FIAR_LOOKS)
    g.start(9)
    g.shot("looks", "Other looks for the table, the field and the discs, chosen on the board.")
    g.finish(180)
    g.shot("won", "Four in a line wins the game.")
    g.stats("results", "Awards and Results after a match.")
    g.list = [s for s in g.list if s["name"] not in ("aim", "phone")]
    g.reuse("four-in-a-row.webp", "A finger on a column: your disc waits above it, and the hole it will land in is marked.")
    g.reuse("four-in-a-row-phone.webp", "The phone shows whose turn it is and the field in the same looks.", "phone")
    order = ["four-in-a-row.webp", "four-in-a-row-phone.webp", "won", "looks", "results", "ai", "settings"]
    g.list.sort(key=lambda s: order.index(s.get("name", s.get("reuse"))))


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
            ai_options=[{"character": s} for s in ["cautious", "bold"] * 3])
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
    g.setup(8, ["Klaus"], 7, {"turnSeconds": 0}, dialog="Mexican Train's settings window: rounds, the opening run, the double blank, time limits, AI character.")
    g.shot("lobby", "Up next: eight players, the most Mexican Train seats.")
    g.reuse("mexican-train.webp", "Six players, the trains grown from the hub; the Mexican train for everyone.")
    g.reuse("mexican-train-lava.webp", "The same moment with another look: the lava lamp background and numbered tiles.")
    g.reuse("mexican-train-phone.webp", "Your tiles on the phone: tap one, then a train.", "phone")
    g.setup(4, [], 4, {"rounds": 1, "turnSeconds": 0, "roundSeconds": 30}, ai_options=[{"character": s} for s in ["planner", "steady"] * 2])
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
                  ai_options=[{"level": "expert"}, {"level": "strong"}, {"level": "basic"}])
    g.ai_window("ai", "An AI player's window: three levels, Basic, Strong and Expert.", ids[0])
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
    g.setup(4, [], 3, {"hands": "1", "turnSeconds": 0, "nextSeconds": 0}, ai_options=[{"level": "basic"}] * 3)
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

def mj_ask(ph, button):
    """Mahjong (extra-games): a solo button on the phone that asks first (Hint, Undo, Reset, Give up): tap it, then yes."""
    ph.locator(f'.mjd-solo-buttons [data-do="{button}"]').click()
    ph.locator(".mjd-ask:not([hidden]) .mjd-yes").click()
    ph.wait_for_selector(".mjd-ask", state="hidden")


def mj_tap(page, sel):
    """A tap where a finger would land: the middle of the element, through whatever lies on top."""
    b = page.locator(sel).first.bounding_box()
    page.mouse.click(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)


def mj_left(board):
    return board.locator(".mjs-tile:not(.gone)").count()


def mj_hint_pair(board, ph):
    """Hint, then take the two tiles it lights. False when the deal is over or no hint came."""
    if phase() != "active":
        return False
    n = mj_left(board)
    mj_ask(ph, "hint")
    wait(lambda: board.locator(".mjs-tile.hint").count() == 2, 5, "the hint's two tiles")
    for el in board.locator(".mjs-tile.hint").all():
        mj_tap(board, f'.mjs-tile[data-i="{el.get_attribute("data-i")}"]')
        time.sleep(0.25)
    wait(lambda: mj_left(board) == n - 2 or phase() != "active", 5, "the pair taken")
    return True


def mj_deal(board, ph, n, layout, count):
    """New deal… on the phone: another deal number and layout."""
    ph.locator('.mjd-solo-buttons [data-do="deal"]').click()
    ph.locator(".mjd-ask-extra input").fill(str(n))
    ph.locator(".mjd-ask-extra select").select_option(layout)
    ph.locator(".mjd-ask:not([hidden]) .mjd-yes").click()
    wait(lambda: board.locator(".mjs-tile").count() == count and f"Deal #{n}" in board.text_content(".mjs-status"), 10, f"deal #{n} on the {layout}")
    time.sleep(1.2)


def mj_looks(board, ph, design, background):
    """The tiles' design and the background, chosen on the phone (solo): the board follows at once."""
    ph.locator(".mjd-design-pick").select_option(design)
    ph.locator(".mjd-bg-pick").select_option(background)
    wait(lambda: board.locator(f".mj-root[data-design={design}][data-background={background}]").count() == 1, 5, f"{design} tiles on {background}")
    time.sleep(1.2)


def mj_turn(board, ph, seen, g):
    """Klaus's next action in the four-player game, if he has one: answer a claim window (the first claim he can make is
    taken, once, the others declined), draw (the first time by pulling the wall's live end into his box on the board),
    or discard the tile he drew by tapping it twice. True if he acted."""
    if ph.locator(".mjd-claim").count():
        if ph.locator(".mjd-claim-buttons button.on").count():
            return False
        go = ph.locator(".mjd-claim-buttons [data-claim-go]")
        if go.count() and not seen.get("claim"):
            if "Mahjong" not in go.inner_text():
                time.sleep(0.4)
                g.shot("claim", "A discard you can use: Claim, with the tile, or Decline, while the bar runs down.", ph, "phone")
                g.landing("mahjong-phone.webp", ph, "phone")
                seen["claim"] = True
            go.click()
            wait(lambda: ph.locator(".mjd-claim-buttons button.on, .mjd-claim.pulled").count() > 0 or not ph.locator(".mjd-claim").count(), 5, "the claim answered")
            if ph.locator(".mjd-claim.pulled").count():
                for sel in ['[data-claim="win"]', '[data-claim="kong"]', '[data-claim="pung"]', '[data-claim="chow"]']:
                    if ph.locator(f".mjd-claim-buttons {sel}").count():
                        ph.locator(f".mjd-claim-buttons {sel}").first.click()
                        break
            seen["claimed"] = True
            return True
        if go.count() and "Mahjong" in go.inner_text():
            go.click()
            return True
        ph.locator(".mjd-claim-buttons [data-pass]").click()
        return True
    if ph.locator('.mjd-actions [data-do="win"]').count():
        ph.locator('.mjd-actions [data-do="win"]').click()
        return True
    if ph.locator('.mjd-actions [data-do="draw"]').count():
        live = board.locator(".mjb-stack.pull")
        if not seen.get("pull") and live.count():
            # At the table: pull the lit end of the wall toward your seat plate and let go in your box.
            a_, b_ = live.first.bounding_box(), board.locator(".mj-root .kit-plate", has_text="Klaus").first.bounding_box()
            x0, y0 = a_["x"] + a_["width"] / 2, a_["y"] + a_["height"] / 2
            x1, y1 = b_["x"] + b_["width"] / 2, b_["y"] + b_["height"] / 2
            board.mouse.move(x0, y0)
            board.mouse.down()
            for i in range(1, 17):
                board.mouse.move(x0 + (x1 - x0) * i / 16, y0 + (y1 - y0) * i / 16)
                time.sleep(0.015)
                if i == 13:
                    g.shot("pull", "At the table, pull the lit end of the wall into your box to draw; a discard you can claim is pulled the same way.")
            board.mouse.up()
            seen["pull"] = True
            time.sleep(0.8)
            return True
        ph.locator('.mjd-actions [data-do="draw"]').click()
        return True
    if ph.locator(".mjd-hand.can").count():
        t = ph.locator(".mjd-tile.drawn") if ph.locator(".mjd-tile.drawn").count() else ph.locator(".mjd-tile").last
        tid = t.get_attribute("data-tile")
        t.click()
        ph.locator(f'.mjd-tile.sel[data-tile="{tid}"]').wait_for(timeout=3000)
        ph.locator(f'.mjd-tile[data-tile="{tid}"]').click()
        time.sleep(0.5)
        return True
    return False


def mahjong(g):
    # Mahjong (extra-games E-163): two games in one, chosen by the number of players. Alone, solitaire on the board;
    # with four, the Hong Kong game with the hands on the phones.
    # Twelve pictures at most (D-344): the settings window, the Hint, the cleared deal, the AI player's window, the
    # hand at the start and the table mid-hand are played through without a picture.
    g.setup(1, ["Klaus"], 0, {"layout": "turtle", "seed": 2026})
    g.start(0)
    board, ph = g.board, g.phones[0]
    board.wait_for_selector(".mjs-tile", timeout=20000)
    ph.wait_for_selector(".mjd-solo", timeout=20000)
    time.sleep(1)
    mj_looks(board, ph, "ivory", "jade")
    # Music on the phone: Zither at 2, made on the board as it plays.
    ph.locator(".mjd-music-pick").select_option("guzheng")
    ph.locator(".mjd-volume-pick").select_option("2")
    time.sleep(0.5)
    if board.locator(".mjs-music-hint").is_visible():
        board.locator(".mjs-music-hint").click()
    # The status in the middle of the top, shown by a tap on the phone's status box.
    ph.locator("[data-status-toggle]").click()
    board.wait_for_selector(".mjs-status", state="visible", timeout=5000)
    for _ in range(6):
        mj_hint_pair(board, ph)
    time.sleep(1)
    g.landing("mahjong.webp")
    g.reuse("mahjong.webp", "Solitaire alone: the Turtle, 144 tiles in five layers, on Jade felt in the Ivory tiles; the free tiles a little lighter.")
    mj_ask(ph, "hint")
    wait(lambda: board.locator(".mjs-tile.hint").count() == 2, 5, "the hint's two tiles")
    time.sleep(0.6)
    # Peek, switched on from the phone: the top tile dragged aside shows the tile beneath; it glides back on release.
    ph.locator(".mjd-peek").click()
    ph.wait_for_selector(".mjd-peek.on", timeout=5000)
    board.wait_for_selector(".mjs-tile.lift", timeout=5000)
    i = board.locator(".mjs-tile.lift").last.get_attribute("data-i")
    b = board.locator(f'.mjs-tile[data-i="{i}"]').bounding_box()
    x0, y0 = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
    board.mouse.move(x0, y0)
    board.mouse.down()
    for k in range(1, 13):
        board.mouse.move(x0 + 150 * k / 12, y0 + 40 * k / 12)
        time.sleep(0.02)
    time.sleep(0.3)
    g.shot("peek", "Peek, a little cheat: drag a top tile aside to see the one beneath; let go and it glides back.")
    board.mouse.up()
    time.sleep(1)
    g.shot("phone", "The phone in a solo game: the counts, Hint, Undo, Reset, a new deal, Peek, and the tiles, background and music.", ph, "phone")
    ph.locator(".mjd-peek").click()
    ph.wait_for_selector(".mjd-peek:not(.on)", timeout=5000)
    # More layouts, each in other looks, chosen on the phone.
    mj_deal(board, ph, 314, "pyramid", 138)
    mj_looks(board, ph, "jade", "lantern")
    for _ in range(4):
        mj_hint_pair(board, ph)
    time.sleep(1)
    g.shot("pyramid", "The Pyramid on Lantern night, in the Jade tiles.")
    mj_deal(board, ph, 88, "dragon", 102)
    mj_looks(board, ph, "lacquer", "ink")
    time.sleep(0.5)
    g.shot("dragon", "The Dragon on Ink mountains, in the Lacquer tiles: a body with two humps, a tail and a horned head.")
    mj_deal(board, ph, 4321, "bridges", 134)
    mj_looks(board, ph, "clear", "bamboo")
    g.shot("bridges", "Bridges on the Bamboo mat, in the Clear tiles with large marks for reading from far away.")
    # No way through: pairs taken off the way, until the phone says at once that the deal can no longer be cleared.
    mj_deal(board, ph, 7, "pagoda", 72)
    mj_looks(board, ph, "ivory", "lacquer")
    for k in range(36):
        if ph.locator(".mjd-offway").count():
            break
        pairs = board.evaluate("""() => { const t = [...document.querySelectorAll('.mjs-tile.free:not(.gone)')].map(e => [+e.dataset.i, +e.dataset.t]);
          const cls = (x) => { const k = x < 136 ? x >> 2 : 34 + (x - 136); return k >= 38 ? 38 : k >= 34 ? 34 : k; }; const out = [];
          for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length; b++) if (cls(t[a][1]) === cls(t[b][1])) out.push([t[a][0], t[b][0]]);
          return out; }""")
        if not pairs:
            break
        a_, b_ = pairs[(7 * k) % len(pairs)]
        n = mj_left(board)
        mj_tap(board, f'.mjs-tile[data-i="{a_}"]')
        time.sleep(0.2)
        mj_tap(board, f'.mjs-tile[data-i="{b_}"]')
        wait(lambda: mj_left(board) == n - 2 or ph.locator(".mjd-offway").count() > 0, 5, "the pair taken")
        time.sleep(0.3)
    if ph.locator(".mjd-offway").count():
        time.sleep(0.6)
        g.shot("no-way", "No way through: the phone says at once when a pair leaves no way to clear the deal, and undoes just enough.", ph, "phone")
        ph.locator(".mjd-offway button").click()
        ph.wait_for_selector(".mjd-offway", state="detached", timeout=5000)
    # The Little pagoda cleared, following the hints.
    if ph.locator('.mjd-solo-buttons [data-do="reset"]:not([disabled])').count():
        mj_ask(ph, "reset")
        time.sleep(0.8)
    for _ in range(40):
        if not mj_hint_pair(board, ph):
            break
    g.finish(30)
    time.sleep(2)

    # Four players: Klaus by phone and three Hard AI players, one hand of the Hong Kong game.
    for attempt, seed in enumerate((2024, 77, 1234)):
        g.setup(4, ["Klaus"], 3, {"length": "hand", "claimSeconds": "8", "seed": seed},
                      dialog=None, ai_options=[{"level": "hard"}, {"level": "hard"}, {"level": "normal"}])
        board, ph = g.board, g.phones[0]
        g.start(0)
        board.wait_for_selector(".mj-root.mjb-dealing", timeout=20000)
        time.sleep(2.6)
        if attempt == 0:
            g.shot("deal", "Four players: the deal. The dice break the wall, and everyone takes four tiles at a time.")
        wait(lambda: board.locator(".mj-root.mjb-dealing").count() == 0, 20, "the deal to end")
        ph.wait_for_selector(".mjd-tile", timeout=10000)
        time.sleep(1)
        if attempt == 0:
            gear_bg = board
            gear_bg.click("#settings-button")
            row = gear_bg.locator(".overlay.settings .game-settings .row", has_text=re.compile(r"^\s*Background"))
            row.wait_for()
            row.locator("select").select_option(label="Lantern night")
            gear_bg.click(".overlay.settings [data-close-overlay]")
        seen, end = {}, time.time() + 420
        while time.time() < end and phase() == "active":
            if board.locator(".mjb-panel:not([hidden])").count():
                if not seen.get("panel"):
                    time.sleep(1.2)
                    if "hand-over" not in [s.get("name") for s in g.list]:
                        g.shot("hand-over", "The hand is over: the winning hand laid out, its faan line by line, and every seat's payment.")
                    seen["panel"] = True
                time.sleep(0.5)
                continue
            try:
                acted = mj_turn(board, ph, seen, g)
            except Exception as e:  # the view moved on under a tap: look again
                if "Timeout" not in type(e).__name__ and "detached" not in str(e):
                    raise
                acted = False
            if seen.get("claimed") and not seen.get("claimedShot"):
                time.sleep(1.5)
                if board.locator(".mjb-seat .mjb-t.claimed").count():
                    g.shot("claimed", "A claimed set laid down left of the seat plate, the claimed tile rimmed in gold; the discards in rows in front of each seat.")
                    seen["claimedShot"] = True
            time.sleep(0.2 if acted else 0.15)
        g.finish(120)
        if attempt == 0:
            g.stats("results", "Awards and Results after a hand: awards such as Biggest Hand, Iron Wall and Flower Garden.")
        have = {s.get("name") for s in g.list}
        if "claim" in have and "claimed" in have:
            break
        g.new_board()


# ---------- Lights On (extra-games E-209 on) ----------

# The board's clock, set to an evening with much to see over Greenwich: the game draws the sky of the moment it begins.
LO_CLOCK = "(() => { const real = Date.now.bind(Date), by = Date.UTC(2026, 11, 22, 22, 0) - real(); Date.now = () => real() + by; })()"
# Nothing flies through the sky while a picture is taken.
LO_STILL = ".lo-star, .lo-city .lo-air > *, .lo-heaven .air > * { visibility: hidden !important; }"
# What lies on the board, from its squares: the lines, how many of them are dark, the districts with light, what a line
# holds up (the squares that go dark without it).
LO_STATE = """async () => { const g = await import('/games/lights-on/assets/grid.js');
  const grid = Array(g.CELLS).fill(null), faulty = document.querySelector('.lo-cell.faulty');
  for (const e of document.querySelectorAll('.lo-cell.line')) grid[e.dataset.cell] = { kind: e.dataset.kind, rot: Math.round((parseFloat(/rotate\\((-?[\\d.]+)deg/.exec(e.querySelector('.lo-face').style.transform)?.[1] ?? 0)) / 90) };
  const mask = g.maskOf(grid), live = g.power(mask).live, on = (m) => g.power(m).live.reduce((a, x) => a + x, 0), lines = grid.flatMap((x, i) => (x ? [i] : []));
  const holds = lines.map((c) => { const m = [...mask]; m[c] = 0; return [on(mask) - on(m) - 1, c]; }).sort((a, b) => b[0] - a[0]);
  return { mask, faulty: faulty ? Number(faulty.dataset.cell) : -1, lines: lines.length, dark: lines.filter((c) => !live[c]).length,
    lit: g.DISTRICTS.filter((d) => live[d.cell] && d.cell !== Number(faulty?.dataset.cell ?? -1)).reduce((a, d) => a + d.lights, 0),
    cut: holds[0] ?? null }; }"""
# The best line of a hand for the city: every district's lights, less the farther it is from power.
LO_BEST = """async ({ hand, mask, faulty }) => { const g = await import('/games/lights-on/assets/grid.js');
  const score = (m) => { const live = g.power(m).live, far = new Uint8Array(g.CELLS), q = [];
    for (let c = 0; c < g.CELLS; c++) if (live[c] && m[c]) for (const [j, mine] of g.NEXT[c]) if (m[c] & mine && !m[j] && !g.district(j) && !far[j]) (far[j] = 1), q.push(j);
    for (let h = 0; h < q.length; h++) for (const [j] of g.NEXT[q[h]]) if (!m[j] && !g.district(j) && !far[j]) (far[j] = far[q[h]] + 1), q.push(j);
    return g.DISTRICTS.reduce((a, d) => a + (d.cell === faulty ? 0 : d.lights * (live[d.cell] ? 1 : 0.8 ** (Math.min(...g.NEXT[d.cell].map(([j]) => far[j] || 99)) + 0.6))), 0); };
  const live = g.power(mask).live, was = score(mask); let best = null;
  hand.forEach((kind, i) => { if (!g.isLine(kind)) return;
    const fits = g.fits(mask, live, kind);
    for (const rot of g.turnsOf(kind)) for (const cell of fits[rot]) { const m = [...mask]; m[cell] = g.sides(kind, rot); const v = score(m) - was; if (!best || v > best.v) best = { i, cell, rot, v }; } });
  return best; }"""


def lo_middle(page, sel):
    b = page.locator(sel).first.bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


def lo_on(ph):
    """It is this phone's turn, the round goes on and no card of its is under way."""
    return ph.locator(".lod.go").count() and ph.locator(".lod-end[hidden]").count()


def lo_over(board):
    return board.locator(".lo-result:not([hidden])").count() > 0


def lo_hand(ph):
    return ph.locator(".lod-card .lo-card").evaluate_all("(l) => l.map((e) => e.dataset.kind)")


def lo_put(ph, i, cell, rot=None):
    """The hand's card `i` onto a square of the phone's map, turned as wanted: it then lies there on the board too."""
    ph.locator(".lod-card").nth(i).click()
    time.sleep(0.3)
    ph.mouse.click(*lo_middle(ph, f".lod-cell[data-cell='{cell}']"))
    ph.wait_for_selector(".lod.onboard .lod-held:not([hidden])", timeout=5000)
    kind = ph.locator(".lod-held .lo-card").get_attribute("data-kind")
    turns = {"straight": 2, "cross": 1}.get(kind, 4)
    for _ in range(3 if rot is not None else 0):
        now = int(ph.locator(".lod-held").get_attribute("data-card").split(".")[1])
        if now % turns == rot % turns:
            break
        ph.locator(".lod-act [data-do=hturn]").click()
        time.sleep(0.4)
    time.sleep(0.9)


def lo_confirm(ph):
    ph.locator(".lod-act [data-do=hok]:not([disabled])").click(timeout=5000)


def lo_toss(ph, hand):
    """Throw away what the city needs least."""
    i = min(range(len(hand)), key=lambda k: ["dead", "look", "blow", "fix", "cut"].index(hand[k]) if hand[k] in ("dead", "look", "blow", "fix", "cut") else 9)
    ph.locator(".lod-card").nth(i).click()
    ph.locator(".lod-act [data-do=toss]").click()
    ph.locator(".lod-act [data-do=toss2]").click()


def lo_keep(g, seen, name, worth, take):
    """Take a picture again only when what it shows is better than the last time (`worth` above the one before)."""
    if worth <= seen.get(name, 0):
        return
    g.list[:] = [s for s in g.list if s.get("name", s.get("reuse")) != name]
    take()
    seen[name] = worth


def lo_close_up(x, y, area=(0, 0, 1920, 1080), w=1120):
    """A 16:9 part of the board around a point, within `area`, for what is small on the whole board."""
    h, (x0, y0, x1, y1) = w * 9 // 16, area
    return {"x": min(max(x - w / 2, x0), x1 - w), "y": min(max(y - h / 2, y0), y1 - h), "width": w, "height": h}


def lo_starview(g, seen):
    """The city goes dark and the real sky comes out; then a tap on something in it."""
    board = g.board
    board.locator("[data-sky=watch]").click()
    board.wait_for_selector(".lo-root.lo-watch", timeout=8000)
    time.sleep(3.6)
    if not board.locator("[data-sky=lines].on").count():
        board.locator("[data-sky=lines]").click()
        time.sleep(0.6)
    g.shot("starview", "Starview: the real night sky over the table, here Greenwich on a December evening. The game waits meanwhile.")
    things = {t["name"]: t for t in board.evaluate("document.querySelector('.lo-heaven').skyThings.map((t) => ({ name: t.name, x: t.x, y: t.y, far: /light.year/.test(t.far ?? '') }))")}
    # One in the middle of the sky, best a star whose card says how far away it is.
    for name in sorted(things, key=lambda n: (not things[n]["far"], ["Capella", "Aldebaran", "Rigel", "Betelgeuse", "Pleiades"].index(n) if n in ("Capella", "Aldebaran", "Rigel", "Betelgeuse", "Pleiades") else 9)):
        t = things[name]
        if 250 < t["x"] < 1070 and 180 < t["y"] < 660:
            box = board.locator(".lo-heaven").bounding_box()
            x, y = box["x"] + t["x"], box["y"] + t["y"]
            board.mouse.click(x, y)
            board.wait_for_selector(".lo-info:not([hidden])", timeout=5000)
            time.sleep(1.2)
            g.shot("star", "Tap a star, a planet or a galaxy: a card tells what it is, how far away, and its colour and type.", clip=lo_close_up(x, y, (box["x"], box["y"], box["x"] + box["width"], box["y"] + box["height"])), kind="window")
            break
    board.locator("[data-sky=watch]").click()
    board.wait_for_selector(".lo-root:not(.lo-watch)", timeout=8000)
    time.sleep(3.4)
    seen["starview"] = True


def lo_sling(g, ph, best):
    """A card pushed up and off the phone, then dragged on the board to a square where it fits."""
    board = g.board
    b = ph.locator(".lod-card").nth(best["i"]).bounding_box()
    x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
    top = ph.locator(".lod").bounding_box()["y"]
    ph.mouse.move(x, y)
    ph.mouse.down()
    for i in range(1, 21):
        ph.mouse.move(x + i / 2, y + (top - b["height"] * 0.6 - y) * i / 20)
        time.sleep(0.012)
    ph.mouse.up()
    board.wait_for_selector(".lo-tools:not([hidden])", timeout=8000)
    time.sleep(0.6)
    x0, y0 = lo_middle(board, ".lo-loose")
    x1, y1 = lo_middle(board, f".lo-cell[data-cell='{best['cell']}']")
    board.mouse.move(x0, y0)
    board.mouse.down()
    for i in range(1, 21):
        board.mouse.move(x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20)
        time.sleep(0.02)
    board.mouse.up()
    board.wait_for_selector(".lo-loose.ok", timeout=5000)
    time.sleep(1)


def lo_dark(g, seen, st):
    lo_keep(g, seen, "cut", st["dark"], lambda: g.shot("cut", "A line is cut: everything behind the gap goes dark until somebody mends it."))


def lo_look(g, seen, st):
    """The pictures the table offers right now, while it waits for a person's move."""
    board = g.board
    if st["lit"] and not st["dark"] and st["lines"] >= 10:
        def whole():
            g.landing("lights-on.webp")
            g.reuse("lights-on.webp", "The city at night: lines lead from the plant to the districts, and the streets with power light up. Dark squares show the stars.")
        lo_keep(g, seen, "lights-on.webp", st["lit"], whole)
    if st["dark"] >= 2 and st["lit"]:
        lo_dark(g, seen, st)
    blown = board.locator(".kit-plate.lo-dark")
    if blown.count() and st["lines"] >= 6 and not seen.get("fuse"):
        b = blown.first.bounding_box()
        lo_keep(g, seen, "fuse", 1, lambda: g.shot("fuse", "A blown fuse: this player can't lay lines until somebody repairs it.", clip=lo_close_up(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2), kind="window"))


def lo_turn(g, seen, ph, klaus):
    """One turn of a person: the pictures due now, then the best move for the city."""
    board = g.board
    time.sleep(1.6)  # the last move's lights
    st = board.evaluate(LO_STATE)
    lo_look(g, seen, st)
    if not seen.get("starview") and st["lines"] >= 12:
        lo_starview(g, seen)
    hand = lo_hand(ph)
    blown = ph.locator(".lod-card.off").count() > 0
    best = None if blown else board.evaluate(LO_BEST, {"hand": hand, "mask": st["mask"], "faulty": st["faulty"]})
    if "cut" in hand and st["cut"] and st["cut"][0] >= 3 and st["lines"] >= 9 and seen.get("cut", 0) < 3:
        lo_put(ph, hand.index("cut"), st["cut"][1])
        lo_confirm(ph)
        # The next player may mend it at once: taken as soon as the last square is dark.
        for _ in range(40):
            now = board.evaluate(LO_STATE)
            if now["dark"] >= 2:
                time.sleep(0.4 + 0.12 * now["dark"])
                return lo_dark(g, seen, now)
            time.sleep(0.1)
        return
    if blown and "fix" in hand or not klaus and "blow" in hand and st["lines"] >= 6 and not seen.get("fuse"):
        ph.locator(".lod-card").nth(hand.index("fix" if blown else "blow")).click()
        ph.locator(".lod-people [data-seat]:not([disabled])").filter(has_text=re.compile("you") if blown else None).first.click()
        ph.wait_for_selector(".lod.onboard", timeout=5000)
        time.sleep(1.2)
        return lo_confirm(ph)
    if best and best["v"] > 0:
        if klaus and not seen.get("phone") and st["lines"] >= 8:
            ph.locator(".lod-card").nth(best["i"]).click()
            time.sleep(0.5)
            g.shot("phone", "Your phone: your secret role and favourite district, a small map with the squares where the card fits, and your cards.", ph, "phone")
            g.landing("lights-on-phone.webp", ph, "phone")
            seen["phone"] = True
            ph.locator(".lod-card").nth(best["i"]).click()  # (a second tap turns it; the sling takes it as it is)
        if klaus and not seen.get("flung") and st["lines"] >= 6:
            lo_sling(g, ph, best)
            g.shot("flung", "A card flung from the phone: drag it to a framed square and it snaps in. Tap to turn it, then Lay it.")
            seen["flung"] = True
            board.locator(".lo-tools [data-do=ok]").click()
            return
        lo_put(ph, best["i"], best["cell"], best["rot"])
        return lo_confirm(ph)
    lo_toss(ph, hand)


def lo_round(g, seen, deadline=600):
    """A round to its end: Klaus and Emma play for the city, whatever their roles; the AI players as they like."""
    end = time.time() + deadline
    while time.time() < end and not lo_over(g.board):
        for k, ph in enumerate(g.phones):
            if not lo_on(ph):
                continue
            hand = ph.locator(".lod-card").evaluate_all("(l) => l.map((e) => e.dataset.sling).join()")
            try:
                if ph.locator(".lod.onboard").count():
                    ph.locator(".lod-act [data-do=back]").click()
                    time.sleep(1)
                lo_turn(g, seen, ph, k == 0)
            except Exception as e:  # the view moved on under a tap, or a line was taken: look again
                if "Timeout" not in type(e).__name__ and "detached" not in str(e):
                    raise
                continue
            t = time.time() + 8
            while time.time() < t and lo_on(ph) and ph.locator(".lod-card").evaluate_all("(l) => l.map((e) => e.dataset.sling).join()") == hand:
                time.sleep(0.15)
        time.sleep(0.2)
    g.board.wait_for_selector(".lo-result:not([hidden])", timeout=20000)


def lights_on(g):
    # Six players over two rounds: Klaus and Emma by phone, four AI players. What a deal brings can't be chosen, so the
    # pictures are taken when their moment comes, always while the table waits for Klaus or Emma, and another game is
    # played (three at most) when one is still missing. The parts found by their selectors only since the game's third
    # round (E-214) are left out on an older version: who begins, and the winner.
    manifest = json.load(open(os.path.join(SOURCES["lights-on"], "manifest.json")))
    rounds = next(s for s in manifest["settings"] if s["key"] == "rounds")
    settings = {"rounds": "2" if rounds["type"] == "enum" else 2, "skyPlace": "manual", "skyLat": 51.5, "skyLon": 0}
    seen, want = {}, {"lights-on.webp", "phone", "flung", "cut", "fuse", "starview", "results"}
    for attempt in range(3):
        g.new_board(LO_CLOCK)
        g.board.add_style_tag(content=LO_STILL)
        # (The table names its AI players itself: again until none is called Klaus or Emma too.)
        for _ in range(8):
            g.setup(6, ["Klaus", "Emma"], 4, settings)
            if len({p["name"].split()[0] for p in a("GET", "/state")["players"]}) == 6:
                break
        board, ph = g.board, g.phones[0]
        g.start(0)
        ph.wait_for_selector(".lod-card", timeout=20000)
        board.wait_for_selector(".lo-root .kit-plate", timeout=20000)
        time.sleep(1.5)
        if not seen.get("portraits"):
            ph.locator(".lod-me").click()
            ph.wait_for_selector(".lod-faces:not([hidden]) [data-face]", timeout=5000)
            time.sleep(0.6)
            g.shot("portraits", "Sixteen portraits: choose yours on the phone. It stands beside your name on the board and says nothing about your role.", ph, "phone")
            ph.locator(".lod-faces [data-face=done]").click()
            seen["portraits"] = True
        begin = board.locator(".lo-begin:not([hidden])")
        if begin.count():
            if not seen.get("begin"):
                g.shot("begin", "Who begins? Tap a player's box, or press Start and a light runs round the table to pick somebody.")
                seen["begin"] = True
            begin.get_by_role("button", name="Start").click()
        for r in (1, 2):
            lo_round(g, seen)
            time.sleep(4.5)  # the city lights up, or the sky takes over
            text = board.inner_text(".lo-result")
            crew, stars = "Lights on!" in text, board.locator(".lo-result li.stars").count()
            lo_keep(g, seen, "results", 1 + 2 * crew + bool(stars), lambda: g.shot("results", "The end of a round: who was crew and who a stargazer, their favourite districts, and the points."))
            if r == 1:
                board.locator(".lo-result [data-next]").click()
                board.wait_for_selector(".lo-result", state="hidden", timeout=15000)
        win = board.locator(".lo-result [data-win]")
        if win.count():
            win.click()
            board.wait_for_selector(".lo-win:not([hidden])", timeout=8000)
            time.sleep(1.8)
            lo_keep(g, seen, "winner", 1 + (" share the win" not in board.inner_text(".lo-win")), lambda: g.shot("winner", "After the last round: the winner, everybody's points, and how often each was crew or stargazer."))
        if want <= seen.keys() and seen["results"] >= 3:
            break
    order = ["lights-on.webp", "phone", "begin", "flung", "cut", "fuse", "starview", "star", "portraits", "results", "winner"]
    g.list.sort(key=lambda s: order.index(s.get("name", s.get("reuse"))))


# ---------- Orbit Burn (extra-games E-230 on) ----------

def ob_say(ph):
    return ph.locator(".obd-say").inner_text(timeout=2000) if ph.locator(".obd-say").count() else ""


def ob_act(ph, armed):
    """One step for the person on this phone, if the table waits for them: a space for the ship, or a card (with the
    modifier as soon as it can be used, when `armed`)."""
    if ph.locator(".obd-map .ob-target path").count():
        b = ph.locator(".obd-map .ob-target path").last.bounding_box()
        ph.mouse.click(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
        time.sleep(0.4)
        return
    cards = ph.locator(".obd-card[data-sling]:not(.off)")
    if not ob_say(ph).startswith(("Choose", "You lead", "You co-lead", "You were blocked")) or not cards.count():
        return
    if ph.locator("[data-keep]:visible").count():
        ph.locator("[data-keep]").click()
    if armed and ph.locator("[data-arm]:not(.on)").count():
        ph.locator("[data-arm]").click()
    if not ph.locator("[data-fly]").count():
        cards.last.click()
    ph.locator("[data-fly]").click(timeout=3000)
    time.sleep(0.4)


def ob_ready(g, about=False):
    """Ships chosen and modifiers kept on every phone, up to the first choice of a card."""
    for k, ph in enumerate(g.phones):
        ph.wait_for_selector(".obd-hangar:not([hidden]) [data-ship] img[src^=data]", timeout=30000)
        ph.locator("[data-ship]").nth(2 + 4 * k).click()
        time.sleep(0.6)
        if about and k == 0:
            g.shot("hangar", "Choose your ship on the phone. All ten fly alike; the phone remembers yours.", ph, "phone")
        ph.locator("[data-ship=done]").click()
    for k, ph in enumerate(g.phones):
        ph.wait_for_selector(".obd-fit:not([hidden]) [data-fit]", timeout=30000)
        if about and k == 0:
            ph.locator(".obd-one").click()
            ph.wait_for_selector(".obd-about:not([hidden]) p")
            time.sleep(0.6)
            g.shot("about", "Your modifier, one trick for the race. Tap its picture and the phone explains it.", ph, "phone")
            ph.locator(".obd-about .fly").click()
        ph.locator("[data-fit=keep]").click()


def orbit_burn(g):
    # Klaus and Emma by phone with two AI players, three races of two laps; then eight ships on the largest track.
    # The pictures are taken when their moment comes.
    settings = {"map": "broken-moon", "laps": "2", "races": "3"}
    g.setup(4, ["Klaus", "Emma"], 2, settings)
    board, seen = g.board, set()
    g.start(0)
    ob_ready(g, about=True)
    wait(lambda: ob_say(g.phones[0]).startswith(("Choose", "You")), 30, "the first round")
    time.sleep(1.5)
    g.shot("start", "On the grid: the board lists the starting conditions, and who gets a push at the start.")
    end = time.time() + 900
    while time.time() < end and phase() == "active":
        try:
            laps = board.locator(".ob-facts").inner_text(timeout=2000)
            rnd = int((re.search(r"Round\s*(\d+)", laps) or [0, 0])[1])
            note = board.locator(".ob-notice:not([hidden])")
            if note.count():
                if "notice" not in seen and "Early" not in note.inner_text():
                    time.sleep(0.8)
                    g.shot("notice", "Somebody plays a modifier: the board shows its card and what it does.")
                    seen.add("notice")
                note.click(timeout=2000)
            if "phone" not in seen and rnd >= 4 and ob_say(g.phones[0]).startswith("Choose"):
                g.phones[0].locator(".obd-card[data-sling]:not(.off)").last.click()
                time.sleep(0.8)
                g.landing("orbit-burn-phone.webp", g.phones[0], "phone")
                g.reuse("orbit-burn-phone.webp", "Your phone: your part of the track, your modifier, and three movement cards. Pick one in secret and fly.", "phone")
                seen.add("phone")
            if "orbit-burn.webp" not in seen and rnd >= 6 and "plays" in board.locator(".ob-say").inner_text(timeout=2000) and not note.count():
                g.landing("orbit-burn.webp")
                g.reuse("orbit-burn.webp", "The race around a broken moon: the cards are shown on the players' boxes, and the ships move one after another, the leader first.")
                seen.add("orbit-burn.webp")
            if "target" not in seen and board.locator(".ob-targets .ob-target:not(.still)").count() > 1:
                time.sleep(0.5)
                g.shot("target", "More than one way to go: the spaces light up, and you drag your ship to one of them.")
                seen.add("target")
            if board.locator("[data-next]").count():
                board.locator("[data-next]").click(timeout=2000)  # the next race, with new modifiers
            for ph in g.phones:
                if ph.locator(".obd-fit:not([hidden]) [data-fit=keep]").count():
                    ph.locator("[data-fit=keep]").click(timeout=2000)
                ob_act(ph, armed=rnd >= 3)
            time.sleep(0.15)
        except Exception as e:
            print("   (once more)", repr(e)[:120])
            time.sleep(0.4)
    g.finish(60)
    board.wait_for_selector(".ob-win:not([hidden])", timeout=30000)
    time.sleep(3)
    g.shot("winner", "After the last race: whoever won flies through the finish gate, beside everybody's points race by race.")
    board.locator(".ob-win").click()
    g.stats("results", "Awards and Results after three races, in the game's own look.")
    g.setup(8, ["Klaus"], 7, {"map": "grave-of-titans", "laps": "2", "races": "1"})
    g.start(0)
    ob_ready(g)
    end = time.time() + 120
    while time.time() < end and "Round" in board.locator(".ob-facts").inner_text() and int(re.search(r"Round\s*(\d+)", board.locator(".ob-facts").inner_text())[1]) < 4:
        try:
            ob_act(g.phones[0], armed=False)
        except Exception:
            pass
        time.sleep(0.2)
    time.sleep(1)
    g.shot("eight", "Eight ships on Grave of Titans, the largest of the three tracks: it gets crowded.")
    order = ["orbit-burn.webp", "orbit-burn-phone.webp", "hangar", "start", "target", "notice", "about", "eight", "winner", "results"]
    g.list.sort(key=lambda s: order.index(s.get("name", s.get("reuse"))))


def casino(g):
    """Two evenings: in velvet with two people and six AI players, to the end; then a look at the silver screen."""
    b = g.board
    sign = lambda text, secs=20: b.locator(".cs-sign.near", has_text=text).wait_for(timeout=secs * 1000)
    chip = lambda name, v: b.locator(f".cs-tray[data-seat='{seat(name)}'] [data-v='{v}']")
    seat = lambda name: next(p["seat"] for p in a("GET", "/state")["players"] if p["name"] == name)

    def mid(e):
        """The middle of an element; the board may be drawing it anew just now."""
        for _ in range(20):
            r = e.bounding_box()
            if r:
                return r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
            time.sleep(0.1)
        raise AssertionError(f"not there: {e}")

    def tap(ph, to):
        """A tap on the phone's cloth; its fields lie under the chips."""
        ph.locator(f".cd-cloth [{to}]").scroll_into_view_if_needed()
        ph.mouse.click(*mid(ph.locator(f".cd-cloth [{to}]")))
        time.sleep(0.5)

    def drag(name, v, to, let_go=True):
        x, y = mid(chip(name, v))
        tx, ty = mid(b.locator(f".cs-cell[{to}]"))
        b.mouse.move(x, y)
        b.mouse.down()
        b.mouse.move(tx, ty, steps=14)
        if let_go:
            b.mouse.up()
            time.sleep(0.8)

    settings = {"rounds": 6, "resultSeconds": 0}
    g.setup(8, ["Klaus", "Emma"], 6, settings, dialog="Casino's settings window: the look, spins, points, the largest bet, times, and how new AI players bet.")
    g.shot("lobby", "Up next: eight at the table, Klaus and Emma by phone and six AI players.")
    g.start(3)
    klaus, emma = g.phones
    for to, v in (("data-s=red", 100), ("data-n='17'", 50), ("data-s=dozen2", 50)):
        drag("Klaus", v, to)
    g.shot("ask", "Chips moved on the board ask their player's phone: yes or no? So nobody bets for somebody else.", klaus, "phone")
    klaus.click(".cd-ask [data-yes=yes]:not([data-ask])")
    emma.click(".cd-chips [data-v='50']")
    for box in ("data-n='8'", "data-n='22'"):
        tap(emma, box)
    time.sleep(9)  # the AI players put down their chips
    drag("Emma", 100, "data-s=even", let_go=False)
    time.sleep(0.4)
    g.landing("casino.webp")
    g.reuse("casino.webp", "Place your bets: everybody at once, by dragging chips onto the cloth. The numbers a chip is for light up.")
    b.mouse.up()
    time.sleep(0.5)
    emma.click(".cd-ask [data-yes=yes][data-ask]")
    time.sleep(1)
    g.landing("casino-phone.webp", klaus, "phone")
    g.reuse("casino-phone.webp", "Betting on the phone: choose a chip, tap the cloth. The dots are the others' bets, and Spin sets the ball going.", "phone")
    for n in range(6):
        b.locator(".cs-hub [data-do=spin]").click()
        sign("No more bets")
        if n == 0:
            time.sleep(2.2)
            g.shot("ball", "No more bets: the ball leaves the rim and finds its way past the stops.")
        if n == 5:
            break
        b.locator(".cs-bill.out").wait_for(timeout=40000)
        time.sleep(1.2)
        if n == 1:
            won = b.locator(".cs-chips .past.won").first
            x, y = mid(won if won.count() else b.locator(".cs-chips .past").first)
            b.mouse.click(x, y)
            time.sleep(1)
            g.shot("back", "After the spin the cloth looks back: what everybody won or lost, and who had bet on a field.")
            b.mouse.click(520, 1010)
        b.locator(".cs-bill [data-slip=close]").click()
        klaus.locator("[data-do=again]").wait_for()
        time.sleep(1)
        tap(klaus, ('data-s=black', 'data-s=red', 'data-s=odd', 'data-s=red')[n % 4])
        tap(emma, f"data-n='{(8, 22, 5, 30, 11)[n]}'")
        time.sleep(10)
        if n == 3:
            klaus.evaluate("scrollTo(0, document.querySelector('.graph').getBoundingClientRect().top + scrollY - 330)")
            time.sleep(0.6)
            g.shot("evening", "Further down on the phone: what the wheel did, everybody's points after each spin, and who won what.", klaus, "phone")
            klaus.evaluate("scrollTo(0, 0)")
    b.locator(".cs-final.out").wait_for(timeout=50000)
    time.sleep(7)
    b.locator(".cs-final [data-key=all]").click()
    time.sleep(0.8)
    g.shot("end", "The end of the evening: the winner, and everybody's points spin by spin.")
    g.finish(40)
    g.stats("results", "Awards and Results: from Jackpot to Wallflower, whoever stood out gets one.")
    # The other look.
    g.setup(8, ["Klaus"], 7, {**settings, "look": "silver", "rounds": 2})
    g.start(16)
    for to, v in (("data-s=black", 100), ("data-n='23'", 10)):
        drag("Klaus", v, to)
    b.mouse.move(960, 1070)
    b.locator(".cs-hub [data-do=spin]").click()
    time.sleep(4)
    g.shot("silver", "Silver screen, the other look: a night club in a film of the 1940s, where only the chips are in colour.")
    order = ["casino.webp", "casino-phone.webp", "ball", "back", "silver", "ask", "evening", "end", "results", "lobby", "settings"]
    g.list.sort(key=lambda s: order.index(s.get("name", s.get("reuse"))))


RECIPES = {"holdem": holdem, "roulette": roulette, "pachisi": pachisi, "freecell": freecell, "four-in-a-row": four_in_a_row, "coin-flip": coin_flip,
           "backgammon": backgammon, "liars-dice": liars_dice, "chess": chess, "mexican-train": mexican_train,
           "last-card": last_card, "skat": skat, "copper-pipes": copper_pipes, "nebula-express": nebula_express, "mahjong": mahjong, "lights-on": lights_on, "orbit-burn": orbit_burn, "casino": casino, "fm1-synth": fm1_synth, "ge150-pro": ge150_pro}


def save(g):
    """The PNGs as WebP in apps/cloud/public/site/games/<id>/, and the list in shots.json."""
    dest = os.path.join(SITE, "games", g.id)
    kept = {f"{s['name']}.webp" for s in g.list if s.get("kept")}
    os.makedirs(dest, exist_ok=True)
    for f in set(os.listdir(dest)) - kept:
        os.remove(os.path.join(dest, f))
    out = []
    # The carousel opens on the picture the landing page shows for the game.
    first = [s for s in g.list if s.get("reuse") == f"{g.id}.webp"]
    for s in first + [s for s in g.list if s not in first]:
        if "reuse" in s:
            src = f"/site/{s['reuse']}"
        elif s.get("kept"):
            src = f"/site/games/{g.id}/{s['name']}.webp"
        else:
            im = Image.open(os.path.join(g.dir, f"{s['name']}.png")).convert("RGB")
            im.thumbnail((500, 1100) if s["kind"] == "phone" else (1600, 900))
            im.save(os.path.join(dest, f"{s['name']}.webp"), "WEBP", quality=78, method=6)
            src = f"/site/games/{g.id}/{s['name']}.webp"
        w, h = Image.open(os.path.join(SITE, src[len("/site/"):])).size
        out.append({"src": src, "width": w, "height": h, "kind": s["kind"], "caption": s["caption"]})
    return out


proc = start_table(PORT, TABLE_KEY="k", PUBLIC_URL="http://192.168.1.20:8080", AI_DELAY_MS="300", GAMES_DIR=GAMES, TABLE_NAME="Game Table",
                   SHOW_TEST_GAMES="1")  # (Lights On is a hidden test game until its launch; only public games are linked here)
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
                json.dump({k: shots[k] for k in [*(k for k in RECIPES if k in shots), *(k for k in shots if k not in RECIPES)]}, f, indent=1, ensure_ascii=False)
                f.write("\n")
            print("saved", gid, len(shots[gid]))
        browser.close()
finally:
    proc.terminate()
    shutil.rmtree(GAMES, ignore_errors=True)
print(f"pictures in {OUT}, saved under {SITE}/games/")
