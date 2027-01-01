"""Browser check of the board's moves between the table's computer and another screen (docs/board-on-another-screen.md,
D-534, D-535): after every step somebody must have a way on. Run on demand and weekly (.github/workflows/board-moves.yml),
not with every release; board_screen.py and one_board.py stay in the release's checks.

The table's computer is Chromium at 127.0.0.1; the other screen is WebKit (the engine of an iPad's Safari) at a tablet's
size, reaching the table through a relay from 127.0.0.2 (common.device_relay), so that the table sees another device on
its network. A phone joins as a player where a scenario needs one.

Each scenario starts a table of its own:

  lobby      the board moves in the lobby, and back with "Show the board here"
  game       it moves during a game with a phone at the table: Lobby and the settings work on the screen, the phone plays on
  end        a game is played to its end on the screen; from the last picture on to the lobby (also moved after the end)
  handback   "Back to the table's computer": a waiting window takes the board by itself; with none, the screen asks first
             and says how to open the board on the computer
  closed     the screen's browser is closed without handing back: the computer's window says so and takes the board by itself
  both       both are closed: a game of AI players goes on; the board comes back on either side
  returns    the screen comes back without the link; a second screen takes the board over with the link
  restart    the table is started again while the screen has the board: one of the two shows it, the other can take it
  watcher    a watcher from afar stays, with their remote place, while the board moves; one is invited from the screen
  player     a remote player keeps seat, board and deck while the board moves, and with the board shown nowhere
  transitions  a watcher takes a seat and goes back to watching, each done on the screen and on the computer, with a
             move of the board while she plays
  windows    it moves while an exchange window holds the game, on either side: the window closes, the game goes on
  quit       "Quit the table" on the screen stops the table; the screen says that the table is gone

Known gaps (the findings of the document) are looked at too: one that is still there is listed at the end and does not
fail the run; one that is gone does, so that this file and the document are brought up to date.

  python3 scripts/e2e/board_moves.py out/                 every scenario, one after another
  python3 scripts/e2e/board_moves.py out/ game end        only these
  PORT=8700 python3 scripts/e2e/board_moves.py out/ both  on other ports (to run several side by side)
"""
import json, os, sys, tempfile, time
from playwright.sync_api import sync_playwright
from common import device_relay, errors, join_deck, open_invite, pair_table, start_cloud, start_table, table_api, table_down, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT0 = int(os.environ.get("PORT", "8600"))
KEY = "moves-e2e-key"
TABLET = {"width": 1180, "height": 820}
GAPS = []  # the document's findings that are still there: (finding, what)
_next_port = [PORT0]

# What a board page shows: the lobby, a game, a game's result, or a notice that the board is elsewhere, with its title
# and whether it offers "Show the board here".
SHOWS = """() => {
  const layer = document.querySelector('#elsewhere-layer');
  if (layer && !layer.hidden) {
    const b = layer.querySelector('[data-elsewhere=here]'), r = b?.getBoundingClientRect();
    return { what: 'notice', title: layer.querySelector('h2')?.innerText ?? '', text: layer.querySelector('p')?.innerText ?? '', wayOn: !!b && !b.disabled && r.width > 0 && !b.closest('[hidden]') };
  }
  if (document.body.classList.contains('offline')) return { what: 'offline' };
  const game = document.querySelector('#game-layer');
  if (game && !game.hidden && game.children.length) return { what: 'game' };
  if (document.querySelector('.main.finished [data-close]')) return { what: 'result' };
  if (document.querySelector('button.tile, .sc-cta, #seats .seat')) return { what: 'lobby' };
  return { what: 'nothing' };
}"""


def shows(page):
    return page.evaluate(SHOWS)


def what(page):
    return shows(page)["what"]


def has_board(page):
    return what(page) in ("lobby", "game", "result")


def gap(finding, there, text):
    """A finding of the document: `there` says that it still is. Gone, the run fails until this is brought up to date."""
    assert there, f"finding {finding} seems to be gone ({text}): bring this check and docs/board-on-another-screen.md up to date"
    if (finding, text) not in GAPS:
        GAPS.append((finding, text))


