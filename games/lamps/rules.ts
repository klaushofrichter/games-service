// Lamps: a test game for quiet intents (D-403), not a game to ship. Every player has a lamp on the board. From the
// phone they pick a colour and light their lamp at any time, without a move: both are quiet intents, so they are
// logged and replayed but are no moves (no statistics, no AI or board waiting for them). On their turn they place
// their colour, a move. When the turn timer runs out, the table places the colour the player had picked, so a
// selection made without a move is what counts, as in Copper Pipes; with nothing picked, a random one.
import { defineGame, type GameContext } from "../../packages/sdk/src/index.ts";

export const COLORS = ["red", "yellow", "green", "blue"] as const;

interface Placed {
  seat: number;
  color: number;
  /** Placed by the turn timer: `picked` the player's own selection, `random` when they had none. */
  auto?: "picked" | "random";
}
interface State {
  seats: number[];
  names: Record<number, string>;
  turn: number;
  /** Each seat's colour picked on the phone (a quiet intent), or null. */
  picked: Record<number, number | null>;
  /** Each seat's lamp, lit from the phone or the board (a quiet intent). */
  lit: Record<number, boolean>;
  row: Placed[];
  rounds: number;
  turnMs: number;
}

const isColor = (c: unknown): c is number => Number.isInteger(c) && (c as number) >= 0 && (c as number) < COLORS.length;

function place(state: State, color: number, ctx: GameContext, auto?: Placed["auto"]): { state: State; events: { name: string; data: unknown }[] } {
  const seat = state.seats[state.turn];
  const row = [...state.row, { seat, color, ...(auto ? { auto } : {}) }];
  const next: State = { ...state, row, picked: { ...state.picked, [seat]: null }, turn: (state.turn + 1) % state.seats.length };
  if (row.length < state.rounds * state.seats.length && state.turnMs) ctx.setTimer("turn", state.turnMs);
  else ctx.clearTimer("turn");
  return { state: next, events: [{ name: "placed", data: { seat, color, ...(auto ? { auto } : {}) } }] };
}

export default defineGame<State>({
  setup(ctx, settings) {
    const seats = ctx.seats.map((s) => s.seat);
    const turnMs = Number(settings.turnSeconds ?? 0) * 1000;
    if (turnMs) ctx.setTimer("turn", turnMs);
    return {
      seats,
      names: Object.fromEntries(ctx.seats.map((s) => [s.seat, s.name])),
      turn: 0,
      picked: Object.fromEntries(seats.map((s) => [s, null])),
      lit: Object.fromEntries(seats.map((s) => [s, false])),
      row: [],
      rounds: Number(settings.rounds ?? 2),
      turnMs,
    };
  },

  onIntent(state, seat, intent, ctx) {
    if (!state.seats.includes(seat)) return { reject: "You are not playing" };
    const p = (intent.payload ?? {}) as { color?: unknown };
    // Quiet intents: any seat, any time, no move.
    if (intent.name === "pick") {
      if (!isColor(p.color)) return { reject: "Pick one of the four colours" };
      return { state: { ...state, picked: { ...state.picked, [seat]: p.color } }, events: [{ name: "picked", data: { seat, color: p.color } }] };
    }
    if (intent.name === "light") {
      const on = !state.lit[seat];
      return { state: { ...state, lit: { ...state.lit, [seat]: on } }, events: [{ name: "lamp", data: { seat, on } }] };
    }
    // The move.
    if (intent.name === "place") {
      if (state.seats[state.turn] !== seat) return { reject: "Wait for your turn" };
      const color = isColor(p.color) ? p.color : state.picked[seat];
      if (!isColor(color)) return { reject: "Pick a colour first" };
      return place(state, color, ctx);
    }
    return { reject: `unknown intent ${intent.name}` };
  },

  onTimer(state, id, ctx) {
    if (id !== "turn") return { state };
    const picked = state.picked[state.seats[state.turn]];
    return isColor(picked) ? place(state, picked, ctx, "picked") : place(state, ctx.randomInt(0, COLORS.length - 1), ctx, "random");
  },

  onSeatChanged(state, seat) {
    return { state: { ...state, names: { ...state.names, [seat.seat]: seat.name } } };
  },

  view(state, seat) {
    return {
      myTurn: state.seats[state.turn] === seat && !over(state),
      turnSeat: state.seats[state.turn],
      picked: state.picked[seat] ?? null,
      lit: !!state.lit[seat],
      placed: state.row.length,
      total: state.rounds * state.seats.length,
      turnMs: state.turnMs,
    };
  },

  boardView(state) {
    return { seats: state.seats, turnSeat: over(state) ? null : state.seats[state.turn], picked: state.picked, lit: state.lit, row: state.row, total: state.rounds * state.seats.length, turnMs: state.turnMs };
  },

  isOver(state) {
    if (!over(state)) return null;
    const auto = state.row.filter((r) => r.auto).length;
    return { text: `${state.row.length} colours placed${auto ? `, ${auto} by the turn timer` : ""}.`, highlights: { placed: state.row.length } };
  },

  describe(step) {
    if (step.kind !== "intent" || !step.accepted || !step.intent) return null;
    const p = (step.intent.payload ?? {}) as { color?: number };
    if (step.intent.name === "pick") return { text: `picks ${COLORS[p.color!]}` };
    if (step.intent.name === "light") return { text: `turns the lamp ${(step.after as State).lit[step.seat!] ? "on" : "off"}` };
    const placed = (step.after as State).row.at(-1)!;
    return { text: `places ${COLORS[placed.color]}` };
  },

  // An AI player picks its colour first (a quiet intent: it is asked again at once), then places it.
  ai(view, _seat, ctx) {
    const v = view as { myTurn: boolean; picked: number | null };
    if (!v.myTurn) return null;
    if (v.picked === null) return { name: "pick", payload: { color: ctx.randomInt(0, COLORS.length - 1) } };
    return { name: "place", payload: {} };
  },

  aiFallback(view, _seat, ctx) {
    const v = view as { myTurn: boolean };
    return v.myTurn ? { name: "place", payload: { color: ctx.randomInt(0, COLORS.length - 1) } } : null;
  },
});

function over(state: State) {
  return state.row.length >= state.rounds * state.seats.length;
}
