/**
 * Carry mode. A swipe adds a tile onto its neighbour; every tile of 10 or
 * more then carries its tens into the four neighbours, and tiles left at
 * exactly 0 pop. Waves repeat until no tile is 10 or more.
 */
import { CONFIG } from '../config';
import {
  type Cell,
  cellsWhere,
  cloneBoard,
  collapse,
  type Dir,
  DIR_LIST,
  DIRS,
  finishSwipe,
  type GameState,
  inBounds,
  multiplierFor,
  type SwipeResult,
  type Wave,
} from './board';

export function swipeCarry(state: GameState, row: number, col: number, dir: Dir): SwipeResult {
  const invalid: SwipeResult = { state, waves: [], valid: false, move: null };
  const size = state.board.length;
  const toRow = row + DIRS[dir].dr;
  const toCol = col + DIRS[dir].dc;
  if (state.over || !inBounds(row, col, size) || !inBounds(toRow, toCol, size)) return invalid;

  const summed = cloneBoard(state.board);
  summed[toRow][toCol] += summed[row][col];
  const dropped = collapse('carry', summed, [{ row, col }], state.rng);
  const move = {
    from: { row, col },
    board: dropped.board,
    changed: [{ row: toRow, col: toCol }, ...dropped.moved],
  };

  let board: number[][] = dropped.board;
  let rng = dropped.rng;
  const waves: Wave[] = [];
  for (let index = 1; index <= CONFIG.maxWaves; index++) {
    const carried = cellsWhere(board, (value) => value >= 10);
    if (carried.length === 0) break;

    const preClear = cloneBoard(board);
    for (const { row: r, col: c } of carried) preClear[r][c] = board[r][c] % 10;
    for (const { row: r, col: c } of carried) {
      for (const d of DIR_LIST) {
        const nr = r + DIRS[d].dr;
        const nc = c + DIRS[d].dc;
        if (inBounds(nr, nc, size)) preClear[nr][nc] += 1;
      }
    }

    const popped: Cell[] = cellsWhere(preClear, (value) => value === 0);
    const multiplier = multiplierFor(index);
    const points =
      (carried.length * CONFIG.carry.carryScore + popped.length * CONFIG.carry.popScore) * multiplier;
    const settled = collapse('carry', preClear, popped, rng);
    waves.push({
      index,
      multiplier,
      points,
      carried,
      cleared: popped,
      groups: popped.length,
      preClear,
      board: settled.board,
      moved: settled.moved,
    });
    board = settled.board;
    rng = settled.rng;
  }

  return { state: finishSwipe(state, board, rng, waves, false), waves, valid: true, move };
}
