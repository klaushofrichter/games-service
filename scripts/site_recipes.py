"""What the website's two picture scripts share (site-screenshots.py and site_game_pages.py): a page without the developer
setting's marks, and a simple player's turn on the phone in two games of extra-games."""
import re, time

# The board as on a table without the developer setting (D-118), which the AI-only games need here: no DEV tag on the
# tools button and none of its brass; and no "Tap to turn the sound on" (D-195), which no one taps here.
HIDE_DEV = """#tools-button.dev::after, #sound-hint { display: none !important; }
  #tools-button.dev:not(:hover) { opacity: .6; color: var(--ink-soft, #cfd8d3); border-color: var(--felt-line); }"""


def cp_turn(ph, place=True):
    """Copper Pipes: on this phone's turn, pick a fitting and turn it until the preview keeps the front in play and out of the Boiler (else
    the last one tried); then Place unless `place` is False (the route stays on show)."""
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
