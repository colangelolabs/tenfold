# Tuning

Where each kind of tuning value lives, so a later round changes it without
touching input or rendering.

- **The play rules' tuning** (target, board side, digit range, star thresholds,
  the star cap of a hint, how many unsolved levels are open, the search
  budget) lives in `src/engine/rules.ts`.
- **Level generation** has two modules under `scripts/levels/`: the generator
  parameters (seed, level counts, size and tile bands, first stone level,
  tutorial boards, hints) in `params.ts`, and the difficulty ordering in
  `difficulty.ts`. The levels without stones and the levels with stones are
  each sorted by difficulty on their own: the score falls at the first stone
  level, which starts again from small boards.
- **Presentation tuning** (swipe thresholds, animation time, search slice
  sizes, star timing, vibration patterns, audio) lives in `src/config.ts`.
- **Input and rendering** (`src/input.ts`, `src/render.ts`, `src/main.ts`) hold
  no rule and no tuning value of the play rules: they ask the engine.
- **The generated level modules** (`src/levels/levels.ts`,
  `src/levels/daily-pool.ts`) are never edited by hand. Regenerate them with
  `npm run levels` and commit the result.
