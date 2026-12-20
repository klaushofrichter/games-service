// Card Sling: a test game for the sling (D-189), not a game to ship. Everyone
// holds UNO-like cards and may play any card onto the pile at any time, or draw one; there are no matching rules and
// no winner. AI players take turns, one every few seconds, so their cards fly in from their seats too.
// A card lands more to the left or the right of the pile as it left the phone more on the left or the right (its
// `aim`, D-439), and a person at the table may drag a card from the pile onto their seat plate: it goes back to their
// phone, and a random card of theirs goes to the pile in its place.
import { defineGame, type GameContext } from "../../packages/sdk/src/index.ts";

export const COLORS = ["red", "yellow", "green", "blue"] as const;
export interface Card {
  id: number;
  color: (typeof COLORS)[number];
  value: number;
}
export interface Pile extends Card {
  /** Angle on the pile, in degrees, and a small offset: picked when the card lands, so the pile looks thrown. */
  angle: number;
  dx: number;
  dy: number;
  seat: number;
  /**
   * Where the card was aimed, −1 (the player's left) … 1 (their right): where it left the phone (D-439). The board
   * puts it `aim · AIM_SPREAD` px from the pile's middle along the player's edge, so left is the player's left.
   */
  aim: number;
}
interface State {
  seats: number[];
  names: Record<number, string>;
  hands: Record<number, Card[]>;
  pile: Pile[];
  nextId: number;
  /** The seat whose turn it is for AI players; people play whenever they like. */
  aiTurn: number;
  lastAi: number;
  aiMs: number;
  played: number;
  plays: number;
}

const HAND = 7;
const MAX_HAND = 12;
const SHOWN = 10; // pile cards kept for the board
/** Board pixels from the pile's middle to a card aimed all the way left or right (the board reads it from here). */
export const AIM_SPREAD = 300;

/**
 * The aim of a `play` payload: absent is the middle; a number is clamped to −1…1 and rounded to hundredths; anything
 * else is refused (null), so the state stays as it was.
 */
export function aimOf(payload: unknown): number | null {
  const raw = (payload as { aim?: unknown } | null)?.aim;
  if (raw === undefined || raw === null) return 0;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return Math.round(Math.max(-1, Math.min(1, raw)) * 100) / 100 || 0;
}
const plain = ({ id, color, value }: Card): Card => ({ id, color, value });

function deal(state: State, ctx: GameContext): Card {
  const card: Card = { id: state.nextId, color: COLORS[ctx.randomInt(0, 3)], value: ctx.randomInt(0, 9) };
  state.nextId += 1;
  return card;
}

function nextAiTurn(state: State, ctx: GameContext): State {
  const i = Math.max(0, state.seats.indexOf(state.lastAi));
  const aiTurn = state.seats[(i + 1) % state.seats.length];
  ctx.setTimer("ai", state.aiMs);
  return { ...state, aiTurn, lastAi: aiTurn };
}

