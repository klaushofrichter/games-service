"""Browser check of the screensaver with the desktop pictures (D-435), with the page's clock run forward:

  - Settings › Display › The screensaver shows: Clock | Pictures; the clock to begin with, Pictures kept after a reload;
  - after the hour without input a desktop picture covers the window (served by the table host), the board underneath
    stops being painted; the clock and the join QR code are in the upper left, about a fifth of the screen wide, white
    with a dark outline and shadow, and wander a little there;
  - half an hour later another picture fades in over the first (both shown mid-fade: never black between), and the
    first goes once covered;
  - a tap ends it and does nothing else;
  - with reduced motion the clock does not drift (it may jump as the minute turns).

  python3 scripts/e2e/screensaver_pictures.py out/
"""
import os, re, sys
from playwright.sync_api import sync_playwright
from common import errors, start_table, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8177
HOME = f"http://127.0.0.1:{PORT}"
CHROMIUM = os.environ.get("CHROMIUM_PATH")
W, H = 1920, 1080

CLOCK_STYLE = """() => {
  const t = getComputedStyle(document.querySelector('#gt-saver .time'));
  return { color: t.color, stroke: parseFloat(t.webkitTextStrokeWidth), strokeColor: t.webkitTextStrokeColor, shadow: t.textShadow };
}"""
TRANSFORM = "() => document.querySelector('#gt-saver .clock').style.transform"
FRONT = "() => { const i = document.querySelector('#gt-saver img.wp.top'); return i && { src: i.getAttribute('src'), w: i.naturalWidth, op: +getComputedStyle(i).opacity } }"


def check_upper_left(page):
    box = page.locator("#gt-saver .clock").bounding_box()
    t = page.locator("#gt-saver .time").bounding_box()
    assert box["x"] >= 0 and box["y"] >= 0, f"the clock is off the screen: {box}"
    assert box["x"] + box["width"] < W * 0.4 and t["y"] + t["height"] < H * 0.3, f"the clock is not in the upper left: {box}"
    assert 0.12 * W <= t["width"] <= 0.3 * W, f"the time is not about a fifth of the screen wide: {t['width']}px"
    return box


