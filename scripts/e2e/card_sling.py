"""Browser check of the sling (D-189) with the test game Card Sling: a phone drags a card a third off its top (the board
shows the back of it at the player's edge, with the same tilt), flings it onto the pile, then draws one. Screenshots
of the board and the phone at each stage. The phone's game gets each message's events once: redraws for the lobby
pass none, as on the board. Then (D-439) a card pushed out on the left of the phone lands left of one pushed out on
the right, and a card dragged from the pile onto the player's seat plate on the board flies there and comes in on the
phone, in place of one that leaves for the pile.
  python3 scripts/e2e/card_sling.py out/
"""
import os, sys, time
from playwright.sync_api import sync_playwright
from common import api, errors, join_deck, start_table, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8133
BASE = f"http://127.0.0.1:{PORT}"
CHROMIUM = os.environ.get("CHROMIUM_PATH")


def a(m, p, b=None):
    return api(m, p, b, base=BASE, key="k")


proc = start_table(PORT, TABLE_KEY="k", PUBLIC_URL=BASE, AI_DELAY_MS="150", SHOW_TEST_GAMES="1")
try:
    with sync_playwright() as p:
        br = p.chromium.launch(**({"executable_path": CHROMIUM} if CHROMIUM else {}))
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        # Count the gestures the board receives.
        board.add_init_script("""(() => { const W = window.WebSocket; window.__g = 0;
          window.WebSocket = function (...a) { const ws = new W(...a); ws.addEventListener('message', (e) => { if (String(e.data).includes('"type":"gesture"')) window.__g++; }); return ws; };
          window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, W); })()""")
        board.goto(BASE + "/board/")
        board.wait_for_selector("button.tile")
        phone = br.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        watch(phone, "phone")
        # The phone's game module, wrapped: every update records how many events it got.
        WRAP = """import * as real from "/games/card-sling/deck.js?real=1";
export function mount(root, ctx) {
  const inst = real.mount(root, ctx);
  return { ...inst, update(v, events, info) { (window.__events ??= []).push(events.length); return inst.update(v, events, info); } };
}"""
        phone.route(lambda u: "/games/card-sling/deck.js?v=" in u, lambda r: r.fulfill(status=200, content_type="text/javascript", body=WRAP))
        join_deck(phone, a("GET", "/join")["url"], "Klaus")
        a("POST", "/layout", {"seats": 4})
        a("POST", "/ai", {})
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "card-sling", "settings": {"aiSeconds": 8}})
        phone.click("#ready")
        time.sleep(0.4)
        a("POST", "/game/start", {})
        phone.wait_for_selector(".csd-card")
        assert phone.locator("[data-sling]").count() == 7
        board.wait_for_selector(".cs-root .kit-plate")
        time.sleep(0.8)

        # The system takes the finger away while a card is all the way out (D-483): nobody let go, so nothing is played.
        phone.evaluate("""() => {
          const el = document.querySelectorAll('.csd-card')[2], r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
          const say = (type, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, clientX: x, clientY: y }));
          el.setPointerCapture = () => {};
          say('pointerdown', y); say('pointermove', y - 300); say('pointermove', -r.height); say('pointercancel', 0);
        }""")
        time.sleep(0.8)
        assert phone.locator("[data-sling]").count() == 7 and not phone.locator(".sling-drag").count(), "a drag that was cancelled played the card"

        card = phone.locator(".csd-card").nth(3)
        b = card.bounding_box()
        x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
        top = phone.evaluate("document.querySelector('.csd').getBoundingClientRect().top")
        # 1. A third out: the card's top goes a third of its height above the game area's top.
        third = y - (b["y"] - top) - b["height"] / 3
        phone.mouse.move(x, y)
        phone.mouse.down()
        steps = 30
        for i in range(1, steps + 1):
            phone.mouse.move(x + 30 * i / steps, y + (third - y) * i / steps)
            time.sleep(0.016)
        time.sleep(0.4)
        phone.screenshot(path=os.path.join(OUT, "sling-1-phone-third.png"))
        board.screenshot(path=os.path.join(OUT, "sling-1-board-third.png"))
        shown = board.evaluate("(() => { const c = [...document.querySelectorAll('.sling-item')].find(e => e.style.visibility === 'visible'); return c && { t: c.style.transform, back: c.textContent.includes('SLING') } })()")
        print("board while a third out:", shown)
        assert shown, "the board shows nothing at the seat"
        assert shown["back"], "the board shows the card's face before it is played"
        assert "rotate(0deg)" not in shown["t"], "the tilt on the phone is not on the board"
        # Where the board shows it: in front of the player's seat, where its flight will start (D-194).
        here = board.evaluate("""(() => {
          const c = [...document.querySelectorAll('.sling-item')].find(e => e.style.visibility === 'visible').getBoundingClientRect();
          const p = [...document.querySelectorAll('.kit-plate')].find(e => e.textContent.includes('Klaus')).getBoundingClientRect();
          const s = innerWidth / 1920;
          return { card: (c.left + c.width / 2) / s, plate: (p.left + p.width / 2) / s };
        })()""")
        # The phone says where across it the card is (−1…1); the board puts it that far along the edge (spread 160).
        x = phone.evaluate("""(() => {
          const a = document.querySelector('.csd').getBoundingClientRect(), c = document.querySelector('.sling-drag').getBoundingClientRect();
          return Math.max(-1, Math.min(1, (c.left + c.width / 2 - a.left - a.width / 2) / (a.width / 2)));
        })()""")
        want = here["plate"] + x * 160
        print("card centre", round(here["card"]), "expected", round(want))
        assert abs(here["card"] - want) < 12, f"the card at the seat is off its place: {here}, x={x}"
        # 2. Back down a little and fling it up: it leaves and flies to the pile.
        for i in range(1, 6):
            phone.mouse.move(x + 30, third - 40 * i)
            time.sleep(0.008)
        phone.mouse.up()
        time.sleep(0.22)
        board.screenshot(path=os.path.join(OUT, "sling-2-board-flying.png"))
        time.sleep(1.4)
        board.screenshot(path=os.path.join(OUT, "sling-3-board-landed.png"))
        assert board.locator(".cs-pile > div").count() >= 1, "the card is on the pile"
        assert phone.locator(".csd-card").count() == 6
        # 3. Draw: the card flies to the seat, then comes in at the top of the phone.
        # A draw: the card thrown to the seat lands exactly where it then slips off the edge (no jump, D-194).
        board.evaluate("""window.__landed = null; window.__slot = null;
          new MutationObserver((ms, obs) => { for (const m of ms) for (const n of m.removedNodes) if (n.classList?.contains('sling-flight')) {
            window.__landed = window.__lastFlight; obs.disconnect();
            requestAnimationFrame(() => requestAnimationFrame(() => { const it = [...document.querySelectorAll('.sling-item')].find(e => e.style.visibility === 'visible');
              if (it) { const r = it.getBoundingClientRect(); window.__slot = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } })); } })
            .observe(document.querySelector('.sling-layer'), { childList: true });
          setInterval(() => { const f = document.querySelector('.sling-flight'); if (f) { const r = f.getBoundingClientRect(); window.__lastFlight = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } }, 10);""")
        phone.click(".csd-draw")
        time.sleep(0.35)
        board.screenshot(path=os.path.join(OUT, "sling-4-board-draw.png"))
        time.sleep(0.45)
        phone.screenshot(path=os.path.join(OUT, "sling-5-phone-draw.png"))
        time.sleep(1.2)
        assert phone.locator(".csd-card").count() == 7
        landed, slot = board.evaluate("window.__landed"), board.evaluate("window.__slot")
        print("drawn card: flight ended at", landed, "slot shows it at", slot)
        assert landed and slot and abs(landed["x"] - slot["x"]) < 12 and abs(landed["y"] - slot["y"]) < 30, "the drawn card jumps at the seat"
        print("gestures received by the board:", board.evaluate("window.__g"))
        # 3b. A change in the lobby redraws the phone: the game gets no events again (it got the draw's once).
        seen = phone.evaluate("window.__events.length")
        assert sum(phone.evaluate("window.__events")) > 0, "the phone's game never got events"
        a("POST", "/display", {"sound": False})
        a("POST", "/display", {"sound": True})
        time.sleep(0.6)
        redraws = phone.evaluate(f"window.__events.slice({seen})")
        assert redraws and all(n == 0 for n in redraws[:2]), f"a lobby redraw repeated events on the phone: {redraws}"
        # 4. An AI player's card flies in from its seat.
        board.wait_for_selector(".sling-flight", timeout=20000)
        time.sleep(0.15)
        board.screenshot(path=os.path.join(OUT, "sling-6-board-ai.png"))

        # 5. Aim (D-439): a card pushed out on the left lands left of the pile, one on the right lands right.
        def push(side):
            c = phone.locator(".csd-card").nth(0 if side < 0 else -1)
            b = c.bounding_box()
            # (the cards overlap: press the part of the first one that shows, and read which card is under the press)
            x0, y0 = b["x"] + (16 if side < 0 else b["width"] / 2), b["y"] + b["height"] / 2
            cid = phone.evaluate(f"document.elementFromPoint({x0}, {y0}).closest('[data-sling]').dataset.sling")
            area = phone.evaluate("(() => { const r = document.querySelector('.csd').getBoundingClientRect(); return { l: r.left, w: r.width, t: r.top }; })()")
            tx = area["l"] + area["w"] / 2 + side * area["w"] * 0.36
            phone.mouse.move(x0, y0)
            phone.mouse.down()
            for i in range(1, 16):  # sideways first, at the hand's height
                phone.mouse.move(x0 + (tx - x0) * i / 15, y0)
                time.sleep(0.016)
            ty = area["t"] - b["height"] * 0.1  # then straight up until more than half is out
            for i in range(1, 31):
                phone.mouse.move(tx, y0 + (ty - y0) * i / 30)
                time.sleep(0.016)
            phone.mouse.up()
            return int(cid)

        def landed_at(cid):
            board.wait_for_selector(f'.cs-pile [data-card="{cid}"]', timeout=5000)
            return board.evaluate(f"""(() => {{ const r = document.querySelector('.cs-pile [data-card="{cid}"]').getBoundingClientRect(), s = innerWidth / 1920;
              return {{ x: (r.left + r.width / 2) / s, y: (r.top + r.height / 2) / s }}; }})()""")

        left_id = push(-1)
        time.sleep(1.6)
        right_id = push(1)
        time.sleep(1.6)
        left, right = landed_at(left_id), landed_at(right_id)
        # Klaus's left is the board's left when his plate faces up from the south edge, its right from the north.
        rot = board.evaluate("""(() => { const p = [...document.querySelectorAll('.kit-plate')].find(e => e.textContent.includes('Klaus'));
          const m = /rotate\\((-?[\\d.]+)deg\\)/.exec(p.style.transform); return m ? Number(m[1]) : 0; })()""")
        print("pushed left landed at", left, "pushed right at", right, "seat turned", rot)
        assert rot in (0, 180), f"expected Klaus at the south or north edge, turned {rot}"
        gap = (right["x"] - left["x"]) * (1 if rot == 0 else -1)
        assert gap > 250, f"a card pushed out on the right does not land right of one pushed out on the left: {left} {right}"
        board.screenshot(path=os.path.join(OUT, "sling-7-board-left-right.png"))

        # 6. Drag back (D-439): the right-hand card, dragged from the pile onto Klaus's plate, flies there and comes in
        # on his phone in place of one that leaves for the pile.
        assert board.locator(".cs-root.cs-can-take").count() == 1, "the board may not take cards back for Klaus"
        board.evaluate("""window.__took = new Set(); new MutationObserver(() => { if (document.querySelector('.cs-root.cs-taking')) window.__took.add('cs-taking');
            if (document.querySelector('.sling-flight')) window.__took.add('flight'); })
          .observe(document.querySelector('.cs-root'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });""")
        phone.evaluate("""window.__seen = new Set(); new MutationObserver((ms) => { for (const m of ms) for (const n of [m.target, ...m.addedNodes])
            for (const k of ['csd-leaving', 'csd-arrive']) if (n.classList?.contains(k)) window.__seen.add(k); })
          .observe(document.querySelector('.csd'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });""")
        hand_before = phone.evaluate("[...document.querySelectorAll('[data-sling]')].map(e => Number(e.dataset.sling))")
        r = board.locator(f'.cs-pile [data-card="{right_id}"]').bounding_box()
        gx, gy = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
        grabbed = board.evaluate(f"Number(document.elementFromPoint({gx}, {gy}).closest('[data-card]').dataset.card)")
        plate = board.evaluate("""(() => { const r = [...document.querySelectorAll('.kit-plate')].find(e => e.textContent.includes('Klaus')).getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()""")
        board.mouse.move(gx, gy)
        board.mouse.down()
        for i in range(1, 26):
            board.mouse.move(gx + (plate["x"] - gx) * i / 25, gy + (plate["y"] - gy) * i / 25)
            time.sleep(0.016)
        time.sleep(0.2)
        assert board.locator(".cs-pile .cs-dragging").count() == 1, "the pile card does not follow the finger"
        assert board.locator(".cs-catch:not([hidden])").count() == 1, "the plate does not show it will catch the card"
        board.screenshot(path=os.path.join(OUT, "sling-8-board-drag-over-plate.png"))
        board.mouse.up()
        board.wait_for_selector(".cs-root.cs-taking", timeout=3000)
        time.sleep(0.3)
        board.screenshot(path=os.path.join(OUT, "sling-9-board-take-back.png"))
        phone.wait_for_selector(".csd-card.csd-arrive", timeout=4000)
        phone.evaluate("window.__arriving = document.querySelector('.csd-arrive')")
        time.sleep(0.25)
        phone.screenshot(path=os.path.join(OUT, "sling-10-phone-receiving.png"))  # the taken card coming in at the top
        time.sleep(0.75)
        phone.screenshot(path=os.path.join(OUT, "sling-11-phone-received.png"))  # in the place of the card it replaced
        assert phone.evaluate("window.__arriving.isConnected"), "a redraw cut the card's arrival short"
        time.sleep(1.2)
        hand_after = phone.evaluate("[...document.querySelectorAll('[data-sling]')].map(e => Number(e.dataset.sling))")
        print("took back", grabbed, "hand before", hand_before, "after", hand_after)
        assert grabbed in hand_after, "the card taken back is not on the phone"
        assert len(hand_after) == len(hand_before), "the card taken back did not replace one"
        gone = [c for c in hand_before if c not in hand_after]
        assert len(gone) == 1 and hand_after.index(grabbed) == hand_before.index(gone[0]), f"not in the place of the card it replaced: {gone}"
        assert board.locator(f'.cs-pile [data-card="{grabbed}"]').count() == 0, "the card taken back is still on the pile"
        assert board.locator(f'.cs-pile [data-card="{gone[0]}"]').count() == 1, "the replaced card is not on the pile"
        assert board.locator(".cs-root.cs-taking").count() == 0, "the board's take-back animation never ended"
        took, seen = board.evaluate("[...window.__took]"), phone.evaluate("[...window.__seen]")
        print("board saw", took, "phone saw", seen)
        assert {"cs-taking", "flight"} <= set(took), took
        assert {"csd-leaving", "csd-arrive"} <= set(seen), seen
        # Let go away from any plate: the card slides back onto the pile, nothing taken.
        top = board.evaluate("Number([...document.querySelectorAll('.cs-pile [data-card]')].at(-1).dataset.card)")
        r = board.locator(f'.cs-pile [data-card="{top}"]').bounding_box()
        gx, gy = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
        top = board.evaluate(f"Number(document.elementFromPoint({gx}, {gy}).closest('[data-card]').dataset.card)")
        board.mouse.move(gx, gy)
        board.mouse.down()
        for i in range(1, 11):
            board.mouse.move(gx + 30 * i, gy - 15 * i)
            time.sleep(0.016)
        board.mouse.up()
        time.sleep(0.6)
        assert board.locator(f'.cs-pile [data-card="{top}"]').count() == 1, "a card let go away from the plates left the pile"
        assert top not in phone.evaluate("[...document.querySelectorAll('[data-sling]')].map(e => Number(e.dataset.sling))")
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: card sling")
