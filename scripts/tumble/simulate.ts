/**
 * Prints how far a random and a simple player get in Tumble, to tune the
 * stages in `src/engine/tumble-stages.ts` and the `tumble` block of
 * `src/engine/rules.ts`. Run it with `npm run tumble:sim [runs]`: runs is the
 * number of attempts per stage for each player (an integer from 1 to
 * `MAX_RUNS`, default `DEFAULT_RUNS`; anything else exits 1). A stage's seed is
 * fixed, so the attempts differ only in the player's own seeded aim, and a rerun
 * prints the same tables. A development script: never imported by `src/`.
 */
import { argv, exit } from 'node:process';
import { STAGES, stageConfig } from '../../src/engine/tumble-stages.ts';
import { startTumble, type TumbleState } from '../../src/engine/tumble.ts';
import { type Dropper, play, random, simple } from './players.ts';

const DEFAULT_RUNS = 24;
const MAX_RUNS = 1000;
/** The endless table plays at most this many runs per player: its runs are long. */
const ENDLESS_RUNS = 8;
const ENDLESS_FIRST_SEED = 3000;
/** An endless run that lasts this many drops is counted as it stands. */
const ENDLESS_DROPS = 300;
/** How far, in jar units, the simple player's aim strays on a stage. */
const AIM_JITTER = 3;

const text = argv[2] ?? String(DEFAULT_RUNS);
const runs = /^[1-9]\d*$/.test(text) ? Number(text) : 0;
if (runs < 1 || runs > MAX_RUNS) {
  console.error(`runs must be an integer from 1 to ${MAX_RUNS}`);
  exit(1);
}

const percent = (hits: number, of: number): string => `${Math.round((hits / of) * 100)}%`.padStart(4);
const median = (values: readonly number[]): number | undefined => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const quarter = (values: readonly number[]): number | undefined => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * 0.75))];
const cell = (value: number | undefined): string => (value === undefined ? '-' : String(value)).padStart(4);

const players: readonly (readonly [string, Dropper])[] = [
  ['random', random],
  ['simple', simple(AIM_JITTER)],
];

console.log(`attempts per stage and player: ${runs}`);
console.log('stage goal       discs | random: won used  over   out | simple: won used  over   out | simple discs left: median best quarter');
for (const stage of STAGES) {
  const cells: string[] = [];
  let left: number[] = [];
  for (const [name, dropper] of players) {
    const ends = Array.from({ length: runs }, (_, k) => play(startTumble(stage.seed, stageConfig(stage)), dropper, stage.number * 1009 + k * 7919).state);
    const won = ends.filter((s) => s.status === 'won');
    cells.push(
      `${percent(won.length, runs)} ${cell(median(won.map((s) => s.drops)))} ${percent(ends.filter((s) => s.status === 'overflow').length, runs)} ${percent(ends.filter((s) => s.status === 'out-of-discs').length, runs)}`,
    );
    if (name === 'simple') left = won.map((s) => stage.budget - s.drops);
  }
  const goal = `make ${stage.goal.n}${stage.goal.count > 1 ? ` x${stage.goal.count}` : ''}`;
  console.log(`${String(stage.number).padStart(5)} ${goal.padEnd(10)} ${String(stage.budget).padStart(5)} |       ${cells[0]} |       ${cells[1]} |                  ${cell(median(left))} ${cell(quarter(left))}`);
}

const endlessRuns = Math.min(runs, ENDLESS_RUNS);
console.log(`\nendless jar, ${endlessRuns} runs per player`);
console.log('player  |  made 5   6   7   8   9  10 | two 10s | chain>=3 | drops  longest chain  tens  score');
for (const [name, dropper] of [['random', random], ['simple', simple()]] as const) {
  const ends: TumbleState[] = Array.from({ length: endlessRuns }, (_, i) => play(startTumble(ENDLESS_FIRST_SEED + i), dropper, ENDLESS_FIRST_SEED + i, ENDLESS_DROPS).state);
  const made = [5, 6, 7, 8, 9, 10].map((n) => percent(ends.filter((s) => s.highest >= n).length, endlessRuns));
  const sum = (pick: (s: TumbleState) => number): number => ends.reduce((total, s) => total + pick(s), 0) / endlessRuns;
  console.log(
    [
      name.padEnd(7),
      `|  ${made.join(' ')} |`,
      `${percent(ends.filter((s) => s.tens >= 2).length, endlessRuns)}    |`,
      `${percent(ends.filter((s) => s.longestChain >= 3).length, endlessRuns)}     |`,
      `${sum((s) => s.drops).toFixed(0).padStart(5)}  ${sum((s) => s.longestChain).toFixed(1).padStart(13)}  ${sum((s) => s.tens).toFixed(1).padStart(4)}  ${sum((s) => s.score).toFixed(0).padStart(5)}`,
    ].join(' '),
  );
}
