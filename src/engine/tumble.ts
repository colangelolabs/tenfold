/**
 * Tumble: numbered discs drop into a jar, bounce, roll and settle, and two equal
 * discs that touch merge into the next number, which swells to its size and
 * pushes its neighbours out of the way. A made 10 bursts, and the run ends when
 * the pile stays over the danger line. A stage adds a goal (make a number some
 * times) and a budget of discs. Pure and fixed-step: a seed, a config and the
 * drops made at given steps always give the same run. Only plain arithmetic and
 * `Math.sqrt` feed the state; a disc's angle is added to and wrapped by
 * subtraction, never read through a trigonometric function.
 */
import { step as rngStep } from './rng.ts';
import { RULES } from './rules.ts';

const T = RULES.tumble;
const NO_OBSTACLES: readonly Obstacle[] = [];
const DT = T.stepSeconds;
const TOP = RULES.target;
const TAU = 2 * Math.PI;
/** Candidate contacts reach this far, so two discs at top speed cannot pass through each other in one step. */
const SKIN = 2 * T.maxSpeed * DT + 0.5;
const SLOP = 0.01;
/** Discs this close count as touching. */
const TOUCH = 0.05;
/** A disc that ends a step less than this from where it began does not count as moving, so a pile wedged tight between walls and other discs still sleeps. */
const SHIFT = 0.04;
/** A woken sleeper wakes the sleepers within this gap of it. */
const TOUCH_WAKE = 0.5;
/** A change of velocity beyond gravity and damping bigger than this in one step is a bounce. */
const BOUNCE = 8;
/** Discs still overlapping more than this after the position passes stay awake while the passes are still shrinking the overlap, so the next step keeps pushing them apart. */
const TOLERANCE = 0.3;
/** The least the passes must shrink an overlap by for it to count as shrinking. */
const SHRINK = 1e-6;
/** A disc the position passes moved less than this has not been pushed back. */
const PUSHED = 0.02;

/** The number to make by merging, and how many times. */
export interface TumbleGoal {
  readonly n: number;
  readonly count: number;
}

/** A disc a stage starts with: dropped into the jar at `x` before play, or set down at (`x`, `y`) where a straight drop cannot reach, so the pile is at rest when it begins. */
export interface StartDisc {
  readonly n: number;
  readonly x: number;
  readonly y?: number;
}

/** A fixed obstacle: the segment from (x1, y1) to (x2, y2) thickened by `r` on every side, so a peg is a segment of no length and a shelf a long one. Discs bounce off it, roll along it and sleep on it. */
export interface Obstacle {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly r: number;
}

/** The jar and the drops of one run: the endless jar, or a stage's. */
export interface TumbleConfig {
  readonly jarWidth: number;
  /** A disc whose top edge reaches above this height counts as in danger. */
  readonly dangerY: number;
  /** The weight of each number from 1; 0 keeps a number out of the drops. */
  readonly dropWeights: readonly number[];
  /** What wins the run; null for none. */
  readonly goal: TumbleGoal | null;
  /** Discs the player may drop; null for no limit. */
  readonly budget: number | null;
  readonly start: readonly StartDisc[];
  /** Pegs and shelves in the jar; none when absent. */
  readonly obstacles?: readonly Obstacle[];
  /** Discs left over at a win that earn two stars and three; a win always earns one. */
  readonly stars: readonly [number, number] | null;
}

/** The endless jar: no goal, no limit on discs. */
export const ENDLESS: TumbleConfig = { jarWidth: T.jarWidth, dangerY: T.dangerY, dropWeights: T.dropWeights, goal: null, budget: null, start: [], stars: null };

export type TumbleStatus = 'playing' | 'won' | 'overflow' | 'out-of-discs';

export interface Disc {
  readonly id: number;
  /** 1 to `RULES.target`. */
  readonly n: number;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  /** The disc's radius now: `discRadius(n)` once grown, smaller for a disc that was just made and still swells. */
  readonly r: number;
  /** Turn from where it started, in radians within one half turn either way; positive turns clockwise on screen. */
  readonly angle: number;
  /** Turn rate in radians a second. */
  readonly spin: number;
  /** Steps in a row spent slow and still; at `sleepSteps` the disc is asleep and does not move until woken. */
  readonly calm: number;
  /** Steps left before a 10 bursts; -1 for a disc that is not one. */
  readonly fuse: number;
  /** Just dropped and not yet touched the floor or a disc: never counts as in danger. */
  readonly fresh: boolean;
}

