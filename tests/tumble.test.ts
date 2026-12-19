import { describe, expect, it } from 'vitest';
import { createRng } from '../src/engine/rng.ts';
import { RULES } from '../src/engine/rules.ts';
import {
  advance,
  burning,
  canDrop,
  clampDropX,
  type Disc,
  discRadius,
  discsLeft,
  dropDisc,
  ENDLESS,
  startTumble,
  stepTumble,
  topSpeed,
  type TumbleConfig,
  type TumbleState,
  tumbleStars,
} from '../src/engine/tumble.ts';

const JAR = RULES.tumble;

const disc = (id: number, n: number, x: number, y: number, extra: Partial<Disc> = {}): Disc => ({ id, n, x, y, vx: 0, vy: 0, calm: 0, fuse: -1, fresh: false, ...extra });
const floorY = (n: number): number => JAR.jarHeight - discRadius(n);
const withDiscs = (discs: Disc[], extra: Partial<TumbleState> = {}, config: TumbleConfig = ENDLESS): TumbleState => ({ ...startTumble(1, config), discs, nextId: 1000, ...extra });
/** A stage's rules around its goal and budget, on the endless jar. */
const stage = (goal: TumbleConfig['goal'], budget: number | null, extra: Partial<TumbleConfig> = {}): TumbleConfig => ({ ...ENDLESS, goal, budget, stars: [4, 7], ...extra });
const asleep = (state: TumbleState): boolean => state.discs.every((d) => d.calm >= JAR.sleepSteps);

/** A run of random drops: one every `gap` steps at x from the seeded stream, stopping at the end of the run. */
function playRandom(seed: number, drops: number, gap: number, each?: (state: TumbleState) => void): TumbleState {
  const rng = createRng(seed ^ 0x9e3779b9);
  let state = startTumble(seed);
  for (let i = 0; i < drops && state.status === 'playing'; i++) {
    state = dropDisc(state, rng.next() * JAR.jarWidth);
    for (let k = 0; k < gap && state.status === 'playing'; k++) {
      state = stepTumble(state).state;
      each?.(state);
    }
  }
  return state;
}

const overlap = (a: Disc, b: Disc): number => discRadius(a.n) + discRadius(b.n) - Math.hypot(a.x - b.x, a.y - b.y);
const inside = (d: Disc): boolean => {
  const r = discRadius(d.n);
  return d.x >= r - 1e-6 && d.x <= JAR.jarWidth - r + 1e-6 && d.y <= JAR.jarHeight - r + 1e-6;
};

describe('a new run', () => {
  it('holds three numbers from 1 to the highest drop, an empty jar and no score', () => {
    const state = startTumble(7);
    expect(state.discs).toEqual([]);
    for (const n of [state.held, state.next, state.later]) expect(n >= 1 && n <= ENDLESS.dropWeights.length).toBe(true);
    expect([state.score, state.tens, state.status, canDrop(state)]).toEqual([0, 0, 'playing', true]);
  });

  it('is the same for the same seed and different for another', () => {
    expect(startTumble(7)).toEqual(startTumble(7));
    const draws = (seed: number) => Array.from({ length: 20 }, (_, i) => startTumble(seed + i).held);
    expect(draws(1)).not.toEqual(draws(100));
  });
});

describe('dropping', () => {
  it('puts the held disc above the jar at a clamped x, advances the held and next numbers, and starts the cooldown', () => {
    const before = startTumble(3);
    const after = dropDisc(before, -50);
    expect(after.discs).toHaveLength(1);
    expect(after.discs[0].n).toBe(before.held);
    expect(after.discs[0].x).toBe(clampDropX(JAR.jarWidth, before.held, 0));
    expect(after.discs[0].x).toBe(discRadius(before.held));
    expect(after.discs[0].y).toBeLessThanOrEqual(0);
    expect([after.held, after.next]).toEqual([before.next, before.later]);
    expect(after.cooldown).toBe(JAR.cooldownSteps);
    expect(dropDisc(startTumble(3), 1e9).discs[0].x).toBe(JAR.jarWidth - discRadius(before.held));
  });

  it('refuses a drop at an x that is not a finite number', () => {
    const state = startTumble(3);
    for (const x of [NaN, Infinity, -Infinity]) expect(dropDisc(state, x)).toBe(state);
  });

  it('does nothing during the cooldown, and again once it has run out', () => {
    const first = dropDisc(startTumble(3), 50);
    expect(dropDisc(first, 20)).toBe(first);
    const later = advance(first, JAR.cooldownSteps).state;
    expect(canDrop(later)).toBe(true);
    expect(dropDisc(later, 20).discs).toHaveLength(2);
  });

  it('draws only numbers from 1 to the highest drop', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 400; seed++) seen.add(startTumble(seed).held);
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: ENDLESS.dropWeights.length }, (_, i) => i + 1));
  });
});

