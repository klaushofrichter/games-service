// Draws casino-timeline.webp (the infographic of casino.md): node docs/case-studies/casino-timeline.mjs out.png
// Needs Playwright and the font Inter. Times are US Central, 31 December 2026: saved versions from pull requests #871, #873, #875 and
// #877, working times from the session's record (from 1:35 PM on).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), root = join(import.meta.dirname, "../..");
const { chromium } = require("playwright");
const data = (f, type) => `data:${type};base64,${readFileSync(join(root, f)).toString("base64")}`;
const at = (t) => { const [h, m] = t.split(":").map(Number); return h + m / 60; };
const FROM = 8, TO = 20, X = (t) => ((typeof t === "string" ? at(t) : t) - FROM) / (TO - FROM) * 100;

/** Solid: measured work. Light: work and waiting together, as only the saved versions are known. */
const ROWS = [
  { name: "First version", light: [["8:30", "9:06"]], solid: [], ticks: ["9:06"] },
  { name: "Refinement", light: [["9:06", "11:36"], ["12:53", "13:35"]], solid: [["13:35", "14:01"], ["16:28", "16:37"], ["16:55", "17:01"]],
    ticks: ["9:19", "9:25", "9:26", "9:38", "9:43", "9:59", "10:28", "10:32", "10:43", "10:47", "11:01", "11:03", "11:34", "11:36", "12:53", "13:04", "13:16", "13:31", "13:32", "13:45", "14:00", "16:37", "17:00", "17:08"] },
  { name: "Collateral", light: [], solid: [["14:05", "14:12"], ["17:08", "17:23"], ["17:48", "18:08"], ["18:16", "18:19"], ["18:23", "18:25"], ["18:33", "18:47"]], ticks: [] },
];
const MARKS = [["14:14", "2:14 PM", "ready to try at the table"], ["18:09", "6:09 PM", "on every table"]];
const BARS = [["First version", 35, 0, "35 min, and a sketch before"], ["Refinement, until 2 PM", 120, 210, "2 to 3½ h, estimated"], ["Last comments", 15, 0, "15 min"], ["Desktop picture", 6, 0, "6 min"], ["Game page with pictures", 15, 0, "15 min"], ["Video", 25, 0, "25 min"], ["Release, article, old game", 15, 0, "15 min"]];
const html = `<style>
@font-face{font-family:Marcellus;src:url(${data("games/casino/assets/fonts/marcellus.woff2", "font/woff2")})}
*{box-sizing:border-box;margin:0}body{width:1080px;padding:24px;background:#16050a;color:#f4ece2;font:400 19px/1.45 Inter,sans-serif}
.card{background:#260b12;border:1px solid #5d2a31;border-radius:12px;padding:22px 24px;margin-top:16px}h2{font-size:23px;font-weight:650;color:#f3cf86;line-height:1.3}.sub{color:#cdb9b0;font-size:17px;margin-top:3px}
.head{height:236px;border-radius:12px;border:1px solid #8a5a3a;padding:36px 36px;background:linear-gradient(90deg,rgba(22,5,10,.94) 30%,rgba(22,5,10,.5) 60%,transparent),url(${data("docs/install/wallpapers/game-table-roulette-velvet.jpg", "image/jpeg")}) center 62%/cover}
h1{font:400 50px/1.12 Marcellus;color:#f6d690}.head p{font-size:21px;margin-top:14px;width:560px}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:16px}.tile{background:#260b12;border:1px solid #5d2a31;border-left:5px solid #dba64a;border-radius:12px;padding:16px 16px 18px}.tile b{display:block;font:400 42px/1.15 Marcellus;color:#f6d690}.tile span{display:block;font-size:17px;line-height:1.35;margin-top:6px}
.row{display:grid;grid-template-columns:136px 1fr;align-items:center;height:56px}.lane{position:relative;height:100%;border-left:1px solid #5d2a31}.lane i{position:absolute;top:0;bottom:0;width:1px;background:#43191f}.b{position:absolute;top:16px;height:24px;border-radius:4px;background:#dba64a;min-width:3px}.b.l{background:#dba64a55}.t{position:absolute;top:10px;height:36px;width:2px;background:#fff;box-shadow:0 0 0 1px #260b12}
.m{position:absolute;top:-34px;bottom:0;border-left:2px dashed #8fd0a8}.m span{position:absolute;right:8px;top:-20px;white-space:nowrap;font-size:16px;line-height:1.25;text-align:right;color:#f4ece2}.m b{color:#a9e0bd}
.axis{display:grid;grid-template-columns:136px 1fr}.axis div{position:relative;height:28px}.axis span{position:absolute;transform:translateX(-50%);font-size:15px;color:#cdb9b0;top:6px;white-space:nowrap}
.key{display:flex;gap:26px;font-size:16px;color:#cdb9b0;margin-top:14px}.key i{display:inline-block;vertical-align:-3px;margin-right:8px;border-radius:3px}
.bar{display:grid;grid-template-columns:262px 1fr;align-items:center;height:42px}.bar div{position:relative;height:22px}.bar u{position:absolute;left:0;top:0;height:22px;border-radius:0 4px 4px 0;background:#dba64a}.bar u.e{background:#dba64a55}.bar b{position:absolute;top:-3px;font-weight:600;white-space:nowrap}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.three .card{padding:20px 20px}.three ul{padding-left:19px;margin-top:8px;font-size:17px;line-height:1.42}.three li{margin-top:5px}.foot{font-size:15.5px;color:#cdb9b0;margin:16px 4px 2px}
</style>
<div class="head"><h1>Casino: a new game<br>in one day</h1><p>Klaus asked for it, played and commented.<br>Claude, an AI, wrote it. 31 December 2026.</p></div>
<div class="tiles"><div class="tile"><b>35 min</b><span>from the first pictures to the first saved version, after a quick sketch</span></div><div class="tile"><b>4–5 h</b><span>of Claude’s working time in all, estimated</span></div><div class="tile"><b>24</b><span>more versions saved on the same day</span></div><div class="tile"><b>6:09 PM</b><span>the game is on every table, about ten hours after the start</span></div></div>
<div class="card"><h2>The day</h2><p class="sub">US Central time</p><div style="height:58px"></div>
${ROWS.map((r, k) => `<div class="row"><div>${r.name}</div><div class="lane">${[9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((h) => `<i style="left:${X(h)}%"></i>`).join("")}${[["l", r.light], ["", r.solid]].map(([c, l]) => l.map(([a, b]) => `<div class="b ${c}" style="left:${X(a)}%;width:${X(b) - X(a)}%"></div>`).join("")).join("")}${r.ticks.map((t) => `<div class="t" style="left:${X(t)}%"></div>`).join("")}${MARKS.map(([t, a, b]) => `<div class="m" style="left:${X(t)}%;${k ? "top:0" : "top:-8px"}">${k ? "" : `<span style="top:-46px;right:auto;left:${t < "15" ? "-8px;transform:translateX(-50%);text-align:center" : "-8px;transform:translateX(-50%);text-align:center"}"><b>${a}</b><br>${b}</span>`}</div>`).join("")}</div></div>`).join("")}
<div class="axis"><div></div><div>${[8, 10, 12, 14, 16, 18, 20].map((h) => `<span style="left:${X(h)}%">${h > 12 ? h - 12 : h} ${h < 12 ? "AM" : "PM"}</span>`).join("")}</div></div>
<div class="key"><span><i style="width:26px;height:16px;background:#dba64a"></i>Claude at work, measured</span><span><i style="width:26px;height:16px;background:#dba64a55"></i>work and waiting for answers, mixed</span><span><i style="width:3px;height:20px;background:#fff"></i>a version saved</span></div></div>
<div class="card"><h2>Claude’s working time</h2><p class="sub">Without waiting for answers or for the automatic tests</p><div style="height:10px"></div>
${BARS.map(([n, a, b, t]) => { const w = (v) => v / 210 * 66; return `<div class="bar"><span>${n}</span><div>${b ? `<u class="e" style="width:${w(b)}%"></u>` : ""}<u style="width:${w(a)}%"></u><b style="left:calc(${w(b || a)}% + 12px)">${t}</b></div></div>`; }).join("")}</div>
<div class="three"><div class="card"><h2>First version</h2><ul><li>Two looks: velvet, and black and white</li><li>A ball that runs by physics</li><li>Several hands bet at once</li><li>Eight AI characters, 32 portraits</li></ul></div><div class="card"><h2>Refinement</h2><ul><li>The phone confirms moved chips</li><li>A larger cloth, music, each spin’s results</li><li>The ball as the clock</li><li>The winner, a graph, a wheel to push</li></ul></div><div class="card"><h2>Collateral</h2><ul><li>A desktop picture</li><li>A page with rules and pictures</li><li>A one-minute film</li><li>A news article, two releases</li></ul></div></div>
<p class="foot">Sources: the saved versions on GitHub, the decision records D-562 to D-572, and from 1:35 PM on the record of the session. The talk and the sketch before the first pictures at 8:30 AM have no recorded time and are not counted, nor is Klaus’s own time. The platform, with its lobby, phones, seats and AI turns, was there already.</p>`;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 800 }, deviceScaleFactor: 2 });
await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); await p.screenshot({ path: process.argv[2] ?? "casino-timeline.png", fullPage: true }); await b.close();
