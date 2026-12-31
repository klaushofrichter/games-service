"""Browser end-to-end check of the cloud admin portal with Google sign-in: anonymous visitors land on the public
page; a signed-in admin approves a waiting table, issues a download token and changes retention; logout really
logs out (200 signed-out page with a Sign in link, cookie gone, /admin no longer reachable). A second pass checks the
development mode (no Google, ADMIN_TOKEN only), and there the game keys (D-362): with a fake GitHub serving two
private repositories and a public one (invented names), the console creates a key for one private repository (the
public one can't be chosen), copies the key and its command line, edits its scope, revokes and deletes it, and the
key's download API follows each step. Starts its own cloud services, table host and fake GitHub.
  python3 scripts/e2e/admin.py out/
Ports: ADMIN_E2E_PORT (default 8093) and the next five (8093 cloud, 8094 table, 8097 dev cloud, 8098 fake GitHub).

Google itself is not contacted: the test signs a session cookie with the service's COOKIE_SECRET, exactly as the
callback does after Google confirms an allowed account (the callback is covered by tests/auth.test.ts).
"""
import base64, hashlib, hmac, http.server, io, json, os, re, sys, tarfile, threading, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright
from common import REPO, api, errors, start_cloud, start_table, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("ADMIN_E2E_PORT", "8093"))
CLOUD = f"http://127.0.0.1:{PORT}"
SECRET = "e2e-cookie-secret-" + "0" * 40
ADMIN_EMAIL = "admin@example.com"
errors = []


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def session_cookie(email, secret=SECRET):
    payload = b64u(json.dumps({"e": email, "x": int(time.time() * 1000) + 3600_000}, separators=(",", ":")).encode())
    return payload + "." + b64u(hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest())


google_env = dict(GOOGLE_CLIENT_ID="40017202035-e2e.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET="e2e",
                  GOOGLE_REDIRECT_URI=CLOUD + "/auth/google/callback", ALLOWED_EMAILS=ADMIN_EMAIL, COOKIE_SECRET=SECRET)
cloud = start_cloud(PORT, PUBLIC_URL=CLOUD, **google_env)
host = start_table(PORT + 1, TABLE_KEY="k", TABLE_NAME="Living room", CLOUD_URL=CLOUD)


def state():
    return api("GET", "/state", base=f"http://127.0.0.1:{PORT + 1}", key="k")


try:
    code = wait(lambda: state()["cloud"].get("pairingCode"), 15, "the pairing code")
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()
        watch(page, "admin")

        # Anonymous: /admin goes to the public page, which offers Google sign-in.
        page.goto(CLOUD + "/admin")
        assert page.url == CLOUD + "/", page.url
        assert page.get_attribute("#admin-link", "href") == "/auth/google/login"
        page.screenshot(path=os.path.join(OUT, "admin-anonymous.png"))

        # Signed in (the cookie Google's callback would have set).
        ctx.add_cookies([{"name": "games_admin", "value": session_cookie(ADMIN_EMAIL), "url": CLOUD, "httpOnly": True, "sameSite": "Lax"}])
        page.goto(CLOUD + "/admin")
        page.wait_for_selector(f"#who:has-text('{ADMIN_EMAIL}')")
        # Top bar: the icon (actually loaded), "Game Table Console" linked to the repository, and the version.
        assert page.get_attribute("header a.brand", "href") == "https://github.com/klaushofrichter/games-service"
        assert page.inner_text("header a.brand h1") == "Game Table Console"
        assert page.eval_on_selector("header a.brand img", "i => i.complete && i.naturalWidth > 0"), "favicon did not load"
        assert page.inner_text("header .version") == "dev", page.inner_text("header .version")
        assert page.eval_on_selector("link[rel=icon]", "l => l.href").endswith("/favicon.svg")
        page.wait_for_selector(f"text={code}")
        page.screenshot(path=os.path.join(OUT, "admin-pending.png"))
        page.fill("#pair-code", code.lower())
        page.click("#pair-form button")
        page.wait_for_selector("#pair-msg.ok")
        wait(lambda: state()["cloud"]["status"] == "online", 20, "the table to come online")
        page.wait_for_timeout(1000)
        page.reload()
        page.wait_for_selector(".pill.approved")
        page.fill("#dl-game", "roulette")
        page.click("#dl-form button")
        page.wait_for_selector("#dl-msg .mono")
        # the copy button puts exactly the shown link on the clipboard
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=CLOUD)
        page.click("#dl-copy")
        page.wait_for_selector("#dl-copy.done")
        link = page.inner_text("#dl-url")
        assert "/dl/" in link and page.evaluate("() => navigator.clipboard.readText()") == link, "copy button"
        # Disconnect, then Reconnect: the same table comes back online without a new pairing code (D-085)
        page.once("dialog", lambda d: d.accept())
        page.click("button[data-revoke]")
        page.wait_for_selector(".pill.revoked")
        wait(lambda: state()["cloud"]["status"] == "revoked", 20, "the table to see the disconnect")
        page.click("button[data-reconnect]")
        page.wait_for_selector(".pill.approved")
        wait(lambda: state()["cloud"]["status"] == "online", 30, "the table to reconnect")
        page.fill("#ret-days", "30")
        page.click("#ret-form button")
        page.wait_for_selector("#ret-msg.ok")
        page.screenshot(path=os.path.join(OUT, "admin-approved.png"), full_page=True)
        # D-105: scrollbars in the felt colours, not white. Fill the Game logs box past its height so it scrolls.
        box = page.locator("#logs").locator("xpath=ancestor::div[1]")
        # (Filled and measured in one go: the console draws the list anew every few seconds.)
        scrolls = page.evaluate("""() => { const t = document.getElementById('logs'); let box = t; while (box.tagName !== 'DIV') box = box.parentElement;
          t.innerHTML = Array.from({ length: 30 }, (_, k) => `<tr><td>log ${k}</td><td>-</td><td>-</td><td></td></tr>`).join('');
          return box.scrollHeight > box.clientHeight; }""")
        assert scrolls, "the Game logs box should scroll"
        colors = box.evaluate("(e) => getComputedStyle(e).scrollbarColor")
        assert colors == "rgb(47, 100, 87) rgb(15, 42, 36)", f"Game logs scrollbar colours: {colors}"
        assert page.evaluate("() => getComputedStyle(document.documentElement).colorScheme") == "dark"
        box.screenshot(path=os.path.join(OUT, "admin-logs-scrollbar.png"))

        # Logout really logs out: a 200 page with a Sign in link, the cookie gone, /admin closed again.
        page.click("#signout")
        page.wait_for_selector("text=You are signed out")
        assert page.url == CLOUD + "/?signed-out=1", page.url
        assert page.get_attribute("#admin-link", "href") == "/auth/google/login"
        assert not [c for c in ctx.cookies() if c["name"] == "games_admin"], ctx.cookies()
        page.screenshot(path=os.path.join(OUT, "admin-signed-out.png"))
        page.go_back()
        page.wait_for_load_state()
        assert not page.is_visible("#app"), "the back button brought the portal back"
        page.goto(CLOUD + "/admin")
        assert page.url == CLOUD + "/", page.url

        # A cookie for someone not on the allow-list does not open the portal.
        ctx.add_cookies([{"name": "games_admin", "value": session_cookie("someone@example.com"), "url": CLOUD}])
        page.goto(CLOUD + "/admin")
        assert page.url == CLOUD + "/", page.url
        b.close()
