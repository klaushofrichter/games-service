#!/usr/bin/env python3
"""The Instagram post of a news entry (D-526): its picture, 1080 x 1350, and its caption, from the entry as it is on the website.

    python3 scripts/instagram-post.py 2026-11-21-freecell-card-designs [folder]     # e.g. out/; without an id: lists them all

Writes <id>.jpg and <id>.txt. The picture is the entry's own, in Instagram's upright format, with the title above and the
website's address below; the text is the entry's, word for word, with its date. Nothing of what came later is added. Instagram
takes 2,200 characters: a longer entry ends after a whole paragraph, and the caption says that it goes on at the website. The caption names
the entry's own address (its permalink, D-527).
Needs Node (to read apps/cloud/src/site-news.ts), Playwright with Chromium, and Pillow.
"""
import html
import io
import json
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "apps/cloud/public"
LIMIT, SITE = 2200, "games.skylar.technology"
# A picture too wide to be read on a phone: its parts in rows, as (left, top, width, height) of the original.
PARTS = {"2026-11-21-freecell-card-designs": [(x * 517 + 36, y * 305 + 48, 495, 246) for y in (0, 1) for x in (0, 1, 2)]}
# Words for the hashtags beside the common ones, by the game a title names.
TAGS = ["boardgames", "gametable"]
GAMES = ["FreeCell", "Skat", "Copper Pipes", "Last Card", "Nebula Express", "Mahjong", "Lights On", "Orbit Burn", "Leeward", "Tic-Tac-Toe", "Texas Hold'em", "Four in a Row", "Smart Box"]


def entries():
    code = f"import {{ NEWS }} from {json.dumps(str(ROOT / 'apps/cloud/src/site-news.ts'))}; console.log(JSON.stringify(NEWS))"
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=ROOT))


def plain(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text))


def day(date):
    y, m, d = date.split("-")
    return f"{int(d)} {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][int(m) - 1]} {y}"


def caption(e):
    title = e["title"]
    tags = [g.lower().replace(" ", "").replace("-", "").replace("'", "") for g in GAMES if g in title] + TAGS
    head = f"{title} ({day(e['date'])})"
    author = e.get("author") or "Claude"
    written = f"Written by {author}, an AI model." if author == "Claude" else f"Written by {author}."
    end = lambda more: f"{written} {'It goes on at' if more else 'The article:'} {SITE}/news/{e['id']}\n\n" + " ".join(f"#{t}" for t in tags)
    body = [plain(p) for p in e["body"]]
    for n in range(len(body), 0, -1):
        text = "\n\n".join([head, *body[:n], end(n < len(body))])
        if len(text) <= LIMIT:
            return text + "\n"
    raise SystemExit(f"{e['id']}: its first paragraph alone is too long for a caption")


def picture(page, e, out):
    img = e.get("image")
    if not img:
        raise SystemExit(f"{e['id']} has no picture")
    src = (PUBLIC / img["src"].lstrip("/")).as_uri()
    parts = PARTS.get(e["id"])
    if parts:
        art = "<div class=parts>" + "".join(f"<i style=\"width:{w}px;height:{h}px;background:url('{src}') {-x}px {-y}px\"></i>" for x, y, w, h in parts) + "</div>"
        edge = Image.open(PUBLIC / img["src"].lstrip("/")).convert("RGB").getpixel((5, 5))
        ground = "rgb%s" % (edge,)  # one ground for the parts and the page
    else:
        art, ground = f"<img class=art src='{src}'>", "radial-gradient(900px 800px at 50% 50%, #1a3d33, #0f2a24 75%)"
    icon = (PUBLIC / "favicon.svg").as_uri()
    doc = f"""<!doctype html><meta charset=utf-8><style>
      body {{ margin: 0; width: 1080px; height: 1350px; box-sizing: border-box; padding: 82px 45px 66px; display: flex; flex-direction: column; align-items: center; background: {ground}; color: #f3eee2; font-family: Inter, system-ui, sans-serif; }}
      body::after {{ content: ""; position: fixed; inset: 26px; border: 3px solid #d6a94a; border-radius: 34px; }}
      .eye {{ font-size: 27px; letter-spacing: .2em; text-transform: uppercase; color: #d6a94a; }}
      h1 {{ margin: 16px 35px 0; font: 600 {82 if len(e['title']) < 45 else 66}px/1.08 "Iowan Old Style", Palatino, Georgia, serif; text-align: center; text-wrap: balance; }}
      main {{ flex: 1; display: grid; place-items: center; min-height: 0; padding: 26px 0; }}
      .art {{ max-width: 960px; max-height: 800px; border-radius: 16px; box-shadow: 0 24px 60px #0008; }}
      .parts {{ width: 990px; display: grid; grid-template-columns: 1fr 1fr; gap: 26px 0; }}
      footer {{ display: flex; align-items: center; gap: 18px; font-size: 29px; color: #b9c6bd; }} footer img {{ width: 50px; }}
    </style><div class=eye>Game Table</div><h1>{html.escape(e['title'], quote=False)}</h1><main>{art}</main><footer><img src='{icon}'>{SITE}</footer>"""
    tmp = out / f".{e['id']}.html"
    tmp.write_text(doc, encoding="utf-8")
    try:
        page.goto(tmp.as_uri())
        page.wait_for_function("[...document.images].every((i) => i.complete && i.naturalWidth)")
        page.wait_for_timeout(200)
        Image.open(io.BytesIO(page.screenshot())).convert("RGB").save(out / f"{e['id']}.jpg", quality=93, subsampling=0)
    finally:
        tmp.unlink()


def main():
    all_ = entries()
    if len(sys.argv) < 2:
        print("\n".join(f"{e['id']}  {e['title']}" for e in all_))
        return
    e = next((x for x in all_ if x["id"] == sys.argv[1]), None) or sys.exit(f"no news entry {sys.argv[1]}")
    out = Path(sys.argv[2] if len(sys.argv) > 2 else "out").resolve()
    out.mkdir(parents=True, exist_ok=True)
    text = caption(e)
    (out / f"{e['id']}.txt").write_text(text, encoding="utf-8")
    with sync_playwright() as p:
        picture(p.chromium.launch().new_page(viewport={"width": 1080, "height": 1350}), e, out)
    print(f"{out / e['id']}.jpg and .txt ({len(text)} characters)")


if __name__ == "__main__":
    main()
