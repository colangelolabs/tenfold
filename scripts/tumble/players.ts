/**
 * The simulated players of Tumble, shared by `simulate.ts` and its tuning runs.
 * A development script: never imported by `src/`.
 */
import { createRng, type Rng } from '../../src/engine/rng.ts';
import { RULES } from '../../src/engine/rules.ts';
import { canDrop, clampDropX, type Disc, dropDisc, stepTumble, throwDisc, topSpeed, type TumbleState } from '../../src/engine/tumble.ts';

/** Most steps spent waiting for the pile to calm after a drop. */
const MAX_WAIT = 900;
/** Most steps a stage run may take after its last disc before it counts as stalled. */
const MAX_FINISH = 6000;
const STILL_SPEED = 3;
const SAMPLES = 40;

export type Dropper = (state: TumbleState, rng: Rng) => number;

/** Where a disc is let go and how: a velocity of zero is a straight drop. */
export interface Move {
  readonly x: number;
  readonly vx: number;
  readonly vy: number;
}

export type Player = (state: TumbleState, rng: Rng) => Move;

/** A player that only drops, from the x its dropper picks. */
export const dropping =
  (dropper: Dropper): Player =>
  (state, rng) => ({ x: dropper(state, rng), vx: 0, vy: 0 });

/** Anywhere across the jar. */
export const random: Dropper = (state, rng) => rng.next() * state.config.jarWidth;

/** The height of the pile's surface at x (the jar's floor where nothing is). */
function surface(state: TumbleState, x: number): number {
  let top: number = RULES.tumble.jarHeight;
  for (const d of state.discs) {
    const dx = Math.abs(x - d.x);
    const r = d.r;
    if (dx < r) top = Math.min(top, d.y - Math.sqrt(r * r - dx * dx));
  }
  return top;
}

/** The x, across a jar `jarWidth` wide, where the pile is lowest for a disc of number `n`. */
function lowestSpot(state: TumbleState, jarWidth: number, n: number): number {
  let aim = jarWidth / 2;
  let lowest = -1;
  for (let i = 0; i < SAMPLES; i++) {
    const x = clampDropX(jarWidth, n, ((i + 0.5) / SAMPLES) * jarWidth);
    const level = surface(state, x);
    if (level > lowest) {
      lowest = level;
      aim = x;
    }
  }
  return aim;
}

/** The discs of the held number, not yet a 10, that nothing lies over: the ones a drop can still reach. */
const reachable = (state: TumbleState): readonly Disc[] => state.discs.filter((d) => d.n === state.held && d.n < RULES.target && surface(state, d.x) >= d.y - d.r - 1.5);

/** Onto the highest disc of the held number that has nothing over it if there is one, else into the lowest spot, off by up to `jitter` jar units either way. */
export const simple =
  (jitter = 0): Dropper =>
  (state, rng) => {
    const same = reachable(state);
    const aim = same.length > 0 ? same.reduce((best, d) => (d.y < best.y ? d : best)).x : lowestSpot(state, state.config.jarWidth, state.held);
    return aim + (rng.next() - 0.5) * 2 * jitter;
  };

/** Plays a run to its end, or until it has dropped `maxDrops` discs in an endless jar; `stalled` is true when a stage run never came to a verdict. A dropper only drops. */
export function play(start: TumbleState, player: Dropper | Player, seed: number, maxDrops = Infinity): { readonly state: TumbleState; readonly stalled: boolean } {
  const rng = createRng(seed ^ 0x5bd1e995);
  let state = start;
  let finishing = 0;
  while (state.status === 'playing' && state.drops < maxDrops) {
    if (canDrop(state)) {
      const move = player(state, rng);
      state = typeof move === 'number' ? dropDisc(state, move) : throwDisc(state, move.x, move.vx, move.vy);
    }
    for (let waited = 0; state.status === 'playing' && (!canDrop(state) || (topSpeed(state) > STILL_SPEED && waited < MAX_WAIT)); waited++) {
      state = stepTumble(state).state;
      if (state.config.budget !== null && state.drops >= state.config.budget && ++finishing > MAX_FINISH) return { state, stalled: true };
    }
  }
  return { state, stalled: false };
}