class Table:
    """A table of its own, a relay that makes the screen another device, and the browsers of one scenario."""

    def __init__(self, p, name, cloud=None, **env):
        self.p, self.name = p, name
        self.port = _next_port[0]
        _next_port[0] += 4
        self.home_url = f"http://127.0.0.1:{self.port}"
        self.screen_url = f"http://127.0.0.2:{self.port + 1}"
        self.second_url = f"http://127.0.0.3:{self.port + 2}"
        self.env = dict(TABLE_KEY=KEY, PUBLIC_URL=self.home_url, AI_DELAY_MS="300", DATA_DIR=tempfile.mkdtemp(prefix="moves-"), TABLE_QUIT="1", **env)
        if cloud:
            self.env["CLOUD_URL"] = cloud
        self.proc = start_table(self.port, **self.env)
        device_relay(self.port + 1, self.port)
        device_relay(self.port + 2, self.port, "127.0.0.3")
        self.a = table_api(self.home_url, KEY)
        self.chromium = p.chromium.launch(args=["--disable-features=WebRtcHideLocalIpsWithMdns"])
        self.webkit = p.webkit.launch()
        self.home_ctx = self.chromium.new_context(viewport={"width": 1920, "height": 1080})
        self.screen_ctx = self.webkit.new_context(viewport=TABLET, has_touch=True)
        self.pages = []
        self.refused = []  # what the table refused a screen (403)

    def home(self):
        """A board window on the table's computer."""
        page = self.home_ctx.new_page()
        watch(page, f"{self.name}: the computer")
        page.goto(self.home_url + "/board/")
        self.pages.append(page)
        return page

    def screen(self, link=True, ctx=None, base=None):
        """The board on the other screen: with the board's link, or (remembered) at the table's address."""
        page = (ctx or self.screen_ctx).new_page()
        watch(page, f"{self.name}: the screen")
        page.on("response", lambda r: r.status == 403 and self.refused.append(r.url.split("/", 3)[-1]))
        page.goto(f"{base or self.screen_url}/board/" + (f"screen?key={KEY}" if link else ""))
        self.pages.append(page)
        return page

    def phone(self, name):
        page = self.chromium.new_page(viewport={"width": 390, "height": 844})
        watch(page, f"{self.name}: {name}'s phone")
        join_deck(page, self.a("GET", "/join")["url"], name)
        return page

    def phase(self):
        return self.a("GET", "/state")["phase"]

    def coin_flip(self, phone, rounds=3, ai=1):
        """Coin Flip with a phone and AI players: the phone guesses, the AI players guess by themselves."""
        for _ in range(ai):
            self.a("POST", "/ai", {})
        self.a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": rounds, "roundSeconds": 0}})
        phone.locator("#ready").click()
        wait(lambda: all(q["ready"] for q in self.a("GET", "/state")["players"] if q["seat"] is not None), 10, "everyone ready")
        self.a("POST", "/game/start", {})
        phone.wait_for_selector("[data-guess=heads]")

    def ai_game(self):
        """A game of AI players only, which goes on by itself."""
        self.a("POST", "/developer", {"allowNoLocalPlayer": True})
        self.a("POST", "/layout", {"seats": 4})
        for _ in range(2):
            self.a("POST", "/ai", {})
        self.a("POST", "/game/select", {"gameId": "pachisi"})
        self.a("POST", "/game/start")

    def view(self):
        return json.dumps(self.a("GET", "/game/board")["view"], sort_keys=True)

    def nobody_stuck(self, where, *pages):
        """Every open board window shows the board, or says where it is and offers to show it here; one of them has it
        or can take it."""
        seen = []
        for page in pages:
            s = shows(page)
            seen.append(s)
            assert s["what"] in ("lobby", "game", "result") or (s["what"] == "notice" and s["wayOn"]), f"{self.name}, {where}: a window is stuck: {s}"
        assert sum(s["what"] in ("lobby", "game", "result") for s in seen) <= 1, f"{self.name}, {where}: the board shows twice: {seen}"
        return seen

    def shot(self, page, name):
        page.screenshot(path=os.path.join(OUT, f"board-moves-{self.name}-{name}.png"))

    def close(self):
        for b in (self.chromium, self.webkit):
            try:
                b.close()
            except Exception:
                pass
        self.proc.terminate()


def take_here(page):
    """"Show the board here" on a window that says the board is elsewhere."""
    page.locator("#elsewhere-layer [data-elsewhere=here]").click()
    wait(lambda: has_board(page), 10, "the board after Show the board here")


def hand_back(screen, nobody=None):
    """On the screen: settings, "Back to the table's computer". `nobody`: no window waits on the table's computer, so
    the screen asks first (D-538); "cancel" keeps the board, "anyway" hands it back."""
    screen.locator("#settings-button").click()
    screen.locator(".overlay.settings [data-screen-back]").click()
    if nobody:
        screen.locator(".dialog >> text=Hand the board back?").wait_for()
        screen.locator(f".dialog [data-x={'yes' if nobody == 'anyway' else 'no'}]").click()
        if nobody == "cancel":
            return
    wait(lambda: what(screen) == "notice", 10, "the screen's notice after handing back")


