"""Browser check of FreeCell (D-308), the solo game played on the board.

  - the deal lies on the board: 52 cards, eight columns, four free cells, four foundations; the phone only says that the
    game is on the board;
  - a card dropped where it may not go slides back; a tap moves a card where it fits; Undo takes it back;
  - Hint lights a card and its place; dragging the card there makes the move. Following the hints solves the deal:
    cards go home by themselves, one after the other 125 ms apart, each with its sound as it starts, and the game ends
    with "Solved" (and its sound) only when the last card has landed (D-385, D-387), also when the table's finished
    state redraws the board right after the winning move (measured from where the cards are, frame by frame); while
    cards go home, a tap on a card does nothing;
  - turned to face north the board is upside down and dragging still follows the pointer;
  - a deal's number entered in the board's settings (number pad, asked first) deals that deal;
  - Awards and Results shows what was earned (a game for one keeps its awards).

A Table Host of its own (port 8154).
  python3 scripts/e2e/freecell.py out/
"""
import os, sys
from playwright.sync_api import sync_playwright
from common import api, errors, join_deck, open_board, start_table, wait, watch

HOME_PACE = 125  # ms between two cards going home by themselves (games/freecell/assets/pace.js)

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = 8154
BASE = f"http://127.0.0.1:{PORT}"
KEY = "freecell-e2e"


def a(method, path, body=None):
    return api(method, path, body, base=BASE, key=KEY)


