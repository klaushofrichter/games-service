import {
  count,
  defineGame,
  leastAward,
  list,
  mostAward,
  type AiContext,
  type GameAward,
  type GameContext,
  type GameEvent,
  type Intent,
  type StepDescription,
  type StepInfo,
} from "../../packages/sdk/src/index.ts";

export const COLS = 7;
export const ROWS = 6;
export const CELLS = COLS * ROWS; // 42 cells: index = row * 7 + col (row 0 = top, row 5 = bottom)
export type Emblem = "star" | "ring";

const NEXT_GAME_MS = 2800;
const MOVE_ORDER = [3, 2, 4, 1, 5, 0, 6] as const;
const DIRS: readonly [number, number][] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // down-right diagonal
  [1, -1], // down-left diagonal
];

interface SeatStats {
  wins: number;
  drops: number;
  centerDrops: number;
  blocks: number;
  doubleTraps: number;
  diagonalWins: number;
  verticalWins: number;
  horizontalWins: number;
  secondStarterWins: number;
  fastestWin: number | null;
}

interface GameRecord {
  game: number;
  starter: number;
  winner: number | null;
  drops: number;
  winCells: number[] | null;
}

interface MoveLogEntry {
  game: number;
  seat?: number;
  col?: number;
  row?: number;
  auto?: boolean;
  meta?: "start" | "win" | "draw";
}

interface State {
  seats: [number, number];
  names: Record<number, string>;
  edges: Record<number, string>;
  emblems: Record<number, Emblem>;
  board: (number | null)[];
  turn: number;
  starter: number;
  phase: "playing" | "between" | "over";
  gameNum: number;
  games: number;
  turnMs: number;
  winCells: number[] | null;
  gameWinner: number | null;
  lastMove: { seat: number; col: number; row: number; moveId: number } | null;
  moveCount: number;
  totalMoves: number;
  scores: Record<number, number>;
  draws: number;
  history: GameRecord[];
  recentMoves: MoveLogEntry[];
  stats: Record<number, SeatStats>;
}

export interface PlayerSummary {
  seat: number;
  name: string;
  emblem: Emblem;
  score: number;
}

export interface FourInARowView {
  seat: number;
  myEmblem: Emblem;
  myTurn: boolean;
  turn: number;
  turnName: string;
  phase: "playing" | "between" | "over";
  board: (number | null)[];
  winCells: number[] | null;
  gameNum: number;
  games: number;
  starter: number;
  gameWinner: number | null;
  gameWinnerName: string | null;
  winner: number | null;
  winnerName: string | null;
  isDraw: boolean;
  over: boolean;
  lastMove: { seat: number; col: number; row: number; moveId: number } | null;
  players: PlayerSummary[];
  legalCols: number[];
  draws: number;
  turnMs: number;
}

function emptyBoard(): (number | null)[] {
  return Array<number | null>(CELLS).fill(null);
}

function emptyStats(): SeatStats {
  return {
    wins: 0,
    drops: 0,
    centerDrops: 0,
    blocks: 0,
    doubleTraps: 0,
    diagonalWins: 0,
    verticalWins: 0,
    horizontalWins: 0,
    secondStarterWins: 0,
    fastestWin: null,
  };
}

export function dropRow(board: readonly (number | null)[], col: number): number {
  if (col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === null) return r;
  }
  return -1;
}

export function openColumns(board: readonly (number | null)[]): number[] {
  const cols: number[] = [];
  for (let c = 0; c < COLS; c++) {
    if (board[c] === null) cols.push(c);
  }
  return cols;
}