# ---------------------------------------------------------------------------------------------------- the scenarios
def lobby(t):
    home = t.home()
    wait(lambda: what(home) == "lobby", 15, "the lobby on the computer")
    screen = t.screen()
    wait(lambda: what(screen) == "lobby", 15, "the lobby on the screen")
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    s = t.nobody_stuck("moved in the lobby", home, screen)[0]
    assert s["title"] == "The board moved to another screen" and "127.0.0.2" in s["text"], s
    t.shot(home, "computer-notice")
    # The table works from the screen: a game is chosen there, and the lobby's window opens.
    t.a("POST", "/ai", {})
    t.a("POST", "/ai", {})
    take_here(home)
    wait(lambda: what(screen) == "notice", 10, "the screen's notice")
    s = t.nobody_stuck("taken back", home, screen)[1]
    assert s["title"] == "The board moved back to the table's computer", s
    take_here(screen)
    wait(lambda: what(home) == "notice", 10, "the computer's notice again")
    t.nobody_stuck("taken by the screen again", home, screen)


def game(t):
    home = t.home()
    ann = t.phone("Ann")
    t.coin_flip(ann, rounds=20)
    wait(lambda: what(home) == "game", 15, "the game on the computer")
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    t.nobody_stuck("moved during a game", home, screen)
    assert t.phase() == "active", "the move ended or paused the game"
    # The phone plays on, and the screen shows it.
    before = t.view()
    ann.locator("[data-guess=heads]").click()
    wait(lambda: t.view() != before, 10, "the phone's guess to count")
    # Lobby on the screen: its window, with End game and Back to game; closed again.
    screen.locator("#lobby-button").tap()
    screen.locator(".overlay [data-end]").wait_for()
    t.shot(screen, "lobby-window")
    screen.locator(".overlay [data-close-overlay]").tap()
    # The settings on the screen: back to the table's computer, never the link.
    screen.locator("#settings-button").tap()
    screen.locator(".overlay.settings [data-screen-back]").wait_for()
    assert screen.locator(".overlay.settings [data-screen]").count() == 0, "the screen offers the link for another screen"
    screen.locator(".overlay.settings [data-close-overlay]").tap()
    # End game from the screen: asked first, then the result and on to the lobby.
    screen.locator("#lobby-button").tap()
    screen.locator(".overlay [data-end]").tap()
    screen.locator(".dialog [data-x=yes]").tap()
    wait(lambda: t.phase() == "finished", 10, "the game to end")
    wait(lambda: what(screen) == "result", 10, "the result on the screen")
    screen.locator(".main.finished [data-close]").tap()
    wait(lambda: t.phase() == "idle" and what(screen) == "lobby", 10, "the lobby on the screen")
    t.nobody_stuck("ended from the screen", home, screen)


def end(t):
    # Twice: the board is on the screen when the game ends, and it moves there after the end.
    for when in ("before", "after"):
        home = t.home() if when == "before" else home
        if when == "before":
            ann = t.phone("Ann")
            screen = t.screen()
            wait(lambda: what(screen) == "lobby", 15, "the lobby on the screen")
        else:
            take_here(home)  # the computer has it again: the game ends there, then the screen takes it
            wait(lambda: what(screen) == "notice", 10, "the screen's notice")
        t.coin_flip(ann, rounds=2, ai=1 if when == "before" else 0)
        for _ in range(2):
            ann.locator("[data-guess=heads]:not([disabled])").click()
            time.sleep(0.3)
            if t.phase() == "finished":
                break
            # (a round is shown, then the next one asks)
            wait(lambda: t.phase() == "finished" or ann.locator("[data-guess=heads]:not([disabled])").count(), 20, "the next round or the end")
        wait(lambda: t.phase() == "finished", 20, "the game's end")
        if when == "after":
            time.sleep(1.5)
            take_here(screen)
        # From the game's last picture on: the corner's button (Awards & Results, or Show result), then the result
        # card, then the lobby. Whatever the screen shows at each step, a button leads on.
        def on_from_last_picture():
            s = what(screen)
            if s == "result":
                return True
            for sel in (".overlay.statistics.of-game button.primary", "#stats-button:not([hidden])", "#result-button:not([hidden])"):
                b = screen.locator(sel)
                if b.count() and b.first.is_visible() and b.first.is_enabled():
                    b.first.tap()
                    return False
            return False
        wait(on_from_last_picture, 30, f"the result card on the screen (moved {when} the end)")
        t.shot(screen, f"result-{when}")
        assert screen.locator(".main.finished [data-again]").is_visible(), "no Play again on the result card"
        screen.locator(".main.finished [data-close]").tap()
        wait(lambda: t.phase() == "idle" and what(screen) == "lobby", 10, f"the lobby on the screen (moved {when} the end)")
        t.nobody_stuck(f"after a game's end (moved {when} it)", home, screen)
        assert ann.locator("[data-guess]").count() == 0, "the phone still shows the game"