describe('merging', () => {
  it('turns two equal discs that touch into the next number at their midpoint, with a point score', () => {
    const r = discRadius(3);
    const start = withDiscs([disc(1, 3, 40, floorY(3)), disc(2, 3, 40 + 2 * r, floorY(3))]);
    const { state, events } = stepTumble(start);
    expect(state.discs.map((d) => d.n)).toEqual([4]);
    expect(state.discs[0].x).toBeCloseTo(40 + r, 0);
    expect(events.filter((e) => e.kind === 'merge')).toHaveLength(1);
    expect(state.score).toBe(JAR.mergeScore[3]);
    expect(state.highest).toBe(4);
  });

  it('leaves unequal discs alone, however long they touch', () => {
    const start = withDiscs([disc(1, 3, 40, floorY(3)), disc(2, 4, 40 + discRadius(3) + discRadius(4), floorY(4))]);
    const end = advance(start, 400).state;
    expect(end.discs.map((d) => d.n).sort()).toEqual([3, 4]);
    expect(end.score).toBe(0);
  });

  it('merges two dropped equal discs that land on each other', () => {
    let state: TumbleState = { ...startTumble(1), held: 2, next: 2 };
    state = dropDisc(state, 50);
    state = advance(state, JAR.cooldownSteps).state;
    state = dropDisc(state, 50);
    state = advance(state, 400).state;
    expect(state.discs.map((d) => d.n)).toEqual([3]);
  });

  it('merges a disc at most once a step, so three equal discs leave one pair merged', () => {
    const r = discRadius(1);
    const start = withDiscs([disc(1, 1, 30, floorY(1)), disc(2, 1, 30 + 2 * r, floorY(1)), disc(3, 1, 30 + 4 * r, floorY(1))]);
    const { state } = stepTumble(start);
    expect(state.discs.map((d) => d.n).sort()).toEqual([1, 2]);
  });

  it('counts consecutive merges as a chain whose later links score more', () => {
    const r1 = discRadius(1);
    // A 2 resting in the valley between two 1s: the merged 2 grows into it.
    const valley = floorY(1) - Math.sqrt((r1 + discRadius(2)) ** 2 - r1 ** 2);
    const start = withDiscs([disc(1, 1, 40, floorY(1)), disc(2, 1, 40 + 2 * r1, floorY(1)), disc(3, 2, 40 + r1, valley)]);
    const { state, events } = advance(start, 6);
    const chains = events.flatMap((e) => (e.kind === 'merge' ? [e.chain] : []));
    expect(chains).toEqual([1, 2]);
    expect(state.longestChain).toBe(2);
    expect(state.score).toBe(JAR.mergeScore[1] * 1 + JAR.mergeScore[2] * 2);
    expect(advance(state, JAR.chainWindow + 5).state.chain).toBe(0);
  });

  it('shoves the discs near a merge', () => {
    const r = discRadius(2);
    const start = withDiscs([disc(1, 2, 40, floorY(2)), disc(2, 2, 40 + 2 * r, floorY(2)), disc(3, 6, 40 + 2 * r + 25, floorY(6), { calm: JAR.sleepSteps })]);
    const { state } = stepTumble(start);
    const bystander = state.discs.find((d) => d.n === 6);
    expect(bystander?.vx).toBeGreaterThan(5);
  });
});