/** All cells belonging to any 4+ in-a-row line passing through (row, col), or null if none. */
export function findWinFrom(board: readonly (number | null)[], row: number, col: number): { cells: number[]; kind: "horizontal" | "vertical" | "diagonal" } | null {
  const who = board[row * COLS + col];
  if (who === null) return null;
  const winSet = new Set<number>();
  let kind: "horizontal" | "vertical" | "diagonal" | null = null;

  for (const [dr, dc] of DIRS) {
    const line: number[] = [row * COLS + col];
    for (let step = 1; step < 6; step++) {
      const r = row + dr * step;
      const c = col + dc * step;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || board[r * COLS + c] !== who) break;
      line.push(r * COLS + c);
    }
    for (let step = 1; step < 6; step++) {
      const r = row - dr * step;
      const c = col - dc * step;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || board[r * COLS + c] !== who) break;
      line.push(r * COLS + c);
    }
    if (line.length >= 4) {
      for (const idx of line) winSet.add(idx);
      if (kind === null) {
        kind = dr === 0 ? "horizontal" : dc === 0 ? "vertical" : "diagonal";
      }
    }
  }

  if (winSet.size === 0 || kind === null) return null;
  return { cells: [...winSet].sort((a, b) => a - b), kind };
}

function winningColsFor(board: readonly (number | null)[], seat: number): number[] {
  const wins: number[] = [];
  for (let c = 0; c < COLS; c++) {
    const r = dropRow(board, c);
    if (r < 0) continue;
    const copy = board.slice();
    copy[r * COLS + c] = seat;
    if (findWinFrom(copy, r, c) !== null) wins.push(c);
  }
  return wins;
}

function otherSeat(seats: readonly [number, number], seat: number): number {
  return seats[0] === seat ? seats[1] : seats[0];
}

function overallWinner(state: State): { winner: number | null; isDraw: boolean } {
  if (state.phase !== "over") return { winner: null, isDraw: false };
  const [s0, s1] = state.seats;
  const a = state.scores[s0] ?? 0;
  const b = state.scores[s1] ?? 0;
  if (a > b) return { winner: s0, isDraw: false };
  if (b > a) return { winner: s1, isDraw: false };
  return { winner: null, isDraw: true };
}

function setTurnTimer(state: State, ctx: GameContext): void {
  if (state.turnMs > 0) ctx.setTimer("turn", state.turnMs);
  else ctx.clearTimer("turn");
}

function buildPlayers(state: State): PlayerSummary[] {
  return state.seats.map((s) => ({
    seat: s,
    name: state.names[s],
    emblem: state.emblems[s],
    score: state.scores[s] ?? 0,
  }));
}