def handback(t):
    home = t.home()
    t.ai_game()
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    # A window waits on the table's computer: it takes the board by itself, nobody touches it.
    hand_back(screen)
    wait(lambda: what(home) == "game", 8, "the computer to take the board by itself")
    s = t.nobody_stuck("handed back to a waiting window", home, screen)[1]
    assert s["title"] == "The board went back to the table's computer" and "shows it again" in s["text"], s
    # No window on the table's computer: the screen asks first, and says how to open the board there (D-538).
    take_here(screen)
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    home.close()
    time.sleep(6)  # (a window that asked in the last 5 s counts as waiting)
    hand_back(screen, nobody="cancel")
    asked = screen.locator(".dialog").inner_text() if screen.locator(".dialog").count() else ""
    time.sleep(0.5)
    assert what(screen) == "game", f"Cancel handed the board back: {shows(screen)}"
    if screen.locator(".overlay.settings [data-close-overlay]").count():
        screen.locator(".overlay.settings [data-close-overlay]").click()
    time.sleep(6)  # (the question itself counted as a window waiting there)
    screen.locator("#settings-button").click()
    screen.locator(".overlay.settings [data-screen-back]").click()
    screen.locator(".dialog >> text=Hand the board back?").wait_for()
    said = screen.locator(".dialog").inner_text()
    assert f"http://localhost:{t.port + 1}/board/" in said or "localhost" in said, f"the question does not name the address on the computer: {said}"
    t.shot(screen, "hand-back-asks")
    screen.locator(".dialog [data-x=yes]").click()
    wait(lambda: what(screen) == "notice", 10, "the screen's notice after handing back anyway")
    s = t.nobody_stuck("handed back with no window on the computer", screen)[0]
    assert "No board window is open on the table's computer" in s["text"] and "localhost" in s["text"] and "start Game Table there again" in s["text"], s
    t.shot(screen, "handed-back-nobody")
    assert t.phase() == "active", "the game stopped with the board shown nowhere"
    # The board opened on the table's computer later: it shows at once.
    home = t.home()
    wait(lambda: what(home) == "game", 10, "the board opened on the computer later")
    t.nobody_stuck("the computer opened the board later", home, screen)
    # And the other way round: handed back, nobody on the computer, the screen takes it again.
    take_here(screen)
    wait(lambda: what(screen) == "game" and what(home) == "notice", 10, "the screen with the board again")


def closed(t):
    # (this table says after 3 s that a screen is gone, and takes the board back after 9: see ENV)
    home = t.home()
    t.ai_game()
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    assert shows(home)["title"] == "The board moved to another screen"
    # The screen's browser is closed without handing back: the computer's window says so, then takes the board by itself.
    screen.close()
    wait(lambda: shows(home).get("title") == "The other screen is not connected any more", 8, "the computer to say that the screen is gone")
    s = t.nobody_stuck("the screen was closed without handing back", home)[0]
    assert "comes back here by itself" in s["text"], s
    t.shot(home, "screen-gone")
    assert t.phase() == "active", "the game stopped when the screen closed"
    wait(lambda: what(home) == "game", 12, "the computer to take the board by itself")
    # The tablet wakes later: it finds the board on the computer, and can ask for it.
    screen = t.screen(link=False)
    wait(lambda: what(screen) == "notice", 10, "the returning screen's notice")
    t.nobody_stuck("the screen came back", home, screen)
    # Gone again, and somebody at the computer does not wait: "Show the board here" at once.
    take_here(screen)
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    screen.close()
    wait(lambda: shows(home).get("title") == "The other screen is not connected any more", 8, "the computer to say so again")
    take_here(home)
    # A screen that only dozed off comes back before the computer says anything: it has the board again, no notice changes.
    screen = t.screen(link=False)
    take_here(screen)
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    screen.close()
    time.sleep(1)
    screen = t.screen(link=False)
    wait(lambda: what(screen) == "game", 10, "the board on the screen that came back in time")
    time.sleep(4)
    assert shows(home)["title"] == "The board moved to another screen", shows(home)
    t.nobody_stuck("the screen dozed off and came back", home, screen)


def both(t):
    home = t.home()
    t.ai_game()
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    screen.close()
    home.close()
    time.sleep(1)
    before = t.view()
    wait(lambda: t.view() != before, 15, "the game to go on with the board shown nowhere")
    assert t.phase() == "active"
    # The board comes back on the side that opens it: first the screen (remembered, no link), then, closed again, the computer.
    screen = t.screen(link=False)
    wait(lambda: what(screen) == "game", 10, "the board on the screen that came back")
    screen.close()
    time.sleep(1)
    home = t.home()
    wait(lambda: what(home) == "game", 10, "the board on the computer that came back")
    t.nobody_stuck("both closed, then the computer", home)


