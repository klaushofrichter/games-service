// Four in a Row phone UI: shows whose turn it is, who won, scores, and a live miniature of the playing field
// using the exact same chosen board looks (field, discs, table). Playing happens on the table's board.
import { esc, playerColor, remainingMs, useStyles } from "/shared/board-kit.js";
import { discSvg, miniFieldHtml, resolveLooks } from "/games/four-in-a-row/assets/looks.js";

// Remember the latest table looks so the end-of-game result() banner matches the board's materials
let rememberedPrefs = {};

export function result(summary, { seat, color }) {
  useStyles("/games/four-in-a-row/deck.css");
  const h = summary?.highlights ?? {};
  const isDraw = Boolean(h.isDraw);
  const winner = typeof h.winner === "number" ? h.winner : null;
  const winnerName = typeof h.winnerName === "string" ? h.winnerName : "";
  const board = Array.isArray(h.board) ? h.board : null;
  const winCells = Array.isArray(h.winCells) ? h.winCells : null;
  const emblems = h.emblems && typeof h.emblems === "object" ? h.emblems : {};

  let headline = "Match over";
  let sub = "";
  let accent = "#d6a94a";
  if (isDraw) {
    headline = "It’s a draw!";
    sub = "Evenly matched.";
  } else if (winner !== null) {
    accent = color?.(winner) ?? "#ffd23f";
    headline = seat === winner ? "You win!" : `${esc(winnerName)} wins!`;
    sub = seat === winner ? "Nicely played." : "Better luck next game.";
  }

  const colorForSeat = (s) => color?.(s) ?? (s === 0 ? "#f2d24b" : "#5fb7e8");
  const emblemForSeat = (s) => emblems[s] ?? (s === 0 ? "star" : "ring");

  return `<div class="fmd-result-card" style="--accent:${accent}">
    <div class="eyebrow">Final result</div>
    <div class="display fmd-result-title">${headline}</div>
    ${sub ? `<div class="muted fmd-result-sub">${sub}</div>` : ""}
    ${board ? `<div class="fmd-result-board">${miniFieldHtml(board, winCells, colorForSeat, emblemForSeat, rememberedPrefs, "res")}</div>` : ""}
  </div>`;
}

