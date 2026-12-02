/** The rule of one swipe: what it does to a board, and the board it leaves. */
import { type Board, type Dir, DIRS, EMPTY, isTile, type Pos, STONE } from './board.ts';
import { RULES } from './rules.ts';

export type Refusal = 'no-tile' | 'edge' | 'stone' | 'too-large';

export type Outcome =
  /** Both tiles go, and so does every stone beside either of them. */
  | { readonly kind: 'clear'; readonly from: Pos; readonly to: Pos; readonly broken: readonly Pos[] }
  /** The source empties and the destination shows `sum`. */
  | { readonly kind: 'merge'; readonly from: Pos; readonly to: Pos; readonly sum: number }
  /** The tile moves to `to`, the last empty cell before a tile, a stone or the edge. */
  | { readonly kind: 'slide'; readonly from: Pos; readonly to: Pos }
  /** Nothing changes. `sum` is the would-be sum of a `too-large` refusal. */
  | { readonly kind: 'refused'; readonly reason: Refusal; readonly sum?: number };

const inBounds = (board: Board, row: number, col: number): boolean =>
  row >= 0 && col >= 0 && row < board.rows && col < board.cols;

/** What swiping the cell at (row, col) in a direction would do to the board. */
export function outcomeOf(board: Board, row: number, col: number, dir: Dir): Outcome {
  const { cols, cells } = board;
  if (!inBounds(board, row, col) || !isTile(cells[row * cols + col])) return { kind: 'refused', reason: 'no-tile' };
  const { dr, dc } = DIRS[dir];
  const from = { row, col };
  const to = { row: row + dr, col: col + dc };
  if (!inBounds(board, to.row, to.col)) return { kind: 'refused', reason: 'edge' };

  const neighbour = cells[to.row * cols + to.col];
  if (neighbour === STONE) return { kind: 'refused', reason: 'stone' };
  if (neighbour === EMPTY) {
    let landing = to;
    while (inBounds(board, landing.row + dr, landing.col + dc) && cells[(landing.row + dr) * cols + landing.col + dc] === EMPTY) {
      landing = { row: landing.row + dr, col: landing.col + dc };
    }
    return { kind: 'slide', from, to: landing };
  }

  const sum = cells[row * cols + col] + neighbour;
  if (sum > RULES.target) return { kind: 'refused', reason: 'too-large', sum };
  if (sum < RULES.target) return { kind: 'merge', from, to, sum };
  const broken = [from, to].flatMap((pos) =>
    Object.values(DIRS)
      .map((step) => ({ row: pos.row + step.dr, col: pos.col + step.dc }))
      .filter((near) => inBounds(board, near.row, near.col) && cells[near.row * cols + near.col] === STONE),
  );
  return { kind: 'clear', from, to, broken };
}

/** The board after an outcome; a refusal leaves the very same board. */
export function applyOutcome(board: Board, outcome: Outcome): Board {
  if (outcome.kind === 'refused') return board;
  const cells = board.cells.slice();
  const at = (pos: Pos) => pos.row * board.cols + pos.col;
  const moved = cells[at(outcome.from)];
  cells[at(outcome.from)] = EMPTY;
  if (outcome.kind === 'slide') cells[at(outcome.to)] = moved;
  else if (outcome.kind === 'merge') cells[at(outcome.to)] = outcome.sum;
  else {
    cells[at(outcome.to)] = EMPTY;
    for (const stone of outcome.broken) cells[at(stone)] = EMPTY;
  }
  return { ...board, cells };
}
