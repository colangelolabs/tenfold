import { type Board, formatBoard, isCleared, parseBoard } from '../src/engine/board.ts';
import { startLevel } from '../src/engine/game.ts';
import { stepsFrom } from '../src/engine/solver.ts';
import type { Rng } from '../scripts/levels/rng.ts';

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
  const keyOf = (value: Board) => String.fromCharCode(...value.cells.map((cell) => cell + 16));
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

/** The mechanics a board shows, by the symbols of its text form. */
export const mechanicsOf = (rows: readonly string[]) => {
  const text = rows.join('');
  return {
    walls: text.includes('X'),
    stones: text.includes('#'),
    frozen: /[a-i]/.test(text),
    wild: text.includes('*'),
    doubling: text.includes('D'),
  };
};

/**
 * A seeded board of up to 3 by 4 with at least two tiles: pairs that make ten
 * (one of the two sometimes frozen), a stray tile now and then, and a few
 * walls, stones, wild and doubling tiles, so every cell type turns up.
 */
export function randomBoard(rng: Rng): Board {
  for (;;) {
    const rows = rng.int(1, 3);
    const cols = rng.int(2, 4);
    const cells = Array.from({ length: rows * cols }, () => '.');
    const spots = rng.shuffle(cells.map((_, index) => index));
    const put = (symbol: string) => {
      const spot = spots.pop();
      if (spot !== undefined) cells[spot] = symbol;
    };
    const digit = (value: number) => (rng.int(0, 4) === 0 ? String.fromCharCode(96 + value) : String(value));
    for (let pairs = rng.int(0, 2); pairs > 0; pairs--) {
      const value = rng.int(1, 9);
      put(digit(value));
      put(String(10 - value));
    }
    if (rng.int(0, 2) === 0) put(digit(rng.int(1, 9)));
    for (let walls = rng.int(0, 2); walls > 0; walls--) put('X');
    for (let stones = rng.int(0, 2); stones > 0; stones--) put('#');
    if (rng.int(0, 2) === 0) put('*');
    if (rng.int(0, 2) === 0) put('D');
    if (cells.filter((cell) => cell !== '.' && cell !== 'X' && cell !== '#').length < 2) continue;
    return board(...Array.from({ length: rows }, (_, row) => cells.slice(row * cols, (row + 1) * cols).join('')));
  }
}