describe('the ten', () => {
  it('starts a fuse when a 10 is made and bursts it when the fuse runs out', () => {
    const r = discRadius(9);
    const start = withDiscs([disc(1, 9, 30, floorY(9)), disc(2, 9, 30 + 2 * r, floorY(9))]);
    const made = stepTumble(start);
    expect(made.state.discs.map((d) => d.n)).toEqual([10]);
    expect(made.state.discs[0].fuse).toBeGreaterThan(0);
    const burst = advance(made.state, JAR.fuseSteps);
    expect(burst.state.discs).toEqual([]);
    expect(burst.state.tens).toBe(1);
    expect(burst.events.filter((e) => e.kind === 'burst')).toHaveLength(1);
  });

  it('removes the discs within the blast radius and no others, and shoves those just outside', () => {
    const ten = disc(1, 10, 50, floorY(10), { fuse: 4 });
    const near = disc(2, 2, 50 - (JAR.blastRadius - 3), floorY(2), { calm: JAR.sleepSteps });
    const edge = disc(3, 3, 50 + (JAR.blastRadius - 2), floorY(3), { calm: JAR.sleepSteps });
    const far = disc(4, 1, 50 + JAR.blastRadius + 4, floorY(1), { calm: JAR.sleepSteps });
    const start = withDiscs([ten, near, edge, far]);
    const early = advance(start, 3);
    expect(early.state.discs).toHaveLength(4);
    const done = stepTumble(early.state);
    expect(done.state.discs.map((d) => d.id)).toEqual([4]);
    expect(done.state.discs[0].vx).toBeGreaterThan(0);
    expect(done.state.tens).toBe(1);
    expect(done.state.score).toBe(JAR.burstScore + 2 * JAR.burstDiscScore);
    const burst = done.events.find((e) => e.kind === 'burst');
    expect(burst && burst.kind === 'burst' ? burst.cleared.map((c) => c.n) : []).toEqual([10, 2, 3]);
  });
});

describe('the end of a run', () => {
  /** The danger line moved to just above the floor, so any disc at rest is over it. */
  const LOW: TumbleConfig = { ...ENDLESS, dangerY: JAR.jarHeight - 3 };

  it('ends only after a landed disc has stayed over the line for the grace period, and never for the disc just dropped', () => {
    let state = dropDisc({ ...startTumble(2, LOW), held: 3 }, 50);
    let firstDanger = -1;
    let endedAt = -1;
    for (let i = 1; i <= 2000 && endedAt < 0; i++) {
      const before = state.dangerSteps;
      state = stepTumble(state).state;
      if (state.dangerSteps > 0 && firstDanger < 0) firstDanger = i;
      if (state.status === 'overflow') endedAt = i;
      else expect(state.dangerSteps).toBeLessThanOrEqual(JAR.graceSteps);
      if (state.status === 'playing' && state.discs[0].fresh) expect(state.dangerSteps).toBe(0);
      expect(state.dangerSteps === 0 || state.dangerSteps === before + 1).toBe(true);
    }
    expect(firstDanger).toBeGreaterThan(20);
    expect(endedAt).toBe(firstDanger + JAR.graceSteps);
    expect(state.status).toBe('overflow');
  });

  it('reports the danger starting and stopping', () => {
    const start = withDiscs([disc(1, 3, 50, floorY(3), { calm: JAR.sleepSteps })], {}, LOW);
    const first = stepTumble(start);
    expect(first.events).toContainEqual({ kind: 'danger', on: true });
    expect(stepTumble(first.state).events).toEqual([]);
  });

  it('does not count a disc whose top is under the line', () => {
    const start = withDiscs([disc(1, 3, 50, floorY(3), { calm: JAR.sleepSteps })]);
    expect(advance(start, 50).state.dangerSteps).toBe(0);
  });

  it('refuses a drop onto a full jar and ends the run', () => {
    const grid: Disc[] = [];
    for (let i = 0; i < JAR.maxDiscs; i++) grid.push(disc(i + 1, 1 + (i % 2), 10 + (i % 6) * 16, 20 + Math.floor(i / 6) * 16, { calm: JAR.sleepSteps }));
    const full = withDiscs(grid);
    const after = dropDisc(full, 50);
    expect(after.status).toBe('overflow');
    expect(after.discs).toHaveLength(JAR.maxDiscs);
    expect(dropDisc(after, 50)).toBe(after);
  });

  it('keeps stepping a finished run still', () => {
    for (const status of ['overflow', 'out-of-discs'] as const) {
      const lost = { ...startTumble(1), status };
      expect(stepTumble(lost)).toEqual({ state: lost, events: [] });
    }
  });
});

