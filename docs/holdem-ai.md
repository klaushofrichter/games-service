# Hold'em: how the AI players think

For players who wonder who they are up against, and for developers who want to change it (D-468). The code is in
`games/holdem/ai/`, the simulations in `scripts/holdem-sim.ts`, `scripts/holdem-learn.ts` and `scripts/holdem-play.ts`.

## In short

- All AI players play as well as they can. There are no levels.
- They see what a person in their seat sees: their two cards, the shared cards, the bets of this hand, everybody's points.
  Never anybody else's cards.
- A character is a small nudge: where two moves are worth about the same, it says which one is taken more often. One character,
  the Detective or Reporter, has no leaning, but counts what each opponent does and plays against that.

## One decision

1. **What may the others hold?** Every pair of cards an opponent may have is weighed by how well it fits all they did in this
   hand. Who raised, then bet, then bet again rarely has nothing. What does not fit stays possible, because nobody is quite the
   usual player. A bet far above the usual size counts as a stronger claim.
2. **What happens next?** For each move (fold; check or call; a bet of half the pot; of the whole pot; everything) the rest of the
   hand is played out many times: hands the others may hold, cards that may come, and everybody going on as a usual player
   would. Position, the price of a call, drawing hands, bluffs that make others fold and the danger of being raised need no
   rules of their own; they all show in what is won or lost at the end. All moves are tried on the same cards. Moves that are clearly worse
   are dropped early, so an easy decision is quick.
3. **Choosing.** Mostly the best move, sometimes one that is nearly as good, so that nobody can read a player who never
   varies. Everything at once is considered only with few points left (fifteen big blinds) or when it is at most
   about twice the pot.

**The last hands.** The most points at the end win, nothing else. In the last nine hands an AI player also weighs its chance to
finish first: far behind it dares more, in the lead less.

### The usual player

Steps 1 and 2 need to know what people usually do. `usual.ts` answers that: how likely somebody folds, calls or raises,
from ten things about the table (price, points behind the bets, how many are left, position, raises so far, …) and how good the hand is. It is a small net of
weights (`learned.ts`), one for each street without and with a bet to answer, for fixed and for free bets. `scripts/holdem-learn.ts` learns it
from games: the AI players play, the usual player learns what they did, and they play again with what it learned. For
people at the table it was learned from simpler players, who are looser and easier to read, as many people are. We have no records of
real people's games, so that part is a guess.

### Counting

The Detective or Reporter compares four public counts of each opponent (`habits` in `rules.ts`) with what is usual at a table of that size: hands joined,
raises before the flop, bets after it, folds to a bet after it. The usual player is then bent that way for this opponent, a
little after a few hands and more later. Other AI players are close to usual already, so for them it takes very many hands to count.

## The eight characters

| Character (`id`) | Leaning |
|---|---|
| Colonel or Headmistress (`colonel`) | Fewer hands, and those with force |
| Tenor or Opera Singer (`singer`) | Bets rather than calls, and likes to put a lot in at once |
| Inventor or Mathematician (`inventor`) | Closest to the best move, varies least |
| Grandfather or Grandmother (`grandmother`) | Calls rather than bets, and waits with very good hands |
| Card Sharp or Adventuress (`sharp`) | Bluffs more |
| Detective or Reporter (`detective`) | None: counts what the others do and plays against it |
| Cook or Baker (`cook`) | Joins more hands, and calls rather than raises |
| Magician or Countess (`countess`) | Varies most, and sometimes hides a good hand |

The numbers are in `characters.ts`. They are added where moves are close, so a character cannot make a clearly bad move good.

## How strong they are

Numbers from the finished version. **Wins** is games won as a share of an even share (100: as many as anybody at the table; at a table of eight that is one
game in eight). **Points** are won or lost per 100 hands, in the bet of the leg (with free bets: big blinds). ± is the 95 % interval. All games have
20 hands, 500 points to start and a first bet of 10, which goes up at the stations.

### The eight against each other

2400 games with fixed bets, 4000 with free ones, eight at the table.