function applyDrop(state: State, seat: number, col: number, ctx: GameContext, auto = false): { state: State; events: GameEvent[] } {
  const row = dropRow(state.board, col);
  const oppSeat = otherSeat(state.seats, seat);
  const oppImmediateWins = winningColsFor(state.board, oppSeat);

  const board = state.board.slice();
  board[row * COLS + col] = seat;
  const moveCount = state.moveCount + 1;
  const totalMoves = state.totalMoves + 1;

  const win = findWinFrom(board, row, col);
  const isBoardFull = !win && openColumns(board).length === 0;

  const prevStats = state.stats[seat];
  const nextSeatStats: SeatStats = {
    ...prevStats,
    drops: prevStats.drops + 1,
    centerDrops: prevStats.centerDrops + (col === 3 ? 1 : 0),
    blocks: prevStats.blocks + (!win && oppImmediateWins.includes(col) ? 1 : 0),
    doubleTraps: prevStats.doubleTraps + (!win && winningColsFor(board, seat).length >= 2 ? 1 : 0),
  };

  const lastMove = { seat, col, row, moveId: totalMoves };
  const moveEntry: MoveLogEntry = { game: state.gameNum, seat, col, row, ...(auto ? { auto: true } : {}) };
  const events: GameEvent[] = [
    { name: "dropped", data: { seat, col, row, game: state.gameNum, moveId: totalMoves, ...(auto ? { auto: true } : {}) } },
  ];

  if (win || isBoardFull) {
    ctx.clearTimer("turn");
    const scores = { ...state.scores };
    let draws = state.draws;
    let gameWinner: number | null = null;

    if (win) {
      gameWinner = seat;
      scores[seat] = (scores[seat] ?? 0) + 1;
      nextSeatStats.wins += 1;
      if (win.kind === "diagonal") nextSeatStats.diagonalWins += 1;
      else if (win.kind === "vertical") nextSeatStats.verticalWins += 1;
      else nextSeatStats.horizontalWins += 1;
      if (seat !== state.starter) nextSeatStats.secondStarterWins += 1;
      if (nextSeatStats.fastestWin === null || moveCount < nextSeatStats.fastestWin) {
        nextSeatStats.fastestWin = moveCount;
      }
    } else {
      draws += 1;
    }

    const stats = { ...state.stats, [seat]: nextSeatStats };
    const history: GameRecord[] = [
      ...state.history,
      { game: state.gameNum, starter: state.starter, winner: gameWinner, drops: moveCount, winCells: win ? win.cells : null },
    ];
    const endEntry: MoveLogEntry =
      gameWinner !== null ? { game: state.gameNum, seat: gameWinner, meta: "win" } : { game: state.gameNum, meta: "draw" };
    const recentMoves = [endEntry, moveEntry, ...state.recentMoves].slice(0, 8);
    events.push({ name: "gameEnded", data: { game: state.gameNum, winner: gameWinner, winCells: win ? win.cells : null } });

    const done = state.gameNum >= state.games;
    const phase: State["phase"] = done ? "over" : "between";
    if (!done) ctx.setTimer("nextGame", NEXT_GAME_MS);

    return {
      state: {
        ...state,
        board,
        moveCount,
        totalMoves,
        winCells: win ? win.cells : null,
        gameWinner,
        lastMove,
        scores,
        draws,
        history,
        recentMoves,
        stats,
        phase,
      },
      events,
    };
  }

  const nextState: State = {
    ...state,
    board,
    moveCount,
    totalMoves,
    turn: oppSeat,
    lastMove,
    recentMoves: [moveEntry, ...state.recentMoves].slice(0, 8),
    stats: { ...state.stats, [seat]: nextSeatStats },
  };
  setTurnTimer(nextState, ctx);
  return { state: nextState, events };
}

function startNextGame(state: State, ctx: GameContext): { state: State; events: GameEvent[] } {
  ctx.clearTimer("nextGame");
  const nextStarter = otherSeat(state.seats, state.starter);
  const nextGameNum = state.gameNum + 1;
  const next: State = {
    ...state,
    board: emptyBoard(),
    starter: nextStarter,
    turn: nextStarter,
    phase: "playing",
    gameNum: nextGameNum,
    winCells: null,
    gameWinner: null,
    lastMove: null,
    moveCount: 0,
    recentMoves: [{ game: nextGameNum, meta: "start" as const }, ...state.recentMoves].slice(0, 8),
  };
  setTurnTimer(next, ctx);
  return {
    state: next,
    events: [{ name: "gameStarted", data: { game: nextGameNum, starter: nextStarter } }],
  };
}

function pickRandom<T>(items: readonly T[], randomInt: (min: number, max: number) => number): T {
  return items[randomInt(0, items.length - 1)];
}

// ---------- Fast tactical AI (easy / medium / hard) ----------

function toFastBoard(board: readonly (number | null)[], aiSeat: number): Int8Array {
  const fast = new Int8Array(CELLS);
  for (let i = 0; i < CELLS; i++) {
    const v = board[i];
    fast[i] = v === null ? 0 : v === aiSeat ? 1 : -1;
  }
  return fast;
}

function fastDropRow(b: Int8Array, col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (b[r * COLS + col] === 0) return r;
  }
  return -1;
}

function fastWinsAt(b: Int8Array, row: number, col: number, who: number): boolean {
  for (const [dr, dc] of DIRS) {
    let n = 1;
    for (let s = 1; s < 4; s++) {
      const r = row + dr * s;
      const c = col + dc * s;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || b[r * COLS + c] !== who) break;
      n++;
    }
    for (let s = 1; s < 4; s++) {
      const r = row - dr * s;
      const c = col - dc * s;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || b[r * COLS + c] !== who) break;
      n++;
    }
    if (n >= 4) return true;
  }
  return false;
}

