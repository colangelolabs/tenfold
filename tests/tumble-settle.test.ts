import { describe, expect, it } from 'vitest';
import { createRng } from '../src/engine/rng.ts';
import { RULES } from '../src/engine/rules.ts';
import { startStage, STAGES } from '../src/engine/tumble-stages.ts';
import { canDrop, type Disc, discRadius, discsLeft, dropDisc, stepTumble, type TumbleState } from '../src/engine/tumble.ts';
import { simple } from '../scripts/tumble/players.ts';

const JAR = RULES.tumble;
/** Steps past `restSteps` a verdict may take. */
const MARGIN = 60;
/** A speed that counts as carried, and the steps a disc may carry it while it does not move. */
const CARRIED = 20;
const FEW = 12;

/** Stage 6's pile, last disc dropped, in which a 4 holds the top speed while it sits wedged between a 6, a 7 and the shelf's end: it was found sitting still at 480 units a second, and the 8 beside it slid and back. [number, x, y, calm, vy] */
const WEDGE: readonly (readonly [number, number, number, number, number])[] = [
  [8, 62.999, 93, 24, 0],
  [8, 48.536, 137, 9, 0],
  [3, 7.5, 142.5, 24, 0],
  [4, 67.6, 141.6, 17, 0],
  [8, 13, 122.883, 0, 0],
  [6, 35.151, 119.51, 0, 0],
  [4, 31.62, 100.155, 0, 480],
  [7, 11.7, 98.142, 0, 0],
];

function wedgePile(): TumbleState {
  const stage = STAGES[5];
  const discs: Disc[] = WEDGE.map(([n, x, y, calm, vy], i) => ({ id: i + 1, n, x, y, vx: 0, vy, r: discRadius(n), angle: 0, spin: 0, calm, fuse: -1, fresh: false }));
  return { ...startStage(stage), discs, nextId: 100, drops: stage.budget, held: 0, next: 0, later: 0, steps: 5000, dropStep: 5000, cooldown: 0 };
}

/** The most steps in a row any disc of `state` carries more than `CARRIED` while it moves less than 0.1 in six steps, over `count` steps. */
function longestHover(start: TumbleState, count: number): number {
  const trail: ReadonlyMap<number, readonly [number, number]>[] = [];
  const streak = new Map<number, number>();
  let longest = 0;
  let state = start;
  for (let i = 0; i < count && state.status === 'playing'; i++) {
    state = stepTumble(state).state;
    trail.push(new Map(state.discs.map((d) => [d.id, [d.x, d.y]])));
    if (trail.length <= 6) continue;
    const before = trail[trail.length - 7];
    for (const d of state.discs) {
      const was = before.get(d.id);
      const stuck = d.calm < JAR.sleepSteps && was !== undefined && Math.hypot(d.vx, d.vy) > CARRIED && Math.hypot(d.x - was[0], d.y - was[1]) < 0.1;
      streak.set(d.id, stuck ? (streak.get(d.id) ?? 0) + 1 : 0);
      longest = Math.max(longest, streak.get(d.id) ?? 0);
    }
  }
  return longest;
}

describe('a pile wedged where discs cannot all rest', () => {
  it('reaches its verdict within the rest wait and a short margin, not at the 30 second limit', () => {
    let state = wedgePile();
    const from = state.steps;
    while (state.status === 'playing' && state.steps - from < JAR.restLimitSteps) state = stepTumble(state).state;
    expect(state.status).toBe('out-of-discs');
    expect(state.steps - from).toBeLessThanOrEqual(JAR.restSteps + MARGIN);
  });

  it('keeps no disc at a speed it does not move with: the 4 that held 480 units a second lets it go within a few steps', () => {
    expect(longestHover(wedgePile(), 300)).toBeLessThanOrEqual(FEW);
  });

  it('still bounces a disc that lands hard on the floor and on another disc', () => {
    const landing = (n: number, y: number, vy: number, other: Disc[]): number => {
      let state: TumbleState = { ...startStage(STAGES[0]), discs: [...other, { id: 9, n, x: 50, y, vx: 0, vy, r: discRadius(n), angle: 0, spin: 0, calm: 0, fuse: -1, fresh: false }], nextId: 100 };
      let rebound = 0;
      for (let i = 0; i < 40; i++) {
        state = stepTumble(state).state;
        rebound = Math.max(rebound, -(state.discs.find((d) => d.id === 9)?.vy ?? 0));
      }
      return rebound;
    };
    expect(landing(4, 120, 300, [])).toBeGreaterThan(60);
    const under: Disc = { id: 8, n: 8, x: 50, y: JAR.jarHeight - discRadius(8), vx: 0, vy: 0, r: discRadius(8), angle: 0, spin: 0, calm: JAR.sleepSteps, fuse: -1, fresh: false };
    expect(landing(3, 105, 300, [under])).toBeGreaterThan(60);
  });
});

describe('piles that settle on stage 6, played fast with the simple dropper', () => {
  // Seeded runs in which a disc once sat sliding to and fro for the whole 30 seconds, or carried a speed it did not move with.
  it.each([4, 24, 39])('reach their verdict before the limit and carry no speed they do not move with (run %i)', (k) => {
    const stage = STAGES[5];
    const rng = createRng(stage.number * 1000 + k * 77 + 'fast-simple'.length);
    const dropper = simple(3);
    let state = startStage(stage);
    let lastDrop = 0;
    let longest = 0;
    const trail: ReadonlyMap<number, readonly [number, number]>[] = [];
    const streak = new Map<number, number>();
    while (state.status === 'playing') {
      if (canDrop(state)) {
        rng.next(); // the draw that decided whether to throw, in the runs these seeds come from
        state = dropDisc(state, dropper(state, rng));
        lastDrop = state.steps;
      }
      state = stepTumble(state).state;
      if (discsLeft(state) !== 0) continue;
      trail.push(new Map(state.discs.map((d) => [d.id, [d.x, d.y]])));
      if (trail.length <= 6) continue;
      const before = trail[trail.length - 7];
      for (const d of state.discs) {
        const was = before.get(d.id);
        const stuck = d.calm < JAR.sleepSteps && was !== undefined && Math.hypot(d.vx, d.vy) > CARRIED && Math.hypot(d.x - was[0], d.y - was[1]) < 0.1;
        streak.set(d.id, stuck ? (streak.get(d.id) ?? 0) + 1 : 0);
        longest = Math.max(longest, streak.get(d.id) ?? 0);
      }
    }
    expect(longest).toBeLessThanOrEqual(FEW);
    if (state.status === 'out-of-discs') expect(state.steps - lastDrop).toBeLessThan(JAR.restLimitSteps);
  });
});
