/**
 * Sweep: a swipe slides the whole board one way. Digits merge while their sum
 * stays within the target and a sum of exactly the target becomes a gold tile;
 * gold tiles merge only with their equal, doubling. Every swipe that changes the
 * board drops a new digit, and the run is over when no direction changes it.
 * Pure: a seed and a list of directions always give the same run.
 */
import { type Board, DIR_LIST, type Dir, EMPTY, isDigit, type Pos } from './board.ts';
import { type Stream, stream } from './rng.ts';
import { RULES } from './rules.ts';

const SWEEP = RULES.sweep;

export interface SweepState {
  /** Cells hold nothing, a digit, or a gold tile: the target times a power of two. */
  readonly board: Board;
  /** The sum of the values of every tile merges have made. */
  readonly score: number;
  readonly swipes: number;
  /** The highest gold tile made; 0 for none. */
  readonly top: number;
  /** The random stream's state; the next drop reads it. */
  readonly rng: number;
  /** No direction changes the board: the run is over. */
  readonly over: boolean;
}

/** One tile's travel in a swipe. A tile that does not move has `from` equal to `to`. */
export interface SweepMove {
  readonly from: Pos;
  readonly to: Pos;
  /** The tile's value before the swipe. */
  readonly value: number;
  /** The value of the tile it merged into, made at `to`; null for a tile that merged with nothing. */
  readonly into: number | null;
}

export interface SweepStep {
  readonly state: SweepState;
  /** The swipe changed nothing: same state, no drop. */
  readonly refused: boolean;
  /** Every tile of the board before the swipe, with where it went; empty when refused. */
  readonly moves: readonly SweepMove[];
  /** The values of the tiles the merges made, in the order they were made. */
  readonly made: readonly number[];
  /** What the swipe added to the score. */
  readonly gained: number;
  /** The tile dropped after the swipe. */
  readonly drop: { readonly pos: Pos; readonly digit: number } | null;
  /** This swipe made the first tile of at least the goal. */
  readonly goalReached: boolean;
}

/** A gold tile: a ten or more, since no digit reaches the target. */
export const isGold = (cell: number): boolean => cell >= RULES.target;

/** Whether `value` is one a gold tile can have: the target times a power of two. */
export const isGoldValue = (value: number): boolean => Number.isInteger(value) && value >= RULES.target && Number.isInteger(Math.log2(value / RULES.target));

/** A gold tile's step on the ladder: 0 for the target, 1 for twice it, and so on. */
export const tierOf = (value: number): number => Math.log2(value / RULES.target);

const canMerge = (ahead: number, behind: number): boolean =>
  isDigit(ahead) && isDigit(behind) ? ahead + behind <= RULES.target : isGold(ahead) && ahead === behind;

/** The cell `index` steps from the edge a swipe moves toward, in line number `line`. */
function cellOn(side: number, dir: Dir, line: number, index: number): Pos {
  switch (dir) {
    case 'left':
      return { row: line, col: index };
    case 'right':
      return { row: line, col: side - 1 - index };
    case 'up':
      return { row: index, col: line };
    case 'down':
      return { row: side - 1 - index, col: line };
  }
}

interface Slide {
  readonly cells: readonly number[];
  readonly moves: readonly SweepMove[];
  readonly made: readonly number[];
}

/** Slides every tile toward `dir` and merges as far as the rules allow; a tile made by a merge does not merge again. */
function slide(board: Board, dir: Dir): Slide {
  const side = board.rows;
  const cells = Array.from({ length: side * side }, () => EMPTY);
  const moves: SweepMove[] = [];
  const made: number[] = [];
  for (let line = 0; line < side; line++) {
    const stacked: { value: number; fresh: boolean; from: { pos: Pos; value: number }[] }[] = [];
    for (let i = 0; i < side; i++) {
      const pos = cellOn(side, dir, line, i);
      const value = board.cells[pos.row * side + pos.col];
      if (value === EMPTY) continue;
      const ahead = stacked[stacked.length - 1];
      if (ahead && !ahead.fresh && canMerge(ahead.value, value)) {
        ahead.value = isDigit(value) ? ahead.value + value : ahead.value * 2;
        ahead.fresh = true;
        ahead.from.push({ pos, value });
        made.push(ahead.value);
      } else {
        stacked.push({ value, fresh: false, from: [{ pos, value }] });
      }
    }
    stacked.forEach((tile, index) => {
      const to = cellOn(side, dir, line, index);
      cells[to.row * side + to.col] = tile.value;
      for (const { pos, value } of tile.from) moves.push({ from: pos, to, value, into: tile.fresh ? tile.value : null });
    });
  }
  return { cells, moves, made };
}

/** The directions that change the board. */
export const legalDirs = (board: Board): Dir[] => DIR_LIST.filter((dir) => slide(board, dir).cells.some((cell, i) => cell !== board.cells[i]));

/** A digit drawn by the drop weights. */
function weightedDigit(roll: Stream): number {
  const total = SWEEP.dropWeights.reduce((sum, weight) => sum + weight, 0);
  let at = roll.next() * total;
  for (const [i, weight] of SWEEP.dropWeights.entries()) {
    at -= weight;
    if (at < 0) return RULES.digitMin + i;
  }
  return RULES.digitMax;
}

/** A new run on a board with `startTiles` digits in cells drawn from `seed`. */
export function startSweep(seed: number): SweepState {
  const roll = stream(seed | 0);
  const side = SWEEP.side;
  const spots = Array.from({ length: side * side }, (_, i) => i);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(roll.next() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  const cells = Array.from({ length: side * side }, () => EMPTY);
  for (const spot of spots.slice(0, SWEEP.startTiles)) cells[spot] = weightedDigit(roll);
  return { board: { rows: side, cols: side, cells }, score: 0, swipes: 0, top: 0, rng: roll.state, over: false };
}

/**
 * Slides the board toward `dir`. A swipe that changes nothing is refused: the
 * same state comes back. Any other swipe scores its merges and drops one digit
 * into an empty cell, which there always is: tiles only moved, or two became one.
 * A board with an empty cell and a tile always has a direction that moves one
 * (rows packed to both edges are full or empty, and so are the columns), so
 * only a full board is checked for the end.
 */
export function applySweepSwipe(state: SweepState, dir: Dir): SweepStep {
  const slid = slide(state.board, dir);
  if (slid.cells.every((cell, i) => cell === state.board.cells[i])) {
    return { state, refused: true, moves: [], made: [], gained: 0, drop: null, goalReached: false };
  }
  const roll = stream(state.rng);
  const empty = slid.cells.flatMap((cell, i) => (cell === EMPTY ? [i] : []));
  const at = empty[Math.floor(roll.next() * empty.length)];
  const digit = weightedDigit(roll);
  const cells = slid.cells.slice();
  cells[at] = digit;
  const board: Board = { ...state.board, cells };
  const gained = slid.made.reduce((sum, value) => sum + value, 0);
  const top = Math.max(state.top, ...slid.made.filter(isGold));
  return {
    state: { board, score: state.score + gained, swipes: state.swipes + 1, top, rng: roll.state, over: !cells.includes(EMPTY) && legalDirs(board).length === 0 },
    refused: false,
    moves: slid.moves,
    made: slid.made,
    gained,
    drop: { pos: { row: Math.floor(at / board.cols), col: at % board.cols }, digit },
    goalReached: state.top < SWEEP.goalTile && top >= SWEEP.goalTile,
  };
}
