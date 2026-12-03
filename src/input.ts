/**
 * Pointer (touch and mouse) and keyboard input, reduced to previews, swipes
 * and commands. It holds no rule: the caller decides what a swipe does.
 */
import { CONFIG } from './config.ts';
import type { Dir, Pos } from './engine/board.ts';

export type Command = 'back' | 'hint' | 'mute' | 'restart' | 'undo';

export interface InputHandlers {
  /** False while something other than the board has the user's attention. */
  enabled(): boolean;
  /** A drag points at a direction past the threshold; null when it falls back under it or ends. */
  onPreview(from: Pos, dir: Dir | null): void;
  /** A drag ended past the threshold, or Shift with an arrow key was pressed. */
  onSwipe(row: number, col: number, dir: Dir): void;
  onCursor(row: number, col: number): void;
  /** True when a press and a lift on the board is a tap, with no swipes. */
  tapMode(): boolean;
  /** In tap mode: a press began at `from` and the pointer is over `over`, null off the board; null when it ended or was cancelled. */
  onHold(hold: { readonly from: Pos; readonly over: Pos | null } | null): void;
  /** In tap mode: the pointer lifted over `over`, null off the board, after pressing at `from`. */
  onTap(from: Pos, over: Pos | null): void;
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
  /** Tap mode: the cell under the pointer as of the last move, null off the board. */
  over: Pos | null;
  readonly tap: boolean;
}

export function attachInput(
  board: HTMLElement,
  grid: HTMLElement,
  handlers: InputHandlers,
): { setSize(rows: number, cols: number): void; resetCursor(): void } {
  let rows = 1;
  let cols = 1;
  let cursor: Pos = { row: 0, col: 0 };
  let drag: Drag | null = null;

  const clamp = (n: number, size: number) => Math.min(size - 1, Math.max(0, n));
  const cellAt = (x: number, y: number): Pos => {
    const rect = grid.getBoundingClientRect();
    return {
      row: clamp(Math.floor(((y - rect.top) / rect.height) * rows), rows),
      col: clamp(Math.floor(((x - rect.left) / rect.width) * cols), cols),
    };
  };

  const cellUnder = (x: number, y: number): Pos | null => {
    const rect = grid.getBoundingClientRect();
    return x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom ? null : cellAt(x, y);
  };

  const endDrag = (event: PointerEvent, commit: boolean) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { from, dir, tap } = drag;
    drag = null;
    if (tap) {
      handlers.onHold(null);
      if (commit) handlers.onTap(from, cellUnder(event.clientX, event.clientY));
      return;
    }
    if (dir) handlers.onPreview(from, null);
    if (dir && commit) handlers.onSwipe(from.row, from.col, dir);
  };

  board.addEventListener('pointerdown', (event) => {
    if (!handlers.enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const from = cellAt(event.clientX, event.clientY);
    const tap = handlers.tapMode();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, from, dir: null, over: from, tap };
    cursor = from;
    handlers.onCursor(from.row, from.col);
    board.setPointerCapture(event.pointerId);
    if (tap) handlers.onHold({ from, over: from });
  });

  board.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.tap) {
      const over = cellUnder(event.clientX, event.clientY);
      if (over?.row === drag.over?.row && over?.col === drag.over?.col) return;
      drag.over = over;
      handlers.onHold({ from: drag.from, over });
      return;
    }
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
    handlers.onPreview(drag.from, dir);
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
    if (event.shiftKey) {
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
    resetCursor() {
      cursor = { row: Math.floor(rows / 2), col: Math.floor(cols / 2) };
      handlers.onCursor(cursor.row, cursor.col);
    },
  };
}
