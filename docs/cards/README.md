# The card library

Playing cards for all games of Game Table: 10 designs, each with 52 cards and jokers, and backs to go with them. A game says how
many cards it plays with and which designs it offers; it may leave out cards, put another picture on one, or add its own.
How: [Playing cards](../developers/game-development.md#playing-cards) in the developer guide. The code is
[`apps/table-host/public/shared/cards.js`](../../apps/table-host/public/shared/cards.js) (D-469).

## Designs

| Design | Name in the code | |
|---|---|---|
| [Classic](classic.md) | `classic` | Ivory, with painted kings, queens and pages. |
| [Modern](modern.md) | `modern` | Very large signs, and a color of its own for each suit. |
| [Travel posters](travel.md) | `travel` | Every suit another journey: the lake, the desert, the tulip fields, the sea. |
| [Night sky](sky.md) | `sky` | Constellations on a dark sky. |
| [English pattern](english.md) | `english` | The kings, queens and jacks most of the world plays with. |
| [Berlin pattern](berlin.md) | `berlin` | The German cards: Bube, Dame and König, marked B, D, K. |
| [Mosaic](mosaic.md) | `mosaic` | Green and gold, with tiled court cards. |
| [Botanical](botanical.md) | `botanical` | A flower for every rank. |
| [Linea](linea.md) | `linea` | Line drawings in each suit's colour. |
| [Speakeasy](speakeasy.md) | `speakeasy` | Sketches from the twenties on old paper. |

One row for each, in this order: ace of spades, king of hearts, queen of clubs, jack of diamonds, ten of spades, joker.

![Six cards of every design](overview.webp)

## Backs

- **Plain** (`plain`): One quiet colour that goes with the cards.
- **Blue lattice** (`lattice`): A blue ornamental lattice.
- **Skylar Technology** (`skylar`): An ornament round the Skylar Technology S mark.

![The backs](backs.webp)

The plain back has a colour for each design:

![The plain back in the colours of all designs](plain-backs.webp)

## Where the pictures come from

See [the note beside them](../../apps/table-host/public/shared/cards/README.md).

<sub>Written by `scripts/card-pages.py`. Run it again after a change of the library's looks.</sub>
