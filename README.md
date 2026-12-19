# Tenfold

A number puzzle for phones and desktops: swipe tiles together to make ten and clear every number in as few swipes as you can. It has 100 levels, a daily, Flow, an endless mode where the board fills up, and Tumble, where dropped discs merge up to ten. It installs as an app and plays offline.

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
npm run tumble:sim # Tumble win rates per stage for two simulated players (see Tuning)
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

**Tumble.** The Tumble button opens a grid of twelve stages and an Endless button. In the jar, press anywhere to aim the held disc, slide to move it and lift to drop it; a release during the short cooldown after a drop is kept and drops when it ends. Discs fall, bounce, roll off each other's shoulders and settle: a rim mark on each disc turns with it while its number stays upright, a bigger number is bigger and heavier and shoves smaller discs aside, and a hard landing squashes the discs that met for a moment. Two discs of the same number that touch merge into the next number, up to 10, which is born smaller than its parents and swells to its size in a fraction of a second, pushing its neighbours out of the way; a merge within a moment of the last one adds to a chain. A made 10 flashes for half a second, then bursts, clearing the discs within a ring it shows and shoving those just outside. A disc whose top reaches above the dashed line (the one just dropped is exempt until it lands) for two seconds overflows the jar, and so does a drop onto a jar holding 64 discs. The held disc hangs above the jar.

- **Stages.** Each stage has a goal (make a number by a merge, once or up to three times), a fixed number of discs, a jar (some are narrower or start part full) and the numbers it drops, and the discs a stage drops come in the same order on every attempt, so it can be learned and planned. The HUD shows the goal with its progress, the discs left (the held one included) and the next two discs. The stage is won the moment its goal is met; a 10 made as the goal bursts before the dialog shows. It is lost when the jar overflows, or when the last disc has been dropped and the pile has come to rest with no 10 burning and the goal unmet ("Out of discs"); a pile that never quite sleeps counts as at rest once five seconds pass in which no disc has moved more than half a jar unit and no merge or burst has happened, and in any case thirty seconds after the last drop. A win earns one star, two or three by the discs left over (each stage sets its thresholds), shown with the stars landing one by one. Stage 1 is open; winning a stage opens the next, and a won stage can be replayed for more stars. The Tumble button shows the stars won out of the total once any are won.
- **Endless.** The Endless button starts a jar with no goal and no limit on discs, drawn from a fresh seed from `crypto.getRandomValues`. A merge scores by the number made, times its place in a chain, and a burst scores by the discs it clears. The run ends when the jar overflows, and the dialog shows the score, the tens made and the highest number. The best score is saved as it is reached.
- **Saved.** The stars of each stage and the best endless score are in the progress saved in the browser; a save from before Tumble loads with none.

**Feedback.** A clear bursts, plays a note that climbs a step with each clearing swipe in a row and drops back after a swipe that clears nothing (a merge, a doubling, a slide or a refusal), and on a win the earned stars land one by one. Phones that support vibration buzz briefly on a clear and differently on a refused swipe; iOS Safari has no vibration API, so it gets none. Muting sound also silences vibration. Under `prefers-reduced-motion` the burst is dropped and the stars appear at once; Tumble then shows no shake, sparks or landing squash, and its physics are unchanged.

**Controls.**

- Touch and mouse: drag a tile in a direction; the dominant axis picks it.
- Keyboard: arrow keys move the selection, Shift with an arrow swipes the selected tile, H shows a hint and U or Z undoes (levels only), R restarts (in Flow, starts a new run), M toggles sound, Escape returns to the level select.
- Tumble by keyboard: the jar takes focus when a stage or an endless run opens. Left and Right move the held disc (hold to keep moving), Space, Enter or Down drops it (once per press), R restarts the stage or starts a new endless run, Escape goes back to the stage grid and then to the level select. The stage grid is a row of buttons like the level grid.
- Screen reader: the jar is labelled with how to play it by keyboard, and the live region says what is held and next after each drop, a merge and what it made, a chain, a burst, the goal's progress, the discs left at 10, 5 and 3, a disc over the danger line, and the end of the stage with its stars.

## Tuning

Five kinds of value, each in a module of its own; input and rendering hold none of them.

