/**
 * Pointer (touch and mouse) and keyboard input, reduced to previews, swipes
 * and commands. It holds no rule: the caller decides what a swipe does. In
 * whole-board mode a swipe has a direction only: it starts anywhere, arrow keys
 * swipe without a selection, and there are no previews and no cursor.
 */
import { CONFIG } from './config.ts';
import type { Dir, Pos } from './engine/board.ts';

export type Command = 'back' | 'hint' | 'mute' | 'restart' | 'undo';

export interface InputHandlers {
  /** False while something other than the board has the user's attention. */
  enabled(): boolean;
  /** A drag points at a direction past the threshold; null when it falls back under it or ends. */
  onPreview(from: Pos, dir: Dir | null): void;
  /** A drag ended past the threshold, or Shift with an arrow key was pressed; in whole-board mode, any arrow key. */
  onSwipe(row: number, col: number, dir: Dir): void;
  onCursor(row: number, col: number): void;
  onCommand(command: Command): void;
}

const ARROWS: Readonly<Record<string, Dir | undefined>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

const MOVES: Readonly<Record<Dir, readonly [number, number]>> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

const COMMANDS: Readonly<Record<string, Command | undefined>> = {
  Escape: 'back',
  h: 'hint',
  m: 'mute',
  r: 'restart',
  u: 'undo',
  z: 'undo',
};

interface Drag {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly from: Pos;
  dir: Dir | null;
}

export function attachInput(
  board: HTMLElement,
  grid: HTMLElement,
  handlers: InputHandlers,
): { setSize(rows: number, cols: number): void; setWholeBoard(whole: boolean): void; resetCursor(): void } {
  let rows = 1;
  let cols = 1;
  let cursor: Pos = { row: 0, col: 0 };
  let drag: Drag | null = null;
  let whole = false;

  const clamp = (n: number, size: number) => Math.min(size - 1, Math.max(0, n));
  const cellAt = (x: number, y: number): Pos => {
    const rect = grid.getBoundingClientRect();
    return {
      row: clamp(Math.floor(((y - rect.top) / rect.height) * rows), rows),
      col: clamp(Math.floor(((x - rect.left) / rect.width) * cols), cols),
    };
  };

  const endDrag = (event: PointerEvent, commit: boolean) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { from, dir } = drag;
    drag = null;
    if (dir && !whole) handlers.onPreview(from, null);
    if (dir && commit) handlers.onSwipe(from.row, from.col, dir);
  };

  board.addEventListener('pointerdown', (event) => {
    if (!handlers.enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const from = cellAt(event.clientX, event.clientY);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, from, dir: null };
    if (!whole) {
      cursor = from;
      handlers.onCursor(from.row, from.col);
    }
    board.setPointerCapture(event.pointerId);
  });

  board.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const threshold = Math.max(CONFIG.input.minSwipePx, (grid.getBoundingClientRect().width / cols) * CONFIG.input.swipeFraction);
    const dir: Dir | null =
      Math.max(Math.abs(dx), Math.abs(dy)) < threshold
        ? null
        : Math.abs(dx) > Math.abs(dy)
          ? dx > 0
            ? 'right'
            : 'left'
          : dy > 0
            ? 'down'
            : 'up';
    if (dir === drag.dir) return;
    drag.dir = dir;
    if (!whole) handlers.onPreview(drag.from, dir);
  });

  board.addEventListener('pointerup', (event) => endDrag(event, true));
  board.addEventListener('pointercancel', (event) => endDrag(event, false));
  board.addEventListener('contextmenu', (event) => event.preventDefault());

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const command = COMMANDS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (command) {
      handlers.onCommand(command);
      return;
    }
    const dir = ARROWS[event.key];
    if (!dir || !handlers.enabled()) return;
    event.preventDefault();
    if (whole || event.shiftKey) {
      handlers.onSwipe(cursor.row, cursor.col, dir);
    } else {
      const [dr, dc] = MOVES[dir];
      cursor = { row: clamp(cursor.row + dr, rows), col: clamp(cursor.col + dc, cols) };
      handlers.onCursor(cursor.row, cursor.col);
    }
  });

  return {
    setSize(nextRows, nextCols) {
      rows = nextRows;
      cols = nextCols;
      drag = null;
    },
    setWholeBoard(next) {
      whole = next;
      drag = null;
    },
    resetCursor() {
      cursor = { row: Math.floor(rows / 2), col: Math.floor(cols / 2) };
      handlers.onCursor(cursor.row, cursor.col);
    },
  };
}
