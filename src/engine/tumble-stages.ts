/**
 * Tumble's stages: one table, so a later round retunes the ladder without
 * touching the physics (`RULES.tumble`), input or rendering. A stage is a goal,
 * a budget of discs, a jar, the discs it starts with, the numbers it drops with
 * their weights and a fixed seed, so every attempt is dealt the same discs in
 * the same order and a stage can be learned and planned.
 */
import { RULES } from './rules.ts';
import { type Obstacle, startTumble, type StartDisc, type TumbleConfig, type TumbleGoal, type TumbleState } from './tumble.ts';

export interface Stage {
  readonly number: number;
  /** A trick shot's name; none for the numbered stages. */
  readonly name?: string;
  readonly goal: TumbleGoal;
  /** Discs the player may drop. */
  readonly budget: number;
  /** The jar's width in jar units; the full width is `RULES.tumble.jarWidth`. */
  readonly width: number;
  readonly start: readonly StartDisc[];
  /** Pegs and shelves; none when absent. */
  readonly obstacles?: readonly Obstacle[];
  /** The weight of each number from 1; 0 keeps a number out of the drops. */
  readonly weights: readonly number[];
  readonly seed: number;
  /** Discs left over at the win that earn two stars and three. */
  readonly stars: readonly [number, number];
}

const FULL = RULES.tumble.jarWidth;

export const STAGES: readonly Stage[] = [
  { number: 1, goal: { n: 6, count: 1 }, budget: 16, width: FULL, start: [], weights: [1, 2, 3, 2, 1], seed: 1100, stars: [4, 7] },
  { number: 2, goal: { n: 7, count: 1 }, budget: 18, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1200, stars: [6, 7] },
  { number: 3, goal: { n: 8, count: 1 }, budget: 28, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1303, stars: [9, 11] },
  { number: 4, goal: { n: 9, count: 1 }, budget: 28, width: FULL, start: [], weights: [0, 1, 2, 3, 3, 2, 1], seed: 1400, stars: [2, 7] },
  { number: 5, goal: { n: 10, count: 1 }, budget: 23, width: FULL, start: [], weights: [0, 0, 0, 1, 2, 3, 2, 1], seed: 1503, stars: [5, 8] },
  { number: 6, goal: { n: 9, count: 1 }, budget: 27, width: 76, start: [], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1602, stars: [4, 5] },
  { number: 7, goal: { n: 9, count: 1 }, budget: 23, width: FULL, start: [{ n: 6, x: 18 }, { n: 4, x: 42 }, { n: 7, x: 66 }, { n: 5, x: 88 }, { n: 3, x: 30 }, { n: 5, x: 54 }], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1702, stars: [3, 5] },
  { number: 8, goal: { n: 10, count: 1 }, budget: 22, width: FULL, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 1800, stars: [1, 3] },
  { number: 9, goal: { n: 10, count: 1 }, budget: 25, width: FULL, start: [], weights: [1, 2, 3, 4, 4, 3, 2, 1], seed: 1900, stars: [9, 10] },
  { number: 10, goal: { n: 10, count: 2 }, budget: 34, width: FULL, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2000, stars: [1, 2] },
  { number: 11, goal: { n: 10, count: 2 }, budget: 39, width: 80, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2100, stars: [7, 9] },
  { number: 12, goal: { n: 10, count: 3 }, budget: 61, width: FULL, start: [], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2201, stars: [2, 3] },
];

/** A shelf of thickness 2r, or a peg when the two ends are the same point. */
const shelf = (x1: number, y1: number, x2: number, y2: number, r = 2): Obstacle => ({ x1, y1, x2, y2, r });

const peg = (x: number, y: number, r: number): Obstacle => ({ x1: x, y1: y, x2: x, y2: y, r });

/** The trick shots: three stages that need a throw, numbered after the twelve and open from the start. Each has a small budget and one idea. */
export const TRICK_SHOTS: readonly Stage[] = [
  {
    // A shelf roofs the right half of the jar over a 5; the 5 in hand has to get under it, off the left wall.
    number: 13,
    name: 'Bank',
    goal: { n: 6, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 5, x: 86, y: 140.6 }],
    obstacles: [shelf(46, 104, 102, 104)],
    weights: [0, 1, 1, 0, 1],
    seed: 1336,
    stars: [1, 2],
  },
  {
    // Two 6s sit apart under a roof with a floor shelf below; the 4 in hand has to go in off the left wall and push one into the other.
    number: 14,
    name: 'Knock',
    goal: { n: 7, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 6, x: 59, y: 113.5 }, { n: 6, x: 89.5, y: 113.5 }],
    obstacles: [shelf(46, 70, 102, 70), shelf(36, 126, 102, 126)],
    weights: [0, 1, 1, 1, 1],
    seed: 1411,
    stars: [1, 2],
  },
  {
    // A row of pegs hangs over the left of a roofed pocket holding a 3; the 3 in hand has to get past the pegs and under the roof.
    number: 15,
    name: 'Pegs',
    goal: { n: 4, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 3, x: 86, y: 142.5 }],
    obstacles: [shelf(46, 104, 102, 104), peg(2, 16, 4), peg(30, 16, 4), peg(58, 16, 4)],
    weights: [1, 1, 1],
    seed: 1525,
    stars: [1, 2],
  },
];

/** The engine's config for a stage. */
export const stageConfig = (stage: Stage): TumbleConfig => ({
  jarWidth: stage.width,
  dangerY: RULES.tumble.dangerY,
  dropWeights: stage.weights,
  goal: stage.goal,
  budget: stage.budget,
  start: stage.start,
  ...(stage.obstacles ? { obstacles: stage.obstacles } : {}),
  stars: stage.stars,
});

/** A run of a stage from its fixed seed. */
export const startStage = (stage: Stage): TumbleState => startTumble(stage.seed, stageConfig(stage));
