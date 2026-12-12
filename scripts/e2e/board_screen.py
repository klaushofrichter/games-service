"""Browser check of the board on another screen (D-190): an iPad opens the board's link and takes the board over; the
table's own window says where it went and takes it back. The iPad is a browser reaching the table through a small relay
that connects from 127.0.0.2, so the table sees another device on its network, not its own computer.

  - another device gets no board without the link, nor with a wrong key;
  - the board's settings show the link and its QR code;
  - the link moves the board to the screen, and the screen keeps it after a reload (it is remembered);
  - the table's window shows "The board moved to another screen" with the screen's address, and "Show the board
    here" brings it back; the screen then says it moved back to the table's computer.
  - D-389: the link works also when opened from another site or app (a cross-site navigation: the cookie is Lax, not
    Strict); the screen's settings offer "Back to the table's computer", never the link or its QR code; the start's
    options for the table's own screen (here its volume) don't apply to the screen; the table's functions work there
    (the join QR code, game logs, game data, simulation, the developer settings, live status, the API's reads);
    Quit is offered as the table's computer's; "Back to the table's computer" puts the board back on the table's
    waiting window without anyone touching it, and the link moves it to the screen again; Quit from the screen
    stops the table.

  python3 scripts/e2e/board_screen.py out/
"""
import os, socket, sys, threading, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
from common import errors, start_table, table_down, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8136
RELAY = 8137
KEY = "screen-e2e-key"
HOME = f"http://127.0.0.1:{PORT}"
SCREEN = f"http://127.0.0.2:{RELAY}"  # another device on the table's network, as far as the table can tell


def relay():
    """127.0.0.2:RELAY → the table, connecting from 127.0.0.2 (HTTP and WebSockets alike)."""
    srv = socket.socket()
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.2", RELAY))
    srv.listen(32)

    def pipe(a, b):
        try:
            while data := a.recv(65536):
                b.sendall(data)
        except OSError:
            pass
        finally:
            for x in (a, b):
                try:
                    x.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass

    def serve():
        while True:
            c, _ = srv.accept()
            u = socket.socket()
            u.bind(("127.0.0.2", 0))
            u.connect(("127.0.0.1", PORT))
            threading.Thread(target=pipe, args=(c, u), daemon=True).start()
            threading.Thread(target=pipe, args=(u, c), daemon=True).start()

    threading.Thread(target=serve, daemon=True).start()
CHROMIUM = os.environ.get("CHROMIUM_PATH")


DIRECT = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # straight to the table, never through a proxy


def status(url):
    try:
        return DIRECT.open(url, timeout=5).status
    except urllib.error.HTTPError as e:
        return e.code