- **The play rules** (target, board side, digit range, the `slideMerges` switch, star thresholds, the star cap of a hint, how many unsolved levels are open, the search budget): `src/engine/rules.ts`. The generator and the solver read the switch, so after changing it run `npm run levels` to regenerate levels that match.
- **The levels**: `scripts/levels/params.ts` holds the generator parameters (seed, how many levels, the tutorial boards and hints, and the sections: where each starts, which piece it introduces with its hint, and its bands of board sizes, tile mix and par range) and `scripts/levels/difficulty.ts` the difficulty ordering, which sorts each section on its own. `npm run levels` runs the generator, which solves every level with the engine's solver, keeps a board with stones only if taking them off changes its par and a board with wild or doubling tiles only if it cannot be won with all its wild tiles, or all its doubling tiles, taken off, and rewrites `src/levels/levels.ts` and `src/levels/daily-pool.ts`. Those two files are generated, committed and never edited by hand; the same seed reproduces them byte for byte.
- **Flow** (board side, starting tiles, the first goal and its step, and how drops are drawn per round: digit weights and how often a drop is steered to a partner of a tile on the board): the `flow` block of `src/engine/rules.ts`. `npm run flow:sim [runs]` (`scripts/flow/simulate.ts`, 1 to 100000 runs) plays seeded runs with a careless and a greedy player and prints, for each round, the share of the runs that reached it that win it, so a change is judged by the rates. The random stream is `src/engine/rng.ts`, shared with the level generator.
- **Tumble's physics and rules** (the jar's size and danger line, gravity, bounce, friction and rolling resistance, the disc sizes, merge and swell, burst, scoring, the endless drops, how many unwon stages are open at once, how long and how little a pile that never sleeps may move before it counts as at rest): the `tumble` block of `src/engine/rules.ts`. **Its stages** (goal, discs, jar width, starting discs, drop numbers and weights, seed, star thresholds) are one table in `src/engine/tumble-stages.ts`. `npm run tumble:sim [runs]` (`scripts/tumble/simulate.ts`, 1 to 1000 attempts per stage, default 24; anything else exits 1) plays each stage with a random player and a simple one that drops onto a matching disc, off by a little either way. Because a stage's seed is fixed the attempts differ only in the player's aim. It prints, for each stage and player, the share won, the median discs used in a win and the share of attempts ending in overflow and in no discs left, with the simple player's median and best-quarter discs left over (the star thresholds are set from those at 200 attempts: two stars at its median but at least 1, three at its best quarter, or one more than the two-star value where those are equal); then a table of endless runs. The same arguments print the same tables.
- **Presentation** (swipe thresholds, animation time, search slice sizes, star timing, how long the Flow round notice stays, Tumble's loop, effects and dialog delays, vibration patterns, audio including the clear's rising notes): `src/config.ts`.

## Layout

`src/engine/` is the pure game logic (no DOM, no clock, no `Math.random`): a board and a swipe always yield the same result, a Flow run (`flow.ts`) the same run for the same seed and swipes, and a Tumble run (`tumble.ts`, with its stages in `tumble-stages.ts`) the same run for the same seed, config and drops at the same steps. `src/levels/` holds the generated levels. `src/` also holds the renderer, Tumble's canvas view, input, audio, vibration, storage, progress and sharing, `scripts/levels/` the offline level generator and `scripts/flow/` and `scripts/tumble/` the simulations, none shipped, and `tests/` the tests.

## Deploy

The site is static and built with relative paths, so it works at a domain root or under `/tenfold/`.

1. In the repository, open Settings, then Pages, and set Source to GitHub Actions (private repositories need a plan that includes Pages).
2. Push to `main`, or run the Pages workflow by hand. It runs typecheck, tests and the build, then publishes `dist/`.

While Pages is off or uses another source, the Pages workflow still builds and tests, skips the upload and deploy steps, and writes a summary saying how to enable it. CI (`ci.yml`) runs the same checks when a pull request is marked ready and on each push after that; a draft runs nothing.

## Offline and install

The production build writes `sw.js`, which precaches the bundle and serves it cache-first, so the game loads without a network after the first visit. Each Pages build gets a new cache name, since the bundle carries its commit, and removes the old one, so docs-only and release merges update players too. A new version activates as soon as it is downloaded and the page reloads itself onto it: at once on the level select or Tumble's stage grid, otherwise (in a level, a Flow run or a Tumble run) after a "New version. Tap to update." bar is tapped or the level select or stage grid is next shown. The page checks for a new version when it returns to view, at most every `updateCheckMs` (`src/config.ts`). The level select shows the version from `version.txt` and the short commit, which is `dev` outside the Pages build. Browsers that support it offer to install the app from the manifest in `public/`; the icons are regenerated with `python3 scripts/make-icons.py`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Apache-2.0, see [LICENSE](LICENSE).
