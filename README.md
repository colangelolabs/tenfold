# Tenfold

A number puzzle for phones and desktops: swipe tiles together to make ten and clear every number in as few swipes as you can. It has 100 levels, a daily, Flow, an endless mode where the board fills up, and Sweep, an endless mode where one swipe slides the whole board and tens stack up as gold tiles. It installs as an app and plays offline.

## Run it

```
npm ci
npm run dev        # dev server
npm test           # engine, level and progress tests (vitest)
npm run typecheck  # tsc --noEmit
npm run build      # production build into dist/
npm run preview    # serve the production build
npm run levels     # regenerate the shipped levels (see Tuning)
npm run flow:sim   # Flow win rates per round for two simulated players (see Tuning)
npm run sweep:sim  # Sweep gold tiles made by two simulated players (see Tuning)
```

Node 22 or newer is required.

## How to play

**The board.** A level is a fixed board of at most 5 by 5 cells. A cell is empty, a wall, a stone, or holds a tile. A digit tile shows 1 to 9. Walls are gaps in the board, so a board can be an L, a ring or a corridor; in every level the cells that are not walls form one connected region. You win as soon as no number is left: no digit tile and no frozen tile. Stones, wild tiles, doubling tiles and walls may stay.

**Swiping.** Drag a tile toward a neighbouring cell.

- Onto a digit tile: the two add up. A sum of exactly 10 clears both tiles. A smaller sum merges them into the cell you swiped toward, which shows the sum, and your cell empties.
- Toward an empty cell: the tile slides that way until the next cell is a tile, a stone, a wall or the edge. If it stops against a tile, it then swipes onto it as if the two had been side by side: exactly 10 clears them where they meet, a smaller sum merges them into the tile it met. Where that swipe would be refused (a larger sum, a stone, a frozen tile, a wall, the edge) the tile just stays beside what stopped it. A slide counts as one swipe, with or without the contact. This is the `slideMerges` switch in `src/engine/rules.ts`; off, a slide only stops beside what it meets.
- Refused: the tile shakes and no swipe is spent. That happens when the sum would be over 10, the neighbour is a stone, a wall, a frozen tile or off the board, the two tiles do not combine, or the cell you swiped is empty, a stone, a wall or a frozen tile.
- A pair clears when two digit tiles sum to 10, when a wild tile meets a digit tile or another wild tile, or when a doubling tile meets a 5. Every stone beside either tile of a clearing pair breaks, and every frozen tile beside it thaws. A merge or a doubling does neither.
- While you drag, the cell you are heading for shows the result: the sum of a merge, the doubled value, a clear marked on both tiles and on the stones that would break and the frozen tiles that would thaw, a ghost where a slide lands, or a refusal with the sum that was too large. A slide that will join something shows its result where the two meet. Dragging back under the threshold cancels, and letting go commits.

**New tiles.**

- **Stone** (hatched): an obstacle that never moves and takes no swipe. It breaks when a pair clears beside it, and may stay to the end.
- **Frozen tile** (a digit with a frost border and a snowflake): cannot be swiped, nothing merges into it or clears with it, and a slide stops beside it. It thaws into an ordinary tile of its digit when a pair clears orthogonally beside it, the trigger that breaks a stone. It is a number, so it must thaw and clear before you win.
- **Wild tile** (a star): moves and slides like a tile. With any digit tile, swiped either onto the other or by a slide, both clear whatever the digit; with another wild tile both clear. It never merges, and a doubling tile refuses it. It may stay unused.
- **Doubling tile** (×2): moves and slides like a tile. With a digit tile v, swiped either onto the other or by a slide: if 2v is under 10 the cell swiped toward holds one tile of 2v and the doubling tile is used up; if v is 5 both clear; if v is over 5 the swipe is refused. Two doubling tiles refuse each other. It may stay unused.

In a level nothing is random: every legal swipe counts one swipe.

**Par and stars.** Each level shows its par, the fewest swipes that clear every number. Finishing at par or under earns 3 stars, within 2 swipes of par earns 2, and any solve earns 1. The game keeps your fewest swipes for each level.

**Undo, restart and stuck.** Undo takes back one swipe at a time, back to the start, and Restart begins the level again; both are always available. When no run of swipes can clear the numbers left any more, a banner under the board says so and offers Undo or Retry; the board stays playable, and the banner goes once a position that can still be cleared is back. A board the search cannot settle within its limit is never called stuck.

**Hints.** The Hint button (or H) points an arrow at the first swipe of a shortest solution from the current position; the arrow goes away with your next swipe. If the numbers left can no longer be cleared it says so and points you to Undo; if the search cannot settle within its limit it says no hint is available. A solve in which a hint was shown earns at most 2 stars, whatever its swipes. Undo keeps that mark, Restart clears it. Levels 1 to 3 always show their arrow for free and have no Hint button.

