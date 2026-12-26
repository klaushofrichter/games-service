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
    players = [dict(seat=i, name=n, stack=1200 + 35 * i, bet=0, dealt=True, folded=False, allIn=False, place=i + 1, character=None, face=("colonel", None, "sharp", "cook", "author", None, "countess", "tenor")[i], out=False, habits={}) for i, n in enumerate(NAMES)]
    v = dict(phase="betting", street="turn", hand=19, hands=20, smallBet=40, dealer=2, board=["Th", "Jd", "Qh", "Ks"], pot=1240, toAct=2, currentBet=160, may=None, lastAction=None, log=[1], free=False,
             journey=dict(leg=4, legs=5, left=1, next=60), over=False, players=players, result=None, held=False, turnSeconds=0, showdownSeconds=10, showing=[], sign=False, signSeconds=0, showFolded=True, rest={}, ready=[], blinds={}, ending=None)
    v["journey"].setdefault("parts", [{"from": 4 * k + 1, "to": 4 * k + 4, "bet": b} for k, b in enumerate((10, 20, 30, 40, 60))])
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
VIEWS = {"betting": betting, "sign": sign, "result": result([won]), "shared": result([won | dict(amount=620, equal=True), won | dict(seat=0, amount=620, equal=True)]), "side-pot": result([won, won | dict(seat=7, amount=80, side=True, says="a pair of aces", why="beats Ida's pair of twos")])}
# The same words for two hands that are not equal: each names the card that makes the difference (D-478).
VIEWS["same-name"] = result([won | dict(amount=645, says="a pair of eights", beside="a ten", why="Alexandra has a pair of eights too, but a ten beside it beats a seven"), won | dict(seat=0, amount=170, side=True, says="a pair of eights", beside="a seven", why="Paul has a pair of eights too, but a queen beside it beats a jack")])
VIEWS["same-name"]["result"]["pots"] = [
    dict(amount=660, paid={"2": 215, "0": 215, "7": 215, "3": 15}, upTo=215, allIn=[2], can=[2, 0, 7], won={"2": 660}, says="a pair of eights", why="Alexandra has a pair of eights too, but a ten beside it beats a seven"),
    dict(amount=170, paid={"0": 85, "7": 85}, upTo=300, allIn=[], can=[0, 7], won={"0": 170}, says="a pair of eights", why="Paul has a pair of eights too, but a queen beside it beats a jack")]
VIEWS["same-name"]["result"]["back"] = dict(seat=0, amount=20)
VIEWS["result"] = folded(VIEWS["result"])
# What nobody matched went back (D-477), and two hands that win are two lines.
VIEWS["result"]["result"]["back"] = dict(seat=0, amount=20)
# Somebody is ready: the button says so and is as large as before.
VIEWS["ready"] = VIEWS["result"] | dict(ready=[0], people=[0, 1, 2])
ends = [3100, 0, 5400, 260, 900, 0, 0, 340]
VIEWS["over"] = view(phase="handOver", over=True, street="river", toAct=None, board=VIEWS["result"]["board"], result=VIEWS["result"]["result"], showing=[],
                     players=[p | dict(stack=n, out=n == 0, place=1 + sum(m > n for m in ends)) for p, n in zip(view()["players"], ends)],
                     ending=dict(trail=[[1250] * 8, [1500, 900, 1900, 1100, 1250, 1000, 1250, 1100], [2400, 300, 3300, 700, 1200, 400, 600, 1100], ends], highlights=[dict(what="Best hand", value="four of a kind", seats=[2]), dict(what="Biggest pot", value="1240", seats=[0])]))

