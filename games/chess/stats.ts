// Chess statistics for the statistics window (games-service D-140), read from the game's moves at the end: every
// piece is followed from its starting square, so "the piece that moved most" is a real piece (the g1 knight), not a
// kind. Pure; nothing is kept in the state while playing.
import { count, mostAward, type GameAward } from "../../packages/sdk/src/index.ts";

const KIND: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START = ["rnbqkbnr", "pppppppp", "", "", "", "", "PPPPPPPP", "RNBQKBNR"]; // rank 8 first

interface Piece {
  id: string; // colour, kind and starting square: "w n g1"
  color: 0 | 1; // white, black
  kind: string; // p n b r q k (a promoted pawn keeps kind "p" for its history, `now` is its new kind)
  now: string;
  from: string;
  moves: number;
  distance: number;
}

export interface SideStats {
  captures: number;
  material: number; // the value of what it took (pawn 1, knight and bishop 3, rook 5, queen 9)
  pawnMoves: number;
  checks: number;
  castled: boolean;
  /** The move (counted from 0, both sides) on which it castled, or -1. */
  castledAt: number;
  promotions: number;
  /** Checks given by a knight's move (a knight's check can't be blocked: the heart of a fork). */
  knightChecks: number;
  /** Moves made with a queen (one promoted later counts from then on). */
  queenMoves: number;
  /** Pawns still on the board at the end (promoted ones are no longer pawns). */
  pawnsLeft: number;
}

const file = (sq: string) => sq.charCodeAt(0) - 97;
const rank = (sq: string) => Number(sq[1]) - 1;
const square = (f: number, r: number) => String.fromCharCode(97 + f) + String(r + 1);

