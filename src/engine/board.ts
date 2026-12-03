/** Board and level types, the level text form, and small helpers. Pure and DOM-free. */
import { RULES } from './rules.ts';

export type Dir = 'up' | 'down' | 'left' | 'right';

export const DIR_LIST: readonly Dir[] = ['up', 'down', 'left', 'right'];

export const DIRS: Readonly<Record<Dir, { readonly dr: number; readonly dc: number }>> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

/**
 * A cell holds one of these or a digit tile, 1 to 9. A frozen tile of digit d
 * is `freeze(d)`, above every digit.
 */
export const EMPTY = 0;
export const STONE = -1;
export const WALL = -2;
export const WILD = -3;
export const DOUBLER = -4;

export const freeze = (digit: number): number => RULES.digitMax + digit;

export const thaw = (cell: number): number => cell - RULES.digitMax;

export interface Pos {
  readonly row: number;
  readonly col: number;
}

export interface Board {
  readonly rows: number;
  readonly cols: number;
  /** Row-major cell values. */
  readonly cells: readonly number[];
}

/**
 * A shipped level: rows in the text form (`1`-`9` tile, `a`-`i` frozen tile 1 to
 * 9, `*` wild, `D` doubling, `.` empty, `#` stone, `X` wall) and its par.
 */
export interface Level {
  readonly rows: readonly string[];
  /** The fewest swipes that clear every number. */
  readonly par: number;
  /** One line shown under the board. */
  readonly hint?: string;
  /** Shows an arrow for the next swipe of the shortest solution. */
  readonly tutorial?: boolean;
}

export const isDigit = (cell: number): boolean => cell >= RULES.digitMin && cell <= RULES.digitMax;

export const isFrozen = (cell: number): boolean => cell > RULES.digitMax;

/** A tile of any kind, a frozen one included. */
export const isTile = (cell: number): boolean => isDigit(cell) || isFrozen(cell) || cell === WILD || cell === DOUBLER;

/** A tile the player can swipe: any but a frozen one. */
export const isMovable = (cell: number): boolean => isTile(cell) && !isFrozen(cell);

/** The digit a tile counts for in a sum, frozen or not; 0 for a wild or doubling tile and for what is no tile. */
export const digitOf = (cell: number): number => (isFrozen(cell) ? thaw(cell) : isDigit(cell) ? cell : 0);

const DIGITS = Array.from({ length: RULES.digitMax - RULES.digitMin + 1 }, (_, i) => RULES.digitMin + i);

const SYMBOLS = new Map<string, number>([
  ['.', EMPTY],
  ['#', STONE],
  ['X', WALL],
  ['*', WILD],
  ['D', DOUBLER],
  ...DIGITS.map((digit): [string, number] => [String(digit), digit]),
  ...DIGITS.map((digit): [string, number] => [String.fromCharCode(96 + digit), freeze(digit)]),
]);

const SYMBOL_OF = new Map([...SYMBOLS].map(([symbol, cell]) => [cell, symbol]));

/** Parses the text form; throws on an unknown symbol, ragged rows or a side over the maximum. */
export function parseBoard(rows: readonly string[]): Board {
  const cols = rows[0]?.length ?? 0;
  if (rows.length < 1 || rows.length > RULES.maxSide || cols < 1 || cols > RULES.maxSide) {
    throw new Error(`Board must be 1 to ${RULES.maxSide} rows and columns: ${rows.join('/')}`);
  }
  const cells = rows.flatMap((line) => {
    if (line.length !== cols) throw new Error(`Rows differ in length: ${rows.join('/')}`);
    return [...line].map((symbol) => {
      const cell = SYMBOLS.get(symbol);
      if (cell === undefined) throw new Error(`Unknown symbol "${symbol}" in ${rows.join('/')}`);
      return cell;
    });
  });
  return { rows: rows.length, cols, cells };
}

/** The text form of a board, one string per row. */
export function formatBoard(board: Board): string[] {
  return Array.from({ length: board.rows }, (_, row) =>
    board.cells
      .slice(row * board.cols, (row + 1) * board.cols)
      .map((cell) => SYMBOL_OF.get(cell) as string)
      .join(''),
  );
}

/** One string naming a board: its rows joined by `/`. */
export const boardKey = (board: Board): string => formatBoard(board).join('/');

/** The key of a level's starting board, as progress stores it. */
export const levelKey = (level: Level): string => level.rows.join('/');

export const cellAt = (board: Board, row: number, col: number): number => board.cells[row * board.cols + col];

/** Tiles of every kind. */
export const tileCount = (board: Board): number => board.cells.filter(isTile).length;

export const stoneCount = (board: Board): number => board.cells.filter((cell) => cell === STONE).length;

export const wallCount = (board: Board): number => board.cells.filter((cell) => cell === WALL).length;

/** The digits of the digit and frozen tiles, added; wild and doubling tiles add nothing. */
export const tileSum = (board: Board): number => board.cells.reduce((sum, cell) => sum + digitOf(cell), 0);

/** A tile the win counts: a digit tile, or a frozen one, which must thaw and clear like any other. */
export const isNumber = (cell: number): boolean => isDigit(cell) || isFrozen(cell);

/** The win rule: true when no number is left. Stones, wild tiles, doubling tiles and walls may stay. */
export const isCleared = (board: Board): boolean => !board.cells.some(isNumber);

/** True when the cells that are not walls form one connected region. */
export function isConnected(board: Board): boolean {
  const open = board.cells.map((cell) => cell !== WALL);
  const start = open.indexOf(true);
  if (start < 0) return true;
  const seen = new Set([start]);
  const queue = [start];
  for (const index of queue) {
    const row = Math.floor(index / board.cols);
    const col = index % board.cols;
    for (const { dr, dc } of Object.values(DIRS)) {
      const [r, c] = [row + dr, col + dc];
      const next = r * board.cols + c;
      if (r >= 0 && c >= 0 && r < board.rows && c < board.cols && open[next] && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen.size === open.filter(Boolean).length;
}