/** Where a disc was when the wait for rest last began. */
export interface RestMark {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** The impulses of one contact, found by the pair of discs (or the disc and the wall) it joins. */
export interface Push {
  readonly key: number;
  readonly jn: number;
  readonly jt: number;
  readonly jr: number;
}

export interface TumbleState {
  readonly config: TumbleConfig;
  readonly discs: readonly Disc[];
  /** The numbers the player holds above the jar and gets after it; 0 for a disc a stage no longer has. */
  readonly held: number;
  readonly next: number;
  readonly later: number;
  readonly score: number;
  readonly tens: number;
  /** Times the goal's number has been made by a merge. */
  readonly made: number;
  /** The highest number that has been in the jar. */
  readonly highest: number;
  /** Merges in a row, each within `chainWindow` steps of the one before; 0 when none is live. */
  readonly chain: number;
  readonly longestChain: number;
  /** The step of the last merge. */
  readonly chainStep: number;
  /** The random stream's state; the next drop's number reads it. */
  readonly rng: number;
  readonly steps: number;
  readonly drops: number;
  /** Steps until the next drop is allowed. */
  readonly cooldown: number;
  /** The step of the last drop. */
  readonly dropStep: number;
  /** Steps in a row that a disc has been over the danger line. */
  readonly dangerSteps: number;
  readonly nextId: number;
  /** The step the wait for rest began; the wait starts again whenever a disc strays from its mark or a merge or burst happens. */
  readonly restSince: number;
  /** The discs' positions when the wait began; empty while the stage is not waiting. */
  readonly restMarks: readonly RestMark[];
  /** What each contact pushed with last step, so a pile's weight carries over from one step to the next instead of being found again from nothing; empty while every disc sleeps. */
  readonly pushes: readonly Push[];
  /** `won` keeps stepping so a made 10 can burst; the two losses end the stepping. */
  readonly status: TumbleStatus;
}

export type TumbleEvent =
  | { readonly kind: 'merge'; readonly id: number; readonly n: number; readonly x: number; readonly y: number; readonly chain: number; readonly points: number }
  | { readonly kind: 'burst'; readonly x: number; readonly y: number; readonly cleared: readonly { readonly n: number; readonly x: number; readonly y: number }[]; readonly points: number }
  /** The hardest impact of a step at least `hitSpeed` fast: discs `id` and `other` (null for a wall) meet along (nx, ny), pointing from `id` toward the other. */
  | { readonly kind: 'hit'; readonly speed: number; readonly x: number; readonly y: number; readonly id: number; readonly other: number | null; readonly nx: number; readonly ny: number }
  | { readonly kind: 'danger'; readonly on: boolean };

export interface TumbleStep {
  readonly state: TumbleState;
  readonly events: readonly TumbleEvent[];
}

type Mut = { -readonly [K in keyof Disc]: Disc[K] };

interface Contact {
  readonly a: Mut;
  /** The other disc, or null for a wall, which has no mass. */
  readonly b: Mut | null;
  /** From a toward b (or toward the wall). */
  readonly nx: number;
  readonly ny: number;
  /** Least approach speed along the normal the solver allows: below zero for a gap to close, above for a bounce. */
  readonly minVn: number;
  /** Inverse masses, and the sum of the two. */
  readonly ia: number;
  readonly ib: number;
  readonly w: number;
  /** Where the contact sits on the discs' height, to order the solver's sweeps. */
  readonly height: number;
  /** Names the contact from one step to the next; `sign` is -1 when a has the higher id, which turns the sideways impulses around. */
  readonly key: number;
  readonly sign: number;
  /** Radius that sets how much a rolling disc resists turning on this contact. */
  readonly lever: number;
  /** How far apart the surfaces are, negative when they overlap. */
  readonly gap: number;
  /** Whether the contact is with an obstacle, which a fresh disc touching is no longer fresh for. */
  readonly solid: boolean;
  /** The gap again, measured on the discs where they are now. */
  readonly measure: () => number;
  jn: number;
  jt: number;
  jr: number;
}

export const discRadius = (n: number): number => T.radii[n - 1];
/** A contact's name: the lower id times a ceiling above any id plus the higher id, or for a wall or an obstacle the disc's id times it minus one more than its number: the walls 0 to 3, then the obstacles in order. */
const pushKey = (low: number, high: number): number => low * 67108864 + high;
/** How much a disc swells in one step while it grows to its number's radius. */
const swell = (n: number): number => (n > 1 ? (T.radii[n - 1] - T.growFrom * T.radii[n - 2]) / T.growSteps : 0);
const isGrowing = (d: Disc): boolean => d.r < discRadius(d.n);
/** A disc's mass is its full area, whatever it has grown to so far, so a swelling disc pushes like the disc it becomes. */
const mass = (n: number): number => discRadius(n) * discRadius(n);
const inverseMass = (n: number): number => 1 / mass(n);

/** The x a disc of number `n` can be dropped at nearest to `x`: it must fit between the walls of a jar `jarWidth` wide. */
export function clampDropX(jarWidth: number, n: number, x: number): number {
  const r = discRadius(n);
  return Math.min(jarWidth - r, Math.max(r, x));
}

const isAsleep = (d: Disc): boolean => d.calm >= T.sleepSteps;
/** Whether a disc's centre and its rim are both slower than `sleepSpeed`. */
const isSlow = (d: Disc): boolean => d.vx * d.vx + d.vy * d.vy <= T.sleepSpeed * T.sleepSpeed && Math.abs(d.spin) * d.r <= T.sleepSpeed;
/** Most steps a starting pile gets to come to rest. */
const START_REST_LIMIT = 1200;

/** The number the weights give for a draw: the weights' share each number takes of the stream's next value. */
function draw(rng: number, weights: readonly number[]): { readonly n: number; readonly rng: number } {
  const drawn = rngStep(rng);
  let pick = drawn.value * weights.reduce((total, w) => total + w, 0);
  let n = 1;
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] <= 0) continue;
    n = i + 1;
    if (pick < weights[i]) break;
    pick -= weights[i];
  }
  return { n, rng: drawn.state };
}

/** The numbers dealt to the first `count` drops of a run of `config` from `seed`, whatever is done with the discs. */
export function dealtNumbers(seed: number, config: TumbleConfig, count: number): number[] {
  const numbers: number[] = [];
  let rng = seed | 0;
  for (let i = 0; i < count; i++) {
    const drawn = draw(rng, config.dropWeights);
    numbers.push(drawn.n);
    rng = drawn.rng;
  }
  return numbers;
}

