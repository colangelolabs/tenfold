/**
 * What the trick shots are checked against, shared by `simulate.ts` and the tests: a
 * scripted sequence of throws that wins each one, how a sequence is played, and how
 * wide the winning window of a throw is. A development script: never imported by `src/`.
 */
import { RULES } from '../../src/engine/rules.ts';
import { canDrop, stepTumble, throwDisc, type TumbleState } from '../../src/engine/tumble.ts';
import { type Stage, startStage } from '../../src/engine/tumble-stages.ts';

/** A throw: the x it is let go at, its direction in degrees clockwise from straight right (90 is straight down) and its speed. */
export type ShotThrow = readonly [x: number, degrees: number, speed: number];

/** Steps a throw gets to settle before the next, and the steps the last gets to bring a verdict. */
const SETTLE_STEPS = 900;
const VERDICT_STEPS = 2400;

/** The speed a full pull throws at. */
const JAR_MAX_SPEED = RULES.tumble.throwMaxSpeed;

const asleep = (state: TumbleState): boolean => state.discs.every((d) => d.calm >= 24);

/** Plays `throws` one after another, each at the first moment it is allowed, then runs on to a verdict or a rest. */
export function playThrows(start: TumbleState, throws: readonly ShotThrow[]): TumbleState {
  let state = start;
  for (const [x, degrees, speed] of throws) {
    while (state.status === 'playing' && !canDrop(state)) state = stepTumble(state).state;
    const radians = (degrees * Math.PI) / 180;
    state = throwDisc(state, x, Math.cos(radians) * speed, Math.sin(radians) * speed);
    for (let i = 0; i < SETTLE_STEPS && state.status === 'playing' && !asleep(state); i++) state = stepTumble(state).state;
  }
  for (let i = 0; i < VERDICT_STEPS && state.status === 'playing' && !asleep(state); i++) state = stepTumble(state).state;
  return state;
}

/** The directions and speeds the winning window is measured on, from the key throw's own release point. */
export const WINDOW_GRID = {
  degrees: Array.from({ length: 61 }, (_, i) => i * 3),
  speeds: Array.from({ length: 17 }, (_, i) => 40 + i * 20),
};

/** How far a throw may stray and still win: every neighbour of the scripted throw within these wins. */
export const NEIGHBOUR = { degrees: 4, speed: 20 };

/** The scripted throws that win each trick shot, by its number. */
export const SOLUTIONS: Readonly<Record<number, readonly ShotThrow[]>> = {
  1: [[74, 135, 280]],
  2: [[64, 144, 200]],
  3: [[36, 126, 300]],
  4: [[76, 150, 300]],
  5: [[62, 132, 300]],
  6: [[92, 147, 300]],
  7: [[54, 126, 320]],
  8: [[64, 123, 320]],
  9: [[76, 138, 240], [68, 126, 300]],
};

/** Which throw of a trick shot's solution is its key throw, the one whose window is measured; the last unless named here. */
export const KEY_THROW: Readonly<Record<number, number | undefined>> = {};

export const keyIndex = (stage: Stage): number => KEY_THROW[stage.number] ?? SOLUTIONS[stage.number].length - 1;

/** Whether `throws` win the trick shot. */
export const wins = (stage: Stage, throws: readonly ShotThrow[]): boolean => playThrows(startStage(stage), throws).status === 'won';

/**
 * The winning window of a trick shot's key throw: with the other throws of the solution as scripted, the share
 * of the grid of directions and speeds, let go from the key throw's own x, that win, and how many of the nine
 * neighbours (the throw itself and one `NEIGHBOUR` step either way in direction and in speed) win.
 */
export function windowOf(stage: Stage): { readonly share: number; readonly neighbours: number; readonly of: number } {
  const solution = SOLUTIONS[stage.number];
  const key = keyIndex(stage);
  const [x, degrees, speed] = solution[key];
  const win = (d: number, s: number): boolean => wins(stage, solution.map((t, i): ShotThrow => (i === key ? [x, d, s] : t)));
  let hits = 0;
  for (const d of WINDOW_GRID.degrees) for (const s of WINDOW_GRID.speeds) if (win(d, s)) hits += 1;
  let neighbours = 0;
  for (const dd of [-NEIGHBOUR.degrees, 0, NEIGHBOUR.degrees]) for (const ds of [-NEIGHBOUR.speed, 0, NEIGHBOUR.speed]) if (win(degrees + dd, speed + ds)) neighbours += 1;
  return { share: hits / (WINDOW_GRID.degrees.length * WINDOW_GRID.speeds.length), neighbours, of: 9 };
}

/**
 * How far the key throw may stray one way before it stops winning, the others as scripted: in degrees and in speed
 * units, down then up, and the same as a finger's travel in px on a screen where a full pull is `fullPullPx`.
 */
export function bandOf(stage: Stage, fullPullPx: number): { readonly degrees: readonly [number, number]; readonly speed: readonly [number, number]; readonly fingerDegrees: number; readonly fingerSpeed: number } {
  const solution = SOLUTIONS[stage.number];
  const key = keyIndex(stage);
  const [x, degrees, speed] = solution[key];
  const win = (d: number, s: number): boolean => s >= 1 && wins(stage, solution.map((t, i): ShotThrow => (i === key ? [x, d, s] : t)));
  const reach = (at: (offset: number) => boolean, step: number, max: number): number => {
    let n = 0;
    while (n < max && at((n + 1) * step)) n += 1;
    return n * step;
  };
  const dir = [reach((o) => win(degrees - o, speed), 1, 40), reach((o) => win(degrees + o, speed), 1, 40)] as const;
  const fast = [reach((o) => win(degrees, speed - o), 4, 200), reach((o) => win(degrees, speed + o), 4, 200)] as const;
  const pxPerSpeed = fullPullPx / JAR_MAX_SPEED;
  return { degrees: dir, speed: fast, fingerDegrees: Math.min(...dir) * ((speed * pxPerSpeed * Math.PI) / 180), fingerSpeed: Math.min(...fast) * pxPerSpeed };
}