describe('the physics', () => {
  it('gives the same run for the same seed and drops, step for step, after thousands of steps', () => {
    const a = playRandom(11, 30, 150);
    const b = playRandom(11, 30, 150);
    expect(a.steps).toBeGreaterThan(2000);
    expect(b).toEqual(a);
    expect(playRandom(12, 30, 150)).not.toEqual(a);
  });

  it('keeps every disc inside the walls and above the floor with finite numbers, and never lets a settled pile overlap', () => {
    const faults: string[] = [];
    for (let seed = 1; seed <= 5; seed++) {
      playRandom(seed * 17, 40, 130, (state) => {
        for (const d of state.discs) {
          if (!Number.isFinite(d.x + d.y + d.vx + d.vy)) faults.push(`seed ${seed} step ${state.steps}: not finite`);
          else if (!inside(d)) faults.push(`seed ${seed} step ${state.steps}: disc ${d.id} outside at ${d.x},${d.y}`);
          else if (Math.hypot(d.vx, d.vy) > JAR.maxSpeed + 1e-6) faults.push(`seed ${seed} step ${state.steps}: too fast`);
        }
        if (state.steps % 5 === 0 && state.discs.every((d) => d.calm >= JAR.sleepSteps)) {
          for (let i = 0; i < state.discs.length; i++) {
            for (let j = i + 1; j < state.discs.length; j++) {
              if (overlap(state.discs[i], state.discs[j]) >= 0.25) faults.push(`seed ${seed} step ${state.steps}: settled discs overlap`);
            }
          }
        }
      });
    }
    expect(faults).toEqual([]);
  });

  it('keeps a disc dropped from the top inside the jar and on the floor, whatever its number', () => {
    for (let n = 1; n <= ENDLESS.dropWeights.length; n++) {
      const end = advance(dropDisc({ ...startTumble(1), held: n }, 50), 500).state;
      expect(end.discs[0].y).toBeCloseTo(floorY(n), 1);
      expect(topSpeed(end)).toBe(0);
    }
  });

  it('bounces a hard landing and then lies still', () => {
    let state = dropDisc({ ...startTumble(1), held: 3 }, 50);
    let low = -Infinity;
    let rebounded = false;
    for (let i = 0; i < 400; i++) {
      state = stepTumble(state).state;
      const y = state.discs[0].y;
      if (y > low) low = y;
      else if (state.discs[0].vy < -5 && y > floorY(3) - 20) rebounded = true;
    }
    expect(rebounded).toBe(true);
    expect(topSpeed(state)).toBe(0);
  });

  it('brings a pile to rest within a bounded number of steps', () => {
    const rng = createRng(5);
    let state = startTumble(5);
    for (let i = 0; i < 14; i++) {
      state = dropDisc(state, rng.next() * JAR.jarWidth);
      state = advance(state, JAR.cooldownSteps).state;
    }
    state = advance(state, 900).state;
    expect(state.status).toBe('playing');
    expect(topSpeed(state)).toBeLessThan(1);
  });

  it('never has more discs than the cap over a long run', () => {
    let most = 0;
    playRandom(99, 150, 90, (state) => {
      most = Math.max(most, state.discs.length);
    });
    expect(most).toBeLessThanOrEqual(JAR.maxDiscs);
  });
});