# TABLE_QUIT: the table may be quit from its board (D-315), here from the screen; TABLE_SOUND: a start's option for the
# table's own screen (D-319), which the screen does not take (D-389).
proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=SCREEN, TABLE_QUIT="1", TABLE_SOUND="40")
relay()
try:
    assert status(f"{SCREEN}/board/") == 403, "another device got the board without the link"
    assert status(f"{SCREEN}/board/screen?key=wrong") == 403, "a wrong key opened the board"
    with sync_playwright() as p:
        br = p.chromium.launch(**({"executable_path": CHROMIUM} if CHROMIUM else {}))
        home = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(home, "table's window")
        home.goto(HOME + "/board/")
        home.wait_for_selector("button.tile")
        # No context menu on the table's board (D-294): a long press or a two-finger tap opened the browser's menu.
        prevented = home.evaluate("""() => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
          document.querySelector('button.tile').dispatchEvent(e); return e.defaultPrevented; }""")
        assert prevented, "the board lets the browser open its context menu"
        # The mouse pointer in fullscreen (D-296): hidden only in fullscreen with the setting on (off to begin with,
        # D-319); Esc (leaving fullscreen) always brings it back.
        cursor = lambda: home.evaluate("() => getComputedStyle(document.querySelector('button.tile')).cursor")
        home.click("#settings-button")
        assert home.locator(".overlay.settings button[data-hide-pointer].on").count() == 0, "the switch is On to begin with (D-319)"
        home.click(".overlay.settings button[data-hide-pointer]")
        assert home.locator(".overlay.settings button[data-hide-pointer].on").count() == 1, "the switch shows On"
        assert cursor() != "none", "the pointer is hidden outside fullscreen"
        home.evaluate("() => document.documentElement.requestFullscreen()")
        home.wait_for_function("document.documentElement.classList.contains('gt-pointer-hidden')")
        assert cursor() == "none", f"the pointer shows in fullscreen with the setting on: {cursor()}"
        home.evaluate("() => document.exitFullscreen()")
        home.wait_for_function("!document.documentElement.classList.contains('gt-pointer-hidden')")
        assert cursor() != "none", "the pointer stays hidden after leaving fullscreen"
        home.click(".overlay.settings button[data-hide-pointer]")  # back to Off
        home.evaluate("() => document.documentElement.requestFullscreen()")
        home.wait_for_function("document.documentElement.classList.contains('gt-pointer-full')")
        assert cursor() != "none", "the pointer is hidden in fullscreen with the setting off"
        home.evaluate("() => document.exitFullscreen()")
        home.wait_for_function("!document.fullscreenElement")
        # The master volume of this screen (D-297): every sound the page sends to the speakers is scaled by it, also a
        # game's own Web Audio. A constant 1.0 rendered offline comes out at the slider's value.
        level = """async () => { const c = new OfflineAudioContext(1, 256, 8000); const s = c.createConstantSource();
          s.connect(c.destination); s.start(); const b = await c.startRendering(); return b.getChannelData(0)[200]; }"""
        assert home.locator(".overlay.settings input[data-volume]").input_value() == "40", "the start's volume (D-319)"
        home.locator(".overlay.settings input[data-volume]").fill("30")
        got = home.evaluate(level)
        assert abs(got - 0.3) < 0.01, f"at 30 % a full-scale signal comes out at {got}"
        assert "30 %" in home.inner_text(".overlay.settings [data-volume-value]")
        home.locator(".overlay.settings input[data-volume]").fill("100")
        assert abs(home.evaluate(level) - 1) < 0.01, "back at 100 % the signal is not full scale"
        home.click(".overlay.settings [data-close-overlay]")

        # The link and its QR code in the board's settings.
        home.click("#settings-button")
        home.click("button[data-screen]")
        home.wait_for_selector(".overlay.join-code img")
        home.wait_for_function("document.querySelector('.overlay.join-code img').complete && document.querySelector('.overlay.join-code img').naturalWidth > 0")
        link = home.inner_text(".overlay.join-code .join-big")
        assert f"{SCREEN}/board/screen?key=" in link, link
        home.screenshot(path=os.path.join(OUT, "screen-link.png"))
        home.click(".overlay.join-code [data-close-overlay]")
        home.click(".overlay.settings [data-close-overlay]")

        # The iPad opens the link: it gets the board at once, and the table's window says where it went.
        ipad_ctx = br.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True)
        ipad = ipad_ctx.new_page()
        watch(ipad, "iPad")
        ipad.goto(f"{SCREEN}/board/screen?key={KEY}")
        ipad.wait_for_selector("button.tile")
        assert "key=" not in ipad.url and "#screen" not in ipad.url, ipad.url
        home.wait_for_selector("text=The board moved to another screen")
        assert "127.0.0.2" in home.inner_text("body")
        home.screenshot(path=os.path.join(OUT, "screen-home-moved.png"))
        ipad.screenshot(path=os.path.join(OUT, "screen-ipad.png"))

        # Remembered: the iPad loads the board again without the link (the table window keeps its notice).
        ipad.goto(f"{SCREEN}/board/")
        ipad.wait_for_selector("button.tile")
        assert ipad.locator("text=board is only served").count() == 0

        # The table's computer takes it back; the iPad says so.
        home.click("button[data-elsewhere=here]")
        home.wait_for_selector("button.tile")
        ipad.wait_for_selector("text=The board moved back to the table's computer")
        ipad.screenshot(path=os.path.join(OUT, "screen-ipad-back.png"))

        # D-389: the link opened from another site or app (a cross-site navigation, as from a chat or a camera app):
        # the board comes all the same. (With a SameSite=Strict cookie it was refused, also after a reload.)
        ipad_ctx.clear_cookies()
        ipad.goto(f"{HOME}/deck/")
        ipad.evaluate("""u => { const a = document.createElement('a'); a.href = u; a.id = 'screen-link'; a.textContent = 'board';
          document.body.appendChild(a); }""", f"{SCREEN}/board/screen?key={KEY}")
        ipad.click("#screen-link")
        ipad.wait_for_selector("button.tile")
        home.wait_for_selector("text=The board moved to another screen")

        # The screen's settings: "Back to the table's computer", no link and no QR code; its own volume, not the start's.
        ipad.click("#settings-button")
        assert ipad.locator(".overlay.settings button[data-screen]").count() == 0, "the screen offers the link again"
        assert ipad.locator(".overlay.settings button[data-screen-back]").inner_text() == "Back to the table's computer"
        assert ipad.locator(".overlay.settings input[data-volume]").input_value() == "100", "the screen took the start's volume"
        ipad.screenshot(path=os.path.join(OUT, "screen-ipad-settings.png"))
        # The join QR code for phones.
        ipad.click(".overlay.settings button[data-join-code]")
        ipad.wait_for_function("[...document.querySelectorAll('.overlay.join-code img')].some((i) => i.complete && i.naturalWidth > 0)")
        ipad.click(".overlay.join-code [data-close-overlay]")
        ipad.click(".overlay.settings [data-close-overlay]")
        assert ipad.locator("img[src^='/qr.svg?screen']").count() == 0

        # The table's functions on the screen, as on the table's computer: Advanced's windows, the developer settings.
        def advanced():
            ipad.click("#tools-button")
            ipad.wait_for_selector(".overlay.advanced")
        advanced()
        quit_group = ipad.locator(".overlay.advanced .group", has=ipad.locator("button[data-adv=quit]"))
        assert "the table's computer" in quit_group.inner_text().lower(), quit_group.inner_text()
        ipad.click(".overlay.advanced button[data-adv=no-local]")
        ipad.wait_for_selector(".overlay.advanced button[data-adv=no-local].on")
        ipad.click(".overlay.advanced button[data-adv=no-local]")
        ipad.wait_for_selector(".overlay.advanced button[data-adv=no-local]:not(.on)")
        ipad.click(".overlay.advanced button[data-adv=logs]")
        ipad.wait_for_selector(".overlay.viewer")
        ipad.goto(f"{SCREEN}/board/")  # (closes whatever window is open; the board stays on the screen)
        ipad.wait_for_selector("button.tile")
        advanced()
        ipad.click(".overlay.advanced button[data-adv=data]")
        ipad.wait_for_selector(".overlay.game-data")
        ipad.goto(f"{SCREEN}/board/")
        ipad.wait_for_selector("button.tile")
        advanced()
        ipad.click(".overlay.advanced button[data-adv=live]")
        ipad.wait_for_selector(".overlay.live-status")
        ipad.goto(f"{SCREEN}/board/")
        ipad.wait_for_selector("button.tile")
        # The table's reads the board's windows use, from the screen with the key its page holds.
        got = ipad.evaluate("""async () => { const out = {};
          for (const p of ['/state', '/games', '/version', '/logs', '/saves', '/game-data', '/debug', '/connections', '/history'])
            out[p] = (await fetch('/api/v1' + p, { headers: { 'x-table-key': window.TABLE_KEY } })).status;
          out['qr'] = (await fetch('/qr.svg?u=x')).status;
          return out; }""")
        assert all(v == 200 for v in got.values()), got
        # An exchange's QR code: no exchange is open, so answered "none", not refused as "board only" (the screen's
        # cookie, not the page: a 404 in the page would count as a browser error).
        ex = ipad_ctx.request.get(f"{SCREEN}/qr.svg?exchange=1")
        assert ex.status == 404 and "no exchange" in ex.text(), (ex.status, ex.text())
        home.wait_for_selector("text=The board moved to another screen")

        # Back to the table's computer: the table's window takes the board by itself, nobody touches it.
        ipad.click("#settings-button")
        ipad.click(".overlay.settings button[data-screen-back]")
        ipad.wait_for_selector("text=The board went back to the table's computer")
        assert "shows it again" in ipad.inner_text("#elsewhere-layer"), ipad.inner_text("#elsewhere-layer")
        home.wait_for_selector("#elsewhere-layer", state="hidden", timeout=8000)
        home.wait_for_selector("button.tile")
        ipad.screenshot(path=os.path.join(OUT, "screen-ipad-handed-back.png"))
        home.screenshot(path=os.path.join(OUT, "screen-home-back.png"))
        # The table's computer offers the link again, and the link moves the board to the screen again.
        home.click("#settings-button")
        assert home.locator(".overlay.settings button[data-screen]").count() == 1
        assert home.locator(".overlay.settings button[data-screen-back]").count() == 0
        home.click(".overlay.settings [data-close-overlay]")
        ipad.goto(f"{SCREEN}/board/screen?key={KEY}")
        ipad.wait_for_selector("button.tile")
        home.wait_for_selector("text=The board moved to another screen")

        # Quit from the screen: the table on its computer stops.
        advanced()
        ipad.click(".overlay.advanced button[data-adv=quit]")
        assert "on the table's computer" in ipad.inner_text(".dialog")
        with table_down():
            ipad.click(".dialog button[data-x=yes]")
            ipad.wait_for_selector("text=Game Table has quit")
            proc.wait(timeout=15)
        assert proc.returncode == 0, proc.returncode
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: the board on another screen")