| | Fixed: wins | points | joined / raised | Free: wins | points | joined / raised |
|---|---|---|---|---|---|---|
| Colonel or Headmistress | 85 ± 10 | -7.1 ± 7.0 | 35 % / 29 % | 95 ± 8 | -1.4 ± 6.2 | 23 % / 17 % |
| Tenor or Opera Singer | 104 ± 11 | 1.4 ± 8.1 | 40 % / 34 % | 106 ± 8 | -8.7 ± 6.9 | 27 % / 20 % |
| Inventor or Mathematician | 100 ± 11 | 1.3 ± 7.2 | 36 % / 27 % | 96 ± 8 | 0.6 ± 6.2 | 25 % / 16 % |
| Grandfather or Grandmother | 101 ± 11 | 9.2 ± 7.0 | 34 % / 24 % | 92 ± 8 | 0.4 ± 5.9 | 24 % / 14 % |
| Card Sharp or Adventuress | 96 ± 10 | -7.9 ± 7.9 | 40 % / 31 % | 105 ± 8 | -0.4 ± 6.6 | 27 % / 18 % |
| Detective or Reporter | 104 ± 11 | 1.4 ± 7.2 | 37 % / 27 % | 96 ± 8 | -2.2 ± 6.2 | 25 % / 16 % |
| Cook or Baker | 107 ± 11 | 4.0 ± 7.2 | 39 % / 26 % | 105 ± 8 | 8.2 ± 6.5 | 27 % / 15 % |
| Magician or Countess | 104 ± 11 | -3.0 ± 7.5 | 37 % / 28 % | 106 ± 8 | 3.2 ± 6.4 | 25 % / 16 % |

```sh
node scripts/holdem-sim.ts 2400 fixed 8 201
node scripts/holdem-sim.ts 4000 free 8 201
```

All eight are between 85 and 115. The order among them is mostly luck: other runs of nearly the same version gave other orders (the Detective or Reporter 85 to 105 with
free bets, the Colonel or Headmistress 85 to 105 with fixed ones).

### Against others

Four of ours against four of the others, every game played twice with the same cards and the seats swapped: 80 such pairs with fixed bets, 200 with
free ones. "Before" is the AI of the first night-train version (commit `7b3918c`); its own results against the same simple players are in the
last columns (30 and 80 pairs, so they are rougher).

| Against | Fixed: wins | points | Free: wins | points | Before, fixed: wins | points | Before, free: wins | points |
|---|---|---|---|---|---|---|---|---|
| **The AI before** | 134 ± 15 | 15.5 ± 9.2 | 136 ± 9 | 20.8 ± 8.2 | – | – | – | – |
| The AI until December 2026 (`old`) | 160 ± 12 | 67.0 ± 11.8 | 149 ± 8 | 98.3 ± 13.7 | 123 ± 26 | 47.0 ± 23.1 | 131 ± 14 | 82.3 ± 34.9 |
| Always calls (`caller`) | 156 ± 12 | 76.3 ± 13.7 | 172 ± 6 | 168.0 ± 15.9 | 157 ± 24 | 74.6 ± 32.9 | 174 ± 11 | 184.0 ± 31.7 |
| Raises two times in three (`raiser`) | 153 ± 13 | 60.6 ± 18.5 | 146 ± 9 | 103.4 ± 16.2 | 147 ± 24 | 79.3 ± 33.7 | 131 ± 15 | 77.0 ± 33.5 |
| Only very good hands (`rock`) | 175 ± 10 | 6.8 ± 4.1 | 150 ± 8 | 8.1 ± 4.8 | 158 ± 21 | 7.2 ± 7.7 | 150 ± 13 | 12.8 ± 12.6 |
| Loose, easy to read (`casual`) | 148 ± 13 | 19.7 ± 7.1 | 145 ± 8 | 40.2 ± 8.5 | 143 ± 24 | 21.8 ± 15.5 | 133 ± 15 | 43.3 ± 20.3 |

The clear gain is against the AI before. Against the simple players both do about equally well: they are easy to beat, and most differences in those
rows lie within the intervals. `old`, `casual` and the AI before were also among the teachers of the usual player; `caller`, `raiser` and
`rock` were not.

At smaller tables against the AI before (pairs of games; an even share is still 100):

| Players | Fixed: wins | points | Free: wins | points |
|---|---|---|---|---|
| 2 | 130 ± 6 | 41.9 ± 7.5 | 118 ± 5 | 32.7 ± 12.6 |
| 4 | 126 ± 12 | 14.8 ± 10.8 | 129 ± 8 | 23.0 ± 10.2 |

Four Detectives or Reporters in the same places:

