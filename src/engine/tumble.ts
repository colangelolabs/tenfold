/**
 * Tumble: numbered discs drop into a jar, bounce and settle, and two equal discs
 * that touch merge into the next number. A merge can knock others together, a
 * made 10 bursts, and the run ends when the pile stays over the danger line.
 * Pure and fixed-step: a seed and the drops made at given steps always give the
 * same run. Only plain arithmetic and `Math.sqrt` feed the state.
 */
import { step as rngStep } from './rng.ts';
import { RULES } from './rules.ts';

const T = RULES.tumble;
const DT = T.stepSeconds;
const TOP = RULES.target;
/** Candidate contacts reach this far, so two discs at top speed cannot pass through each other in one step. */
const SKIN = 2 * T.maxSpeed * DT + 0.5;
const SLOP = 0.01;
/** Discs this close count as touching. */
const TOUCH = 0.05;
/** A position correction smaller than this does not keep a disc awake. */
const SHIFT = 0.04;
/** Discs still overlapping more than this after the position passes stay awake, so the next step keeps pushing them apart. */
const TOLERANCE = 0.15;

export interface Disc {
  readonly id: number;
  /** 1 to `RULES.target`. */
  readonly n: number;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  /** Steps in a row spent slow; at `sleepSteps` the disc is asleep and does not move until woken. */
  readonly calm: number;
  /** Steps left before a 10 bursts; -1 for a disc that is not one. */
  readonly fuse: number;
  /** Just dropped and not yet touched the floor or a disc: never counts as in danger. */
  readonly fresh: boolean;
}

export interface TumbleState {
  readonly discs: readonly Disc[];
  /** The number the player holds above the jar, and the one after it. */
  readonly held: number;
  readonly next: number;
  readonly score: number;
  readonly tens: number;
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
  /** Steps in a row that a disc has been over the danger line. */
  readonly dangerSteps: number;
  readonly nextId: number;
  readonly over: boolean;
}

export type TumbleEvent =
  | { readonly kind: 'merge'; readonly id: number; readonly n: number; readonly x: number; readonly y: number; readonly chain: number; readonly points: number }
  | { readonly kind: 'burst'; readonly x: number; readonly y: number; readonly cleared: readonly { readonly n: number; readonly x: number; readonly y: number }[]; readonly points: number }
  | { readonly kind: 'hit'; readonly speed: number; readonly x: number; readonly y: number }
  | { readonly kind: 'danger'; readonly on: boolean }
  | { readonly kind: 'over' };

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
  /** Radii added, for the position pass. */
  readonly reach: number;
  jn: number;
  jt: number;
}

export const discRadius = (n: number): number => T.radii[n - 1];

/** The x a disc of number `n` can be dropped at nearest to `x`: it must fit between the walls. */
export function clampDropX(n: number, x: number): number {
  const r = discRadius(n);
  return Math.min(T.jarWidth - r, Math.max(r, x));
}

const isAsleep = (d: Disc): boolean => d.calm >= T.sleepSteps;

function draw(rng: number): { readonly n: number; readonly rng: number } {
  const weights = T.dropWeights;
  const drawn = rngStep(rng);
  let total = 0;
  for (let i = 0; i < T.dropMax; i++) total += weights[i];
  let pick = drawn.value * total;
  let n = T.dropMax;
  for (let i = 0; i < T.dropMax; i++) {
    if (pick < weights[i]) {
      n = i + 1;
      break;
    }
    pick -= weights[i];
  }
  return { n, rng: drawn.state };
}

export function startTumble(seed: number): TumbleState {
  const first = draw(seed | 0);
  const second = draw(first.rng);
  return {
    discs: [],
    held: first.n,
    next: second.n,
    score: 0,
    tens: 0,
    highest: 0,
    chain: 0,
    longestChain: 0,
    chainStep: 0,
    rng: second.rng,
    steps: 0,
    drops: 0,
    cooldown: 0,
    dangerSteps: 0,
    nextId: 1,
    over: false,
  };
}

