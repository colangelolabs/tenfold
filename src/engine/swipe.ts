/** The rule of one swipe: what it does to a board, and the board it leaves. */
import { type Board, type Dir, DIRS, DOUBLER, EMPTY, isFrozen, isMovable, type Pos, STONE, thaw, WALL, WILD } from './board.ts';
import { RULES } from './rules.ts';

export type Refusal = 'no-tile' | 'edge' | 'wall' | 'stone' | 'frozen' | 'too-large' | 'no-pair';

/**
 * Every outcome but a plain slide has `to` at the cell the swiped tile met. A
 * slid one (`slid`) started at `from`, travelled to the empty cell before `to`
 * and acted there.
 */
export type Outcome =
  /** Both tiles go; stones beside the pair break and frozen tiles beside it thaw. */
  | { readonly kind: 'clear'; readonly from: Pos; readonly to: Pos; readonly broken: readonly Pos[]; readonly thawed: readonly Pos[]; readonly slid: boolean }
  /** The source empties and the destination shows `sum`. */
  | { readonly kind: 'merge'; readonly from: Pos; readonly to: Pos; readonly sum: number; readonly slid: boolean }
  /** The doubling tile is used up and the destination shows the digit doubled. */
  | { readonly kind: 'double'; readonly from: Pos; readonly to: Pos; readonly value: number; readonly slid: boolean }
  /** The tile moves to `to`, the last empty cell before whatever stops it. */
  | { readonly kind: 'slide'; readonly from: Pos; readonly to: Pos }
  /** Nothing changes. `sum` is the would-be sum of a `too-large` refusal. */
  | { readonly kind: 'refused'; readonly reason: Refusal; readonly sum?: number };

type Pair =
  | { readonly kind: 'clear' }
  | { readonly kind: 'merge'; readonly sum: number }
  | { readonly kind: 'double'; readonly value: number }
  | Extract<Outcome, { kind: 'refused' }>;

const CLEAR: Pair = { kind: 'clear' };
const NO_PAIR: Pair = { kind: 'refused', reason: 'no-pair' };

const inBounds = (board: Board, row: number, col: number): boolean =>
  row >= 0 && col >= 0 && row < board.rows && col < board.cols;

/** What swiping tile `a` onto tile `b` makes, neither frozen: a clear, a merge, a doubling or a refusal. */
function pairOf(a: number, b: number): Pair {
  if (a === WILD || b === WILD) return a === DOUBLER || b === DOUBLER ? NO_PAIR : CLEAR;
  const doubling = a === DOUBLER || b === DOUBLER;
  if (doubling && a === b) return NO_PAIR;
  const sum = doubling ? 2 * (a === DOUBLER ? b : a) : a + b;
  if (sum > RULES.target) return { kind: 'refused', reason: 'too-large', sum };
  if (sum === RULES.target) return CLEAR;
  return doubling ? { kind: 'double', value: sum } : { kind: 'merge', sum };
}

/** What swiping the cell at (row, col) in a direction would do to the board. */
export function outcomeOf(board: Board, row: number, col: number, dir: Dir): Outcome {
  const { cols, cells } = board;
  const at = (pos: Pos): number => cells[pos.row * cols + pos.col];
  const refused = (reason: Refusal): Outcome => ({ kind: 'refused', reason });
  const source = inBounds(board, row, col) ? cells[row * cols + col] : EMPTY;
  if (isFrozen(source)) return refused('frozen');
  if (!isMovable(source)) return refused('no-tile');
  const { dr, dc } = DIRS[dir];
  const from = { row, col };
  const ahead = (pos: Pos): Pos => ({ row: pos.row + dr, col: pos.col + dc });
  const first = ahead(from);
  if (!inBounds(board, first.row, first.col)) return refused('edge');

  /** The swipe of the tile now at `stop` onto the tile at `hit`, next to it. */
  const meet = (stop: Pos, hit: Pos, slid: boolean): Outcome => {
    const pair = pairOf(at(from), at(hit));
    if (pair.kind === 'refused') return pair;
    if (pair.kind === 'merge' || pair.kind === 'double') return { ...pair, from, to: hit, slid };
    const near = [stop, hit].flatMap((pos) =>
      Object.values(DIRS)
        .map((step) => ({ row: pos.row + step.dr, col: pos.col + step.dc }))
        .filter((pos) => inBounds(board, pos.row, pos.col)),
    );
    return {
      kind: 'clear',
      from,
      to: hit,
      broken: near.filter((pos) => at(pos) === STONE),
      thawed: near.filter((pos) => isFrozen(at(pos))),
      slid,
    };
  };

  const neighbour = at(first);
  if (neighbour === WALL) return refused('wall');
  if (neighbour === STONE) return refused('stone');
  if (isFrozen(neighbour)) return refused('frozen');
  if (neighbour !== EMPTY) return meet(from, first, false);

  let stop = first;
  while (inBounds(board, ahead(stop).row, ahead(stop).col) && at(ahead(stop)) === EMPTY) stop = ahead(stop);
  const hit = ahead(stop);
  if (RULES.slideMerges && inBounds(board, hit.row, hit.col) && isMovable(at(hit))) {
    const joined = meet(stop, hit, true);
    if (joined.kind !== 'refused') return joined;
  }
  return { kind: 'slide', from, to: stop };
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
  else if (outcome.kind === 'double') cells[at(outcome.to)] = outcome.value;
  else {
    cells[at(outcome.to)] = EMPTY;
    for (const stone of outcome.broken) cells[at(stone)] = EMPTY;
    for (const ice of outcome.thawed) cells[at(ice)] = thaw(cells[at(ice)]);
  }
  return { ...board, cells };
}
