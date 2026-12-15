"""Browser check of joining through the game service with the board's one QR code (D-405).
  python3 scripts/e2e/join_anywhere.py out/

A cloud service (port 8201) and three Table Hosts of its own:
  - "Den" (8202), connected to the service, announces an address no phone here can reach (10.255.255.1), like a table
    whose phone is on mobile data: the board's QR code is a link on the service; a phone opens it, gets its deck over
    the brokered connection, takes a seat as a player at the table (no remote place, no remote board), plays a round of
    Coin Flip, closes its page and comes back to its seat. The 4 digits are refused that way, an old QR code says so,
    and when the service goes the board warns beside the QR code, and stops when it is back. The service's console
    counts the phone's connection under *Relay use* (D-407): a phone with the QR code, direct (there is no relay here),
    with its data; an older table that reports nothing is marked so; the counts are kept when the service restarts.
  - "Hall" (8203), connected, announces this computer's own network address: the same link hands the phone over to
    the table's own address, as on the table's Wi-Fi.
  - "Shed" (8204), without the service: the notice "Local network only", the old QR code, in all four facings.

Den's board also shows the local address's QR code (D-409): its address under the QR code opens a window over the QR
code with a QR code of the table's own address (read back from the picture the board shows, as a camera would), the
one Shed shows; ✕, a tap on that QR code, a tap beside it and Escape close it; the keyboard opens it; it follows *New
code*; it fits in all four facings, closes by itself after a minute, and works on the board on another screen (a browser
that reaches Den from 127.0.0.2, through common.device_relay).
"""
import os, re, socket, sys, tempfile, time
from playwright.sync_api import sync_playwright
from common import call, device_relay, errors, pair_table, qr_text, start_cloud, start_table, table_api, table_down, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
ADMIN = "admin-token-for-e2e-0001"
CLOUD = "http://127.0.0.1:8201"
DEN, HALL, SHED = "http://127.0.0.1:8202", "http://127.0.0.1:8203", "http://127.0.0.1:8204"
PHONE = {"width": 390, "height": 844}
LOCAL_NOTE = "Local network only: phones join on this Wi-Fi."
LOCAL_QR_NOTE = "Local address: for phones on the same Wi-Fi as this table"
WARNING = "No connection to the game service: phones can't join from outside. Restart as a local table to play on this Wi-Fi only."


def own_address():
    """This computer's address on its network (not 127.0.0.1), or None: what a table gives phones on its Wi-Fi."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None
    finally:
        s.close()


def shot(page, name):
    page.screenshot(path=os.path.join(OUT, f"anywhere-{name}.png"))


def svg_at(page, src):
    """A picture the board shows, as the board's page loads it from the table."""
    return page.evaluate("(src) => fetch(src).then((r) => r.text())", src)


def local_qr(page):
    """The text the window's QR code holds, read from the picture the board shows (D-409)."""
    return qr_text(svg_at(page, page.get_attribute("aside.join .local-qr img", "src")))


OPENER = "aside.join button[data-local-qr]"
# The window, its QR code and its text inside the join panel, the panel on the board's lobby, clear of seat plates and
# corner buttons; ✕ clear of the QR code and the text.
LOCAL_QR_FITS = """() => { const j = document.querySelector('aside.join'), w = j.querySelector('.local-qr'), c = document.getElementById('center').getBoundingClientRect();
  const box = (e) => e.getBoundingClientRect(), inside = (x, y) => x.left >= y.left - 1 && x.right <= y.right + 1 && x.top >= y.top - 1 && x.bottom <= y.bottom + 1;
  const apart = (x, y) => x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top;
  const r = box(j), q = box(w.querySelector('img')), t = box(w.querySelector('.local-qr-text')), x = box(w.querySelector('.local-qr-x')), e = box(w.querySelector('.eyebrow'));
  const hit = [...document.querySelectorAll('#seats .seat, #corners .corner')].filter((el) => { const s = box(el);
    return s.width && s.left < r.right && r.left < s.right && s.top < r.bottom && r.top < s.bottom; }).length;
  return { window: inside(box(w), r), parts: [q, t, x, e].every((b) => inside(b, box(w)) && b.width > 0), panel: inside(r, c), hit,
    clear: apart(x, q) && apart(x, t) && apart(x, e) && apart(q, t), qr: Math.min(q.width, q.height) }; }"""


