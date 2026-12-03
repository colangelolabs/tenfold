/**
 * Prints how far a random and a simple player get in Tumble, to tune the
 * `tumble` block of `src/engine/rules.ts`. Run it with `npm run tumble:sim [runs]`
 * (default 16 runs per player, at most 5000); seeds are fixed, so a rerun prints
 * the same table. A development script: never imported by `src/`.
 */
import { argv } from 'node:process';
import { createRng, type Rng } from '../../src/engine/rng.ts';
import { RULES } from '../../src/engine/rules.ts';
import { canDrop, clampDropX, discRadius, dropDisc, stepTumble, startTumble, topSpeed, type TumbleState } from '../../src/engine/tumble.ts';

const JAR = RULES.tumble;
const FIRST_SEED = 3000;
const MAX_RUNS = 5000;
/** A run that lasts this many drops is counted as it stands. */
const MAX_DROPS = 300;
/** Most steps spent waiting for the pile to calm after a drop. */
const MAX_WAIT = 900;
const STILL_SPEED = 3;
const SAMPLES = 40;

type Dropper = (state: TumbleState, rng: Rng) => number;

/** Anywhere across the jar. */
const random: Dropper = (_state, rng) => rng.next() * JAR.jarWidth;

/** The height of the pile's surface at x (the jar's floor where nothing is). */
function surface(state: TumbleState, x: number): number {
  let top: number = JAR.jarHeight;
  for (const d of state.discs) {
    const dx = Math.abs(x - d.x);
    const r = discRadius(d.n);
    if (dx < r) top = Math.min(top, d.y - Math.sqrt(r * r - dx * dx));
  }
  return top;
}

/** Onto the highest disc of the held number that has nothing over it if there is one, else into the lowest spot. */
const simple: Dropper = (state) => {
  const same = state.discs.filter((d) => d.n === state.held && d.n < RULES.target && surface(state, d.x) >= d.y - discRadius(d.n) - 1.5);
  if (same.length > 0) return same.reduce((best, d) => (d.y < best.y ? d : best)).x;
  let bestX = JAR.jarWidth / 2;
  let lowest = -1;
  for (let i = 0; i < SAMPLES; i++) {
    const x = clampDropX(state.held, ((i + 0.5) / SAMPLES) * JAR.jarWidth);
    const level = surface(state, x);
    if (level > lowest) {
      lowest = level;
      bestX = x;
    }
  }
  return bestX;
};

function play(dropper: Dropper, seed: number): TumbleState {
  const rng = createRng(seed ^ 0x5bd1e995);
  let state = startTumble(seed);
  while (!state.over && state.drops < MAX_DROPS) {
    state = dropDisc(state, dropper(state, rng));
    for (let waited = 0; !state.over && (!canDrop(state) || (topSpeed(state) > STILL_SPEED && waited < MAX_WAIT)); waited++) state = stepTumble(state).state;
  }
  return state;
}

const runs = Number(argv[2] ?? 16);
if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) throw new Error(`runs must be an integer from 1 to ${MAX_RUNS}`);

const share = (hits: number): string => `${Math.round((hits / runs) * 100)}%`.padStart(4);
console.log(`runs per player: ${runs}`);
console.log('player  |  made 5   6   7   8   9  10 | two 10s | chain>=3 | drops  longest chain  tens  score');
for (const [name, dropper] of [['random', random], ['simple', simple]] as const) {
  const ends = Array.from({ length: runs }, (_, i) => play(dropper, FIRST_SEED + i));
  const made = [5, 6, 7, 8, 9, 10].map((n) => share(ends.filter((s) => s.highest >= n).length));
  const sum = (pick: (s: TumbleState) => number): number => ends.reduce((total, s) => total + pick(s), 0) / runs;
  const cells = [
    name.padEnd(7),
    `|  ${made.join(' ')} |`,
    `${share(ends.filter((s) => s.tens >= 2).length)}    |`,
    `${share(ends.filter((s) => s.longestChain >= 3).length)}     |`,
    `${sum((s) => s.drops).toFixed(0).padStart(5)}  ${sum((s) => s.longestChain).toFixed(1).padStart(13)}  ${sum((s) => s.tens).toFixed(1).padStart(4)}  ${sum((s) => s.score).toFixed(0).padStart(5)}`,
  ];
  console.log(cells.join(' '));
}