/** Steps a candidate move is played forward, long enough for a disc to fall the whole jar and merge. */
const LOOKAHEAD = 120;
/** Where the thrower throws from, in jar widths, and the directions (degrees clockwise from right) and speeds it tries. */
const THROW_FROM: readonly (readonly [number, readonly number[]])[] = [
  [0.15, [40, 70]],
  [0.5, [60, 120]],
  [0.85, [110, 140]],
];
const THROW_SPEEDS: readonly number[] = [180, 340];
/** The thrower's finger: how far its aim strays from the move it chose, in jar units, degrees and speed units. */
const FINGER = { x: 1.5, degrees: 2, speed: 12 };

/** How good a state is for the goal and the pile, from the thrower's side: the goal's merges, the points of merges, equal discs near each other, a low pile. */
function value(before: TumbleState, after: TumbleState): number {
  if (after.status === 'won') return 1e6;
  if (after.status === 'overflow') return -1e6;
  let total = (after.made - before.made) * 5000 + (after.score - before.score);
  const live = after.discs.filter((d) => d.n < RULES.target);
  for (const [i, a] of live.entries()) {
    for (const b of live.slice(i + 1)) {
      if (a.n !== b.n) continue;
      const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
      total += (30 * a.n) / (1 + Math.max(0, gap) / 8);
    }
  }
  const floor: number = RULES.tumble.jarHeight;
  const top = after.discs.reduce((least, d) => Math.min(least, d.y - d.r), floor);
  total -= 2 * (floor - top);
  if (after.dangerSteps > 0) total -= 500;
  return total;
}

/** The state a move leads to `LOOKAHEAD` steps on, or earlier when the run ends. */
function after(state: TumbleState, move: Move): TumbleState {
  let next = move.vx === 0 && move.vy === 0 ? dropDisc(state, move.x) : throwDisc(state, move.x, move.vx, move.vy);
  for (let i = 0; i < LOOKAHEAD && next.status === 'playing'; i++) next = stepTumble(next).state;
  return next;
}

/** A player that aims: it plays a few straight drops and a few fixed throws forward on a copy of the state and takes the best, then lets its aim stray by a finger's width. */
export const thrower: Player = (state, rng) => {
  const { jarWidth } = state.config;
  const moves: Move[] = [];
  for (const d of reachable(state).slice(0, 3)) moves.push({ x: d.x, vx: 0, vy: 0 });
  moves.push({ x: lowestSpot(state, jarWidth, state.held), vx: 0, vy: 0 });
  for (const share of [0.2, 0.5, 0.8]) moves.push({ x: clampDropX(jarWidth, state.held, share * jarWidth), vx: 0, vy: 0 });
  for (const [share, directions] of THROW_FROM) {
    for (const degrees of directions) {
      for (const speed of THROW_SPEEDS) {
        const radians = (degrees * Math.PI) / 180;
        moves.push({ x: clampDropX(jarWidth, state.held, share * jarWidth), vx: Math.cos(radians) * speed, vy: Math.sin(radians) * speed });
      }
    }
  }
  let best = moves[0];
  let bestValue = -Infinity;
  for (const move of moves) {
    const v = value(state, after(state, move));
    if (v > bestValue) {
      best = move;
      bestValue = v;
    }
  }
  const x = clampDropX(jarWidth, state.held, best.x + (rng.next() - 0.5) * 2 * FINGER.x);
  if (best.vx === 0 && best.vy === 0) return { x, vx: 0, vy: 0 };
  const degrees = (Math.atan2(best.vy, best.vx) * 180) / Math.PI + (rng.next() - 0.5) * 2 * FINGER.degrees;
  const speed = Math.hypot(best.vx, best.vy) + (rng.next() - 0.5) * 2 * FINGER.speed;
  return { x, vx: Math.cos((degrees * Math.PI) / 180) * speed, vy: Math.sin((degrees * Math.PI) / 180) * speed };
};
