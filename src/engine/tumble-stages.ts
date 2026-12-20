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
  /** The stage's place in its ladder: 1 to 12 for the stages, 1 to 6 for the trick shots. */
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
  { number: 1, goal: { n: 6, count: 1 }, budget: 16, width: FULL, start: [], weights: [1, 2, 3, 2, 1], seed: 1100, stars: [9, 10] },
  { number: 2, goal: { n: 7, count: 1 }, budget: 18, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1200, stars: [10, 11] },
  { number: 3, goal: { n: 8, count: 1 }, budget: 26, width: FULL, start: [], weights: [0, 1, 2, 3, 2, 1], seed: 1303, stars: [9, 10] },
  { number: 4, goal: { n: 9, count: 1 }, budget: 26, width: FULL, start: [], weights: [0, 1, 2, 3, 3, 2, 1], seed: 1400, stars: [9, 10] },
  { number: 5, hint: 'A shelf covers part of the jar. Slide up or down and lift to throw a disc under it.', goal: { n: 10, count: 1 }, budget: 18, width: FULL, start: [], obstacles: [shelf(58, 104, 102, 104)], weights: [0, 0, 0, 1, 2, 3, 2, 1], seed: 1503, stars: [3, 4] },
  { number: 6, goal: { n: 9, count: 1 }, budget: 27, width: 76, start: [], obstacles: [shelf(40, 108, 78, 108)], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1602, stars: [4, 5] },
  { number: 7, goal: { n: 9, count: 1 }, budget: 20, width: FULL, start: [{ n: 6, x: 14 }, { n: 4, x: 34 }, { n: 3, x: 24 }, { n: 7, x: 66 }, { n: 5, x: 88 }, { n: 3, x: 77 }], obstacles: [shelf(50, 110, 50, 150)], weights: [0, 0, 1, 2, 3, 2, 1], seed: 1702, stars: [2, 3] },
  { number: 8, goal: { n: 10, count: 1 }, budget: 25, width: FULL, start: [], obstacles: [shelf(0, 70, 48, 96)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 1800, stars: [7, 9] },
  { number: 9, goal: { n: 10, count: 1 }, budget: 38, width: FULL, start: [], obstacles: [shelf(48, 104, 102, 104)], weights: [1, 2, 3, 4, 4, 3, 2, 1], seed: 1902, stars: [12, 13] },
  { number: 10, goal: { n: 10, count: 2 }, budget: 42, width: 88, start: [], obstacles: [shelf(40, 100, 88, 100), peg(20, 112, 4)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2002, stars: [7, 10] },
  { number: 11, goal: { n: 10, count: 2 }, budget: 43, width: 80, start: [], obstacles: [shelf(38, 100, 80, 100)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2100, stars: [3, 9] },
  { number: 12, goal: { n: 10, count: 3 }, budget: 66, width: FULL, start: [], obstacles: [shelf(60, 100, 102, 100), shelf(40, 112, 40, 150)], weights: [0, 0, 1, 2, 3, 3, 2, 1], seed: 2202, stars: [5, 6] },
];

const ALL = [1, 1, 1, 1, 1, 1, 1, 1, 1];
/** Discs 1 to 4 only, with a seed whose two discs after the 4 in hand cannot make a 4, so only the held 4 can make the 5. */
const SMALL = [1, 1, 1, 1];

/**
 * The trick shots: stages that need a throw, each its own small puzzle with a budget of a few discs and a disc
 * already in the jar that the held disc has to reach. A straight drop cannot reach it, and no two shots ask
 * for the same throw. The first two are open from the start; winning one opens the next (`RULES.tumble.openTrickShots`).
 */
export const TRICK_SHOTS: readonly Stage[] = [
  {
    // A slanted shelf roofs the right of the jar over a 4; the 4 in hand has to bank off the left wall and run in under its high end.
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
    // A high roof covers the right of the jar over a 4; thrown hard and steep from the left corner, the 4 in hand bounces off the floor just inside the roof's end and drops onto the 4.
    number: 4,
    name: 'Thread',
    goal: { n: 5, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 4, x: 80, y: 141.6 }],
    obstacles: [shelf(52, 60, 102, 60)],
    weights: SMALL,
    seed: 5110,
    stars: [1, 2],
  },
  {
    // A high roof covers the left of the jar over a 4; thrown hard and steep from the right corner, the 4 in hand bounces off the floor just inside the roof's end and drops onto the 4.
    number: 5,
    name: 'Needle',
    goal: { n: 5, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 4, x: 20, y: 141.6 }],
    obstacles: [shelf(-2, 50, 48, 50)],
    weights: SMALL,
    seed: 5227,
    stars: [1, 2],
  },
  {
    // A roof and a low divider shut in a 4 on the left; a plate hangs in the way, and the 4 in hand has to strike it, rise over the divider and drop in under the roof's end onto the 4.
    number: 6,
    name: 'Deflector',
    goal: { n: 5, count: 1 },
    budget: 3,
    width: FULL,
    start: [{ n: 4, x: 16, y: 141.6 }],
    obstacles: [shelf(-2, 60, 48, 60), shelf(44, 126, 44, 152), shelf(52, 104, 64, 104)],
    weights: ALL,
    seed: 5302,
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
