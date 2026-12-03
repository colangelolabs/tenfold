/** How hard a level is: the one function that orders the levels, easiest first. */
import { type Board, DOUBLER, isFrozen, isTile, STONE, WALL, WILD } from '../../src/engine/board.ts';

/**
 * The score of a board: its playable cells and its pieces, plus the swipes of
 * its shortest solution (`par`) and the states the solver expanded to find it
 * (`effort`). A frozen tile weighs more than a plain one, as it needs a clear
 * beside it first.
 */
export function difficulty(board: Board, par: number, effort: number): number {
  const count = (test: (cell: number) => boolean): number => board.cells.filter(test).length;
  const cells = board.cells.length - count((cell) => cell === WALL);
  return (
    cells +
    2 * count(isTile) +
    3 * count((cell) => cell === STONE) +
    3 * count(isFrozen) +
    2 * count((cell) => cell === WILD || cell === DOUBLER) +
    4 * par +
    5 * Math.log2(1 + effort)
  );
}
