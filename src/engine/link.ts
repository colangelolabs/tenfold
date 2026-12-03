/**
 * Link: a full board of digit tiles; a path of touching tiles (diagonals
 * included) that adds up to ten clears, the tiles above fall and new ones drop
 * in. A longer ten scores far more. A round gives a few moves to reach a goal.
 * Pure: a seed and a list of paths always give the same run.
 */
import type { Board, Pos } from './board.ts';
import { type Stream, stream } from './rng.ts';
import { RULES } from './rules.ts';

const LINK = RULES.link;

export interface LinkState {
  /** Always full of digits. */
  readonly board: Board;
  /** The round in play, from 1. */
  readonly round: number;
  /** Points made in this round. */
  readonly points: number;
  readonly moves: number;
  /** Points made in all. */
  readonly score: number;
  /** Tiles in the longest ten made. */
  readonly longest: number;
  /** The random stream's state; the next drawn tile reads it. */
  readonly rng: number;
  /** The round ended with the goal out of reach: the run is over. */
  readonly over: boolean;
}

export interface Fall {
  readonly from: Pos;
  readonly to: Pos;
}

export interface Fresh {
  readonly pos: Pos;
  readonly digit: number;
  /** Rows above its cell the tile starts. */
  readonly rows: number;
}

export interface LinkStep {
  readonly state: LinkState;
  /** The path was a ten and was played; false leaves everything else empty. */
  readonly played: boolean;
  readonly cleared: readonly Pos[];
  /** The tiles that fell, each from and to its cell. */
  readonly falls: readonly Fall[];
  /** The tiles that dropped in at the top of the columns. */
  readonly fresh: readonly Fresh[];
  readonly gained: number;
  readonly moveBack: boolean;
  readonly roundWon: boolean;
  /** No ten was left on the board, so every tile was drawn again (`state.board` is the new board). */
  readonly reshuffled: boolean;
}

const NONE = { cleared: [], falls: [], fresh: [], gained: 0, moveBack: false, roundWon: false, reshuffled: false } as const;

const DELTAS = [-1, 0, 1].flatMap((dr) => [-1, 0, 1].map((dc) => [dr, dc] as const)).filter(([dr, dc]) => dr !== 0 || dc !== 0);

export const samePos = (a: Pos, b: Pos): boolean => a.row === b.row && a.col === b.col;

const inside = (board: Board, pos: Pos): boolean => pos.row >= 0 && pos.row < board.rows && pos.col >= 0 && pos.col < board.cols;

const digitAt = (board: Board, pos: Pos): number => board.cells[pos.row * board.cols + pos.col];

/** Two different cells next to each other, a diagonal included. */
export const touches = (a: Pos, b: Pos): boolean => Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col)) === 1;

export const pathSum = (board: Board, path: readonly Pos[]): number => path.reduce((sum, pos) => sum + digitAt(board, pos), 0);

/** Points a ten of `tiles` tiles scores. */
export const tenScore = (tiles: number): number => LINK.tileScore * (tiles - 1) ** 2;

/** A ten of this many tiles gives a move back. */
export const givesMove = (tiles: number): boolean => tiles >= LINK.bonusMoveAt;

/** Points that win a round. */
export const linkGoal = (round: number): number => LINK.firstGoal + (round - 1) * LINK.goalStep;

/** Whether a path is a ten: two or more distinct cells on the board, each touching the one before, adding up to the target. */
export function isTen(board: Board, path: readonly Pos[]): boolean {
  if (path.length < 2) return false;
  const joined = path.every((pos, i) => inside(board, pos) && (i === 0 || (touches(path[i - 1], pos) && !path.slice(0, i).some((before) => samePos(before, pos)))));
  return joined && pathSum(board, path) === RULES.target;
}

export type Extension = 'ok' | 'too-large' | 'not-next';

/** Whether `pos` can join the end of a path: a cell touching its last, not already in it, that keeps the sum within the target. */
export function extension(board: Board, path: readonly Pos[], pos: Pos): Extension {
  if (!inside(board, pos)) return 'not-next';
  if (path.length === 0) return 'ok';
  if (!touches(path[path.length - 1], pos) || path.some((cell) => samePos(cell, pos))) return 'not-next';
  return pathSum(board, path) + digitAt(board, pos) > RULES.target ? 'too-large' : 'ok';
}

export const canExtend = (board: Board, path: readonly Pos[], pos: Pos): boolean => extension(board, path, pos) === 'ok';

/**
 * Calls `visit` with every ten on the board, a path of at most `maxTiles`
 * tiles, until it returns true. A path is its row-major cell indices, a list
 * that is reused: copy it to keep it. The sum bound ends a path as soon as it
 * reaches the target, so the search stays small.
 */