export default defineGame<State>({
  setup(ctx, settings) {
    const seats = ctx.seats.map((s) => s.seat);
    const state: State = {
      seats,
      names: Object.fromEntries(ctx.seats.map((s) => [s.seat, s.name])),
      hands: {},
      pile: [],
      nextId: 1,
      aiTurn: -1,
      lastAi: seats.at(-1)!,
      aiMs: Number(settings.aiSeconds ?? 3) * 1000,
      played: 0,
      plays: Number(settings.plays ?? 100),
    };
    for (const s of seats) state.hands[s] = Array.from({ length: HAND }, () => deal(state, ctx));
    ctx.setTimer("ai", state.aiMs);
    return state;
  },

  onIntent(state, seat, intent, ctx) {
    if (state.played >= state.plays) return { reject: "The game is over" };
    const hand = state.hands[seat];
    if (!hand) return { reject: "You are not playing" };
    if (intent.name === "play") {
      const id = Number((intent.payload as { id?: unknown })?.id);
      const card = hand.find((c) => c.id === id);
      if (!card) return { reject: "That card is not in your hand" };
      const aim = aimOf(intent.payload);
      if (aim === null) return { reject: "The aim is a number from -1 to 1" };
      const landed: Pile = { ...card, seat, aim, angle: ctx.randomInt(-25, 25), dx: ctx.randomInt(-18, 18), dy: ctx.randomInt(-18, 18) };
      let next: State = { ...state, hands: { ...state.hands, [seat]: hand.filter((c) => c.id !== id) }, pile: [...state.pile, landed].slice(-SHOWN), played: state.played + 1 };
      // A player with an empty hand gets a fresh one, so the experiment goes on.
      if (!next.hands[seat].length) {
        const copy = { ...next, hands: { ...next.hands } };
        copy.hands[seat] = Array.from({ length: HAND }, () => deal(copy, ctx));
        next = copy;
      }
      if (seat === next.aiTurn) next = { ...next, aiTurn: -1 }; // one move per AI turn
      return { state: next, events: [{ name: "played", data: { seat, card: landed } }] };
    }
    if (intent.name === "draw") {
      if (hand.length >= MAX_HAND) return { reject: `${MAX_HAND} cards are enough` };
      const next = { ...state, hands: { ...state.hands } };
      const card = deal(next, ctx);
      next.hands[seat] = [...hand, card];
      if (seat === next.aiTurn) next.aiTurn = -1;
      return { state: next, events: [{ name: "drew", data: { seat } }] };
    }
    if (intent.name === "take") {
      // Dragged from the pile onto the player's seat plate on the board (D-439): the card goes back to the hand, in
      // place of a card picked at random, which goes to the pile where the taken one lay. Not a play: `played` stays.
      const id = Number((intent.payload as { id?: unknown })?.id);
      const at = state.pile.findIndex((c) => c.id === id);
      if (at < 0) return { reject: "That card is no longer on the pile" };
      const taken = state.pile[at];
      const i = ctx.randomInt(0, hand.length - 1);
      const gave: Pile = { ...hand[i], seat, aim: taken.aim, dx: taken.dx, dy: taken.dy, angle: ctx.randomInt(-25, 25) };
      const nextHand = hand.slice();
      nextHand[i] = plain(taken);
      const pile = [...state.pile.slice(0, at), ...state.pile.slice(at + 1), gave];
      return { state: { ...state, hands: { ...state.hands, [seat]: nextHand }, pile }, events: [{ name: "took", data: { seat, card: plain(taken), from: taken, gave } }] };
    }
    return { reject: `unknown intent ${intent.name}` };
  },

  onTimer(state, id, ctx) {
    if (id !== "ai" || state.played >= state.plays) return { state };
    return { state: nextAiTurn(state, ctx) };
  },

  onSeatChanged(state, seat) {
    return { state: { ...state, names: { ...state.names, [seat.seat]: seat.name } } };
  },

  view(state, seat) {
    return {
      hand: state.hands[seat] ?? [],
      top: state.pile.at(-1) ?? null,
      played: state.played,
      plays: state.plays,
      aiTurn: state.aiTurn === seat,
      canDraw: (state.hands[seat]?.length ?? MAX_HAND) < MAX_HAND,
    };
  },

  boardView(state) {
    return {
      pile: state.pile,
      counts: Object.fromEntries(state.seats.map((s) => [s, state.hands[s]?.length ?? 0])),
      played: state.played,
      plays: state.plays,
    };
  },

  isOver(state) {
    if (state.played < state.plays) return null;
    return { text: `${state.played} cards slung. The experiment is over.`, highlights: { played: state.played } };
  },

  // An AI player on its turn: plays a random card, or draws when it holds few.
  ai(view, _seat, ctx) {
    const v = view as { hand: Card[]; aiTurn: boolean; canDraw: boolean; played: number; plays: number };
    if (!v.aiTurn || v.played >= v.plays) return null;
    if (v.hand.length <= 3 && v.canDraw && ctx.random() < 0.6) return { name: "draw", payload: null };
    // Aimed anywhere along the pile, as a person might (D-439).
    return { name: "play", payload: { id: v.hand[ctx.randomInt(0, v.hand.length - 1)].id, aim: ctx.randomInt(-100, 100) / 100 } };
  },
});
