/**
 * What the trick shots are checked against, shared by `simulate.ts` and the tests: a
 * scripted sequence of throws that wins each one, how a sequence is played, and how
 * wide the winning window of a throw is. A development script: never imported by `src/`.
 */
import { RULES } from '../../src/engine/rules.ts';
import { canDrop, clampDropX, nearestOn, stepTumble, throwDisc, type TumbleState } from '../../src/engine/tumble.ts';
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
  2: [[24, 24, 200]],
  3: [[64, 54, 300]],
  4: [[8.4, 66, 330]],
  5: [[91.6, 116, 320]],
  6: [[92, 116, 250]],
};

/** Which throw of a trick shot's solution is its key throw, the one whose window is measured; the last unless named here. */
export const KEY_THROW: Readonly<Record<number, number | undefined>> = {};

export const keyIndex = (stage: Stage): number => KEY_THROW[stage.number] ?? SOLUTIONS[stage.number].length - 1;

/** What a thrown disc touches: a side wall, the ceiling, a peg, another obstacle (a shelf, a ramp or a plate), a disc in the jar (a merge counts), the floor. */
export type Contact = 'ceiling' | 'disc' | 'floor' | 'none' | 'peg' | 'shelf' | 'wall';

/** Steps a thrown disc is followed for its contacts, and how near a surface counts as touching it. */
const CONTACT_STEPS = 900;
const CONTACT_GAP = 0.7;

/** Plays all but the last of `throws`, then lets go of the last and returns the state with the thrown disc's id. */
function released(stage: Stage, throws: readonly ShotThrow[]): { readonly state: TumbleState; readonly id: number } {
  let state = playThrows(startStage(stage), throws.slice(0, -1));
  while (state.status === 'playing' && !canDrop(state)) state = stepTumble(state).state;
  const [x, degrees, speed] = throws[throws.length - 1];
  const radians = (degrees * Math.PI) / 180;
  return { state: throwDisc(state, x, Math.cos(radians) * speed, Math.sin(radians) * speed), id: state.nextId };
}

/**
 * What the last of `throws` touches, in order, from the moment it is let go until it merges or the jar is at rest: `wall-left`,
 * `wall-right` (counted only while the disc moves into the wall, so a disc let go against a wall and thrown away from it has not hit it),
 * `ceiling`, `floor`, `peg-<n>` or `shelf-<n>` for the nth obstacle, `disc-<number>` for a disc in the jar, and `merge` when it joins
 * another disc. A surface touched for several steps in a row counts once.
 */
export function contactTrace(stage: Stage, throws: readonly ShotThrow[]): readonly string[] {
  const thrown = released(stage, throws);
  const { id } = thrown;
  let { state } = thrown;
  const trace: string[] = [];
  let touching = new Set<string>();
  for (let i = 0; i <= CONTACT_STEPS && state.status === 'playing'; i++) {
    if (i > 0) state = stepTumble(state).state;
    const disc = state.discs.find((d) => d.id === id);
    if (!disc) {
      trace.push('merge');
      break;
    }
    const now = new Set<string>();
    if (disc.x - disc.r < CONTACT_GAP && disc.vx < 0) now.add('wall-left');
    if (stage.width - disc.x - disc.r < CONTACT_GAP && disc.vx > 0) now.add('wall-right');
    if (disc.y - disc.r < RULES.tumble.ceilingY + CONTACT_GAP && disc.vy < 0) now.add('ceiling');
    if (disc.y + disc.r > RULES.tumble.jarHeight - CONTACT_GAP) now.add('floor');
    for (const [k, o] of (stage.obstacles ?? []).entries()) if (nearestOn(o, disc.x, disc.y).d - disc.r - o.r < CONTACT_GAP) now.add(`${o.x1 === o.x2 && o.y1 === o.y2 ? 'peg' : 'shelf'}-${k}`);
    for (const d of state.discs) if (d.id !== id && Math.hypot(d.x - disc.x, d.y - disc.y) < d.r + disc.r + CONTACT_GAP) now.add(`disc-${d.n}`);
    for (const label of now) if (!touching.has(label)) trace.push(label);
    touching = now;
  }
  return trace;
}

/** The kind of a trace label: `wall`, `ceiling`, `floor`, `peg`, `shelf`, `disc` or `merge`. */
export const kindOf = (label: string): string => label.split('-')[0];

/** What the last of `throws` hits first: `none` when it touches nothing before it rests. */
export function firstContact(stage: Stage, throws: readonly ShotThrow[]): Contact {
  const [first] = contactTrace(stage, throws);
  return first === undefined ? 'none' : first === 'merge' ? 'disc' : (kindOf(first) as Contact);
}

