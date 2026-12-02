/** Glow hints: which tiles have a single swipe that pops (carry) or clears (split). */
import { DIR_LIST, type GameState } from './board';
import { applySwipe } from './game';

/** Simulates every swipe on a copy of the state; the real spawn stream is untouched. */
export function hintGrid(state: GameState): boolean[][] {
  const size = state.board.length;
  const grid = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  if (state.over) return grid;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      grid[row][col] = DIR_LIST.some((dir) => {
        const result = applySwipe(state, row, col, dir);
        return result.valid && result.waves.some((wave) => wave.cleared.length > 0);
      });
    }
  }
  return grid;
}
