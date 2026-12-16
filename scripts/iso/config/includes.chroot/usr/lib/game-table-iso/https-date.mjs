// Game Table's USB stick (D-417): the time from the Date header of two well-known HTTPS servers, for a network that
// blocks NTP (clock-sync uses it once). Only that header is read: the certificates aren't checked, because a clock
// hours off is exactly why they fail; nothing else from these answers is used. Prints seconds since 1970 (UTC), or
// nothing (exit 1) when the answers make no sense: before the image was built, or the two more than 2 minutes apart.
import { request } from "node:https";
import { readFileSync } from "node:fs";

const HOSTS = ["games.skylar.technology", "github.com"];
const built = (() => {
  try {
    return Date.parse(readFileSync("/usr/lib/game-table-iso/build-time", "utf8").trim()) || 0;
  } catch {
    return 0;
  }
})();

const dateOf = (host) =>
  new Promise((done) => {
    const req = request({ host, method: "HEAD", path: "/", rejectUnauthorized: false, timeout: 8000 }, (res) => {
      res.resume();
      done(Date.parse(res.headers.date ?? "") || null);
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(null));
    req.end();
  });

/** The time to use, from the answers (ms), or null. */
export function pick(times, builtMs = 0) {
  const ok = times.filter((t) => Number.isFinite(t) && t > builtMs && t < builtMs + 20 * 365 * 86400_000);
  if (!ok.length) return null;
  if (ok.length > 1 && Math.max(...ok) - Math.min(...ok) > 120_000) return null;
  return Math.max(...ok);
}

if (import.meta.main) {
  const t = pick(await Promise.all(HOSTS.map(dateOf)), built);
  if (t === null) process.exit(1);
  console.log(Math.floor(t / 1000));
}