finally:
    host.terminate()
    cloud.terminate()

# Development mode: no Google, the portal asks for ADMIN_TOKEN. With a fake GitHub for the game keys (D-362).
GH_TOKEN = "github_pat_e2e_fake_token"
FIXTURE = os.path.join(REPO, "scripts", "e2e", "fixtures", "extra-repo", "games", "dice-duel")
# Invented repositories: two private, one public; each with one game made from the fixture under another id.
FAKE_REPOS = {"acme/puzzle-games": ("tile-twist", True), "acme/card-games": ("snap-race", True), "acme/open-games": ("free-roll", False)}


def tarball(repo, game_id):
    """A repository as GitHub's tarball endpoint serves it, with the fixture game renamed to game_id."""
    buf = io.BytesIO()
    top = repo.replace("/", "-") + "-e2e0001"
    with tarfile.open(fileobj=buf, mode="w:gz", format=tarfile.PAX_FORMAT) as tar:
        for root, _dirs, files in os.walk(FIXTURE):
            for f in sorted(files):
                path = os.path.join(root, f)
                data = open(path, "rb").read()
                if f == "manifest.json":
                    m = json.loads(data)
                    m["id"], m["name"] = game_id, game_id.replace("-", " ").title()
                    data = json.dumps(m).encode()
                info = tarfile.TarInfo(f"{top}/games/{game_id}/{os.path.relpath(path, FIXTURE)}")
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
    return buf.getvalue()


