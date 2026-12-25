// The hand as an AI player pictures it (D-468): who has put in what, who still has to answer, and what comes after a move.
// It follows the rules' betting (rules.ts, act and advance) in plain numbers, quick enough to play the rest of a hand out
// thousands of times in one decision. Players are counted from the dealer's left, so 0 speaks first after the flop and
// the dealer last; sets of players are bits. The unknown cards are not kept here: nobody at the table knows them.
import type { SeatView } from "../rules.ts";

/** The moves an AI player weighs: with fixed bets the first three, with free ones a bet of half the pot, of the pot, or everything. */
export const FOLD = 0, CALL = 1, HALF = 2, POT = 3, ALL = 4;
export const MOVES = 5;

export class Table {
  free = false;
  n = 0;
  big = 0; // the leg's bet, which is the big blind
  street = 0;
  pot = 0;
  current = 0; // the bet to match on this street
  least = 0; // the smallest raise with free bets
  raises = 0; // on this street, the big blind counting as one
  heat = 0; // bets and raises on the streets before
  bold = -1; // who bet or raised last
  turn = -1; // who has to move; -1 when the betting is over
  live = 0; // not folded
  can = 0; // not folded and with points left
  need = 0; // still have to answer
  kin = 0; // AI players: what they do is known better than what people do
  callOnly = 0; // may not raise again (a short all-in reopens nothing)
  stack: number[] = [];
  bet: number[] = []; // on this street
  put: number[] = []; // in the whole hand

  copy(t: Table): void {
    this.free = t.free; this.kin = t.kin; this.n = t.n; this.big = t.big; this.street = t.street; this.pot = t.pot; this.current = t.current; this.least = t.least;
    this.raises = t.raises; this.heat = t.heat; this.bold = t.bold; this.turn = t.turn; this.live = t.live; this.can = t.can; this.need = t.need; this.callOnly = t.callOnly;
    for (let i = 0; i < t.n; i++) (this.stack[i] = t.stack[i]), (this.bet[i] = t.bet[i]), (this.put[i] = t.put[i]);
  }

  private pay(i: number, amount: number): void {
    const paid = Math.min(amount, this.stack[i]);
    this.stack[i] -= paid; this.bet[i] += paid; this.put[i] += paid; this.pot += paid;
    if (!this.stack[i]) this.can &= ~(1 << i);
  }

  start(stacks: number[], big: number, free: boolean): void {
    const n = (this.n = stacks.length), all = (1 << n) - 1;
    this.free = free; this.big = big; this.street = 0; this.pot = 0; this.raises = 1; this.heat = 0; this.bold = -1; this.callOnly = 0;
    this.stack = [...stacks]; this.bet = stacks.map(() => 0); this.put = stacks.map(() => 0);
    this.live = this.can = all;
    // With two players the dealer (the last one here) pays the smaller blind.
    const small = n === 2 ? 1 : 0, bigOne = n === 2 ? 0 : 1;
    this.pay(small, Math.floor(big / 2)); this.pay(bigOne, big);
    this.current = this.least = big;
    this.need = this.can;
    this.turn = this.after(bigOne);
  }

  private after(i: number): number {
    for (let k = 1; k <= this.n; k++) { const j = (i + k) % this.n; if (this.need & (1 << j)) return j; }
    return -1;
  }

  owes(i: number): number { return Math.min(this.stack[i], Math.max(0, this.current - this.bet[i])); }
  mayRaise(i: number): boolean {
    return (this.free || this.raises < 4) && this.stack[i] > this.current - this.bet[i] && !(this.callOnly & (1 << i)) && (this.can & ~(1 << i)) !== 0;
  }
  /** What a raise of this kind comes to on this street, or 0 when it is not to be had (or is as good as everything). */
  raiseTo(i: number, move: number): number {
    if (!this.mayRaise(i)) return 0;
    const most = this.bet[i] + this.stack[i];
    if (!this.free) return move === HALF ? Math.min(most, this.current + (this.street < 2 ? this.big : 2 * this.big)) : 0;
    const whole = this.pot + this.current - this.bet[i];
    // Everything at once is no move with many points behind: it only wins small pots and loses big ones, and looks reckless.
    if (move === ALL) return most <= Math.max(15 * this.big, this.current + 2 * whole) ? most : 0;
    const step = Math.max(1, Math.round(this.big / 2)), to = Math.max(this.current + this.least, Math.round((this.current + whole * (move === HALF ? 0.5 : 1)) / step) * step);
    // Who puts in most of what they have cannot fold any more, and may as well put in all.
    if (to - this.bet[i] > 0.6 * this.stack[i]) return 0;
    return move === POT && to <= this.current + this.least ? 0 : to;
  }
  /** Which of the moves a bet somebody made comes nearest to. */
  kind(i: number, to: number): number {
    if (!this.free) return HALF;
    // Everything at once with many points behind is no move of the usual player: it reads as a big raise.
    if (to - this.bet[i] > 0.6 * this.stack[i] && this.raiseTo(i, ALL)) return ALL;
    return to - this.current < 0.72 * (this.pot + this.current - this.bet[i]) ? HALF : POT;
  }

