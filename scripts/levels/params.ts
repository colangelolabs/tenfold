/**
 * The generator's tuning: how many levels, what the boards look like along the
 * way, and which boards teach the rules. Change a value and run
 * `npm run levels` to regenerate `src/levels/`.
 */

export type Range = readonly [min: number, max: number];

/** The mechanics in the order the level plan introduces them. */
export const MECHANICS = ['walls', 'stones', 'frozen', 'wild', 'doubling'] as const;

export type Mechanic = (typeof MECHANICS)[number];

/** A kind of board to generate: sizes to draw from and what is on them. A missing range means none. */
export interface Band {
  /** How many levels of this band to keep. */
  readonly count: number;
  readonly sizes: readonly (readonly [rows: number, cols: number])[];
  /** Tiles of every kind on the board: digits, frozen, wild and doubling ones. */
  readonly tiles: Range;
  readonly walls?: Range;
  /** A win leaves stones standing, so a board is kept only if taking its stones off changes its par. */
  readonly stones?: Range;
  /** How many of the digit tiles are frozen. */
  readonly frozen?: Range;
  /** Each wild tile comes with a digit tile that has no partner but it. A board is kept only if it cannot be won with all its wild tiles taken off. */
  readonly wild?: Range;
  /** Each doubling tile comes with a digit the board holds at half its value. A board is kept only if it cannot be won with all its doubling tiles taken off. */
  readonly doubling?: Range;
  /** Boards whose shortest solution has fewer swipes are filler, and more are a chore: both are dropped. */
  readonly par: Range;
}

/** A run of levels, easiest first, that starts again from small boards. */
export interface Section {
  /** The level number of its first level; it runs up to the next section's. */
  readonly first: number;
  /** The mechanic its first level introduces, with the line shown under that level. */
  readonly introduces?: { readonly mechanic: Mechanic; readonly hint: string };
  readonly bands: readonly Band[];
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
  readonly tutorial: readonly TutorialLevel[];
  /** The levels after the tutorial. A mechanic appears from the section that introduces it on, and every board of that section holds it. */
  readonly sections: readonly Section[];
  readonly daily: readonly Band[];
  /** Daily levels are kept only within these difficulty scores (see `difficulty.ts`). */
  readonly dailyDifficulty: Range;
  readonly groupSizes: readonly number[];
  /** The chance that a wall is drawn next to one already there. */
  readonly wallCluster: number;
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
  seed: 20261203,
  /** Levels in the main set, tutorial included. */
  levelCount: 100,
  /** Levels the daily draws from, one per UTC day in turn. */
  dailyPoolSize: 100,

  /** Levels 1 to 3 teach a clear, a merge and a slide that clears on contact; the generator checks each par. */
  tutorial: [
    { rows: ['...', '.46', '...'], par: 1, hint: 'Swipe a tile onto its neighbour. A pair that adds up to 10 vanishes.' },
    { rows: ['...', '235', '...'], par: 2, hint: 'A smaller sum merges the two tiles into one. Merge until a pair makes 10.' },
    { rows: ['.....', '4...6', '.....'], par: 1, hint: 'A tile swiped toward an empty cell slides until it meets something, and clears on contact if the two make 10.' },
  ],

