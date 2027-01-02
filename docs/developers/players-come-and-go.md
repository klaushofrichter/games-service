# Players who come and go during a game

![A salon with red damask walls and warm lamps: eight guests of different origins and ages at a roulette table; a man in a cream dinner jacket has got up with a few chips in his hand, a woman in a red dress pulls out an empty chair, and the others play on](https://games.skylar.technology/site/news/casino-come-and-go.webp)

At a real table somebody arrives late, pulls up a chair and plays along. Somebody else gets up, and the game goes on.
On Game Table that is possible, too, but only in a game that says it can take it. This page explains what adding and
removing players during a game means, which games should allow it, and what a game has to do. The exact contract is in
the [developer guide](game-development.md#6-players-and-seats); the example here is
[Casino](../../games/casino/rules.ts), which allows both.

## Three different things

| | What happens | Which games |
| --- | --- | --- |
| **Exchange** | Another player takes over a seat, with its cards, its score and its turn. | Every game. The platform does it. |
| **Add** | Somebody new sits down on a *free* seat and begins with nothing but what the game gives them. | Games with `dynamicPlayers` |
| **Remove** | An AI player gets up. The seat is free, and the game goes on with one player fewer. | Games with `removablePlayers` |

An exchange never changes how many players there are, which is why it works everywhere. Adding and removing do change
it, in the middle of a game, and only the game knows whether it can live with that.

## Why it is the game's decision

Both are off unless the game switches them on, and they are two separate choices. A game may welcome latecomers and
still need everybody to stay, or the other way round.

**A player can't simply be added** when everything was dealt or set up for those who were there at the start: the cards
are in the players' hands, the board has a home for four colours, or the others have been collecting points for an hour.

**A player can't simply be removed** when the game needs them or what they have:

- Their cards are part of the deck. Without them a set can't be completed or a trick can't be won.
- Their pieces are on the board, in somebody's way or protecting something.
- The game needs a certain number of players, such as two sides in chess or four players in two teams.
- It is their turn, or somebody waits for their answer.

In those games the seat is exchanged instead: another person or an AI player plays on with what is there.

Casino is the easy case. Everybody plays against the house, nobody holds anything another player needs, and every spin
is a new start. Whoever sits down gets the starting points and bets at once. Whoever goes takes their chips along.

A few questions help to decide:

1. Does each player play for themselves, or do the others need what they hold?
2. Is there a moment when everything starts anew, such as a round, a spin or a deal?
3. Is it still fair if somebody begins later, with fewer rounds played?
4. Does the game work with every number of players it could end up with?

Four times yes: allow both. If the answer to the third is no, a game may still allow removing. If in doubt, leave both
off; the exchange is always there.

## What the people at the table see

- **Adding.** The board of a game that allows it shows its free seats. A tap opens a window of the platform: somebody at
  the table scans a QR code, a remote player gets an invite, a watcher takes the seat, or an AI player sits down. The
  game goes on meanwhile.
- **Removing.** In the settings, under *Players*, a tap on an AI player's name opens the window for the seat. In a game
  that allows it, *Remove* is the last choice there. The player goes at once.
- **People are never removed by others.** They have *Leave the game* on their phone. Their seat is not free then: it waits, so that
  they can come back. A panel at the seat says that they left the game, as one does when a phone's connection is lost,
  and offers to exchange them for somebody else or an AI player. If several leave, each seat has its panel.

*Remove* only appears while the game would still have a number of players it allows.

## What the game has to do

The platform looks after seats, names, colours, phones, windows and the log. The game does two things for each of the
two: it says so in its manifest, and it answers in its rules.

```json
"players": { "min": 1, "max": 8 },
"dynamicPlayers": true,
"removablePlayers": true
```

### Adding: `onSeatJoined`

Called when somebody has taken a free seat. The game puts them into its state. From Casino, a little shortened:

```ts
onSeatJoined(state, info, ctx) {
  const s = copy(state), p = sitDown(s, info, s.start);   // the starting points, and a picture
  p.done = s.phase !== "bet";                             // the ball is running: they wait for the next round
  if (p.kind === "ai" && !p.done) think(s, p, ctx);       // an AI player begins to think
  s.players = [...s.players, p].sort((a, b) => a.seat - b.seat);
  return { state: s };
}
```

Two points to settle: **what they begin with**, and **from when they play**. Somebody who sits down in the middle of a
round usually waits for the next one.

The board shows where there is room. `info.openSeats` lists the free seats, and `ctx.invite(seat)` opens the window for
one of them:

```js
for (const seat of info.openSeats) drawFreeSeat(seat, () => ctx.invite(seat));
```

### Removing: `onSeatLeft`

Called when an AI player was taken out. The game removes every trace of the seat and goes on. From Casino, a little
shortened:

```ts
onSeatLeft(state, info, ctx) {
  const s = copy(state), others = (list) => list.filter((x) => x.seat !== info.seat);
  ctx.clearTimer(`ai${info.seat}`);                       // it was thinking
  s.players = others(s.players);
  s.bets = others(s.bets);                                // its chips go along
  for (const round of s.log) {                            // the house keeps its count, the seat's results go
    if (round.net[info.seat]) round.gone = (round.gone ?? 0) + round.net[info.seat];
    delete round.net[info.seat];
  }
  if (s.phase === "bet" && ready(s) && !s.closing) roll(s, ctx, events); // the others had waited only for this one
  return { state: s, events };
}
```

What is easily forgotten:

- **Everything kept by seat**: hands, bets, scores of earlier rounds, the order of turns, open questions. Somebody new
  may sit down on the same seat a minute later and must not inherit anything.
- **The turn.** If it was theirs, it is the next player's. If everybody waited for them, the game goes on.
- **Timers** set for the seat.
- **Totals** that included them. Casino's house keeps what it won from a player who has left, or its sum would be wrong.
- **The end.** The ranking and the awards must work with whoever is left.

Without `onSeatLeft` the table doesn't offer *Remove*, whatever the manifest says.

### Testing it

Both are inputs like a move: they are in the game's log and are played back with it. A test needs no table:

```ts
rt.seatJoined({ seat: 5, playerId: "x", name: "Ann", kind: "human", edge: "north" });
rt.seatLeft(1);
```

Try each in every phase of the game, then play it to the end and check that the log replays to the same result.
[Casino's tests](../../tests/casino.test.ts) do that (*people*), and [`tests/open-seats.test.ts`](../../tests/open-seats.test.ts)
checks the platform's side.

## Where it stands

Casino allows both. The decisions behind this are
D-562 (adding) and D-586 (removing) in the [decision records](../decisions.md).