class FakeGitHub(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        m = re.match(r"^/repos/([^/]+/[^/]+)(/tarball/main)?$", self.path)
        r = FAKE_REPOS.get(m.group(1)) if m else None
        if not r or (r[1] and self.headers.get("authorization") != f"Bearer {GH_TOKEN}"):
            self.send_response(404)
            self.end_headers()
            return self.wfile.write(b'{"message":"Not Found"}')
        body = tarball(m.group(1), r[0]) if m.group(2) else json.dumps({"full_name": m.group(1), "private": r[1]}).encode()
        self.send_response(200)
        self.send_header("content-type", "application/x-gzip" if m.group(2) else "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def with_key(path, key):
    """A game-key request to the dev service: (status, JSON answer)."""
    req = urllib.request.Request(DEV + path, headers={"authorization": f"Bearer {key}"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


DEV = f"http://127.0.0.1:{PORT + 4}"
DEV_ADMIN = "admin-token-for-e2e-0001"
github = http.server.ThreadingHTTPServer(("127.0.0.1", PORT + 5), FakeGitHub)
threading.Thread(target=github.serve_forever, daemon=True).start()
dev = start_cloud(PORT + 4, PUBLIC_URL=DEV, ADMIN_TOKEN=DEV_ADMIN, GAME_REPO_TOKEN=GH_TOKEN, GAME_REPO_API_URL=f"http://127.0.0.1:{PORT + 5}",
                  GAME_REPOS=",".join(f"{r}@main" for r in FAKE_REPOS))
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page()
        watch(page, "dev admin", ignore=("status of 401",))
        page.goto(DEV + "/admin")
        page.fill("#token", "wrong-token")
        page.click("#signin-form button")
        page.wait_for_selector("#signin-msg:has-text('not accepted')")
        page.fill("#token", DEV_ADMIN)
        page.click("#signin-form button")
        page.wait_for_selector("#metrics .tile")

        # ----- game keys (D-362) -----
        def dev_admin(method, path, body=None):
            req = urllib.request.Request(DEV + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                         headers={"authorization": f"Bearer {DEV_ADMIN}", "content-type": "application/json"})
            with urllib.request.urlopen(req) as r:
                return json.loads(r.read() or b"{}")

        wait(lambda: sum(1 for r in dev_admin("GET", "/admin/api/repos")["repos"] if (r.get("bundle") or {}).get("private") is True) == 2, 20, "the private repositories")
        page.reload()
        page.wait_for_selector("#key-scope input[value='acme/puzzle-games']", state="attached")
        # Only private repositories can be chosen; "all" is the default.
        assert page.is_checked("#key-scope input[value='all']")
        offered = page.eval_on_selector_all("#key-scope [data-scope-repos] input", "els => els.map((e) => e.value)")
        assert sorted(offered) == ["acme/card-games", "acme/puzzle-games"], offered  # by owner/name, never the public one
        assert page.input_value("#key-months") == "1", "one month by default"
        assert page.eval_on_selector_all("#key-months option", "els => els.map((e) => e.value)") == ["1", "3", "6", "12"]
        page.fill("#key-name", "Anna")
        page.select_option("#key-months", "3")
        page.check("#key-scope input[value='repos']")
        page.check("#key-scope input[value='acme/puzzle-games']")
        page.click("#key-form button")
        page.wait_for_selector("#key-msg .newcode")
        key = page.inner_text("#key-new")
        assert re.fullmatch(r"gtk_[A-Za-z0-9_-]{43}", key), key
        page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=DEV)
        page.click("#key-copy")
        page.wait_for_selector("#key-copy.done")
        assert page.evaluate("() => navigator.clipboard.readText()") == key, "the key's copy button"
        page.click("[data-key-copy='key-cmd-download']")
        page.wait_for_selector("[data-key-copy='key-cmd-download'].done")
        assert page.evaluate("() => navigator.clipboard.readText()") == f"game-table download-games --game-key {key} --save-game-key"
        assert page.inner_text("#key-cmd-start") == f"game-table --game-key {key} --save-game-key"
        page.screenshot(path=os.path.join(OUT, "admin-game-key-new.png"), full_page=True)
        # The row: prefix only, never the key; 3 months; the chosen repository.
        row = page.locator("#game-keys tr").first
        row.wait_for()
        assert key[:9] in row.inner_text() and key not in page.inner_text("#game-keys"), row.inner_text()
        assert "3 months" in row.inner_text() and "acme/puzzle-games" in row.inner_text(), row.inner_text()
        status, j = with_key("/api/game-keys/bundles", key)
        assert status == 200 and [b["id"] for b in j["bundles"]] == ["puzzle-games"], (status, j)
        # Edit: all private repositories.
        page.click("[data-key-edit]")
        edit = page.locator("tr.editing")
        edit.locator("input[value='all']").check()
        edit.locator("[data-key-edit-name]").fill("Anna's table")
        edit.locator("[data-key-save]").click()
        page.wait_for_selector("#key-msg.ok")
        status, j = with_key("/api/game-keys/bundles", key)
        assert status == 200 and sorted(b["id"] for b in j["bundles"]) == ["card-games", "puzzle-games"], (status, j)
        page.wait_for_selector("#game-keys tr:has-text(\"Anna's table\")")
        # Revoke: refused at once, the same 401 as a wrong key.
        page.once("dialog", lambda d: d.accept())
        page.click("[data-key-revoke]")
        page.wait_for_selector("#game-keys .pill.revoked")
        assert with_key("/api/game-keys/bundles", key) == with_key("/api/game-keys/bundles", "gtk_" + "x" * 43), "revoked and wrong keys alike"
        assert with_key("/api/game-keys/bundles", key)[0] == 401
        page.screenshot(path=os.path.join(OUT, "admin-game-keys.png"), full_page=True)
        page.once("dialog", lambda d: d.accept())
        page.click("[data-key-delete]")
        page.wait_for_selector("#game-keys:has-text('No game keys yet.')")

        page.click("#signout")
        page.wait_for_selector("#signin-form")
        b.close()
finally:
    dev.terminate()
    github.shutdown()

if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: admin portal")
