/**
 * Prints how far a pairs-only and a best-ten player get in Link, to tune the
 * `link` block of `src/engine/rules.ts`. Run it with `npm run link:sim [runs]`
 * (default 300 runs per player, at most 5000); seeds are fixed, so a rerun
 * prints the same table. A development script: never imported by `src/`.
 */
import { argv } from 'node:process';
import type { Pos } from '../../src/engine/board.ts';
import { applyLinkPath, type LinkState, posesOf, searchTens, startLink } from '../../src/engine/link.ts';
import { createRng, type Rng } from '../../src/engine/rng.ts';

const MAX_ROUND = 12;
const REPORT_ROUNDS = 8;
const MAX_MOVES = 2000;
const FIRST_SEED = 1000;
const MAX_RUNS = 5000;

type Policy = (state: LinkState, rng: Rng) => readonly Pos[];

/** Any ten of two tiles; with none on the board the player is stuck and the run ends. */
const pairsOnly: Policy = (state, rng) => {
  const pairs: (readonly number[])[] = [];
  searchTens(state.board, (path) => void pairs.push(path.slice()), 2);
  return pairs.length > 0 ? posesOf(state.board, rng.pick(pairs)) : [];
};

/** The ten with the most tiles, which scores the most. */
const bestTen: Policy = (state) => {
  let best: readonly number[] = [];
  searchTens(state.board, (path) => {
    if (path.length > best.length) best = path.slice();
  });
  return posesOf(state.board, best);
};

function play(policy: Policy, seed: number): { state: LinkState; tens: number; tiles: number } {
  const rng = createRng(seed ^ 0x5bd1e995);
  let state = startLink(seed);
  let tens = 0;
  let tiles = 0;
  for (let n = 0; n < MAX_MOVES && !state.over && state.round <= MAX_ROUND; n++) {
    const path = policy(state, rng);
    const step = applyLinkPath(state, path);
    if (!step.played) break;
    state = step.state;
    tens++;
    tiles += path.length;
  }
  return { state, tens, tiles };
}

const runs = Number(argv[2] ?? 300);
if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) throw new Error(`runs must be an integer from 1 to ${MAX_RUNS}`);

for (const [name, policy] of [['pairs', pairsOnly], ['best', bestTen]] as const) {
  const reached = new Array<number>(MAX_ROUND + 2).fill(0);
  let [tens, tiles, score] = [0, 0, 0];
  for (let i = 0; i < runs; i++) {
    const end = play(policy, FIRST_SEED + i);
    for (let r = 1; r <= Math.min(end.state.round, MAX_ROUND + 1); r++) reached[r]++;
    tens += end.tens;
    tiles += end.tiles;
    score += end.state.score;
  }
  const won = Array.from({ length: REPORT_ROUNDS }, (_, i) => {
    const r = i + 1;
    return reached[r] === 0 ? `r${r}:-` : `r${r}:${Math.round((reached[r + 1] / reached[r]) * 100)}%`;
  });
  const past6 = Math.round((reached[7] / runs) * 100);
  console.log(
    `${name.padEnd(5)} rounds won, of the runs that reached them: ${won.join(' ')}  past round 6: ${past6}%  tiles per ten ${(tiles / Math.max(1, tens)).toFixed(2)}  avg score ${Math.round(score / runs)}`,
  );
}