/** Follows every piece through the moves (UCI, from the standard start); SANs give the checks. */
export function chessStats(ucis: string[], sans: string[]) {
  const board = new Map<string, Piece>();
  START.forEach((row, i) => {
    [...row].forEach((ch, f) => {
      const color = ch === ch.toUpperCase() ? 0 : 1;
      const sq = square(f, 7 - i);
      const k = ch.toLowerCase();
      board.set(sq, { id: `${color ? "b" : "w"} ${k} ${sq}`, color, kind: k, now: k, from: sq, moves: 0, distance: 0 });
    });
  });
  const pieces = [...board.values()];
  const sides: [SideStats, SideStats] = [0, 1].map(() => ({ captures: 0, material: 0, pawnMoves: 0, checks: 0, castled: false, castledAt: -1, promotions: 0, knightChecks: 0, queenMoves: 0, pawnsLeft: 0 })) as [SideStats, SideStats];
  ucis.forEach((u, i) => {
    const from = u.slice(0, 2);
    const to = u.slice(2, 4);
    const promo = u[4];
    const p = board.get(from);
    if (!p) return; // not from the standard start: nothing more to follow
    const side = sides[p.color];
    let taken = board.get(to);
    let takenAt = to;
    if (!taken && p.now === "p" && file(from) !== file(to)) {
      takenAt = square(file(to), rank(from)); // en passant
      taken = board.get(takenAt);
    }
    if (taken) {
      side.captures++;
      side.material += VALUE[taken.now] ?? 0;
      board.delete(takenAt);
    }
    board.delete(from);
    board.set(to, p);
    p.moves++;
    p.distance += Math.max(Math.abs(file(to) - file(from)), Math.abs(rank(to) - rank(from)));
    if (p.now === "p") side.pawnMoves++;
    if (p.now === "q") side.queenMoves++;
    const checked = /[+#]/.test(sans[i] ?? "");
    if (checked && p.now === "n") side.knightChecks++;
    if (promo) {
      p.now = promo;
      side.promotions++;
    }
    if (p.now === "k" && Math.abs(file(to) - file(from)) === 2) {
      // castling: the rook moves too
      const r = rank(from);
      const [rf, rt] = file(to) > file(from) ? [7, 5] : [0, 3];
      const rook = board.get(square(rf, r));
      if (rook) {
        board.delete(square(rf, r));
        board.set(square(rt, r), rook);
        rook.moves++;
        rook.distance += Math.abs(rt - rf);
      }
      side.castled = true;
      if (side.castledAt < 0) side.castledAt = i;
    }
    if (checked) side.checks++;
  });
  for (const p of board.values()) if (p.now === "p") sides[p.color].pawnsLeft++;
  return { sides, pieces };
}

const pieceName = (p: Piece) => `${p.color ? "Black" : "White"}'s ${p.kind === "p" && p.now !== "p" ? `promoted ${KIND[p.now]}` : KIND[p.kind]} from ${p.from}`;

/** The piece with the highest score; its owner holds the award (none when both sides have such a piece). */
function topPiece(base: Omit<GameAward, "seats" | "value">, pieces: Piece[], score: (p: Piece) => number, seats: [number, number], value: (p: Piece, n: number) => string): GameAward | null {
  const best = Math.max(...pieces.map(score));
  if (best <= 0) return null;
  const top = pieces.filter((p) => score(p) === best);
  const colors = new Set(top.map((p) => p.color));
  if (colors.size > 1) return null;
  return { ...base, seats: [seats[top[0].color]], value: value(top[0], best) };
}

/** The side that castled first, or null when neither did. */
function firstCastle(sides: [SideStats, SideStats]): SideStats | null {
  const done = sides.filter((s) => s.castledAt >= 0).sort((a, b) => a.castledAt - b.castledAt);
  return done[0] ?? null;
}

/** The statistics window's awards (games-service D-140) and extra table columns. */
export function chessAwards(ucis: string[], sans: string[], seats: [number, number]) {
  const { sides, pieces } = chessStats(ucis, sans);
  // Each side's score for the SDK's mostAward: the higher one holds the award, none on a tie or with nothing scored.
  const pair = (f: (s: SideStats) => number) => [0, 1].map((c) => ({ seat: seats[c], score: f(sides[c]) }));
  const awards = [
    mostAward({ id: "killer", icon: "💀", title: "Killer", blurb: "Took the most pieces off the board." }, pair((s) => s.captures), (n) => count(n, "piece")),
    mostAward({ id: "pawn-rush", icon: "🏃", title: "Pawn Rush", blurb: "Moved pawns the most." }, pair((s) => s.pawnMoves), (n) => count(n, "pawn move")),
    topPiece({ id: "marathon", icon: "🗺️", title: "Marathon", blurb: "Owned the piece that travelled the farthest." }, pieces, (p) => p.distance, seats, (p, n) => `${pieceName(p)}: ${count(n, "square")}`),
    topPiece({ id: "frequenter", icon: "🔁", title: "Frequenter", blurb: "Owned the piece that moved most often." }, pieces, (p) => p.moves, seats, (p, n) => `${pieceName(p)}: ${count(n, "move")}`),
    mostAward({ id: "treasure", icon: "💎", title: "Treasure Hunter", blurb: "Took the most material (pawn 1, knight and bishop 3, rook 5, queen 9)." }, pair((s) => s.material), (n) => count(n, "point")),
    mostAward({ id: "check", icon: "📣", title: "Check!", blurb: "Gave check most often." }, pair((s) => s.checks), (n) => count(n, "check")),
    mostAward({ id: "crowning", icon: "👑", title: "Crowning", blurb: "Promoted the most pawns." }, pair((s) => s.promotions), (n) => count(n, "promotion")),
    // (E-051) Four more, each often earned, so the end of a game shows more of them.
    mostAward({ id: "castle-keeper", icon: "🏰", title: "Castle Keeper", blurb: "Castled first, the king tucked away safely." }, pair((s) => (s.castledAt < 0 ? 0 : 1 + Number(firstCastle(sides) === s))), () => "castled first"),
    mostAward({ id: "fork-master", icon: "🐴", title: "Fork Master", blurb: "Gave check with a knight most often: a knight's check can't be blocked." }, pair((s) => s.knightChecks), (n) => count(n, "knight check")),
    mostAward({ id: "last-pawn", icon: "🛡️", title: "Last Pawn Standing", blurb: "Kept the most pawns on the board to the end." }, pair((s) => s.pawnsLeft), (n) => count(n, "pawn") + " left"),
    mostAward({ id: "queens-gambit", icon: "♛", title: "Queen's Gambit", blurb: "Moved the queen most often." }, pair((s) => s.queenMoves), (n) => count(n, "queen move")),
    topPiece({ id: "stay-home", icon: "🏠", title: "Homebody", blurb: "Owned the king that stayed put the longest — it never moved." }, pieces.filter((p) => p.kind === "k"), (p) => (p.moves === 0 ? 1 : 0), seats, () => "the king never moved"),
  ].filter((a): a is GameAward => a !== null);
  return { awards, sides };
}