describe('a stage: its discs', () => {
  const weights = [1, 1, 1, 1, 1, 1, 1, 1];

  /** The numbers held over a run that drops every disc at `aim`, and what was shown after each. */
  function dealt(config: TumbleConfig, seed: number, aim: number): { held: number[]; next: number[]; later: number[] } {
    let state = startTumble(seed, config);
    const seen = { held: [] as number[], next: [] as number[], later: [] as number[] };
    for (let i = 0; i < (config.budget ?? 0); i++) {
      seen.held.push(state.held);
      seen.next.push(state.next);
      seen.later.push(state.later);
      state = { ...dropDisc(state, aim), cooldown: 0 };
    }
    return seen;
  }

  it('are the same in the same order from the same seed wherever they are dropped, and differ with the seed', () => {
    const config = stage({ n: 9, count: 1 }, 14, { dropWeights: weights });
    const left = dealt(config, 5, 20);
    expect(left.held).toHaveLength(14);
    expect(dealt(config, 5, 80).held).toEqual(left.held);
    expect(dealt(config, 6, 20).held).not.toEqual(left.held);
  });

  it('show the next two, which become the held disc in turn', () => {
    const seen = dealt(stage({ n: 9, count: 1 }, 14, { dropWeights: weights }), 9, 50);
    for (let i = 0; i + 2 < seen.held.length; i++) {
      expect(seen.next[i]).toBe(seen.held[i + 1]);
      expect(seen.later[i]).toBe(seen.held[i + 2]);
    }
  });

  it('only come from the numbers the weights allow', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 60; seed++) seen.add(startTumble(seed, stage(null, null, { dropWeights: [0, 0, 5, 0, 2] })).held);
    expect([...seen].sort()).toEqual([3, 5]);
  });

  it('run out with the budget: nothing is held after the last, and no drop is allowed', () => {
    let state = startTumble(3, stage({ n: 9, count: 1 }, 3));
    expect([state.held, state.next, state.later].every((n) => n > 0)).toBe(true);
    expect(discsLeft(state)).toBe(3);
    state = advance(dropDisc(state, 50), JAR.cooldownSteps).state;
    expect([state.held > 0, state.next > 0, state.later]).toEqual([true, true, 0]);
    state = advance(dropDisc(state, 50), JAR.cooldownSteps).state;
    state = advance(dropDisc(state, 50), JAR.cooldownSteps).state;
    expect([state.held, state.next, state.later, discsLeft(state), canDrop(state)]).toEqual([0, 0, 0, 0, false]);
    expect(dropDisc(state, 50)).toBe(state);
  });

  it('have no limit in the endless jar', () => {
    expect(discsLeft(startTumble(3))).toBeNull();
  });

  it('start the stage resting in the jar: placed without overlap, nothing merged, and the deal untouched', () => {
    const start = [
      { n: 5, x: 20 },
      { n: 3, x: 50 },
      { n: 6, x: 80 },
      { n: 4, x: 35 },
    ];
    const config = stage({ n: 9, count: 1 }, 10, { start });
    const state = startTumble(7, config);
    expect(state.discs.map((d) => d.n).sort()).toEqual([3, 4, 5, 6]);
    expect([state.steps, state.drops, state.made, state.score, state.dangerSteps, state.status]).toEqual([0, 0, 0, 0, 0, 'playing']);
    expect(asleep(state)).toBe(true);
    for (const [i, a] of state.discs.entries()) {
      expect(inside(a)).toBe(true);
      expect(a.fresh).toBe(false);
      for (const b of state.discs.slice(i + 1)) expect(overlap(a, b)).toBeLessThan(0.25);
    }
    const bare = startTumble(7, stage({ n: 9, count: 1 }, 10));
    expect([state.held, state.next, state.later]).toEqual([bare.held, bare.next, bare.later]);
    expect(startTumble(7, config)).toEqual(state);
  });

  it('fit a narrower jar: nothing leaves its walls', () => {
    const config = stage({ n: 9, count: 1 }, 10, { jarWidth: 60, start: [{ n: 6, x: 10 }, { n: 5, x: 50 }] });
    const end = advance(dropDisc(startTumble(2, config), 5), 400).state;
    for (const d of end.discs) expect(d.x >= discRadius(d.n) - 1e-6 && d.x <= 60 - discRadius(d.n) + 1e-6).toBe(true);
  });
});