function scoreWindow(a: number, b: number, c: number, d: number): number {
  let pos = 0;
  let neg = 0;
  if (a === 1) pos++; else if (a === -1) neg++;
  if (b === 1) pos++; else if (b === -1) neg++;
  if (c === 1) pos++; else if (c === -1) neg++;
  if (d === 1) pos++; else if (d === -1) neg++;
  if (pos > 0 && neg > 0) return 0;
  if (pos === 3) return 45;
  if (pos === 2) return 7;
  if (neg === 3) return -55;
  if (neg === 2) return -8;
  return 0;
}

function evaluateBoard(b: Int8Array): number {
  let score = 0;
  // Center column control
  for (let r = 0; r < ROWS; r++) {
    score += b[r * COLS + 3] * 6;
    score += (b[r * COLS + 2] + b[r * COLS + 4]) * 2;
  }
  // Horizontal windows
  for (let r = 0; r < ROWS; r++) {
    const base = r * COLS;
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow(b[base + c], b[base + c + 1], b[base + c + 2], b[base + c + 3]);
    }
  }
  // Vertical windows
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) {
      score += scoreWindow(b[r * COLS + c], b[(r + 1) * COLS + c], b[(r + 2) * COLS + c], b[(r + 3) * COLS + c]);
    }
  }
  // Positive-slope & negative-slope diagonals
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow(b[r * COLS + c], b[(r + 1) * COLS + c + 1], b[(r + 2) * COLS + c + 2], b[(r + 3) * COLS + c + 3]);
      score += scoreWindow(b[(r + 3) * COLS + c], b[(r + 2) * COLS + c + 1], b[(r + 1) * COLS + c + 2], b[r * COLS + c + 3]);
    }
  }
  return score;
}

interface SearchBudget {
  nodes: number;
  limit: number;
}

function alphabeta(b: Int8Array, depth: number, alpha: number, beta: number, maximizing: boolean, budget: SearchBudget): number {
  budget.nodes++;
  if (depth === 0 || budget.nodes >= budget.limit) return evaluateBoard(b);

  const who = maximizing ? 1 : -1;
  // Quick tactical check: if side to move has an immediate win, return right away
  let anyLegal = false;
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    const r = fastDropRow(b, c);
    if (r < 0) continue;
    anyLegal = true;
    b[r * COLS + c] = who;
    const isWin = fastWinsAt(b, r, c, who);
    b[r * COLS + c] = 0;
    if (isWin) return maximizing ? 10000 + depth : -(10000 + depth);
  }
  if (!anyLegal) return 0;

  if (maximizing) {
    let best = -Infinity;
    for (let i = 0; i < COLS; i++) {
      const c = MOVE_ORDER[i];
      const r = fastDropRow(b, c);
      if (r < 0) continue;
      b[r * COLS + c] = 1;
      const val = alphabeta(b, depth - 1, alpha, beta, false, budget);
      b[r * COLS + c] = 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < COLS; i++) {
      const c = MOVE_ORDER[i];
      const r = fastDropRow(b, c);
      if (r < 0) continue;
      b[r * COLS + c] = -1;
      const val = alphabeta(b, depth - 1, alpha, beta, true, budget);
      b[r * COLS + c] = 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

function searchBestCol(b: Int8Array, depth: number, nodeLimit: number, jitter: number, random: () => number, randomInt: (min: number, max: number) => number): number {
  const scored: { col: number; score: number }[] = [];
  const budget: SearchBudget = { nodes: 0, limit: nodeLimit };

  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    const r = fastDropRow(b, c);
    if (r < 0) continue;
    b[r * COLS + c] = 1;
    const isWin = fastWinsAt(b, r, c, 1);
    const val = isWin ? 100000 : alphabeta(b, depth - 1, -Infinity, Infinity, false, budget);
    b[r * COLS + c] = 0;
    scored.push({ col: c, score: val + (jitter > 0 ? (random() - 0.5) * jitter : 0) });
  }

  let best = -Infinity;
  for (const s of scored) if (s.score > best) best = s.score;
  const top = scored.filter((s) => s.score >= best - 0.5).map((s) => s.col);
  return pickRandom(top, randomInt);
}

function fastWinningCols(b: Int8Array, who: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    const r = fastDropRow(b, c);
    if (r < 0) continue;
    b[r * COLS + c] = who;
    if (fastWinsAt(b, r, c, who)) out.push(c);
    b[r * COLS + c] = 0;
  }
  return out;
}

