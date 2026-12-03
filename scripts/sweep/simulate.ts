/**
 * Prints how far a careless and a simple player get in Sweep, to tune the
 * `sweep` block of `src/engine/rules.ts`: the share of runs that make each gold
 * tile (`-` when none does), the average swipes and the average score. Run it
 * with `npm run sweep:sim [runs]` (default 2000 runs per player, at most
 * 100000); seeds are fixed, so a rerun prints the same table.
 * A development script: never imported by `src/`.
 */
import { argv } from 'node:process';
import { type Dir, EMPTY } from '../../src/engine/board.ts';
import { createRng, type Rng } from '../../src/engine/rng.ts';
import { RULES } from '../../src/engine/rules.ts';
import { applySweepSwipe, legalDirs, startSweep, type SweepState } from '../../src/engine/sweep.ts';

const REPORT_TILES = 6;
const MAX_SWIPES = 20000;
const FIRST_SEED = 1000;
const MAX_RUNS = 100_000;

type Policy = (state: SweepState, rng: Rng) => Dir;

/** Any direction that changes the board. */
const careless: Policy = (state, rng) => rng.pick(legalDirs(state.board));

/** The direction that scores most this swipe, then the one that leaves most cells empty, then any of the rest. */
const simple: Policy = (state, rng) => {
  const options = legalDirs(state.board).map((dir) => {
    const step = applySweepSwipe(state, dir);
    return { dir, gained: step.gained, empty: step.state.board.cells.filter((cell) => cell === EMPTY).length };
  });
  const best = Math.max(...options.map((o) => o.gained * 100 + o.empty));
  return rng.pick(options.filter((o) => o.gained * 100 + o.empty === best)).dir;
};

function play(policy: Policy, seed: number): SweepState {
  const rng = createRng(seed ^ 0x5bd1e995);
  let state = startSweep(seed);
  for (let n = 0; n < MAX_SWIPES && !state.over; n++) state = applySweepSwipe(state, policy(state, rng)).state;
  return state;
}

const runs = Number(argv[2] ?? 2000);
if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) throw new Error(`runs must be an integer from 1 to ${MAX_RUNS}`);

const tiles = Array.from({ length: REPORT_TILES }, (_, i) => RULES.target * 2 ** i);
for (const [name, policy] of [['careless', careless], ['simple', simple]] as const) {
  const made = new Array<number>(REPORT_TILES).fill(0);
  let swipes = 0;
  let score = 0;
  for (let i = 0; i < runs; i++) {
    const end = play(policy, FIRST_SEED + i);
    tiles.forEach((tile, t) => {
      if (end.top >= tile) made[t]++;
    });
    swipes += end.swipes;
    score += end.score;
  }
  const shares = tiles.map((tile, t) => `${tile}:${made[t] === 0 ? '-' : `${((made[t] / runs) * 100).toFixed(1)}%`}`);
  console.log(`${name.padEnd(8)} runs making each tile: ${shares.join(' ')}  avg swipes ${Math.round(swipes / runs)}  avg score ${Math.round(score / runs)}`);
}
