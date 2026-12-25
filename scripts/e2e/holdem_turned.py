"""Check of Hold'em's board from every side (D-468): facing south and north (the table's own board), east and west (a remote
player at a short side, whose board the platform turns by a quarter), with eight players, while betting and at results; and betting with one's chips on the board from every side.
  python3 scripts/e2e/holdem_turned.py out/

The game's own board module draws made-up views, without a table. In each: no words lie on words, no player's cards or chips
are covered by the shared cards or the words, everything is on the board, and what is for the reader is turned to them.
"""
import json, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MIME = {".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp3": "audio/mpeg"}


def serve(route):
    path = route.request.url.split("x.test")[1].split("?")[0]
    file = ROOT + (path if path.startswith("/games/") else "/apps/table-host/public" + path)
    if path == "/":
        route.fulfill(body='<!doctype html><link rel=stylesheet href=/shared/theme.css><body style="margin:0"><div id=b style="position:absolute;inset:0;width:1920px;height:1080px"></div>', content_type="text/html")
    elif os.path.isfile(file):
        route.fulfill(path=file, content_type=MIME.get(os.path.splitext(file)[1], "text/plain"))
    else:
        route.fulfill(status=404, body="")


EDGES = ["south", "south", "south", "west", "north", "north", "north", "east"]
NAMES = ["Alexandra", "Emma (AI)", "Maximilian", "Leo (AI)", "Ida (AI)", "Tom (AI)", "Nora (AI)", "Paul (AI)"]


def view(**more):
    players = [dict(seat=i, name=n, stack=1200 + 35 * i, bet=0, dealt=True, folded=False, allIn=False, place=i + 1, character=None, face=None, habits={}) for i, n in enumerate(NAMES)]
    v = dict(phase="betting", street="turn", hand=19, hands=20, smallBet=40, dealer=2, board=["Th", "Jd", "Qh", "Ks"], pot=1240, toAct=2, currentBet=160, may=None, lastAction=None, log=[1], free=False,
             journey=dict(leg=4, legs=5, left=1, next=60), over=False, players=players, result=None, held=False, turnSeconds=0, showdownSeconds=10, showing=[], sign=False, signSeconds=0, showFolded=True, rest={}, ready=[])
    v.update(more)
    return v


betting = view()
for p in betting["players"]:
    p["bet"] = 160
betting["lastAction"] = dict(seat=1, action="raise", amount=160)
for k in (3, 5, 6):
    betting["players"][k].update(folded=True, bet=0)
betting["may"] = dict(fold=True, check=False, call=160, free=None, raiseKind="raise")
betting["may"]["raise"] = 240
best = ["7h", "7d", "7s", "Kh", "Kc"]
shown = {"2": ["7s", "Kc"], "0": ["7c", "9h"], "7": ["Ah", "Qh"], "4": ["2c", "2d"]}
won = dict(seat=2, amount=1240, hand="Full house", says="a full house, sevens over kings", why="beats Alexandra's full house, sevens over nines", best=best)
result = lambda winners: view(phase="handOver", street="river", toAct=None, board=["7h", "7d", "Kh", "9s", "3h"], result=dict(byFold=False, shown=shown, winners=winners),
                              showing=[dict(seat=int(s), cards=c, says="full house, sevens over kings", best=best, score=[6], folded=False) for s, c in shown.items()] + [dict(seat=int(s), cards=c, says="pair of sevens", best=[], score=[1], folded=True) for s, c in rest.items()], rest=rest)
rest = {"1": ["Js", "4c"], "3": ["Tc", "8s"], "5": ["As", "5d"], "6": ["Qc", "6s"]}
folded = lambda v: v | dict(players=[p | dict(folded=str(p["seat"]) in rest) for p in v["players"]])
sign = view(sign=True, phase="betting", street="preflop", hand=5, smallBet=20, toAct=None, board=[], currentBet=20, pot=30, journey=dict(leg=1, legs=5, left=3, next=30))
VIEWS = {"betting": betting, "sign": sign, "result": result([won]), "shared": result([won | dict(amount=620), won | dict(seat=0, amount=620)]), "side-pot": result([won, won | dict(seat=7, amount=80, says="a pair of aces", why="beats Ida's pair of twos")])}
VIEWS["result"] = folded(VIEWS["result"])