| Against | Fixed: wins | points | Free: wins | points |
|---|---|---|---|---|
| The AI before | 143 ± 14 | 18.8 ± 8.4 | 133 ± 9 | 22.5 ± 8.5 |
| `caller` | 166 ± 10 | 85.4 ± 12.6 | 180 ± 6 | 181.3 ± 13.1 |
| `raiser` | 174 ± 10 | 98.1 ± 15.4 | 158 ± 8 | 114.1 ± 15.6 |
| `rock` | 179 ± 10 | 11.3 ± 4.4 | 155 ± 8 | 12.4 ± 4.6 |
| `casual` | 148 ± 13 | 17.7 ± 7.9 | 144 ± 9 | 34.2 ± 8.7 |

Counting pays against players who are far from usual: clearly against the one who always raises with fixed bets (174 against 153 for all eight mixed),
probably against the one who always calls. Against the loose `casual` players and the AI before there is no measurable difference, and
among the eight themselves the Detective or Reporter is average, because the others hardly differ from the usual player.

```sh
node scripts/holdem-sim.ts 80 fixed 8 102 --against caller                  # and old, raiser, rock, casual; 200 free
node scripts/holdem-sim.ts 80 fixed 8 102 --as detective --against caller
node scripts/holdem-sim.ts 300 fixed 2 103 --against <copy>/agent.ts        # 500 free; 4 players: 100 and 250
node scripts/holdem-sim.ts 30 fixed 8 102 --ours <copy>/agent.ts --against caller   # the AI before; 80 free
```

### Time

A decision takes 3.3 to 3.6 ms on average on the development machine, 95 of 100 less than 6 ms. The slowest of 1.3 million was 47 ms.
The thinking stops after a number of steps, not after a time, so a slower computer takes longer but plays the same.

## What was tried, and what became of it

Measured while building, in smaller runs than the tables above; differences below about ten points of "wins" there may be luck.

| Tried | Result |
|---|---|
| Playing the hand out with a usual player copied from the old AI | Kept as the start only |
| The usual player as a plain weighted sum | Dropped: it could not even say that aces are not folded. The small net fits much better |
| Learning only from the AI players' own games | Dropped: they folded too much against everybody else (with free bets 114 : 86 wins **for** the AI from before). With simpler players among the teachers, the gain against a player who always calls went from about 54 to 217 big blinds per 100 hands |
| Trusting the played-out hands less when few were played | Kept: before, chance decided between close moves and the usual player learned that noise |
| Choosing the best move more strictly at the table than while learning | Kept: 123 ± 18 wins with fixed bets, 103 ± 9 with free ones, against the same player without it |
| Weighing the chance to finish first in the last hands | Kept: 118 ± 14 and 107 ± 8 wins, for about 3 points per 100 hands (that cost is within luck) |
| Reading a huge bet as a stronger claim | Kept: before, they called for 100 big blinds with hands like jack-ten |
| Going all in over a raise with up to six times the pot (50 big blinds over a raise to 3.5) | Dropped, because it looks reckless: 98 ± 8 wins without it, so it costs nothing that could be measured |
| Three times as much thought per decision | Dropped: no difference that could be measured (98 ± 17 and 98 ± 8 for the shorter one) |
| Five more rounds of learning with twice the games | Dropped: 101 ± 15 and 91 ± 7 against the round before. More of the same no longer helps |
| Counting other AI players as quickly as people | Dropped: 92 ± 8 wins among the eight with free bets. They hardly differ, so the counts were mostly chance |

## Changing it

- `node scripts/holdem-sim.ts` prints the tables above; its header lists the options. Copy `games/holdem/ai/` aside before a
  change and measure against the copy with `--kin yes --against <copy>/agent.ts`. (The copy needs `assets/` and `journey.ts` one folder up, as here.)
- After a change in how hands are judged (`agent.ts`, `table.ts`, the inputs in `usual.ts`) the usual player should learn again:
  a few rounds of `play` and `fit` with `scripts/holdem-learn.ts`, each `fit` with the last three rounds' games. Changed inputs need new weights from
  nothing (zeros in `learned.ts`). Always measure the result; a later round is not always better.
  The weights in use come from 22 rounds of 150 to 420 games each, from nothing, with simpler players and
  the AI before (`--with`) at two tables in three.
- Everything is deterministic: chance only comes from the `random` passed in, and the thinking stops after a number of
  steps, not after a time.
