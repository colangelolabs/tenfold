/**
 * Types, grid helpers, gravity with refill, and the swipe economy shared by
 * both modes. Pure and DOM-free: callers supply seeds, never clocks.
 */
import { CONFIG, targetFor } from '../config';
import { nextInt } from './rng';

export type Mode = 'carry' | 'split';
export type Dir = 'up' | 'down' | 'left' | 'right';
export type Grid = readonly (readonly number[])[];

export interface Cell {
  readonly row: number;
  readonly col: number;
}

export const DIR_LIST: readonly Dir[] = ['up', 'down', 'left', 'right'];

export const DIRS: Readonly<Record<Dir, { readonly dr: number; readonly dc: number }>> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

export interface GameState {
  readonly mode: Mode;
  /** Rows top to bottom. */
  readonly board: Grid;
  /** State of the single spawn stream. */
  readonly rng: number;
  readonly score: number;
  readonly swipesLeft: number;
  readonly over: boolean;
  /** Split mode: the sum a run must reach. Carry mode: 0. */
  readonly target: number;
  readonly swipesUsed: number;
  /** Most waves any single swipe has produced. */
  readonly longestChain: number;
}

/** One resolution wave of a swipe. */
export interface Wave {
  /** 1-based position within the swipe. */
  readonly index: number;
  readonly multiplier: number;
  readonly points: number;
  /** Carry mode: tiles that carried. */
  readonly carried: readonly Cell[];
  /** Carry mode: popped tiles. Split mode: tiles of all cleared runs. */
  readonly cleared: readonly Cell[];
  /** Pops (carry) or runs (split) in this wave; each refunds swipes. */
  readonly groups: number;
  /** Board after carries, before clearing. */
  readonly preClear: Grid;
  /** Board after clearing, falling and refill. */
  readonly board: Grid;
  /** Cells now holding a tile that fell or spawned. */
  readonly moved: readonly Cell[];
}

/** The swipe itself, before any resolution wave. */
export interface MoveInfo {
  readonly from: Cell;
  readonly board: Grid;
  readonly changed: readonly Cell[];
}

export interface SwipeResult {
  readonly state: GameState;
  readonly waves: readonly Wave[];
  readonly valid: boolean;
  readonly move: MoveInfo | null;
}

export function cloneBoard(board: Grid): number[][] {
  return board.map((row) => row.slice());
}

export function inBounds(row: number, col: number, size: number): boolean {
  return row >= 0 && col >= 0 && row < size && col < size;
}

export function cellsWhere(board: Grid, test: (value: number) => boolean): Cell[] {
  const found: Cell[] = [];
  board.forEach((line, row) => line.forEach((value, col) => test(value) && found.push({ row, col })));
  return found;
}

/** Multiplier of the k-th wave (1-based) of a swipe: x1, x2, x4, ... */
export function multiplierFor(wave: number): number {
  return 2 ** (wave - 1);
}

/** Draws the next spawn value for a mode from the stream. */
export function drawSpawn(mode: Mode, rng: number): [value: number, next: number] {
  return mode === 'carry'
    ? nextInt(rng, CONFIG.carry.digitMin, CONFIG.carry.digitMax)
    : nextInt(rng, CONFIG.split.valueMin, CONFIG.split.valueMax);
}

/**
 * Removes the given cells, drops each column's survivors, and fills the top
 * of each column from the stream. Columns are visited left to right and new
 * tiles are drawn from the top row down.
 */
export function collapse(
  mode: Mode,
  board: Grid,
  removed: readonly Cell[],
  rng: number,
): { board: number[][]; rng: number; moved: Cell[] } {
  const size = board.length;
  const next = cloneBoard(board);
  const moved: Cell[] = [];
  let stream = rng;
  for (let col = 0; col < size; col++) {
    const gone = new Set(removed.filter((cell) => cell.col === col).map((cell) => cell.row));
    if (gone.size === 0) continue;
    const kept: number[] = [];
    for (let row = 0; row < size; row++) if (!gone.has(row)) kept.push(board[row][col]);
    const fresh = gone.size;
    for (let row = 0; row < size; row++) {
      if (row < fresh) {
        const [value, after] = drawSpawn(mode, stream);
        stream = after;
        next[row][col] = value;
      } else {
        next[row][col] = kept[row - fresh];
      }
    }
    for (let row = 0; row <= Math.max(...gone); row++) moved.push({ row, col });
  }
  return { board: next, rng: stream, moved };
}

/**
 * Applies the swipe economy to the state a mode produced: one swipe spent,
 * refunds and points from the waves, the new target, and the end of the run.
 * `stuck` is true when the mode has no legal swipe left.
 */
export function finishSwipe(
  state: GameState,
  board: Grid,
  rng: number,
  waves: readonly Wave[],
  stuck: boolean,
): GameState {
  const score = state.score + waves.reduce((sum, wave) => sum + wave.points, 0);
  const refunds = waves.reduce((sum, wave) => sum + wave.groups, 0) * CONFIG.refundPerClear;
  const swipesLeft = state.swipesLeft - 1 + refunds;
  return {
    ...state,
    board,
    rng,
    score,
    swipesLeft,
    over: swipesLeft <= 0 || stuck,
    target: state.mode === 'split' ? targetFor(score) : 0,
    swipesUsed: state.swipesUsed + 1,
    longestChain: Math.max(state.longestChain, waves.length),
  };
}
