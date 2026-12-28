// Game Table's USB stick (D-442): what the "Game Table is starting…" page shows while the stick starts. The session
// writes its own steps ("## network 20", "## online", "## offline", "## clock", "## starter", "## attempt 2") and the
// first lines of the table's starter into a progress file in /run; the computer page reads it and answers the
// starting page with what to show (`bootStatus`), as JSON (`statusJson`), which that page (a file of the stick) fetches from the computer page.
// Only the public repositories the stick names are shown by name; anything else is "private games" (never a name).
// No dependencies: the Node.js of the table's package runs it, and the tests import it.

/** The three steps of a start, as the page lists them. */
const STEPS = [
  ["network", "Connecting to the network"],
  ["games", "Updating the games"],
  ["table", "Starting the table"],
];

/** "klaushofrichter/extra-games" as the page names it: its name if the stick names it as public, else nothing. */
function shown(repo, publicRepos) {
  const r = String(repo).toLowerCase();
  return publicRepos.some((p) => p.toLowerCase() === r) ? r.split("/")[1] : null;
}

/** A starter line without the session's uptime stamp ("[  23.16s] ") and colours. */
export function plainLine(line) {
  return String(line)
    .replace(/\x1b\[[0-9;]*m/g, "")
    .replace(/^\[\s*[\d.]+s\] /, "")
    .trimEnd();
}

/**
 * What the page shows, from the progress file's text: a title, the line of what happens now, the steps (each "done",
 * "now", "todo" or "skipped"), a note (no internet, a repository that didn't answer) and how far the updates are
 * (`count` of `of`, or null).
 */
export function bootStatus(text, publicRepos = []) {
  const s = { now: "", state: { network: "todo", games: "todo", table: "todo" }, note: "", count: null, of: null, offline: false, attempt: 1 };
  const lines = String(text ?? "").split("\n");
  // Only the last start of the session counts (a file of an earlier session is replaced, but be sure).
  const from = lines.map((l) => l.trim()).lastIndexOf("## session");
  for (const raw of lines.slice(Math.max(0, from))) {
    const line = plainLine(raw);
    const step = line.match(/^## (\w+)(?: (.*))?$/);
    if (step) {
      const [, what, arg = ""] = step;
      if (what === "network") {
        s.state.network = "now";
        s.now = Number(arg) > 1 ? "Connecting to the network…" : "Looking for a network…";
      } else if (what === "online") {
        s.state.network = "done";
        s.offline = false;
        s.note = "";
        s.now = "Connected. Setting the clock…";
      } else if (what === "clock") {
        s.now = "Connected. Setting the clock…";
      } else if (what === "offline") {
        s.state.network = "skipped";
        s.state.games = "skipped";
        s.offline = true;
        s.note = "No internet: starting with the games on the stick.";
        s.now = "Starting the table…";
      } else if (what === "starter") {
        if (s.offline) s.state.table = "now";
        else {
          s.state.games = "now";
          s.now = "Updating the games…";
        }
      } else if (what === "attempt") {
        s.attempt = Number(arg) || s.attempt + 1;
        s.note = "The table is starting again.";
        s.state.table = "now";
      }
      continue;
    }
    let m;
    if (/^Setting up Game Table .+ in /.test(line)) {
      s.now = "Preparing the table (once after a new version)…";
    } else if (/^Updating Game Table itself to /.test(line)) {
      if (s.state.games !== "skipped") s.state.games = "now";
      s.now = "Updating Game Table itself…";
    } else if (/^Game Table itself could not be updated/.test(line)) {
      s.note = "Game Table itself was not updated this time.";
    } else if (/^Game key \S+ .*asking .* for new versions of the private games/.test(line)) {
      if (s.state.games !== "skipped") s.state.games = "now";
      s.now = "Looking for new versions of the private games…";
    } else if ((m = line.match(/^Downloading (\S+) \((\d+) of (\d+)\) \.\.\.$/))) {
      s.state.games = "now";
      s.count = Number(m[2]);
      s.of = Number(m[3]);
      const name = shown(m[1], publicRepos);
      s.now = `Downloading ${name ?? "private games"} (${m[2]} of ${m[3]})…`;
    } else if ((m = line.match(/^(\S+\/\S+) could not be downloaded/))) {
      const name = shown(m[1], publicRepos);
      s.note = `${name ? `${name}: ` : ""}GitHub did not answer, so ${name ? "its" : "some"} games come from the stick.`;
    } else if (/^Games from /.test(line) || /^Game Table .+ on this computer$/.test(line)) {
      if (s.state.games === "now" || s.state.games === "todo") s.state.games = s.offline ? "skipped" : "done";
      if (s.state.network === "todo") s.state.network = "done";
      s.state.table = "now";
      s.now = "Starting the table…";
    } else if (/^\[table-host\] Game Table on port \d+/.test(line)) {
      s.state.table = "now";
      s.now = "Almost there: opening the board…";
    }
  }
  const skipped = { network: "No internet", games: "Updating the games: not now" };
  const steps = STEPS.map(([id, label]) => ({ id, label: s.state[id] === "skipped" ? skipped[id] : label, state: s.state[id] }));
  return { title: "Game Table is starting", now: s.now || "Getting ready…", steps, note: s.note, count: s.count, of: s.of, offline: s.offline };
}

/** The answer to the starting page's request: the status as JSON, which the page reads with fetch (never runs it). */
export function statusJson(status) {
  return JSON.stringify(status);
}