  sections: [
    {
      first: 4,
      bands: [
        { count: 4, sizes: [[3, 3]], tiles: [4, 6], par: [3, 5] },
        { count: 4, sizes: [[3, 4], [4, 3]], tiles: [5, 7], par: [4, 6] },
        { count: 4, sizes: [[4, 4]], tiles: [6, 8], par: [5, 7] },
      ],
    },
    {
      first: 16,
      introduces: { mechanic: 'walls', hint: 'Walls are gaps in the board. Nothing enters one, and a slide stops before it.' },
      bands: [
        { count: 3, sizes: [[3, 3]], tiles: [4, 5], walls: [1, 1], par: [3, 5] },
        { count: 4, sizes: [[3, 4], [4, 3]], tiles: [5, 6], walls: [1, 2], par: [4, 6] },
        { count: 4, sizes: [[4, 4]], tiles: [6, 7], walls: [2, 3], par: [5, 7] },
        { count: 4, sizes: [[4, 5], [5, 4]], tiles: [6, 8], walls: [2, 5], par: [5, 8] },
      ],
    },
    {
      first: 31,
      introduces: { mechanic: 'stones', hint: 'Stones block the way. Clear a pair beside one to break it. You only need to clear the numbers.' },
      bands: [
        { count: 3, sizes: [[3, 3]], tiles: [4, 5], stones: [1, 1], par: [3, 5] },
        { count: 4, sizes: [[3, 4], [4, 3]], tiles: [5, 6], stones: [1, 2], walls: [0, 1], par: [4, 6] },
        { count: 4, sizes: [[4, 4]], tiles: [6, 7], stones: [2, 3], walls: [0, 2], par: [5, 8] },
        { count: 4, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [6, 8], stones: [2, 3], walls: [0, 4], par: [5, 9] },
      ],
    },
    {
      first: 46,
      introduces: { mechanic: 'frozen', hint: 'A frozen tile cannot be swiped or joined. Clear a pair beside it to thaw it.' },
      bands: [
        { count: 3, sizes: [[3, 3]], tiles: [4, 5], frozen: [1, 1], par: [3, 5] },
        { count: 4, sizes: [[3, 4], [4, 3]], tiles: [5, 6], frozen: [1, 1], stones: [0, 1], par: [4, 7] },
        { count: 4, sizes: [[4, 4]], tiles: [6, 7], frozen: [1, 2], stones: [0, 2], walls: [0, 2], par: [5, 8] },
        { count: 4, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [6, 8], frozen: [1, 2], stones: [0, 2], walls: [0, 4], par: [6, 10] },
      ],
    },
    {
      first: 61,
      introduces: { mechanic: 'wild', hint: 'The star tile is wild: it clears with any one tile, whatever its number.' },
      bands: [
        { count: 3, sizes: [[3, 3]], tiles: [4, 5], wild: [1, 1], par: [3, 5] },
        { count: 4, sizes: [[3, 4], [4, 3]], tiles: [5, 6], wild: [1, 1], stones: [0, 1], par: [4, 6] },
        { count: 4, sizes: [[4, 4]], tiles: [6, 8], wild: [1, 2], stones: [0, 2], walls: [0, 2], par: [5, 8] },
        { count: 4, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [8, 10], wild: [1, 2], frozen: [0, 2], stones: [0, 2], walls: [0, 4], par: [7, 10] },
      ],
    },
    {
      first: 76,
      introduces: { mechanic: 'doubling', hint: 'The ×2 tile doubles the tile it meets, or clears with a 5. Over 5 it is refused.' },
      bands: [
        { count: 3, sizes: [[3, 3]], tiles: [4, 5], doubling: [1, 1], par: [4, 6] },
        { count: 4, sizes: [[3, 4], [4, 3]], tiles: [5, 6], doubling: [1, 1], stones: [0, 1], par: [4, 7] },
        { count: 4, sizes: [[4, 4]], tiles: [6, 8], doubling: [1, 2], stones: [0, 2], walls: [0, 2], par: [5, 9] },
        { count: 4, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [8, 10], doubling: [1, 2], wild: [0, 1], frozen: [0, 2], stones: [0, 2], walls: [0, 4], par: [7, 11] },
      ],
    },
    {
      first: 91,
      bands: [
        { count: 3, sizes: [[4, 4], [4, 5], [5, 4]], tiles: [8, 9], walls: [1, 3], stones: [1, 2], frozen: [1, 1], wild: [0, 1], doubling: [0, 1], par: [7, 10] },
        { count: 4, sizes: [[5, 5]], tiles: [10, 12], walls: [1, 4], stones: [1, 2], frozen: [1, 2], wild: [0, 1], doubling: [0, 1], par: [9, 13] },
        { count: 3, sizes: [[5, 5]], tiles: [10, 12], walls: [1, 5], stones: [0, 2], frozen: [0, 2], wild: [1, 1], doubling: [1, 1], par: [10, 14] },
      ],
    },
  ],

  /** Mid-range boards of every mechanic, drawn in a shuffled order. */
  daily: [
    { count: 20, sizes: [[4, 4]], tiles: [6, 8], par: [5, 7] },
    { count: 20, sizes: [[4, 4], [4, 5], [5, 4]], tiles: [6, 7], walls: [1, 3], stones: [0, 2], par: [5, 8] },
    { count: 20, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [6, 8], frozen: [1, 2], stones: [0, 2], walls: [0, 3], par: [5, 8] },
    { count: 20, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [6, 8], wild: [1, 1], stones: [0, 2], walls: [0, 3], par: [5, 8] },
    { count: 20, sizes: [[4, 5], [5, 4], [5, 5]], tiles: [6, 8], doubling: [1, 1], stones: [0, 2], walls: [0, 3], par: [5, 8] },
  ],

  dailyDifficulty: [75, 125],

  /** Tile groups that sum to the target are built from this many tiles. */
  groupSizes: [2, 3, 4],
  wallCluster: 0.75,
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

const MECHANIC_SECTION = new Map(PARAMS.sections.flatMap((section) => (section.introduces ? [[section.introduces.mechanic, section] as const] : [])));

/** The level number a mechanic first appears at, or `Infinity` when no section introduces it. */
export const firstLevelOf = (mechanic: Mechanic): number => MECHANIC_SECTION.get(mechanic)?.first ?? Infinity;
