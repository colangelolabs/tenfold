import { describe, expect, it } from 'vitest';
import { RULES } from '../src/engine/rules.ts';
import { startStage, STAGES, stageConfig, TRICK_SHOTS } from '../src/engine/tumble-stages.ts';
import {
  advance,
  canDrop,
  type Disc,
  discRadius,
  dropDisc,
  dropLanding,
  ENDLESS,
  type Obstacle,
  startTumble,
  stepTumble,
  throwDisc,
  throwPath,
  type TumbleConfig,
  type TumbleState,
} from '../src/engine/tumble.ts';

const JAR = RULES.tumble;
const disc = (id: number, n: number, x: number, y: number, extra: Partial<Disc> = {}): Disc => ({ id, n, x, y, vx: 0, vy: 0, r: discRadius(n), angle: 0, spin: 0, calm: 0, fuse: -1, fresh: false, ...extra });
const floorY = (n: number): number => JAR.jarHeight - discRadius(n);
const withHeld = (held: number, discs: Disc[] = [], obstacles: readonly Obstacle[] = [], extra: Partial<TumbleState> = {}): TumbleState => ({
  ...startTumble(1, { ...ENDLESS, obstacles }),
  held,
  discs,
  nextId: 1000,
  ...extra,
});
const shelf = (x1: number, y1: number, x2: number, y2: number, r = 2): Obstacle => ({ x1, y1, x2, y2, r });
const peg = (x: number, y: number, r = 3): Obstacle => shelf(x, y, x, y, r);
/** Velocity of `speed` at `degrees` clockwise from straight right (90 is straight down). */
const toward = (degrees: number, speed: number): [number, number] => [Math.cos((degrees * Math.PI) / 180) * speed, Math.sin((degrees * Math.PI) / 180) * speed];
/** Distance from (x, y) to an obstacle's core segment. */
function coreDistance(o: Obstacle, x: number, y: number): number {
  const sx = o.x2 - o.x1;
  const sy = o.y2 - o.y1;
  const length2 = sx * sx + sy * sy;
  const along = length2 > 0 ? Math.min(1, Math.max(0, ((x - o.x1) * sx + (y - o.y1) * sy) / length2)) : 0;
  return Math.hypot(o.x1 + sx * along - x, o.y1 + sy * along - y);
}
const overlapOf = (a: Disc, b: Disc): number => a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y);
const asleep = (state: TumbleState): boolean => state.discs.every((d) => d.calm >= JAR.sleepSteps);

/** The throws of a stage, one after another at the first moment each is allowed, then the run to its end. */
function play(stage: (typeof TRICK_SHOTS)[number], throws: readonly (readonly [number, number, number])[]): TumbleState {
  let state = startStage(stage);
  for (const [x, degrees, speed] of throws) {
    while (state.status === 'playing' && !canDrop(state)) state = stepTumble(state).state;
    const [vx, vy] = toward(degrees, speed);
    state = throwDisc(state, x, vx, vy);
    for (let i = 0; i < 900 && state.status === 'playing' && !asleep(state); i++) state = stepTumble(state).state;
  }
  for (let i = 0; i < 2400 && state.status === 'playing' && !asleep(state); i++) state = stepTumble(state).state;
  return state;
}

describe('throwing', () => {
  it('is a straight drop when the vector is zero or too short, exactly as dropping', () => {
    const state = startTumble(3);
    expect(throwDisc(state, 40, 0, 0)).toEqual(dropDisc(state, 40));
    expect(throwDisc(state, 40, JAR.throwMinSpeed / 2, 0)).toEqual(dropDisc(state, 40));
  });

  it('lets go of the held disc from the hold height with the velocity given, holds the speed to the maximum and keeps the disc fresh', () => {
    const state = startTumble(3);
    const [vx, vy] = toward(30, 200);
    const thrown = throwDisc(state, 40, vx, vy).discs[0];
    expect([thrown.x, thrown.y, thrown.fresh]).toEqual([40, JAR.holdY, true]);
    expect(Math.hypot(thrown.vx, thrown.vy)).toBeCloseTo(200, 6);
    expect(thrown.vy / thrown.vx).toBeCloseTo(Math.tan((30 * Math.PI) / 180), 6);
    const fast = throwDisc(state, 40, 1e6, 0).discs[0];
    expect(Math.hypot(fast.vx, fast.vy)).toBeCloseTo(JAR.throwMaxSpeed, 6);
    expect(JAR.throwMaxSpeed).toBeLessThanOrEqual(JAR.maxSpeed);
  });

  it('is a drop for every purpose that is not the flight: it takes a disc from the hand, starts the cooldown and refuses what a drop refuses', () => {
    const state = startTumble(3);
    const after = throwDisc(state, 40, 100, 50);
    expect([after.held, after.next, after.drops, after.cooldown]).toEqual([state.next, state.later, 1, JAR.cooldownSteps]);
    expect(throwDisc(after, 40, 100, 50)).toBe(after);
    for (const bad of [NaN, Infinity]) {
      expect(throwDisc(state, bad, 100, 50)).toBe(state);
      expect(throwDisc(state, 40, bad, 50)).toBe(state);
      expect(throwDisc(state, 40, 100, bad)).toBe(state);
    }
  });

  it('is not counted as in danger until it touches something', () => {
    const state = throwDisc(startTumble(3), 50, 0, 200);
    expect(advance(state, 5).state.discs[0].fresh).toBe(true);
    expect(advance(state, 200).state.discs[0].fresh).toBe(false);
  });

  it('gives the same run for the same throws', () => {
    const a = play(TRICK_SHOTS[0], [[30, 100, 250], [60, 120, 300]]);
    expect(play(TRICK_SHOTS[0], [[30, 100, 250], [60, 120, 300]])).toEqual(a);
  });
});

