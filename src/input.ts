/**
 * Pointer (touch and mouse) and keyboard input, reduced to swipes of
 * {row, col, dir}. One pointer code path serves both devices.
 */
import type { Dir } from './engine/board';

export interface InputHandlers {
  /** False while a screen other than the board has the user's attention. */
  enabled(): boolean;
  onSwipe(row: number, col: number, dir: Dir): void;
  onCursor(row: number, col: number): void;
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

/** A swipe fires once the pointer travels this fraction of a cell. */
const SWIPE_FRACTION = 0.3;
const MIN_SWIPE_PX = 12;

export function attachInput(
  board: HTMLElement,
  grid: HTMLElement,
  size: number,
  handlers: InputHandlers,
): { resetCursor(): void } {
  const centre = Math.floor(size / 2);
  let cursor = { row: centre, col: centre };
  let drag: { id: number; x: number; y: number; row: number; col: number; fired: boolean } | null = null;

  const clamp = (n: number) => Math.min(size - 1, Math.max(0, n));
  const cellAt = (x: number, y: number) => {
    const rect = grid.getBoundingClientRect();
    return {
      row: clamp(Math.floor(((y - rect.top) / rect.height) * size)),
      col: clamp(Math.floor(((x - rect.left) / rect.width) * size)),
    };
  };

  board.addEventListener('pointerdown', (event) => {
    if (!handlers.enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const { row, col } = cellAt(event.clientX, event.clientY);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, row, col, fired: false };
    cursor = { row, col };
    handlers.onCursor(row, col);
    board.setPointerCapture(event.pointerId);
  });

  board.addEventListener('pointermove', (event) => {
    if (!drag || drag.fired || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const threshold = Math.max(MIN_SWIPE_PX, (grid.getBoundingClientRect().width / size) * SWIPE_FRACTION);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    drag.fired = true;
    const dir: Dir =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    handlers.onSwipe(drag.row, drag.col, dir);
  });

  const release = (event: PointerEvent) => {
    if (drag && event.pointerId === drag.id) drag = null;
  };
  board.addEventListener('pointerup', release);
  board.addEventListener('pointercancel', release);
  board.addEventListener('contextmenu', (event) => event.preventDefault());

  document.addEventListener('keydown', (event) => {
    const dir = ARROWS[event.key];
    if (!dir || event.ctrlKey || event.metaKey || event.altKey || !handlers.enabled()) return;
    event.preventDefault();
    if (event.shiftKey) {
      handlers.onSwipe(cursor.row, cursor.col, dir);
    } else {
      const [dr, dc] = MOVES[dir];
      cursor = { row: clamp(cursor.row + dr), col: clamp(cursor.col + dc) };
      handlers.onCursor(cursor.row, cursor.col);
    }
  });

  return {
    resetCursor() {
      cursor = { row: centre, col: centre };
      handlers.onCursor(centre, centre);
    },
  };
}
