# Desktop backgrounds for a Game Table PC

1920×1080 desktop backgrounds that show the game table, made for the Game Table PC (Klaus,
2026-12-11). Generated with Higgsfield and cropped to Full HD.

| File | Theme |
|---|---|
| `game-table-wood.jpg` | a glowing touchscreen game table in warm wood, cards, dice, pieces and two phones |
| `game-table-cyber.jpg` | a steel-and-chrome table with a holographic board, chess pieces, dice and phones |
| `game-table-steampunk.jpg` | a brass steampunk table with Mexican Train dominoes and its little steam locomotive |
| `game-table-ge150-stage.jpg` | the GE150 Pro on an empty, smoky pub stage: the table shows an effects app, a Strat-style guitar on a stand |
| `game-table-skat-court.jpg` | the Kings, Queens and Jacks of all four suits standing around the card table |
| `game-table-freecell-castle.jpg` | a castle above the clouds, banners in the card styles, the table on the terrace showing FreeCell |
| `game-table-roulette-noir.jpg` | roulette in a smoky 1940s club, black and white, with original period characters |
| `game-table-roulette-velvet.jpg` | roulette in a private salon on the Riviera in the 1960s, in rich colours, just after everybody has left: crimson velvet, brass lamps, coloured chips, and on the table red gloves and a white carnation |
| `game-table-backgammon.jpg` | backgammon seen from the board itself: towering checkers, two big dice and the doubling cube |
| `game-table-chess.jpg` | chess seen from the board: black king and knight square off against the white queen and rook, cold and tense |
| `game-table-copper-pipes.jpg` | Copper Pipes: copper pipes, valves, gauges and a geared crank machine in a dark brick room with steam and an oily floor |
| `game-table-mahjong.jpg` | Mahjong in the manner of a Hokusai woodblock print: Mount Fuji above a lake with fishing boats and cranes, and on a hill a row of banners with the wind and dragon tiles (東 南 西 北 中 發) and the bird of the one of bamboo |
| `game-table-lights-on.jpg` | Lights On: a line worker on a wooden pole joins two cables with a golden spark, a street of the dark old city lights up below, and far behind a stargazer looks at the sky |
| `game-table-lights-on-stargazer.jpg` | Lights On: a stargazer and a cat on a roof under the Milky Way, one lit street in the sleeping city, and a constellation shaped like a lightning bolt |
| `game-table-orbit-burn-broken-moon.jpg` | Orbit Burn, a space race: five worn metal racers in bright colours chase each other towards a shattered moon with a glowing core |
| `game-table-orbit-burn-iron-ring.jpg` | Orbit Burn: a chase through a ring-shaped shipyard in orbit, sparks flying where the orange racer comes close to the steel wall |
| `game-table-orbit-burn-asteroids.jpg` | Orbit Burn: the whole field bursts out of an asteroid belt straight at you, a yellow racer in front |
| `game-table-leeward-islands.jpg` | Leeward: palm islands in the evening light, joined by wooden bridges, with a lighthouse, sailing canoes and bright fish in the shallows |
| `game-table-leeward-shoal.jpg` | Leeward: half under water, a great shoal of orange fish below a wooden bridge that leads from a palm island to the lighthouse |
| `game-table-leeward-living-chart.jpg` | Leeward: an old sea chart on a wooden deck comes alive, tiles of real sea with islands, bridges and a lighthouse, and one tile floats above its empty place |

**Layout:** the subject sits centre-right. The left part, where a desktop's icon column usually is
(about the left 430 px and the top half), and the far right edge are kept dark and empty, so icons
there stay readable (the GE150 and Skat pictures reach into the top-right corner, and in the Orbit Burn asteroid belt a racer flies at the upper left). No text in the pictures, apart from the tile characters on the Mahjong banners.
The Copper Pipes title picture is the exception to both: its board fills the screen, and its title arches over the Boiler.

On Klaus's table PC they live in `~/Pictures/game-table-wallpapers/`. A script there picks one at
random (it finds the pictures anew each time, so adding a file is enough): a user timer runs it once
a night between midnight and 1 AM, and a "New Background" desktop icon runs it on demand. Script,
timer and icon are kept with the cluster's host setup, not in this repository.

The board's screensaver can show them too (Settings › Display › *The screensaver shows* **Pictures**, D-435). A table
runs offline, so the table host carries WebP copies of them, in `apps/table-host/public/board/wallpapers/`: after adding
or changing a picture here, run `scripts/wallpapers-webp.sh` and add its name to `WALLPAPERS` in
`apps/table-host/public/board/saver.js` (`tests/screensaver-pictures.test.ts` checks that the three agree).

The website shows them at [games.skylar.technology/desktop-images](https://games.skylar.technology/desktop-images)
(D-390), from this folder: its pictures and captions come from the table above, so a new picture is a file here and a
row in the table.
