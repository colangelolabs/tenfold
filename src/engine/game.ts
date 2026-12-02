/** Entry points of the engine: start a game, swipe, preview the next spawn. */
import { CONFIG, targetFor } from '../config';
import { type Dir, type GameState, type Mode, type SwipeResult, drawSpawn } from './board';
import { swipeCarry } from './carry';
import { findRuns, hasLegalSplit, swipeSplit } from './split';

function drawBoard(mode: Mode, rng: number): { board: number[][]; rng: number } {
  let stream = rng;
  const board: number[][] = [];
  for (let row = 0; row < CONFIG.boardSize; row++) {
    const line: number[] = [];
    for (let col = 0; col < CONFIG.boardSize; col++) {
      const [value, next] = drawSpawn(mode, stream);
      stream = next;
      line.push(value);
    }
    board.push(line);
  }
  return { board, rng: stream };
}

/**
 * A new game from a seed. The initial board comes from the same stream as
 * later spawns; split boards are redrawn until they hold no matching run
 * and at least one legal swipe.
 */
export function newGame(mode: Mode, seed: number): GameState {
  const target = mode === 'split' ? targetFor(0) : 0;
  let drawn = drawBoard(mode, seed | 0);
  while (mode === 'split' && (findRuns(drawn.board, target).length > 0 || !hasLegalSplit(drawn.board))) {
    drawn = drawBoard(mode, drawn.rng);
  }
  return {
    mode,
    board: drawn.board,
    rng: drawn.rng,
    score: 0,
    swipesLeft: CONFIG.startingSwipes,
    over: false,
    target,
    swipesUsed: 0,
    longestChain: 0,
  };
}

/** Swipes the tile at (row, col). An invalid swipe returns the same state and spends nothing. */
export function applySwipe(state: GameState, row: number, col: number, dir: Dir): SwipeResult {
  return state.mode === 'carry' ? swipeCarry(state, row, col, dir) : swipeSplit(state, row, col, dir);
}

/** The value the next spawn will take. */
export function peekSpawn(state: GameState): number {
  return drawSpawn(state.mode, state.rng)[0];
}
