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
  /** The stage's place in its ladder: 1 to 12 for the stages, 1 to 9 for the trick shots. */
  readonly number: number;
  /** A trick shot's name; none for the numbered stages. */
  readonly name?: string;
  /** A line shown under the jar where the stage teaches something new; at most `MAX_HINT` characters. */
  readonly hint?: string;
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

/** The most characters of a stage's hint, the length of the rules line above it. */
export const MAX_HINT = 130;

/** Whether a stage is a trick shot: they are the ones with a name. */
export const isTrick = (stage: Stage): boolean => stage.name !== undefined;

/** A shelf of thickness 2r, a divider when it is vertical, a ramp when it slants, or a peg when the two ends are the same point. */
const shelf = (x1: number, y1: number, x2: number, y2: number, r = 2): Obstacle => ({ x1, y1, x2, y2, r });

const peg = (x: number, y: number, r: number): Obstacle => ({ x1: x, y1: y, x2: x, y2: y, r });

export const STAGES: readonly Stage[] = [
  { number: 1, goal: { n: 6, count: 1 }, budget: 16, width: FULL, start: [], weights: [1, 2, 3, 2, 1], seed: 1100, stars: [8, 10] },
  { number: 2, goal: { n: 7, count: 1 }, budget: 18, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1200, stars: [10, 11] },
  { number: 3, goal: { n: 8, count: 1 }, budget: 26, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1303, stars: [9, 11] },
  { number: 4, goal: { n: 9, count: 1 }, budget: 26, width: FULL, start: [], weights: [0, 1, 2, 3, 3, 2, 1], seed: 1400, stars: [9, 10] },
  { number: 5, hint: 'A shelf covers part of the jar. Slide up or down and lift to throw a disc under it.', goal: { n: 10, count: 1 }, budget: 18, width: FULL, start: [], obstacles: [shelf(58, 104, 102, 104)], weights: [0, 0, 0, 1, 2, 3, 2, 1], seed: 1503, stars: [3, 4] },
  { number: 6, goal: { n: 9, count: 1 }, budget: 27, width: 76, start: [], obstacles: [shelf(40, 108, 78, 108)], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1602, stars: [4, 5] },
  { number: 7, goal: { n: 9, count: 1 }, budget: 20, width: FULL, start: [{ n: 6, x: 14 }, { n: 4, x: 34 }, { n: 3, x: 24 }, { n: 7, x: 66 }, { n: 5, x: 88 }, { n: 3, x: 77 }], obstacles: [shelf(50, 110, 50, 150)], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1702, stars: [2, 3] },
  { number: 8, goal: { n: 10, count: 1 }, budget: 21, width: FULL, start: [], obstacles: [shelf(0, 70, 48, 96)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 1800, stars: [4, 5] },
  { number: 9, goal: { n: 10, count: 1 }, budget: 36, width: FULL, start: [], obstacles: [shelf(48, 104, 102, 104)], weights: [1, 2, 3, 4, 4, 3, 2, 1], seed: 1900, stars: [12, 21] },
  { number: 10, goal: { n: 10, count: 2 }, budget: 34, width: 88, start: [], obstacles: [shelf(40, 100, 88, 100), peg(20, 112, 4)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2000, stars: [1, 2] },
  { number: 11, goal: { n: 10, count: 2 }, budget: 44, width: 80, start: [], obstacles: [shelf(38, 100, 80, 100)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2100, stars: [7, 12] },
  { number: 12, goal: { n: 10, count: 3 }, budget: 66, width: FULL, start: [], obstacles: [shelf(60, 100, 102, 100), shelf(40, 112, 40, 150)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2201, stars: [2, 5] },
];

const ALL = [1, 1, 1, 1, 1, 1, 1, 1, 1];

/**
 * The trick shots: nine stages that need a throw, each its own small puzzle with a budget of a few discs and a
 * disc already in the jar that the held disc has to reach. A straight drop cannot reach it. The first two are
 * open from the start; winning one opens the next (`RULES.tumble.openTrickShots`).
 */
export const TRICK_SHOTS: readonly Stage[] = [
  {
    // A slanted shelf roofs the right of the jar over a 4; the 4 in hand has to go in under its low end.
    number: 1,
    name: 'Slope',
    hint: 'Slide up or down to stretch a line, then lift to throw. Keys: A and D turn, W and S set power, Space throws.',
    goal: { n: 5, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 4, x: 76, y: 141.6 }],
    obstacles: [shelf(28, 96, 102, 110)],
    weights: ALL,
    seed: 1940,
    stars: [1, 2],
  },
  {
    // A slanted roof and a tray beside the 3 that sits under it, on the left; the 3 in hand has to skim in off the right wall and land on the tray.
    number: 2,
    name: 'Tray',
    hint: 'The dotted line shows the start of the throw, to just past its first bounce. A longer line throws harder.',
    goal: { n: 4, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 3, x: 29, y: 142.5 }],
    obstacles: [shelf(52, 84, -2, 98), shelf(100, 113, 48, 113)],
    weights: ALL,
    seed: 3397,
    stars: [1, 2],
  },
  {
    // A shelf roofs the left half of the jar over a 5; the 5 in hand has to get under it, off the right wall.
    number: 3,
    name: 'Bank',
    hint: 'A disc bounces off the walls: aim at the right wall to come back in under the shelf.',
    goal: { n: 6, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 5, x: 14, y: 140.6 }],
    obstacles: [shelf(54, 104, -2, 104)],
    weights: [0, 1, 1, 0, 1],
    seed: 4012,
    stars: [1, 2],
  },
  {
    // Two 5s sit apart under a roof with a floor shelf below; the 3 in hand has to go in and push one into the other.
    number: 4,
    name: 'Knock',
    goal: { n: 6, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 5, x: 53.4, y: 114.6 }, { n: 5, x: 74.2, y: 114.6 }],
    obstacles: [shelf(34, 62, 102, 62), shelf(24, 126, 102, 126)],
    weights: ALL,
    seed: 1816,
    stars: [1, 2],
  },
  {
    // A 5 sits behind a divider and a tray under a roof, on the left; the 5 in hand has to skim in over the divider.
    number: 5,
    name: 'Stub',
    goal: { n: 6, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 5, x: 34, y: 140.6 }],
    obstacles: [shelf(64, 82, -2, 82), shelf(57, 117, 57, 150), shelf(100, 121, 60, 121)],
    weights: ALL,
    seed: 2492,
    stars: [1, 2],
  },
  {
    // A 3, a 4 and a 5 sit side by side under a roof; the 3 in hand has to hit the 5's side so they merge in a chain to a 6.
    number: 6,
    name: 'Chain',
    goal: { n: 6, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 3, x: 52.2, y: 142.5 }, { n: 4, x: 68.1, y: 141.6 }, { n: 5, x: 85.9, y: 140.6 }],
    obstacles: [shelf(35, 89, 102, 89)],
    weights: ALL,
    seed: 1101,
    stars: [1, 2],
  },
  {
    // A slanted roof with a peg hung on it over a 4, on the left; the 4 in hand has to slip past the peg and under the roof.
    number: 7,
    name: 'Dodge',
    goal: { n: 5, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 4, x: 13, y: 141.6 }],
    obstacles: [shelf(65, 91, -2, 65), peg(72, 73, 4)],
    weights: ALL,
    seed: 1244,
    stars: [1, 2],
  },
  {
    // A steep roof and a peg on the left wall hide a 3; the 3 in hand has to come off the peg and under the roof.
    number: 8,
    name: 'Wall peg',
    goal: { n: 4, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 3, x: 84, y: 142.5 }],
    obstacles: [shelf(33, 79, 102, 53), peg(6, 63, 3)],
    weights: ALL,
    seed: 1950,
    stars: [1, 2],
  },
  {
    // A 6 hides under a roof and two more are held in turn: the first makes a 7 under the roof, the second makes it an 8.
    number: 9,
    name: 'Build',
    goal: { n: 8, count: 1 },
    budget: 4,
    width: FULL,
    start: [{ n: 6, x: 86, y: 139.5 }],
    obstacles: [shelf(34, 92, 102, 92)],
    weights: ALL,
    seed: 1661,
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
