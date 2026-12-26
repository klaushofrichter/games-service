"""Check of the card library (D-469): every card of every design, in every shape the library has with a game's own
card, an exchanged one, and the backs; and as they lie in columns, number and suit side by side (`strip`).
  python3 scripts/e2e/cards.py out/

Draws them without a table and checks that every picture is there, no two cards look alike, the signs in the corners are
whole. One sheet of each design goes to OUT, for a look at them all.
"""
import io, os, sys
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PUBLIC = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "apps", "table-host", "public"))
MIME = {".js": "text/javascript", ".css": "text/css", ".webp": "image/webp"}
W, GAP = 120, 10
missing, failed = [], []


def serve(route):
    path = route.request.url.split("x.test")[1]
    file = PUBLIC + path
    if path == "/":
        route.fulfill(body="<!doctype html><link rel=stylesheet href=/shared/theme.css><link rel=stylesheet href=/shared/cards.css><body>", content_type="text/html")
    elif os.path.isfile(file):
        route.fulfill(path=file, content_type=MIME.get(os.path.splitext(file)[1], "text/plain"))
    else:
        missing.append(path)
        route.fulfill(status=404, body="")


DRAW = """async ([design, ratio, W, GAP, strip, four]) => {
  const { cardSet, BACKS } = await import('/shared/cards.js');
  const star = '<svg viewBox="0 0 100 100"><path d="M50 4 62 38 98 38 69 59 80 94 50 73 20 94 31 59 2 38 38 38z"/></svg>';
  const set = cardSet({ designs: [design], ratio, strip, jokers: 2, extras: { wild: { name: 'Wild card', sign: '★', mark: star } }, replace: { Qh: { mark: star, name: 'another queen of hearts' } }, backs: BACKS.map((b) => b.id) });
  const usual = cardSet({ designs: [design], ratio, strip, jokers: 2 });
  document.body.style.cssText = `margin:0;padding:${GAP}px;background:#2d5a48;display:grid;grid-template-columns:repeat(13,${W}px);gap:${GAP}px;--w:${W}px;width:max-content`;
  document.body.innerHTML = [...set.cards.map((c) => (c === 'wild' ? set : usual).card(c, { four })), set.card('Qh'), ...BACKS.map((b) => set.card('back', { back: b.id })), set.card(null)].join('');
  // The pictures are there before anybody looks.
  const urls = new Set([...document.querySelectorAll('.gtc, .gtc *')].map((e) => (getComputedStyle(e).backgroundImage.match(/url\\("(.+?)"\\)/)?.[1] ?? getComputedStyle(e).maskImage?.match(/url\\("(.+?)"\\)/)?.[1] ?? e.currentSrc)).filter(Boolean));
  await Promise.all([...urls].map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); }));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const bad = [];
  // No picture is squeezed or stretched: as drawn, each has the proportions of its file.
  for (const e of document.querySelectorAll('.gtc, .gtc *')) for (const pseudo of [null, '::before']) {
    const css = getComputedStyle(e, pseudo), url = css.backgroundImage.match(/url\\("(.+?)"\\)/)?.[1] ?? (pseudo ? null : e.currentSrc);
    if (!url) continue;
    const art = new Image(); art.src = url; await art.decode();
    const own = art.naturalWidth / art.naturalHeight, r = e.getBoundingClientRect();
    let drawn = own; // cover, contain, or one side given: as it is
    if (e.tagName === 'IMG' && !pseudo) { if (!['cover', 'contain'].includes(css.objectFit)) drawn = r.width / r.height; }
    else { const [w, h] = css.backgroundSize.split(' '); if (/%$/.test(w) && /%$/.test(h ?? '')) drawn = (parseFloat(w) * e.offsetWidth) / (parseFloat(h) * e.offsetHeight); }
    if (css.backgroundSize.startsWith('auto')) drawn = own;
    if (Math.abs(drawn / own - 1) > 0.015) bad.push(`${e.closest('.gtc').getAttribute('aria-label') ?? e.className}: ${url.split('/').at(-1)} is drawn ${(drawn / own).toFixed(2)} times as wide as it is`);
  }
  if (four) for (const [s, ink] of [['c', null], ['d', 'rgb(245, 140, 0)'], ['h', null], ['s', 'rgb(30, 140, 60)']]) for (const e of document.querySelectorAll(`.gtc.s-${s}.four`)) if ((getComputedStyle(e).color === ink) !== !!ink) bad.push(`${e.getAttribute('aria-label')}: not in its tournament color`);
  if (four && document.querySelectorAll('.gtc.four').length < 52) bad.push('not all cards have the four colors');
  for (const e of document.querySelectorAll('.gtc[role]')) {
    const box = e.getBoundingClientRect(), name = e.getAttribute('aria-label');
    if (Math.abs(box.height / box.width - ratio) > 0.01) bad.push(`${name}: ${box.width} x ${box.height}`);
    // A joker's picture is there: large, and not nothing.
    if (/joker/.test(name)) { const j = e.querySelector('.gtc-jk')?.getBoundingClientRect(); if (!j || j.width < box.width * 0.4 || j.height < box.height * 0.3) bad.push(`${name}: no picture`); }
    if (strip && !/joker|Wild/.test(name)) {
      // Of a covered card only the top quarter shows: number and suit are in it, side by side, and nothing lies on them.
      const ix = e.querySelector('.gtc-ix'), at = ix.getBoundingClientRect(), sign = ix.querySelector('svg').getBoundingClientRect(), low = box.top + box.width * 0.33;
      if (!sign.width || sign.bottom > low || at.bottom > low || sign.left < at.left + box.width * 0.1) bad.push(`${name}: number and suit are not side by side at the top`);
      if (![...document.elementsFromPoint(sign.x + sign.width / 2, sign.y + sign.height / 2)].slice(0, 3).some((x) => ix.contains(x))) bad.push(`${name}: something lies on the suit`);
      for (const pip of e.querySelectorAll('.gtc-pips i, .gtc-court, .gtc-pip svg')) { const q = pip.getBoundingClientRect(); if (!/travel|sky/.test(design) || pip.matches('.gtc-pips i')) if (q.left < at.right && q.right > at.left && q.top < at.bottom - 2 && q.bottom > at.top) { bad.push(`${name}: the middle lies under the signs`); break; } }
    }
    for (const ix of e.querySelectorAll('.gtc-ix, .gtc-num')) {
      if (getComputedStyle(ix).display === 'none') continue;
      const range = document.createRange(); range.selectNodeContents(ix);
      const r = range.getBoundingClientRect(), line = ix.getBoundingClientRect(); // a letter's own box is higher than what one sees of it
      if (!r.width || r.left < box.left - 1 || r.right > box.right + 1 || line.top < box.top - 1 || line.bottom > box.bottom + 1) bad.push(`${name}: ${ix.className} is cut`);
    }
  }
  return { bad, names: [...document.querySelectorAll('.gtc[role]')].map((e) => e.getAttribute('aria-label')), boxes: [...document.querySelectorAll('.gtc[role]')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }) };
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 13 * (W + GAP) + GAP, "height": 1100})
    g.on("pageerror", lambda e: failed.append(str(e)))
    g.route("http://x.test/**", serve)
    g.goto("http://x.test/")
    designs = g.evaluate("async () => (await import('/shared/cards.js')).DESIGNS.map((d) => d.id)")
    ratios = g.evaluate("async () => (await import('/shared/cards.js')).RATIOS")
    for design in designs:
        # The last one: with four suit colors, where the design has them (D-481).
        for ratio, strip, four in [(x, False, False) for x in ratios] + [(ratios[0], True, False)] + [(1.5, False, True)] * (design in ("classic", "english", "berlin")):
            kind = "four" if four else "strip" if strip else ratio
            r = g.evaluate(DRAW, [design, ratio, W, GAP, strip, four])
            failed += [f"{design} {kind}: {x}" for x in r["bad"]]
            if len(r["names"]) != 56:
                failed.append(f"{design}: {len(r['names'])} cards")
            sheet = g.screenshot(full_page=True, path=os.path.join(OUT, f"cards-{design}-{kind}.png"))
            img = Image.open(io.BytesIO(sheet)).convert("RGB")
            cut = [img.crop(tuple(round(v) for v in (x, y, x + w, y + h))) for x, y, w, h in r["boxes"]]
            for i, one in enumerate(cut):
                for j in range(i):
                    # Number cards of some designs differ by the sign in the corner alone.
                    seen = max(ImageChops.difference(one, cut[j]).getchannel(k).point(lambda v: 255 if v > 45 else 0).histogram()[255] for k in "RGB") if one.size == cut[j].size else 99
                    if seen < 16:
                        failed.append(f"{design} {kind}: {r['names'][i]} looks like {r['names'][j]}")
    b.close()
failed += [f"no picture {m}" for m in sorted(set(missing))]
for f in failed:
    print("  " + f)
assert not failed, f"{len(failed)} problems"
print(f"PASS cards: {len(designs)} designs, 52 cards, two jokers, an own and an exchanged card each, and the backs, in the shapes {ratios} and for columns")
