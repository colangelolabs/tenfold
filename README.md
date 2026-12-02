# Tenfold

A number puzzle for phones and desktops. Swipe tiles together, push past ten, and chain the carries: each extra wave of a chain doubles what it scores. Two modes share one board, one swipe budget and one score. It installs as an app and plays offline.

## Run it

```
npm ci
npm run dev        # dev server
npm run lint       # biome ci .
npm test           # engine unit tests (vitest)
npm run typecheck  # tsc --noEmit
npm run build      # production build into dist/
npm run preview    # serve the production build
```

Node 22 or newer is required. `npm run lint` runs Biome, and CI runs lint, typecheck, tests and the build.

## How to play

You start with 30 swipes on a 5x5 board. A valid swipe costs one swipe; every pop (Carry) or cleared run (Split) refunds one. The run ends when swipes reach 0 after the board has settled, or in Split when no tile can be split.

**Carry.** Swipe a tile onto an orthogonal neighbour and the neighbour becomes the sum. The source cell empties, the tiles above it fall and a new digit 1 to 9 drops in at the top of the column. Then every tile of 10 or more carries: it keeps its ones digit and adds 1 to each neighbour. Any tile left at exactly 0 pops and refills from the top. Carries and pops repeat in waves until nothing is 10 or more.

**Split.** Tiles are 1 to 99 and the target sits above the board. Swipe a two-digit tile that is not a multiple of 10: it keeps its tens digit and the ones digit is pushed into the next cell in that direction, shifting the rest of the line along (the tile pushed off the edge is lost). On an edge tile swiped outward the ones digit is simply lost. Every straight run of two or more adjacent tiles that sums to the target then clears, overlapping runs together, and columns fall and refill. The target starts at 10 and rises by 5 every 250 points, up to 150.

**Scoring.** Within one swipe, wave k is worth 2^(k-1) times the base score. Carry: 1 point per carrying tile and 10 per pop. Split: target x run length per cleared run. The longest chain counts toward the shared result.

**Hints.** A glowing tile has some swipe that pops (Carry) or clears (Split). The Next chip shows the value the next spawn will take.

**Controls.**

- Touch and mouse: drag a tile in a direction; the dominant axis picks it.
- Keyboard: arrow keys move the selection, Shift with an arrow swipes the selected tile, M toggles sound, Escape returns to the menu.

**Daily and Free play.** Daily gives everyone the same sequence for a given mode and UTC date and offers a Share button on the end screen (the native share sheet, else the clipboard). Free play uses a random seed. The best score is kept in the browser per mode and seed.

## Tuning

Every tuning value lives in `src/config.ts`: board size, starting swipes, refunds, digit and value ranges, the target curve (`targetFor`), scoring constants, swipe thresholds, the wave cap, animation timing and the tone pitch.

## Layout

`src/engine/` is the pure game logic (no DOM, no clock, no `Math.random`); callers pass seeds, and a state plus a swipe always yields the same result. `src/` holds the renderer, input, audio, storage and sharing. `tests/` covers the engine.

## Deploy

The site is static and built with relative paths, so it works at a domain root or under `/tenfold/`.

1. In the repository, open Settings, then Pages, and set Source to GitHub Actions (private repositories need a plan that includes Pages).
2. Push to `main`, or run the Pages workflow by hand. It runs typecheck, tests and the build, then publishes `dist/`.

While Pages is off or uses another source, the Pages workflow still builds and tests, skips the upload and deploy steps, and writes a summary saying how to enable it. CI (`ci.yml`) runs lint and the same checks on every pull request marked ready.

## Offline and install

The production build writes `sw.js`, which precaches the bundle and serves it cache-first, so the game loads without a network after the first visit. Each change to the app or its public files gets a new cache name and removes the old one. Browsers that support it offer to install the app from the manifest in `public/`; the icons are regenerated with `python3 scripts/make-icons.py`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Apache-2.0, see [LICENSE](LICENSE).