MOUNT = """async ([v, rot, E, both = true]) => {
  const kit = await import('/shared/board-kit.js'), m = await import('/games/holdem/board.js');
  const d = m.mount(document.getElementById('b'), { skipTimer: async () => ({ ok: true }), act: async (...a) => ((window.acts ??= []).push(a), { ok: true }), assetUrl: (p) => '/games/holdem/assets/' + p });
  d.update(v, v.events ?? [], { players: v.players.map((p) => ({ ...p, id: 'p' + p.seat, connected: true, kind: v.people?.includes(p.seat) ? 'human' : 'ai', color: kit.SEAT_COLORS[p.seat] })), seatEdges: E, seatPositions: kit.seatPositions(E), rotation: rot, prefs: { bothSides: both }, settings: {}, timers: { next: 9000 }, now: 0, receivedAt: performance.now(), controlSeats: [v.toAct ?? 2], boardControl: true, sound: false });
}"""
CHECK = """(rot) => {
  const bad = [], over = (p, q, k = 1) => p.width && q.width && p.left < q.right - k && q.left < p.right - k && p.top < q.bottom - k && q.top < p.bottom - k;
  const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const see = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const name = (e) => `${e.className} "${e.textContent.trim().slice(0, 24)}"`;
  const texts = see('.he-final .words, .he-final li, .he-pot span:not([class]), .he-potsays, .he-msg, .he-verdict.far, .he-next, .he-pause, .he-knock, .he-bet > span:last-child, .he-act, .kit-plate, .he-count, .he-dealer').filter((e) => e.textContent.trim());
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (!a.contains(b) && !b.contains(a) && over(words(a), words(b))) bad.push(name(a) + ' on ' + name(b)); }));
  const things = see('.he-hole .gtc, .he-stack .he-pile, .he-bet .he-pile, .he-face'), middle = see('.he-board .gtc, .he-muck, .he-potsays, .he-msg, .he-verdict.far, .he-pot, .he-next, .he-pause, .he-count');
  for (const t of things) for (const m of middle) if (over(t.getBoundingClientRect(), m.matches('.gtc, .he-muck') || m.tagName === 'BUTTON' ? m.getBoundingClientRect() : words(m), 2)) bad.push(name(m) + ' covers ' + t.className);
  for (const m of see('.he-board .gtc')) for (const t of texts) if (over(m.getBoundingClientRect(), words(t), 2)) bad.push(name(t) + ' on a shared card');
  for (const e of [...texts, ...things, ...see('.he-board .gtc')]) { const b = e.getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > 1920 || b.bottom > 1080) bad.push(name(e) + ' off the board'); }
  // What the players own: no chip on the wooden frame, on cards, bets, words or the dealer's button.
  const at = (x, y) => { const cx = Math.max(416, Math.min(1504, x)), cy = Math.max(416, Math.min(664, y)); return x < 176 || x > 1744 || y < 176 || y > 904 ? 999 : (x < 416 || x > 1504) && (y < 416 || y > 664) ? Math.hypot(x - cx, y - cy) : 0; };
  const solid = see('.he-hole .gtc, .he-bet .he-pile, .he-board .gtc, .he-muck .gtc, .he-dealer, .kit-plate, .he-final').map((e) => [e, e.getBoundingClientRect()]).concat(texts.filter((e) => !e.matches('.he-dealer, .kit-plate')).map((e) => [e, words(e)]));
  for (const h of see('.he-heaped .he-chip')) if (h.closest('.he-stack')) {
    const b = h.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, r = 16, seat = h.closest('.he-spot').dataset.seat;
    if (x - r < 178 || x + r > 1742 || y - r < 178 || y + r > 902 || at(x, y) + r > 238) bad.push(`a chip of seat ${seat} on the frame`);
    for (const [e, q] of solid) { const dx = Math.max(q.left - x, 0, x - q.right), dy = Math.max(q.top - y, 0, y - q.bottom); if (q.width && Math.hypot(dx, dy) < r - 1.5) bad.push(`a chip of seat ${seat} on ${name(e)}`); }
  }
  for (const p of see('.he-final > .won .pic')) for (const t of see('.he-final .words > *')) if (over(p.getBoundingClientRect(), words(t))) bad.push(name(t) + ' on the picture of who won');
  for (const e of see('.he-won h3, .he-won p')) if (rot % 180 === 0 && words(e).height > 46) bad.push(name(e) + ' takes two lines');
  // No words on the brass line of the felt (car.webp), straight above and below the middle.
  if (rot % 180 === 0) for (const t of see('.he-pot span:not([class]), .he-potsays, .he-msg, .he-verdict, .he-next')) { const r = words(t); for (const y of [348, 356, 724, 732]) if (r.width && r.top + 4 < y && r.bottom - 4 > y) bad.push(name(t) + ' on the brass line'); }
  for (const t of see('.he-won h3')) if (parseFloat(getComputedStyle(t).fontSize) < 16) bad.push('who won is told in letters of ' + getComputedStyle(t).fontSize);
  for (const c of see('.he-sign')) { const b = c.getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > 1920 || b.bottom > 1080) bad.push('the sign is off the board'); }
  for (const c of see('.he-count')) for (const e of c.children) if (e.scrollWidth > e.clientWidth + 1) bad.push(name(e) + ' runs over its sign');
  // Turned to the reader: the way "down" goes on the shared cards.
  const a = Math.round(Math.atan2(...(([m]) => [m.b, m.a])([new DOMMatrix(getComputedStyle(document.querySelector('.ended .he-final') ?? document.querySelector('.he-center')).transform)])) * 180 / Math.PI);
  if (((a - rot) % 360 + 360) % 360) bad.push(`turned ${a}, not ${rot}`);
  return bad;
}"""