// ---------- Game Viewer description ----------

function describeStep(step: StepInfo<State>): StepDescription | null {
  const { before, after } = step;
  const [s0, s1] = after.seats;
  const scoreLabel = `${after.scores[s0] ?? 0}–${after.scores[s1] ?? 0}`;

  if (step.kind === "intent" && step.intent?.name === "drop") {
    const payload = step.intent.payload as { col?: unknown } | undefined;
    const col = typeof payload?.col === "number" && Number.isInteger(payload.col) && payload.col >= 0 && payload.col < COLS ? payload.col : null;
    if (!step.accepted) {
      return {
        text: `tries column ${col !== null ? col + 1 : "?"}`,
        columns: { game: before.gameNum, col: col !== null ? col + 1 : null, row: null, score: scoreLabel },
      };
    }
    const dropped = step.events.find((e) => e.name === "dropped")?.data as { col: number; row: number } | undefined;
    const ended = step.events.find((e) => e.name === "gameEnded")?.data as { winner: number | null } | undefined;
    const rowDisplay = dropped ? ROWS - dropped.row : null; // 1 = bottom row, 6 = top row
    const steps: NonNullable<StepDescription["steps"]> = [];
    if (ended) {
      if (ended.winner !== null) {
        steps.push({ text: `${after.names[ended.winner]} wins game ${before.gameNum} with four in a row`, auto: true });
      } else {
        steps.push({ text: `Game ${before.gameNum} ends in a draw`, auto: true });
      }
    }
    return {
      text: `drops in column ${dropped ? dropped.col + 1 : "?"}`,
      columns: { game: before.gameNum, col: dropped ? dropped.col + 1 : null, row: rowDisplay, score: scoreLabel },
      ...(steps.length > 0 ? { steps } : {}),
    };
  }

  if (step.kind === "timer" && step.timer === "turn") {
    const dropped = step.events.find((e) => e.name === "dropped")?.data as { seat: number; col: number; row: number } | undefined;
    if (dropped) {
      return {
        text: `Time is up: ${after.names[dropped.seat]} drops in column ${dropped.col + 1}`,
        columns: { game: before.gameNum, col: dropped.col + 1, row: ROWS - dropped.row, score: scoreLabel },
      };
    }
  }

  if (step.kind === "timer" && step.timer === "nextGame") {
    return {
      text: `Starts game ${after.gameNum}`,
      columns: { game: after.gameNum, col: null, row: null, score: scoreLabel },
    };
  }

  return null;
}

// ---------- Game Definition ----------

