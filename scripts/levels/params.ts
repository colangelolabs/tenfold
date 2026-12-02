/**
 * The generator's tuning: how many levels, what the boards look like along the
 * way, and which boards teach the rules. Change a value and run
 * `npm run levels` to regenerate `src/levels/`.
 */

/** A kind of board to generate: sizes to draw from and how full they are. */
export interface Band {
  /** How many levels of this band to keep. */
  readonly count: number;
  readonly sizes: readonly (readonly [rows: number, cols: number])[];
  readonly tiles: readonly [min: number, max: number];
  readonly stones: readonly [min: number, max: number];
  /** Boards solved in fewer swipes are filler and are dropped. */
  readonly minPar: number;
}

export interface TutorialLevel {
  readonly rows: readonly string[];
  readonly par: number;
  readonly hint: string;
}

export interface Params {
  readonly seed: number;
  readonly levelCount: number;
  readonly dailyPoolSize: number;
  readonly firstStoneLevel: number;
  readonly tutorial: readonly TutorialLevel[];
  readonly stoneHint: string;
  readonly free: readonly Band[];
  readonly stoned: readonly Band[];
  readonly daily: readonly Band[];
  /** Daily levels are kept only within these difficulty scores (see `difficulty.ts`). */
  readonly dailyDifficulty: readonly [min: number, max: number];
  readonly groupSizes: readonly number[];
  readonly search: {
    readonly maxEffort: number;
    readonly minTrapShare: number;
    readonly walks: number;
    readonly walkSwipes: number;
    readonly maxCheckStates: number;
    readonly attemptsPerLevel: number;
  };
}

export const PARAMS: Params = {
  seed: 20261202,
  /** Levels in the main set, tutorial included. */
  levelCount: 100,
  /** Levels the daily draws from, one per UTC day in turn. */
  dailyPoolSize: 100,
  /** The main set holds no stone before this level number. */
  firstStoneLevel: 41,

  /** Levels 1 to 3 teach a clear, a merge and a slide; the generator checks each par. */
  tutorial: [
    { rows: ['...', '.46', '...'], par: 1, hint: 'Swipe a tile onto its neighbour. A pair that adds up to 10 vanishes.' },
    { rows: ['...', '235', '...'], par: 2, hint: 'A smaller sum merges the two tiles into one. Merge until a pair makes 10.' },
    { rows: ['4.6', '...', '...'], par: 2, hint: 'A tile swiped toward an empty cell slides until it meets something.' },
  ],
  /** Shown under the first level that holds a stone. */
  stoneHint: 'Stones never move. Clear a pair beside one to break it.',

  /** Boards without stones after the tutorial, easiest to hardest. */
  free: [
    { count: 6, sizes: [[3, 3]], tiles: [4, 6], stones: [0, 0], minPar: 3 },
    { count: 6, sizes: [[3, 4], [4, 3]], tiles: [5, 7], stones: [0, 0], minPar: 4 },
    { count: 8, sizes: [[4, 4]], tiles: [6, 8], stones: [0, 0], minPar: 5 },
    { count: 8, sizes: [[4, 5], [5, 4]], tiles: [7, 9], stones: [0, 0], minPar: 6 },
    { count: 9, sizes: [[5, 5]], tiles: [7, 10], stones: [0, 0], minPar: 6 },
  ],
  /** Boards with stones from `firstStoneLevel` on; difficulty starts again from small boards there and rises to the last level. */
  stoned: [
    { count: 3, sizes: [[3, 3]], tiles: [4, 5], stones: [1, 1], minPar: 3 },
    { count: 7, sizes: [[3, 3], [3, 4], [4, 3]], tiles: [4, 6], stones: [1, 2], minPar: 3 },
    { count: 10, sizes: [[3, 4], [4, 3]], tiles: [5, 6], stones: [2, 3], minPar: 4 },
    { count: 12, sizes: [[4, 4]], tiles: [6, 7], stones: [2, 3], minPar: 5 },
    { count: 14, sizes: [[4, 5], [5, 4]], tiles: [6, 8], stones: [2, 3], minPar: 5 },
    { count: 14, sizes: [[5, 5]], tiles: [6, 9], stones: [2, 4], minPar: 5 },
  ],
  /** Mid-range boards, with and without stones, drawn in a shuffled order. */
  daily: [
    { count: 25, sizes: [[4, 4]], tiles: [6, 8], stones: [0, 0], minPar: 5 },
    { count: 20, sizes: [[4, 4], [4, 5], [5, 4]], tiles: [6, 7], stones: [1, 3], minPar: 5 },
    { count: 20, sizes: [[4, 5], [5, 4]], tiles: [7, 9], stones: [0, 0], minPar: 6 },
    { count: 15, sizes: [[5, 5]], tiles: [6, 9], stones: [0, 0], minPar: 5 },
    { count: 20, sizes: [[5, 5]], tiles: [6, 8], stones: [2, 3], minPar: 5 },
  ],

  dailyDifficulty: [85, 125],

  /** Tile groups that sum to the target are built from this many tiles. */
  groupSizes: [2, 3, 4],
  search: {
    /** A level whose par takes more expanded states than this is dropped. */
    maxEffort: 5000,
    /** Dropped unless at least this share of the first swipes ruin the level (ordering matters). */
    minTrapShare: 0.2,
    /** Random plays that check the stuck search, and the swipes in each. */
    walks: 30,
    walkSwipes: 40,
    /** A stuck check on any sampled board may expand this many states at most. */
    maxCheckStates: 4000,
    /** Boards tried per level kept, before the generator gives up. */
    attemptsPerLevel: 400,
  },
};
