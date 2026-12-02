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

/** A cell holds `EMPTY`, `STONE` or a tile of 1 to 9. */
export const EMPTY = 0;
export const STONE = -1;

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

/** A shipped level: rows in the text form (`1`-`9` tile, `.` empty, `#` stone) and its par. */
export interface Level {
  readonly rows: readonly string[];
  /** The fewest swipes that clear the board. */
  readonly par: number;
  /** One line shown under the board. */
  readonly hint?: string;
  /** Shows an arrow for the next swipe of the shortest solution. */
  readonly tutorial?: boolean;
}

export const isTile = (cell: number): boolean => cell >= RULES.digitMin && cell <= RULES.digitMax;

const SYMBOLS = new Map<string, number>([
  ['.', EMPTY],
  ['#', STONE],
  ...Array.from({ length: RULES.digitMax }, (_, i): [string, number] => [String(i + 1), i + 1]),
]);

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

const symbolOf = (cell: number): string => (cell === EMPTY ? '.' : cell === STONE ? '#' : String(cell));

/** The text form of a board, one string per row. */
export function formatBoard(board: Board): string[] {
  return Array.from({ length: board.rows }, (_, row) =>
    board.cells
      .slice(row * board.cols, (row + 1) * board.cols)
      .map(symbolOf)
      .join(''),
  );
}

/** One string naming a board: its rows joined by `/`. */
export const boardKey = (board: Board): string => formatBoard(board).join('/');

/** The key of a level's starting board, as progress stores it. */
export const levelKey = (level: Level): string => level.rows.join('/');

export const cellAt = (board: Board, row: number, col: number): number => board.cells[row * board.cols + col];

export const tileCount = (board: Board): number => board.cells.filter(isTile).length;

export const stoneCount = (board: Board): number => board.cells.filter((cell) => cell === STONE).length;

export const tileSum = (board: Board): number => board.cells.reduce((sum, cell) => (isTile(cell) ? sum + cell : sum), 0);

/** True when no tile and no stone is left. */
export const isCleared = (board: Board): boolean => board.cells.every((cell) => cell === EMPTY);
