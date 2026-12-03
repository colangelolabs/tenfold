/**
 * Prints how far a random and a greedy player get in Cascade, to tune the
 * `cascade` block of `src/engine/rules.ts`. Run it with `npm run cascade:sim
 * [runs]` (default 1000 runs per player, at most 20000); seeds are fixed, so a
 * rerun prints the same table. A development script: never imported by `src/`.
 */
import { argv } from 'node:process';
import { applyTap, canTap, type CascadeState, startCascade } from '../../src/engine/cascade.ts';
import { createRng, type Rng } from '../../src/engine/rng.ts';
import { RULES } from '../../src/engine/rules.ts';

const FIRST_SEED = 1000;
const MAX_RUNS = 20_000;
const MAX_TAPS = 2000;
const FROM = 5;

type Policy = (state: CascadeState, rng: Rng) => { row: number; col: number };

const tappable = (state: CascadeState) => {
  const { rows, cols } = state.board;
  return Array.from({ length: rows * cols }, (_, i) => ({ row: Math.floor(i / cols), col: i % cols })).filter((pos) => canTap(state.board, pos));
};

/** Any tile that can be tapped. */
const random: Policy = (state, rng) => rng.pick(tappable(state));

/** The tap that scores the most now, looking one tap ahead; the first of equals. */
const greedy: Policy = (state) => {
  let best = { row: 0, col: 0 };
  let most = -1;
  for (const pos of tappable(state)) {
    const { gained } = applyTap(state, pos);
    if (gained > most) {
      most = gained;
      best = pos;
    }
  }
  return best;
};

const runs = Number(argv[2] ?? 1000);
if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) throw new Error(`runs must be an integer from 1 to ${MAX_RUNS}`);

const share = (count: number, of: number) => (count === 0 ? '-' : `${Math.round((count / of) * 100)}%`);
const average = (sum: number, of: number) => (sum / of).toFixed(1);

for (const [name, policy] of [['random', random], ['greedy', greedy]] as const) {
  const reached = new Array<number>(RULES.target + 1).fill(0);
  let taps = 0;
  let chained = 0;
  let longest = 0;
  let score = 0;
  let capped = 0;
  for (let i = 0; i < runs; i++) {
    const rng = createRng((FIRST_SEED + i) ^ 0x5bd1e995);
    let state = startCascade(FIRST_SEED + i);
    while (!state.over && state.taps < MAX_TAPS) {
      const step = applyTap(state, policy(state, rng));
      if (step.links >= 2) chained++;
      state = step.state;
    }
    if (!state.over) capped++;
    for (let n = FROM; n <= RULES.target; n++) if (state.highest >= n) reached[n]++;
    taps += state.taps;
    longest += state.longest;
    score += state.score;
  }
  const made = Array.from({ length: RULES.target - FROM + 1 }, (_, i) => `${FROM + i}:${share(reached[FROM + i], runs).padStart(4)}`);
  console.log(
    `${name.padEnd(6)} made ${made.join(' ')} | taps ${average(taps, runs)} | chained ${share(chained, taps)} | longest chain ${average(longest, runs)} | score ${Math.round(score / runs)}${capped > 0 ? ` | ${capped} runs hit ${MAX_TAPS} taps` : ''}`,
  );
}