describe('the preview', () => {
  const pile = (): TumbleState => withHeld(4, [disc(1, 3, 20, floorY(3), { calm: JAR.sleepSteps }), disc(2, 5, 80, floorY(5), { calm: JAR.sleepSteps })]);

  it('marks the disc where the engine puts it until it first meets another disc, bouncing off the wall on the way', () => {
    const state = pile();
    for (const [x, degrees, speed] of [[40, 40, 200], [60, 150, 300], [50, 90, 0], [30, 20, 120]] as const) {
      const [vx, vy] = toward(degrees, speed);
      const marks = throwPath(state, x, vx, vy);
      expect(marks.length).toBeGreaterThan(8);
      let run = speed === 0 ? dropDisc(state, x) : throwDisc(state, x, vx, vy);
      let compared = 0;
      for (let i = 1; i < marks.length; i++) {
        let met = false;
        for (let k = 0; k < JAR.previewEvery; k++) {
          run = stepTumble(run).state;
          const flying = run.discs[run.discs.length - 1];
          if (run.discs.slice(0, -1).some((d) => Math.hypot(d.x - flying.x, d.y - flying.y) < d.r + flying.r + 1.5)) met = true;
        }
        if (met) break;
        const flying = run.discs[run.discs.length - 1];
        expect([i, flying.x, flying.y].map((v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v))).toEqual([i, Math.round(marks[i].x * 1e6) / 1e6, Math.round(marks[i].y * 1e6) / 1e6]);
        compared += 1;
      }
      expect(compared).toBeGreaterThan(5);
    }
  });

  it('stops a few marks after the first wall it meets, and after the step limit when it meets none', () => {
    const state = pile();
    const wall = throwPath(state, 90, ...toward(0, 300));
    const last = wall[wall.length - 1];
    expect(wall.length).toBeLessThan(JAR.previewSteps / JAR.previewEvery);
    expect(last.x).toBeLessThan(JAR.jarWidth);
    const lob = throwPath(state, 50, ...toward(-90, 200));
    expect(lob.length).toBeGreaterThan(wall.length);
    expect(throwPath(state, 50, 0, 0).length).toBeGreaterThan(3);
  });

  it('is empty with no disc in hand and for numbers that are not finite', () => {
    expect(throwPath({ ...pile(), held: 0 }, 50, 100, 100)).toEqual([]);
    expect(throwPath(pile(), NaN, 100, 100)).toEqual([]);
    expect(throwPath(pile(), 50, Infinity, 100)).toEqual([]);
  });

  it('bounces off obstacles too', () => {
    const state = withHeld(4, [], [shelf(0, 100, 100, 100)]);
    const marks = throwPath(state, 50, ...toward(90, 250));
    expect(Math.max(...marks.map((m) => m.y))).toBeLessThan(100 - discRadius(4));
  });
});