def returns(t):
    home = t.home()
    screen = t.screen()
    wait(lambda: what(screen) == "lobby", 15, "the lobby on the screen")
    take_here(home)
    wait(lambda: what(screen) == "notice", 10, "the screen's notice")
    # The remembered screen opens the table's address again, without the link: asked first, since the computer has it.
    screen.close()
    screen = t.screen(link=False)
    wait(lambda: what(screen) == "notice", 10, "the returning screen's notice")
    s = t.nobody_stuck("the screen returned without the link", home, screen)[1]
    assert s["title"] == "The board is open in another window", s
    take_here(screen)
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    # A second screen opens the link: it has the board, the first says where it went.
    second_ctx = t.webkit.new_context(viewport=TABLET, has_touch=True)
    second = t.screen(ctx=second_ctx, base=t.second_url)
    wait(lambda: what(second) == "lobby", 15, "the lobby on the second screen")
    wait(lambda: what(screen) == "notice", 10, "the first screen's notice")
    seen = t.nobody_stuck("a second screen took the board", home, screen, second)
    assert seen[1]["title"] == "The board moved to another screen" and "127.0.0.3" in seen[1]["text"], seen[1]
    # The first screen does not ask what only the table's computer may ask (D-538): nothing is refused.
    time.sleep(2.5)
    assert t.refused == [], f"the table refused a screen: {t.refused}"
    # Handed back by the second screen: the computer's window, waiting all the while, takes it.
    hand_back(second)
    wait(lambda: what(home) == "lobby", 8, "the computer to take the board from the second screen")
    t.nobody_stuck("the second screen handed back", home, screen, second)


def restart(t):
    home = t.home()
    screen = t.screen()
    wait(lambda: what(screen) == "lobby", 15, "the lobby on the screen")
    wait(lambda: what(home) == "notice", 10, "the computer's notice")
    with table_down(grace=8):
        t.proc.terminate()
        t.proc.wait()
        time.sleep(1)
        t.proc = start_table(t.port, **t.env)
    # The screen comes back by itself; the computer's window waits for "Show the board here" or a hand-back.
    wait(lambda: sum(has_board(x) for x in (home, screen)) == 1, 25, "one of the two to show the board after the restart")
    time.sleep(2)
    seen = t.nobody_stuck("the table was started again", home, screen)
    print(f"  after a restart the board is on {'the screen' if has_board(screen) else 'the computer'}")
    # Finding D: a window the starter opens at a start would ask for the board too, and the first one has it.
    fresh = t.home()
    wait(lambda: what(fresh) in ("notice", "lobby"), 10, "the new window on the computer")
    s = shows(fresh)
    gap("D", True, "after a restart the screen and a new window on the computer both ask for the board; the table does not remember where it was")
    assert has_board(fresh) or s["wayOn"], f"the new window on the computer is stuck: {s}"


# The scenarios with someone remote have a game service of their own (see main): an invite brings a remote player or
# a watcher, who gets their board (and a player their deck) in the invite's page.
def places(t):
    """The table's remote places in use: remote players, watchers."""
    st = t.a("GET", "/state")
    return (st["remote"]["players"], len(st["watchers"]))


def invite(t, board, name, watcher=False):
    """An invite made on `board` (the lobby's window is open there, or the lobby shows), opened by `name` in a browser of
    their own."""
    # A game that takes players as it goes on (Coin Flip) invites a player first; watching is a choice there (D-562).
    only_watch = board.locator("button[data-invite=watch]")
    board.locator("button[data-invite]").first.wait_for()
    if watcher and only_watch.count():
        only_watch.first.click()
    else:
        board.locator("button[data-invite]:not([data-invite=watch])").first.click()
        if watcher:
            board.check(".panel.invite input[name=watch]", force=True)
            board.wait_for_selector(".panel.invite input[name=watch]:checked")
    board.locator(".invite-body .url").wait_for()
    link = board.inner_text(".invite-body .url").strip()
    page = open_invite(t.chromium.new_context(viewport={"width": 1440, "height": 900}), link, name, f"{t.name}: {name}")
    board.locator(".panel.invite").wait_for(state="detached", timeout=15000)  # (it closes when they have come)
    return page


def exchange(board, player_id, to):
    """On `board`: the lobby's window, Exchange… for a player, to a watcher ("watcher") or an AI player ("ai")."""
    if not board.locator(f".overlay [data-exchange='{player_id}']").count():
        board.locator("#lobby-button").click()
    board.locator(f".overlay [data-exchange='{player_id}']").click()
    board.locator(f".overlay.exchange [data-ex={to}]").click()
    if to == "ai":
        board.locator(".dialog-backdrop [data-x=yes]").click()
    board.locator(".overlay.exchange").wait_for(state="detached", timeout=15000)