/** A run of `config` from `seed`: the same seed and config always deal the same discs in the same order. */
export function startTumble(seed: number, config: TumbleConfig = ENDLESS): TumbleState {
  const first = draw(seed | 0, config.dropWeights);
  const second = draw(first.rng, config.dropWeights);
  const third = draw(second.rng, config.dropWeights);
  const dealt = (index: number, n: number): number => (config.budget === null || index < config.budget ? n : 0);
  const fresh: TumbleState = {
    config,
    discs: [],
    held: dealt(0, first.n),
    next: dealt(1, second.n),
    later: dealt(2, third.n),
    score: 0,
    tens: 0,
    made: 0,
    highest: 0,
    chain: 0,
    longestChain: 0,
    chainStep: 0,
    rng: third.rng,
    steps: 0,
    drops: 0,
    cooldown: 0,
    dropStep: 0,
    dangerSteps: 0,
    nextId: 1,
    restSince: 0,
    restMarks: [],
    pushes: [],
    status: 'playing',
  };
  return config.start.length === 0 ? fresh : withStartDiscs(fresh);
}

/** Drops the config's starting discs one after another and lets the pile come to rest, so a stage opens on a calm jar. */
function withStartDiscs(fresh: TumbleState): TumbleState {
  let state: TumbleState = { ...fresh, config: { ...fresh.config, goal: null, budget: null, start: [] } };
  for (const { n, x, y } of fresh.config.start) {
    const held = { ...state, held: n, cooldown: 0 };
    state = y === undefined ? dropDisc(held, x) : setDown(held, x, y);
    for (let i = 0; i < START_REST_LIMIT && !state.discs.every(isAsleep); i++) state = stepTumble(state).state;
  }
  return { ...fresh, discs: state.discs.map((d) => ({ ...d, fresh: false })), nextId: state.nextId };
}

/** Puts the held disc at rest at (x, y), where it stays until something moves it. */
function setDown(state: TumbleState, x: number, y: number): TumbleState {
  const r = discRadius(state.held);
  const placed: Disc = { id: state.nextId, n: state.held, x, y, vx: 0, vy: 0, r, angle: dropAngle(state.drops), spin: 0, calm: 0, fuse: -1, fresh: false };
  return { ...state, discs: [...state.discs, placed], nextId: state.nextId + 1 };
}

/** Whether a disc can be dropped now: the run is on, the cooldown is over and a stage has discs left. */
export const canDrop = (state: TumbleState): boolean =>
  state.status === 'playing' && state.cooldown === 0 && (state.config.budget === null || state.drops < state.config.budget);

/** Discs a stage still has to drop, the held one included; null in the endless jar. */
export const discsLeft = (state: TumbleState): number | null => (state.config.budget === null ? null : Math.max(0, state.config.budget - state.drops));

/** Whether the run has ended in a loss. A won run is not lost: it keeps stepping while a made 10 burns. */
export const isLost = (state: TumbleState): boolean => state.status === 'overflow' || state.status === 'out-of-discs';

/** Whether a made 10 is still burning down to its burst. */
export const burning = (state: TumbleState): boolean => state.discs.some((d) => d.fuse >= 0);

/** The stars a won stage earns by the discs it has left over: 3 or 2 at the config's thresholds, else 1; 0 for a run not won. */
export function tumbleStars(state: TumbleState): number {
  if (state.status !== 'won') return 0;
  const [two, three] = state.config.stars ?? [0, 0];
  const left = discsLeft(state) ?? 0;
  return left >= three ? 3 : left >= two ? 2 : 1;
}

/** The angle the disc dropped as the `drops`th is dropped at, which the held disc is drawn with: fixed while it is held, whatever merges happen meanwhile. */
export const dropAngle = (drops: number): number => (drops * 2.4) % TAU - Math.PI;

/** Lets go of the held disc at (x, y) with velocity (vx, vy): the one place a disc enters the jar. */
function release(state: TumbleState, x: number, y: number, vx: number, vy: number): TumbleState {
  if (state.discs.length >= T.maxDiscs) return { ...state, status: 'overflow' };
  const { budget, dropWeights, jarWidth } = state.config;
  const r = discRadius(state.held);
  const dropped: Disc = { id: state.nextId, n: state.held, x: clampDropX(jarWidth, state.held, x), y, vx, vy, r, angle: dropAngle(state.drops), spin: 0, calm: 0, fuse: -1, fresh: true };
  const dealt = budget === null || state.drops + 3 < budget;
  const upcoming = dealt ? draw(state.rng, dropWeights) : { n: 0, rng: state.rng };
  return {
    ...state,
    discs: [...state.discs.map((d) => (d.fresh ? { ...d, fresh: false } : d)), dropped],
    held: state.next,
    next: state.later,
    later: upcoming.n,
    highest: Math.max(state.highest, state.held),
    rng: upcoming.rng,
    drops: state.drops + 1,
    cooldown: T.cooldownSteps,
    dropStep: state.steps,
    nextId: state.nextId + 1,
  };
}

/** Drops the held disc at `x` (clamped to fit). Nothing happens for an `x` that is not a finite number, during the cooldown, with no discs left or after the end; a drop onto a full jar ends the run. */
export function dropDisc(state: TumbleState, x: number): TumbleState {
  if (!canDrop(state) || !Number.isFinite(x)) return state;
  return release(state, x, -discRadius(state.held), 0, 0);
}

/** The held disc's speed after a throw: the vector's length, at most `throwMaxSpeed`; 0 for a vector too short to be a throw. */
function throwSpeed(vx: number, vy: number): number {
  const speed = Math.sqrt(vx * vx + vy * vy);
  return speed < T.throwMinSpeed ? 0 : Math.min(speed, T.throwMaxSpeed);
}

/** Throws the held disc from `x` along the top with velocity (vx, vy), its speed held to `throwMaxSpeed`. A vector shorter than `throwMinSpeed` is a straight drop. Nothing happens for numbers that are not finite, during the cooldown, with no discs left or after the end. */
export function throwDisc(state: TumbleState, x: number, vx: number, vy: number): TumbleState {
  if (!canDrop(state) || !Number.isFinite(x) || !Number.isFinite(vx) || !Number.isFinite(vy)) return state;
  const speed = throwSpeed(vx, vy);
  if (speed === 0) return dropDisc(state, x);
  const length = Math.sqrt(vx * vx + vy * vy);
  return release(state, x, T.holdY, (vx / length) * speed, (vy / length) * speed);
}

