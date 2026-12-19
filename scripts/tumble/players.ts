/**
 * The simulated players of Tumble, shared by `simulate.ts` and its tuning runs.
 * A development script: never imported by `src/`.
 */
import { createRng, type Rng } from '../../src/engine/rng.ts';
import { RULES } from '../../src/engine/rules.ts';
import { canDrop, clampDropX, discRadius, dropDisc, stepTumble, topSpeed, type TumbleState } from '../../src/engine/tumble.ts';

/** Most steps spent waiting for the pile to calm after a drop. */
const MAX_WAIT = 900;
/** Most steps a stage run may take after its last disc before it counts as stalled. */
const MAX_FINISH = 6000;
const STILL_SPEED = 3;
const SAMPLES = 40;

export type Dropper = (state: TumbleState, rng: Rng) => number;

/** Anywhere across the jar. */
export const random: Dropper = (state, rng) => rng.next() * state.config.jarWidth;

/** The height of the pile's surface at x (the jar's floor where nothing is). */
function surface(state: TumbleState, x: number): number {
  let top: number = RULES.tumble.jarHeight;
  for (const d of state.discs) {
    const dx = Math.abs(x - d.x);
    const r = discRadius(d.n);
    if (dx < r) top = Math.min(top, d.y - Math.sqrt(r * r - dx * dx));
  }
  return top;
}

/** Onto the highest disc of the held number that has nothing over it if there is one, else into the lowest spot, off by up to `jitter` jar units either way. */
export const simple =
  (jitter = 0): Dropper =>
  (state, rng) => {
    const { jarWidth } = state.config;
    const same = state.discs.filter((d) => d.n === state.held && d.n < RULES.target && surface(state, d.x) >= d.y - discRadius(d.n) - 1.5);
    let aim = jarWidth / 2;
    if (same.length > 0) {
      aim = same.reduce((best, d) => (d.y < best.y ? d : best)).x;
    } else {
      let lowest = -1;
      for (let i = 0; i < SAMPLES; i++) {
        const x = clampDropX(jarWidth, state.held, ((i + 0.5) / SAMPLES) * jarWidth);
        const level = surface(state, x);
        if (level > lowest) {
          lowest = level;
          aim = x;
        }
      }
    }
    return aim + (rng.next() - 0.5) * 2 * jitter;
  };

/** Plays a run to its end, or until it has dropped `maxDrops` discs in an endless jar; `stalled` is true when a stage run never came to a verdict. */
export function play(start: TumbleState, dropper: Dropper, seed: number, maxDrops = Infinity): { readonly state: TumbleState; readonly stalled: boolean } {
  const rng = createRng(seed ^ 0x5bd1e995);
  let state = start;
  let finishing = 0;
  while (state.status === 'playing' && state.drops < maxDrops) {
    if (canDrop(state)) state = dropDisc(state, dropper(state, rng));
    for (let waited = 0; state.status === 'playing' && (!canDrop(state) || (topSpeed(state) > STILL_SPEED && waited < MAX_WAIT)); waited++) {
      state = stepTumble(state).state;
      if (state.config.budget !== null && state.drops >= state.config.budget && ++finishing > MAX_FINISH) return { state, stalled: true };
    }
  }
  return { state, stalled: false };
}