def guesses(t, deck):
    """A guess on a phone or a remote player's deck counts at the table."""
    before = t.view()
    deck.locator("[data-guess=heads]:not([disabled])").first.click()
    wait(lambda: t.view() != before, 10, "the guess to count")


def watcher(t):
    home = t.home()
    ann = t.phone("Ann")
    t.coin_flip(ann, rounds=20)
    home.click("#lobby-button")
    wanda = invite(t, home, "Wanda", watcher=True)
    wanda.wait_for_selector("#play.watching #watch-note:not([hidden])", timeout=30000)
    wanda.frame_locator("#board").locator("#game-layer:not([hidden])").wait_for(timeout=20000)
    before = places(t)
    assert before == (0, 1), before
    home.locator(".overlay [data-close-overlay]").first.click()
    # The board moves to the screen and back: the watcher stays, their board shows the game, the places are the same.
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    screen.wait_for_selector("#watchers-button:not([hidden])")
    assert places(t) == before, f"the remote places changed with the move: {before} -> {places(t)}"
    guesses(t, ann)
    wanda.frame_locator("#board").locator("#game-layer:not([hidden])").wait_for(timeout=5000)
    hand_back(screen)
    wait(lambda: what(home) == "game", 8, "the computer to take the board")
    assert places(t) == before, f"the remote places changed with the hand-back: {before} -> {places(t)}"
    assert wanda.locator("#play.watching").count() == 1, "the watcher was sent away"
    t.nobody_stuck("moved with a watcher at the table", home, screen)
    # A second watcher is invited from the screen, which has the board again.
    take_here(screen)
    wait(lambda: what(screen) == "game", 10, "the game on the screen again")
    screen.locator("#lobby-button").tap()
    walt = invite(t, screen, "Walt", watcher=True)
    walt.wait_for_selector("#play.watching #watch-note:not([hidden])", timeout=30000)
    assert places(t) == (0, 2), places(t)
    t.nobody_stuck("a watcher invited from the screen", home, screen)


def player(t):
    home = t.home()
    ann = t.phone("Ann")
    wait(lambda: what(home) == "lobby", 15, "the lobby on the computer")
    rita = invite(t, home, "Rita")
    deck = rita.frame_locator("#deck")
    deck.locator("text=Rita").first.wait_for(timeout=30000)
    assert places(t) == (1, 0), places(t)
    t.a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 20, "roundSeconds": 0}})
    ann.locator("#ready").click()
    deck.locator("#ready").click(timeout=20000)
    wait(lambda: all(q["ready"] for q in t.a("GET", "/state")["players"] if q["seat"] is not None), 10, "everyone ready")
    t.a("POST", "/game/start", {})
    deck.locator("[data-guess=heads]").wait_for(timeout=20000)
    rita.frame_locator("#board").locator("#game-layer:not([hidden])").wait_for(timeout=20000)
    # The board moves to the screen during the game: the remote player keeps her seat, her board and her deck, and plays on.
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    assert places(t) == (1, 0), f"the remote places changed with the move: {places(t)}"
    guesses(t, deck)
    guesses(t, ann)
    wait(lambda: deck.locator("[data-guess=heads]:not([disabled])").count(), 20, "the next round on the remote player's deck")
    rita.frame_locator("#board").locator("#game-layer:not([hidden])").wait_for(timeout=5000)
    t.nobody_stuck("moved with a remote player in the game", home, screen)
    # Back to the table's computer, and both closed for a moment: she is still in her seat and plays on.
    hand_back(screen)
    wait(lambda: what(home) == "game", 8, "the computer to take the board")
    guesses(t, deck)
    guesses(t, ann)
    home.close()
    screen.close()
    time.sleep(1)
    wait(lambda: deck.locator("[data-guess=heads]:not([disabled])").count(), 20, "the next round with the board shown nowhere")
    guesses(t, deck)
    assert places(t) == (1, 0) and t.phase() == "active", (places(t), t.phase())
    home = t.home()
    wait(lambda: what(home) == "game", 10, "the board on the computer again")
    t.nobody_stuck("a remote player, the board shown nowhere for a moment", home)


