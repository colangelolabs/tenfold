# Tenfold

A number puzzle for phones and desktops: swipe tiles together until every pair makes ten, and clear the board in as few swipes as you can. It has 100 levels and a daily, installs as an app and plays offline.

## Run it

```
npm ci
npm run dev        # dev server
npm test           # engine, level and progress tests (vitest)
npm run typecheck  # tsc --noEmit
npm run build      # production build into dist/
npm run preview    # serve the production build
npm run levels     # regenerate the shipped levels (see Tuning)
```

Node 22 or newer is required.

## How to play

**The board.** A level is a fixed board of at most 5 by 5 cells. Each cell is empty, holds a tile from 1 to 9, or holds a stone. You win when the board is empty: no tiles and no stones.

**Swiping.** Drag a tile toward a neighbouring cell.

- Onto a tile: the two add up. A sum of exactly 10 clears both tiles. A smaller sum merges them into the cell you swiped toward, which shows the sum, and your cell empties.
- Toward an empty cell: the tile slides that way until the next cell is a tile, a stone or the edge. It stops there without merging; merging is another swipe.
- Refused: the tile shakes and no swipe is spent. That happens when the sum would be over 10, the neighbour is a stone, the neighbour is off the board, or the cell you swiped is empty or a stone.
- Stones never move or merge. When a pair clears, every stone beside either tile of the pair breaks.
- While you drag, the cell you are heading for shows the result: the sum of a merge, a clear marked on both tiles and on the stones that would break, a ghost where a slide lands, or a refusal with the sum that was too large. Dragging back under the threshold cancels, and letting go commits.

Nothing is random: every legal swipe counts one swipe.

**Par and stars.** Each level shows its par, the fewest swipes that clear it. Finishing at par or under earns 3 stars, within 2 swipes of par earns 2, and any solve earns 1. The game keeps your fewest swipes for each level.

**Undo, restart and stuck.** Undo takes back one swipe at a time, back to the start, and Restart begins the level again; both are always available. When no run of swipes can clear the board any more, a banner under the board says so and offers Undo or Retry; the board stays playable, and the banner goes once a position that can still be cleared is back. A board the search cannot settle within its limit is never called stuck.

**Hints.** The Hint button (or H) points an arrow at the first swipe of a shortest solution from the current position; the arrow goes away with your next swipe. If the board can no longer be cleared it says so and points you to Undo; if the search cannot settle within its limit it says no hint is available. A solve in which a hint was shown earns at most 2 stars, whatever its swipes. Undo keeps that mark, Restart clears it. Levels 1 to 3 always show their arrow for free and have no Hint button.

**Levels.** Levels 1 to 3 teach a clear, a merge and a slide, with an arrow on the board showing the next swipe of a shortest solution. After that the boards grow from 3 by 3 with few tiles toward 5 by 5, and difficulty rises through level 40. Level 41 introduces stones and starts again from small boards, rising to level 100. The first 3 unsolved levels are open to play, so you can skip a hard one; the level select marks each level solved (with its stars), open or locked, and Next goes to the next open level you have not solved.

**Daily.** The Daily button opens the level of the UTC date, the same for everyone; Hint and its star cap work the same there. Once solved it offers Share, which uses the native share sheet and falls back to the clipboard. The button shows your streak, the run of consecutive UTC dates solved (counted up to 1,000 days) ending today, or ending yesterday while today's is unsolved; once today's is solved it shows a countdown to the next daily at UTC midnight. The shared text adds the streak when it is 2 days or more.

**Feedback.** A clear bursts, plays a note that climbs a step with each clearing swipe in a row and drops back after a swipe that clears nothing (a merge, a slide or a refusal), and on a win the earned stars land one by one. Phones that support vibration buzz briefly on a clear and differently on a refused swipe; iOS Safari has no vibration API, so it gets none. Muting sound also silences vibration. Under `prefers-reduced-motion` the burst is dropped and the stars appear at once.

**Controls.**

- Touch and mouse: drag a tile in a direction; the dominant axis picks it.
- Keyboard: arrow keys move the selection, Shift with an arrow swipes the selected tile, H shows a hint, U or Z undoes, R restarts, M toggles sound, Escape returns to the level select.

## Tuning

Three kinds of value, each in a module of its own; input and rendering hold none of them.

- **The play rules** (target, board side, digit range, star thresholds, the star cap of a hint, how many unsolved levels are open, the search budget): `src/engine/rules.ts`.
- **The levels**: `scripts/levels/params.ts` holds the generator parameters (seed, how many levels, the size and tile bands, the first stone level, the tutorial boards and hints) and `scripts/levels/difficulty.ts` the difficulty ordering. `npm run levels` runs the generator, which solves every level with the engine's solver and rewrites `src/levels/levels.ts` and `src/levels/daily-pool.ts`. Those two files are generated, committed and never edited by hand; the same seed reproduces them byte for byte.
- **Presentation** (swipe thresholds, animation time, search slice sizes, star timing, vibration patterns, audio including the clear's rising notes): `src/config.ts`.

## Layout

`src/engine/` is the pure game logic (no DOM, no clock, no `Math.random`): a board and a swipe always yield the same result. `src/levels/` holds the generated levels. `src/` also holds the renderer, input, audio, vibration, storage, progress and sharing, `scripts/levels/` the offline level generator, which is never shipped, and `tests/` the tests.

## Deploy

The site is static and built with relative paths, so it works at a domain root or under `/tenfold/`.

1. In the repository, open Settings, then Pages, and set Source to GitHub Actions (private repositories need a plan that includes Pages).
2. Push to `main`, or run the Pages workflow by hand. It runs typecheck, tests and the build, then publishes `dist/`.

While Pages is off or uses another source, the Pages workflow still builds and tests, skips the upload and deploy steps, and writes a summary saying how to enable it. CI (`ci.yml`) runs the same checks when a pull request is marked ready and on each push after that; a draft runs nothing.

## Offline and install

The production build writes `sw.js`, which precaches the bundle and serves it cache-first, so the game loads without a network after the first visit. Each change to the app or its public files gets a new cache name and removes the old one. Browsers that support it offer to install the app from the manifest in `public/`; the icons are regenerated with `python3 scripts/make-icons.py`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Apache-2.0, see [LICENSE](LICENSE).
