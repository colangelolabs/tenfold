import { describe, expect, it } from 'vitest';
import { RULES } from '../src/engine/rules.ts';
import { STAGES, stageConfig, startStage } from '../src/engine/tumble-stages.ts';
import { createRng } from '../src/engine/rng.ts';
import { canDrop, discRadius, discsLeft, dropDisc, startTumble, stepTumble, type TumbleConfig, type TumbleState } from '../src/engine/tumble.ts';
import { play, random, simple } from '../scripts/tumble/players.ts';

const JAR = RULES.tumble;
/** How many attempts the simple player gets to win a stage before the test calls it unwinnable. */
const TRIES = 30;
/** The most discs a stage may give, so a stage takes minutes and not longer. */
const MAX_BUDGET = 80;

describe('the stage table', () => {
  it('numbers the stages from 1 and has a dozen to start', () => {
    expect(STAGES.map((s) => s.number)).toEqual(Array.from({ length: STAGES.length }, (_, i) => i + 1));
    expect(STAGES).toHaveLength(12);
  });

  it('gives every stage a goal in range, a budget, a width, star thresholds in order and its own seed', () => {
    for (const stage of STAGES) {
      const label = `stage ${stage.number}`;
      expect([label, stage.goal.n >= 2 && stage.goal.n <= RULES.target]).toEqual([label, true]);
      expect([label, Number.isInteger(stage.goal.count) && stage.goal.count >= 1 && stage.goal.count <= 3]).toEqual([label, true]);
      expect([label, Number.isInteger(stage.budget) && stage.budget > 0 && stage.budget <= MAX_BUDGET]).toEqual([label, true]);
      expect([label, stage.width >= 2 * discRadius(RULES.target) && stage.width <= JAR.jarWidth]).toEqual([label, true]);
      const [two, three] = stage.stars;
      expect([label, 0 <= two && two < three && three <= stage.budget]).toEqual([label, true]);
      expect([label, Number.isInteger(stage.seed)]).toEqual([label, true]);
    }
    expect(new Set(STAGES.map((s) => s.seed)).size).toBe(STAGES.length);
  });

  it('drops only numbers below its goal, each with a weight, and some with weight', () => {
    for (const stage of STAGES) {
      const label = `stage ${stage.number}`;
      expect([label, stage.weights.length < stage.goal.n]).toEqual([label, true]);
      expect([label, stage.weights.every((w) => Number.isInteger(w) && w >= 0)]).toEqual([label, true]);
      expect([label, stage.weights.some((w) => w > 0)]).toEqual([label, true]);
    }
  });

  it('asks for more as it goes: a goal of 10 by the fifth stage, two by the tenth and three at the last', () => {
    expect(STAGES[0].goal).toEqual({ n: 6, count: 1 });
    expect(STAGES[4].goal).toEqual({ n: 10, count: 1 });
    expect(STAGES[9].goal).toEqual({ n: 10, count: 2 });
    expect(STAGES[11].goal).toEqual({ n: 10, count: 3 });
  });

  it('opens each stage on a calm jar: its starting discs inside the walls, apart, unmerged and under the danger line', () => {
    for (const stage of STAGES) {
      const label = `stage ${stage.number}`;
      const state = startStage(stage);
      expect([label, state.discs.length]).toEqual([label, stage.start.length]);
      expect([label, state.discs.every((d) => d.calm >= JAR.sleepSteps)]).toEqual([label, true]);
      expect([label, state.made, state.status, state.dangerSteps]).toEqual([label, 0, 'playing', 0]);
      expect([label, discsLeft(state)]).toEqual([label, stage.budget]);
      for (const [i, a] of state.discs.entries()) {
        const r = discRadius(a.n);
        expect([label, a.x >= r - 1e-6 && a.x <= stage.width - r + 1e-6 && a.y <= JAR.jarHeight - r + 1e-6]).toEqual([label, true]);
        expect([label, a.y - r > JAR.dangerY]).toEqual([label, true]);
        for (const b of state.discs.slice(i + 1)) expect([label, discRadius(a.n) + discRadius(b.n) - Math.hypot(a.x - b.x, a.y - b.y) < 0.25]).toEqual([label, true]);
      }
    }
  });

  it('deals every attempt the same first discs', () => {
    for (const stage of STAGES) expect(startStage(stage)).toEqual(startStage(stage));
  });

  it('can be won: the simple player wins every stage within a bounded number of tries', () => {
    for (const stage of STAGES) {
      let wins = 0;
      for (let k = 0; k < TRIES && wins === 0; k++) wins += play(startStage(stage), simple(3), stage.number * 1009 + k * 7919).state.status === 'won' ? 1 : 0;
      expect([`stage ${stage.number}`, wins]).toEqual([`stage ${stage.number}`, 1]);
    }
  });

  it('still ends a stage whose pile never quite falls asleep', () => {
    const narrow: TumbleConfig = { jarWidth: 76, dangerY: JAR.dangerY, dropWeights: [0, 0, 1, 2, 3, 2, 1], goal: { n: 9, count: 1 }, budget: 30, start: [], stars: [6, 7] };
    const { state, stalled } = play(startTumble(1602, narrow), random, 6 * 1009 + 6 * 7919);
    expect(stalled).toBe(false);
    expect(state.status).toBe('out-of-discs');
    expect(state.discs.every((d) => d.calm >= JAR.sleepSteps)).toBe(false);
    expect(state.steps - state.dropStep).toBeGreaterThan(JAR.restSteps);
    expect(state.steps - state.dropStep).toBeLessThanOrEqual(JAR.restLimitSteps);
  });

  describe('the verdict of a pile that creeps on', () => {
    /** Drops at the seeded stream's x whenever a drop is allowed, to the verdict; the steps of its merges come with it. */
    const dropToVerdict = (number: number, seed: number): { readonly state: TumbleState; readonly merges: readonly number[] } => {
      const stage = STAGES[number - 1];
      const rng = createRng(seed);
      const merges: number[] = [];
      let state = startStage(stage);
      while (state.status === 'playing') {
        if (canDrop(state)) state = dropDisc(state, rng.next() * stage.width);
        const result = stepTumble(state);
        state = result.state;
        if (result.events.some((e) => e.kind === 'merge')) merges.push(state.steps);
      }
      return { state, merges };
    };

    it('comes after a merge the pile still made more than restSteps after its last disc was down', () => {
      const { state, merges } = dropToVerdict(7, 5657);
      const late = merges.filter((step) => step > state.dropStep + JAR.restSteps);
      expect(late.length).toBeGreaterThan(0);
      expect(state.status).toBe('out-of-discs');
      expect(state.steps).toBeGreaterThan(late[late.length - 1]);
    });

    it('ends a pile that never settles restLimitSteps after the last drop, and gives the same verdict again', () => {
      const { state } = dropToVerdict(9, 5256);
      expect(state.status).toBe('out-of-discs');
      expect(state.discs.every((d) => d.calm >= JAR.sleepSteps)).toBe(false);
      expect(state.steps - state.dropStep).toBe(JAR.restLimitSteps + 1);
      expect(dropToVerdict(9, 5256).state).toEqual(state);
    });
  });

  it('builds the engine config from the stage', () => {
    const stage = STAGES[6];
    expect(stageConfig(stage)).toEqual({ jarWidth: stage.width, dangerY: JAR.dangerY, dropWeights: stage.weights, goal: stage.goal, budget: stage.budget, start: stage.start, stars: stage.stars });
  });
});
