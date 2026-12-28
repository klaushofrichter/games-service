// Which of two copies of a game is used (D-502): a game may be in two packages for a while, as when it moves from a
// game repository into the platform. The newer version is used and the older one left out, everywhere the same way:
// by the packages' starter, by a table with games from the service, and between two repositories.

/** Above 0 when `a` is the newer version, below 0 when `b` is; 0 when they are the same. Number by number, so 2026.12.2.10 is newer than 2026.12.2.9. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => String(v ?? "").split(/[.+-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
