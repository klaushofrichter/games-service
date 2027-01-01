"""Browser check of the USB stick's page for its computer, *This computer* (D-417), on a laptop's screen. The page alone,
without a stick: no Wi-Fi, no sound; the starter is a stand-in.
  python3 scripts/e2e/computer_page.py out/

- *Type it on a phone* brings the QR code into view at once, whole (D-575);
- every other form leads back to its own part of the page, with its answer in view.
"""
import os, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
from common import errors, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PAGE = os.path.join(ROOT, "scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs")
PORT = 8176
work = tempfile.mkdtemp(prefix="computer-page-")
starter = os.path.join(work, "starter")
with open(starter, "w") as f:
    f.write("#!/bin/sh\necho '{\"savedKey\":false,\"packages\":[]}'\n")
os.chmod(starter, 0o755)
# (A network address for the phone's code, also on a machine without one on a local network.)
net = os.path.join(work, "net.mjs")
with open(net, "w") as f:
    f.write("import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; os.networkInterfaces = () => ({ eth0: [{ family: 'IPv4', address: '192.168.1.20', internal: false }] }); syncBuiltinESMExports();\n")
proc = subprocess.Popen(["node", "--import", net, PAGE, "--port", str(PORT), "--phone-port", str(PORT + 1), "--starter", starter], env={**os.environ, "HOME": work})


def up():
    try:
        return urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=5).status == 200
    except OSError:
        return False


IN_VIEW = "(e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height > 0; }"
try:
    wait(up, 20, "the page")
    with sync_playwright() as p:
        page = p.chromium.launch().new_page(viewport={"width": 1366, "height": 768})
        watch(page, "computer page")
        page.goto(f"http://127.0.0.1:{PORT}/")
        assert page.evaluate("() => document.documentElement.scrollHeight > 2 * innerHeight"), "the page is short: nothing to check"
        page.locator("button", has_text="Type it on a phone").click()
        page.locator("#phone svg").wait_for()
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT, "computer-page-phone.png"))
        assert page.locator("#phone").evaluate(IN_VIEW), f"the QR code is out of view: {page.locator('#phone').bounding_box()}"
        page.wait_for_timeout(2000)  # (the page looks for news meanwhile)
        assert page.locator("#phone").evaluate(IN_VIEW), "the QR code went out of view again"
        page.locator("#phone button", has_text="Close").click()
        page.locator("#phone").wait_for(state="detached")
        assert page.locator("button", has_text="Type it on a phone").evaluate(IN_VIEW), "closing the code leads away from the private games"
        # A wrong key, and another keyboard: the answer stands where the form is.
        page.fill("input[name=key]", "nonsense")
        page.locator("button", has_text="Download").click()
        said = page.locator(".msg", has_text="That is not a game key")
        said.wait_for()
        assert said.evaluate(IN_VIEW) and page.locator("input[name=key]").evaluate(IN_VIEW), "the answer about the key is out of view"
        page.locator("form[action='/keyboard'] button").click()
        said = page.locator("#keyboard + .msg")
        said.wait_for()
        assert said.evaluate(IN_VIEW), "the answer about the keyboard is out of view"
        page.screenshot(path=os.path.join(OUT, "computer-page-keyboard.png"))
finally:
    proc.terminate()
if errors:
    print("\n".join(errors))
    sys.exit(1)
print("computer-page: ok")
