"""Browser check of scrolling made for a finger (D-306): the board's Settings and Advanced windows on a screen too low
to show them whole.

  - a wide bar of its own at the window's right edge (twice the browser's bar), the browser's own bar gone;
  - dragging the bar's thumb scrolls, a tap on the track below it turns a page;
  - one finger dragged across the window scrolls it, two fingers too (the content follows their middle);
  - a drag that starts on a button does not press it; a tap still does; the volume slider keeps its own touch;
  - with the lobby turned to face north the window is upside down, and the content still follows the fingers;
  - Done stays in the window, clear of the bar.

A Table Host of its own (port 8153).
  python3 scripts/e2e/touch_scroll.py out/
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import api, errors, open_board, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("PORT", "8153"))
BASE = f"http://127.0.0.1:{PORT}"
KEY = "touch-scroll-e2e"


def a(method, path, body=None):
    return api(method, path, body, base=BASE, key=KEY)


# Scenarios of a scroller drawn anew (D-377), run in the board's page with the board kit's touchScroll; returns what went
# wrong. The bar may hide only when there is really less to scroll, and then within two frames.
FLICKER = """async () => {
  const { touchScroll } = await import('/shared/board-kit.js');
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const rows = (n) => Array.from({ length: n }, (_, i) => `<p style="margin:0;height:40px">row ${i}</p>`).join('');
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:20px;top:20px;width:320px;height:200px;overflow:auto;z-index:99999;background:#222';
  el.innerHTML = rows(20);
  document.body.append(el);
  touchScroll(el);
  const problems = [];
  let hides = 0;
  // (Each time `hidden` was set on the bar, as it happened: by the time this runs the bar may be out of the page again.)
  const watchBar = new MutationObserver((ms) => { for (const m of ms) if (m.oldValue === null && m.target.classList.contains('scroll-bar')) hides++; });
  watchBar.observe(el, { subtree: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
  const shown = () => { const b = el.querySelector(':scope > .scroll-rail > .scroll-bar'); return !!b && !b.hidden; };
  await frame(); await frame();
  if (!shown()) problems.push('no bar to start with');
  // 1. Drawn anew at once: the bar is back before any other script runs (a microtask after the change).
  for (let i = 0; i < 10; i++) {
    el.innerHTML = rows(20);
    await Promise.resolve();
    if (!shown()) { problems.push('drawn anew at once: the bar was out until the next frame'); break; }
  }
  await frame(); await frame();
  // 2. Drawn anew in two steps, the window's own measuring in between (as setPanel calls touchScroll after a redraw):
  //    for a moment less to scroll, then as much as before. The bar must not hide.
  hides = 0;
  for (let i = 0; i < 10; i++) {
    el.innerHTML = rows(2);
    touchScroll(el);
    el.innerHTML = rows(20);
    await frame();
  }
  await frame(); await frame();
  await Promise.resolve();
  if (hides) problems.push(`drawn anew in two steps: the bar hid ${hides} times though the content ended as long`);
  if (!shown()) problems.push('drawn anew in two steps: no bar at the end');
  // 3. Still as long, the size checked again on the next frames (a ResizeObserver round): no hiding either.
  hides = 0;
  el.style.height = '199px'; await frame(); el.style.height = '200px'; await frame(); await frame();
  if (hides) problems.push(`resized: the bar hid ${hides} times`);
  // 4. Really less to scroll: the bar goes, within two frames, and comes back with more.
  el.innerHTML = rows(2); touchScroll(el);
  await frame(); await frame(); await frame();
  if (shown() || el.classList.contains('scrolls')) problems.push('less to scroll: the bar stayed');
  el.innerHTML = rows(20); touchScroll(el);
  if (!shown()) problems.push('more to scroll again: no bar');
  watchBar.disconnect();
  el.remove();
  return { problems };
}"""

proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1280, "height": 560}, has_touch=True)
        page = ctx.new_page()
        watch(page, "board")
        open_board(page, BASE + "/board/")
        cdp = ctx.new_cdp_session(page)

        def touch(kind, points):
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]})

        def drag(starts, dy, steps=8):
            """Fingers down at `starts`, moved by dy (screen pixels, down is positive) in steps, and lifted."""
            touch("touchStart", starts)
            for k in range(1, steps + 1):
                touch("touchMove", [(x, y + dy * k / steps) for x, y in starts])
            touch("touchEnd", [])
            page.wait_for_timeout(700)  # (it runs on a little, and settles)

        top = lambda sel: page.evaluate("(s) => document.querySelector(s).scrollTop", sel)

        def box(sel):
            """Where sel is on the screen, at once: the bar stays while its window is drawn anew (D-377), so no wait for
            it (D-375 waited up to 2 s, which hid that flicker)."""
            b = page.locator(sel).bounding_box()
            assert b, f"{sel} is not on the screen right after the bar was measured (D-377)"
            return b

        # The bar does not flicker while its content is drawn anew (D-377). Checked on a scroller of the board kit's own,
        # so every step is in the check's hands: each hiding of the bar is recorded the moment it happens (a
        # MutationObserver on its `hidden`), and the bar is looked for at the first moment a script can see it.
        flicker = page.evaluate(FLICKER)
        assert not flicker["problems"], "the wide bar flickered while its content was drawn anew: " + "; ".join(flicker["problems"])

        for which, button, sel in (("settings", "#settings-button", ".overlay.settings .panel"), ("advanced", "#tools-button", ".overlay.advanced .panel")):
            page.click(button)
            page.wait_for_selector(f"{sel}.touch-scroll.scrolls")
            page.evaluate("(s) => (window.e2ePanel = document.querySelector(s))", sel)  # (the same one until it closes, D-381)
            m = page.evaluate("""(s) => { const p = document.querySelector(s), b = p.querySelector('.scroll-bar').getBoundingClientRect(), r = p.getBoundingClientRect(),
              done = p.querySelector('[data-close-overlay]').getBoundingClientRect();
              return { bar: b.width, barRight: r.right - b.right, barLeft: b.left, native: p.offsetWidth - p.clientWidth, own: getComputedStyle(p).scrollbarWidth, doneRight: done.right, doneBottom: done.bottom, bottom: r.bottom,
                       room: p.scrollHeight - p.clientHeight }; }""", sel)
            assert 26 <= m["bar"] <= 32, f"{which}: the bar is {m['bar']} px wide, not twice the browser's 14"
            assert m["native"] <= 4, f"{which}: the browser's own scrollbar still takes {m['native']} px"
            assert m["own"] == "none", f"{which}: the browser's own scrollbar shows beside the bar (scrollbar-width {m['own']})"
            assert 0 <= m["barRight"] <= 12, f"{which}: the bar is not at the window's right edge: {m}"
            assert m["doneRight"] <= m["barLeft"] - 4 and m["doneBottom"] <= m["bottom"], f"{which}: Done is under the bar or outside the window: {m}"
            assert m["room"] > 80, f"{which}: the window has nothing to scroll at this size: {m}"

            # The thumb, dragged with the mouse (a touchscreen may reach the browser as one).
            t = box(f"{sel} .scroll-thumb")
            page.mouse.move(t["x"] + t["width"] / 2, t["y"] + 20)
            page.mouse.down()
            page.mouse.move(t["x"] + t["width"] / 2, t["y"] + 20 + 60, steps=5)
            page.mouse.up()
            assert top(sel) > 20, f"{which}: dragging the thumb did not scroll ({top(sel)})"
            page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)
            # A tap on the track below the thumb: a page down.
            bar = box(f"{sel} .scroll-bar")
            page.mouse.click(bar["x"] + bar["width"] / 2, bar["y"] + bar["height"] - 6)
            assert top(sel) > 20, f"{which}: a tap on the track did not turn the page ({top(sel)})"
            page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)

            # One finger across the window, then two: the content follows.
            r = page.locator(sel).bounding_box()
            cx, cy = r["x"] + r["width"] * 0.4, r["y"] + r["height"] * 0.6
            drag([(cx, cy)], -120)
            one = top(sel)
            assert one >= 100, f"{which}: one finger dragged up by 120 px scrolled by {one}"
            page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)
            drag([(cx - 40, cy), (cx + 40, cy + 10)], -120)
            two = top(sel)
            assert two >= 100, f"{which}: two fingers dragged up by 120 px scrolled by {two}"
            drag([(cx - 40, cy), (cx + 40, cy)], 60)
            assert top(sel) < two - 30, f"{which}: two fingers dragged down did not scroll back ({two} -> {top(sel)})"
            page.screenshot(path=os.path.join(OUT, f"touch-scroll-{which}.png"))
            page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)

            if which == "settings":
                # A drag that starts on a button does not press it; a tap does. The slider keeps its own touch.
                btn = page.locator(".overlay.settings button[data-sound]")  # Sound effects, On
                b = btn.bounding_box()
                drag([(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)], -80)
                page.wait_for_timeout(300)
                assert a("GET", "/state")["display"].get("sound", True) is not False, "a drag that started on a button pressed it"
                assert top(sel) >= 60, f"a drag that started on a button did not scroll ({top(sel)})"
                page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)
                vol = page.locator(".overlay.settings input[data-volume]").bounding_box()
                drag([(vol["x"] + vol["width"] / 2, vol["y"] + vol["height"] / 2)], -80)
                assert top(sel) == 0, "a drag on the volume slider scrolled the window"
                # After a finger has scrolled the window, the next tap on a field in it still counts: a finger's pan
                # ends without a click, and "that was a drag" must not swallow the tap that follows. (The events are
                # made here: a pan that the browser ends with no click, then a press and a click on the slider.)
                tapped = page.evaluate("""() => {
                  const panel = document.querySelector('.overlay.settings .panel'), field = panel.querySelector('input[data-volume]');
                  const r = panel.getBoundingClientRect(), x = r.left + r.width * 0.4, y = r.top + r.height * 0.6;
                  const ev = (type, target, cx, cy) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy }));
                  const under = document.elementFromPoint(x, y);
                  ev('pointerdown', under, x, y);
                  for (let k = 1; k <= 6; k++) ev('pointermove', under, x, y - 15 * k);
                  ev('pointerup', under, x, y - 90);
                  let heard = false;
                  field.addEventListener('click', () => (heard = true), { once: true });
                  const f = field.getBoundingClientRect();
                  ev('pointerdown', field, f.left + 5, f.top + 5);
                  ev('pointerup', field, f.left + 5, f.top + 5);
                  field.click();
                  return heard;
                }""")
                assert tapped, "after a finger scrolled the window, the next tap on a field in it was swallowed"
                page.wait_for_timeout(700)
                page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)
                # Turned to face north: the window is upside down, and the content still follows the fingers.
                a("POST", "/face", {"edge": "north"})
                page.wait_for_function("(s) => getComputedStyle(document.querySelector(s)).transform.startsWith('matrix(-1')", arg=sel)
                page.wait_for_timeout(500)
                r = page.locator(sel).bounding_box()
                cx, cy = r["x"] + r["width"] * 0.6, r["y"] + r["height"] * 0.4
                drag([(cx - 40, cy), (cx + 40, cy)], 120)  # down on the screen is up for this window
                north = top(sel)
                assert north >= 100, f"facing north, two fingers dragged down on the screen scrolled by {north}"
                page.screenshot(path=os.path.join(OUT, "touch-scroll-north.png"))
                a("POST", "/face", {"edge": "south"})
                page.wait_for_function("(s) => !getComputedStyle(document.querySelector(s)).transform.startsWith('matrix(-1')", arg=sel)
                page.wait_for_timeout(500)
                # A tap still presses.
                page.evaluate("(s) => (document.querySelector(s).scrollTop = 0)", sel)
                b = btn.bounding_box()
                page.touchscreen.tap(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
                wait(lambda: a("GET", "/state")["display"].get("sound") is False, 5, "a tap on Sound effects to switch them off")
                a("POST", "/display", {"sound": True})
            if which == "advanced":
                # A list that scrolls inside the window (as Live status has) gets the bar and the fingers too, and
                # takes them while it has something to scroll: the window around it stays where it is.
                page.evaluate("""(s) => { const p = document.querySelector(s), l = document.createElement('div');
                  l.className = 'live-trace'; l.id = 'e2e-inner'; l.style.cssText = 'max-height:200px;overflow:auto';
                  l.innerHTML = Array.from({ length: 60 }, (_, i) => `<div>line ${i}</div>`).join('');
                  p.insertBefore(l, p.children[2]); p.scrollTop = 0; }""", sel)
                page.wait_for_selector("#e2e-inner.touch-scroll.scrolls .scroll-bar:not([hidden])")
                r = page.locator("#e2e-inner").bounding_box()
                drag([(r["x"] + r["width"] / 2, r["y"] + r["height"] - 30)], -100)
                inner = top("#e2e-inner")
                assert inner >= 80 and top(sel) == 0, f"a drag on a list inside the window: the list scrolled by {inner}, the window by {top(sel)}"
                page.evaluate("() => document.getElementById('e2e-inner').remove()")
            # A window drawn anew while open keeps its panel, and with it the bar and a drag in progress (D-381): Advanced
            # is drawn anew when the platform's version arrives, right after it opened (the thumb found a moment before
            # was out of the page, and a finger's drag ended).
            if which == "advanced":
                page.wait_for_function("(s) => !document.querySelector(s).querySelector('.versions .vlist').textContent.includes('…')", arg=sel)
            assert page.evaluate("(s) => window.e2ePanel === document.querySelector(s)", sel), f"{which}: the window's panel was replaced while it was open (D-381)"
            page.click(f"{sel} [data-close-overlay]")
            wait(lambda: page.locator(sel).count() == 0, 5, f"the {which} window to close")
        # Content cut off by overflow hidden has nothing to scroll (D-378): a page that scrolls only while something is
        # open (Skat's hint beside the board) gets no bar while it is closed, however often its content changes; once it
        # scrolls, the bar comes.
        r = page.evaluate("""async () => {
          const { touchScroll } = await import('/shared/board-kit.js');
          const p = document.createElement('div');
          p.id = 'e2e-cut'; p.style.cssText = 'position:fixed;left:20px;top:20px;width:300px;height:200px;overflow:hidden;z-index:999';
          p.innerHTML = '<div style="height:900px">tall</div>';
          document.body.appendChild(p);
          touchScroll(p);
          const shown = () => { const b = p.querySelector('.scroll-bar'); return !!b && !b.hidden; };
          const seen = [];
          for (let i = 0; i < 5; i++) { p.appendChild(document.createElement('span')); await new Promise((r) => requestAnimationFrame(r)); seen.push(shown()); }
          p.style.overflowY = 'auto'; touchScroll(p); await new Promise((r) => requestAnimationFrame(r));
          const after = shown(); p.remove(); return { seen, after }; }""")
        assert not any(r["seen"]), f"a bar on content cut off by overflow hidden: {r}"
        assert r["after"], f"no bar once the element scrolls: {r}"
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: scrolling for a finger")