MOUNT = """async ([v, rot, E]) => {
  const kit = await import('/shared/board-kit.js'), m = await import('/games/holdem/board.js');
  const d = m.mount(document.getElementById('b'), { skipTimer: async () => ({ ok: true }), act: async (...a) => ((window.acts ??= []).push(a), { ok: true }), assetUrl: (p) => '/games/holdem/assets/' + p });
  d.update(v, v.events ?? [], { players: v.players.map((p) => ({ ...p, id: 'p' + p.seat, connected: true, kind: 'ai', color: kit.SEAT_COLORS[p.seat] })), seatEdges: E, seatPositions: kit.seatPositions(E), rotation: rot, prefs: {}, settings: {}, timers: { next: 9000 }, now: 0, receivedAt: performance.now(), controlSeats: [v.toAct ?? 2], boardControl: true, sound: false });
}"""
CHECK = """(rot) => {
  const bad = [], over = (p, q, k = 1) => p.width && q.width && p.left < q.right - k && q.left < p.right - k && p.top < q.bottom - k && q.top < p.bottom - k;
  const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const see = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const name = (e) => `${e.className} "${e.textContent.trim().slice(0, 24)}"`;
  const texts = see('.he-pot span:not([class]), .he-potsays, .he-msg, .he-verdict.far, .he-next, .he-pause, .he-knock, .he-bet > span:last-child, .he-act, .kit-plate, .he-count, .he-dealer').filter((e) => e.textContent.trim());
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (!a.contains(b) && !b.contains(a) && over(words(a), words(b))) bad.push(name(a) + ' on ' + name(b)); }));
  const things = see('.he-hole .gtc, .he-stack .he-pile, .he-bet .he-pile, .he-face'), middle = see('.he-board .gtc, .he-muck, .he-potsays, .he-msg, .he-verdict.far, .he-pot, .he-next, .he-pause, .he-count');
  for (const t of things) for (const m of middle) if (over(t.getBoundingClientRect(), m.matches('.gtc, .he-muck') || m.tagName === 'BUTTON' ? m.getBoundingClientRect() : words(m), 2)) bad.push(name(m) + ' covers ' + t.className);
  for (const m of see('.he-board .gtc')) for (const t of texts) if (over(m.getBoundingClientRect(), words(t), 2)) bad.push(name(t) + ' on a shared card');
  for (const e of [...texts, ...things, ...see('.he-board .gtc')]) { const b = e.getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > 1920 || b.bottom > 1080) bad.push(name(e) + ' off the board'); }
  // No words on the brass line of the felt (car.webp), straight above and below the middle.
  if (rot % 180 === 0) for (const t of see('.he-pot span:not([class]), .he-potsays, .he-msg, .he-verdict, .he-next')) { const r = words(t); for (const y of [348, 356, 724, 732]) if (r.width && r.top + 4 < y && r.bottom - 4 > y) bad.push(name(t) + ' on the brass line'); }
  for (const c of see('.he-sign')) { const b = c.getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > 1920 || b.bottom > 1080) bad.push('the sign is off the board'); }
  for (const c of see('.he-count')) for (const e of c.children) if (e.scrollWidth > e.clientWidth + 1) bad.push(name(e) + ' runs over its sign');
  // Turned to the reader: the way "down" goes on the shared cards.
  const a = Math.round(Math.atan2(...(([m]) => [m.b, m.a])([new DOMMatrix(getComputedStyle(document.querySelector('.he-center')).transform)])) * 180 / Math.PI);
  if (((a - rot) % 360 + 360) % 360) bad.push(`turned ${a}, not ${rot}`);
  return bad;
}"""

