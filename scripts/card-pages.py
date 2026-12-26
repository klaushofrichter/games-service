"""The pages of the card library (docs/cards/): every card of every design as pictures, to look through on GitHub (D-469).
  python3 scripts/card-pages.py

Writes docs/cards/README.md, a page and a sheet for each design, and the backs. Run it after a change of the library's looks.
Needs: playwright with Chromium, Pillow.
"""
import io, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT, PUBLIC = os.path.join(ROOT, "docs", "cards"), os.path.join(ROOT, "apps", "table-host", "public")
MIME = {".js": "text/javascript", ".css": "text/css", ".webp": "image/webp"}
MORE = {  # what the short hint leaves out
    "classic": "Large signs in the corners, and figures like coloured woodcuts. Made for Hold'em.",
    "modern": "No pictures at all: the sign and the suit, as large as they get. Clubs are green, diamonds blue, hearts red, spades black.",
    "travel": "Each suit is a journey with its own colour: clubs the mountain lake, diamonds the desert, hearts the south and the tulip fields, spades the night at sea. The jokers are at the circus.",
    "sky": "The numbers are constellations, the figures drawn on a star chart.",
    "english": "The figures are Dmitry Fomin's English pattern, given to the public domain.",
    "berlin": "The figures of German Skat cards: B is the Bube (jack), D the Dame (queen), K the König (king).",
    "mosaic": "Tiled figures with gold edges, the same in all four suits.",
    "botanical": "The rank is a flower, from the daisy (ace) to the sunflower (king). The joker is a heartsease.",
    "linea": "Round corners and one line for everything. The corner stays red or black, the drawing has its suit's own colour.",
    "speakeasy": "The jack serves, the queen dances, the king sits in the corner. The joker does tricks.",
}


def serve(route):
    path = route.request.url.split("x.test")[1]
    if path == "/":
        route.fulfill(body="<!doctype html><link rel=stylesheet href=/shared/theme.css><link rel=stylesheet href=/shared/cards.css><body>", content_type="text/html")
    else:
        route.fulfill(path=PUBLIC + path, content_type=MIME.get(os.path.splitext(path)[1], "text/plain"))


DRAW = """async ([designs, cards, columns, w, backs]) => {
  const { cardSet, BACKS } = await import('/shared/cards.js');
  document.body.style.cssText = `margin:0;padding:14px;background:#2d5a48;display:grid;grid-template-columns:repeat(${columns},${w}px);gap:12px;--w:${w}px;width:max-content;min-height:0;height:max-content;align-content:start;overflow:visible`;
  document.body.innerHTML = designs.flatMap((d) => { const set = cardSet({ designs: [d], jokers: 2, backs: BACKS.map((b) => b.id) }); return cards.map((c) => c.startsWith('back:') ? set.card('back', { back: c.slice(5) }) : set.card(c)); }).join('');
  await new Promise((r) => setTimeout(r, 900));
}"""
SUITS = {"c": "Clubs", "d": "Diamonds", "h": "Hearts", "s": "Spades"}
RANKS = "A23456789TJQK"

os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 1700, "height": 900})
    g.route("http://x.test/**", serve)
    g.goto("http://x.test/")
    designs = g.evaluate("async () => (await import('/shared/cards.js')).DESIGNS")
    backs = g.evaluate("async () => (await import('/shared/cards.js')).BACKS")

    def shot(name, *args):
        g.evaluate(DRAW, list(args))
        box = g.evaluate("(() => { const r = document.body.getBoundingClientRect(); return [r.width, r.height]; })()")
        g.set_viewport_size({"width": round(box[0]), "height": round(box[1])})
        i = Image.open(io.BytesIO(g.screenshot())).convert("RGB")
        i.save(os.path.join(OUT, name + ".webp"), quality=84, method=6)

    ids = [d["id"] for d in designs]
    shot("overview", ids, ["As", "Kh", "Qc", "Jd", "Ts", "X1"], 6, 130)
    shot("backs", ["classic"], [f"back:{x['id']}" for x in backs], len(backs), 200)
    shot("plain-backs", ids, ["back:plain"], len(ids), 110)
    for d in designs:
        shot(d["id"], [d["id"]], [r + s for s in SUITS for r in RANKS] + ["X1", "X2"], 13, 116)
        shot(f"{d['id']}-large", [d["id"]], ["Ac", "Kd", "Qh", "Js", "X1"], 5, 240)
    b.close()

head = "Written by `scripts/card-pages.py`. "
for k, d in enumerate(designs):
    before, after = designs[k - 1], designs[(k + 1) % len(designs)]
    open(os.path.join(OUT, d["id"] + ".md"), "w").write(f"""# {d['name']}

[All designs](README.md) · before: [{before['name']}]({before['id']}.md) · next: [{after['name']}]({after['id']}.md)

{d['hint']} {MORE.get(d['id'], '')}

![Five cards of the design {d['name']}: ace of clubs, king of diamonds, queen of hearts, jack of spades, joker]({d['id']}-large.webp)

## All cards

Clubs, diamonds, hearts and spades from the ace to the king, and the two jokers.

![All 52 cards and two jokers of the design {d['name']}]({d['id']}.webp)

In a game: `cardSet({{ designs: ["{d['id']}"] }})`.
""")
rows = "\n".join(f"| [{d['name']}]({d['id']}.md) | `{d['id']}` | {d['hint']} |" for d in designs)
listed = "\n".join(f"- **{x['name']}** (`{x['id']}`): {x['hint']}" for x in backs)
open(os.path.join(OUT, "README.md"), "w").write(f"""# The card library

Playing cards for all games of Game Table: {len(designs)} designs, each with 52 cards and jokers, and backs to go with them. A game says how
many cards it plays with and which designs it offers; it may leave out cards, put another picture on one, or add its own.
How: [Playing cards](../developers/game-development.md#playing-cards) in the developer guide. The code is
[`apps/table-host/public/shared/cards.js`](../../apps/table-host/public/shared/cards.js) (D-469).

## Designs

| Design | Name in the code | |
|---|---|---|
{rows}

One row for each, in this order: ace of spades, king of hearts, queen of clubs, jack of diamonds, ten of spades, joker.

![Six cards of every design](overview.webp)

## Backs

{listed}

![The backs](backs.webp)

The plain back has a colour for each design:

![The plain back in the colours of all designs](plain-backs.webp)

## Where the pictures come from

See [the note beside them](../../apps/table-host/public/shared/cards/README.md).

<sub>{head}Run it again after a change of the library's looks.</sub>
""")
print(f"{len(designs)} designs, {sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024} KB in docs/cards")
