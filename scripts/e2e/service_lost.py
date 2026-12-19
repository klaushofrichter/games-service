"""Browser check of a running game when the table loses the game service (D-431).
  python3 scripts/e2e/service_lost.py out/

A cloud service (port 8211) and a Table Host connected to it (8212). Ann joins with her phone on the table's network,
an AI player sits down, and Coin Flip starts. Then the service stops: the game goes on (no pause window, Ann's phone
stays in and her pick counts, the AI picks too), and the board shows its note beside the buttons on the south edge,
inside the board and clear of the gear, the turn button, the tools and the Lobby button, with the game facing south and
facing north (its words turned with the game). The game finishes without the service; the next one can be chosen and
everyone taps Ready, but Start game waits for the service (D-432), and the lobby says so. The service comes back: the
note goes, and the next game starts.
"""
import json, os, sys, tempfile, urllib.error
from playwright.sync_api import sync_playwright
from common import errors, join_phone, pair_table, start_cloud, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ADMIN = "admin-token-for-e2e-0001"
CLOUD = "http://127.0.0.1:8211"
TABLE = "http://127.0.0.1:8212"
NOTE = "No connection to the game service: phones can't join or come back from outside until it returns."
WAITS = "Needs the connection to the game service. Start game works once it returns."
cloud_env = dict(ADMIN_TOKEN=ADMIN, PUBLIC_URL=CLOUD, ICE_SERVERS="[]", DATA_DIR=tempfile.mkdtemp(prefix="e2e-cloud-"))
cloud = start_cloud(8211, **cloud_env)
host = start_table(8212, PUBLIC_URL=TABLE, TABLE_KEY="k", TABLE_NAME="Lodge", CLOUD_URL=CLOUD, CLOUD_HEARTBEAT_MS="500", AI_DELAY_MS="200")
a = table_api(TABLE)
state = lambda: a("GET", "/state")

# The note inside the board, with its words, clear of every button on the board and of the corner arrows.
FITS = """() => { const n = document.getElementById('service-note'), s = document.getElementById('surface').getBoundingClientRect();
  const r = n.getBoundingClientRect(), inside = r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1;
  const hit = [...document.querySelectorAll('#surface > button, #corners .corner')].filter((e) => { const b = e.getBoundingClientRect();
    return !e.hidden && b.width && b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom; }).map((e) => e.id || e.className);
  return { shown: !n.hidden && r.width > 0 && r.height > 0, inside, hit, text: n.textContent, transform: n.style.transform,
    taps: getComputedStyle(n).pointerEvents, oneOrTwoLines: r.height <= 80 }; }"""

try:
    pair_table(CLOUD, ADMIN, a)
    with sync_playwright() as p:
        b = p.chromium.launch()
        board = b.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(TABLE + "/board/")
        board.wait_for_selector("text=Pick a game")
        phone = b.new_page(viewport={"width": 390, "height": 844})
        watch(phone, "Ann's phone")
        join_phone(phone, "Ann", base=TABLE, key="k")
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 2, "roundSeconds": 30}})
        phone.click("#ready")
        wait(lambda: all(x["ready"] for x in state()["players"] if x["seat"] is not None), 10, "everyone ready")
        a("POST", "/game/start", {})
        phone.locator("[data-guess=heads]:not([disabled])").wait_for(timeout=20000)
        assert board.locator("#service-note").is_hidden(), "no note while the service is there"

        # ---------- the service goes: the game goes on, the board notes it ----------
        cloud.terminate()
        cloud.wait()
        wait(lambda: state()["cloud"]["status"] == "offline", 20, "the table to notice the service is gone")
        board.wait_for_selector("#service-note", state="visible", timeout=10000)
        st = state()
        assert st["phase"] == "active" and st["pause"] is None, (st["phase"], st["pause"])
        assert board.locator("#pause-layer").is_hidden(), "no pause window"
        assert phone.locator(".banner").count() == 0, "the phone shows no pause"
        phone.click("[data-guess=heads]")
        board.wait_for_selector(".cf-picks >> text=Ann · heads", timeout=20000)
        assert [x for x in state()["players"] if x["name"] == "Ann"][0]["connected"], "Ann's phone stays in"
        for edge, turn in (("south", "rotate(0deg)"), ("north", "rotate(180deg)")):
            a("POST", "/face", {"edge": edge})
            wait(lambda: board.evaluate(FITS)["transform"] == turn, 5, f"the note turned with the game facing {edge}")
            board.wait_for_timeout(500)  # the turn's transition
            f = board.evaluate(FITS)
            assert f["shown"] and f["inside"] and not f["hit"] and f["text"] == NOTE and f["taps"] == "none" and f["oneOrTwoLines"], f"the note facing {edge}: {f}"
            board.screenshot(path=os.path.join(OUT, f"service-lost-{edge}.png"))
        a("POST", "/face", {"edge": "south"})

        # ---------- the game finishes without the service; the next one waits for it (D-432) ----------
        wait(lambda: state()["phase"] == "finished" or board.locator(".cf-picks >> text=Ann · heads").count() == 0, 40, "round 2")
        if state()["phase"] != "finished":
            phone.locator("[data-guess=tails]:not([disabled])").wait_for(timeout=40000)
            phone.click("[data-guess=tails]")
        wait(lambda: state()["phase"] == "finished", 40, "the game to finish without the service")
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 1, "roundSeconds": 30}})  # Play again
        board.wait_for_selector("section.waiting")
        phone.locator("#ready").wait_for(timeout=10000)
        phone.click("#ready")
        wait(lambda: all(x["ready"] for x in state()["players"] if x["seat"] is not None), 10, "everyone ready again")
        sub = board.locator("section.waiting .sub").inner_text()
        assert sub == WAITS, f"Up next says why the game can't start: {sub!r}"
        assert board.locator("[data-start]").is_disabled(), "Start game waits for the service"
        try:
            a("POST", "/game/start", {})
            raise AssertionError("the table started a new game without the service")
        except urllib.error.HTTPError as e:
            assert e.code == 409 and json.loads(e.read())["error"] == "Coin Flip needs the connection to the game service", e.code
        board.screenshot(path=os.path.join(OUT, "service-lost-next-game.png"))
        board.click("[data-close]")
        board.wait_for_selector("text=Pick a game")
        board.wait_for_selector(".cloud >> text=No connection to the game service · new games start when it returns")
        hints = set(board.locator(".tile .hint").all_inner_texts())  # the games on the lobby's first page
        assert hints == {"Needs the connection to the game service"}, hints
        board.screenshot(path=os.path.join(OUT, "service-lost-lobby.png"))

        # ---------- the service is back: the note goes, new games start ----------
        cloud = start_cloud(8211, **cloud_env)
        wait(lambda: state()["cloud"]["status"] == "online", 20, "the table online again")
        board.wait_for_selector("#service-note", state="hidden", timeout=10000)
        board.wait_for_selector(".cloud", state="detached", timeout=10000)
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 1, "roundSeconds": 30}})
        phone.locator("#ready").wait_for(timeout=10000)
        phone.click("#ready")
        board.locator("[data-start]:not([disabled])").wait_for(timeout=10000)
        board.click("[data-start]")
        wait(lambda: state()["phase"] == "active", 10, "the next game to start with the service back")
        b.close()
    assert not errors, errors
    print("service_lost: ok")
finally:
    for proc in (cloud, host):
        proc.terminate()