proc = start_table(PORT, TABLE_KEY="pics-e2e-key", PUBLIC_URL=HOME)
try:
    with sync_playwright() as p:
        br = p.chromium.launch(**({"executable_path": CHROMIUM} if CHROMIUM else {}))
        page = br.new_page(viewport={"width": W, "height": H})
        watch(page, "board")
        page.clock.install()
        page.goto(HOME + "/board/")
        page.wait_for_selector("button.tile")

        # The choice: Pictures to begin with (D-441); Clock, kept after a reload; then Pictures again.
        page.click("#settings-button")
        st = ".overlay.settings button[data-saver-style]"
        page.wait_for_selector(st)
        assert page.locator(f"{st}.on").get_attribute("data-saver-style") == "pictures", "Pictures is not the default"
        page.click(f"{st}[data-saver-style=clock]")
        assert page.locator(f"{st}.on").get_attribute("data-saver-style") == "clock"
        page.click(".overlay.settings button[data-close-overlay]")
        page.reload()
        page.wait_for_selector("button.tile")
        page.click("#settings-button")
        assert page.locator(f"{st}.on").get_attribute("data-saver-style") == "clock", "Clock was not kept"
        page.click(f"{st}[data-saver-style=pictures]")
        assert page.locator(f"{st}.on").get_attribute("data-saver-style") == "pictures"
        page.click(".overlay.settings button[data-close-overlay]")

        # After the hour: a picture, the board not painted underneath.
        page.clock.run_for("01:01:00")
        page.wait_for_selector("#gt-saver.pictures.on")
        page.wait_for_function("document.documentElement.classList.contains('gt-saver-dark')", timeout=10000)
        assert page.evaluate("() => getComputedStyle(document.getElementById('surface')).visibility") == "hidden", "the board is still painted"
        first = page.evaluate(FRONT)
        assert first and first["w"] == 1920 and re.match(r"^/board/wallpapers/game-table-[a-z0-9-]+\.webp$", first["src"]), f"no picture: {first}"
        assert first["op"] == 1, f"the picture is not shown: {first}"
        assert page.locator("#gt-saver .time").inner_text().strip(), "no clock"
        page.wait_for_function("() => { const i = document.querySelector('#gt-saver .saver-join img'); return i && i.complete && i.naturalWidth > 0 }")
        assert page.locator("#gt-saver .saver-join").is_visible(), "no join QR code"
        assert page.locator("#gt-saver .saver-join .scan").inner_text().strip() == "Scan to join"

        # The clock: upper left, about a fifth of the screen, white with a dark outline and shadow.
        box = check_upper_left(page)
        qr = page.locator("#gt-saver .saver-join img").bounding_box()
        assert qr["y"] + qr["height"] < H * 0.5 and qr["x"] < W * 0.2, f"the QR code is not under the clock: {qr}"
        s = page.evaluate(CLOCK_STYLE)
        assert s["color"] == "rgb(255, 255, 255)", f"the clock is not white: {s}"
        assert s["stroke"] > 0 and s["strokeColor"].startswith("rgba(0, 0, 0"), f"the clock has no dark outline: {s}"
        assert s["shadow"] != "none" and "rgba(0, 0, 0" in s["shadow"], f"the clock has no dark shadow: {s}"
        page.screenshot(path=os.path.join(OUT, "screensaver-pictures.png"))

        # It wanders a little, staying in the upper left.
        before = page.evaluate(TRANSFORM)
        page.clock.run_for("02:00")
        assert page.evaluate(TRANSFORM) != before, "the clock does not move"
        page.clock.run_for("20:00")
        check_upper_left(page)

        # Half an hour after it came, another picture fades in over the first: mid-fade both are there.
        page.clock.run_for("08:30")
        page.wait_for_function(f"() => {{ const i = document.querySelector('#gt-saver img.wp.top'); return i && i.getAttribute('src') !== {first['src']!r} }}", timeout=10000)
        page.wait_for_timeout(2000)
        layers = page.evaluate("() => [...document.querySelectorAll('#gt-saver img.wp')].map((i) => ({ src: i.getAttribute('src'), top: i.classList.contains('top'), op: +getComputedStyle(i).opacity }))")
        new = next(l for l in layers if l["top"])
        old = next(l for l in layers if not l["top"])
        assert old["src"] == first["src"] and old["op"] == 1, f"the first picture is not under the new one: {layers}"
        assert 0.05 < new["op"] < 0.95, f"the new picture is not fading in: {layers}"
        page.screenshot(path=os.path.join(OUT, "screensaver-pictures-fade.png"))
        page.wait_for_function("() => +getComputedStyle(document.querySelector('#gt-saver img.wp.top')).opacity === 1", timeout=8000)
        page.wait_for_function("() => [...document.querySelectorAll('#gt-saver img.wp:not(.top)')].every((i) => !i.classList.contains('shown'))", timeout=8000)
        assert page.locator("#gt-saver").get_attribute("data-picture") in new["src"]

        # A tap ends it, and opens nothing.
        tile = page.locator("button.tile").first.bounding_box()
        page.mouse.click(tile["x"] + tile["width"] / 2, tile["y"] + tile["height"] / 2)
        assert page.locator("#gt-saver").count() == 0, "a tap did not end the screensaver"
        page.wait_for_timeout(500)
        assert page.locator("#overlay-root > *").count() == 0, "the waking tap also opened something"
        page.clock.run_for("40:00")  # the picture timer went with it
        assert page.locator("#gt-saver").count() == 0
        page.close()

        # Reduced motion: no drift (a jump as the minute turns at most).
        ctx = br.new_context(viewport={"width": W, "height": H}, reduced_motion="reduce")
        rm = ctx.new_page()
        watch(rm, "reduced")
        rm.add_init_script("try { localStorage.setItem('gametable.screensaverStyle', 'pictures') } catch {}")
        rm.clock.install()
        rm.goto(HOME + "/board/")
        rm.wait_for_selector("button.tile")
        rm.clock.run_for("01:01:00")
        rm.wait_for_selector("#gt-saver.pictures.on")
        seen = set()
        for _ in range(50):
            rm.clock.run_for("00:01")
            seen.add(rm.evaluate(TRANSFORM))
        assert len(seen) <= 2, f"the clock drifts with reduced motion: {len(seen)} places in 50 s"
        check_upper_left(rm)
        ctx.close()
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: the screensaver with pictures")
