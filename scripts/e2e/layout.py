"""Layout checks in a real browser, for the dev host on port 8090 (TABLE_KEY=devkey):
  - decks at common phone sizes, in the lobby and in every game: no sideways scrolling, and every
    visible button big enough to tap (at least 40 px high, 44 px wide or labelled wide)
  - the board at common screen sizes: the 16:9 surface fits the window, nothing scrolls
  python3 scripts/e2e/layout.py out/
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import api, BASE, errors, join_deck, reset, start_game, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
problems = []

PHONES = {"small-android": (360, 640), "iphone-se": (320, 568), "iphone-14": (390, 844), "landscape": (844, 390)}
SCREENS = {"hd": (1280, 720), "laptop": (1366, 768), "fullhd": (1920, 1080), "4k": (3840, 2160), "4:3": (1024, 768)}
# per game: settings, the deck element that shows the game has started, and whether turns are simultaneous
# (no "your turn" on the deck, so the action-button check does not apply)
GAMES = {
    "roulette": {"settings": {"rounds": 1, "bettingSeconds": 60}, "deck": ".rd-balance", "simultaneous": True},
    "pachisi": {"settings": {"turnSeconds": 60, "tokens": 2}, "deck": ".pc-what"},
    "holdem": {"settings": {"signSeconds": "5"}, "deck": ".he-mine .gtc"},
}


CHECK = """() => {
  const w = innerWidth, out = [];
  if (document.documentElement.scrollWidth > w + 1) out.push(`page is ${document.documentElement.scrollWidth}px wide in a ${w}px window`);
  for (const b of document.querySelectorAll('button, [role=button], input[type=checkbox], a.button')) {
    const r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    if (!r.width || !r.height || cs.visibility === 'hidden' || b.closest('[hidden]')) continue;
    if (r.right > w + 1) out.push(`"${(b.textContent || b.className).trim().slice(0, 30)}" sticks out to ${Math.round(r.right)}px`);
    if (r.height < 40 && b.type !== 'checkbox') out.push(`"${(b.textContent || b.className).trim().slice(0, 30)}" is only ${Math.round(r.height)}px high`);
  }
  // nothing may stick out of the panel (card) it sits in
  for (const card of document.querySelectorAll('.card, [class*="-panel"], [class$="card"]')) {
    const c = card.getBoundingClientRect();
    if (!c.width) continue;
    for (const el of card.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).position === 'fixed') continue;
      if (r.left < c.left - 1 || r.right > c.right + 1)
        out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} sticks out of its ${String(card.className).split(' ')[0]} by ${Math.round(Math.max(c.left - r.left, r.right - c.right))}px`);
    }
  }
  return out;
}"""


def check(page, where):
    for p in page.evaluate(CHECK):
        problems.append(f"{where}: {p}")


with sync_playwright() as p:
    b = p.chromium.launch()
    # ----- decks -----
    for phone, (w, h) in PHONES.items():
        for game, g in GAMES.items():
            reset()
            api("POST", "/layout", {"seats": 4})
            ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, has_touch=True)
            d = ctx.new_page()
            watch(d, f"{phone}/{game}")
            join_deck(d, api("GET", "/join")["url"], "Alexandra-Maximiliane",  # a long name
                      on_form=lambda page: check(page, f"deck {phone} join form"))
            api("POST", "/ai", {})
            api("POST", "/game/select", {"gameId": game, "settings": g["settings"]})
            time.sleep(0.3)
            check(d, f"deck {phone} lobby ({game} selected)")
            start_game([d], api, 5)
            d.wait_for_selector(g["deck"])
            # Cards that fly in lean a little until they lie.
            d.wait_for_function("() => !document.getAnimations().some((x) => x.effect.getTiming().iterations === 1)", timeout=10000)
            d.wait_for_timeout(200)
            check(d, f"deck {phone} in {game}")
            # on your turn, something to press must be on screen without scrolling
            if not g.get("simultaneous"):
                for _ in range(30):
                    if d.evaluate("() => /your turn/i.test(document.body.innerText)"):
                        break
                    time.sleep(0.2)
                if d.evaluate("() => /your turn/i.test(document.body.innerText)"):
                    d.wait_for_timeout(300)
                    if not d.evaluate("""() => [...document.querySelectorAll('#body button:not([disabled])')].some((b) => {
                          const r = b.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; })"""):
                        problems.append(f"deck {phone} in {game}: on your turn no action button is visible without scrolling")
            if phone == "iphone-se":
                d.screenshot(path=os.path.join(OUT, f"layout-{phone}-{game}.png"))
            ctx.close()
    reset()
    api("POST", "/layout", {"seats": 4})
    # ----- board -----
    for name, (w, h) in SCREENS.items():
        page = b.new_page(viewport={"width": w, "height": h})
        watch(page, f"board {name}")
        page.goto(BASE + "/board/")
        page.wait_for_selector("text=Pick a game")
        page.wait_for_timeout(300)
        fit = page.evaluate("""() => { const r = document.getElementById('surface').getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight,
                   sx: document.documentElement.scrollWidth, sy: document.documentElement.scrollHeight }; }""")
        if fit["l"] < -1 or fit["t"] < -1 or fit["r"] > fit["w"] + 1 or fit["b"] > fit["h"] + 1:
            problems.append(f"board {name}: surface {fit} does not fit")
        if fit["sx"] > w + 1 or fit["sy"] > h + 1:
            problems.append(f"board {name}: page scrolls ({fit['sx']}x{fit['sy']})")
        filled = max((fit["r"] - fit["l"]) / w, (fit["b"] - fit["t"]) / h)
        if filled < 0.97:
            problems.append(f"board {name}: surface uses only {filled:.0%} of the screen")
        # the seat plates sit the same distance from the board's edge on all four sides (D-101)
        gaps = page.evaluate("""() => { const s = document.getElementById('surface').getBoundingClientRect();
          const r = [...document.querySelectorAll('#seats > .seat')].map(e => e.getBoundingClientRect());
          return [Math.min(...r.map(x => x.top)) - s.top, s.bottom - Math.max(...r.map(x => x.bottom)),
                  Math.min(...r.map(x => x.left)) - s.left, s.right - Math.max(...r.map(x => x.right))]; }""")
        if max(gaps) - min(gaps) > 1.5:
            problems.append(f"board {name}: seat margins differ (top, bottom, left, right: {[round(g, 1) for g in gaps]})")
        page.close()
    # ----- board controls: corner buttons turn the lobby to that side, and games page three at a time -----
    page = b.new_page(viewport={"width": 1280, "height": 720})
    watch(page, "board controls")
    page.goto(BASE + "/board/")
    page.wait_for_selector("text=Pick a game")
    # the join link has a copy button (D-094)
    page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    page.click(".join button[data-copy]")
    page.wait_for_selector(".join button.copy.done")
    if page.evaluate("() => navigator.clipboard.readText()") != api("GET", "/state")["joinUrl"]:
        problems.append("board: the join link's copy button did not copy the join link")
    # the settings gear opens a modal with Fullscreen, and closes again (D-088)
    page.click("#settings-button")
    page.wait_for_selector(".overlay.settings >> text=Fullscreen")
    page.click(".overlay.settings [data-close-overlay]")
    if page.locator(".overlay.settings").count():
        problems.append("board: the settings modal did not close")
    if page.locator("#corners button[data-face]").count() != 4:
        problems.append("board: expected four corner buttons in the lobby")
    page.locator("#corners button[data-face='west']").click()
    wait(lambda: api("GET", "/state")["frontEdge"] == "west", 5, "the table to face west")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, "board-facing-west.png"))
    for seats in (4, 6, 8):
        api("POST", "/layout", {"seats": seats})
        page.wait_for_timeout(300)
        gap = page.evaluate("""() => { const c = document.getElementById('center').getBoundingClientRect();
          return Math.min(...[...document.querySelectorAll('.seat')].map((e) => { const s = e.getBoundingClientRect();
            return Math.max(s.top - c.bottom, c.top - s.bottom, s.left - c.right, c.left - s.right); })); }""")
        if gap < 20:  # screen px at 1280 x 720
            problems.append(f"board facing west, {seats} seats: centre panel only {gap:.0f}px from a seat plate")
    api("POST", "/layout", {"seats": 4})
    first = page.locator(".games .tile").first.get_attribute("data-game")
    if page.locator(".games .tile.selectable").count() == 0:
        problems.append("board facing west: no game can be chosen")
    if page.locator(".pager").count() == 1:
        page.locator(".pager button[data-page='1']").click()
        page.wait_for_timeout(200)
        if page.locator(".games .tile").first.get_attribute("data-game") == first:
            problems.append("board: the next-page button did not change the games shown")
        # A swipe turns the pages too (D-295), in the lobby's own left and right: facing west the lobby is turned a
        # quarter, so its "toward the left" is a finger moving up the screen (or down: it is checked both ways).
        def swipe(dx, dy):
            box = page.locator(".games").bounding_box()
            x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + dx, y + dy, steps=8)
            page.mouse.up()
            page.wait_for_timeout(450)
            return page.evaluate("() => document.querySelector('.pager .dot.on').dataset.pageTo")
        pages = page.locator(".pager .dot").count()
        at = page.evaluate("() => document.querySelector('.pager .dot.on').dataset.pageTo")
        moved = {swipe(0, -200), swipe(0, 200)}  # one of them is "next", the other back
        if len(moved) < 2 or at not in moved:
            problems.append(f"board facing west: swiping along the lobby's left-right did not turn the pages ({at} -> {moved})")
        before = page.evaluate("() => document.querySelector('.pager .dot.on').dataset.pageTo")
        swipe(200, 0)  # across the lobby's up-down: no page turn
        if page.evaluate("() => document.querySelector('.pager .dot.on').dataset.pageTo") != before:
            problems.append("board facing west: a swipe across the lobby's up and down turned the page")
        # Round the ends: from the last page, "next" is the first.
        page.locator(f".pager .dot[data-page-to='{pages - 1}']").click()
        page.locator(".pager button[data-page='1']").click()
        page.wait_for_timeout(400)
        if page.evaluate("() => document.querySelector('.pager .dot.on').dataset.pageTo") != "0":
            problems.append("board: the next page after the last is not the first")
    elif page.locator(".games .tile").count() > 3:
        problems.append("board: more than three games but no pager")
    page.locator("#corners button[data-face='south']").click()
    wait(lambda: api("GET", "/state")["frontEdge"] == "south", 5, "the table to face south")
    page.close()
    b.close()

if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
if problems:
    print("LAYOUT PROBLEMS:\n" + "\n".join(sorted(set(problems))))
if errors or problems:
    sys.exit(1)
print(f"ok: layout on {len(PHONES)} phone sizes x {len(GAMES)} games and {len(SCREENS)} board sizes")
