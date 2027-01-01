"""Browser check of the public website (D-176): the page at "/" of a cloud service, at a desktop and a phone width.
No console errors and no horizontal scrolling; every image loads; the admin link sits in the top right corner; the
game cards open the close-up and the filters narrow them; the lobby demo steps through its scenes; the signed-out note
shows after logout's redirect. The game directory and every game's page (D-344): 3 to 12 screenshots in a carousel that
keys, buttons and swipes move, endlessly (D-351: Next on the last picture shows the first without passing the ones in
between, Previous on the first the last), the other games' links above the pictures as at the end, the points for
developers, the Amazon link's tag and rel; no big gap between a picture and the dots (D-359). On an iPhone (390 px):
every picture's place kept before it loads, nothing already passed moves when the pictures come late, a small layout
shift (CLS), and no section still hidden by the reveal once scrolled to (D-359); no headline with more than 90 px of empty
space above it (D-360). The desktop images (D-390): the landing page's button, the carousel's buttons, keys, swipe and
full screen, its pictures, its texts. The news (D-394): reached from the foot, its entries newest first with
date, author, anchor and links, pictures with alt text, no sideways scrolling, and its RSS feed parsed as XML;
the archive of older news (D-398).
Screenshots of the hero and each section.
Starts its own cloud service (port 8189, or WEBSITE_PORT).
  python3 scripts/e2e/website.py out/
"""
import os, re, sys, time
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright
from common import errors, start_cloud, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("WEBSITE_PORT", "8189"))
BASE = f"http://127.0.0.1:{PORT}"

# Every link a visitor can click has a place to go (D-312): asked of the page as the browser has it, so links the
# script writes count too. A link within the website must answer, and its "#place" must exist on the page it leads
# to; "/admin" and the sign-in may send on to another page. Links to other websites are not followed here (the
# network is not this check's to judge): scripts/check-site-links.mjs asks those.
LINKS = """async () => {
  const bad = [], pages = new Map();
  const load = async (path) => { if (!pages.has(path)) { const r = await fetch(path, { redirect: 'manual' });
      const ok = r.ok || r.type === 'opaqueredirect';
      pages.set(path, { ok, status: r.status, doc: r.ok && (r.headers.get('content-type') || '').includes('html') ? new DOMParser().parseFromString(await r.text(), 'text/html') : null }); }
    return pages.get(path); };
  const seen = new Set();
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (seen.has(href)) continue;
    seen.add(href);
    if (/^mailto:/.test(href)) continue;
    const u = new URL(href, location.href);
    if (u.origin !== location.origin) { if (!/^https:$/.test(u.protocol)) bad.push(href + ': not https'); continue; }
    const same = u.pathname === location.pathname;
    const page = same ? { ok: true, doc: document } : await load(u.pathname);
    if (!page.ok) { bad.push(href + ': answers ' + page.status); continue; }
    const place = decodeURIComponent(u.hash.slice(1));
    if (place && page.doc && !page.doc.getElementById(place)) bad.push(href + ': no place "' + place + '" on ' + u.pathname);
  }
  return { links: seen.size, bad }; }"""


def check_links(page, what):
    r = page.evaluate(LINKS)
    assert r["links"] > 0, f"{what}: no links found"
    assert not r["bad"], f"{what}: links without a place to go: {r['bad']}"
# The carousel (D-359): from the bottom of each slide's picture (as the frame shows it) down to the dots, in px. Every
# slide is as tall as the others, so a board picture never stands in a tall empty frame.
CAROUSEL_GAPS = """(() => { const dots = document.querySelector('#cr-dots').getBoundingClientRect();
  return [...document.querySelectorAll('.slide:not(.cr-copy)')].map((s) => {
    const f = s.querySelector('.frame').getBoundingClientRect(), i = s.querySelector('img'), r = i.getBoundingClientRect();
    const w = +i.getAttribute('width'), h = +i.getAttribute('height');
    const shown = getComputedStyle(i).objectFit === 'contain' ? r.top + (r.height + h * Math.min(r.width / w, r.height / h)) / 2 : r.bottom;
    return Math.round(dots.top - Math.min(shown, f.bottom)); }); })()"""
MAX_GAP = 120
# The empty space above each headline of a game's page (D-360): from the last text, picture or button before it to the
# headline (a section's eyebrow), or to the card's edge for a card's head; on a phone it stays under MAX_HEAD_GAP.
HEAD_GAPS = """() => { const heads = [...document.querySelectorAll('main .section-head, main .side-card h3, main .vc-head, main .scorecard h2')];
  const content = [...document.querySelectorAll('main *')].filter((e) => e.getClientRects().length && (!e.children.length
    || /^(IMG|SVG|BUTTON|INPUT|HR)$/i.test(e.tagName) || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())));
  return heads.map((h) => { const box = h.closest('.side-card, .video-card, .scorecard') || h, top = box.getBoundingClientRect().top;
    const above = content.filter((e) => !box.contains(e) && !e.contains(box)).map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height && r.bottom <= top + 1);
    return [h.textContent.trim().split(/\\s+/).slice(0, 4).join(' '), above.length ? Math.round(top - Math.max(...above.map((r) => r.bottom))) : 0]; }); }"""
MAX_HEAD_GAP = 90
# Layout shifts (D-359), counted from the start of the page as Chrome reports them, without those right after an input.
CLS = """window.__cls = 0; window.__shifts = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value;
    window.__shifts.push(e.sources.map((s) => (s.node && s.node.nodeType === 1 ? s.node.tagName + '.' + s.node.className : '?') + ' ' + s.previousRect.y + '->' + s.currentRect.y).join(', ')); } })
    .observe({ type: 'layout-shift', buffered: true });"""
# Where the page's parts stand in the page (offsets, so a reveal's motion doesn't count), and the page's height.
PLACES = """() => { const top = (e) => { let y = 0; for (; e; e = e.offsetParent) y += e.offsetTop; return y; };
  const parts = [...document.querySelectorAll('main section, main section > .wrap > *, .rules > *, .side-col > *, #developers, #pager-end, footer')];
  return { height: document.documentElement.scrollHeight, tops: parts.map((e) => [e.id || e.tagName + '.' + e.className, top(e)]) }; }"""
# What the reveal still hides in view (D-359): a .rv element on the screen that is not yet (nearly) visible.
HIDDEN_IN_VIEW = """() => [...document.querySelectorAll('.rv')].filter((e) => { const r = e.getBoundingClientRect();
  return r.height > 0 && r.bottom > 0 && r.top < innerHeight && +getComputedStyle(e).opacity < 0.5; }).map((e) => e.tagName + '.' + e.className)"""
