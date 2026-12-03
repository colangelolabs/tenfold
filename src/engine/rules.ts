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
} as const;