/** The height a disc of the held number dropped straight down at `x` first comes to rest against: the floor, the pile or an obstacle, whichever is highest (the disc's centre, in jar units). */
export function dropLanding(state: TumbleState, x: number): number {
  const r = discRadius(state.held);
  const cx = clampDropX(state.config.jarWidth, state.held, x);
  let landY = T.jarHeight - r;
  for (const d of state.discs) {
    const reach = r + d.r;
    const dx = Math.abs(cx - d.x);
    if (dx < reach) landY = Math.min(landY, d.y - Math.sqrt(reach * reach - dx * dx));
  }
  for (const o of state.config.obstacles ?? NO_OBSTACLES) {
    const reach = r + o.r;
    // Scan down from the top for the first height at which the disc touches the obstacle, then narrow it.
    let high = -r;
    for (let y = -r; y < landY; y += 1) {
      if (nearestOn(o, cx, y).d <= reach) {
        let low = y;
        for (let i = 0; i < 12; i++) {
          const mid = (high + low) / 2;
          if (nearestOn(o, cx, mid).d <= reach) low = mid;
          else high = mid;
        }
        landY = Math.min(landY, high);
        break;
      }
      high = y;
    }
  }
  return landY;
}

/**
 * The first part of a throw's path as the engine will play it: the held disc's place at the throw and
 * then every `previewEvery` steps, for at most `previewSteps` steps, ignoring the other discs; it stops
 * `previewAfterBounce` marks after the first wall, ceiling or obstacle it meets. Empty when no disc is held.
 */
export function throwPath(state: TumbleState, x: number, vx: number, vy: number): readonly { readonly x: number; readonly y: number }[] {
  if (state.held <= 0 || !Number.isFinite(x) || !Number.isFinite(vx) || !Number.isFinite(vy)) return [];
  const speed = throwSpeed(vx, vy);
  const alone: TumbleState = { ...state, discs: [], cooldown: 0, status: 'playing', config: { ...state.config, budget: null, goal: null } };
  let current = speed === 0 ? dropDisc(alone, x) : throwDisc(alone, x, vx, vy);
  const keep = 1 - T.damping * DT;
  const marks = [{ x: current.discs[0].x, y: current.discs[0].y }];
  let bounced = -1;
  for (let i = 1; i <= T.previewSteps && bounced < T.previewAfterBounce; i++) {
    const before = current.discs[0];
    current = stepTumble(current).state;
    const d = current.discs[0];
    const dvx = d.vx - before.vx * keep;
    const dvy = d.vy - (before.vy + T.gravity * DT) * keep;
    if (bounced < 0 && dvx * dvx + dvy * dvy > BOUNCE * BOUNCE) bounced = 0;
    if (i % T.previewEvery === 0) {
      marks.push({ x: d.x, y: d.y });
      if (bounced >= 0) bounced += 1;
    }
  }
  return marks;
}

/** Gaps wider than this that are not closing fast enough to matter this step leave the contact list. */
const NEAR = 1.5;

/**
 * The least approach speed a contact allows. A gap still open limits only a slow approach to
 * what closes it; a fast one is left to land, so the next step reads its full speed and bounces it.
 */
function speculative(gap: number, vn: number, bounce: boolean): number {
  if (gap > TOUCH) return -vn > T.bounceMinSpeed ? -Infinity : -gap / DT;
  return bounce ? -T.restitution * vn : 0;
}

interface Hit {
  speed: number;
  x: number;
  y: number;
  id: number;
  other: number | null;
  nx: number;
  ny: number;
}

/** The point of an obstacle's segment nearest (x, y): its distance and the unit direction from (x, y) toward it (straight up when (x, y) is on it). */
export function nearestOn(o: Obstacle, x: number, y: number): { readonly d: number; readonly nx: number; readonly ny: number } {
  const sx = o.x2 - o.x1;
  const sy = o.y2 - o.y1;
  const length2 = sx * sx + sy * sy;
  const along = length2 > 0 ? Math.min(1, Math.max(0, ((x - o.x1) * sx + (y - o.y1) * sy) / length2)) : 0;
  const dx = o.x1 + sx * along - x;
  const dy = o.y1 + sy * along - y;
  const d = Math.sqrt(dx * dx + dy * dy);
  return d > 1e-9 ? { d, nx: dx / d, ny: dy / d } : { d, nx: 0, ny: -1 };
}