failed = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for rot, side in ((0, "south"), (180, "north"), (90, "west"), (-90, "east")):
        for what, v in VIEWS.items():
            g = b.new_page(viewport={"width": 1920, "height": 1080})
            g.on("pageerror", lambda e: failed.append(f"{side} {what}: {e}"))
            g.route("http://x.test/**", serve)
            g.goto("http://x.test/")
            g.evaluate(MOUNT, [json.loads(json.dumps(v)), rot, EDGES])
            g.wait_for_timeout(900)
            for w in g.evaluate(CHECK, rot):
                failed.append(f"{side} {what}: {w}")
            if what != "shared":
                g.screenshot(path=os.path.join(OUT, f"holdem-{side}-{what}.png"))
            if what == "result":
                g.locator(".he-below .he-pause").click()
                g.wait_for_timeout(700)
                r = g.evaluate("(() => { const e = document.querySelector('.he-look'), r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth]; })()")
                if r[0] < 0 or r[1] < 0 or r[2] > 1920 or r[3] > 1080 or r[4] > 1 or r[5] > 1:
                    failed.append(f"{side}: the closer look does not fit: {r}")
                g.screenshot(path=os.path.join(OUT, f"holdem-{side}-look.png"))
            g.close()
    # Chips in the finger: to the right of the cards they call, in the middle there is a place for each size.
    for free in (False, True):
        for seat, rot in ((2, 0), (3, 90), (5, 0), (7, 0)):
            v = view(toAct=seat, free=free, may=dict(fold=True, check=False, call=160, raiseKind="raise", raise_=None, free=dict(min=320, max=3200) if free else None))
            v["may"]["raise"] = 320 if free else 240
            g = b.new_page(viewport={"width": 1920, "height": 1080})
            g.on("pageerror", lambda e: failed.append(f"chips {seat}: {e}"))
            g.route("http://x.test/**", serve)
            g.goto("http://x.test/")
            g.evaluate(MOUNT, [json.loads(json.dumps(v)), rot, EDGES])
            g.wait_for_timeout(700)
            mid = lambda sel: (lambda r: (r["x"] + r["width"] / 2, r["y"] + r["height"] / 2))(g.locator(sel).bounding_box())
            x, y = mid(f'.he-spot[data-seat="{seat}"] .he-stack .he-pile')
            says = None
            for k in range(5 if free else 2):  # to call, then the sizes from the smallest raise to everything
                g.mouse.move(x, y)
                g.mouse.down()
                g.mouse.move(x + 20, y + 20, steps=3)
                says = says or g.locator(".he-zone").all_text_contents()
                at = mid(f".he-zone:nth-child({k + 1})")
                g.mouse.move(at[0], at[1], steps=6)
                if g.locator(".he-zone.on").all_text_contents() != [says[k]] or not g.inner_text(".he-hint").endswith(says[k]) or g.locator(".he-glows .on").count() != 1:
                    failed.append(f"chips {seat}: over {says[k]}, lit {g.locator('.he-zone.on').all_text_contents()}")
                if k == 1:
                    g.screenshot(path=os.path.join(OUT, f"holdem-chips-{'free' if free else 'fixed'}-{seat}.png"))
                    words = [q.bounding_box() for q in g.locator(".he-zone:not(.on)").all()]
                    for i, q in enumerate(words):
                        if any(q["x"] < o["x"] + o["width"] and o["x"] < q["x"] + q["width"] and q["y"] < o["y"] + o["height"] and o["y"] < q["y"] + q["height"] for o in words[i + 1:]):
                            failed.append(f"chips {seat}: words over words")
                g.mouse.up()
            # One's cards: into the middle, or onto the folded ones, to fold; they grow on the way.
            x, y = mid(f'.he-spot[data-seat="{seat}"] .he-hole')
            for to in ("middle", "pile"):
                g.mouse.move(x, y)
                g.mouse.down()
                g.mouse.move(x + 20, y + 20, steps=3)
                small = g.locator(".he-fly .gtc").last.bounding_box()["height"]
                at = (960, 560) if to == "middle" else mid(".he-zone")
                g.mouse.move(*at, steps=6)
                if g.inner_text(".he-hint") != "Fold" or g.locator(".he-fly .gtc").last.bounding_box()["height"] <= small:
                    failed.append(f"cards {seat} to the {to}: {g.inner_text('.he-hint')}")
                g.screenshot(path=os.path.join(OUT, f"holdem-fold-{seat}.png"))
                g.mouse.up()
            acts = g.evaluate("window.acts")
            want = [[seat, "call", {}]] + [[seat, "raise", dict(to=to) if to else {}] for to in ((320, 880, 1560, 3200) if free else (0,))]
            want += [[seat, "fold", {}]] * 2
            if acts != want:
                failed.append(f"chips {seat}: did {acts}, not {want}")
            g.close()
    b.close()
for f in failed:
    print("  " + f)
assert not failed, f"{len(failed)} problems"
print("PASS holdem_turned: four sides, betting, results and the closer look")
