/** How hard a level is: the one function that orders the levels, easiest first. */

export interface Measures {
  readonly rows: number;
  readonly cols: number;
  readonly tiles: number;
  readonly stones: number;
  /** Fewest swipes that clear the board. */
  readonly par: number;
  /** States the solver expanded to find it. */
  readonly effort: number;
}

export function difficulty(level: Measures): number {
  return level.rows * level.cols + 2 * level.tiles + 3 * level.stones + 4 * level.par + 5 * Math.log2(1 + level.effort);
}