describe('a stage: winning and losing', () => {
  const pair = (n: number, x = 30, ids = [1, 2]): Disc[] => [disc(ids[0], n, x, floorY(n)), disc(ids[1], n, x + 2 * discRadius(n), floorY(n))];

  it('is won when the goal number has been made, and not by making another number or being dealt it', () => {
    const config = stage({ n: 6, count: 1 }, 20);
    expect(stepTumble(withDiscs(pair(4), {}, config)).state).toMatchObject({ status: 'playing', made: 0 });
    expect(stepTumble(withDiscs([disc(1, 6, 50, floorY(6))], {}, config)).state).toMatchObject({ status: 'playing', made: 0 });
    expect(stepTumble(withDiscs(pair(5), {}, config)).state).toMatchObject({ status: 'won', made: 1 });
  });

  it('is won exactly when its goal count is met', () => {
    const config = stage({ n: 6, count: 2 }, 20);
    const once = stepTumble(withDiscs(pair(5), {}, config)).state;
    expect([once.status, once.made]).toEqual(['playing', 1]);
    const twice = stepTumble({ ...once, discs: [...once.discs, ...pair(5, 70, [11, 12])] }).state;
    expect([twice.status, twice.made]).toEqual(['won', 2]);
  });

  it('counts a goal met by a chain the last disc started', () => {
    const r1 = discRadius(1);
    const valley = floorY(1) - Math.sqrt((r1 + discRadius(2)) ** 2 - r1 ** 2);
    const discs = [disc(1, 1, 40, floorY(1)), disc(2, 1, 40 + 2 * r1, floorY(1)), disc(3, 2, 40 + r1, valley)];
    const state = withDiscs(discs, { drops: 5 }, stage({ n: 3, count: 1 }, 5));
    expect(discsLeft(state)).toBe(0);
    expect(advance(state, 20).state.status).toBe('won');
  });

  it('earns one star, two from its second threshold and three from its third, by the discs left over', () => {
    const won = (left: number): TumbleState => stepTumble(withDiscs(pair(5), { drops: 20 - left }, stage({ n: 6, count: 1 }, 20))).state;
    expect([0, 3, 4, 6, 7, 12].map((left) => tumbleStars(won(left)))).toEqual([1, 1, 2, 2, 3, 3]);
    expect(tumbleStars(withDiscs(pair(4), {}, stage({ n: 6, count: 1 }, 20)))).toBe(0);
    expect(discsLeft(won(7))).toBe(7);
  });

  it('goes on after a win so the made 10 bursts, and cannot be lost afterwards', () => {
    const config = stage({ n: 10, count: 1 }, 20, { dangerY: JAR.jarHeight - 3 });
    const won = stepTumble(withDiscs(pair(9), {}, config));
    expect(won.state.status).toBe('won');
    expect(burning(won.state)).toBe(true);
    const burst = advance(won.state, JAR.fuseSteps);
    expect(burst.events.filter((e) => e.kind === 'burst')).toHaveLength(1);
    expect(burning(burst.state)).toBe(false);
    expect(advance(burst.state, JAR.graceSteps * 2).state.status).toBe('won');
    expect(dropDisc(burst.state, 50)).toBe(burst.state);
  });

  it('is lost as out of discs once the last disc has come to rest with nothing pending, and not before', () => {
    let state = dropDisc(startTumble(3, stage({ n: 10, count: 1 }, 1)), 50);
    let fell = false;
    for (let i = 0; i < 2000 && state.status === 'playing'; i++) {
      state = stepTumble(state).state;
      if (state.status === 'playing' && !asleep(state)) fell = true;
    }
    expect(fell).toBe(true);
    expect(state.status).toBe('out-of-discs');
    expect(asleep(state) && !burning(state)).toBe(true);
    expect(stepTumble(state)).toEqual({ state, events: [] });
  });

  describe('the rest of a pile that never sleeps', () => {
    const config = stage({ n: 10, count: 1 }, 3);
    const awake = (extra: Partial<TumbleState>): TumbleState => withDiscs([disc(1, 4, 50, floorY(4))], { drops: 3, dropStep: 0, steps: JAR.restSteps + 4, restSince: 3, ...extra }, config);

    it('ends the wait when no disc has strayed from its mark for restSteps, however long it has been awake', () => {
      const still = awake({ restMarks: [{ id: 1, x: 50, y: floorY(4) }] });
      const end = stepTumble(still).state;
      expect(asleep(end)).toBe(false);
      expect(end.status).toBe('out-of-discs');
    });

    it('begins the wait again from the current positions when a disc is more than restShift from its mark', () => {
      const moved = awake({ restMarks: [{ id: 1, x: 50 + JAR.restShift * 2, y: floorY(4) }] });
      const next = stepTumble(moved).state;
      expect(next.status).toBe('playing');
      expect(next.restSince).toBe(next.steps);
      expect(next.restMarks).toEqual([{ id: 1, x: next.discs[0].x, y: next.discs[0].y }]);
    });

    it('lets a disc drift less than restShift without beginning again', () => {
      const drift = awake({ restMarks: [{ id: 1, x: 50 + JAR.restShift / 2, y: floorY(4) }] });
      expect(stepTumble(drift).state.status).toBe('out-of-discs');
    });

    it('begins the wait again when a merge happens, and ends it at once for a pile that sleeps', () => {
      const pairs = [disc(1, 4, 30, floorY(4)), disc(2, 4, 30 + 2 * discRadius(4), floorY(4)), disc(3, 2, 80, floorY(2))];
      const merging = withDiscs(pairs, { drops: 3, dropStep: 0, steps: JAR.restSteps + 4, restSince: 3, restMarks: pairs.map(({ id, x, y }) => ({ id, x, y })) }, config);
      const next = stepTumble(merging).state;
      expect([next.status, next.restSince, next.discs.length]).toEqual(['playing', next.steps, 2]);
      const sleeping = withDiscs([disc(1, 4, 50, floorY(4), { calm: JAR.sleepSteps })], { drops: 3, dropStep: 0, steps: 5 }, config);
      expect(stepTumble(sleeping).state.status).toBe('out-of-discs');
    });

    it('ends a pile that keeps moving restLimitSteps after the last drop, and not before', () => {
      const wander = (steps: number): TumbleState => awake({ steps, restSince: steps, restMarks: [{ id: 1, x: 80, y: floorY(4) }] });
      expect(stepTumble(wander(JAR.restLimitSteps - 1)).state.status).toBe('playing');
      expect(stepTumble(wander(JAR.restLimitSteps)).state.status).toBe('out-of-discs');
    });

    it('leaves no marks while the stage still has discs to drop', () => {
      const state = withDiscs([disc(1, 4, 50, floorY(4))], { drops: 1 }, config);
      expect(stepTumble(state).state.restMarks).toEqual([]);
    });
  });

  it('is not lost while a made 10 is still burning, and is lost once it has burst', () => {
    const config = stage({ n: 10, count: 2 }, 4);
    const start = withDiscs([disc(1, 10, 50, floorY(10), { fuse: 30, calm: JAR.sleepSteps })], { drops: 4, made: 1 }, config);
    const burning30 = advance(start, 25);
    expect(burning30.state.status).toBe('playing');
    const end = advance(burning30.state, 30);
    expect(end.events.some((e) => e.kind === 'burst')).toBe(true);
    expect(end.state.status).toBe('out-of-discs');
  });

  it('is lost as overflow, not out of discs, when the last disc rests over the line', () => {
    let state = dropDisc(startTumble(2, stage({ n: 10, count: 1 }, 1, { dangerY: JAR.jarHeight - 3 })), 50);
    for (let i = 0; i < 3000 && state.status === 'playing'; i++) state = stepTumble(state).state;
    expect(state.status).toBe('overflow');
  });

  it('is the same result for the same stage and the same drops', () => {
    const run = (): TumbleState => {
      const config = stage({ n: 7, count: 1 }, 12, { dropWeights: [1, 1, 1, 1] });
      const rng = createRng(4);
      let state = startTumble(11, config);
      while (state.status === 'playing' && discsLeft(state) !== 0) state = advance(dropDisc(state, rng.next() * 100), 70).state;
      return advance(state, 3000).state;
    };
    expect(run()).toEqual(run());
    expect(run().status).not.toBe('playing');
  });

  it('refuses a drop once the stage is won or lost', () => {
    const won = stepTumble(withDiscs(pair(5), {}, stage({ n: 6, count: 1 }, 20))).state;
    expect(canDrop(won)).toBe(false);
    expect(canDrop({ ...won, status: 'overflow' })).toBe(false);
  });
});