def transitions(t):
    home = t.home()
    ann = t.phone("Ann")
    t.coin_flip(ann, rounds=20)
    home.click("#lobby-button")
    wanda = invite(t, home, "Wanda", watcher=True)
    wanda.wait_for_selector("#play.watching #watch-note:not([hidden])", timeout=30000)
    home.locator(".overlay [data-close-overlay]").first.click()
    seat_of = lambda name: next((q for q in t.a("GET", "/state")["players"] if q["name"] == name), {}).get("seat")
    ai = next(q for q in t.a("GET", "/state")["players"] if q["kind"] == "ai")
    deck = wanda.frame_locator("#deck")

    def plays():
        wanda.wait_for_selector("#play:not(.watching)", timeout=20000)
        deck.locator("[data-guess=heads]").wait_for(timeout=20000)
        assert seat_of("Wanda") == ai["seat"] and places(t) == (1, 0), (seat_of("Wanda"), places(t))

    def watches():
        wanda.wait_for_selector("#play.watching #watch-note:not([hidden])", timeout=20000)
        assert seat_of("Wanda") is None and places(t) == (0, 1), (seat_of("Wanda"), places(t))
        wanda.frame_locator("#board").locator("#game-layer:not([hidden])").wait_for(timeout=10000)

    def both_guess():
        """She plays on: within some rounds a guess from her deck counts. Ann guesses whenever the round waits for her
        (the seat's AI player may have guessed for this round already)."""
        def hers():
            before = t.view()
            try:
                deck.locator("[data-guess=heads]:not([disabled])").first.click(timeout=1500)
                wait(lambda: t.view() != before, 5, "her guess to count")
                return True
            except Exception:
                try:
                    ann.locator("[data-guess=heads]:not([disabled])").first.click(timeout=1000)
                except Exception:
                    pass
                return False
        wait(hers, 40, "a guess from the new player's deck to count")

    # On the screen: the watcher takes the AI player's seat, and plays from her page.
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    exchange(screen, ai["id"], "watcher")
    plays()
    t.shot(screen, "watcher-plays")
    if screen.locator(".overlay [data-close-overlay]").count():
        screen.locator(".overlay [data-close-overlay]").first.tap()
    # The board goes back to the computer while she plays: she keeps the seat and plays on.
    hand_back(screen)
    wait(lambda: what(home) == "game", 8, "the computer to take the board")
    plays()
    both_guess()
    # On the computer: her seat goes to an AI player, and she watches again.
    exchange(home, next(q for q in t.a("GET", "/state")["players"] if q["name"] == "Wanda")["id"], "ai")
    watches()
    if home.locator(".overlay [data-close-overlay]").count():
        home.locator(".overlay [data-close-overlay]").first.click()
    # The other way round: she takes the seat on the computer, the board moves, and she goes back to watching on the screen.
    ai = next(q for q in t.a("GET", "/state")["players"] if q["kind"] == "ai")
    exchange(home, ai["id"], "watcher")
    plays()
    if home.locator(".overlay [data-close-overlay]").count():
        home.locator(".overlay [data-close-overlay]").first.click()
    take_here(screen)
    wait(lambda: what(screen) == "game" and what(home) == "notice", 10, "the game on the screen again")
    plays()
    both_guess()
    exchange(screen, next(q for q in t.a("GET", "/state")["players"] if q["name"] == "Wanda")["id"], "ai")
    watches()
    assert t.phase() == "active", "the game stopped with the exchanges"
    t.nobody_stuck("a watcher became a player and a watcher again, on both sides", home, screen)


def windows(t):
    home = t.home()
    ann = t.phone("Ann")
    t.coin_flip(ann, rounds=20)
    wait(lambda: what(home) == "game", 15, "the game on the computer")
    # An exchange window open on the computer holds the game (D-352); the screen takes the board: the window closes
    # there and the game holds no more (D-357).
    ai = next(q for q in t.a("GET", "/state")["players"] if q["kind"] == "ai")
    home.click("#lobby-button")
    home.click(f".overlay [data-exchange='{ai['id']}']")
    home.wait_for_selector(".overlay.exchange")
    wait(lambda: (t.a("GET", "/state").get("pause") or {}).get("reason") == "exchange", 10, "the exchange hold")
    screen = t.screen()
    wait(lambda: what(screen) == "game", 15, "the game on the screen")
    wait(lambda: t.phase() == "active", 10, "the game to go on once the board moved")
    assert home.locator(".overlay.exchange").count() == 0, "the computer's window kept its exchange window"
    t.nobody_stuck("moved with an exchange window open", home, screen)
    # The same from the screen: its exchange window holds the game, the computer takes the board, the game goes on.
    screen.locator("#lobby-button").tap()
    screen.locator(f".overlay [data-exchange='{ai['id']}']").tap()
    screen.locator(".overlay.exchange").wait_for()
    wait(lambda: (t.a("GET", "/state").get("pause") or {}).get("reason") == "exchange", 10, "the screen's exchange hold")
    t.shot(screen, "exchange")
    take_here(home)
    wait(lambda: what(screen) == "notice", 10, "the screen's notice")
    wait(lambda: t.phase() == "active", 10, "the game to go on once the computer took the board")
    assert screen.locator(".overlay.exchange").count() == 0, "the screen kept its exchange window"
    t.nobody_stuck("taken while the screen had an exchange window open", home, screen)
    # And an exchange window open on the screen when its browser is closed: the game does not stay held.
    take_here(screen)
    wait(lambda: what(screen) == "game", 10, "the game on the screen again")
    if not screen.locator(".overlay [data-end]").count():  # (the lobby's window may have stayed open under the notice)
        screen.locator("#lobby-button").tap()
    screen.locator(f".overlay [data-exchange='{ai['id']}']").tap()
    wait(lambda: (t.a("GET", "/state").get("pause") or {}).get("reason") == "exchange", 10, "the screen's exchange hold")
    screen.close()
    wait(lambda: t.phase() == "active", 15, "the game to go on after the screen with an exchange window closed")
    take_here(home)
    t.nobody_stuck("the screen closed with an exchange window open", home)