/** The contacts of awake discs with each other, asleep neighbours, the walls, the ceiling and the obstacles. */
function contactsOf(discs: Mut[], hits: Hit, width: number, obstacles: readonly Obstacle[]): Contact[] {
  const found: Contact[] = [];
  const wallGaps: readonly ((d: Mut) => number)[] = [(d) => d.x - d.r, (d) => width - d.x - d.r, (d) => T.jarHeight - d.y - d.r, (d) => d.y - d.r - T.ceilingY];
  const obstacleGaps = obstacles.map((o) => (d: Mut): number => nearestOn(o, d.x, d.y).d - d.r - o.r);
  const noteHit = (speed: number, x: number, y: number, a: Mut, b: Mut | null, nx: number, ny: number): void => {
    if (speed > hits.speed) {
      hits.speed = speed;
      hits.x = x;
      hits.y = y;
      hits.id = a.id;
      hits.other = b ? b.id : null;
      hits.nx = nx;
      hits.ny = ny;
    }
  };
  for (let i = 0; i < discs.length; i++) {
    const a = discs[i];
    const ra = a.r;
    const awakeA = !isAsleep(a);
    const ia = awakeA ? inverseMass(a.n) : 0;
    for (let j = i + 1; j < discs.length; j++) {
      const b = discs[j];
      // Two sleepers do not meet, and a sleeper meets an awake disc as a wall does until it is woken.
      const awakeB = !isAsleep(b);
      if (!awakeA && !awakeB) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rb = b.r;
      const reach = ra + rb;
      const limit = reach + SKIN;
      const d2 = dx * dx + dy * dy;
      if (d2 >= limit * limit) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-9 ? dx / d : 0;
      const ny = d > 1e-9 ? dy / d : 1;
      const gap = d - reach;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (gap > NEAR && gap > -vn * DT * 1.5) continue;
      if (gap <= 0.5 && -vn >= T.hitSpeed) noteHit(-vn, a.x + dx / 2, a.y + dy / 2, a, b, nx, ny);
      const ib = awakeB ? inverseMass(b.n) : 0;
      const bounce = gap <= TOUCH && vn < -T.bounceMinSpeed;
      found.push({ a, b, nx, ny, minVn: speculative(gap, vn, bounce), ia, ib, w: ia + ib, height: a.y + dy / 2, key: pushKey(Math.min(a.id, b.id), Math.max(a.id, b.id)), sign: a.id < b.id ? 1 : -1, lever: (ra * rb) / reach, gap, solid: false, measure: () => -overlapOf(a, b), jn: 0, jt: 0, jr: 0 });
    }
    if (!awakeA) continue;
    const walls: readonly [number, number, number][] = [
      [-1, 0, a.x - ra],
      [1, 0, width - a.x - ra],
      [0, 1, T.jarHeight - a.y - ra],
      [0, -1, a.y - ra - T.ceilingY],
    ];
    // A static contact: a wall, or the nearest point of an obstacle, whose number follows the walls'.
    const addStatic = (number: number, nx: number, ny: number, gap: number, solid: boolean, gapAt: (d: Mut) => number): void => {
      const vn = -(a.vx * nx + a.vy * ny);
      if (gap > NEAR && gap > -vn * DT * 1.5) return;
      const bounce = gap <= TOUCH && vn < -T.bounceMinSpeed;
      if (gap <= 0.5 && -vn >= T.hitSpeed) noteHit(-vn, a.x + nx * ra, a.y + ny * ra, a, null, nx, ny);
      found.push({ a, b: null, nx, ny, minVn: speculative(gap, vn, bounce), ia, ib: 0, w: ia, height: a.y + ny * ra, key: pushKey(a.id, -number - 1), sign: 1, lever: ra, gap, solid, measure: () => gapAt(a), jn: 0, jt: 0, jr: 0 });
    };
    for (const [wall, [nx, ny, gap]] of walls.entries()) addStatic(wall, nx, ny, gap, false, wallGaps[wall]);
    for (const [k, o] of obstacles.entries()) {
      const near = nearestOn(o, a.x, a.y);
      addStatic(walls.length + k, near.nx, near.ny, near.d - ra - o.r, true, obstacleGaps[k]);
    }
  }
  return found;
}

/** Applies a normal, a sideways and a rolling impulse of a contact to its discs; the sideways one turns them too. */
function applyImpulses(c: Contact, dn: number, dt: number, dr: number): void {
  const { a, b, nx, ny, ia, ib } = c;
  a.vx += dt * ny * ia - dn * nx * ia;
  a.vy += -dt * nx * ia - dn * ny * ia;
  a.spin -= (2 * dt * ia) / a.r + dr * ((2 * ia) / (a.r * a.r));
  if (b) {
    b.vx += dn * nx * ib - dt * ny * ib;
    b.vy += dn * ny * ib + dt * nx * ib;
    b.spin += -(2 * dt * ib) / b.r + dr * ((2 * ib) / (b.r * b.r));
  }
}

/** Gives each contact the impulses it had last step, so a pile's weight does not have to be found again every step. */
function warmStart(contacts: readonly Contact[], before: readonly Push[]): void {
  if (before.length === 0) return;
  const byKey = new Map(before.map((p) => [p.key, p]));
  for (const c of contacts) {
    const last = byKey.get(c.key);
    if (!last || c.minVn > 0) continue;
    c.jn = last.jn;
    c.jt = last.jt * c.sign;
    c.jr = last.jr * c.sign;
    applyImpulses(c, c.jn, c.jt, c.jr);
  }
}

/**
 * Applies the contacts' impulses a few times over, sweeping from the floor up and back down so a
 * tall pile's weight reaches the floor in one pass. Each contact pushes the discs apart along its
 * normal, then turns sliding at the touching point into spin (a solid disc takes three times the
 * mass's share of the push, the rest going to its turn) up to what friction allows, then slows the
 * discs' turning relative to each other up to what rolling resistance allows.
 */
function solveVelocities(contacts: readonly Contact[]): void {
  const order = [...contacts].sort((p, q) => q.height - p.height);
  for (let pass = 0; pass < T.velocityPasses; pass++) {
    for (let k = 0; k < order.length; k++) {
      const c = order[pass % 2 === 0 ? k : order.length - 1 - k];
      const { a, b, nx, ny, ia, ib, w } = c;
      const vn = ((b ? b.vx : 0) - a.vx) * nx + ((b ? b.vy : 0) - a.vy) * ny;
      const next = Math.max(0, c.jn + (c.minVn - vn) / w);
      const dn = next - c.jn;
      c.jn = next;
      applyImpulses(c, dn, 0, 0);
      const vt = ((b ? b.vx : 0) - a.vx) * -ny + ((b ? b.vy : 0) - a.vy) * nx - (b ? b.spin * b.r : 0) - a.spin * a.r;
      const limit = T.friction * c.jn;
      const nextT = Math.min(limit, Math.max(-limit, c.jt - vt / (3 * w)));
      const dt = nextT - c.jt;
      c.jt = nextT;
      applyImpulses(c, 0, dt, 0);
      const bound = T.rollResistance * c.lever * c.jn;
      const turn = (2 * ia) / (a.r * a.r) + (b ? (2 * ib) / (b.r * b.r) : 0);
      const nextR = Math.min(bound, Math.max(-bound, c.jr - ((b ? b.spin : 0) - a.spin) / turn));
      const dr = nextR - c.jr;
      c.jr = nextR;
      applyImpulses(c, 0, 0, dr);
    }
  }
}

