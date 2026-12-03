/**
 * The tuning of the play rules. Nothing outside the engine holds one of these
 * values; the generator under `scripts/` reads them too.
 */
export const RULES = {
  /** A pair of tiles clears when it sums to exactly this. */
  target: 10,
  /** Most rows or columns of a board. */
  maxSide: 5,
  /** Tiles are single digits in the level text form, so the range stops at 9. */
  digitMin: 1,
  digitMax: 9,
  /**
   * A slide that ends against a tile acts as a swipe onto it when that swipe is
   * legal. Off, a slide only stops beside what it meets.
   */
  slideMerges: true,
  /** Stars: 3 at par or under, 2 within this many swipes over par, 1 for any solve. */
  twoStarSlack: 2,
  /** Most stars a solve earns once a hint was shown on the way. */
  hintStarCap: 2,
  /** The first this many unsolved levels are open to play. */
  openLevels: 3,
  /**
   * Most states one search expands, the par search and the stuck search alike.
   * A stuck search that runs out of it is undecided, never a loss.
   */
  searchBudget: 20_000,
  /** Flow: a board of digit tiles that fills up while you make tens. */
  flow: {
    /** Rows and columns of the board. */
    side: 5,
    /** Tiles on the board when a run starts. */
    startTiles: 13,
    /** Tens that win round one, and how many more each later round asks. */
    firstGoal: 15,
    goalStep: 5,
    /**
     * How a drop draws its digit in round r. A digit d weighs
     * `max(minWeight, 1 + digitLean * (r - 1) * (d - 5))`, so later rounds lean
     * to high digits. With chance `max(steerMin, steerFirst - steerStep * (r - 1))`
     * the drop is instead the partner of a tile on the board (a digit that
     * makes ten with it).
     */
    digitLean: 0.01,
    minWeight: 0.2,
    steerFirst: 0.3,
    steerStep: 0.015,
    steerMin: 0,
  },
  /** Cascade: tap touching tiles of one number to merge them into the next; groups of three merge by themselves. */
  cascade: {
    rows: 7,
    cols: 7,
    /** Tiles a tapped group needs, and tiles a group needs to merge by itself after a fall. */
    tapGroupMin: 2,
    chainGroupMin: 3,
    /** Most settling rounds after one tap; a guard, never reached in play. */
    maxRounds: 100,
    /** Score a burst adds, on top of the merges. */
    burstBonus: 100,
    /**
     * A new tile is a number from 1 up to a ceiling: the highest number made
     * minus `ceilBelow`, held between `ceilMin` and `ceilMax`. Number n is drawn
     * by `weights[n - 1]`.
     */
    ceilBelow: 0,
    ceilMin: 4,
    ceilMax: 9,
    weights: [5, 4, 3, 3, 2, 2, 2, 2, 2],
  },
} as const;
