/**
 * Prints how far a careless and a greedy player get in Flow, to tune the `flow`
 * block of `src/engine/rules.ts`. Run it with `npm run flow:sim [runs]` (default
 * 2000 runs per player, at most 100000); seeds are fixed, so a rerun prints the same table.
 * A development script: never imported by `src/`.
 */
import { argv } from 'node:process';
import { isDigit } from '../../src/engine/board.ts';
import { applyFlowSwipe, type FlowState, legalSwipes, type LegalSwipe, startFlow } from '../../src/engine/flow.ts';
import { createRng, type Rng } from '../../src/engine/rng.ts';
import { RULES } from '../../src/engine/rules.ts';

const MAX_ROUND = 12;
const REPORT_ROUNDS = 8;
const MAX_SWIPES = 20000;
const FIRST_SEED = 1000;
const MAX_RUNS = 100_000;

type Policy = (state: FlowState, rng: Rng) => LegalSwipe;

/** Any legal swipe. */
const careless: Policy = (state, rng) => rng.pick(legalSwipes(state.board));

/** A ten if there is one, else a merge that sets up a ten, else any merge, else anything. */
const greedy: Policy = (state, rng) => {
  const moves = legalSwipes(state.board);
  const tens = moves.filter((m) => m.outcome.kind === 'clear');
  if (tens.length > 0) return rng.pick(tens);
  const merges = moves.filter((m) => m.outcome.kind === 'merge');
  const setups = merges.filter(({ outcome }) => {
    if (outcome.kind !== 'merge') return false;
    const { cols } = state.board;
    const to = outcome.to.row * cols + outcome.to.col;
    return state.board.cells.some((cell, i) => i !== to && i !== outcome.from.row * cols + outcome.from.col && isDigit(cell) && cell + outcome.sum === RULES.target);
  });
  if (setups.length > 0) return rng.pick(setups);
  return rng.pick(merges.length > 0 ? merges : moves);
};

function play(policy: Policy, seed: number): FlowState {
  const rng = createRng(seed ^ 0x5bd1e995);
  let state = startFlow(seed);
  for (let n = 0; n < MAX_SWIPES && !state.over && state.round <= MAX_ROUND; n++) {
    const { row, col, dir } = policy(state, rng);
    state = applyFlowSwipe(state, row, col, dir).state;
  }
  return state;
}

const runs = Number(argv[2] ?? 2000);
if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) throw new Error(`runs must be an integer from 1 to ${MAX_RUNS}`);

for (const [name, policy] of [['careless', careless], ['greedy', greedy]] as const) {
  const reached = new Array<number>(MAX_ROUND + 2).fill(0);
  let swipes = 0;
  for (let i = 0; i < runs; i++) {
    const end = play(policy, FIRST_SEED + i);
    for (let r = 1; r <= Math.min(end.round, MAX_ROUND + 1); r++) reached[r]++;
    swipes += end.swipes;
  }
  const won = Array.from({ length: REPORT_ROUNDS }, (_, i) => {
    const r = i + 1;
    return reached[r] === 0 ? `r${r}:-` : `r${r}:${Math.round((reached[r + 1] / reached[r]) * 100)}%`;
  });
  console.log(`${name.padEnd(8)} rounds won, of the runs that reached them: ${won.join(' ')}  avg swipes ${Math.round(swipes / runs)}`);
}
