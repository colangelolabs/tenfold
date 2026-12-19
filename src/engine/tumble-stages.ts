/**
 * Tumble's stages: one table, so a later round retunes the ladder without
 * touching the physics (`RULES.tumble`), input or rendering. A stage is a goal,
 * a budget of discs, a jar, the discs it starts with, the numbers it drops with
 * their weights and a fixed seed, so every attempt is dealt the same discs in
 * the same order and a stage can be learned and planned.
 */
import { RULES } from './rules.ts';
import { startTumble, type StartDisc, type TumbleConfig, type TumbleGoal, type TumbleState } from './tumble.ts';

export interface Stage {
  readonly number: number;
  readonly goal: TumbleGoal;
  /** Discs the player may drop. */
  readonly budget: number;
  /** The jar's width in jar units; the full width is `RULES.tumble.jarWidth`. */
  readonly width: number;
  readonly start: readonly StartDisc[];
  /** The weight of each number from 1; 0 keeps a number out of the drops. */
  readonly weights: readonly number[];
  readonly seed: number;
  /** Discs left over at the win that earn two stars and three. */
  readonly stars: readonly [number, number];
}

const FULL = RULES.tumble.jarWidth;

export const STAGES: readonly Stage[] = [
  { number: 1, goal: { n: 6, count: 1 }, budget: 16, width: FULL, start: [], weights: [1, 2, 3, 2, 1], seed: 1100, stars: [8, 9] },
  { number: 2, goal: { n: 7, count: 1 }, budget: 18, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1200, stars: [6, 7] },
  { number: 3, goal: { n: 8, count: 1 }, budget: 24, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1305, stars: [9, 10] },
  { number: 4, goal: { n: 9, count: 1 }, budget: 28, width: FULL, start: [], weights: [0, 1, 2, 3, 3, 2, 1], seed: 1400, stars: [2, 11] },
  { number: 5, goal: { n: 10, count: 1 }, budget: 26, width: FULL, start: [], weights: [0, 0, 0, 1, 2, 3, 2, 1], seed: 1503, stars: [5, 8] },
  { number: 6, goal: { n: 9, count: 1 }, budget: 30, width: 76, start: [], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1602, stars: [6, 7] },
  { number: 7, goal: { n: 9, count: 1 }, budget: 24, width: FULL, start: [{ n: 6, x: 18 }, { n: 4, x: 42 }, { n: 7, x: 66 }, { n: 5, x: 88 }, { n: 3, x: 30 }, { n: 5, x: 54 }], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1702, stars: [4, 6] },
  { number: 8, goal: { n: 10, count: 1 }, budget: 22, width: FULL, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 1800, stars: [1, 2] },
  { number: 9, goal: { n: 10, count: 1 }, budget: 34, width: FULL, start: [], weights: [1, 2, 3, 4, 4, 3, 2, 1], seed: 1900, stars: [10, 18] },
  { number: 10, goal: { n: 10, count: 2 }, budget: 38, width: FULL, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2000, stars: [5, 6] },
  { number: 11, goal: { n: 10, count: 2 }, budget: 40, width: 80, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2100, stars: [3, 8] },
  { number: 12, goal: { n: 10, count: 3 }, budget: 63, width: FULL, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2201, stars: [4, 5] },
];

/** The engine's config for a stage. */
export const stageConfig = (stage: Stage): TumbleConfig => ({
  jarWidth: stage.width,
  dangerY: RULES.tumble.dangerY,
  dropWeights: stage.weights,
  goal: stage.goal,
  budget: stage.budget,
  start: stage.start,
  stars: stage.stars,
});

/** A run of a stage from its fixed seed. */
export const startStage = (stage: Stage): TumbleState => startTumble(stage.seed, stageConfig(stage));
