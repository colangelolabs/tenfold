import { describe, expect, it } from 'vitest';
import { createRng } from '../src/engine/rng.ts';
import { RULES } from '../src/engine/rules.ts';
import {
  advance,
  canDrop,
  clampDropX,
  type Disc,
  discRadius,
  dropDisc,
  startTumble,
  stepTumble,
  topSpeed,
  type TumbleState,
} from '../src/engine/tumble.ts';

const JAR = RULES.tumble;

const disc = (id: number, n: number, x: number, y: number, extra: Partial<Disc> = {}): Disc => ({ id, n, x, y, vx: 0, vy: 0, calm: 0, fuse: -1, fresh: false, ...extra });
const floorY = (n: number): number => JAR.jarHeight - discRadius(n);
const withDiscs = (discs: Disc[], extra: Partial<TumbleState> = {}): TumbleState => ({ ...startTumble(1), discs, nextId: 1000, ...extra });

/** A run of random drops: one every `gap` steps at x from the seeded stream, stopping at the end of the run. */
function playRandom(seed: number, drops: number, gap: number, each?: (state: TumbleState) => void): TumbleState {
  const rng = createRng(seed ^ 0x9e3779b9);
  let state = startTumble(seed);
  for (let i = 0; i < drops && !state.over; i++) {
    state = dropDisc(state, rng.next() * JAR.jarWidth);
    for (let k = 0; k < gap && !state.over; k++) {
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
  it('holds two numbers from 1 to the highest drop, an empty jar and no score', () => {
    const state = startTumble(7);
    expect(state.discs).toEqual([]);
    for (const n of [state.held, state.next]) expect(n >= 1 && n <= JAR.dropMax).toBe(true);
    expect([state.score, state.tens, state.over, canDrop(state)]).toEqual([0, 0, false, true]);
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
    expect(after.discs[0].x).toBe(clampDropX(before.held, 0));
    expect(after.discs[0].x).toBe(discRadius(before.held));
    expect(after.discs[0].y).toBeLessThanOrEqual(0);
    expect(after.held).toBe(before.next);
    expect(after.cooldown).toBe(JAR.cooldownSteps);
    expect(dropDisc(startTumble(3), 1e9).discs[0].x).toBe(JAR.jarWidth - discRadius(before.held));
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
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: JAR.dropMax }, (_, i) => i + 1));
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
  /** Runs `body` with the danger line moved to just above the floor, so any disc at rest is over it. */
  function withLowLine(body: () => void): void {
    const rules = JAR as { dangerY: number };
    const saved = rules.dangerY;
    rules.dangerY = JAR.jarHeight - 3;
    try {
      body();
    } finally {
      rules.dangerY = saved;
    }
  }

  it('ends only after a landed disc has stayed over the line for the grace period, and never for the disc just dropped', () => {
    withLowLine(() => {
      let state = dropDisc({ ...startTumble(2), held: 3 }, 50);
      let firstDanger = -1;
      let endedAt = -1;
      for (let i = 1; i <= 2000 && endedAt < 0; i++) {
        const before = state.dangerSteps;
        state = stepTumble(state).state;
        if (state.dangerSteps > 0 && firstDanger < 0) firstDanger = i;
        if (state.over) endedAt = i;
        else expect(state.dangerSteps).toBeLessThanOrEqual(JAR.graceSteps);
        if (!state.over && state.discs[0].fresh) expect(state.dangerSteps).toBe(0);
        expect(state.dangerSteps === 0 || state.dangerSteps === before + 1).toBe(true);
      }
      expect(firstDanger).toBeGreaterThan(20);
      expect(endedAt).toBe(firstDanger + JAR.graceSteps);
      expect(state.over).toBe(true);
    });
  });

  it('reports the danger starting and stopping', () => {
    withLowLine(() => {
      const start = withDiscs([disc(1, 3, 50, floorY(3), { calm: JAR.sleepSteps })]);
      const first = stepTumble(start);
      expect(first.events).toContainEqual({ kind: 'danger', on: true });
      expect(stepTumble(first.state).events).toEqual([]);
    });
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
    expect(after.over).toBe(true);
    expect(after.discs).toHaveLength(JAR.maxDiscs);
    expect(dropDisc(after, 50)).toBe(after);
  });

  it('keeps stepping a finished run still', () => {
    const over = { ...startTumble(1), over: true };
    expect(stepTumble(over)).toEqual({ state: over, events: [] });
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
    for (let n = 1; n <= JAR.dropMax; n++) {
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
    expect(state.over).toBe(false);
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
