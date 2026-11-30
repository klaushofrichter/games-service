"""Browser end-to-end check of tables aging out of the game service (D-353). A table is paired; the service stops,
and its database is aged by hand: the table's last contact 200 days back, and a second table (only in the database)
last seen 160 days ago. At its next start the service's housekeeping pass removes the first table; the table host,
refused, says hello as a new table, and its board says why it pairs again. The console states the policy and marks
the second table "will be removed on …". Approving the new pairing code brings the table back.
  python3 scripts/e2e/retention.py out/
"""
import json, os, sqlite3, sys, tempfile, time
from playwright.sync_api import sync_playwright
from common import call, errors, open_board, start_cloud, start_table, table_api, wait, watch

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e-out"
os.makedirs(OUT, exist_ok=True)
CLOUD_PORT, TABLE_PORT = int(os.environ.get("RETENTION_CLOUD_PORT", 8171)), int(os.environ.get("RETENTION_TABLE_PORT", 8172))
CLOUD = f"http://127.0.0.1:{CLOUD_PORT}"
TABLE = f"http://127.0.0.1:{TABLE_PORT}"
ADMIN = "admin-token-for-e2e-0002"
DAY = 86400_000
DATA = tempfile.mkdtemp(prefix="e2e-cloud-")
a = table_api(TABLE)


def cloud_up():
    return start_cloud(CLOUD_PORT, PUBLIC_URL=CLOUD, ADMIN_TOKEN=ADMIN, DATA_DIR=DATA)


def stop(proc):
    proc.terminate()  # SIGTERM: the service writes lastSeen and its snapshot (D-348)
    proc.wait(15)


def age_database(table_id):
    """While the service is stopped: the paired table last seen 200 days ago, and an old one 160 days ago."""
    now = int(time.time() * 1000)
    db = sqlite3.connect(os.path.join(DATA, "state.db"))
    (value,) = db.execute("SELECT value FROM records WHERE kind = 'table' AND key = ?", (table_id,)).fetchone()
    t = json.loads(value)
    t.update(lastSeen=now - 200 * DAY, createdAt=now - 300 * DAY)
    db.execute("UPDATE records SET value = ? WHERE kind = 'table' AND key = ?", (json.dumps(t), table_id))
    old = dict(t, tableId="t_e2e_old_cellar_0001", name="Old cellar", status="approved", tokenHash=None, lastSeen=now - 160 * DAY, codeId=None, repos=[], metrics={})
    db.execute("INSERT INTO records (kind, key, value) VALUES ('table', ?, ?)", (old["tableId"], json.dumps(old)))
    db.commit()
    db.close()
    return now - 160 * DAY + 180 * DAY


cloud = cloud_up()
host = start_table(TABLE_PORT, TABLE_KEY="k", TABLE_NAME="Den", CLOUD_URL=CLOUD)
try:
    code = wait(lambda: a("GET", "/state")["cloud"].get("pairingCode"), 20, "the pairing code")
    call(CLOUD, "POST", f"/admin/api/tables/pair/{code}", {}, {"authorization": f"Bearer {ADMIN}"})
    wait(lambda: a("GET", "/state")["cloud"]["status"] == "online", 20, "the table to be online")
    table_id = call(CLOUD, "GET", "/admin/api/tables", None, {"authorization": f"Bearer {ADMIN}"})[0]["tableId"]
    stop(cloud)
    remove_at = age_database(table_id)
    cloud = cloud_up()  # the housekeeping pass at start removes the table
    tables = call(CLOUD, "GET", "/admin/api/tables", None, {"authorization": f"Bearer {ADMIN}"})
    assert table_id not in [t["tableId"] for t in tables], tables
    cloud_state = wait(lambda: (lambda c: c.get("removed") and c)(a("GET", "/state")["cloud"]), 30, "the table to hear it was removed")
    assert cloud_state["status"] == "pending" and cloud_state["removed"] == {"days": 180}, cloud_state
    new_code = cloud_state["pairingCode"]
    assert new_code and new_code != code, (code, new_code)

    with sync_playwright() as p:
        b = p.chromium.launch()
        board = b.new_page(viewport={"width": 1920, "height": 1080})
        watch(board, "board")
        open_board(board, TABLE + "/board/")
        notice = board.locator(".cloud")
        notice.wait_for()
        text = notice.inner_text()
        assert "This table was removed from the service after 180 days without contact. Pair it again" in text, text
        assert new_code in text and "or enter an access code in Advanced" in text, text
        notice.screenshot(path=os.path.join(OUT, "retention-board.png"))

        console = b.new_page(viewport={"width": 1280, "height": 900})
        watch(console, "console", ignore=("status of 401",))
        console.goto(CLOUD + "/admin")
        console.fill("#token", ADMIN)
        console.click("#signin-form button")
        console.wait_for_selector("#table-policy:has-text('180 days')")
        policy = console.inner_text("#table-policy")
        assert "pairing request nobody approves is removed after 7 days" in policy and "30 days before" in policy, policy
        pill = console.locator("tr:has-text('Old cellar') [data-removal]")
        pill.wait_for()
        day = console.evaluate("(t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })", remove_at)
        assert pill.inner_text() == f"will be removed on {day}", pill.inner_text()
        assert console.locator("tr:has-text('Den') [data-removal]").count() == 0
        console.locator("#tables").screenshot(path=os.path.join(OUT, "retention-console.png"))

        # Approved again with its new pairing code, it is an ordinary table: the board's notice goes.
        console.fill("#pair-code", new_code)
        console.click("#pair-form button")
        console.wait_for_selector("#pair-msg.ok")
        wait(lambda: a("GET", "/state")["cloud"]["status"] == "online", 20, "the table to be online again")
        board.wait_for_function("() => !document.querySelector('.cloud')", timeout=10000)
        b.close()
finally:
    host.terminate()
    cloud.terminate()

if errors:
    print("BROWSER ERRORS:\n" + "\n".join(errors))
    sys.exit(1)
print("ok: tables age out of the service")