/** The x of a straight drop is tried every `DROP_STEP` across the jar, and between two neighbours that end differently every `DROP_FINE`. */
const DROP_STEP = 0.05;
const DROP_FINE = 0.005;

/**
 * The x, to `DROP_FINE`, of every straight drop of the held disc that wins the stage. The jar is scanned every `DROP_STEP`, and wherever two
 * neighbouring drops end differently (a different status or a disc in a different place) the gap between them is scanned every `DROP_FINE`,
 * since a band of x that wins is bounded by drops that end otherwise.
 */
export function dropWins(stage: Stage): readonly number[] {
  const state = startStage(stage);
  const ends = new Map<number, { won: boolean; sign: string }>();
  const end = (x: number): { won: boolean; sign: string } => {
    const key = Math.round(x / DROP_FINE);
    let found = ends.get(key);
    if (found === undefined) {
      const over = playThrows(state, [[key * DROP_FINE, 90, 0]]);
      found = { won: over.status === 'won', sign: `${over.status} ${over.discs.map((d) => `${d.n}:${Math.round(d.x)},${Math.round(d.y)}`).join(' ')}` };
      ends.set(key, found);
    }
    return found;
  };
  const from = clampDropX(stage.width, state.held, 0);
  const to = clampDropX(stage.width, state.held, stage.width);
  const steps = Math.round((to - from) / DROP_STEP);
  const per = Math.round(DROP_STEP / DROP_FINE);
  for (let i = 0; i < steps; i++) {
    const at = Math.round(from / DROP_FINE) + i * per;
    end(at * DROP_FINE);
    if (end((at + per) * DROP_FINE).sign !== end(at * DROP_FINE).sign) for (let j = 1; j < per; j++) end((at + j) * DROP_FINE);
  }
  return [...ends].filter(([, e]) => e.won).map(([key]) => key * DROP_FINE).sort((a, b) => a - b);
}

/** Whether `throws` win the trick shot. */
export const wins = (stage: Stage, throws: readonly ShotThrow[]): boolean => playThrows(startStage(stage), throws).status === 'won';

/** Whether the trick shot is won with its key throw let go from its own x in direction `degrees` at `speed`, the other throws as scripted. */
export function keyWins(stage: Stage, degrees: number, speed: number): boolean {
  const solution = SOLUTIONS[stage.number];
  const key = keyIndex(stage);
  return wins(stage, solution.map((t, i): ShotThrow => (i === key ? [t[0], degrees, speed] : t)));
}

/** The throws of the window grid, let go from the key throw's own x with the other throws as scripted, that win. */
export function windowWins(stage: Stage): readonly ShotThrow[] {
  const [x] = SOLUTIONS[stage.number][keyIndex(stage)];
  const found: ShotThrow[] = [];
  for (const d of WINDOW_GRID.degrees) for (const s of WINDOW_GRID.speeds) if (keyWins(stage, d, s)) found.push([x, d, s]);
  return found;
}

/**
 * The winning window of a trick shot's key throw: with the other throws of the solution as scripted, the share
 * of the grid of directions and speeds, let go from the key throw's own x, that win, and how many of the nine
 * neighbours (the throw itself and one `NEIGHBOUR` step either way in direction and in speed) win.
 */
export function windowOf(stage: Stage): { readonly share: number; readonly neighbours: number; readonly of: number } {
  const [, degrees, speed] = SOLUTIONS[stage.number][keyIndex(stage)];
  let neighbours = 0;
  for (const dd of [-NEIGHBOUR.degrees, 0, NEIGHBOUR.degrees]) for (const ds of [-NEIGHBOUR.speed, 0, NEIGHBOUR.speed]) if (keyWins(stage, degrees + dd, speed + ds)) neighbours += 1;
  return { share: windowWins(stage).length / (WINDOW_GRID.degrees.length * WINDOW_GRID.speeds.length), neighbours, of: 9 };
}

/**
 * How far the key throw may stray one way before it stops winning, the others as scripted: in degrees and in speed
 * units, down then up, and the same as a finger's travel in px on a screen where a full pull is `fullPullPx`.
 */
export function bandOf(stage: Stage, fullPullPx: number): { readonly degrees: readonly [number, number]; readonly speed: readonly [number, number]; readonly fingerDegrees: number; readonly fingerSpeed: number } {
  const [, degrees, speed] = SOLUTIONS[stage.number][keyIndex(stage)];
  const win = (d: number, s: number): boolean => s >= 1 && keyWins(stage, d, s);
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
