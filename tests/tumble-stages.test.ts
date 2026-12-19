import { describe, expect, it } from 'vitest';
import { RULES } from '../src/engine/rules.ts';
import { STAGES, stageConfig, startStage } from '../src/engine/tumble-stages.ts';
import { createRng } from '../src/engine/rng.ts';
import { canDrop, discRadius, discsLeft, dropDisc, ENDLESS, startTumble, stepTumble, type TumbleConfig, type TumbleState } from '../src/engine/tumble.ts';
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

  describe('the pile after the last disc', () => {
    /** Plays random drops at the seeded stream's x to the verdict; the steps of the last drop and of the verdict come with it. */
    const dropToVerdict = (number: number, seed: number): TumbleState => {
      const stage = STAGES[number - 1];
      const rng = createRng(seed);
      let state = startStage(stage);
      while (state.status === 'playing') {
        if (canDrop(state)) state = dropDisc(state, rng.next() * stage.width);
        state = stepTumble(state).state;
      }
      return state;
    };

    it('comes to rest within a few seconds on the stages whose piles used to creep, narrow jar included, and never waits on the rest rule', () => {
      const slow: string[] = [];
      for (const number of [6, 9, 11, 12]) {
        for (let k = 0; k < 24; k++) {
          const state = dropToVerdict(number, number * 7919 + k * 104729);
          if (state.status !== 'out-of-discs') continue;
          if (!state.discs.every((d) => d.calm >= JAR.sleepSteps) || state.steps - state.dropStep > 6 * 120) slow.push(`stage ${number} attempt ${k}: ${state.steps - state.dropStep} steps`);
        }
      }
      expect(slow).toEqual([]);
    });

    it('gives the same verdict at the same step for the same drops', () => {
      expect(dropToVerdict(6, 5657)).toEqual(dropToVerdict(6, 5657));
    });
  });

  it('builds the engine config from the stage', () => {
    const stage = STAGES[6];
    expect(stageConfig(stage)).toEqual({ jarWidth: stage.width, dangerY: JAR.dangerY, dropWeights: stage.weights, goal: stage.goal, budget: stage.budget, start: stage.start, stars: stage.stars });
  });
});

describe('whole runs', () => {
  /** Runs of random drops, one the moment each is allowed, on every stage and the endless jar. */
  const SEEDS = [1, 2];
  const MAX_STEPS = 40_000;

  it('keep every number finite, every disc inside the jar and under the speed limit, and every run comes to a verdict', () => {
    const faults: string[] = [];
    const configs: readonly (readonly [string, number, TumbleConfig])[] = [...STAGES.map((s) => [`stage ${s.number}`, s.seed, stageConfig(s)] as const), ['endless', 77, ENDLESS] as const];
    for (const [label, seed, config] of configs) {
      for (const run of SEEDS) {
        const rng = createRng(seed * 31 + run);
        let state = startTumble(seed + run * 1000, config);
        while (state.status === 'playing' && state.steps < MAX_STEPS) {
          if (canDrop(state)) state = dropDisc(state, rng.next() * config.jarWidth);
          state = stepTumble(state).state;
          for (const d of state.discs) {
            const sane = [d.x, d.y, d.vx, d.vy, d.r, d.angle, d.spin].every(Number.isFinite);
            const inside = d.x >= d.r - 1e-6 && d.x <= config.jarWidth - d.r + 1e-6 && d.y <= JAR.jarHeight - d.r + 1e-6;
            if (!sane || !inside || Math.abs(d.angle) > Math.PI + 1e-9 || d.r > discRadius(d.n) + 1e-9) faults.push(`${label} run ${run} step ${state.steps}: disc ${d.id} at ${d.x},${d.y}, angle ${d.angle}, radius ${d.r}`);
            else if (d.vx * d.vx + d.vy * d.vy > (JAR.maxSpeed + 1e-6) ** 2) faults.push(`${label} run ${run} step ${state.steps}: disc ${d.id} too fast`);
          }
          if (faults.length > 5) break;
        }
        if (state.status === 'playing') faults.push(`${label} run ${run}: no verdict after ${MAX_STEPS} steps`);
      }
    }
    expect(faults).toEqual([]);
  });
});