/**
 * A fast approach across an open gap is left to land: the disc moves into the surface and the next step, meeting it at its full
 * speed, bounces it. A disc that the position passes push back out of a surface it did not come to touch (wedged between several, the
 * passes leave a gap wider than a touch) would meet the same open gap again, and keep its speed while it sat still. Its speed
 * into the side it was pushed back from goes, as far as the push undid it.
 */
function releaseHovering(discs: readonly Mut[], moved: readonly { readonly x: number; readonly y: number }[], contacts: readonly Contact[]): void {
  for (const [i, d] of discs.entries()) {
    if (isAsleep(d)) continue;
    const cx = d.x - moved[i].x;
    const cy = d.y - moved[i].y;
    const push = Math.sqrt(cx * cx + cy * cy);
    if (push < PUSHED) continue;
    const ux = cx / push;
    const uy = cy / push;
    const into = d.vx * ux + d.vy * uy;
    if (into >= 0) continue;
    const touches = contacts.some((c) => {
      if (c.a !== d && c.b !== d) return false;
      const side = c.a === d ? -1 : 1;
      return side * (c.nx * ux + c.ny * uy) > 0.5 && c.measure() <= TOUCH;
    });
    if (touches) continue;
    const gain = Math.min(-into, push / DT);
    d.vx += ux * gain;
    d.vy += uy * gain;
  }
}

/** How far two discs overlap, negative for a gap. */
const overlapOf = (a: Mut, b: Mut): number => a.r + b.r - Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));

/**
 * Pushes overlapping discs apart and keeps every disc inside the jar; returns the discs of a pair that still overlaps deeply
 * and that the passes are still pulling apart, which must not fall asleep yet. A pair wedged between a wall and an obstacle
 * keeps its overlap whatever the passes do, and sleeps.
 */
function solvePositions(discs: readonly Mut[], contacts: readonly Contact[], width: number, obstacles: readonly Obstacle[]): Set<Mut> {
  const deep = new Set<Mut>();
  const before = contacts.map(({ a, b }) => (b ? overlapOf(a, b) : 0));
  for (let pass = 0; pass < T.positionPasses; pass++) {
    for (const { a, b, ia, w } of contacts) {
      if (!b) continue;
      const reach = a.r + b.r;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2);
      const overlap = reach - d - SLOP;
      if (overlap <= 0) continue;
      const nx = d > 1e-9 ? dx / d : 0;
      const ny = d > 1e-9 ? dy / d : 1;
      const shareA = ia / w;
      a.x -= nx * overlap * shareA;
      a.y -= ny * overlap * shareA;
      b.x += nx * overlap * (1 - shareA);
      b.y += ny * overlap * (1 - shareA);
    }
    for (const d of discs) {
      if (isAsleep(d)) continue;
      for (const o of obstacles) {
        const near = nearestOn(o, d.x, d.y);
        const overlap = d.r + o.r - near.d - SLOP;
        if (overlap > 0) {
          d.x -= near.nx * overlap;
          d.y -= near.ny * overlap;
        }
      }
    }
    for (const d of discs) {
      if (d.x < d.r) d.x = d.r;
      else if (d.x > width - d.r) d.x = width - d.r;
      if (d.y > T.jarHeight - d.r) d.y = T.jarHeight - d.r;
      else if (d.y < T.ceilingY + d.r) d.y = T.ceilingY + d.r;
    }
  }
  for (const [i, { a, b }] of contacts.entries()) {
    if (!b) continue;
    const after = overlapOf(a, b);
    if (after > TOLERANCE && before[i] - after > SHRINK) deep.add(a).add(b);
  }
  return deep;
}

/**
 * Wakes the sleepers a moving disc is about to touch when its mass times speed squared exceeds the
 * sleeper's mass times `wakeSpeed` squared (a swelling disc wakes whatever it touches): a heavy disc
 * shoves a small one, a small one cannot stir a big one. A woken sleeper hands the same amount on to
 * the sleepers it touches, and so on through the row, in index order and once each, so a heavy disc
 * moves a whole row of sleepers instead of stopping against the second.
 */
function wakeSleepersTouched(discs: readonly Mut[]): void {
  const slow = T.wakeSpeed * T.wakeSpeed;
  const carried = discs.map((d) => (isAsleep(d) ? -1 : mass(d.n) * (d.vx * d.vx + d.vy * d.vy)));
  const queue: number[] = [];
  for (let i = 0; i < discs.length; i++) if (carried[i] >= 0) queue.push(i);
  const movers = queue.length;
  for (let head = 0; head < queue.length; head++) {
    const waker = discs[queue[head]];
    // A mover may reach a sleeper this step; a woken sleeper only wakes those it touches.
    const slack = head < movers ? SKIN : TOUCH_WAKE;
    for (let j = 0; j < discs.length; j++) {
      const sleeper = discs[j];
      if (!isAsleep(sleeper)) continue;
      if (carried[queue[head]] <= mass(sleeper.n) * slow && !(head < movers && isGrowing(waker))) continue;
      const dx = sleeper.x - waker.x;
      const dy = sleeper.y - waker.y;
      const reach = waker.r + sleeper.r + slack;
      if (dx * dx + dy * dy >= reach * reach) continue;
      sleeper.calm = 0;
      carried[j] = carried[queue[head]];
      queue.push(j);
    }
  }
}

