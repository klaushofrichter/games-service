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
# Entries without a picture of their own: a plain drawing of what they are about, from their own words.
ART = {
    "2026-12-02-request-to-join": """<div class=draw><p>The code to join at the table</p><div class=code><b>4</b><b>8</b><b>2</b><b>7</b></div><p>or, without a code</p><span class=button>Request to join</span></div>""",
    "2026-12-07-release-notes": """<div class=draw><div class=sheet><h2>v2026.12.07.1</h2><u style="width:82%"></u><u style="width:64%"></u><h3>What changed</h3><u style="width:90%"></u><u style="width:74%"></u><u style="width:83%"></u><h3>Checked at the release</h3><u style="width:58%"></u></div></div>""",
    "2026-12-11-board-hand-back": """<div class=draw><div class=screens><i class=pad><span>iPad or TV</span></i><em>&#8594;</em><i class=table><span>The table</span></i></div><span class=button>Back to the table&rsquo;s computer</span></div>""",
}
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
    if not img and e["id"] not in ART:
        raise SystemExit(f"{e['id']} has no picture, and none in ART")
    src = (PUBLIC / img["src"].lstrip("/")).as_uri() if img else ""
    parts = PARTS.get(e["id"])
    if parts:
        art = "<div class=parts>" + "".join(f"<i style=\"width:{w}px;height:{h}px;background:url('{src}') {-x}px {-y}px\"></i>" for x, y, w, h in parts) + "</div>"
        edge = Image.open(PUBLIC / img["src"].lstrip("/")).convert("RGB").getpixel((5, 5))
        ground = "rgb%s" % (edge,)  # one ground for the parts and the page
    else:
        art, ground = f"<img class=art src='{src}'>" if img else ART[e["id"]], "radial-gradient(900px 800px at 50% 50%, #1a3d33, #0f2a24 75%)"
    icon = (PUBLIC / "favicon.svg").as_uri()
    doc = f"""<!doctype html><meta charset=utf-8><style>
      body {{ margin: 0; width: 1080px; height: 1350px; box-sizing: border-box; padding: 82px 45px 66px; display: flex; flex-direction: column; align-items: center; background: {ground}; color: #f3eee2; font-family: Inter, system-ui, sans-serif; }}
      body::after {{ content: ""; position: fixed; inset: 26px; border: 3px solid #d6a94a; border-radius: 34px; }}
      .eye {{ font-size: 27px; letter-spacing: .2em; text-transform: uppercase; color: #d6a94a; }}
      h1 {{ margin: 16px 35px 0; font: 600 {82 if len(e['title']) < 45 else 66}px/1.08 "Iowan Old Style", Palatino, Georgia, serif; text-align: center; text-wrap: balance; }}
      main {{ flex: 1; display: grid; place-items: center; min-height: 0; padding: 26px 0; }}
      .art {{ max-width: 960px; max-height: 800px; border-radius: 16px; box-shadow: 0 24px 60px #0008; }}
      .parts {{ width: 990px; display: grid; grid-template-columns: 1fr 1fr; gap: 26px 0; }}
      .draw {{ display: flex; flex-direction: column; align-items: center; gap: 44px; }} .draw p {{ margin: 0; font-size: 36px; color: #d5dcd3; }}
      .code {{ display: flex; gap: 26px; }} .code b {{ width: 170px; height: 220px; display: grid; place-items: center; border-radius: 26px; background: #f3eee2; color: #16332b; font: 700 150px/1 Inter, sans-serif; box-shadow: 0 18px 44px #0007; }}
      .button {{ padding: 30px 60px; border-radius: 99px; background: #d6a94a; color: #1b1407; font-size: 42px; font-weight: 700; box-shadow: 0 14px 34px #0006; }}
      .sheet {{ width: 660px; padding: 56px 64px 64px; border-radius: 20px; background: #f3eee2; color: #16332b; box-shadow: 0 24px 60px #0008; }} .sheet h2 {{ margin: 0 0 34px; font: 700 62px/1 ui-monospace, "DejaVu Sans Mono", monospace; }} .sheet h3 {{ margin: 44px 0 24px; font-size: 34px; }} .sheet u {{ display: block; height: 18px; margin: 16px 0; border-radius: 9px; background: #c5cfc4; }}
      .screens {{ display: flex; align-items: center; gap: 44px; margin-bottom: 30px; }} .screens i {{ display: grid; place-items: center; font-style: normal; font-size: 34px; border-radius: 26px; box-shadow: 0 18px 44px #0007; }} .screens em {{ font: 700 110px/1 Inter, sans-serif; color: #d6a94a; }}
      .pad {{ width: 290px; height: 220px; border: 16px solid #0b1512; background: #24463d; color: #b9c6bd; }} .table {{ width: 400px; height: 260px; border: 26px solid #9a6a3a; background: #1f6b52; color: #fff; }}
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
