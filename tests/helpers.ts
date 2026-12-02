import { type Board, formatBoard, parseBoard } from '../src/engine/board.ts';
import { startLevel } from '../src/engine/game.ts';

/** A board from its rows in the text form. */
export const board = (...rows: string[]): Board => parseBoard(rows);

/** The text form of a board, for readable expectations. */
export const rowsOf = (value: Board): string[] => formatBoard(value);

/** A fresh game on a board made from rows; the par does not matter to the rules. */
export const gameOn = (...rows: string[]) => startLevel({ rows, par: 1 });