def relay_use():
    """What the console's Relay use section reads (D-407)."""
    return call(CLOUD, "GET", "/admin/api/relay-use", headers={"authorization": f"Bearer {ADMIN}"})


def open_console(b):
    """The service's console, signed in with the admin token (development mode), at its Relay use section."""
    page = b.new_page(viewport={"width": 1280, "height": 1000})
    watch(page, "console", ignore=("status of 401",))  # /admin/api/me before signing in (development mode)
    page.goto(CLOUD + "/admin")
    page.fill("#token", ADMIN)
    page.click("#signin-form button")
    page.wait_for_selector("#relay-section #relay-months tr")
    return page


cloud_data = tempfile.mkdtemp(prefix="e2e-cloud-")
cloud_env = dict(ADMIN_TOKEN=ADMIN, PUBLIC_URL=CLOUD, ICE_SERVERS="[]", DATA_DIR=cloud_data, JOIN_LINKS="1")
cloud = start_cloud(8201, **cloud_env)
den = start_table(8202, PUBLIC_URL="http://10.255.255.1:8202", TABLE_KEY="k", TABLE_NAME="Den", CLOUD_URL=CLOUD, CLOUD_HEARTBEAT_MS="1000", AI_DELAY_MS="200")
lan = own_address()
hall = start_table(8203, PUBLIC_URL=f"http://{lan}:8203", TABLE_KEY="k", TABLE_NAME="Hall", CLOUD_URL=CLOUD, CLOUD_HEARTBEAT_MS="1000") if lan else None
shed = start_table(8204, PUBLIC_URL=SHED, TABLE_KEY="k", TABLE_NAME="Shed")
a = table_api(DEN)


def state(api=a):
    return api("GET", "/state")


def link(api=a):
    """The link in the board's QR code, once the service has taken the table's reference."""
    return wait(lambda: (state(api).get("joinAnywhere") or {}).get("url"), 20, "the QR code's link through the service")