failed = []
with sync_playwright() as p:
    b = p.chromium.launch()
    # With the words for both long sides, and for the side the board faces alone (as the table has it at first).
    for both, rot, side in [(b_, r_, s_ if b_ else f"{s_}-one") for b_ in (True, False) for r_, s_ in ((0, "south"), (180, "north"), (90, "west"), (-90, "east"))]:
        for what, v in VIEWS.items():
            g = b.new_page(viewport={"width": 1920, "height": 1080})
            g.on("pageerror", lambda e: failed.append(f"{side} {what}: {e}"))
            g.route("http://x.test/**", serve)
            g.goto("http://x.test/")
            g.evaluate(MOUNT, [json.loads(json.dumps(v)), rot, EDGES, both])
            g.wait_for_timeout(900 if what != "over" else 1200)
            for w in g.evaluate(CHECK, rot):
                failed.append(f"{side} {what}: {w}")
            n = g.evaluate("(q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).length", ".he-count, .he-says.far, .he-after.far, .he-final .half")
            if not both and n != 1 or both and rot % 180 == 0 and n < 2:
                failed.append(f"{side} {what}: {n} places with words")
            words = [r for r in g.evaluate("[...document.querySelectorAll('.he-below .he-won h3')].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, parseFloat(getComputedStyle(e).fontSize)]; })")]
            if what == "result" and "20 back to Alexandra" not in g.inner_text(".he-below"):
                failed.append(f"{side}: what went back is not said")
            if what == "same-name" and ("share" in g.inner_text(".he-below") or "a pair of eights and a ten" not in g.inner_text(".he-below") or "the side pot of 170" not in g.inner_text(".he-below")):
                failed.append(f"{side}: two hands of one name are told wrongly: {g.inner_text('.he-below')}")
            if what in ("side-pot", "same-name") and (len(words) != 2 or abs(words[0][0 if rot % 180 == 0 else 1] - words[1][0 if rot % 180 == 0 else 1]) > 3 or rot % 180 == 0 and words[0][2] < 24):
                failed.append(f"{side}: two winners are not two lines of a good size: {words}")
            if what != "shared":
                g.screenshot(path=os.path.join(OUT, f"holdem-{side}-{what}.png"))
            if what == "result":
                g.locator(".he-below .he-pause").click()
                g.wait_for_timeout(700)
                r = g.evaluate("(() => { const e = document.querySelector('.he-look'), r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth]; })()")
                if r[0] < 0 or r[1] < 0 or r[2] > 1920 or r[3] > 1080 or r[4] > 1 or r[5] > 1:
                    failed.append(f"{side}: the closer look does not fit: {r}")
                g.screenshot(path=os.path.join(OUT, f"holdem-{side}-look.png"))
            if what == "same-name":
                g.locator(".he-below .he-pause").click()
                g.locator("[data-look=explain]").click()
                g.wait_for_timeout(700)
                r = g.evaluate("(() => { const e = document.querySelector('.he-look'), w = e.querySelector('.he-why'), r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, w.scrollHeight - w.clientHeight, e.scrollWidth - e.clientWidth, w.children.length]; })()")
                if r[0] < 0 or r[1] < 0 or r[2] > 1920 or r[3] > 1080 or r[4] > 1 or r[5] > 1 or r[6] != 3:
                    failed.append(f"{side}: the explanation does not fit: {r}")
                g.screenshot(path=os.path.join(OUT, f"holdem-{side}-explained.png"))
                g.locator("[data-look=explain]").click()
                if not g.locator(".he-hands section").count():
                    failed.append(f"{side}: no way back from the explanation to the hands")
            if what == "result" and g.locator("[data-look=explain]").count():
                failed.append(f"{side}: a plain result offers an explanation")
            g.close()
    # At every station and at the end of the line nothing moves outside the windows, on either side, however many landscapes came by.
    g = b.new_page(viewport={"width": 1920, "height": 1080})
    g.on("pageerror", lambda e: failed.append(f"stations: {e}"))
    g.route("http://x.test/**", serve)
    g.goto("http://x.test/")
    g.evaluate(MOUNT.replace("d.update(", "window.next = (v) => d.update("), [json.loads(json.dumps(view(hand=1, journey=dict(leg=0, legs=5, left=1, next=20)))), 0, EDGES])
    MOVES = "(() => [...document.querySelectorAll('.he-view')].flatMap((w) => [...w.querySelectorAll('div')].flatMap((e) => e.getAnimations().filter((x) => !(x instanceof CSSTransition)).map((x) => [w.classList.contains('south') ? 'south' : 'north', e.className, Math.round(x.playbackRate * 100) / 100]))))()"
    def told(**more):
        g.evaluate("(v) => window.next(v)", json.loads(json.dumps(view(**more))))
    told(hand=1, journey=dict(leg=0, legs=5, left=1, next=20))
    for leg in range(1, 5):
        told(hand=1 + 4 * leg, sign=True, toAct=None, board=[], journey=dict(leg=leg, legs=5, left=4, next=20), events=[dict(name="handStarted", data=dict(hand=1 + 4 * leg, station=2))])
        g.wait_for_timeout(3000)
        moving = [m for m in g.evaluate(MOVES) if m[2] > 0]
        if moving:
            failed.append(f"station {leg}: still moving outside: {moving}")
        told(hand=1 + 4 * leg, journey=dict(leg=leg, legs=5, left=4, next=20), events=[dict(name="dealt")])
        g.wait_for_timeout(5200)
        if not all(m[2] > 0.9 for m in g.evaluate(MOVES)) or len(g.evaluate(MOVES)) < 4:
            failed.append(f"after station {leg} not everything moves: {g.evaluate(MOVES)}")
    g.close()
    # The phone's page of all hands has the same explanation (D-480), and none after a plain hand.
    PHONE = """async (v) => {
      document.getElementById('b').style.cssText = 'position:absolute;inset:0';
      const kit = await import('/shared/board-kit.js'), m = await import('/games/holdem/deck.js');
      const d = m.mount(document.getElementById('b'), { send: async () => ({ ok: true }), assetUrl: (p) => '/games/holdem/assets/' + p });
      d.update({ ...v, myCards: ['7c', '9h'], myTurn: false }, [], { seat: 0, me: { name: 'Alexandra' }, players: v.players.map((p) => ({ ...p, connected: true, kind: p.seat ? 'ai' : 'human', color: kit.SEAT_COLORS[p.seat] })), prefs: {}, settings: {}, timers: {}, now: 0, receivedAt: performance.now() });
    }"""
    for what in ("same-name", "result"):
        for size in ((390, 844), (320, 568)):
            g = b.new_page(viewport=dict(width=size[0], height=size[1]))
            g.on("pageerror", lambda e: failed.append(f"phone {what}: {e}"))
            g.route("http://x.test/**", serve)
            g.goto("http://x.test/")
            g.evaluate(PHONE, json.loads(json.dumps(VIEWS[what])))
            g.locator("[data-after=look]").click()
            n = g.locator("[data-explain]").count()
            if n != (what == "same-name"):
                failed.append(f"phone {what}: {n} buttons for an explanation")
            if n:
                g.locator("[data-explain]").click()
                says = g.inner_text(".hed-why")
                wide = g.evaluate("(() => { const e = document.querySelector('.hed-sheet'); return e.scrollWidth - e.clientWidth; })()")
                if g.locator(".hed-why section").count() != 3 or "Maximilian was all in with 215" not in says or wide > 0:
                    failed.append(f"phone {size}: the explanation is wrong or too wide ({wide}): {says}")
                g.screenshot(path=os.path.join(OUT, f"holdem-phone-explained-{size[0]}.png"))
                g.locator("[data-explain]").click()
                if not g.locator(".hed-all li").count():
                    failed.append("phone: no way back from the explanation to the hands")
            g.close()
    # Whoever has nearly everything: at each seat the largest heap there is, while everybody bets and with the blinds named.
    for rich in range(8):
        v = json.loads(json.dumps(betting)) | dict(blinds={"0": "small", "1": "big"}, dealer=rich)
        for p in v["players"]:
            p["stack"] = 9000 if p["seat"] == rich else 90 + 40 * p["seat"]
        g = b.new_page(viewport={"width": 1920, "height": 1080})
        g.on("pageerror", lambda e: failed.append(f"rich {rich}: {e}"))
        g.route("http://x.test/**", serve)
        g.goto("http://x.test/")
        g.evaluate(MOUNT, [v, 0, EDGES])
        g.wait_for_timeout(900)
        failed += [f"rich {rich}: {w}" for w in sorted(set(g.evaluate(CHECK, 0)))]
        n = g.evaluate("[...document.querySelectorAll('.he-stack')].map((e) => e.querySelectorAll('.he-chip').length)")
        if not 32 <= max(n) <= 60 or n.count(max(n)) != 1 or min(n) < 3:
            failed.append(f"rich {rich}: heaps of {n}")
        if rich in (0, 7):
            g.screenshot(path=os.path.join(OUT, f"holdem-rich-{rich}.png"))
        g.close()
    # All in with cards still to come: these first, then the hands turn over, once, and stay so; then the end of the line.
    before = view(street="flop", board=["7h", "7d", "Kh"], toAct=2, log=[], pot=600)
    for p in before["players"]:
        p.update(folded=p["seat"] not in (0, 2), bet=300 if p["seat"] == 0 else 0, allIn=p["seat"] == 0)
    after = VIEWS["result"] | dict(players=[p | dict(allIn=p["seat"] in (0, 2)) for p in before["players"]], pot=900, rest={}, log=[], result=dict(byFold=False, shown={"0": ["7c", "9h"], "2": ["7s", "Kc"]}, winners=[won | dict(amount=900)]))
    g = b.new_page(viewport={"width": 1920, "height": 1080})
    g.on("pageerror", lambda e: failed.append(f"all in: {e}"))
    g.route("http://x.test/**", serve)
    g.goto("http://x.test/")
    g.evaluate(MOUNT.replace("const d = m.mount", "const d = window.d = m.mount").replace("d.update(v, v.events ?? [], {", "d.update(v, v.events ?? [], window.info = {"), [json.loads(json.dumps(before)), 0, EDGES])
    g.wait_for_timeout(400)
    film = g.evaluate("""async ([after, over]) => {
      const film = [], look = () => { const n = (s) => document.querySelectorAll(s).length, f = [n('.he-board .gtc:not(.empty)'), n('.he-hole .gtc:not(.back)'), n('.he-won') > 0]; if (JSON.stringify(f) !== JSON.stringify(film.at(-1))) film.push(f); if (!window.done) requestAnimationFrame(look); };
      look();
      window.d.update(after, [{ name: 'action', data: { seat: 2, action: 'call', amount: 300 } }, { name: 'showdown', data: {} }], window.info);
      await window.d.whenIdle();
      await new Promise((r) => setTimeout(r, 300));
      window.done = true;
      window.d.update(over, [{ name: 'gameOver' }], window.info);
      return film;
    }""", [json.loads(json.dumps(after)), json.loads(json.dumps(VIEWS["over"]))])
    if film[0] != [3, 0, False] or film[-1] != [5, 4, True] or any(q[1] < p[1] or q[0] < p[0] for p, q in zip(film, film[1:])) or any(up and cards < 5 for cards, up, _ in film):
        failed.append(f"all in: the hands turned over at the wrong time: {film}")
    g.locator(".he-final h2").first.wait_for(timeout=9000)
    g.wait_for_timeout(700)
    if g.locator(".he-hole .gtc:visible, .he-won:visible, .he-act:visible, .he-count:visible").count():
        failed.append("over: something of the last hand is still there")
    still = "[...document.querySelectorAll('.he-scene, .he-poles')].map((e) => getComputedStyle(e).transform)"
    was = g.evaluate(still)
    g.wait_for_timeout(500)
    drift = max(abs(float(x.split(",")[4]) - float(y.split(",")[4])) for x, y in zip(was, g.evaluate(still)) if "," in x)
    if drift > 1:
        failed.append(f"over: the train still moves, {drift:.1f} px in half a second")
    # The announcement once more: it goes, the train rolls, and it comes back.
    g.locator(".he-final .near [data-replay]").click()
    g.locator(".he-final").wait_for(state="hidden", timeout=2000)
    g.locator(".he-final h2").first.wait_for(timeout=9000)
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