export function searchTens(board: Board, visit: (path: readonly number[]) => boolean | void, maxTiles = Infinity): void {
  const { rows, cols, cells } = board;
  const used = new Array<boolean>(cells.length).fill(false);
  const path: number[] = [];
  const extend = (at: number, before: number): boolean => {
    const sum = before + cells[at];
    path.push(at);
    used[at] = true;
    let stop = false;
    if (sum === RULES.target) {
      stop = path.length >= 2 && visit(path) === true;
    } else if (sum < RULES.target && path.length < maxTiles) {
      const [row, col] = [Math.floor(at / cols), at % cols];
      for (const [dr, dc] of DELTAS) {
        const [r, c] = [row + dr, col + dc];
        if (r < 0 || r >= rows || c < 0 || c >= cols || used[r * cols + c]) continue;
        if (extend(r * cols + c, sum)) {
          stop = true;
          break;
        }
      }
    }
    path.pop();
    used[at] = false;
    return stop;
  };
  for (let at = 0; at < cells.length; at++) if (extend(at, 0)) return;
}

export function hasTen(board: Board): boolean {
  let found = false;
  searchTens(board, () => (found = true));
  return found;
}

/** The cells of a path found by `searchTens`, as positions on `board`. */
export const posesOf = (board: Board, path: readonly number[]): Pos[] => path.map((cell) => ({ row: Math.floor(cell / board.cols), col: cell % board.cols }));

/** A digit drawn by the tuned weights. */
function drawDigit(roll: Stream): number {
  const total = LINK.digitWeights.reduce((sum, weight) => sum + weight, 0);
  let at = roll.next() * total;
  for (const [i, weight] of LINK.digitWeights.entries()) {
    at -= weight;
    if (at < 0) return RULES.digitMin + i;
  }
  return RULES.digitMax;
}

/** A full board drawn tile by tile, again and again until a ten exists on it. */
function dealBoard(roll: Stream): Board {
  for (;;) {
    const cells = Array.from({ length: LINK.rows * LINK.cols }, () => drawDigit(roll));
    const board = { rows: LINK.rows, cols: LINK.cols, cells };
    if (hasTen(board)) return board;
  }
}

/** A new run on a full board drawn from `seed`, with at least one ten on it. */
export function startLink(seed: number): LinkState {
  const roll = stream(seed | 0);
  const board = dealBoard(roll);
  return { board, round: 1, points: 0, moves: LINK.movesPerRound, score: 0, longest: 0, rng: roll.state, over: false };
}

/** Clears `path`, lets the tiles above fall straight down, and draws new tiles for the top of each column, left to right, top to bottom. */
function settle(board: Board, path: readonly Pos[], roll: Stream): { board: Board; falls: Fall[]; fresh: Fresh[] } {
  const { rows, cols } = board;
  const cells = board.cells.slice();
  const falls: Fall[] = [];
  const fresh: Fresh[] = [];
  for (let col = 0; col < cols; col++) {
    const gone = new Set(path.filter((pos) => pos.col === col).map((pos) => pos.row));
    let to = rows - 1;
    for (let row = rows - 1; row >= 0; row--) {
      if (gone.has(row)) continue;
      cells[to * cols + col] = board.cells[row * cols + col];
      if (to !== row) falls.push({ from: { row, col }, to: { row: to, col } });
      to--;
    }
    for (let row = 0; row <= to; row++) {
      const digit = drawDigit(roll);
      cells[row * cols + col] = digit;
      fresh.push({ pos: { row, col }, digit, rows: gone.size });
    }
  }
  return { board: { rows, cols, cells }, falls, fresh };
}

/**
 * Plays a path. One that is not a ten, and any path on a finished run, changes
 * nothing and costs no move. A ten scores by its length, costs a move (given
 * back by a long one), and wins its round when the points reach the goal; the
 * next round starts at once with a full set of moves. A run ends when a round's
 * moves run out short of the goal.
 */
export function applyLinkPath(state: LinkState, path: readonly Pos[]): LinkStep {
  if (state.over || !isTen(state.board, path)) return { state, played: false, ...NONE };
  const gained = tenScore(path.length);
  const moveBack = givesMove(path.length);
  const roundWon = state.points + gained >= linkGoal(state.round);
  const moves = roundWon ? LINK.movesPerRound : state.moves - 1 + (moveBack ? 1 : 0);
  const over = !roundWon && moves === 0;
  const roll = stream(state.rng);
  const settled = settle(state.board, path, roll);
  const reshuffled = !over && !hasTen(settled.board);
  return {
    state: {
      board: reshuffled ? dealBoard(roll) : settled.board,
      round: roundWon ? state.round + 1 : state.round,
      points: roundWon ? 0 : state.points + gained,
      moves,
      score: state.score + gained,
      longest: Math.max(state.longest, path.length),
      rng: roll.state,
      over,
    },
    played: true,
    cleared: path,
    falls: settled.falls,
    fresh: settled.fresh,
    gained,
    moveBack,
    roundWon,
    reshuffled,
  };
}