**Levels.** Levels 1 to 3 teach a clear, a merge and a slide that clears on contact, with an arrow on the board showing the next swipe of a shortest solution. Plain boards follow to level 15. Then each new tile or cell gets a section of 15 levels: walls from level 16, stones from 31, frozen tiles from 46, wild tiles from 61 and doubling tiles from 76. A mixed finale of levels 91 to 100 combines them. Every section starts again from small boards and rises in difficulty, and the first level of a section carries a one-line hint that explains its new piece. A board with no hint of its own that holds a stone, frozen, wild or doubling tile shows a short legend under it with one rule for each kind present. Later boards of a section may reuse earlier pieces. The first 3 unsolved levels are open to play, so you can skip a hard one; the level select marks each level solved (with its stars), open or locked, and Next goes to the next open level you have not solved.

**Daily.** The Daily button opens the level of the UTC date, the same for everyone; Hint and its star cap work the same there. Once solved it offers Share, which uses the native share sheet and falls back to the clipboard. The button shows your streak, the run of consecutive UTC dates solved (counted up to 1,000 days) ending today, or ending yesterday while today's is unsolved; once today's is solved it shows a countdown to the next daily at UTC midnight. The shared text adds the streak when it is 2 days or more.

**Flow.** The Flow button on the level select starts a run on a 5 by 5 board of digit tiles, about half full, with no walls, stones or special tiles. Swipes follow the rules above exactly. After every swipe that makes no ten (a merge or a slide) one new tile drops into a random empty cell, and a pop marks where it landed; a swipe that makes a ten drops nothing, and a refused swipe changes nothing. Make 15 tens to win round 1; each later round asks 5 more, continues on the same board with the count reset, and drops more high digits and fewer tiles that pair with one already there. A notice says when a round is won and play goes on. The run is lost when no swipe is legal, which means the board is full and no neighbouring pair can merge or clear; the dialog then shows the round reached, the tens made in all and the swipes, with Play again and Levels. There is no par, no stars, no hint, no undo and no clock; Restart (or R) starts a new run, and leaving for the level select abandons the run. The highest round reached is saved and shown on the Flow button and in the run. Each run is drawn from a seed taken from `crypto.getRandomValues`; the engine's runs are deterministic given the seed and the swipes.

**Sweep.** The Sweep button on the level select starts a run on a 5 by 5 board that holds 4 digit tiles. A swipe has a direction only and may start anywhere on the board: every tile slides that way as far as it can. Along each line, from the edge the tiles move toward, a tile merges into the one ahead of it when both are digits and their sum is at most 10 (the tile made shows the sum, and a sum of exactly 10 is a gold 10 tile), or when both are gold and equal (the tile made is double: 10 and 10 make 20, then 40, 80, 160 and on, with no top). A digit and a gold tile never merge, two digits whose sum is over 10 never merge, and a tile made by a merge does not merge again in the same swipe, so `1 1 1 1` swiped left leaves `2 2` and `5 5 10` leaves `10 10`. A swipe that changes nothing is refused: nothing moves, no tile drops, no swipe is counted, and the board shakes. After every swipe that changes the board one new digit drops into a random empty cell, drawn by the `dropWeights` of the `sweep` block. The score is the sum of the values of the tiles the merges make (a ten adds 10, doubling 80 adds 160). The goal is a 160 tile: a notice says when it is first made and play goes on. The run is over when no direction changes the board; the dialog then shows the score, the highest gold tile and the swipes, and either "New best score!" or the saved best, with Play again and Levels. There is no undo, no hint, no par and no clock; Restart (or R) starts a new run, and leaving for the level select abandons the run in progress, which is not saved. The best score and the highest gold tile are saved the moment a swipe raises either, and shown on the Sweep button and in the run. Each gold value has its own shade, from pale gold for 10 through orange and red to purple from 640. Each run is drawn from a seed taken from `crypto.getRandomValues`; the engine's runs (`src/engine/sweep.ts`) are deterministic given the seed and the directions. Sweep reuses the sounds and vibration of the levels: the clear's note and buzz for a swipe that makes a gold tile, climbing with each such swipe in a row, and the win jingle when the 160 tile is first made.

**Feedback.** A clear bursts, plays a note that climbs a step with each clearing swipe in a row and drops back after a swipe that clears nothing (a merge, a doubling, a slide or a refusal), and on a win the earned stars land one by one. Phones that support vibration buzz briefly on a clear and differently on a refused swipe; iOS Safari has no vibration API, so it gets none. Muting sound also silences vibration. Under `prefers-reduced-motion` the burst is dropped and the stars appear at once.

