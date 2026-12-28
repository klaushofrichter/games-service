"""Browser check: how each AI player plays, in the board's settings window (D-226).
  python3 scripts/e2e/ai_style.py out/

A Table Host of its own (port 8139). Ann and two AI players choose Roulette. Settings › Players shows each AI
player's style beside its name ("Play style: conservative"), not Ann's. During the game a tap on an AI player's style opens
"How this AI player plays from its next move on"; picking "aggressive" and Save changes it for the running game, and
the row says so. Nothing in the players' rows overlaps. Then a second table (port 8140) with the Duel test game, whose
AI options have long labels like Chess's: the rows keep their colours on one line and stay low.
In the lobby each AI player's seat plate shows its style after "Ready", on the same line and inside the plate (D-234);
Ann's plate shows none.
New AI players (D-392): the window that chooses Coin Flip (no AI options) has no group "New AI players"; the one that
chooses Duel has it, with Random first for each choice. Engine Random and Strength 2000 there: the AI player at the
table follows, a new one starts with them (a different engine), both show it beside their names in Settings; one changed
by hand there keeps its strength when the window chooses Duel again with 1200 and the other follows.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import api, errors, join_deck, pick_game, players, REPO, start_game, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
BASE = "http://127.0.0.1:8139"
KEY = "aisk"


a = table_api(BASE, KEY)


ROWS_CLEAR = """() => {
  const out = [];
  for (const row of document.querySelectorAll('.overlay.settings .player-colors .row')) {
    const tops = new Set([...row.querySelectorAll('.swatch')].map((e) => Math.round(e.getBoundingClientRect().top)));
    if (tops.size > 1) out.push(`${row.textContent.trim().slice(0, 30)}: colours on ${tops.size} lines`);
    if (row.getBoundingClientRect().height > 90) out.push(`${row.textContent.trim().slice(0, 30)}: ${Math.round(row.getBoundingClientRect().height)}px high`);
    const parts = [...row.querySelectorAll('.pname, .ai-style, .swatches')].map((e) => e.getBoundingClientRect());
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const [p, q] = [parts[i], parts[j]];
      if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(row.textContent.trim().slice(0, 30));
    }
  }
  return out;
}"""

# Every taken seat plate: its status text, the AI style shown after it, whether that is on the status's line and
# inside the plate.
PLATES = """() => [...document.querySelectorAll('.seat.taken')].map((seat) => {
  // Layout offsets, not screen rectangles: the plates are turned toward their edges.
  const st = seat.querySelector('.status'), dot = st.querySelector('.dot'), plays = st.querySelector('.ai-plays');
  const mid = (e) => e.offsetTop + e.offsetHeight / 2;
  return { status: st.textContent.trim(), plays: plays ? plays.textContent : null, title: plays ? seat.title : null,
    oneLine: !!(plays && Math.abs(mid(plays) - mid(dot)) < 4),
    inside: !!(plays && plays.offsetLeft + plays.offsetWidth <= seat.clientWidth) };
})"""

proc = start_table(8139, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch(**({"executable_path": os.environ["PW_CHROMIUM"]} if os.environ.get("PW_CHROMIUM") else {}))
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        board.goto(BASE + "/board/")
        ann = br.new_page(viewport={"width": 390, "height": 844})
        watch(ann, "Ann")
        join_deck(ann, a("GET", "/join")["url"], "Ann")
        # A game without AI options: its window has no group for new AI players (D-392).
        board.wait_for_selector("button.tile")
        pick_game(board, "coin-flip")
        board.wait_for_selector(".dialog.form")
        assert board.locator(".dialog.form .fields-group").count() == 0, board.inner_text(".dialog.form")
        assert board.locator(".dialog.form select[name^='newAi:']").count() == 0
        board.click(".dialog.form [data-x=no]")
        a("POST", "/game/select", {"gameId": "roulette"})
        for _ in range(2):
            a("POST", "/ai", {})
        ais = [pl for pl in players(a).values() if pl["kind"] == "ai"]

        # Before the game: each AI player's style beside its name, not Ann's.
        board.click("#settings-button")
        board.wait_for_selector(".overlay.settings .ai-style")
        # The window names the game it is about (D-504).
        game = a("GET", "/state")["game"]["name"]
        assert board.inner_text(".overlay.settings h2") == f"{game}: Settings", board.inner_text(".overlay.settings h2")
        styles = board.locator(".overlay.settings .ai-style")
        assert styles.count() == 2, f"{styles.count()} styles shown for 2 AI players"
        for k in range(2):
            assert styles.nth(k).inner_text() in ("conservative", "aggressive", "erratic"), styles.nth(k).inner_text()
            assert styles.nth(k).get_attribute("title").startswith("Play style: "), styles.nth(k).get_attribute("title")
        assert board.evaluate(ROWS_CLEAR) == [], board.evaluate(ROWS_CLEAR)
        board.click(".overlay.settings [data-close-overlay]")

        # The seat plates: "Ready · conservative" for each AI player, nothing after Ann's status.
        plates = board.evaluate(PLATES)
        board.screenshot(path=os.path.join(OUT, "ai-style-seat-plates.png"))
        assert sorted(pl["plays"] is not None for pl in plates) == [False, True, True], plates
        for pl in plates:
            if pl["plays"] is None:
                continue
            assert pl["plays"] in ("conservative", "aggressive", "erratic"), pl
            assert pl["status"].startswith("Ready"), pl
            assert pl["title"].startswith("Play style: "), pl
            assert pl["oneLine"] and pl["inside"], pl

        start_game([ann], a)
        wait(lambda: a("GET", "/state")["phase"] == "active", 10, "the game running")

        # During the game: a tap on the style changes it from the AI's next move on.
        target = ais[0]
        board.click("#settings-button")
        board.click(f".overlay.settings [data-ai-options='{target['id']}']")
        board.wait_for_selector(".dialog.form select[name=style]")
        assert "from its next move on" in board.inner_text(".dialog.form")
        board.select_option(".dialog.form select[name=style]", "aggressive")
        board.screenshot(path=os.path.join(OUT, "ai-style-form.png"))
        board.click(".dialog.form [data-x=yes]")
        wait(lambda: players(a)[target["name"]].get("aiOptions", {}).get("style") == "aggressive", 10, "the new style")
        wait(lambda: "aggressive" == board.inner_text(f".overlay.settings [data-ai-options='{target['id']}']"), 10, "the row showing it")
        assert board.evaluate(ROWS_CLEAR) == [], board.evaluate(ROWS_CLEAR)
        board.screenshot(path=os.path.join(OUT, "ai-style-settings.png"))
        board.click(".overlay.settings [data-close-overlay]")

        # Long option labels (like Chess's engine and strength): values on the row, the rows stay one line high.
        duel = start_table(8140, TABLE_KEY=KEY, PUBLIC_URL="http://127.0.0.1:8140", GAMES_DIR=os.path.join(REPO, "tests", "fixtures", "local-seat"), SHOW_TEST_GAMES="1")
        try:
            b2 = br.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=2)
            watch(b2, "duel board")
            b2.goto("http://127.0.0.1:8140/board/")
            api("POST", "/game/select", {"gameId": "duel"}, base="http://127.0.0.1:8140", key=KEY)
            api("POST", "/ai", {}, base="http://127.0.0.1:8140", key=KEY)
            b2.click("#settings-button")
            b2.wait_for_selector(".overlay.settings .ai-style")
            btn = b2.locator(".overlay.settings .ai-style").first
            assert btn.get_attribute("title").startswith("Engine (online ones fall back to the own engine): "), btn.get_attribute("title")
            assert "Strength (Elo, approximate)" not in btn.inner_text(), btn.inner_text()
            b2.click(".overlay.settings [data-close-overlay]")
            plate = [pl for pl in b2.evaluate(PLATES) if pl["plays"] is not None]
            b2.screenshot(path=os.path.join(OUT, "ai-style-seat-plate-long.png"))
            assert len(plate) == 1 and plate[0]["oneLine"] and plate[0]["inside"], plate
            assert plate[0]["title"].startswith("Engine (online ones fall back to the own engine): "), plate
            b2.click("#settings-button")
            b2.wait_for_selector(".overlay.settings .ai-style")
            clear = b2.evaluate(ROWS_CLEAR)
            assert clear == [], clear
            b2.screenshot(path=os.path.join(OUT, "ai-style-long-labels.png"))
            b2.click(".overlay.settings [data-close-overlay]")

            # New AI players (D-392): the window that chooses Duel has the group, preset to the manifest's start.
            d = lambda path, body=None: api("POST" if body is not None else "GET", path, body, base="http://127.0.0.1:8140", key=KEY)
            duel_players = lambda: {pl["name"]: pl for pl in d("/state")["players"] if pl["kind"] == "ai"}
            first = next(iter(duel_players().values()))
            b2.click("button[data-close]")  # Change game: back to the games
            b2.wait_for_selector("button.tile[data-game=duel]")
            pick_game(b2, "duel")
            b2.wait_for_selector(".dialog.form .fields-group")
            group = b2.text_content(".dialog.form .fields-group")
            assert "New AI players" in group and "changed by hand" in group, group
            eng, strength = ".dialog.form select[name='newAi:engine']", ".dialog.form select[name='newAi:strength']"
            assert b2.eval_on_selector(eng, "e => e.value") == "(random)", b2.eval_on_selector(eng, "e => e.value")
            assert b2.eval_on_selector(eng, "e => e.options[0].textContent") == "Random"
            assert b2.eval_on_selector(strength, "e => e.value") == "1600"
            b2.select_option(strength, "2000")
            b2.locator(".dialog.form .fields-group").scroll_into_view_if_needed()
            b2.locator(".dialog.form").screenshot(path=os.path.join(OUT, "ai-new-players-window.png"))
            b2.click(".dialog.form [data-x=yes]")
            wait(lambda: duel_players()[first["name"]].get("aiOptions", {}).get("strength") == "2000", 10, "the AI player at the table following")
            second = d("/ai", {})["playerId"]
            ais = duel_players()
            opts = [pl["aiOptions"] for pl in ais.values()]
            assert [o["strength"] for o in opts] == ["2000", "2000"], opts
            assert {o["engine"] for o in opts} == {"own engine", "online engine"}, opts
            b2.click("#settings-button")
            b2.wait_for_selector(f".overlay.settings [data-ai-options='{second}']")
            for pl in ais.values():
                text = b2.inner_text(f".overlay.settings [data-ai-options='{pl['id']}']")
                assert text == f"{pl['aiOptions']['engine']} · 2000", text
            b2.screenshot(path=os.path.join(OUT, "ai-new-players-settings.png"))
            # A change by hand in Settings works as before, and stays when the starting values change.
            b2.click(f".overlay.settings [data-ai-options='{second}']")
            b2.wait_for_selector(".dialog.form select[name=strength]")
            b2.select_option(".dialog.form select[name=strength]", "800")
            b2.click(".dialog.form [data-x=yes]")
            wait(lambda: b2.inner_text(f".overlay.settings [data-ai-options='{second}']").endswith("· 800"), 10, "the row showing 800")
            b2.click(".overlay.settings [data-close-overlay]")
            b2.click("button[data-close]")  # Change game: back to the games
            b2.wait_for_selector("button.tile[data-game=duel]")
            pick_game(b2, "duel")
            b2.wait_for_selector(".dialog.form .fields-group")
            assert b2.eval_on_selector(strength, "e => e.value") == "2000", "the window shows what the table kept"
            b2.select_option(strength, "1200")
            b2.click(".dialog.form [data-x=yes]")
            wait(lambda: duel_players()[first["name"]]["aiOptions"]["strength"] == "1200", 10, "the untouched AI player following")
            by_id = {pl["id"]: pl for pl in duel_players().values()}
            assert by_id[second]["aiOptions"]["strength"] == "800", by_id[second]
        finally:
            duel.terminate()
        problems = list(errors)
        assert not problems, problems
        print("ok")
finally:
    proc.terminate()