proc = start_table(PORT, TABLE_KEY=KEY, PUBLIC_URL=BASE)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        board = br.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        # The end of a game as the board gets it at the table: the update with the winning move, and right after it the
        # table's state with the game finished, which redraws the game's board (without the move's events). At the
        # table both often come before the board's next frame; here, once window.fcHoldWin is set, the winning update is
        # held and handed to the board in one task with the message after it. The games list the board may fetch for
        # that state (D-347: when it was loaded during the game) comes from the last one fetched (the request still goes
        # to the table), so that the redraw stays in that task. window.fcHeld says what came with the winning update.
        # The board is then kept busy for 100 ms more in that task, as a slow computer or a loaded CI runner is: the
        # browser's next frame, and with it the start of the cards' slides, comes that much later, and the sounds must
        # still go with their cards (D-391).
        board.add_init_script("""(() => { const WS = window.WebSocket, get = window.fetch; let games = null, now = false;
          window.fetch = function (url, opts) { const list = String(url).endsWith('/api/v1/games') && (opts?.method ?? 'GET') === 'GET';
            if (list && now && games !== null) { get.call(this, url, opts); return Promise.resolve(new Response(games, { status: 200, headers: { 'content-type': 'application/json' } })); }
            const r = get.call(this, url, opts); if (list) r.then((x) => x.clone().text()).then((t) => (games = t), () => {}); return r; };
          window.WebSocket = class extends WS { constructor(...args) { super(...args); let on = null, held = null;
            Object.defineProperty(this, 'onmessage', { get: () => on, set: (f) => (on = f) });
            const hand = (e) => on?.call(this, e);
            this.addEventListener('message', (e) => {
              const m = (() => { try { return JSON.parse(e.data); } catch { return {}; } })();
              if (held) { const h = held; held = null; clearTimeout(h.timer); window.fcHeld = { with: `${m.ch}/${m.type}` };
                now = true; try { hand(h.e); hand(e); } finally { now = false; }
                const busy = performance.now() + 100; while (performance.now() < busy); return; }
              if (window.fcHoldWin && m.ch === 'game' && m.type === 'board' && (m.payload?.events ?? []).some((x) => x.name === 'won')) {
                window.fcHoldWin = false; held = { e, timer: setTimeout(() => { held = null; window.fcHeld = { with: null }; hand(e); }, 1000) }; return; }
              hand(e); }); } }; })();""")
        open_board(board, BASE + "/board/")
        phone = br.new_context(viewport={"width": 320, "height": 568}, has_touch=True).new_page()  # the narrowest phone
        watch(phone, "phone")
        join_deck(phone, a("GET", "/join")["url"], "Klaus")
        a("POST", "/game/select", {"gameId": "freecell"})
        phone.click("#ready")
        wait(lambda: all(pl["ready"] for pl in a("GET", "/state")["players"]), 5, "the player to be ready")
        a("POST", "/game/start")
        board.wait_for_selector(".fc-root .fc-card")
        board.wait_for_timeout(1800)  # (the deal is dealt out)
        board.screenshot(path=os.path.join(OUT, "freecell-deal.png"))

        # What lies where, read from the page: each card's place by its position.
        STATE = """() => { const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: b.top, left: b.left }; };
          return { cards: [...document.querySelectorAll('.fc-card')].map((el) => ({ card: Number(el.dataset.card), movable: el.classList.contains('fc-movable'), hint: el.classList.contains('fc-hint'), source: el.classList.contains('fc-hint-from'), z: Number(el.style.zIndex), ...r(el) })),
            hintSlot: (() => { const s = document.querySelector('.fc-slot.fc-hint'); return s ? r(s) : null; })(),
            note: document.querySelector('.fc-note').hidden ? '' : document.querySelector('.fc-note').textContent,
            moves: Number(document.querySelector('.fc-moves').textContent), home: document.querySelector('.fc-home').textContent }; }"""
        state = lambda: board.evaluate(STATE)
        s = state()
        assert len(s["cards"]) == 52 and s["moves"] == 0 and s["home"].startswith("0"), s["home"]
        assert board.locator(".fc-slot.fc-cell").count() == 4 and board.locator(".fc-slot.fc-found").count() == 4 and board.locator(".fc-slot.fc-col").count() == 8
        assert "played on the board" in phone.inner_text("#game, #app"), "the phone does not say where the game is"

        # The cards' design (D-310) is chosen on the phone, each shown with a few of its cards; the board changes at
        # once, in the middle of a game, and the table keeps the choice: a board loaded anew shows it again.
        designs = phone.evaluate("async () => (await import('/shared/cards.js')).DESIGNS.map((d) => d.id)")
        phone.wait_for_selector(".fcd-design[data-design=classic].on")
        assert phone.locator(".fcd-design").count() == len(designs) == 10 and phone.locator(".fcd-preview .gtc").count() == 40
        loaded = "() => [...document.querySelectorAll('.gtc img')].every((i) => i.complete && i.naturalWidth > 0)"
        phone.wait_for_function(loaded)
        wide = phone.evaluate("() => document.documentElement.scrollWidth - innerWidth")
        assert wide <= 0, f"the phone's page is {wide} px wider than the screen"
        phone.screenshot(path=os.path.join(OUT, "freecell-phone-designs.png"), full_page=True)
        for d in designs[1:]:
            phone.click(f".fcd-design[data-design={d}]")
            board.wait_for_selector(f".fc-root[data-design={d}]")
            board.wait_for_function(loaded)
            assert board.locator(f".fc-root .fc-card .gtc-{d}.strip .gtc-ix:not(.turned)").count() == 52, f"{d}: a card lost its corner"
            board.wait_for_timeout(300)
            board.screenshot(path=os.path.join(OUT, f"freecell-design-{d}.png"))
        assert board.locator(".fc-card .gtc-botanical").count() == 0 and board.locator(".fc-card img.gtc-scene").count() == 12, "the speakeasy court cards"
        board.reload()
        board.wait_for_selector(".fc-root[data-design=speakeasy]")
        phone.click(".fcd-design[data-design=classic]")
        board.wait_for_selector(".fc-root[data-design=classic]")
        phone.wait_for_selector(".fcd-design[data-design=classic].on")
        board.wait_for_timeout(1800)

        def drag(x0, y0, x1, y1):
            board.mouse.move(x0, y0)
            board.mouse.down()
            board.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, steps=3)
            board.mouse.move(x1, y1, steps=3)
            board.mouse.up()

        def settle():
            """Until every card lies still (cards going home by themselves follow one after the other)."""
            last = None
            for _ in range(120):
                board.wait_for_timeout(150)
                now = [(c["x"], c["y"]) for c in state()["cards"]]
                if now == last:
                    return
                last = now
            raise AssertionError("the cards never came to rest")

        # A card dropped on nothing slides back, and that is no move.
        top = max((c for c in s["cards"] if c["movable"]), key=lambda c: c["y"])
        drag(top["x"], top["top"] + 20, 120, 900)
        settle()
        again = next(c for c in state()["cards"] if c["card"] == top["card"])
        assert abs(again["x"] - top["x"]) < 2 and abs(again["y"] - top["y"]) < 2, f"a card dropped beside the columns did not slide back: {top} -> {again}"
        assert state()["moves"] == 0

        # A tap moves a card where it fits best; Undo takes it back.
        board.mouse.click(top["x"], top["top"] + 20)
        wait(lambda: state()["moves"] == 1, 5, "a tap to move a card")
        settle()
        moved = next(c for c in state()["cards"] if c["card"] == top["card"])
        assert abs(moved["x"] - top["x"]) > 50 or abs(moved["y"] - top["y"]) > 50, "the tapped card did not move"
        board.click(".fc-btn[data-do=undo]")
        settle()
        back = next(c for c in state()["cards"] if c["card"] == top["card"])
        assert abs(back["x"] - top["x"]) < 2 and abs(back["y"] - top["y"]) < 2, "Undo did not put the card back"
        assert board.locator(".fc-btn[data-do=undo]").is_disabled(), "Undo is offered with nothing to take back"

        # Another deal by its number, from the board's settings (the gear): typed on the number pad, and asked first,
        # since the game that is on ends. Cancel keeps the game; the deal's number shows on the board.
        first = board.inner_text(".fc-deal")
        def enter_deal(n, answer):
            board.click("#settings-button")
            board.click(".overlay.settings button.pad-value")
            board.click(".number-pad button[data-clear]")
            for ch in str(n):
                board.click(f".number-pad .keys button[data-key='{ch}']")
            board.click(".number-pad button[data-enter]")
            board.wait_for_selector(f".dialog-backdrop .dialog >> text=Play deal #{n}?")
            board.click(f".dialog-backdrop button[data-x={answer}]")
            board.click(".overlay.settings [data-close-overlay]")
        enter_deal(1, "no")
        board.wait_for_timeout(400)
        assert board.inner_text(".fc-deal") == first, "Cancel started another deal"
        enter_deal(1, "yes")
        wait(lambda: board.inner_text(".fc-deal") == "#1", 5, "deal 1 to be dealt")
        settle()
        assert state()["moves"] == 0 and state()["home"].startswith("0")

        poked = []

        def follow_hint(turned=False):
            """Ask for a hint and make the hinted move by dragging the card to its place. The first time cards go home
            by themselves (four or more), a card is tapped while they go: nothing happens (D-385)."""
            before = state()["moves"]
            home_before = sum(a("GET", "/game/board")["view"]["home"])
            board.click(".fc-btn[data-do=hint]")
            board.wait_for_selector(".fc-card.fc-hint")
            h = state()
            assert h["note"].startswith("Hint:"), h["note"]
            hinted = sorted((c for c in h["cards"] if c["hint"]), key=lambda c: c["z"])
            src = next(c for c in hinted if c["source"])
            dst = next((c for c in hinted if c is not src), None) or h["hintSlot"]
            assert dst, f"the hint shows no place to go: {h['note']}"
            # hold the card near its top (its visible strip in a column); upside down that is its lower edge on the screen
            grab_y = src["top"] + (196 * board.evaluate("() => document.querySelector('.fc-card').getBoundingClientRect().height / 196") - 20 if turned else 20)
            drag(src["x"], grab_y, dst["x"], dst["y"] + (-30 if turned else 30))
            try:
                wait(lambda: state()["moves"] == before + 1, 5, f"the hinted move to be made ({h['note']})")
            except AssertionError:
                board.screenshot(path=os.path.join(OUT, "freecell-stuck.png"))
                print("src", src, "dst", dst, "hinted", [(c["card"], c["movable"]) for c in hinted])
                raise
            if not poked and not turned and sum(a("GET", "/game/board")["view"]["home"]) - home_before >= 4:
                # still going home: a tap on a column's top card that can move is not taken
                t = next((c for c in state()["cards"] if c["movable"] and c["y"] > 300 and c["card"] not in (src["card"],)), None)
                if t:
                    board.mouse.click(t["x"], t["top"] + 20)
                    poked.append(t["card"])
                    settle()
                    assert state()["moves"] == before + 1, "a tap while cards went home made a move"
            settle()

        for _ in range(6):
            follow_hint()
        board.screenshot(path=os.path.join(OUT, "freecell-play.png"))

        # Turned to face north: the board is upside down, and the drag still goes where the pointer goes.
        a("POST", "/rotate", {"degrees": 180})
        board.wait_for_selector(".fc-root.fc-north")
        board.wait_for_timeout(600)
        for _ in range(4):
            follow_hint(turned=True)
        board.screenshot(path=os.path.join(OUT, "freecell-north.png"))
        a("POST", "/rotate", {"degrees": 180})
        board.wait_for_selector(".fc-root:not(.fc-north)")
        board.wait_for_timeout(600)

        # The house rule (D-310, on by default): a foundation's top card may be dragged back to a free cell or a
        # column; that is a move, and Undo takes it back. Switched off in the board's settings, the card stays; the
        # table keeps the choice.
        FOUND = """() => { const r = (e) => e.getBoundingClientRect(); const slots = [...document.querySelectorAll('.fc-found')].map(r);
          const cards = [...document.querySelectorAll('.fc-card')].map((e) => ({ e, b: r(e), z: Number(e.style.zIndex) }));
          const at = (s) => cards.filter((c) => Math.abs(c.b.left - s.left) < 2 && Math.abs(c.b.top - s.top) < 2).sort((a, b) => b.z - a.z)[0];
          const top = slots.map(at).find(Boolean);
          const cell = [...document.querySelectorAll('.fc-cell')].map(r).find((s) => !at(s));
          return top && cell ? { x: top.b.left + top.b.width / 2, y: top.b.top + top.b.height / 2, movable: top.e.classList.contains('fc-movable'), cx: cell.left + cell.width / 2, cy: cell.top + cell.height / 2 } : null; }"""
        for _ in range(60):
            f = board.evaluate(FOUND)
            if f:
                break
            follow_hint()
        assert f and f["movable"], f"no foundation card to take back, or it can't be picked up: {f}"
        before = state()
        drag(f["x"], f["y"], f["cx"], f["cy"])
        wait(lambda: state()["moves"] == before["moves"] + 1, 5, "a card taken back from a foundation to be a move")
        settle()
        assert int(state()["home"].split("/")[0]) == int(before["home"].split("/")[0]) - 1, (before["home"], state()["home"])
        board.click(".fc-btn[data-do=undo]")
        settle()
        assert state()["home"] == before["home"], "Undo did not put the card back on its foundation"
        def house_rule(want):
            board.click("#settings-button")
            row = board.locator(".overlay.settings .row", has_text="taken back from the foundations")
            assert row.locator("button[role=switch]").get_attribute("aria-checked") == ("false" if want else "true")
            row.locator("button[role=switch]").click()
            wait(lambda: row.locator("button[role=switch]").get_attribute("aria-checked") == ("true" if want else "false"), 5, "the house rule's switch to turn")
            board.click(".overlay.settings [data-close-overlay]")
        house_rule(False)
        f = board.evaluate(FOUND)
        assert f and not f["movable"], "with the house rule off a foundation card can still be picked up"
        drag(f["x"], f["y"], f["cx"], f["cy"])
        settle()
        assert state()["home"] == before["home"], "with the house rule off a card left its foundation"
        # The table keeps it with the game's settings (D-325): the next game begins with the rule as it was left.
        wait(lambda: a("GET", "/game-data/freecell").get("settings") == {"takeBack": False}, 5, "the table to keep the house rule")
        house_rule(True)
        assert board.evaluate(FOUND)["movable"]

        # Follow the hints to the end: the game solves. The last move sends the rest home by themselves (deal 1: about
        # a dozen cards), one after the other, through the platform's end of a game as at the table: the winning update,
        # then at once the table's state with the game finished, which redraws the board without the run's delays
        # (here both are handed to the board in one go, as a board gets them when they arrive before its next frame).
        # Read from the page, every frame: where each card is (when it leaves and when it lands), each sound, and when
        # "Solved" shows.
        board.evaluate("""() => { const rec = (window.fcRun = { frames: [], sounds: [], won: null, on: true }); window.fcHoldWin = true;
          const cards = [...document.querySelectorAll('.fc-card')];
          const frame = () => { if (!rec.on) return; rec.frames.push({ t: performance.now(), at: cards.map((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; }) });
            requestAnimationFrame(frame); }; requestAnimationFrame(frame);
          const list = (window.gameTableSounds = []); const push = list.push;
          list.push = function (...a) { for (const n of a) rec.sounds.push({ name: n, t: performance.now() }); return push.apply(this, a); };
          const note = document.querySelector('.fc-note');
          new MutationObserver(() => { if (rec.won === null && note.classList.contains('fc-won')) rec.won = performance.now(); })
            .observe(note, { attributes: true, childList: true, characterData: true, subtree: true }); }""")
        for k in range(400):
            if a("GET", "/state")["phase"] != "active":
                break
            if board.locator(".fc-note.fc-won").count():
                break
            board.evaluate("() => (window.fcRun.frames.length = 0, window.fcRun.sounds.length = 0)")  # (the last move's only)
            follow_hint()
        board.wait_for_selector(".fc-note.fc-won", timeout=20000)
        assert state()["home"].startswith("52"), state()["home"]
        assert poked, "no move sent four cards home by themselves to tap during"
        settle()
        run = board.evaluate("() => (window.fcRun.on = false, window.fcRun)")
        held = board.evaluate("() => window.fcHeld")
        assert held and held["with"] == "lobby/state", f"the winning update was not followed by the table's finished state: {held}"
        # each card that moved: when it left its place and when it lay at its new one for good
        frames = run["frames"]
        first, final = frames[0]["at"], frames[-1]["at"]
        moves = []
        for c in range(52):
            if first[c] == final[c]:
                continue
            # landed: the first frame from which it lies at its place; left: where its slide there began (a card that
            # was dragged first lay still where it was let go until then)
            i = next(i for i in range(len(frames)) if all(g["at"][c] == final[c] for g in frames[i:]))
            j = i - 1
            while j > 0 and frames[j - 1]["at"][c] != frames[j]["at"][c]:
                j -= 1
            moves.append((frames[j]["t"], frames[i]["t"], c))
        moves.sort()
        found_x = board.evaluate("() => Math.min(...[...document.querySelectorAll('.fc-found')].map((e) => Math.round(e.getBoundingClientRect().left)))")
        homes = [m for m in moves if final[m[2]][0] >= found_x - 2]  # (to a foundation: the move's own card too, if it went there)
        lands = [m[1] for m in homes]
        starts = [m[0] for m in homes]
        gaps = [round(b - a) for a, b in zip(lands, lands[1:])]
        t0 = frames[0]["t"]
        print("freecell: the last move, card: left -> landed (ms):", ", ".join(f"{c}: {round(l - t0)} -> {round(d - t0)}" for l, d, c in moves))
        sgaps = [round(b - a) for a, b in zip(starts, starts[1:])]
        print(f"freecell: the last move: {len(homes)} cards go home, leaving {min(sgaps)}..{max(sgaps)} ms and landing {min(gaps)}..{max(gaps)} ms apart; Solved {round(run['won'] - lands[-1])} ms after the last landed")
        home_sounds = [x["t"] for x in run["sounds"] if x["name"] == "fc-home"]
        won = [x["t"] for x in run["sounds"] if x["name"] == "fc-won"]
        own = len(home_sounds) == len(homes) - 1  # (the move's own card went home: its sound is the move's tick)
        # each card's sound as it leaves (the first card is the move's own, with its tick); the win when the last has landed
        off = [round(t - s) for t, s in zip(home_sounds, starts[1:] if own else starts)]
        print(f"freecell: each home sound against its card leaving (ms): {off}")
        assert len(homes) >= 8, f"the last move sent only {len(homes)} cards home"
        assert lands == sorted(lands) and all(80 <= g <= 175 for g in gaps), f"the cards going home don't land one after the other, {HOME_PACE} ms apart: {gaps}"
        assert all(80 <= g <= 175 for g in sgaps), f"the cards going home don't leave one after the other, {HOME_PACE} ms apart: {sgaps}"
        assert run["won"] is not None and run["won"] >= lands[-1], f"'Solved' showed {round(run['won'] - lands[-1])} ms before the last card landed"
        assert len(won) == 1 and (own or len(home_sounds) == len(homes)), f"the sounds of the last move: {[x['name'] for x in run['sounds']]}; dropped {board.evaluate('() => window.gameTableSoundsDropped ?? []')}"
        assert all(-60 <= o <= 60 for o in off), f"the home sounds are not played as their cards leave: {off} ms"
        assert won[0] >= lands[-1], f"the win's sound played {round(lands[-1] - won[0])} ms before the last card landed"
        board.screenshot(path=os.path.join(OUT, "freecell-solved.png"))

        # Awards and Results: a game for one keeps its awards.
        board.wait_for_selector("#stats-button:not([hidden])", timeout=20000)
        board.click("#stats-button")
        board.wait_for_selector(".overlay.statistics .stats-panel")
        titles = board.locator(".overlay.statistics .award h3").all_inner_texts()
        assert "Solved" in titles and "Good Advice" in titles, f"the awards of a solved game with hints: {titles}"
        assert "On Your Own" not in titles, titles
        board.screenshot(path=os.path.join(OUT, "freecell-awards.png"))
        br.close()
finally:
    proc.terminate()
if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: freecell")
