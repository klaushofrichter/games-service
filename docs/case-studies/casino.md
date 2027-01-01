# Case study: Casino, a new game in one day

On 31 December 2026 [Casino](https://games.skylar.technology/games/casino) went from "let's rethink Roulette" to a game
on every table, with its page, a film and a news article. Klaus asked for it, played it and commented; Claude, an AI,
wrote it. This page says how the day went, how long it took, and what made it quick.

![Casino, a new game in one day: a timeline from 8 AM to 8 PM and the working time of each part](casino-timeline.webp)

## How long it took

Claude's working time, without waiting for answers or for the automatic tests:

| Phase | Part | When (US Central) | Working time | |
| --- | --- | --- | ---: | --- |
| First version out | From the first pictures to the first saved version | 8:30 to 9:05 AM | 35 min | from the saved times |
| Refinement and iterations | Comments and new versions | 9:05 AM to 2:00 PM | 2 to 3½ h | estimated |
| | The last round of comments | 4:25 to 5:10 PM | 15 min | measured |
| Collateral and release | A desktop picture | 2:05 PM | 6 min | measured |
| | The game's page, with its pictures | 5:10 PM | 15 min | measured |
| | The one-minute video, with filming and rendering | 5:40 to 6:20 PM | 25 min | measured |
| | Release, news article, the old Roulette's move | 6:20 to 7:15 PM | 15 min | measured |
| **Together** | | | **about 4 to 5 h** | |

Milestones: ready to try at the table, as a test game, at 2:14 PM; on every table at 6:09 PM; the video ready at 6:19 PM.

### How good these numbers are

- *Measured* times come from the session's record, which goes back to 1:35 PM.
- Before that only the times of saved versions and of generated pictures are left. They don't tell work from waiting for
  an answer, so the refinement is an estimate. Its upper end leaves out one long pause, from 11:35 AM to 12:55 PM.
- The talk before 8:30 AM and a playable sketch, from which the first decisions were made, have no recorded time and are
  not counted. Klaus's own time for playing and commenting isn't either.
- The automatic tests took about half an hour for each of the larger changes. They ran by themselves, mostly while
  something else was being done.
- The [decision records](../decisions.md) (D-562 to D-572) say what was decided, and carry the day, not the hour.

## What happened

**The request.** "The current game is boring and old compared to what we have now … a complete rethink." The new game was
to stand beside the old one first, so nothing was lost if it failed.

**The first version** (1,300 lines of code, rules and styles; ten tests) had both looks, the ball's run by physics, all
bets of a European table, thirty-two portraits and eight AI characters. Chips already lying on the cloth could not be
touched, so that nobody could move another player's bet.

**Thirteen minutes later** that rule was gone: chips move freely on the board, by several hands at once, and the owner's
phone says yes to it. It came from a comment on a version that could be played.

**The refinement** added 24 saved versions in the same day. Some of what Klaus's comments changed:

- the cloth as large as the table allows, and numbers for people on both sides;
- music and the sounds of the room, then slower and quieter;
- what every spin brought, while the cloth looks back at it;
- the ball as the clock for the last bets, as at a real table, in place of a countdown;
- one chip for each player on a field. Piles of real chips, and small tags with their sum, were tried and given up as
  "too complicated";
- the winner, everybody's points in one graph, and, just for fun, a wheel that a hand can push;
- one *Spin* that means the same on the board and on the phone.

By 2 PM the game had 2,300 lines. Today it has 25 automatic tests of its own, several of them playing many games or
spins, and a browser check that plays whole evenings in both looks.

**The collateral** used the game itself: the page's pictures and the film are recordings of real evenings on a real
table, made by scripts that can run again after a change. Only for the film were the first two numbers set.

## What made it quick

- **The platform was there.** Lobby, seats, phones, joining, AI turns, logs and replay come with Game Table; the game is
  only the game ([developer guide](../developers/game-development.md)). Starting without it would take far longer.
- **A playable version first, then comments.** Most decisions were made by trying something, not by describing it.
- **Short rounds.** Nearly half of the versions came within ten minutes of the one before.
- **Small comments were enough.** "I still think it's too fast in the beginning", said of the ball, led to a change without
  a specification.
- **A flag for tests.** As a test game Casino was on Klaus's table for the touch and the big screen before anybody else
  saw it.
- **Decisions written down at once,** with Klaus's words, in the same change as the code. They are why this page could be
  written afterwards.
- **Automatic checks for every version,** so that a late change could not quietly break an earlier one.

## What it cost besides time

About 250 Higgsfield credits for portraits, the two rooms, six pieces of music and the pieces that were not used, sounds,
and the narrator's voice.

---

The picture is drawn by [casino-timeline.mjs](casino-timeline.mjs).
