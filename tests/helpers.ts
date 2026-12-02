import { type Board, formatBoard, isCleared, parseBoard } from '../src/engine/board.ts';
import { startLevel } from '../src/engine/game.ts';
import { stepsFrom } from '../src/engine/solver.ts';

/** A board from its rows in the text form. */
export const board = (...rows: string[]): Board => parseBoard(rows);

/** The text form of a board, for readable expectations. */
export const rowsOf = (value: Board): string[] => formatBoard(value);

/** A fresh game on a board made from rows; the par does not matter to the rules. */
export const gameOn = (...rows: string[]) => startLevel({ rows, par: 1 });

/**
 * The par by a plain breadth-first search over the engine's moves: no bound, no
 * pruning, no shared dead set, so it shares nothing with the solver's shortcuts.
 * Returns the fewest swipes, `null` for none, or `'capped'` once `cap` distinct
 * boards have been seen without an answer.
 */
export function plainPar(start: Board, cap: number): number | null | 'capped' {
  const keyOf = (value: Board) => String.fromCharCode(...value.cells.map((cell) => cell + 1));
  if (isCleared(start)) return 0;
  const seen = new Set([keyOf(start)]);
  let frontier = [start];
  for (let swipes = 1; frontier.length > 0; swipes++) {
    const next: Board[] = [];
    for (const current of frontier) {
      for (const step of stepsFrom(current)) {
        if (isCleared(step.board)) return swipes;
        const key = keyOf(step.board);
        if (seen.has(key)) continue;
        if (seen.size >= cap) return 'capped';
        seen.add(key);
        next.push(step.board);
      }
    }
    frontier = next;
  }
  return null;
}
