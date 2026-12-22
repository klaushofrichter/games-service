"""Browser check of setting groups (D-436), with the test games Lantern and Plain Lantern (tests/fixtures/setting-groups):
a game's settings under headings (Solo, Multiplayer, General), with a line between groups, wherever they are listed.
  python3 scripts/e2e/setting_groups.py out/

A Table Host of its own (port 8167), the board at 1920 x 1080, a phone at 390 x 844:
- The window that chooses Lantern: Rules at the top without a heading, then Solo (with its note), Multiplayer and
  General, then the window's own New AI players; the Festival heading only while its one setting applies (the little
  pagoda), with it hidden or shown as the layout changes. Each heading sits right above its group's first field.
- The board's settings: the same headings in Lantern · game settings, the first without a line above it, the others
  with one; the Festival heading only for the little pagoda.
- The phone's Rules sheet, At this table: a heading row above each group's first setting, the setting without a group
  first.
- Plain Lantern, the same settings without groups: no heading in any of the three but New AI players in the window.
Screenshots (device scale 2) of each, with groups, into OUT.
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import REPO, api, errors, join_phone, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8167
BASE = f"http://127.0.0.1:{PORT}"
KEY = "groups"


def a(method, path, body=None):
    return api(method, path, body, base=BASE, key=KEY)


def shown(page, sel):
    """The texts of the visible elements matching sel, in order."""
    return page.evaluate("(s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim())", sel)


def dialog_heads(board):
    return shown(board, ".dialog.form .fields-group > .eyebrow")


def first_field_after(board, title):
    """The name of the first field after the heading `title` in the window that chooses the game."""
    return board.evaluate("""(t) => {
      const h = [...document.querySelectorAll('.dialog.form .fields-group')].find((g) => g.querySelector('.eyebrow').textContent === t);
      let el = h.nextElementSibling;
      while (el && el.tagName !== 'LABEL') el = el.nextElementSibling;
      return el.querySelector('[name]').getAttribute('name');
    }""", title)


def gear_heads(board):
    return shown(board, ".overlay.settings .game-rules .setting-group > .eyebrow")


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE, GAMES_DIR=os.path.join(REPO, "tests", "fixtures", "setting-groups"), SHOW_TEST_GAMES="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=2)
        watch(board, "board")
        phone_ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True)
        phone = phone_ctx.new_page()
        watch(phone, "phone")
        join_phone(phone, "Ann", base=BASE, key=KEY)
        board.goto(BASE + "/board/")

        # The window that chooses the game.
        board.locator(".tile[data-game=lantern]").wait_for()
        board.click(".tile[data-game=lantern]")
        form = board.locator(".dialog.form")
        form.wait_for()
        assert dialog_heads(board) == ["Solo", "Multiplayer", "General", "New AI players"], dialog_heads(board)
        assert form.locator(".fields > :first-child").evaluate("e => e.tagName") == "LABEL", "Rules (no group) should come first, without a heading"
        assert first_field_after(board, "Solo") == "layout"
        assert first_field_after(board, "Multiplayer") == "claimSeconds"
        assert first_field_after(board, "General") == "seed"
        # A field's label is no taller than its name, field and hint: the space under it opens nothing (D-449).
        spare = board.evaluate("""() => [...document.querySelectorAll('.dialog.form .fields label:not([hidden])')].map((l) => l.getBoundingClientRect().bottom - Math.max(...[...l.children].map((c) => c.getBoundingClientRect().bottom)))""")
        assert max(spare) <= 6, f"empty space that belongs to a field: {spare}"
        assert first_field_after(board, "New AI players") == "newAi:level"
        assert "One player alone at the board." in form.locator(".fields-group[data-group=solo]").inner_text()
        # A setting that doesn't apply yet keeps its kind (D-436): a switch and a pulldown, disabled and hidden, never a
        # text box; once it applies it is the switch or pulldown at its default.
        def kind(name):
            return form.locator(f"[name={name}]").evaluate("e => [e.tagName, e.type, e.disabled, e.closest('label').hidden, e.type === 'checkbox' ? e.checked : e.value]")
        assert kind("pearl") == ["INPUT", "checkbox", True, True, True], kind("pearl")
        assert kind("festival") == ["SELECT", "select-one", True, True, "none"], kind("festival")
        board.select_option(".dialog.form select[name=layout]", "dragon")
        assert kind("pearl") == ["INPUT", "checkbox", False, False, True], kind("pearl")
        form.locator("input[name=pearl]").uncheck()
        board.select_option(".dialog.form select[name=layout]", "turtle")
        assert kind("pearl") == ["INPUT", "checkbox", True, True, True], kind("pearl")
        # A line above each heading (the look of New AI players, D-392).
        assert form.locator(".fields-group[data-group=multi]").evaluate("e => getComputedStyle(e).borderTopStyle") == "solid"
        # Festival's one setting applies only to the little pagoda: its heading follows it.
        board.select_option(".dialog.form select[name=layout]", "pagoda")
        assert dialog_heads(board) == ["Solo", "Multiplayer", "Festival", "General", "New AI players"], dialog_heads(board)
        board.select_option(".dialog.form select[name=layout]", "dragon")
        assert dialog_heads(board) == ["Solo", "Multiplayer", "General", "New AI players"], dialog_heads(board)
        assert form.locator("[name=pearl]").is_visible(), "the dragon's pearl applies to the dragon"
        board.screenshot(path=os.path.join(OUT, "setting-groups-dialog.png"))
        board.click(".dialog.form [data-x=yes]")
        wait(lambda: (a("GET", "/state").get("game") or {}).get("id") == "lantern", 5, "Lantern chosen")
        assert a("GET", "/state")["game"]["settings"]["layout"] == "dragon"

        # The board's settings.
        board.click("#settings-button")
        rules = board.locator(".overlay.settings .game-rules")
        rules.wait_for()
        assert gear_heads(board) == ["Solo", "Multiplayer", "General"], gear_heads(board)
        groups = rules.locator(".setting-group")
        assert groups.first.evaluate("e => e.classList.contains('first') || e.previousElementSibling.classList.contains('row')")
        assert rules.locator(".setting-group[data-group=solo]").evaluate("e => getComputedStyle(e).borderTopStyle") == "solid", "a line above Solo, after Rules"
        assert rules.locator(".setting-group[data-group=multi]").evaluate("e => getComputedStyle(e).borderTopStyle") == "solid"
        assert rules.locator(".setting-group[data-group=solo] .faint").inner_text() == "One player alone at the board."
        # Each heading right above its group's first row.
        nxt = rules.locator(".setting-group[data-group=multi]").evaluate("e => e.nextElementSibling.textContent")
        assert "Time to claim a discard" in nxt, nxt
        # The screenshot on a taller screen, so that the game's settings show whole above the window's Done.
        board.set_viewport_size({"width": 1920, "height": 1900})
        board.locator(".overlay.settings .panel").evaluate("p => p.querySelector('.game-rules').scrollIntoView({ block: 'center' })")
        board.locator(".overlay.settings .panel").screenshot(path=os.path.join(OUT, "setting-groups-settings.png"))
        board.set_viewport_size({"width": 1920, "height": 1080})
        # The little pagoda: Festival shows, the pearl goes.
        rules.locator("[data-setting=layout][data-value=pagoda]").click()
        wait(lambda: gear_heads(board) == ["Solo", "Multiplayer", "Festival", "General"], 5, "the Festival heading in the settings")
        board.click(".overlay.settings [data-close-overlay]")

        # The phone's Rules sheet.
        phone.locator("[data-rules]").click()
        phone.locator(".rules-modal .md h3").first.wait_for()
        heads = phone.locator(".rules-settings tr.group-head th").all_inner_texts()
        assert [h.strip().lower() for h in heads] == ["solo", "multiplayer", "festival", "general"], heads
        rows = phone.evaluate("() => [...document.querySelectorAll('.rules-settings tr')].map((r) => r.classList.contains('group-head') ? '# ' + r.textContent.trim() : r.cells[0].textContent)")
        assert rows[:3] == ["Rules", "# Solo", "Layout"], rows
        assert rows[-2:] == ["# General", "Deal number"], rows
        # Values as they read (D-436): a choice's label, On/Off for a switch, a number as it is.
        values = dict(phone.evaluate("() => [...document.querySelectorAll('.rules-settings tr:not(.group-head)')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])"))
        assert values["Rules"] == "Hong Kong" and values["Layout"] == "Little pagoda", values
        assert values["Time to claim a discard"] == "5 seconds" and values["Time per turn"] == "No limit", values
        assert values["Draw automatically"] == "Off" and values["Lantern festival tiles"] == "None", values
        assert "The dragon's pearl" not in values, f"a setting that doesn't apply (D-449): {values}"
        assert values["Deal number"].isdigit(), values
        wide = phone.evaluate("() => [...document.querySelectorAll('.rules-settings *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length")
        assert wide == 0, "the settings stick out of the phone"
        phone.screenshot(path=os.path.join(OUT, "setting-groups-phone.png"))
        phone.locator(".rules-modal .rules-close").click()
        phone.locator(".rules-modal").wait_for(state="detached")

        # A game without groups looks as before: no headings but New AI players.
        a("POST", "/game/close", {})
        wait(lambda: a("GET", "/state")["phase"] == "idle", 5, "the lobby")
        board.locator(".tile[data-game=plain-lantern]").wait_for()
        board.click(".tile[data-game=plain-lantern]")
        form.wait_for()
        assert dialog_heads(board) == ["New AI players"], dialog_heads(board)
        board.click(".dialog.form [data-x=yes]")
        wait(lambda: (a("GET", "/state").get("game") or {}).get("id") == "plain-lantern", 5, "Plain Lantern chosen")
        board.click("#settings-button")
        rules.wait_for()
        assert rules.locator(".setting-group").count() == 0
        assert rules.locator(".row").count() == 6, rules.locator(".row").count()  # the pearl and the festival don't apply
        board.click(".overlay.settings [data-close-overlay]")
        phone.locator("[data-rules]").click()
        phone.locator(".rules-modal .md h3").first.wait_for()
        assert phone.locator(".rules-settings tr.group-head").count() == 0
        assert phone.locator(".rules-settings tr").count() == 6  # only the settings that apply, as on the board (D-449)
        br.close()
finally:
    proc.terminate()

if errors:
    print("browser errors:", errors)
    sys.exit(1)
print("setting groups: OK")