# The side column (D-356) halfway down the rules: whether it stays in view (sticky), its height and top, and where its
# end is on the screen.
SIDE_COL = """() => { const r = document.querySelector('.rules').getBoundingClientRect();
  scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: 'instant' });
  const c = document.querySelector('.side-col'), s = getComputedStyle(c);
  return { sticky: s.position === 'sticky', height: c.offsetHeight, top: parseFloat(s.top), bottom: c.getBoundingClientRect().bottom, view: innerHeight }; }"""
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"


# The sash is off on the site since D-333; turned on here, so its place in the corner stays checked for when it is wanted.
proc = start_cloud(PORT, ADMIN_TOKEN="w" * 20, PUBLIC_URL=BASE, APP_VERSION="2026.10.21.9", PREVIEW_BANNER="1")

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        # The Skat video's thumbnail comes from YouTube's image server (D-358): answered here with a small local
        # picture, so the check needs no YouTube and its "every picture loads" stays meaningful.
        THUMB = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                              "1f15c4890000000d49444154789c6360f8cf00000301010018dd8db00000000049454e44ae426082")
        new_page = b.new_page

        def page_with_thumb(**kw):
            pg = new_page(**kw)
            pg.route("https://i.ytimg.com/**", lambda route: route.fulfill(status=200, content_type="image/png", body=THUMB))
            return pg
        b.new_page = page_with_thumb
        # The developers' page (D-312), at both widths: every picture loads, nothing sticks out sideways, every part
        # shows itself, and the page's text comes compressed.
        # The questions and answers (D-320), at both widths: its three groups, nothing sticks out sideways, every link
        # has a place to go, and the top bar marks the page.
        for width, height in [(1440, 900), (390, 844)]:
            page = b.new_page(viewport={"width": width, "height": height})
            watch(page, f"faq {width}")
            page.goto(BASE + "/faq")
            page.wait_for_selector("#faq h2")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
            assert page.locator(".faq-group").count() == 4 and page.locator(".qa").count() >= 10, "the questions are not there"
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(120)
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the questions' page scrolls sideways by {wide}px at {width}px"
            hidden = page.evaluate("[...document.querySelectorAll('.rv')].filter((e) => getComputedStyle(e).opacity === '0').length")
            assert hidden == 0, f"faq: {hidden} elements never revealed at {width}px"
            check_links(page, f"/faq at {width}px")
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f"website-faq-{width}.png"))
            if width == 1440:
                assert page.get_attribute("nav.main a.on", "href") == "/faq"
                page.click(".faq-toc a >> text=Gameplay")
                page.wait_for_function("document.getElementById('faq-play').getBoundingClientRect().top < innerHeight / 2")
            page.close()
        # The desktop images (D-390), at both widths: the landing page's button after the table PC kit's leads there; the
        # carousel moves with its buttons and the arrow keys (also in full screen) and shows where it is; its pictures
        # load (the current and the next one first); the note, the automation and the AI disclaimer are there; nothing
        # sticks out sideways. On a phone a swipe moves it too.
        for width, height in [(1440, 900), (390, 844)]:
            ctx = b.new_context(viewport={"width": width, "height": height}, has_touch=width < 600, is_mobile=width < 600)
            page = ctx.new_page()
            watch(page, f"desktop images {width}")
            page.goto(BASE + "/")
            kit = page.locator("#table a.btn", has_text="Table PC kit on GitHub")
            bonus = page.locator("#table a.btn", has_text="Bonus: Game Table desktop images")
            assert bonus.count() == 1 and bonus.get_attribute("href") == "/desktop-images", "the button to the desktop images"
            assert kit.evaluate("(a) => a.nextElementSibling && a.nextElementSibling.textContent") == bonus.inner_text(), "the button is not right after the kit's"
            assert bonus.get_attribute("class") == kit.get_attribute("class"), "the button's style"
            bonus.scroll_into_view_if_needed()
            page.wait_for_timeout(1200)
            bonus.click()
            page.wait_for_url(BASE + "/desktop-images")
            page.wait_for_selector("#desktop-images h2")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
            n = page.locator(".dw-shot").count()
            assert n >= 9, f"{n} pictures"
            count = lambda: page.text_content("#dw-count")
            assert count() == f"1 / {n}", count()
            loaded = page.evaluate("[...document.querySelectorAll('.dw-shot img')].map((i) => !!i.getAttribute('src'))")
            assert loaded == [True, True] + [False] * (n - 2), f"only the first two load with the page: {loaded}"
            page.click(".dw-next")
            page.click(".dw-next")
            assert count() == f"3 / {n}", count()
            assert page.evaluate("!!document.querySelectorAll('.dw-shot img')[3].getAttribute('src')"), "the next picture is not asked for"
            caption = page.text_content("#dw-caption")
            assert caption and caption == page.get_attribute(".dw-shot:nth-child(3) img", "alt"), caption
            assert page.get_attribute("#dw-open", "href") == page.get_attribute(".dw-shot:nth-child(3)", "data-full")
            page.click(".dw-prev")
            assert count() == f"2 / {n}", count()
            page.keyboard.press("ArrowRight")
            page.keyboard.press("ArrowRight")
            assert count() == f"4 / {n}", count()
            page.keyboard.press("ArrowLeft")
            assert count() == f"3 / {n}", count()
            if width < 600:
                # A swipe to the left (a real touch): the next picture.
                page.locator(".dw-frame").scroll_into_view_if_needed()
                box = page.locator(".dw-frame").bounding_box()
                y = box["y"] + box["height"] / 2
                cdp, x0, x1 = ctx.new_cdp_session(page), box["x"] + box["width"] * 0.8, box["x"] + box["width"] * 0.2
                cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y}]})
                for k in range(1, 11):
                    cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + (x1 - x0) * k / 10, "y": y}]})
                cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                page.wait_for_timeout(200)
                assert count() == f"4 / {n}", f"the swipe: {count()}"
                page.keyboard.press("ArrowLeft")
            # Full screen: the carousel itself; the arrow keys go on there; the button (or Escape) leaves.
            full = page.locator("#dw-full")
            assert full.is_visible(), "no full screen button"
            full.click()
            page.wait_for_function("document.fullscreenElement && document.fullscreenElement.id === 'dw-gallery'", timeout=5000)
            page.wait_for_timeout(300)
            assert full.inner_text() == "Leave full screen" and full.get_attribute("aria-pressed") == "true"
            shown = page.evaluate("(() => { const r = document.querySelector('.dw-shot:nth-child(3) img').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), innerWidth]; })()")
            assert shown[0] == 0 and shown[1] == shown[2], f"the picture does not fill the screen: {shown}"
            page.keyboard.press("ArrowRight")
            assert count() == f"4 / {n}", f"the arrow key in full screen: {count()}"
            page.wait_for_timeout(400)
            if width >= 1000:
                page.screenshot(path=os.path.join(OUT, f"website-desktop-images-full-{width}.png"))
            full.click()
            page.wait_for_function("!document.fullscreenElement", timeout=5000)
            assert full.inner_text() == "Full screen" and full.get_attribute("aria-pressed") == "false"
            page.keyboard.press("ArrowLeft")
            assert count() == f"3 / {n}", count()
            # Every picture answers, and every picture shown loads.
            for href in page.eval_on_selector_all(".dw-shot", "(fs) => fs.map((f) => f.dataset.full)"):
                r = page.request.get(BASE + href)
                assert r.status == 200 and r.headers["content-type"] == "image/jpeg", f"{href}: {r.status}"
            for i in range(n):
                page.click(f".dw-dots button:nth-child({i + 1})")
            page.wait_for_timeout(1500)
            broken = page.evaluate("[...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src)")
            assert not broken, f"desktop images: pictures that did not load: {broken}"
            text = page.inner_text("main")
            for t in ["They are not shown during a game", "between midnight and 1 AM", "New Background", "systemd user timer", "AI generated", "AI slop", "oddly attached limbs", "odd sizes in the chess picture"]:
                assert t in text, f"desktop images: {t!r} is missing"
            assert page.locator("a[href$='/docs/install/wallpapers/README.md']").count() == 1, "the link to the README"
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(120)
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the desktop images' page scrolls sideways by {wide}px at {width}px"
            hidden = page.evaluate("[...document.querySelectorAll('.rv')].filter((e) => getComputedStyle(e).opacity === '0').length")
            assert hidden == 0, f"desktop images: {hidden} elements never revealed at {width}px"
            check_links(page, f"/desktop-images at {width}px")
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f"website-desktop-images-{width}.png"))
            ctx.close()
        # The ways to set up a table (D-553), at both widths: from the foot, five drawings and the one of all at once, nothing cut off.
        for width in (1280, 390):
            ctx = b.new_context(viewport={"width": width, "height": 850})
            page = ctx.new_page()
            watch(page, f"screens-{width}")
            page.goto(BASE + "/")
            page.click("footer a[href='/screens']")
            page.wait_for_url(BASE + "/screens")
            assert page.locator(".sx-card").count() == 5 and page.locator("svg.sx-pic").count() == 6, "the drawings"
            cut = page.evaluate("""[...document.querySelectorAll('svg.sx-pic')].flatMap((s) => { const v = s.viewBox.baseVal; return [...s.querySelectorAll(':scope > text')].filter((t) => { const b = t.getBBox(); return b.x < 8 || b.x + b.width > v.width - 8; }).map((t) => t.textContent); })""")
            assert not cut, f"labels cut off in the drawings: {cut}"
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"/screens scrolls sideways by {wide}px at {width}px"
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(120)
            hidden = page.evaluate("[...document.querySelectorAll('.rv')].filter((e) => getComputedStyle(e).opacity === '0').length")
            assert hidden == 0, f"/screens: {hidden} elements never revealed at {width}px"
            check_links(page, f"/screens at {width}px")
            ctx.close()
        # The news (D-394), at both widths: the foot of the landing page leads there; the disclosure, the feed's button and
        # the head's feed link; every entry with its date, author, own anchor and a link to more; every picture loads and
        # has alt text; nothing sticks out sideways. The feed parses as XML (a real parser), newest first, absolute links.
        for width, height in [(1440, 900), (390, 844)]:
            page = b.new_page(viewport={"width": width, "height": height})
            watch(page, f"news {width}")
            page.goto(BASE + "/")
            page.locator("footer a[href='/news']").click()
            page.wait_for_url(BASE + "/news")
            page.wait_for_selector("#news h2")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
            assert page.get_attribute("link[rel=alternate][type='application/rss+xml']", "href") == "/news.xml", "the feed in the head"
            assert page.get_attribute(".nw-feed a.btn", "href") == "/news.xml", "the feed's button"
            assert "All entries are written by Claude" in page.inner_text("#nw-ai"), "the disclosure"
            entries = page.eval_on_selector_all(".nw-entry", """(es) => es.map((e) => ({ id: e.id, date: e.querySelector('time').getAttribute('datetime'),
                author: e.querySelector('.nw-author').textContent, self: !!e.querySelector(`h3 a[href="/news/${e.id}"]`) && !!e.querySelector(`.nw-perma[href="/news/${e.id}"]`), more: e.querySelectorAll('.nw-more a').length,
                alt: [...e.querySelectorAll('img')].map((i) => i.alt) }))""")
            assert len(entries) >= 5, f"{len(entries)} entries"
            dates = [e["date"] for e in entries]
            assert dates == sorted(dates, reverse=True), f"not newest first: {dates}"
            for e in entries:
                assert e["author"].startswith("by ") and e["self"] and e["more"] >= 1, f"news entry {e}"
                assert all(len(a) > 20 for a in e["alt"]), f"{e['id']}: a picture without alt text"
            assert any(e["id"].endswith("copper-pipes") for e in entries), "the Copper Pipes entry is not on the page"
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(120)
            page.wait_for_timeout(800)
            broken = page.evaluate("[...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src)")
            assert not broken, f"news: pictures that did not load: {broken}"
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the news page scrolls sideways by {wide}px at {width}px"
            hidden = page.evaluate("[...document.querySelectorAll('.rv')].filter((e) => getComputedStyle(e).opacity === '0').length")
            assert hidden == 0, f"news: {hidden} elements never revealed at {width}px"
            small = page.evaluate("[...document.querySelectorAll('.nw-entry > p')].filter((p) => parseFloat(getComputedStyle(p).fontSize) < 14).length")
            assert small == 0, f"news: {small} paragraphs in type smaller than 14px at {width}px"
            check_links(page, f"/news at {width}px")
            # An entry's own page (D-496): reached by its title, one entry, its permalink copied by the button; a permalink
            # that leads nowhere says so. The old address "/news#<id>" lands on the entry.
            page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
            page.click(f"#{entries[2]['id']!s} h3 a".replace("#", "[id='", 1).replace(" h3", "'] h3", 1))
            page.wait_for_url(f"{BASE}/news/{entries[2]['id']}")
            assert page.locator(".nw-entry").count() == 1 and page.locator(".nw-entry h2").is_visible(), "an entry's own page"
            page.click(".nw-copy")
            page.wait_for_function("document.querySelector('.nw-copy span').textContent === 'Copied'")
            assert page.evaluate("navigator.clipboard.readText()") == f"{BASE}/news/{entries[2]['id']}", "the copied permalink"
            page.wait_for_timeout(1200)
            assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "an article's page scrolls sideways"
            page.screenshot(path=os.path.join(OUT, f"website-news-article-{width}.png"))
            r = page.request.get(BASE + "/news/2020-01-01-never")
            assert r.status == 404 and "This article is not available" in r.text(), "a permalink that leads nowhere"
            page.goto(BASE + "/news#" + entries[2]["id"])
            page.wait_for_function(f"(() => {{ const t = document.getElementById({entries[2]['id']!r}).getBoundingClientRect().top; const still = t === window.lastTop; window.lastTop = t; return still && t < innerHeight / 2; }})()", polling=300, timeout=8000)  # (it scrolls there smoothly)
            top = page.evaluate(f"document.getElementById({entries[2]['id']!r}).getBoundingClientRect().top")
            assert 0 <= top < height / 2, f"the permalink does not land on its entry: {top}"
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f"website-news-{width}.png"))
            # The archive (D-398): the entries beyond the 15 latest. Linked under Older news only when there are some;
            # empty, it says so. The same look, nothing sideways.
            older = page.locator("#nw-older").count()
            assert older == (1 if len(entries) >= 15 and page.locator(".nw-moved").count() else 0), "Older news"
            page.goto(BASE + "/news/archive")
            page.wait_for_selector("#news h2")
            assert page.title() == "Older news · Game Table", page.title()
            if not older:
                assert page.locator("#nw-empty").is_visible() and page.locator(".nw-entry").count() == 0, "the empty archive"
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the news archive scrolls sideways by {wide}px at {width}px"
            check_links(page, f"/news/archive at {width}px")
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(OUT, f"website-news-archive-{width}.png"))
            if width == 1440:
                r = page.request.get(BASE + "/news.xml")
                assert r.status == 200 and r.headers["content-type"].startswith("application/rss+xml"), r.status
                channel = ET.fromstring(r.body()).find("channel")
                assert "unless an entry says otherwise" in channel.findtext("description")
                items = channel.findall("item")
                assert [i.findtext("link") for i in items] == [f"{BASE}/news/{e['id']}" for e in entries], "the feed's items are not the page's"
                for i in items:
                    assert i.findtext("guid") == i.findtext("link").replace("/news/", "/news#") and i.findtext("pubDate") and i.findtext("title"), "an item without its fields"
                    for url in re.findall(r'(?:href|src)="([^"]+)"', i.findtext("description")):
                        assert url.startswith(("http://", "https://")), f"a relative link in the feed: {url}"
            page.close()
        for width, height in [(1440, 900), (390, 844)]:
            page = b.new_page(viewport={"width": width, "height": height})
            watch(page, f"build {width}")
            r = page.goto(BASE + "/build")
            assert r.headers.get("content-encoding") == "gzip", f"the page comes uncompressed: {r.headers.get('content-encoding')}"
            page.wait_for_selector("#build h2")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
            assert page.locator("text=2026.10.21.9").count() == 1, "the version label"
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(120)
            page.wait_for_timeout(800)
            broken = page.evaluate("[...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.src)")
            assert not broken, f"build: images that did not load: {broken}"
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the developers' page scrolls sideways by {wide}px at {width}px"
            hidden = page.evaluate("[...document.querySelectorAll('.rv')].filter((e) => getComputedStyle(e).opacity === '0').length")
            assert hidden == 0, f"build: {hidden} elements never revealed at {width}px"
            check_links(page, f"/build at {width}px")
            page.screenshot(path=os.path.join(OUT, f"website-build-{width}.png"))
            page.close()
        for width, height in [(1440, 900), (390, 844)]:
            page = b.new_page(viewport={"width": width, "height": height})
            watch(page, f"website {width}")
            page.goto(BASE + "/")
            page.wait_for_selector("h1")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")  # jumps, not smooth scrolling
            assert page.locator("text=2026.10.21.9").count() == 1, "the version label"
            # Scroll through so every lazy image loads and every section reveals.
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(120)
            page.wait_for_timeout(800)
            broken = page.evaluate("[...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.src)")
            assert not broken, f"images that did not load: {broken}"
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the page scrolls sideways by {wide}px at {width}px"
            check_links(page, f"the landing page at {width}px")
            hidden = page.evaluate("[...document.querySelectorAll('.rv')].filter((e) => getComputedStyle(e).opacity === '0').length")
            assert hidden == 0, f"{hidden} elements never revealed at {width}px"
            # The PREVIEW / DRAFT sash (D-177) stays in the top right corner while one scrolls, and its band covers
            # neither the admin link nor the GitHub link: each corner of theirs lies on the page's side of the band.
            sash = page.locator(".preview-sash").bounding_box()
            assert sash and sash["y"] == 0 and abs(sash["x"] + sash["width"] - width) < 1, f"the sash is not in the corner: {sash}"
            clear = page.evaluate("""() => {
                const band = document.querySelector('.preview-sash span'), r = band.getBoundingClientRect();
                const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
                const half = band.offsetHeight * new DOMMatrix(getComputedStyle(band.parentElement).transform).a / 2;
                const gap = (sel) => { const a = document.querySelector(sel).getBoundingClientRect();
                    return Math.min(...[[a.left, a.top], [a.right, a.top], [a.left, a.bottom], [a.right, a.bottom]].map(([x, y]) => ((y - cy) - (x - cx)) / Math.SQRT2 - half)); };
                return { github: gap('.top .gh') };
            }""")
            assert clear["github"] > 4 or not page.locator(".top .gh").is_visible(), f"the sash covers the top bar at {width}px: {clear}"
            # The top bar (D-344): six links, Games to the directory; on a phone a row of its own that scrolls sideways.
            assert page.locator("nav.main a").all_inner_texts() == ["How it plays", "Games", "Build a game", "Download", "The table", "FAQ", "News"]
            assert page.locator("nav.main a >> text=Games").is_visible() and page.get_attribute("nav.main a >> text=Games", "href") == "#games"
            if width >= 1000:
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(400)
                # The admin sign-in is in the foot (D-344), not in the top bar.
                assert page.locator("footer #admin-link").count() == 1 and page.locator("header #admin-link").count() == 0
                assert page.get_attribute("#admin-link", "href") == "/admin"
                page.screenshot(path=os.path.join(OUT, "website-hero.png"))
                # The games: filters and the close-up.
                page.locator("#games").scroll_into_view_if_needed()
                page.click(".filters [data-f=extra]")
                assert page.locator(".game:not(.hide)").count() == 8, "extra-games has eight games"
                # The source badge stays on top while the card is hovered and its picture zooms.
                card = page.locator(".game:not(.hide)").first
                card.hover()
                time.sleep(0.9)
                assert card.locator(".src").evaluate("e => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === t || e.contains(t); }"), "the badge is hidden under the hovered picture"
                page.click(".filters [data-f=built-in]")
                assert page.locator(".game:not(.hide)").count() == 7, "seven built-in games"
                # Solo (D-292): FreeCell, FM-1 Synth and GE150 Pro.
                page.click(".filters [data-f=solo]")
                solo = page.locator(".game:not(.hide) h3").all_inner_texts()
                assert solo == ["FreeCell", "FM-1 Synth", "GE150 Pro", "Smart Box"], solo
                page.click(".filters [data-f=all]")
                # A game's card opens its own page (D-433, no close-up window any more).
                hrefs = page.eval_on_selector_all("#games-grid .game", "(cs) => cs.map((c) => c.getAttribute('href'))")
                assert all(h and h.startswith("/games/") for h in hrefs) and len(set(hrefs)) == len(hrefs), hrefs
                assert page.locator("#lightbox").count() == 0, "no close-up window"
                # A card under the pointer: no underline on its text, only on its "rules and more" line.
                page.hover(".game[data-i='0'] h3")
                deco = page.eval_on_selector(".game[data-i='0']", "(c) => ['h3', 'p', '.players', '.page-link'].map((s) => getComputedStyle(c.querySelector(s)).textDecorationLine)")
                assert deco == ["none", "none", "none", "underline"], deco
                page.screenshot(path=os.path.join(OUT, "website-card-hover.png"))
                page.click(".game[data-i='0']")
                page.wait_for_url("**/games/holdem")
                page.screenshot(path=os.path.join(OUT, "website-game.png"))
                page.go_back()
                page.wait_for_selector("#games-grid .game")
                # Statistics and awards (D-178): the real window's screenshot, and one game's awards at a time.
                page.locator("#awards").scroll_into_view_if_needed()
                assert page.locator("#awards [data-aw-list]:visible").count() == 1, "one game's awards"
                page.click("#awards [data-aw=chess]")
                assert page.locator("#awards [data-aw-list=chess]:visible >> text=Homebody").count() == 1, "the chess awards"
                assert page.locator("#awards [data-aw-list=holdem]:visible").count() == 0
                page.screenshot(path=os.path.join(OUT, "website-awards.png"))
                page.click("#awards [data-aw=copper-pipes]")
                assert page.locator("#awards [data-aw-list=copper-pipes]:visible >> text=Master Plumber").count() == 1, "Copper Pipes' awards"
                assert page.locator("#awards [data-aw-list]:visible").count() == 1, "one game's awards"
                page.screenshot(path=os.path.join(OUT, "website-awards-copper-pipes.png"))
                page.click("#awards [data-aw=nebula-express]")
                assert page.locator("#awards [data-aw-list=nebula-express]:visible >> text=Space Tycoon").count() == 1, "Nebula Express' awards"
                assert page.locator("#awards [data-aw-list]:visible").count() == 1, "one game's awards"
                page.click("#awards [data-aw=mahjong]")
                assert page.locator("#awards [data-aw-list=mahjong]:visible >> text=Biggest Hand").count() == 1, "Mahjong's awards"
                page.click("#awards [data-aw=lights-on]")
                assert page.locator("#awards [data-aw-list=lights-on]:visible >> text=Lamplighter").count() == 1, "Lights On's awards"
                page.click("#awards [data-aw=orbit-burn]")
                assert page.locator("#awards [data-aw-list=orbit-burn]:visible >> text=Ace Pilot").count() == 1, "Orbit Burn's awards"
                page.click("#awards [data-aw=leeward]")
                assert page.locator("#awards [data-aw-list=leeward]:visible >> text=Big Wave").count() == 1, "Leeward's awards"
                assert page.locator("#awards [data-aw-list]:visible").count() == 1, "one game's awards"
                # The lobby demo: a click on a step shows its scene.
                page.locator("#demo").scroll_into_view_if_needed()
                page.click(".step[data-i='5']")
                page.wait_for_selector("#mini-eye.on")
                page.click(".step[data-i='6']")
                page.wait_for_selector("#mini-deck.on")
                page.locator("#demo").screenshot(path=os.path.join(OUT, "website-lobby.png"))
                # The developers' part is a page of its own (D-312): the landing page keeps a short way in, the top
                # bar's "Build a game" leads there, and an old link to a part that moved is taken along.
                assert page.locator("#build.build-teaser .teaser-grid a").count() == 3 and page.locator("#showcase, #debug, #cards").count() == 0
                old = b.new_page(viewport={"width": width, "height": height})
                old.goto(BASE + "/#debug")
                old.wait_for_url("**/build#debug")
                old.wait_for_selector("#debug")
                old.close()
                page.click("nav.main a >> text=Build a game")
                page.wait_for_url("**/build")
                page.wait_for_selector("#build h2")
                page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
                assert page.title().startswith("Build a game") and page.locator("#hero, #games-grid, #demo").count() == 0
                assert page.get_attribute("nav.main a.on", "href") == "/build" and page.get_attribute("nav.main a >> text=Games", "href") == "/#games"
                # The demo game (D-185): Mexican Train, its board and what it customises.
                # FreeCell's card designs (D-311): ten pictures, one on at a time, the flowers first; the round moves on
                # by itself every 3 s while they are in view, and stands still while they are not. Coming back to the
                # section shows another deck at once. A tap on a name shows that design and stops the round.
                on = lambda: page.locator("#cards-pick button.on").inner_text()
                # (read before the decks come into view: from then on the round runs, however slow this computer is)
                assert page.locator("#cards-stage img.on").count() == 1 and on() == "Botanical", on()
                assert page.locator("#cards-stage img").count() == 10 and page.locator("#cards-pick button").count() == 10
                page.locator("#cards").scroll_into_view_if_needed()
                page.wait_for_function("document.querySelector('#cards-stage img.on').complete && document.querySelector('#cards-stage img.on').naturalWidth > 0")
                wait(lambda: on() != "Botanical", 8, "the card designs to move on by themselves")
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(600)
                away = on()
                page.wait_for_timeout(3600)
                assert on() == away, "the round went on while the decks were out of view"
                page.locator("#cards").scroll_into_view_if_needed()
                wait(lambda: on() != away, 4, "another deck on coming back to the section")
                page.click("#cards-pick button >> text=Botanical")
                assert page.get_attribute("#cards-stage img.on", "data-design") == "Botanical"
                page.wait_for_timeout(4500)
                assert page.get_attribute("#cards-stage img.on", "data-design") == "Botanical", "the round went on after a design was chosen"
                page.wait_for_function("document.querySelector('#cards-stage img.on').complete && document.querySelector('#cards-stage img.on').naturalWidth > 0")
                page.locator("#cards").screenshot(path=os.path.join(OUT, "website-cards.png"))
                # The page loaded anew in the same visit goes on from there: not the flowers again.
                page.click("#cards-pick button >> text=Speakeasy")
                page.reload()
                page.locator("#cards").scroll_into_view_if_needed()
                wait(lambda: page.locator("#cards-pick button.on").count() == 1 and on() != "Botanical", 5, "the round to go on after a reload")
                assert on() in ("Speakeasy", "Classic"), on()
                page.locator("#showcase").scroll_into_view_if_needed()
                page.wait_for_function("document.querySelector('#showcase img').complete && document.querySelector('#showcase img').naturalWidth > 0")
                assert page.locator("#showcase .show-list li").count() == 6
                page.locator("#showcase").screenshot(path=os.path.join(OUT, "website-showcase.png"))
                # Its picture changes to the second look once it is above the middle of the window (D-186).
                page.evaluate("window.scrollBy(0, document.querySelector('#show-shot').getBoundingClientRect().bottom - innerHeight * 0.4)")
                page.wait_for_selector("#show-shot.alt")
                page.wait_for_timeout(1400)
                page.locator("#show-shot").screenshot(path=os.path.join(OUT, "website-showcase-lava.png"))
                page.evaluate("window.scrollBy(0, -innerHeight)")
                page.wait_for_selector("#show-shot:not(.alt)")
                # The sling (D-196): the real phone and board at the same moment, side by side.
                page.locator("#sling").scroll_into_view_if_needed()
                page.wait_for_function("[...document.querySelectorAll('#sling img')].every((i) => i.complete && i.naturalWidth > 0)")
                ph, bd = (page.locator(f"#sling {c}").bounding_box() for c in (".sl-phone", ".sl-board"))
                assert ph["x"] + ph["width"] < bd["x"] and abs((ph["y"] + ph["height"] / 2) - (bd["y"] + bd["height"] / 2)) < 4, "the phone beside the board"
                # The schematic above them: the card on the phone and on the board move, and the three steps take turns.
                assert page.locator("#sling .slx-steps li").count() == 3
                moving = page.evaluate("document.getAnimations().filter((a) => a.animationName?.startsWith('slx-')).length")
                assert moving >= 6, f"the sling schematic does not move ({moving} animations)"
                page.wait_for_timeout(1300)
                page.locator("#sling").screenshot(path=os.path.join(OUT, "website-sling.png"))
                page.locator("#debug").scroll_into_view_if_needed()
                page.wait_for_timeout(600)
                page.screenshot(path=os.path.join(OUT, "website-debug.png"))
                # back on the landing page, by the foot (Docker is a section there; The lobby left the foot, D-530)
                page.click("footer a >> text=Docker")
                page.wait_for_url("**/#install")
                page.wait_for_selector("#demo")
                page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
                assert page.locator("text=An iPad makes a small game board").count() == 1, "the iPad as a board"
                for sid in ["build", "install", "table", "service", "about"]:
                    page.locator(f"#{sid}").scroll_into_view_if_needed()
                    page.wait_for_timeout(600)
                    page.screenshot(path=os.path.join(OUT, f"website-{sid}.png"))
                # The terms of service (D-197): beside the version at the foot of the page, on a page of their own.
                foot = page.locator("footer a.terms")
                v, t = page.locator("footer .version").bounding_box(), foot.bounding_box()
                assert abs(v["y"] - t["y"]) < 4 and t["x"] > v["x"], "the terms link right of the version, on its line"
                foot.click()
                page.wait_for_url("**/terms")
                assert page.inner_text("h1") == "Terms of service"
                check_links(page, "the terms")
                assert page.locator("a[href='mailto:klaus@skylar.technology']").count() >= 1
                page.screenshot(path=os.path.join(OUT, "website-terms.png"), full_page=True)
                page.go_back()
                page.wait_for_selector("#games-grid .game")
            else:
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, "website-phone.png"))
                # A game's card on a phone opens its page (D-433).
                page.locator(".game[data-i='3']").scroll_into_view_if_needed()
                page.wait_for_timeout(600)
                page.click(".game[data-i='3']")
                page.wait_for_url("**/games/**")
                page.screenshot(path=os.path.join(OUT, "website-phone-game.png"))
            page.close()
        # The game directory and the games' pages (D-344), at both widths: every picture loads, nothing sticks out
        # sideways, every link has a place to go, each game has 3 to 12 screenshots, and the carousel moves by keys,
        # buttons and dots.
        for width, height in [(1440, 900), (375, 812)]:
            page = b.new_page(viewport={"width": width, "height": height})
            watch(page, f"games {width}")
            page.goto(BASE + "/games")
            page.wait_for_selector(".gcard")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
            assert page.get_attribute("nav.main a.on", "href") == "/#games"
            games = page.eval_on_selector_all(".gcard", "(cs) => cs.map((c) => c.getAttribute('href'))")
            assert len(games) == 22, games
            for y in range(0, page.evaluate("document.body.scrollHeight"), 500):
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(100)
            page.wait_for_timeout(600)
            broken = page.evaluate("[...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.src)")
            assert not broken, f"games: images that did not load: {broken}"
            wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"the game directory scrolls sideways by {wide}px at {width}px"
            check_links(page, f"/games at {width}px")
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f"website-games-{width}.png"))
            for href in games:
                page.goto(BASE + href)
                page.wait_for_selector("#scorecard")
                page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
                n = page.locator(".slide:not(.cr-copy)").count()
                assert 3 <= n <= 12, f"{href}: {n} screenshots"
                assert page.get_attribute("nav.main a.on", "href") == "/#games"
                # The other games' links above the pictures, the same as at the end (D-351).
                navs = page.eval_on_selector_all("nav.pager", "(ns) => ns.map((n) => [n.id, [...n.querySelectorAll('a')].map((a) => a.getAttribute('href'))])")
                assert [x[0] for x in navs] == ["pager-top", "pager-end"] and navs[0][1] == navs[1][1] and len(navs[0][1]) == 3, f"{href}: {navs}"
                top = page.evaluate("[document.querySelector('#scorecard'), document.querySelector('#pager-top'), document.querySelector('#carousel')].map((e) => e.getBoundingClientRect().top + scrollY)")
                assert top[0] < top[1] < top[2], f"{href}: the links above the pictures sit at {top}"
                assert page.locator("#developers li").count() >= 2, f"{href}: points for developers"
                for y in range(0, page.evaluate("document.body.scrollHeight"), 700):
                    page.evaluate(f"window.scrollTo(0, {y})")
                    page.wait_for_timeout(60)
                wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
                assert wide <= 0, f"{href} scrolls sideways by {wide}px at {width}px"
                check_links(page, f"{href} at {width}px")
                # Every slide's picture loads (they are lazy: brought into view one by one with the Next button).
                page.locator("#carousel").scroll_into_view_if_needed()
                for k in range(n):
                    assert page.inner_text("#cr-count") == f"{k + 1} / {n}" or width < 640
                    page.wait_for_function(f"(() => {{ const i = document.querySelectorAll('.slide:not(.cr-copy) img')[{k}]; return i.complete && i.naturalWidth > 0; }})()", timeout=10000)
                    page.click(".cr-btn[data-step='1']")
                    page.wait_for_timeout(450)
                gaps = page.evaluate(CAROUSEL_GAPS)
                assert max(gaps) <= MAX_GAP, f"{href} at {width}px: a gap of {max(gaps)}px between a picture and the dots ({gaps})"
                # Around to the first again; the arrow keys and a dot move it too.
                assert page.locator(".cr-dots button[aria-current=true]").count() == 1
                assert page.evaluate("[...document.querySelectorAll('.cr-dots button')].findIndex((d) => d.getAttribute('aria-current') === 'true')") == 0
                page.focus("#track")
                page.keyboard.press("ArrowRight")
                page.wait_for_timeout(500)
                assert page.evaluate("[...document.querySelectorAll('.cr-dots button')].findIndex((d) => d.getAttribute('aria-current') === 'true')") == 1, f"{href}: ArrowRight"
                page.click(".cr-dots button >> nth=2")
                page.wait_for_timeout(500)
                left = page.evaluate("(() => { const t = document.querySelector('#track'), s = t.querySelectorAll('.slide:not(.cr-copy)')[2]; return (t.scrollLeft - (s.offsetLeft - t.offsetLeft)) / t.clientWidth; })()")
                assert abs(left) < 0.05, f"{href}: the third dot shows the third picture ({left})"
                # Endless (D-351): from the last picture Next shows the first, from the first Previous the last, each in
                # one step: while it moves, the track never shows a picture between them. (A pane is a track's width;
                # the copy of the last picture is pane 0, the pictures 1..n, the copy of the first n + 1.)
                current = "[...document.querySelectorAll('.cr-dots button')].findIndex((d) => d.getAttribute('aria-current') === 'true')"
                pane = "(() => { const t = document.querySelector('#track'); return t.scrollLeft / t.clientWidth; })()"
                page.click(f".cr-dots button >> nth={n - 1}")
                page.wait_for_function(f"Math.abs({pane} - {n}) < 0.01", timeout=10000)
                page.wait_for_timeout(300)
                page.evaluate("""() => { const t = document.querySelector('#track');
                  t.addEventListener('scroll', () => window.__seen.push(t.scrollLeft / t.clientWidth), { passive: true }); }""")
                for step, home, low, high in [(1, 0, n, n + 1), (-1, n - 1, 0, 1)]:
                    page.evaluate("(() => { const t = document.querySelector('#track'); window.__seen = [t.scrollLeft / t.clientWidth]; })()")
                    if step == 1:
                        page.click(".cr-btn[data-step='1']")
                    else:
                        page.focus("#track")
                        page.keyboard.press("ArrowLeft")
                    assert page.text_content("#cr-count") == f"{home + 1} / {n}", f"{href}: the counter after the wrap"
                    page.wait_for_function(f"Math.abs({pane} - {home + 1}) < 0.01", timeout=10000)
                    page.wait_for_timeout(300)
                    seen = page.evaluate("window.__seen")
                    assert len(seen) > 2, f"{href}: the wrap ({step}) did not move: {seen}"
                    # Between the picture it left and the copy it went to, then the jump to the real picture.
                    stray = [round(x, 3) for x in seen if not (low - 0.02 <= x <= high + 0.02 or abs(x - (home + 1)) < 0.02)]
                    assert not stray, f"{href}: the wrap ({step}) passed pictures in between: {stray}"
                    assert page.evaluate(current) == home, f"{href}: the dot after the wrap ({step})"
                    assert page.locator(".slide:not(.cr-copy):not([inert])").count() == 1, f"{href}: one picture current"
                if href == "/games/ge150-pro":
                    amazon = page.locator("a[href*='amazon.com']")
                    assert amazon.count() == 1 and amazon.get_attribute("rel") == "sponsored noopener noreferrer" and "tag=game-table-20" in amazon.get_attribute("href")
                    assert "sponsored" in amazon.inner_text().lower() and page.locator("text=as an Amazon Associate we earn from qualifying purchases").count() >= 1
                if href in ("/games/skat", "/games/ge150-pro"):
                    page.evaluate("window.scrollTo(0, 0)")
                    page.wait_for_timeout(300)
                    page.screenshot(path=os.path.join(OUT, f"website-{href.split('/')[-1]}-{width}.png"))
                    page.locator("#developers").scroll_into_view_if_needed()
                    page.wait_for_timeout(600)
                    page.locator("#developers").screenshot(path=os.path.join(OUT, f"website-{href.split('/')[-1]}-developers-{width}.png"))
            page.close()
        # The side column stays in view while the rules scroll only where it fits (D-369): on a laptop (1366 × 768,
        # 1280 × 720) Skat's links and video are taller than the window, and stuck at the top its video stayed below
        # the window until the rules ended; there it scrolls with the page. Where it fits (1440 × 900) it stays.
        for width, height in [(1366, 768), (1280, 720), (1440, 900)]:
            page = b.new_page(viewport={"width": width, "height": height})
            watch(page, f"side column {width}x{height}")
            stuck = []
            for href in games:
                page.goto(BASE + href)
                page.wait_for_selector("#scorecard")
                page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
                page.wait_for_timeout(100)
                c = page.evaluate(SIDE_COL)
                fits = c["top"] + c["height"] <= c["view"]
                assert c["sticky"] == fits, f"{href} at {width}x{height}: the side column ({c['height']}px) {'stays' if c['sticky'] else 'scrolls'} though it {'fits' if fits else 'does not fit'}"
                assert not c["sticky"] or c["bottom"] <= c["view"], f"{href} at {width}x{height}: the side column's end is below the window ({c})"
                stuck.append(c["sticky"])
            assert any(stuck), f"no game's side column stays in view at {width}x{height}"
            page.close()
        # Each game's page on an iPhone (D-359; Klaus: "I scroll through empty space, then it loads and there is content
        # above"). The pictures of the website are held back until the page has been scrolled to its end, as on a slow
        # network: every picture keeps its place before it comes, so when they all arrive nothing moves, neither what was
        # passed nor the page's height; the layout shifts stay small (CLS < 0.05); and wherever the page is scrolled to,
        # the reveal hides nothing there for long. The carousel's gaps as above.
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=IPHONE)
        ctx.add_init_script(CLS)
        ctx.route("https://i.ytimg.com/**", lambda route: route.fulfill(status=200, content_type="image/png", body=THUMB))
        held, hold = [], [True]
        ctx.route("**/site/**", lambda route: held.append(route) if hold[0] else route.continue_())
        page = ctx.new_page()
        watch(page, "games on an iPhone")
        for href in games:
            hold[0] = True
            page.goto(BASE + href, wait_until="domcontentloaded")
            page.wait_for_selector("#scorecard")
            page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
            unsized = page.evaluate("[...document.querySelectorAll('main img')].filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).map((i) => i.getAttribute('src'))")
            assert not unsized, f"{href}: pictures without their width and height: {unsized}"
            page.wait_for_timeout(1000)
            y, hidden = 0, []
            while True:
                page.evaluate(f"window.scrollTo(0, {y})")
                page.wait_for_timeout(400)
                hidden += [f"{h} at {y}" for h in page.evaluate(HIDDEN_IN_VIEW)]
                if y + 844 >= page.evaluate("document.documentElement.scrollHeight"):
                    break
                y += 600
            assert not hidden, f"{href}: still hidden by the reveal where the page was scrolled to: {hidden}"
            before = page.evaluate(PLACES)
            assert held, f"{href}: no picture was asked for"
            hold[0] = False
            while held:
                held.pop().continue_()
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(300)
            after = page.evaluate(PLACES)
            assert after["height"] == before["height"], f"{href}: the page's height changed from {before['height']} to {after['height']} as its pictures came"
            moved = [f"{a[0]}: {a[1]} -> {b[1]}" for a, b in zip(before["tops"], after["tops"]) if a[1] != b[1]]
            assert not moved, f"{href}: parts moved as the pictures came: {moved[:5]}"
            for y in range(page.evaluate("scrollY"), -600, -600):
                page.evaluate(f"window.scrollTo(0, {max(y, 0)})")
                page.wait_for_timeout(120)
            cls = page.evaluate("window.__cls")
            assert cls < 0.05, f"{href}: layout shift {cls:.3f} ({page.evaluate('window.__shifts')[:4]})"
            gaps = page.evaluate(CAROUSEL_GAPS)
            assert max(gaps) <= MAX_GAP, f"{href} on an iPhone: a gap of {max(gaps)}px between a picture and the dots ({gaps})"
            heads = page.evaluate(HEAD_GAPS)
            wide = [f"{t!r} {g}px" for t, g in heads if g > MAX_HEAD_GAP]
            assert not wide, f"{href} on an iPhone: too much space above a headline (D-360): {wide}"
            print(f"{href} on an iPhone: CLS {cls:.4f}, largest gap between a picture and the dots {max(gaps)}px, above a headline {max(g for _, g in heads)}px")
            if href == "/games/skat":
                page.screenshot(path=os.path.join(OUT, "website-skat-iphone-full.png"), full_page=True)
        ctx.close()
        # A browser that was a remote player keeps the remote service worker (scope "/", D-056): the website's own
        # /games and /games/<id> still open as pages, not as requests to a table (D-346).
        page = b.new_page()
        page.goto(BASE + "/")
        page.evaluate("navigator.serviceWorker.register('/remote-sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready)")
        page.wait_for_function("!!navigator.serviceWorker.controller || navigator.serviceWorker.ready")
        page.reload()
        page.wait_for_function("!!navigator.serviceWorker.controller", timeout=10000)
        for path in ["/games", "/games/skat"]:
            page.goto(BASE + path)
            assert "Open the invite link" not in page.content(), f"{path}: the remote service worker answered"
            page.wait_for_selector(".gcard" if path == "/games" else "#scorecard", timeout=5000)
        # Any other page under the table's paths opened in the window is the table's (D-357): the deck's Terms, opened in
        # a new tab during remote play, goes to the invite page (here none is open, so the worker says so).
        page.goto(BASE + "/deck/terms.html")
        assert "Open the invite link" in page.content(), "/deck/terms.html: not routed to the table"
        # Every link of the landing page to a page of this website (the top bar, the text, the games, the foot) opens
        # as a page when followed, in that same browser: it answers, it is the website's page (its top bar and its
        # <main>), and a place it names ("/#games") is on it. Fetching them, as LINKS does, can't see what a service
        # worker does to a page opened in the window.
        page.goto(BASE + "/")
        hrefs = page.eval_on_selector_all("a[href]", """(as) => [...new Set(as.map((a) => new URL(a.getAttribute('href'), location.href))
          .filter((u) => u.origin === location.origin && !(u.pathname === '/' && u.hash)).map((u) => u.pathname + u.hash))]""")
        pages = [h for h in hrefs if not h.startswith("/site/") and not h.startswith("/download")]
        assert any(h == "/games" for h in pages) and sum(h.startswith("/games/") for h in pages) == 22, pages
        for href in pages:
            page.goto("about:blank")  # (a link to a place on the page open already would not load it again)
            r = page.goto(BASE + href)
            assert r is not None and r.ok, f"the landing page's link {href} answers {r and r.status}"
            if "html" not in (r.headers.get("content-type") or ""):
                continue
            assert "Open the invite link" not in page.content(), f"{href}: the remote service worker answered"
            if href.startswith("/admin"):
                continue
            assert page.locator("h1, h2").count() >= 1, f"{href} is not a page of the website"
            if not href.startswith("/terms"):
                assert page.locator("nav.main").count() == 1 and page.locator("main").count() == 1, f"{href} has no top bar"
            place = href.split("#", 1)[1] if "#" in href else ""
            if place:
                assert page.locator(f"[id='{place}']").count() == 1, f"{href}: no place {place}"
        page.close()
        page = b.new_page()
        page.goto(BASE + "/?signed-out=1")
        page.wait_for_selector("text=You are signed out")
        b.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("website: ok")