/** Whether a disc can be dropped now. */
export const canDrop = (state: TumbleState): boolean => !state.over && state.cooldown === 0;

/** Drops the held disc at `x` (clamped to fit). Nothing happens during the cooldown or after the end; a drop onto a full jar ends the run. */
export function dropDisc(state: TumbleState, x: number): TumbleState {
  if (!canDrop(state)) return state;
  if (state.discs.length >= T.maxDiscs) return { ...state, over: true };
  const r = discRadius(state.held);
  const dropped: Disc = { id: state.nextId, n: state.held, x: clampDropX(state.held, x), y: -r, vx: 0, vy: 0, calm: 0, fuse: -1, fresh: true };
  const upcoming = draw(state.rng);
  return {
    ...state,
    discs: [...state.discs.map((d) => (d.fresh ? { ...d, fresh: false } : d)), dropped],
    held: state.next,
    next: upcoming.n,
    highest: Math.max(state.highest, state.held),
    rng: upcoming.rng,
    drops: state.drops + 1,
    cooldown: T.cooldownSteps,
    nextId: state.nextId + 1,
  };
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

/** The contacts of awake discs with each other, asleep neighbours and the walls. */
function contactsOf(discs: Mut[], hits: { speed: number; x: number; y: number }): Contact[] {
  const found: Contact[] = [];
  const noteHit = (speed: number, x: number, y: number): void => {
    if (speed > hits.speed) {
      hits.speed = speed;
      hits.x = x;
      hits.y = y;
    }
  };
  for (let i = 0; i < discs.length; i++) {
    const a = discs[i];
    const ra = discRadius(a.n);
    const ia = 1 / (ra * ra);
    const awakeA = !isAsleep(a);
    for (let j = i + 1; j < discs.length; j++) {
      const b = discs[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rb = discRadius(b.n);
      const reach = ra + rb;
      const d2 = dx * dx + dy * dy;
      // Two sleepers matter only once pushed into each other.
      const limit = !awakeA && isAsleep(b) ? reach - TOLERANCE : reach + SKIN;
      if (d2 >= limit * limit) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-9 ? dx / d : 0;
      const ny = d > 1e-9 ? dy / d : 1;
      const gap = d - reach;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (gap > NEAR && gap > -vn * DT * 1.5) continue;
      if (gap <= 0.5 && -vn >= T.hitSpeed) noteHit(-vn, a.x + dx / 2, a.y + dy / 2);
      const ib = 1 / (rb * rb);
      const bounce = gap <= TOUCH && vn < -T.bounceMinSpeed;
      found.push({ a, b, nx, ny, minVn: speculative(gap, vn, bounce), ia, ib, w: ia + ib, reach, jn: 0, jt: 0 });
    }
    if (!awakeA) continue;
    const walls: readonly [number, number, number][] = [
      [-1, 0, a.x - ra],
      [1, 0, T.jarWidth - a.x - ra],
      [0, 1, T.jarHeight - a.y - ra],
    ];
    for (const [nx, ny, gap] of walls) {
      const vn = -(a.vx * nx + a.vy * ny);
      if (gap > NEAR && gap > -vn * DT * 1.5) continue;
      const bounce = gap <= TOUCH && vn < -T.bounceMinSpeed;
      if (gap <= 0.5 && -vn >= T.hitSpeed) noteHit(-vn, a.x + nx * ra, a.y + ny * ra);
      found.push({ a, b: null, nx, ny, minVn: speculative(gap, vn, bounce), ia, ib: 0, w: ia, reach: ra, jn: 0, jt: 0 });
    }
  }
  return found;
}

/** Applies the contacts' normal and friction impulses a few times over. */
function solveVelocities(contacts: readonly Contact[]): void {
  for (let pass = 0; pass < T.velocityPasses; pass++) {
    for (const c of contacts) {
      const { a, b, nx, ny, ia, ib, w } = c;
      const vn = ((b ? b.vx : 0) - a.vx) * nx + ((b ? b.vy : 0) - a.vy) * ny;
      const next = Math.max(0, c.jn + (c.minVn - vn) / w);
      const dn = next - c.jn;
      c.jn = next;
      a.vx -= dn * nx * ia;
      a.vy -= dn * ny * ia;
      if (b) {
        b.vx += dn * nx * ib;
        b.vy += dn * ny * ib;
      }
      const vt = ((b ? b.vx : 0) - a.vx) * -ny + ((b ? b.vy : 0) - a.vy) * nx;
      const limit = T.friction * c.jn;
      const nextT = Math.min(limit, Math.max(-limit, c.jt - vt / w));
      const dt = nextT - c.jt;
      c.jt = nextT;
      a.vx += dt * ny * ia;
      a.vy -= dt * nx * ia;
      if (b) {
        b.vx -= dt * ny * ib;
        b.vy += dt * nx * ib;
      }
    }
  }
}

/** Pushes overlapping discs apart and keeps every disc inside the jar; returns the discs that moved or still overlap, which must not fall asleep yet. */
function solvePositions(discs: readonly Mut[], contacts: readonly Contact[]): Set<Mut> {
  const shifted = new Set<Mut>();
  for (let pass = 0; pass < T.positionPasses; pass++) {
    for (const { a, b, reach, ia, w } of contacts) {
      if (!b) continue;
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
      if (overlap > SHIFT) shifted.add(a).add(b);
      a.x -= nx * overlap * shareA;
      a.y -= ny * overlap * shareA;
      b.x += nx * overlap * (1 - shareA);
      b.y += ny * overlap * (1 - shareA);
    }
    for (const d of discs) {
      const r = discRadius(d.n);
      if (d.x < r) d.x = r;
      else if (d.x > T.jarWidth - r) d.x = T.jarWidth - r;
      if (d.y > T.jarHeight - r) d.y = T.jarHeight - r;
    }
  }
  for (const { a, b, reach } of contacts) {
    if (!b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx * dx + dy * dy < (reach - TOLERANCE) * (reach - TOLERANCE)) shifted.add(a).add(b);
  }
  return shifted;
}

/** Gravity, contacts, movement and sleep for one step; reports the hardest hit. */
function move(discs: Mut[], events: TumbleEvent[]): void {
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
  const hits = { speed: 0, x: 0, y: 0 };
  const contacts = contactsOf(discs, hits);
  solveVelocities(contacts);
  if (hits.speed > 0) events.push({ kind: 'hit', speed: hits.speed, x: hits.x, y: hits.y });
  const fast = T.wakeSpeed * T.wakeSpeed;
  for (const { a, b } of contacts) {
    if (!b) continue;
    if (isAsleep(a) && !isAsleep(b) && b.vx * b.vx + b.vy * b.vy > fast) a.calm = 0;
    else if (isAsleep(b) && !isAsleep(a) && a.vx * a.vx + a.vy * a.vy > fast) b.calm = 0;
  }
  for (const d of discs) {
    d.x += d.vx * DT;
    d.y += d.vy * DT;
  }
  const shifted = solvePositions(discs, contacts);
  const slow = T.sleepSpeed * T.sleepSpeed;
  for (const d of discs) {
    if (d.vx * d.vx + d.vy * d.vy > slow || shifted.has(d)) d.calm = 0;
    else d.calm = Math.min(T.sleepSteps, d.calm + 1);
    if (isAsleep(d)) {
      d.vx = 0;
      d.vy = 0;
    }
    // A disc that rests on the floor or another disc is no longer fresh.
    if (d.fresh && (d.y + discRadius(d.n) >= T.jarHeight - 0.05 || contacts.some((c) => c.b && (c.a === d || c.b === d) && touching(c)))) d.fresh = false;
  }
}

const touching = (c: Contact): boolean => {
  if (!c.b) return false;
  const reach = discRadius(c.a.n) + discRadius(c.b.n);
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const limit = reach + 0.5;
  return dx * dx + dy * dy <= limit * limit;
};

/** Pushes the discs within `range` beyond `from` outward from (x, y), hardest at `from`, and wakes every disc. */
function shove(discs: readonly Mut[], x: number, y: number, from: number, range: number, power: number): void {
  for (const d of discs) {
    d.calm = 0;
    const dx = d.x - x;
    const dy = d.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const edge = dist - from - discRadius(d.n);
    if (dist < 1e-9 || edge >= range) continue;
    const push = power * (1 - Math.max(0, edge) / range);
    d.vx += (dx / dist) * push;
    d.vy += (dy / dist) * push;
  }
}

/** Advances the world by one fixed step. */
export function stepTumble(state: TumbleState): TumbleStep {
  if (state.over) return { state, events: [] };
  const events: TumbleEvent[] = [];
  const steps = state.steps + 1;
  const resting = state.discs.every((d) => isAsleep(d) && d.fuse < 0);
  let discs: Mut[] = resting ? (state.discs as Mut[]) : state.discs.map((d) => ({ ...d }));
  let { score, tens, highest, chain, longestChain, chainStep, nextId } = state;
  if (chain > 0 && steps - chainStep > T.chainWindow) chain = 0;
  const quiet = resting || discs.every(isAsleep);

  if (!quiet) {
    move(discs, events);

    // Merges: the first same-numbered touching pair of each disc, a disc at most once a step.
    const into = new Array<number>(discs.length).fill(-1);
    const taken = new Array<boolean>(discs.length).fill(false);
    for (let i = 0; i < discs.length; i++) {
      const a = discs[i];
      if (taken[i] || a.n >= TOP) continue;
      for (let j = i + 1; j < discs.length; j++) {
        const b = discs[j];
        if (taken[j] || b.n !== a.n) continue;
        const reach = 2 * discRadius(a.n) + T.mergeGap;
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
        chain = chain > 0 ? chain + 1 : 1;
        chainStep = steps;
        longestChain = Math.max(longestChain, chain);
        const points = T.mergeScore[n - 1] * chain;
        score += points;
        highest = Math.max(highest, n);
        const r = discRadius(n);
        const made: Mut = {
          id: nextId++,
          n,
          x: Math.min(T.jarWidth - r, Math.max(r, (a.x + b.x) / 2)),
          y: Math.min(T.jarHeight - r, (a.y + b.y) / 2),
          vx: (a.vx * ma + b.vx * mb) / (ma + mb),
          vy: (a.vy * ma + b.vy * mb) / (ma + mb),
          calm: 0,
          fuse: n === TOP ? T.fuseSteps : -1,
          fresh: a.fresh || b.fresh,
        };
        merged.push(made);
        events.push({ kind: 'merge', id: made.id, n, x: made.x, y: made.y, chain, points });
        shove(discs, made.x, made.y, discRadius(n), T.mergePushRange, T.mergePush);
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

  const inDanger = discs.some((d) => !d.fresh && d.y - discRadius(d.n) < T.dangerY);
  const dangerSteps = inDanger ? state.dangerSteps + 1 : 0;
  if (inDanger !== state.dangerSteps > 0) events.push({ kind: 'danger', on: inDanger });
  const over = dangerSteps > T.graceSteps;
  if (over) events.push({ kind: 'over' });

  return {
    state: {
      ...state,
      discs,
      score,
      tens,
      highest,
      chain,
      longestChain,
      chainStep,
      nextId,
      steps,
      cooldown: Math.max(0, state.cooldown - 1),
      dangerSteps,
      over,
    },
    events,
  };
}

/** Advances `count` steps, stopping early when the run ends; returns every event in order. */
export function advance(state: TumbleState, count: number): TumbleStep {
  const events: TumbleEvent[] = [];
  let current = state;
  for (let i = 0; i < count && !current.over; i++) {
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
