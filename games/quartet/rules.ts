import { defineGame } from "../../packages/sdk/src/index.ts";

interface State {
  order: number[];
  names: Record<number, string>;
  passes: number;
  laps: number;
}

/** The seat holding the token: it goes around the order once per pass, so the passes say where it is. */
const holder = (state: State) => state.order[state.passes % state.order.length];

export default defineGame<State>({
  setup(ctx, settings) {
    return {
      order: ctx.seats.map((s) => s.seat),
      names: Object.fromEntries(ctx.seats.map((s) => [s.seat, s.name])),
      passes: 0,
      laps: Number(settings.laps ?? 2),
    };
  },
  onIntent(state, seat, intent) {
    if (intent.name !== "pass") return { reject: `unknown intent ${intent.name}` };
    if (holder(state) !== seat) return { reject: "not your turn" };
    const next = { ...state, passes: state.passes + 1 };
    return { state: next, events: [{ name: "tokenPassed", data: { from: seat, to: holder(next) } }] };
  },
  onSeatChanged(state, seat) {
    return { state: { ...state, names: { ...state.names, [seat.seat]: seat.name } } };
  },
  view(state, seat) {
    return { myTurn: holder(state) === seat, passes: state.passes, total: state.laps * state.order.length };
  },
  boardView(state) {
    return { holder: holder(state), holderName: state.names[holder(state)], passes: state.passes, total: state.laps * state.order.length };
  },
  isOver(state) {
    if (state.passes < state.laps * state.order.length) return null;
    return { text: `The token went around ${state.laps} times.`, highlights: { passes: state.passes } };
  },
});
