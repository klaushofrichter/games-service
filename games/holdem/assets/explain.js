// Who won what, and why (D-479): the same words in the board's closer look and on the phones.
import { esc } from "/shared/board-kit.js";

const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "");
/** More than one pot, more than one winner, or points that went back: worth an explanation (D-479). */
export const puzzling = (r) => !!r.pots && (r.pots.length > 1 || r.winners.length > 1 || !!r.back);
/** Pot by pot: who paid what, who could win it, who did and why. `named(seat)`: the player's name as markup. */
export function explained({ pots, back }, named) {
  const paid = (p) => {
    const sums = [...new Set(Object.values(p.paid))].sort((a, b) => b - a);
    return sums.map((n) => { const who = Object.keys(p.paid).map(Number).filter((x) => p.paid[x] === n); return `${n}${who.length > 1 ? " each" : ""} from ${and(who.map((x) => named(x) + (p.can.includes(x) ? "" : " (folded)")))}`; }).join(", ");
  };
  const part = (p, k) => {
    const winners = Object.keys(p.won).map(Number), more = k < pots.length - 1;
    const who = k ? (p.can.length > 1 ? `Only ${and(p.can.map(named))} had put in more than ${pots[k - 1].upTo}, so only they could win it.` : `Of those who had put in more than ${pots[k - 1].upTo}, only ${named(p.can[0])} did not fold.`) : "";
    const cap = more && p.allIn.length ? `${and(p.allIn.map(named))} ${p.allIn.length > 1 ? "were" : "was"} all in with ${p.upTo} and can win no more than that from anybody. What the others bet beyond it is a pot of its own.` : "";
    const won = p.can.length < 2 ? `${named(winners[0])} wins it.` : winners.length > 1 ? `${and(winners.map(named))} share it with equal hands, ${esc(p.says)}: ${and(winners.map((x) => String(p.won[x])))}.` : `${named(winners[0])} wins it with ${esc(p.says)}${p.why ? `: ${esc(p.why)}` : ""}.`;
    return `<section><h3>${pots.length < 2 ? "The pot" : k ? `Side pot${pots.length > 2 ? ` ${k}` : ""}` : "Main pot"}<em>${p.amount}</em></h3><div><p>${paid(p)}.</p>${who || cap ? `<p>${[who, cap].filter(Boolean).join(" ")}</p>` : ""}<p class="who">${won}</p></div></section>`;
  };
  return pots.map(part).join("") + (back ? `<section><h3>Back<em>${back.amount}</em></h3><div><p>${named(back.seat)} had put in ${back.amount} more than anybody else. Nobody matched that, so it was never at stake.</p></div></section>` : "");
}