export default defineGame<State>({
  setup(ctx, settings) {
    if (ctx.seats.length !== 2) throw new Error(`Four in a Row requires 2 seats, got ${ctx.seats.length}`);
    const s0 = ctx.seats[0];
    const s1 = ctx.seats[1];
    const seats: [number, number] = [s0.seat, s1.seat];
    const names: Record<number, string> = { [s0.seat]: s0.name, [s1.seat]: s1.name };
    const edges: Record<number, string> = { [s0.seat]: s0.edge ?? "south", [s1.seat]: s1.edge ?? "north" };
    const emblems: Record<number, Emblem> = { [s0.seat]: "star", [s1.seat]: "ring" };

    const firstSeatSetting = String(settings.firstSeat ?? "south");
    let starter = s0.seat;
    if (firstSeatSetting === "south") {
      starter = ctx.seats.find((s) => s.edge === "south")?.seat ?? s0.seat;
    } else if (firstSeatSetting === "north") {
      starter = ctx.seats.find((s) => s.edge === "north")?.seat ?? s1.seat;
    } else {
      starter = ctx.random() < 0.5 ? s0.seat : s1.seat;
    }

    const state: State = {
      seats,
      names,
      edges,
      emblems,
      board: emptyBoard(),
      turn: starter,
      starter,
      phase: "playing",
      gameNum: 1,
      games: Math.max(1, Math.min(9, Math.round(Number(settings.games ?? 3)))),
      turnMs: Math.max(0, Math.round(Number(settings.turnSeconds ?? 0))) * 1000,
      winCells: null,
      gameWinner: null,
      lastMove: null,
      moveCount: 0,
      totalMoves: 0,
      scores: { [s0.seat]: 0, [s1.seat]: 0 },
      draws: 0,
      history: [],
      recentMoves: [],
      stats: { [s0.seat]: emptyStats(), [s1.seat]: emptyStats() },
    };
    setTurnTimer(state, ctx);
    return state;
  },

  onIntent(state, seat, intent, ctx) {
    if (state.phase === "over") return { reject: "The match is already over." };
    if (state.phase === "between") return { reject: "Wait for the next game to start." };
    if (!state.seats.includes(seat)) return { reject: "You are not playing in this game." };
    if (intent.name !== "drop") return { reject: `Unknown move: ${intent.name}.` };
    if (seat !== state.turn) return { reject: `Wait for your turn — it is ${state.names[state.turn]}'s turn.` };

    const payload = intent.payload as { col?: unknown } | null | undefined;
    if (!payload || typeof payload !== "object" || typeof payload.col !== "number" || !Number.isInteger(payload.col) || payload.col < 0 || payload.col >= COLS) {
      return { reject: "Choose a column from 1 to 7." };
    }
    if (dropRow(state.board, payload.col) < 0) {
      return { reject: "That column is full." };
    }

    return applyDrop(state, seat, payload.col, ctx, false);
  },

  onTimer(state, id, ctx) {
    if (id === "turn" && state.phase === "playing") {
      const cols = openColumns(state.board);
      if (cols.length === 0) return { state };
      const col = pickRandom(cols, ctx.randomInt);
      return applyDrop(state, state.turn, col, ctx, true);
    }
    if (id === "nextGame" && state.phase === "between") {
      return startNextGame(state, ctx);
    }
    return { state };
  },

  onSeatChanged(state, seatInfo) {
    if (!state.seats.includes(seatInfo.seat)) return { state };
    return {
      state: {
        ...state,
        names: { ...state.names, [seatInfo.seat]: seatInfo.name },
      },
    };
  },

  view(state, seat): FourInARowView {
    const myTurn = state.phase === "playing" && state.turn === seat;
    const { winner, isDraw } = overallWinner(state);
    return {
      seat,
      myEmblem: state.emblems[seat] ?? "star",
      myTurn,
      turn: state.turn,
      turnName: state.names[state.turn] ?? "",
      phase: state.phase,
      board: state.board.slice(),
      winCells: state.winCells ? state.winCells.slice() : null,
      gameNum: state.gameNum,
      games: state.games,
      starter: state.starter,
      gameWinner: state.gameWinner,
      gameWinnerName: state.gameWinner !== null ? state.names[state.gameWinner] : null,
      winner,
      winnerName: winner !== null ? state.names[winner] : null,
      isDraw,
      over: state.phase === "over",
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      players: buildPlayers(state),
      legalCols: myTurn ? openColumns(state.board) : [],
      draws: state.draws,
      turnMs: state.turnMs,
    };
  },

  boardView(state) {
    const { winner, isDraw } = overallWinner(state);
    return {
      board: state.board.slice(),
      phase: state.phase,
      turn: state.turn,
      turnName: state.names[state.turn] ?? "",
      starter: state.starter,
      winCells: state.winCells ? state.winCells.slice() : null,
      gameNum: state.gameNum,
      games: state.games,
      gameWinner: state.gameWinner,
      gameWinnerName: state.gameWinner !== null ? state.names[state.gameWinner] : null,
      winner,
      winnerName: winner !== null ? state.names[winner] : null,
      isDraw,
      over: state.phase === "over",
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      players: buildPlayers(state),
      recentMoves: state.recentMoves.map((m) => ({
        ...m,
        ...(m.seat !== undefined ? { name: state.names[m.seat] ?? "?" } : {}),
      })),
      draws: state.draws,
      turnMs: state.turnMs,
    };
  },

  isOver(state) {
    if (state.phase !== "over") return null;
    const [s0, s1] = state.seats;
    const { winner, isDraw } = overallWinner(state);

    let text: string;
    if (state.games === 1) {
      if (winner !== null) {
        text = `${state.names[winner]} wins Four in a Row in ${count(state.moveCount, "move")}.`;
      } else {
        text = `${list([state.names[s0], state.names[s1]])} fill the board for a draw.`;
      }
    } else if (winner !== null) {
      const loser = otherSeat(state.seats, winner);
      const wScore = state.scores[winner] ?? 0;
      const lScore = state.scores[loser] ?? 0;
      const drawPart = state.draws > 0 ? `, with ${count(state.draws, "draw")}` : "";
      text = `${state.names[winner]} wins the match ${wScore}–${lScore}${drawPart}.`;
    } else {
      text = `${list([state.names[s0], state.names[s1]])} tie the match ${state.scores[s0] ?? 0}–${state.scores[s1] ?? 0} across ${count(state.games, "game")}.`;
    }

    const perSeat = (fn: (st: SeatStats) => number) => state.seats.map((s) => ({ seat: s, score: fn(state.stats[s]) }));
    const mostAtLeast = (
      award: Omit<GameAward, "seats" | "value">,
      fn: (st: SeatStats) => number,
      minScore: number,
      value?: (best: number) => string,
    ): GameAward | null => {
      const scores = perSeat(fn);
      const best = Math.max(...scores.map((s) => s.score));
      return best >= minScore ? mostAward(award, scores, value) : null;
    };

    const quickCandidates = state.seats
      .filter((s) => state.stats[s].fastestWin !== null && (state.stats[s].fastestWin as number) <= 11)
      .map((s) => ({ seat: s, score: state.stats[s].fastestWin as number }));

    const awards = [
      state.games > 1
        ? mostAtLeast({ id: "champion", icon: "🏆", title: "Match Champion", blurb: "Won the most games." }, (st) => st.wins, 1, (n) => count(n, "win"))
        : null,
      mostAtLeast({ id: "the-wall", icon: "🛡️", title: "The Wall", blurb: "Blocked the most three-in-a-row threats." }, (st) => st.blocks, 2, (n) => count(n, "block")),
      mostAtLeast({ id: "double-trap", icon: "🔱", title: "Double Trap", blurb: "Built the most two-way winning traps." }, (st) => st.doubleTraps, 1, (n) => count(n, "trap")),
      mostAtLeast({ id: "second-strike", icon: "🎯", title: "Second Strike", blurb: "Won moving second." }, (st) => st.secondStarterWins, 1, (n) => count(n, "win")),
      quickCandidates.length >= 2
        ? leastAward({ id: "quick-finish", icon: "⚡", title: "Quick Finish", blurb: "Won a game in the fewest moves." }, quickCandidates, (n) => count(n, "move"))
        : quickCandidates.length === 1
          ? {
              id: "quick-finish",
              icon: "⚡",
              title: "Quick Finish",
              blurb: "Closed out a game in eleven moves or fewer.",
              seats: [quickCandidates[0].seat],
              value: count(quickCandidates[0].score, "move"),
            }
          : null,
      mostAtLeast({ id: "center-pillar", icon: "🏛️", title: "Center Pillar", blurb: "Dominated the middle column." }, (st) => st.centerDrops, 4, (n) => count(n, "drop")),
      mostAtLeast({ id: "diagonal-artisan", icon: "✨", title: "Diagonal Artisan", blurb: "Won with diagonal lines." }, (st) => st.diagonalWins, state.games > 1 ? 2 : 1, (n) => count(n, "diagonal win")),
      mostAtLeast({ id: "sky-tower", icon: "🗼", title: "Sky Tower", blurb: "Stacked vertical four-in-a-row victories." }, (st) => st.verticalWins, 2, (n) => count(n, "vertical win")),
      mostAtLeast({ id: "horizon-line", icon: "🌅", title: "Horizon Line", blurb: "Completed horizontal four-in-a-row victories." }, (st) => st.horizontalWins, 2, (n) => count(n, "horizontal win")),
    ].filter((a): a is GameAward => a !== null);

    return {
      text,
      highlights: {
        winner,
        winnerName: winner !== null ? state.names[winner] : null,
        isDraw,
        games: state.games,
        scores: { ...state.scores },
        draws: state.draws,
        board: state.board.slice(),
        winCells: state.winCells ? state.winCells.slice() : null,
        emblems: { ...state.emblems },
      },
      table: {
        columns: ["Player", "Wins", "Drops", "Blocks", "Traps"],
        rows: state.seats.map((s) => {
          const st = state.stats[s];
          return [state.names[s], st.wins, st.drops, st.blocks, st.doubleTraps];
        }),
      },
      awards,
    };
  },

  ai(view: unknown, seat: number, ctx: AiContext, options: Record<string, unknown>): Intent | null {
    const v = view as FourInARowView;
    if (!v || !v.myTurn || v.over || v.legalCols.length === 0) return null;

    const level = String(options.level ?? "medium");
    const fast = toFastBoard(v.board, seat);

    const myWins = fastWinningCols(fast, 1);
    const oppWins = fastWinningCols(fast, -1);

    if (level === "easy") {
      if (myWins.length > 0 && ctx.random() < 0.55) {
        return { name: "drop", payload: { col: pickRandom(myWins, ctx.randomInt) } };
      }
      if (oppWins.length > 0 && ctx.random() < 0.4) {
        return { name: "drop", payload: { col: pickRandom(oppWins, ctx.randomInt) } };
      }
      // Slight center preference with mostly open casual play
      const weighted = v.legalCols.flatMap((c) => (c >= 2 && c <= 4 ? [c, c] : [c]));
      return { name: "drop", payload: { col: pickRandom(weighted, ctx.randomInt) } };
    }

    // Medium and Hard always take an immediate win or block an immediate opponent win
    if (myWins.length > 0) {
      return { name: "drop", payload: { col: pickRandom(myWins, ctx.randomInt) } };
    }
    if (oppWins.length > 0) {
      return { name: "drop", payload: { col: pickRandom(oppWins, ctx.randomInt) } };
    }

    // Opening move on empty board: center column (3) for Hard, center-ish for Medium
    const emptyCount = v.board.filter((x) => x === null).length;
    if (emptyCount === CELLS) {
      const col = level === "hard" ? 3 : pickRandom([2, 3, 3, 3, 4], ctx.randomInt);
      return { name: "drop", payload: { col } };
    }

    if (level === "hard") {
      const col = searchBestCol(fast, 6, 45000, 0, ctx.random, ctx.randomInt);
      return { name: "drop", payload: { col } };
    }

    // Medium: 3-ply tactical search with gentle variety
    const col = searchBestCol(fast, 3, 6000, 14, ctx.random, ctx.randomInt);
    return { name: "drop", payload: { col } };
  },

  aiFallback(view, seat, ctx) {
    const v = view as FourInARowView;
    if (!v || !v.myTurn || v.over || v.legalCols.length === 0) return null;
    const fast = toFastBoard(v.board, seat);
    const wins = fastWinningCols(fast, 1);
    if (wins.length > 0) return { name: "drop", payload: { col: wins[0] } };
    const blocks = fastWinningCols(fast, -1);
    if (blocks.length > 0) return { name: "drop", payload: { col: blocks[0] } };
    return { name: "drop", payload: { col: pickRandom(v.legalCols, ctx.randomInt) } };
  },

  describe: describeStep,
});
