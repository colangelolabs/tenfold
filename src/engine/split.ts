/**
 * Split mode. A swipe splits a two-digit tile: it keeps its tens digit and
 * the ones digit is pushed into the line ahead of it. Contiguous runs of
 * tiles summing to the target then clear, with columns falling and
 * refilling, until no run remains.
 */
import { CONFIG } from '../config';
import {
  type Cell,
  type Dir,
  type GameState,
  type Grid,
  type SwipeResult,
  type Wave,
  cloneBoard,
  collapse,
  DIRS,
  finishSwipe,
  inBounds,
  multiplierFor,
} from './board';

/** True when the tile can be split: two digits and not a multiple of ten. */
export function isSplittable(value: number): boolean {
  return value >= 11 && value % 10 !== 0;
}

export function hasLegalSplit(board: Grid): boolean {
  return board.some((line) => line.some(isSplittable));
}

/** Every contiguous straight run of two or more tiles summing to the target. */
export function findRuns(board: Grid, target: number): Cell[][] {
  const size = board.length;
  const runs: Cell[][] = [];
  for (const vertical of [false, true]) {
    for (let line = 0; line < size; line++) {
      const at = (i: number): Cell => (vertical ? { row: i, col: line } : { row: line, col: i });
      for (let start = 0; start < size; start++) {
        let sum = 0;
        for (let end = start; end < size; end++) {
          const { row, col } = at(end);
          sum += board[row][col];
          if (sum > target) break;
          if (end > start && sum === target) {
            runs.push(Array.from({ length: end - start + 1 }, (_, k) => at(start + k)));
          }
        }
      }
    }
  }
  return runs;
}

export function swipeSplit(state: GameState, row: number, col: number, dir: Dir): SwipeResult {
  const invalid: SwipeResult = { state, waves: [], valid: false, move: null };
  const size = state.board.length;
  if (state.over || !inBounds(row, col, size) || !isSplittable(state.board[row][col])) return invalid;

  const value = state.board[row][col];
  const line: Cell[] = [];
  for (let r = row, c = col; inBounds(r, c, size); r += DIRS[dir].dr, c += DIRS[dir].dc) {
    line.push({ row: r, col: c });
  }

  const split = cloneBoard(state.board);
  split[row][col] = Math.floor(value / 10);
  for (let i = line.length - 1; i >= 2; i--) {
    split[line[i].row][line[i].col] = state.board[line[i - 1].row][line[i - 1].col];
  }
  if (line.length >= 2) split[line[1].row][line[1].col] = value % 10;
  const move = { from: { row, col }, board: split, changed: line };

  const target = state.target;
  let board: Grid = split;
  let rng = state.rng;
  const waves: Wave[] = [];
  for (let index = 1; index <= CONFIG.maxWaves; index++) {
    const runs = findRuns(board, target);
    if (runs.length === 0) break;

    const union = new Map<number, Cell>();
    for (const run of runs) for (const cell of run) union.set(cell.row * size + cell.col, cell);
    const cleared = [...union.values()];
    const multiplier = multiplierFor(index);
    const points = runs.reduce(
      (sum, run) => sum + target * run.length * CONFIG.split.runScoreFactor * multiplier,
      0,
    );
    const settled = collapse('split', board, cleared, rng);
    waves.push({
      index,
      multiplier,
      points,
      carried: [],
      cleared,
      groups: runs.length,
      preClear: board,
      board: settled.board,
      moved: settled.moved,
    });
    board = settled.board;
    rng = settled.rng;
  }

  return { state: finishSwipe(state, board, rng, waves, !hasLegalSplit(board)), waves, valid: true, move };
}