describe('the play area', () => {
  /** Whether a disc ever leaves the jar, the ceiling or an obstacle in `steps` steps. */
  function strays(start: TumbleState, steps: number): string | null {
    let state = start;
    const obstacles = state.config.obstacles ?? [];
    for (let i = 0; i < steps; i++) {
      state = stepTumble(state).state;
      for (const d of state.discs) {
        if (d.x < d.r - 1e-6 || d.x > state.config.jarWidth - d.r + 1e-6 || d.y > JAR.jarHeight - d.r + 1e-6 || d.y < JAR.ceilingY + d.r - 1e-6) return `step ${i}: disc ${d.id} left the jar at ${d.x}, ${d.y}`;
        for (const o of obstacles) if (coreDistance(o, d.x, d.y) < d.r + o.r - 2) return `step ${i}: disc ${d.id} is inside an obstacle at ${d.x}, ${d.y}`;
        if (Math.hypot(d.vx, d.vy) > JAR.maxSpeed + 1e-6) return `step ${i}: disc ${d.id} is too fast`;
      }
    }
    return null;
  }

  it('holds a disc thrown at full speed from close range against the walls, the floor, the ceiling, a peg and a shelf, for the lightest and the heaviest', () => {
    const faults: string[] = [];
    const obstacles = [peg(50, 90, 3), shelf(10, 60, 40, 60), shelf(60, 120, 90, 130, 1.5)];
    for (const n of [1, 9]) {
      for (let degrees = 0; degrees < 360; degrees += 15) {
        for (const x of [discRadius(n), 20, 50, 80, JAR.jarWidth - discRadius(n)]) {
          const [vx, vy] = toward(degrees, JAR.throwMaxSpeed);
          const fault = strays(throwDisc(withHeld(n, [], obstacles), x, vx, vy), 360);
          if (fault) faults.push(`n ${n} x ${x} at ${degrees}: ${fault}`);
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it('holds the thinnest obstacle against a disc thrown straight at it from a hair away', () => {
    const faults: string[] = [];
    const targets: [string, Obstacle, number, number][] = [
      ['peg', peg(50, 40, 1), 50, 40],
      ['shelf', shelf(30, 40, 70, 40, 1), 50, 40],
    ];
    for (const n of [1, 5, 9]) {
      for (const [label, o, tx, ty] of targets) {
        for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0], [0.7, -0.7]]) {
          const gap = discRadius(n) + o.r + 0.3;
          const start = withHeld(n, [disc(1, n, tx + dx * gap, ty + dy * gap)], [o]);
          const into = toward((Math.atan2(-dy, -dx) * 180) / Math.PI, JAR.maxSpeed);
          const state: TumbleState = { ...start, discs: [{ ...start.discs[0], vx: into[0], vy: into[1] }] };
          const fault = strays(state, 200);
          if (fault) faults.push(`${label} n ${n} from ${dx},${dy}: ${fault}`);
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it('holds a disc thrown at full speed at the ends of a shelf and of a ramp, from every side, and at the wall behind a shelf end', () => {
    const faults: string[] = [];
    const ends: [string, Obstacle][] = [
      ['shelf', shelf(30, 70, 70, 70)],
      ['ramp', shelf(20, 50, 80, 90)],
      ['divider', shelf(50, 60, 50, 150)],
      ['wall shelf', shelf(0, 70, 40, 70)],
    ];
    for (const n of [1, 5, 9]) {
      for (const [label, o] of ends) {
        for (const [px, py] of [[o.x1, o.y1], [o.x2, o.y2]]) {
          for (let degrees = 0; degrees < 360; degrees += 30) {
            // Start a short way from the end cap on the side the throw comes from, aimed at the cap.
            const [dx, dy] = toward(degrees + 180, 1);
            const gap = discRadius(n) + o.r + 6;
            const x = Math.min(JAR.jarWidth - discRadius(n), Math.max(discRadius(n), px + dx * gap));
            const y = Math.min(JAR.jarHeight - discRadius(n), Math.max(discRadius(n) + JAR.ceilingY, py + dy * gap));
            if (coreDistance(o, x, y) < discRadius(n) + o.r + 1) continue;
            const [vx, vy] = toward(degrees, JAR.maxSpeed);
            const start = withHeld(n, [disc(1, n, x, y, { vx, vy })], [o]);
            const fault = strays(start, 120);
            if (fault) faults.push(`${label} end ${px},${py} n ${n} at ${degrees}: ${fault}`);
          }
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it('holds discs bounced up above the jar under the ceiling, the side walls reaching up to it', () => {
    const blast = withHeld(3, [disc(1, 3, 50, 20, { vy: -JAR.maxSpeed }), disc(2, 6, 10, 15, { vx: -300, vy: -300 })]);
    expect(strays(blast, 300)).toBeNull();
    const top = advance(blast, 40).state;
    expect(Math.min(...top.discs.map((d) => d.y - d.r))).toBeGreaterThanOrEqual(JAR.ceilingY - 1e-6);
  });
});

describe('obstacles', () => {
  it('stop a dropped disc, which rests on a shelf, sleeps there and holds', () => {
    const state = withHeld(4, [], [shelf(20, 100, 80, 100)]);
    const end = advance(dropDisc(state, 50), 600).state;
    const d = end.discs[0];
    expect(d.calm).toBe(JAR.sleepSteps);
    expect(d.y).toBeCloseTo(100 - 2 - discRadius(4), 0);
    const later = advance(end, 600).state.discs[0];
    expect([later.x, later.y]).toEqual([d.x, d.y]);
  });

  it('roll a disc along a shelf and let it fall off the end', () => {
    const r = discRadius(4);
    const start = withHeld(4, [disc(1, 4, 30, 100 - 2 - r, { vx: 120, spin: 120 / r })], [shelf(20, 100, 60, 100)]);
    let state = start;
    let onShelf = 0;
    for (let i = 0; i < 400; i++) {
      state = stepTumble(state).state;
      if (Math.abs(state.discs[0].y - (100 - 2 - r)) < 0.5 && state.discs[0].x > 40) onShelf += 1;
    }
    const d = state.discs[0];
    expect(onShelf).toBeGreaterThan(3);
    expect(d.y).toBeGreaterThan(100);
    expect(d.x).toBeGreaterThan(55);
  });

  it('roll a disc down a ramp and off its low end, and hold one that lands on a very gentle slope, asleep', () => {
    const ramp = (degrees: number): Obstacle => shelf(20, 60, 80, 60 + Math.tan((degrees * Math.PI) / 180) * 60);
    const rolled = advance(dropDisc(withHeld(4, [], [ramp(15)]), 50), 900).state.discs[0];
    expect([rolled.y > 130, rolled.calm]).toEqual([true, JAR.sleepSteps]);
    expect(rolled.x).toBeGreaterThan(70);
    const gentle = advance(dropDisc(withHeld(4, [], [ramp(3)]), 50), 900).state.discs[0];
    expect([gentle.calm, gentle.y < 60, Math.abs(gentle.x - 50) < 5]).toEqual([JAR.sleepSteps, true, true]);
  });

  it('hold a disc that rests between two pegs, asleep, where it was put', () => {
    const r = discRadius(5);
    const rest = 100 - Math.sqrt((r + 3) ** 2 - 8 ** 2);
    const start = withHeld(5, [disc(1, 5, 52, rest)], [peg(44, 100, 3), peg(60, 100, 3)]);
    const end = advance(start, 400).state.discs[0];
    expect([end.calm, Math.abs(end.x - 52) < 0.3, Math.abs(end.y - rest) < 0.3]).toEqual([JAR.sleepSteps, true, true]);
  });

  it('are not removed by a burst, and a disc dropped onto one lands at the height `dropLanding` says', () => {
    const state = withHeld(4, [], [shelf(20, 100, 80, 100), peg(10, 70, 3)]);
    const landing = dropLanding(state, 50);
    expect(landing).toBeCloseTo(100 - 2 - discRadius(4), 0);
    expect(dropLanding(state, 10)).toBeCloseTo(70 - 3 - discRadius(4), 0);
    expect(dropLanding(withHeld(4), 50)).toBeCloseTo(floorY(4), 6);
    const ten = withHeld(4, [disc(1, 10, 50, floorY(10), { fuse: 1 })], [peg(10, 70, 3)]);
    expect(advance(ten, 3).state.config.obstacles).toEqual([peg(10, 70, 3)]);
  });

  it('let two discs wedged side by side between a wall and a divider, overlapping by more than the tolerance, sleep within the usual settling time', () => {
    // A 7 and a 3 in a channel 38 wide (the wall and the divider at x 40 of stage 12): their diameters add to 38.4, so they cannot stop overlapping.
    // A ledge under each and a lid over them keep them from sliding apart.
    const channel = [shelf(40, 112, 40, 150), shelf(0, 124.74, 20, 124.74), shelf(24, 121.69, 38, 121.69), shelf(0, 97.34, 38, 97.34)];
    const wedged = withHeld(1, [disc(1, 7, 11.7, 111.04), disc(2, 3, 30.51, 112.19)], channel);
    expect(overlapOf(wedged.discs[0], wedged.discs[1])).toBeGreaterThan(0.3);
    let state = wedged;
    let slept = 0;
    for (let i = 1; i <= 600 && slept === 0; i++) {
      state = stepTumble(state).state;
      if (asleep(state)) slept = i;
    }
    expect(slept).toBeGreaterThan(0);
    expect(slept).toBeLessThanOrEqual(JAR.sleepSteps + 6);
    expect(overlapOf(state.discs[0], state.discs[1])).toBeGreaterThan(0.3);
  });

  it('give a stage its starting discs where they are set down, at rest', () => {
    for (const stage of TRICK_SHOTS) {
      const state = startStage(stage);
      expect(state.discs).toHaveLength(stage.start.length);
      expect(state.discs.every((d) => d.calm >= JAR.sleepSteps && !d.fresh)).toBe(true);
      for (const [i, s] of stage.start.entries()) expect(Math.hypot(state.discs[i].x - s.x, (state.discs[i].y - (s.y ?? state.discs[i].y)))).toBeLessThan(1.5);
      expect(state.dangerSteps).toBe(0);
    }
  });
});

describe('a config without obstacles', () => {
  it('plays as it did: a stage config has no obstacles key unless the stage has obstacles', () => {
    expect('obstacles' in stageConfig(STAGES[0])).toBe(false);
    const config: TumbleConfig = stageConfig(STAGES[0]);
    expect(config.obstacles).toBeUndefined();
  });
});