/** Gravity, contacts, movement, growth and sleep for one step; reports the hardest hit and returns what the contacts pushed with. */
function move(discs: Mut[], events: TumbleEvent[], width: number, obstacles: readonly Obstacle[], before: readonly Push[]): Push[] {
  const keep = 1 - T.damping * DT;
  for (const d of discs) {
    if (isAsleep(d)) continue;
    d.vy += T.gravity * DT;
    d.vx *= keep;
    d.vy *= keep;
    const speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
    if (speed > T.maxSpeed) {
      d.vx = (d.vx / speed) * T.maxSpeed;
      d.vy = (d.vy / speed) * T.maxSpeed;
    }
  }
  wakeSleepersTouched(discs);
  const started = discs.map((d) => ({ x: d.x, y: d.y }));
  const hits: Hit = { speed: 0, x: 0, y: 0, id: 0, other: null, nx: 0, ny: 0 };
  const contacts = contactsOf(discs, hits, width, obstacles);
  warmStart(contacts, before);
  solveVelocities(contacts);
  if (hits.speed > 0) events.push({ kind: 'hit', speed: hits.speed, x: hits.x, y: hits.y, id: hits.id, other: hits.other, nx: hits.nx, ny: hits.ny });
  for (const d of discs) {
    d.x += d.vx * DT;
    d.y += d.vy * DT;
    d.angle += d.spin * DT;
    if (d.angle > Math.PI) d.angle -= TAU;
    else if (d.angle < -Math.PI) d.angle += TAU;
    if (isGrowing(d)) d.r = d.r + swell(d.n) > discRadius(d.n) - 1e-9 ? discRadius(d.n) : d.r + swell(d.n);
  }
  const integrated = discs.map(({ x, y }) => ({ x, y }));
  const deep = solvePositions(discs, contacts, width, obstacles);
  releaseHovering(discs, integrated, contacts);
  for (const [i, d] of discs.entries()) {
    if (!isSlow(d) || deep.has(d) || isGrowing(d) || (d.x - started[i].x) * (d.x - started[i].x) + (d.y - started[i].y) * (d.y - started[i].y) > SHIFT * SHIFT) d.calm = 0;
    else d.calm = Math.min(T.sleepSteps, d.calm + 1);
    if (isAsleep(d)) {
      d.vx = 0;
      d.vy = 0;
      d.spin = 0;
    }
    // A disc that rests on the floor or another disc is no longer fresh.
    if (d.fresh && (d.y + d.r >= T.jarHeight - 0.05 || contacts.some((c) => (c.a === d || c.b === d) && touching(c)))) d.fresh = false;
  }
  return contacts.filter((c) => c.jn > 0).map((c) => ({ key: c.key, jn: c.jn, jt: c.jt * c.sign, jr: c.jr * c.sign }));
}

const touching = (c: Contact): boolean => {
  if (!c.b) return c.solid && c.gap <= 0.5;
  const reach = c.a.r + c.b.r;
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const limit = reach + 0.5;
  return dx * dx + dy * dy <= limit * limit;
};

/** Pushes the discs within `range` beyond `from` outward from (x, y), hardest at `from`, and wakes every disc: a burst's shove. */
function shove(discs: readonly Mut[], x: number, y: number, from: number, range: number, power: number): void {
  for (const d of discs) {
    d.calm = 0;
    const dx = d.x - x;
    const dy = d.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const edge = dist - from - d.r;
    if (dist < 1e-9 || edge >= range) continue;
    const push = power * (1 - Math.max(0, edge) / range);
    d.vx += (dx / dist) * push;
    d.vy += (dy / dist) * push;
  }
}

/** Whether the wait for rest must begin again: it has no marks yet, a merge or burst happened, or a disc is more than `restShift` from its mark. */
function strayed(discs: readonly Disc[], marks: readonly RestMark[], events: readonly TumbleEvent[]): boolean {
  if (marks.length !== discs.length || events.some((e) => e.kind === 'merge' || e.kind === 'burst')) return true;
  const byId = new Map(marks.map((m) => [m.id, m]));
  return discs.some((d) => {
    const mark = byId.get(d.id);
    return !mark || (d.x - mark.x) * (d.x - mark.x) + (d.y - mark.y) * (d.y - mark.y) > T.restShift * T.restShift;
  });
}

