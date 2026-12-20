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
  many seeded runs, not by feel. The stream behind both Flow and
  the generator is `src/engine/rng.ts`.
- **Level generation** has two modules under `scripts/levels/`: the generator
  parameters (seed, level counts, tutorial boards, hints and the sections) in
  `params.ts`, and the difficulty ordering in `difficulty.ts`. A section is a run
  of levels that starts at a level number, introduces at most one new piece (walls,
  stones, frozen, wild or doubling tiles) with its hint, and holds bands of board
  sizes, tile mixes and par ranges. Each section is sorted by difficulty on its
  own, so the score falls at the first level of every section, which starts again
  from small boards.
- **Tumble's physics and rules** (jar size, danger line, gravity, friction, rolling resistance, disc
  sizes, merge and swell, burst, scoring, the endless drops, the throw's speed limits and preview,
  `openStages`, `openTrickShots`, `restSteps`) live in the `tumble` block of `src/engine/rules.ts`. **Its stages
  and trick shots** (goal, discs, jar width, starting discs, obstacles, drop numbers and weights,
  seed, star thresholds, hint) are two tables in `src/engine/tumble-stages.ts`, so a later round retunes
  the ladders without touching the physics, input or rendering. A trick shot's scripted solution is in
  `scripts/tumble/shots.ts`. After changing any of these, run `npm run tumble:sim` and set each stage's budget
  and star thresholds from the output of `npm run tumble:sim 200 60`, where the thrower plays: two stars at
  its median discs left but at least 1, three at its best quarter, or one more than the two-star value
  where those are equal, neither above the discs the stage's deals let it leave, and two stars one under three where that cap makes them meet (`ruleStars` in `scripts/tumble/simulate.ts` is the rule, `fewestDrops` in `scripts/tumble/stars.ts` the discs the deals let it leave); the simulation marks any stage whose thresholds differ from that rule. From stage 8
  on, a stage's budget is set from the thrower's win rate by budget over 400 attempts: that rate falls from one
  stage to the next, and the budget sits where one disc more or fewer moves it by under 10 points. The
  simple player wins fewer than the thrower on every stage from the third and the random player almost
  never on the last. A trick shot keeps a window of 2 to 15% of the simulation's grid of throws, all nine neighbours of its
  key throw winning, a winning band of at least 12 px of a finger either way of its direction and speed at 360
  px wide, and at most one win in a hundred for each dropper; the simulation prints each. Thread and Needle,
  thrown nearly direct from a corner, and Deflector, thrown direct from the corner at its plate as its first contact, get about twice the banks' window, because 12 px of finger room on a
  nearly direct throw cannot be had in a narrower one.
- **Presentation tuning** (swipe thresholds, animation time, search slice
  sizes, star timing, how long the Flow round notice stays, vibration patterns,
  audio, the pull that makes a full throw and the keyboard's aim steps) lives in `src/config.ts`.
- **Input and rendering** (`src/input.ts`, `src/render.ts`, `src/main.ts`) hold
  no rule and no tuning value of the play rules: they ask the engine.
- **The generated level modules** (`src/levels/levels.ts`,
  `src/levels/daily-pool.ts`) are never edited by hand. Regenerate them with
  `npm run levels` and commit the result.