**Controls.**

- Touch and mouse: drag a tile in a direction; the dominant axis picks it.
- Keyboard: arrow keys move the selection, Shift with an arrow swipes the selected tile, H shows a hint and U or Z undoes (levels only), R restarts (in Flow and Sweep, starts a new run), M toggles sound, Escape returns to the level select. In Sweep there is no selection: any arrow key swipes the whole board, and a drag anywhere on the board does the same.

## Tuning

Five kinds of value, each in a module of its own; input and rendering hold none of them.

- **The play rules** (target, board side, digit range, the `slideMerges` switch, star thresholds, the star cap of a hint, how many unsolved levels are open, the search budget): `src/engine/rules.ts`. The generator and the solver read the switch, so after changing it run `npm run levels` to regenerate levels that match.
- **The levels**: `scripts/levels/params.ts` holds the generator parameters (seed, how many levels, the tutorial boards and hints, and the sections: where each starts, which piece it introduces with its hint, and its bands of board sizes, tile mix and par range) and `scripts/levels/difficulty.ts` the difficulty ordering, which sorts each section on its own. `npm run levels` runs the generator, which solves every level with the engine's solver, keeps a board with stones only if taking them off changes its par and a board with wild or doubling tiles only if it cannot be won with all its wild tiles, or all its doubling tiles, taken off, and rewrites `src/levels/levels.ts` and `src/levels/daily-pool.ts`. Those two files are generated, committed and never edited by hand; the same seed reproduces them byte for byte.
- **Flow** (board side, starting tiles, the first goal and its step, and how drops are drawn per round: digit weights and how often a drop is steered to a partner of a tile on the board): the `flow` block of `src/engine/rules.ts`. `npm run flow:sim [runs]` (`scripts/flow/simulate.ts`, 1 to 100000 runs) plays seeded runs with a careless and a greedy player and prints, for each round, the share of the runs that reached it that win it, so a change is judged by the rates. The random stream is `src/engine/rng.ts`, shared with the level generator.
- **Sweep** (board side, starting tiles, the goal tile and the drop weight of each digit): the `sweep` block of `src/engine/rules.ts`. `npm run sweep:sim [runs]` (`scripts/sweep/simulate.ts`, 1 to 100000 runs) plays seeded runs with a careless player (a random direction that changes the board) and a simple one (the direction that scores most, ties toward more empty cells) and prints, for each, the share of the runs that make each gold tile from 10 to 320 (`-` when none does) and the average swipes and score, so a change is judged by those numbers.
- **Presentation** (swipe thresholds, animation time, search slice sizes, star timing, how long a notice stays, vibration patterns, audio including the clear's rising notes): `src/config.ts`.

## Layout

`src/engine/` is the pure game logic (no DOM, no clock, no `Math.random`): a board and a swipe always yield the same result, and a Flow run (`flow.ts`) or a Sweep run (`sweep.ts`) the same run for the same seed and swipes. `src/levels/` holds the generated levels. `src/` also holds the renderer, input, audio, vibration, storage, progress and sharing, `scripts/levels/` the offline level generator and `scripts/flow/` and `scripts/sweep/` the Flow and Sweep simulations, none shipped, and `tests/` the tests.

## Deploy

The site is static and built with relative paths, so it works at a domain root or under `/tenfold/`.

1. In the repository, open Settings, then Pages, and set Source to GitHub Actions (private repositories need a plan that includes Pages).
2. Push to `main`, or run the Pages workflow by hand. It runs typecheck, tests and the build, then publishes `dist/`.

While Pages is off or uses another source, the Pages workflow still builds and tests, skips the upload and deploy steps, and writes a summary saying how to enable it. CI (`ci.yml`) runs the same checks when a pull request is marked ready and on each push after that; a draft runs nothing.

## Offline and install

The production build writes `sw.js`, which precaches the bundle and serves it cache-first, so the game loads without a network after the first visit. Each Pages build gets a new cache name, since the bundle carries its commit, and removes the old one, so docs-only and release merges update players too. A new version activates as soon as it is downloaded and the page reloads itself onto it: at once on the level select, otherwise (in a level, a Flow run or a Sweep run) after a "New version. Tap to update." bar is tapped or the level select is next shown. The page checks for a new version when it returns to view, at most every `updateCheckMs` (`src/config.ts`). The level select shows the version from `version.txt` and the short commit, which is `dev` outside the Pages build. Browsers that support it offer to install the app from the manifest in `public/`; the icons are regenerated with `python3 scripts/make-icons.py`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Apache-2.0, see [LICENSE](LICENSE).