/** Advances the world by one fixed step. A lost run no longer moves; a won one goes on so a made 10 can burst. */
export function stepTumble(state: TumbleState): TumbleStep {
  if (isLost(state)) return { state, events: [] };
  const { config } = state;
  const events: TumbleEvent[] = [];
  const steps = state.steps + 1;
  const resting = state.discs.every((d) => isAsleep(d) && d.fuse < 0);
  let discs: Mut[] = resting ? (state.discs as Mut[]) : state.discs.map((d) => ({ ...d }));
  let { score, tens, made, highest, chain, longestChain, chainStep, nextId } = state;
  if (chain > 0 && steps - chainStep > T.chainWindow) chain = 0;
  const quiet = resting || discs.every(isAsleep);
  let pushes: readonly Push[] = [];

  if (!quiet) {
    pushes = move(discs, events, config.jarWidth, config.obstacles ?? NO_OBSTACLES, state.pushes);

    // Merges: the first same-numbered touching pair of each disc, a disc at most once a step.
    const into = new Array<number>(discs.length).fill(-1);
    const taken = new Array<boolean>(discs.length).fill(false);
    for (let i = 0; i < discs.length; i++) {
      const a = discs[i];
      if (taken[i] || a.n >= TOP) continue;
      for (let j = i + 1; j < discs.length; j++) {
        const b = discs[j];
        if (taken[j] || b.n !== a.n) continue;
        const reach = a.r + b.r + T.mergeGap;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx * dx + dy * dy > reach * reach) continue;
        into[i] = j;
        taken[i] = true;
        taken[j] = true;
        break;
      }
    }
    if (into.some((j) => j >= 0)) {
      const merged: Mut[] = [];
      const gone = new Set(into.filter((j) => j >= 0));
      for (let i = 0; i < discs.length; i++) {
        if (gone.has(i)) continue;
        const a = discs[i];
        const j = into[i];
        if (j < 0) {
          merged.push(a);
          continue;
        }
        const b = discs[j];
        const ma = discRadius(a.n) * discRadius(a.n);
        const mb = discRadius(b.n) * discRadius(b.n);
        const n = a.n + 1;
        if (n === config.goal?.n) made += 1;
        chain = chain > 0 ? chain + 1 : 1;
        chainStep = steps;
        longestChain = Math.max(longestChain, chain);
        const points = T.mergeScore[n - 1] * chain;
        score += points;
        highest = Math.max(highest, n);
        // It starts smaller than the smaller parent, so it overlaps nothing where the parents sat, and swells from there, pushing its neighbours out.
        const r = T.growFrom * Math.min(a.r, b.r);
        const joined: Mut = {
          id: nextId++,
          n,
          x: Math.min(config.jarWidth - r, Math.max(r, (a.x + b.x) / 2)),
          y: Math.min(T.jarHeight - r, (a.y + b.y) / 2),
          vx: (a.vx * ma + b.vx * mb) / (ma + mb),
          vy: (a.vy * ma + b.vy * mb) / (ma + mb),
          r,
          angle: a.angle,
          spin: (a.spin * ma + b.spin * mb) / (ma + mb),
          calm: 0,
          fuse: n === TOP ? T.fuseSteps : -1,
          fresh: a.fresh || b.fresh,
        };
        merged.push(joined);
        events.push({ kind: 'merge', id: joined.id, n, x: joined.x, y: joined.y, chain, points });
        // The parents held things up, so the whole pile wakes to settle again.
        for (const d of discs) d.calm = 0;
      }
      discs = merged;
    }
  }

  // Fuses: a 10 bursts when its fuse runs out.
  if (discs.some((d) => d.fuse >= 0)) {
    for (const d of discs) if (d.fuse > 0) d.fuse -= 1;
    for (const ten of discs.filter((d) => d.fuse === 0)) {
      if (!discs.includes(ten)) continue;
      const cleared: { n: number; x: number; y: number }[] = [];
      const left = discs.filter((d) => {
        const dx = d.x - ten.x;
        const dy = d.y - ten.y;
        const inside = d === ten || dx * dx + dy * dy <= T.blastRadius * T.blastRadius;
        if (inside) cleared.push({ n: d.n, x: d.x, y: d.y });
        return !inside;
      });
      const points = T.burstScore + (cleared.length - 1) * T.burstDiscScore;
      score += points;
      tens += 1;
      shove(left, ten.x, ten.y, T.blastRadius, T.blastPushRange, T.blastPush);
      discs = left;
      events.push({ kind: 'burst', x: ten.x, y: ten.y, cleared, points });
    }
  }

  let status = state.status;
  if (status === 'playing' && config.goal && made >= config.goal.count) status = 'won';

  // A won run cannot overflow. A stage with no discs left is lost once the pile is at rest with nothing burning, unless it rests over the line, which overflows.
  // A pile that never quite sleeps is at rest once `restSteps` pass with no disc more than `restShift` from where the wait began, and always `restLimitSteps` after the last drop.
  const inDanger = status === 'playing' && discs.some((d) => !d.fresh && d.y - d.r < config.dangerY);
  const dangerSteps = inDanger ? state.dangerSteps + 1 : 0;
  if (inDanger !== state.dangerSteps > 0) events.push({ kind: 'danger', on: inDanger });
  let { restSince, restMarks } = state;
  if (status === 'playing' && dangerSteps > T.graceSteps) status = 'overflow';
  else if (status === 'playing' && discsLeft(state) === 0 && dangerSteps === 0 && discs.every((d) => d.fuse < 0)) {
    if (discs.every(isAsleep) || steps - state.dropStep > T.restLimitSteps) status = 'out-of-discs';
    else if (strayed(discs, restMarks, events)) {
      restSince = steps;
      restMarks = discs.map(({ id, x, y }) => ({ id, x, y }));
    } else if (steps - restSince > T.restSteps) status = 'out-of-discs';
  } else if (restMarks.length > 0) restMarks = [];

  return {
    state: {
      ...state,
      discs,
      score,
      tens,
      made,
      highest,
      chain,
      longestChain,
      chainStep,
      nextId,
      restSince,
      restMarks,
      pushes,
      steps,
      cooldown: Math.max(0, state.cooldown - 1),
      dangerSteps,
      status,
    },
    events,
  };
}

/** Advances `count` steps, stopping early when the run is lost; returns every event in order. */
export function advance(state: TumbleState, count: number): TumbleStep {
  const events: TumbleEvent[] = [];
  let current = state;
  for (let i = 0; i < count && !isLost(current); i++) {
    const result = stepTumble(current);
    current = result.state;
    events.push(...result.events);
  }
  return { state: current, events };
}

/** The fastest a disc is moving, in jar units per second. */
export function topSpeed(state: TumbleState): number {
  let top = 0;
  for (const d of state.discs) top = Math.max(top, Math.sqrt(d.vx * d.vx + d.vy * d.vy));
  return top;
}
