# Tuning

Where each kind of tuning value lives, so a later round changes it without
touching input or rendering.

- **The play rules' tuning** (target, board side, digit range, the
  `slideMerges` switch, star thresholds, the star cap of a hint, how many
  unsolved levels are open, the search budget) lives in `src/engine/rules.ts`.
  The generator and the solver read the switch, so a change to it is followed by
  `npm run levels`.
- **Flow's tuning** (board side, starting tiles, the first goal and its step,
  the digit weights and the steering of drops per round) is the `flow` block of
  `src/engine/rules.ts`. It is tuned by the rates `npm run flow:sim`
  (`scripts/flow/simulate.ts`) prints for a careless and a greedy player over
  many seeded runs, not by feel. The stream behind Flow, Sweep and
  the generator is `src/engine/rng.ts`.
- **Sweep's tuning** (board side, starting tiles, the goal tile and the drop
  weight of each digit) is the `sweep` block of `src/engine/rules.ts`. It is
  tuned by the shares of runs that make each gold tile, and the average swipes
  and score, that `npm run sweep:sim` (`scripts/sweep/simulate.ts`) prints for a
  careless and a simple player over many seeded runs, not by feel.
- **Level generation** has two modules under `scripts/levels/`: the generator
  parameters (seed, level counts, tutorial boards, hints and the sections) in
  `params.ts`, and the difficulty ordering in `difficulty.ts`. A section is a run
  of levels that starts at a level number, introduces at most one new piece (walls,
  stones, frozen, wild or doubling tiles) with its hint, and holds bands of board
  sizes, tile mixes and par ranges. Each section is sorted by difficulty on its
  own, so the score falls at the first level of every section, which starts again
  from small boards.
- **Presentation tuning** (swipe thresholds, animation time, search slice
  sizes, star timing, how long a notice stays, vibration patterns,
  audio) lives in `src/config.ts`.
- **Input and rendering** (`src/input.ts`, `src/render.ts`, `src/main.ts`) hold
  no rule and no tuning value of the play rules: they ask the engine.
- **The generated level modules** (`src/levels/levels.ts`,
  `src/levels/daily-pool.ts`) are never edited by hand. Regenerate them with
  `npm run levels` and commit the result.
