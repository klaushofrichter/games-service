"""Draws the packages' icons from the website's icon (apps/cloud/public/favicon.svg), D-518. Run it again when that changes.
  python3 scripts/package/icons/make.py      (needs Pillow and Playwright's Chromium)
game-table.ico: the Windows shortcuts and installer; game-table.icns: the macOS app; game-table.png: a Linux menu entry.
"""
import io, os
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SVG = open(os.path.join(HERE, "../../../apps/cloud/public/favicon.svg")).read()


def draw(page, size, margin=0.0):
    """The icon at `size` px, each size drawn anew, so that small ones stay crisp; `margin`: free space on each side."""
    edge = round(size * margin)
    page.set_viewport_size({"width": size, "height": size})
    page.set_content(f"<style>body{{margin:{edge}px}}svg{{display:block;width:{size - 2 * edge}px;height:{size - 2 * edge}px}}</style>{SVG}")
    return Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert("RGBA")


with sync_playwright() as p:
    page = p.chromium.launch().new_page()
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    all_ = [draw(page, s) for s in sizes]
    all_[-1].save(os.path.join(HERE, "game-table.ico"), sizes=[(s, s) for s in sizes], append_images=all_[:-1], bitmap_format="bmp")
    all_[-1].save(os.path.join(HERE, "game-table.png"), optimize=True)
    # (macOS icons have some air round them)
    mac = {s: draw(page, s, 0.08) for s in (32, 64, 128, 256, 512, 1024)}
    kinds = {b"ic11": 32, b"ic12": 64, b"ic07": 128, b"ic13": 256, b"ic08": 256, b"ic14": 512, b"ic09": 512, b"ic10": 1024}
    body = b""
    for kind, s in kinds.items():
        f = io.BytesIO()
        mac[s].save(f, "PNG", optimize=True)
        body += kind + (len(f.getvalue()) + 8).to_bytes(4, "big") + f.getvalue()
    with open(os.path.join(HERE, "game-table.icns"), "wb") as f:
        f.write(b"icns" + (len(body) + 8).to_bytes(4, "big") + body)