try:
    pair_table(CLOUD, ADMIN, a)
    if hall:
        pair_table(CLOUD, ADMIN, table_api(HALL))
    with sync_playwright() as p:
        # No WebRTC flags: phones hide their own addresses behind mDNS names, and the table must be reached all the same.
        # (The table's own address is opened directly, also where the browser is given a proxy for everything else.)
        direct = ",".join(x for x in (os.environ.get("NO_PROXY") or os.environ.get("no_proxy"), lan) if x)
        b = p.chromium.launch(env={**os.environ, "NO_PROXY": direct, "no_proxy": direct})

        # ---------- the board of a connected table: one QR code, through the service ----------
        board = b.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "Den's board")
        board.goto(DEN + "/board/")
        board.wait_for_selector("text=Pick a game")
        url = link()
        assert re.fullmatch(re.escape(CLOUD) + r"/t/[A-Z2-9]{10}#[A-Z2-9]{16}", url), url
        board.wait_for_selector("aside.join .join-note >> text=Scan to join from anywhere")
        assert board.inner_text("aside.join .eyebrow").strip().lower() == "scan to join"
        # The address to type stays the table's own, with the 4 digits.
        assert board.inner_text("aside.join .url").replace("\n", "") == state()["joinUrl"] and re.fullmatch(r"\d{4}", board.inner_text("aside.join .code").strip())
        assert board.locator("aside.join .join-note.local").count() == 0
        # The QR code holds the service's link: the picture is the one the table draws for it.
        assert board.get_attribute("aside.join img", "src").endswith(__import__("urllib.parse").parse.quote(url, safe=""))
        shot(board, "lobby-connected")
        # The same reading as below for the local QR code, on the service's QR code: its link.
        assert qr_text(svg_at(board, board.get_attribute("aside.join > img", "src"))) == url

        # ---------- the local address's QR code (D-409) ----------
        lan_url = state()["joinUrl"]
        assert board.get_attribute(OPENER, "aria-label") == f"Show the QR code of the table's local address, {lan_url}"
        assert board.locator("aside.join .local-qr").count() == 0
        board.click(OPENER)
        board.wait_for_selector("aside.join .local-qr img")
        # Exactly what a table without the service puts in its QR code: its own address with the 4 digits.
        assert local_qr(board) == lan_url and re.fullmatch(r"http://10\.255\.255\.1:8202/j/\d{4}", lan_url), lan_url
        assert board.inner_text("aside.join .local-qr-note").strip() == LOCAL_QR_NOTE
        assert board.inner_text("aside.join .local-qr .url").replace("\n", "") == lan_url
        assert board.get_attribute("aside.join .local-qr", "role") == "dialog"
        board.wait_for_timeout(300)  # the picture drawn
        shot(board, "local-qr-south")
        # ✕ closes it, and the service's QR code shows again.
        board.click("aside.join .local-qr-x")
        board.wait_for_selector("aside.join .local-qr", state="detached")
        assert board.is_visible("aside.join > img") and board.get_attribute("aside.join > img", "src").endswith(__import__("urllib.parse").parse.quote(url, safe=""))
        # A tap on its QR code closes it; it opens again.
        board.click(OPENER)
        board.click("aside.join .local-qr img")
        board.wait_for_selector("aside.join .local-qr", state="detached")
        # A tap beside it closes it.
        board.click(OPENER)
        board.wait_for_selector("aside.join .local-qr")
        board.click("h1 >> text=Pick a game")
        board.wait_for_selector("aside.join .local-qr", state="detached")
        # The keyboard: Enter on the address opens it with ✕ focused, Escape closes it and goes back to the address;
        # Space opens it, Enter on ✕ closes it.
        board.focus(OPENER)
        board.keyboard.press("Enter")
        board.wait_for_selector("aside.join .local-qr")
        assert board.evaluate("document.activeElement.matches('.local-qr-x')"), "✕ has the focus"
        board.keyboard.press("Escape")
        board.wait_for_selector("aside.join .local-qr", state="detached")
        assert board.evaluate("document.activeElement.matches('[data-local-qr]')"), "the address has the focus again"
        board.keyboard.press(" ")
        board.wait_for_selector("aside.join .local-qr")
        board.keyboard.press("Enter")
        board.wait_for_selector("aside.join .local-qr", state="detached")
        # New code while it is open: its QR code follows.
        board.click(OPENER)
        board.wait_for_selector("aside.join .local-qr img")
        a("POST", "/join/new", {})
        new_lan = wait(lambda: (lambda u: u if u != lan_url else None)(state()["joinUrl"]), 10, "a new code")
        board.wait_for_function("(u) => document.querySelector('aside.join .local-qr img')?.getAttribute('src').endsWith(encodeURIComponent(u))", arg=new_lan)
        assert local_qr(board) == new_lan
        assert board.inner_text("aside.join .local-qr .url").replace("\n", "") == new_lan
        url = wait(lambda: (lambda u: u if u != url else None)(link()), 10, "the new code's link")  # changed together (D-405)
        time.sleep(1.5)  # the service learns the new reference with the table's next heartbeat (1 s here)
        # It turns with the lobby and fits in all four facings.
        for edge in ["west", "north", "east", "south"]:
            a("POST", "/face", {"edge": edge})
            wait(lambda: state()["frontEdge"] == edge, 5, f"facing {edge}")
            board.wait_for_timeout(600)
            assert board.locator("aside.join .local-qr").count() == 1, f"the window stays open facing {edge}"
            f = board.evaluate(LOCAL_QR_FITS)
            assert f["window"] and f["parts"] and f["panel"] and f["clear"] and not f["hit"] and f["qr"] >= 150, f"the local QR code does not fit facing {edge}: {f}"
            if edge in ("west", "south"):
                shot(board, f"local-qr-{edge}")
        board.click("aside.join .local-qr-x")
        board.wait_for_selector("aside.join .local-qr", state="detached")

        # ---------- a phone that can't reach the table's own address joins through the service ----------
        ctx = b.new_context(viewport=PHONE, is_mobile=True, has_touch=True)
        phone = ctx.new_page()
        watch(phone, "Ann's phone")
        phone.goto(url)
        deck = phone.frame_locator("#deck")
        deck.locator("input[name=name]").wait_for(timeout=30000)
        assert phone.url == url.split("#")[0], f"the key must leave the address bar: {phone.url}"
        deck.locator("input[name=name]").fill("Ann")
        shot(phone, "phone-name")
        deck.locator("button[type=submit]").click()
        deck.locator(".who h1 >> text=Ann").wait_for(timeout=20000)
        ann = wait(lambda: [x for x in state()["players"] if x["name"] == "Ann"])[0]
        assert ann["location"] == "local" and ann["seat"] is not None and ann["connected"], ann
        st = state()
        assert st["remote"]["players"] == 0 and st["watchers"] == [], "a phone from outside uses no remote place"
        conn = a("GET", "/connections")
        assert conn["remoteBoards"] == 0 and conn["decks"] == 1, conn
        assert phone.locator("iframe").count() == 1, "a deck only: no board in the phone's page"
        shot(phone, "phone-joined")
        board.wait_for_selector(".seat >> text=Ann")

        # ---------- the console counts her connection under Relay use (D-407) ----------
        # A table from before the count: paired, with heartbeats that report nothing.
        attic = "t_e2e_older_table_0001"
        pairing = call(CLOUD, "POST", "/api/tables/hello", {"tableId": attic, "name": "Attic"})["pairingCode"]
        call(CLOUD, "POST", f"/admin/api/tables/pair/{pairing}", {}, {"authorization": f"Bearer {ADMIN}"})
        attic_token = call(CLOUD, "POST", "/api/tables/hello", {"tableId": attic, "name": "Attic"})["tableToken"]
        call(CLOUD, "POST", "/api/tables/heartbeat", {"metrics": {}}, {"authorization": f"Bearer {attic_token}"})
        use = wait(lambda: (lambda u: u if u["months"][0]["bytesDirect"] > 10_000 else None)(relay_use()), 20, "the table's report of the phone's connection")
        now = use["months"][0]
        assert now["connections"] == 1 and now["relayed"] == 0 and now["bytesRelayed"] == 0 and now["relayMs"] == 0 and now["brokered"] >= 1, now
        assert use["relay"]["kind"] == "none" and use["freeGb"] == 1000, use
        admin = open_console(b)
        assert admin.inner_text("#relay-section h2") == "Relay use"
        assert "No relay is set up (STUN only)." in admin.inner_text("#relay-state")
        assert admin.get_attribute("#relay-state .dot", "data-relay") == "none"
        tiles = [t.replace("\n", " ") for t in admin.locator("#relay-tiles .tile").all_inner_texts()]
        assert tiles[0].startswith("1 connection in ") and tiles[1] == "0 · 0 % used the relay" and tiles[2] == "0 s relayed time" and tiles[3] == "0 relayed data, estimated", tiles
        assert admin.inner_text("#relay-estimate") == "0 of 1000 GB"
        assert "Cloudflare's free allowance (check Cloudflare's pricing)" in admin.inner_text("#relay-allowance")
        row = admin.locator("#relay-months tr").first.locator("td").all_inner_texts()
        assert row[1] == "1" and row[2] == "0 · 0 %" and row[4] == "0 s" and row[5] == "0" and re.fullmatch(r"\d+(\.\d)? (kB|MB)", row[6]), row
        # Per table and the latest connections are folded away until asked for.
        assert not admin.is_visible("#relay-tables") and not admin.is_visible("#relay-recent")
        admin.click("#relay-by-table summary")
        den_row = admin.locator("#relay-tables tr", has_text="Den").locator("td").all_inner_texts()
        assert den_row[1] == "1 · 1 open" and den_row[2] == "0 · 0 %", den_row
        assert admin.locator("#relay-tables tr", has_text="Attic").locator("[data-relay-silent]").inner_text() == "no data from this table's version"
        admin.click("#relay-recent-box summary")
        latest = admin.locator("#relay-recent tr").first.locator("td").all_inner_texts()
        assert latest[1] == "Den" and latest[2] == "phone (QR code)" and latest[3] == "direct" and latest[7] == "open", latest
        # The section keeps what was opened through the console's own refresh (every 10 s).
        admin.evaluate("refresh()")
        admin.wait_for_timeout(500)
        assert admin.is_visible("#relay-tables") and admin.is_visible("#relay-recent")
        admin.locator("#relay-section").screenshot(path=os.path.join(OUT, "anywhere-console-relay-use.png"))
        admin.close()

        # She is the player at the table the game needs: Coin Flip with an AI player can start with her alone.
        a("POST", "/ai", {})
        a("POST", "/game/select", {"gameId": "coin-flip", "settings": {"rounds": 2, "roundSeconds": 30}})
        assert not state()["game"]["needs"], state()["game"]["needs"]

        # ---------- a phone on the table's network joins the same table, as ever: both kinds in one game ----------
        # The table's own address still takes the 4 digits, and Request to join is open there (D-379).
        assert call(DEN, "GET", "/join-requests/check")["open"] is True
        dan = b.new_page(viewport=PHONE)
        watch(dan, "Dan's phone")
        dan.goto(f"{DEN}/j/{state()['joinUrl'].split('/')[-1]}")
        dan.fill("input[name=name]", "Dan")
        dan.click("button[type=submit]")
        dan.wait_for_selector(".who h1 >> text=Dan")
        assert {x["name"]: x["location"] for x in state()["players"] if x["kind"] == "human"} == {"Ann": "local", "Dan": "local"}
        deck.locator("#ready").click()
        dan.click("#ready")
        wait(lambda: all(x["ready"] for x in state()["players"] if x["seat"] is not None), 10, "everyone ready")
        a("POST", "/game/start", {})
        deck.locator("[data-guess=heads]:not([disabled])").wait_for(timeout=20000)
        deck.locator("[data-guess=heads]").click()
        dan.click("[data-guess=tails]")
        board.wait_for_selector(".cf-picks >> text=Ann · heads", timeout=40000)
        board.wait_for_selector(".cf-picks >> text=Dan · tails")
        shot(phone, "phone-playing")
        shot(board, "board-mixed-game")

        # ---------- the phone goes away (its page is gone) and comes back to its seat ----------
        phone.close()
        wait(lambda: not [x for x in state()["players"] if x["name"] == "Ann"][0]["connected"], 40, "Ann's phone to be away")
        phone = ctx.new_page()
        watch(phone, "Ann's phone, back")
        phone.goto(url.split("#")[0])  # as the browser reloads it: without the key
        deck = phone.frame_locator("#deck")
        wait(lambda: [x for x in state()["players"] if x["name"] == "Ann"][0]["connected"], 30, "Ann's phone to be back")
        back = [x for x in state()["players"] if x["name"] == "Ann"][0]
        assert back["id"] == ann["id"] and back["seat"] == ann["seat"] and back["location"] == "local", back
        deck.locator("#tab-table, [data-guess]").first.wait_for(timeout=20000)
        a("POST", "/game/end", {})
        wait(lambda: state()["phase"] not in ("active", "paused"), 10, "the game to end")
        a("POST", "/game/close", {})
        dan.close()

        # ---------- the 4 digits don't work from outside; a QR code from before "New code" says so ----------
        code = state()["joinUrl"].split("/")[-1]
        ref = url.split("/t/")[1].split("#")[0]
        other = b.new_context(viewport=PHONE)
        typed = other.new_page()
        typed.goto(f"{CLOUD}/t/{ref}#{code}")  # no key in the link: 4 digits are not one
        typed.wait_for_selector("text=Scan the QR code on the board")
        assert not [x for x in state()["players"] if x["kind"] == "human" and x["name"] not in ("Ann", "Dan")], "nobody joined with the 4 digits"
        a("POST", "/join/new", {})
        fresh = wait(lambda: (lambda u: u if u != url else None)(link()), 10, "a new link")
        assert fresh.split("#")[0] != url.split("#")[0] and fresh.split("#")[1] != url.split("#")[1], "New code changes the reference and the key"
        old = other.new_page()
        time.sleep(1.5)  # the service learns the new reference with the table's next heartbeat (1 s here)
        old.goto(url)
        old.wait_for_selector("text=This code is no longer current", timeout=20000)
        shot(old, "phone-old-code")
        # Players already in stay in: Ann's page, loaded again with the old address, is still hers.
        phone.reload()
        wait(lambda: [x for x in state()["players"] if x["name"] == "Ann"][0]["connected"], 30, "Ann back after the new code")
        phone.frame_locator("#deck").locator(".who h1 >> text=Ann").wait_for(timeout=20000)
        other.close()

        # ---------- the service goes: the board warns beside the QR code; it comes back: the warning goes ----------
        with table_down():
            cloud.terminate()
            cloud.wait()
            board.wait_for_selector("aside.join .join-note.warn", timeout=20000)
            assert board.inner_text("aside.join .join-note.warn").strip() == WARNING
            assert board.locator(".cloud >> text=No connection to the game service").count() == 1
            assert board.get_attribute("aside.join img", "src").endswith(__import__("urllib.parse").parse.quote(fresh, safe="")), "the QR code stays the service's"
            shot(board, "lobby-connection-lost")
            # The phone that is in keeps its connection to the table: it needs the service only to connect again.
            assert [x for x in state()["players"] if x["name"] == "Ann"][0]["connected"]
            cloud = start_cloud(8201, **cloud_env)
            board.wait_for_selector("aside.join .join-note.warn", state="detached", timeout=30000)
            board.wait_for_selector("aside.join .join-note >> text=Scan to join from anywhere")
            assert board.locator(".cloud").count() == 0
        # The counts were kept across the service's restart (D-407), and nothing was counted twice: Ann's three
        # connections (she came, came back, and loaded her page again), each of them direct. The last is still open
        # and goes on being counted where the service had left it.
        use = wait(lambda: (lambda u: u if [t for t in u["tables"] if t["name"] == "Den"][0]["open"] == 1 and u["months"][0]["connections"] == 3 else None)(relay_use()), 20, "the counts after the restart")
        assert use["months"][0]["relayed"] == 0 and use["months"][0]["bytesRelayed"] == 0, use["months"][0]
        assert [c["kind"] for c in use["recent"]] == ["phone"] * 3 and [c["endedAt"] is None for c in use["recent"]] == [True, False, False], use["recent"]
        assert sum(c["bytesDirect"] for c in use["recent"]) == use["months"][0]["bytesDirect"], "each connection's bytes are in the month's total once"
        ctx.close()

        # ---------- a phone without a seat whose connection drops after "New code" stops, and says why (D-408) ----------
        # Its page shows its key again when it connects again: an old one ends there, instead of a connection the table
        # drops unproven and the page makes again, and again.
        idle = b.new_context(viewport=PHONE)
        ip = idle.new_page()
        watch(ip, "an idle phone")
        ip.goto(fresh)
        ip.frame_locator("#deck").locator("input[name=name]").wait_for(timeout=30000)
        a("POST", "/join/new", {})
        fresh = wait(lambda: (lambda u: u if u.split("#")[1] != fresh.split("#")[1] else None)(link()), 10, "a newer link")
        ip.evaluate("(() => { const now = Date.now; Date.now = () => now() + 60000; })()")  # the page's liveness check: a dead channel
        ip.wait_for_selector("#wait-title >> text=This code is no longer current", timeout=30000)
        assert ip.locator("#deck").is_hidden()
        idle.close()

        # ---------- a phone on the table's own network is handed over to the table's address ----------
        if hall:
            h = table_api(HALL)
            hurl = link(h)
            near = b.new_context(viewport=PHONE)
            ph = near.new_page()
            watch(ph, "Ben's phone")
            ph.goto(hurl)

            def at_table():
                try:
                    return ph.evaluate("location.href").startswith(f"http://{lan}:8203/deck/")
                except Exception:
                    return False  # in the middle of the hand-over
            wait(at_table, 30, "the hand-over to the table's own address")
            ph.fill("input[name=name]", "Ben")
            ph.click("button[type=submit]")
            ph.wait_for_selector(".who h1 >> text=Ben")
            ben = [x for x in state(h)["players"] if x["name"] == "Ben"][0]
            assert ben["location"] == "local" and ben["seat"] is not None, ben
            assert h("GET", "/connections")["decks"] == 1
            assert ph.locator("iframe").count() == 0, "on the table's network the deck is the table's own page"
            shot(ph, "phone-on-wifi")
            near.close()
        else:
            print("notice: this computer has no network address of its own; the hand-over to the table's address was not checked")

        # ---------- a table without the service: the old QR code, and the notice, in all four facings ----------
        s = table_api(SHED)
        sboard = b.new_page(viewport={"width": 1920, "height": 1080})
        watch(sboard, "Shed's board")
        sboard.goto(SHED + "/board/")
        sboard.wait_for_selector("text=Pick a game")
        st = state(s)
        assert not st.get("joinAnywhere") and st["cloud"]["status"] == "disabled", st["cloud"]
        assert st["joinUrl"].startswith(SHED + "/j/") and re.fullmatch(r"\d{4}", st["joinUrl"].split("/")[-1])
        assert sboard.get_attribute("aside.join img", "src").endswith(__import__("urllib.parse").parse.quote(st["joinUrl"], safe="")), "the QR code is the table's own address"
        assert sboard.inner_text("aside.join .eyebrow").strip().lower() == "scan to join locally"
        FITS = """() => { const j = document.querySelector('aside.join'), n = j.querySelector('.join-note'), c = document.getElementById('center').getBoundingClientRect();
          const r = j.getBoundingClientRect(), q = n.getBoundingClientRect();
          const inside = (x, y) => x.left >= y.left - 1 && x.right <= y.right + 1 && x.top >= y.top - 1 && x.bottom <= y.bottom + 1;
          const hit = [...document.querySelectorAll('#seats .seat, #corners .corner')].filter((e) => { const s = e.getBoundingClientRect();
            return s.width && s.left < r.right && r.left < s.right && s.top < r.bottom && r.top < s.bottom; }).length;
          return { panel: inside(r, c), note: inside(q, r) && q.width > 0 && q.height > 0, hit, surface: inside(r, document.getElementById('surface').getBoundingClientRect()) }; }"""
        for edge in ["south", "west", "north", "east"]:
            s("POST", "/face", {"edge": edge})
            wait(lambda: state(s)["frontEdge"] == edge, 5, f"facing {edge}")
            sboard.wait_for_timeout(500)
            assert sboard.inner_text("aside.join .join-note.local").strip() == LOCAL_NOTE
            f = sboard.evaluate(FITS)
            assert f["panel"] and f["note"] and f["surface"] and not f["hit"], f"the join panel with its notice does not fit facing {edge}: {f}"
            shot(sboard, f"lobby-local-{edge}")
        s("POST", "/face", {"edge": "south"})
        # The connected board's panel fits the same way.
        for edge in ["west", "north", "east", "south"]:
            a("POST", "/face", {"edge": edge})
            wait(lambda: state()["frontEdge"] == edge, 5, f"facing {edge}")
            board.wait_for_timeout(500)
            f = board.evaluate(FITS)
            assert f["panel"] and f["note"] and f["surface"] and not f["hit"], f"the connected join panel does not fit facing {edge}: {f}"
        # The local QR code closes by itself after a minute (D-409), on the board's own clock from here on.
        board.clock.install()
        board.click(OPENER)
        board.wait_for_selector("aside.join .local-qr")
        board.clock.run_for(59_000)
        assert board.locator("aside.join .local-qr").count() == 1, "still open before the minute is up"
        board.clock.run_for(1_500)
        board.wait_for_selector("aside.join .local-qr", state="detached")
        # The board on another screen (D-190) is the table's own board: the same window, with the same QR code.
        device_relay(8205, 8202)
        screen = b.new_page(viewport={"width": 1920, "height": 1080})
        watch(screen, "Den's board on another screen")
        screen.goto("http://127.0.0.2:8205/board/screen?key=k")
        screen.wait_for_selector("text=Pick a game")
        screen.click(OPENER)
        screen.wait_for_selector("aside.join .local-qr img")
        assert local_qr(screen) == state()["joinUrl"]
        screen.click("aside.join .local-qr img")
        screen.wait_for_selector("aside.join .local-qr", state="detached")
        screen.close()
        # A phone on its network joins as ever.
        lp = b.new_page(viewport=PHONE)
        watch(lp, "Cy's phone")
        lp.goto(st["joinUrl"])
        lp.fill("input[name=name]", "Cy")
        lp.click("button[type=submit]")
        lp.wait_for_selector(".who h1 >> text=Cy")
        assert [x for x in state(s)["players"] if x["name"] == "Cy"][0]["location"] == "local"
        b.close()
    assert not errors, errors
    print("join_anywhere: ok")
finally:
    for proc in (cloud, den, hall, shed):
        if proc:
            proc.terminate()