  /** The player whose turn it is moves; `to` for a raise. */
  move(move: number, to = 0): void {
    const i = this.turn, me = 1 << i;
    this.need &= ~me;
    if (move === FOLD) (this.live &= ~me), (this.can &= ~me);
    else if (move === CALL) this.pay(i, this.current - this.bet[i]);
    else {
      this.pay(i, to - this.bet[i]);
      const more = this.bet[i] - this.current, size = this.street < 2 ? this.big : 2 * this.big;
      if (more > 0) {
        this.current = this.bet[i];
        if (this.free ? more >= this.least : more * 2 >= size) {
          this.least = Math.max(this.least, more);
          this.raises++; this.bold = i;
          this.need = this.can & ~me; this.callOnly = 0;
        } else {
          this.callOnly |= this.can & ~me & ~this.need;
          for (let j = 0; j < this.n; j++) if (this.can & ~me & (1 << j) && this.bet[j] < this.current) this.need |= 1 << j;
        }
      }
    }
    this.need &= this.can;
    if (!(this.live & (this.live - 1))) this.turn = -1;
    else if (this.need) this.turn = this.after(i);
    else if (this.street === 3 || !(this.can & (this.can - 1))) this.turn = -1;
    else {
      this.street++; this.heat += this.raises - (this.street === 1 ? 1 : 0);
      this.current = 0; this.raises = 0; this.least = this.big; this.callOnly = 0;
      for (let j = 0; j < this.n; j++) this.bet[j] = 0;
      this.need = this.can;
      this.turn = this.after(this.n - 1);
    }
  }

  /** The pots paid out by these hands: everybody's points after the hand, side pots and all. */
  settle(rank: ArrayLike<number>, out: Float64Array): void {
    for (let i = 0; i < this.n; i++) out[i] = this.stack[i];
    if (!(this.live & (this.live - 1))) { out[31 - Math.clz32(this.live)] += this.pot; return; }
    let paid = 0, winners = 0;
    for (;;) {
      let level = Infinity;
      for (let i = 0; i < this.n; i++) if (this.put[i] > paid && this.put[i] < level) level = this.put[i];
      if (level === Infinity) return;
      let amount = 0, best = -1, set = 0;
      for (let i = 0; i < this.n; i++) {
        amount += Math.max(0, Math.min(this.put[i], level) - paid);
        if (!(this.live & (1 << i)) || this.put[i] < level) continue;
        if (rank[i] > best) (best = rank[i]), (set = 1 << i); else if (rank[i] === best) set |= 1 << i;
      }
      if (set) winners = set; // what only somebody who folded put in goes to the winners before
      let many = 0;
      for (let b = winners; b; b &= b - 1) many++;
      for (let i = 0; i < this.n; i++) if (winners & (1 << i)) out[i] += amount / many;
      paid = level;
    }
  }
}

/** The hand so far, move by move, from what the seat sees: `watch` is called before each of them. Gives the seats in the table's order too. */
export function retell(v: SeatView, t: Table, watch: (i: number, move: number, to: number) => void): number[] {
  const all = v.players, from = all.findIndex((p) => p.seat === v.dealer);
  const order = all.map((_, k) => all[(from + 1 + k) % all.length]).filter((p) => p.dealt), n = order.length;
  const street = v.board.length ? v.board.length - 2 : 0;
  // What everybody put in: their last word on every street, the blinds for those who said nothing.
  let missing = v.pot;
  const put = order.map((p) => {
    let sum = 0, said = false;
    for (let s = 0; s < street; s++) for (let k = v.log.length - 1; k >= 0; k--) if (v.log[k].street === s && v.log[k].seat === p.seat) { sum += v.log[k].to; if (!s) said = true; break; }
    sum += p.bet;
    missing -= sum;
    return { sum, said: said || !street };
  });
  // Only a blind that took a player's last points leaves no word.
  for (const x of put) if (!x.said) { const b = Math.min(missing, v.smallBet); x.sum += b; missing -= b; }
  t.start(order.map((p, i) => p.stack + put[i].sum), v.smallBet, v.free);
  t.kin = 0;
  order.forEach((p, i) => { if (p.character) t.kin |= 1 << i; });
  const at = new Map(order.map((p, i) => [p.seat, i]));
  for (const x of v.log) {
    const i = at.get(x.seat)!, up = x.action === "bet" || x.action === "raise";
    if (t.turn !== i) break; // cannot happen; better a rough picture than none
    const move = x.action === "fold" ? FOLD : up ? t.kind(i, x.to) : CALL;
    watch(i, move, x.to);
    t.move(move, x.to);
  }
  // The view has the last word.
  t.street = street; t.turn = at.get(v.toAct!)!; t.pot = v.pot; t.current = v.currentBet;
  for (let i = 0; i < n; i++) (t.stack[i] = order[i].stack), (t.bet[i] = order[i].bet);
  return order.map((p) => p.seat);
}