export function mount(root, ctx) {
  useStyles("/games/four-in-a-row/deck.css");

  root.innerHTML = `<div class="fmd-root">
    <div class="card fmd-status-card">
      <div class="fmd-top-row">
        <div class="eyebrow fmd-eyebrow"></div>
        <div class="fmd-game-tag" hidden></div>
      </div>
      <div class="fmd-hero">
        <div class="fmd-disc-badge" aria-hidden="true"></div>
        <div class="fmd-hero-text">
          <div class="display fmd-headline"></div>
          <div class="muted fmd-sub"></div>
        </div>
      </div>
      <div class="fmd-clock" hidden></div>
    </div>

    <div class="card fmd-players-card">
      <div class="eyebrow fmd-sec-title">Players</div>
      <div class="fmd-players"></div>
    </div>

    <div class="card fmd-board-card">
      <div class="fmd-board-head">
        <span class="eyebrow">Playing field</span>
        <span class="muted fmd-board-note">Drop discs on the table</span>
      </div>
      <div class="fmd-board-slot"></div>
    </div>
  </div>`;

  const $ = (sel) => root.querySelector(sel);
  let view = null;
  let info = null;

  const tick = setInterval(() => {
    const clockEl = $(".fmd-clock");
    if (!view || !info || view.over) {
      clockEl.hidden = true;
      return;
    }
    if (view.phase === "playing" && view.myTurn) {
      const ms = remainingMs(info, "turn");
      if (ms !== null) {
        clockEl.hidden = false;
        clockEl.textContent = `${Math.ceil(ms / 1000)} s left — then the table drops for you`;
        return;
      }
    }
    clockEl.hidden = true;
  }, 200);

  return {
    update(v, _events, i) {
      const wasMyTurn = Boolean(view?.myTurn);
      view = v;
      info = i;
      rememberedPrefs = i.prefs ?? {};
      const look = resolveLooks(i.prefs);

      if (v.myTurn && !wasMyTurn) {
        ctx.vibrate?.(60);
      }

      const mySeat = i.seat ?? v.seat;
      const myColor = playerColor(i, mySeat);
      const turnColor = playerColor(i, v.turn);
      const emblemOf = (s) => v.players.find((p) => p.seat === s)?.emblem ?? (s === 0 ? "star" : "ring");

      const statusCard = $(".fmd-status-card");
      const eyebrow = $(".fmd-eyebrow");
      const gameTag = $(".fmd-game-tag");
      const badge = $(".fmd-disc-badge");
      const headline = $(".fmd-headline");
      const sub = $(".fmd-sub");

      if (v.games > 1) {
        gameTag.hidden = false;
        gameTag.textContent = `Game ${v.gameNum} / ${v.games}`;
      } else {
        gameTag.hidden = true;
      }

      statusCard.classList.toggle("my-turn", v.myTurn && !v.over);
      statusCard.classList.toggle("is-over", v.over);

      if (v.over) {
        eyebrow.textContent = "Match over";
        if (v.isDraw) {
          statusCard.style.setProperty("--accent", "var(--brass)");
          badge.innerHTML = `<span class="fmd-draw-sym">4</span>`;
          headline.textContent = "It’s a draw!";
          sub.textContent = v.games > 1 ? `Tied after ${v.games} games.` : "The grid filled with no four in a row.";
        } else if (v.winner === v.seat) {
          statusCard.style.setProperty("--accent", myColor);
          badge.innerHTML = discSvg(myColor, v.myEmblem, look.discs, `dk-w-${look.discs}`);
          headline.innerHTML = `<span style="color:${myColor}">You win!</span>`;
          sub.textContent = v.games > 1 ? "You won the match." : "Four in a row!";
        } else {
          const wCol = playerColor(i, v.winner ?? 0);
          statusCard.style.setProperty("--accent", wCol);
          badge.innerHTML = discSvg(wCol, emblemOf(v.winner), look.discs, `dk-l-${look.discs}`);
          headline.innerHTML = `<span style="color:${wCol}">${esc(v.winnerName)}</span> wins`;
          sub.textContent = v.games > 1 ? `${v.winnerName} won the match.` : `${v.winnerName} lined up four in a row.`;
        }
      } else if (v.phase === "between") {
        eyebrow.textContent = `Game ${v.gameNum} finished`;
        if (v.gameWinner === v.seat) {
          statusCard.style.setProperty("--accent", myColor);
          badge.innerHTML = discSvg(myColor, v.myEmblem, look.discs, `dk-gw-${look.discs}`);
          headline.innerHTML = `<span style="color:${myColor}">You won game ${v.gameNum}!</span>`;
        } else if (v.gameWinner !== null) {
          const gwCol = playerColor(i, v.gameWinner);
          statusCard.style.setProperty("--accent", gwCol);
          badge.innerHTML = discSvg(gwCol, emblemOf(v.gameWinner), look.discs, `dk-gl-${look.discs}`);
          headline.innerHTML = `<span style="color:${gwCol}">${esc(v.gameWinnerName)}</span> won game ${v.gameNum}`;
        } else {
          statusCard.style.setProperty("--accent", "var(--brass)");
          badge.innerHTML = `<span class="fmd-draw-sym">=</span>`;
          headline.textContent = `Game ${v.gameNum} was a draw`;
        }
        sub.textContent = "Next game starting soon — the other player begins.";
      } else if (v.myTurn) {
        eyebrow.textContent = "Your turn";
        statusCard.style.setProperty("--accent", myColor);
        badge.innerHTML = discSvg(myColor, v.myEmblem, look.discs, `dk-my-${look.discs}`);
        headline.innerHTML = `<span style="color:${myColor}">Your move</span>`;
        sub.textContent = "Touch a column on the table and lift to drop.";
      } else {
        eyebrow.textContent = "Waiting";
        statusCard.style.setProperty("--accent", turnColor);
        badge.innerHTML = discSvg(turnColor, emblemOf(v.turn), look.discs, `dk-op-${look.discs}`);
        headline.innerHTML = `<span style="color:${turnColor}">${esc(v.turnName)}</span>’s turn`;
        sub.textContent = `Waiting for ${v.turnName} to drop a disc…`;
      }

      // Players list with matching tactile mini-discs
      $(".fmd-players").innerHTML = v.players
        .map((p) => {
          const col = playerColor(i, p.seat);
          const isMe = p.seat === v.seat;
          const isTurn = !v.over && v.phase === "playing" && v.turn === p.seat;
          return `<div class="fmd-player ${isTurn ? "active" : ""}" style="--pcolor:${col}">
            <span class="fmd-pdisc">${discSvg(col, p.emblem, look.discs, `pl-${p.seat}-${look.discs}`)}</span>
            <span class="fmd-pname">${esc(p.name)}${isMe ? ' <span class="muted">(you)</span>' : ""}</span>
            ${v.games > 1 ? `<span class="fmd-pscore">${p.score}</span>` : `<span class="fmd-psym" style="color:${col}">${p.emblem === "star" ? "✦" : "◎"}</span>`}
          </div>`;
        })
        .join("");

      // Live miniature field matching the exact chosen looks
      $(".fmd-board-note").textContent = v.over ? "Final position" : v.myTurn ? "Drop on the table" : "Live field";
      $(".fmd-board-slot").innerHTML = miniFieldHtml(
        v.board,
        v.winCells,
        (s) => playerColor(i, s),
        emblemOf,
        look,
        `live-${look.field}-${look.discs}`,
      );
    },

    destroy() {
      clearInterval(tick);
    },
  };
}