def quit(t):
    home = t.home()
    screen = t.screen()
    wait(lambda: what(screen) == "lobby", 15, "the lobby on the screen")
    with table_down(grace=5):
        screen.locator("#tools-button").tap()
        screen.locator("[data-adv=quit]").tap()
        assert "the table's computer" in screen.locator(".dialog").inner_text(), "Quit on the screen does not say where the table stops"
        screen.locator(".dialog [data-x=yes]").tap()
        t.proc.wait(timeout=15)
        # Both say that the table is gone, not a board that looks alive.
        wait(lambda: screen.evaluate("document.body.classList.contains('offline')"), 10, "the screen to notice that the table is gone")
        t.shot(screen, "table-gone")


# What a scenario's table is started with: `closed` does not wait 30 s and 2 minutes for a screen that is gone.
ENV = {"closed": {"SCREEN_GONE_SAY_S": "3", "SCREEN_GONE_TAKE_S": "9"}}
SCENARIOS = {f.__name__: f for f in (lobby, game, end, handback, closed, both, returns, restart, watcher, player, transitions, windows, quit)}


def main():
    names = sys.argv[2:] or list(SCENARIOS)
    unknown = [n for n in names if n not in SCENARIOS]
    assert not unknown, f"no such scenario: {unknown}; there are {list(SCENARIOS)}"
    failed, times = [], []
    with sync_playwright() as p:
        for name in names:
            began, cloud, t = time.time(), None, None
            print(f"== {name}")
            try:
                if name in ("watcher", "player", "transitions"):
                    admin, url = "admin-token-for-e2e-0001", f"http://127.0.0.1:{_next_port[0] + 3}"
                    cloud = start_cloud(_next_port[0] + 3, ADMIN_TOKEN=admin, PUBLIC_URL=url, ICE_SERVERS="[]")
                t = Table(p, name, cloud=url if cloud else None, **ENV.get(name, {}))
                if cloud:
                    pair_table(url, admin, t.a)
                before = len(errors)
                SCENARIOS[name](t)
                assert len(errors) == before, f"browser errors: {errors[before:]}; refused: {t.refused}"
                print(f"   ok ({time.time() - began:.0f} s)")
            except Exception as e:
                failed.append(name)
                print(f"   FAILED: {type(e).__name__}: {str(e)[:1500]}")
                if t:
                    for i, page in enumerate(t.pages):
                        try:
                            page.screenshot(path=os.path.join(OUT, f"board-moves-{name}-failed-{i}.png"))
                        except Exception:
                            pass
                if os.environ.get("GITHUB_ACTIONS"):
                    print(f"::error file=scripts/e2e/board_moves.py::{name}: {type(e).__name__}: {str(e)[:900]}".replace("\n", " "))
            finally:
                if t:
                    t.close()
                if cloud:
                    cloud.terminate()
            times.append((name, time.time() - began, name not in failed))
    lines = ["| Scenario | Seconds | Result |", "| --- | --- | --- |"] + [f"| {n} | {s:.0f} | {'ok' if ok else 'FAILED'} |" for n, s, ok in times]
    lines += ["", "Known gaps still there (docs/board-on-another-screen.md):"] + ([f"- finding {f}: {text}" for f, text in GAPS] or ["- none looked at in this run"])
    print("\n" + "\n".join(lines))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as fh:
            fh.write("## The board's moves between the table's computer and another screen\n\n" + "\n".join(lines) + "\n")
    if failed:
        sys.exit(1)
    print(f"ok: nobody got stuck in {len(times)} scenario(s)")


if __name__ == "__main__":
    main()
