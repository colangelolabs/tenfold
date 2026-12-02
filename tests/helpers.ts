import { CONFIG, targetFor } from '../src/config';
import { drawSpawn, type GameState, type Mode } from '../src/engine/board';

/** A 5x5 board of `fill` with the given [row, col, value] cells set. */
export function boardOf(fill: number, cells: ReadonlyArray<readonly [number, number, number]> = []): number[][] {
  const board = Array.from({ length: CONFIG.boardSize }, () => new Array<number>(CONFIG.boardSize).fill(fill));
  for (const [row, col, value] of cells) board[row][col] = value;
  return board;
}

/**
 * A state with an exact board, built directly instead of drawn. The default
 * seed makes the first split spawns 73, 33, 29, 54, 87 (all above any target
 * sum used here, so refills never form runs by themselves).
 */
export function stateFrom(
  mode: Mode,
  board: number[][],
  options: { seed?: number; swipesLeft?: number; score?: number } = {},
): GameState {
  const score = options.score ?? 0;
  return {
    mode,
    board,
    rng: options.seed ?? 2,
    score,
    swipesLeft: options.swipesLeft ?? CONFIG.startingSwipes,
    over: false,
    target: mode === 'split' ? targetFor(score) : 0,
    swipesUsed: 0,
    longestChain: 0,
  };
}

/** The next `count` spawn values the stream yields from `seed`. */
export function spawns(mode: Mode, seed: number, count: number): number[] {
  const values: number[] = [];
  let rng = seed;
  for (let i = 0; i < count; i++) {
    const [value, next] = drawSpawn(mode, rng);
    values.push(value);
    rng = next;
  }
  return values;
}
