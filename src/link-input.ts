/**
 * Pointer (touch and mouse) input for Link: a press on a tile and a drag through
 * the tiles after it, reported as the tiles the pointer enters. It holds no
 * rule: the caller decides which tile joins the path and what a release does.
 */
import { CONFIG } from './config.ts';
import type { Pos } from './engine/board.ts';

export interface LinkInputHandlers {
  /** False while something other than the board has the user's attention. */
  enabled(): boolean;
  /** A press began on a tile. */
  onStart(pos: Pos): void;
  /** The pointer moved well inside another tile than the last one it was in. */
  onEnter(pos: Pos): void;
  /** The pointer was released (`commit`) or the drag was cancelled. */
  onEnd(commit: boolean): void;
}

/** Positions sampled along each pointer move, in tiles, so a fast drag does not skip a tile. */
const SAMPLE_STEP = 0.2;

export function attachLinkInput(board: HTMLElement, grid: HTMLElement, handlers: LinkInputHandlers): { setSize(rows: number, cols: number): void } {
  let rows = 1;
  let cols = 1;
  let drag: { id: number; x: number; y: number; at: Pos } | null = null;

  const clamp = (n: number, size: number) => Math.min(size - 1, Math.max(0, n));

  /** The tile whose hit circle holds the point, if any. */
  const tileAt = (x: number, y: number): Pos | null => {
    const rect = grid.getBoundingClientRect();
    const [w, h] = [rect.width / cols, rect.height / rows];
    const [col, row] = [Math.floor((x - rect.left) / w), Math.floor((y - rect.top) / h)];
    if (col < 0 || col >= cols || row < 0 || row >= rows) return null;
    const dx = x - (rect.left + (col + 0.5) * w);
    const dy = y - (rect.top + (row + 0.5) * h);
    return Math.hypot(dx, dy) <= (CONFIG.input.linkHitFraction * Math.min(w, h)) / 2 ? { row, col } : null;
  };

  const end = (event: PointerEvent, commit: boolean) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    handlers.onEnd(commit);
  };

  board.addEventListener('pointerdown', (event) => {
    if (drag || !handlers.enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    const rect = grid.getBoundingClientRect();
    const at = {
      row: clamp(Math.floor(((event.clientY - rect.top) / rect.height) * rows), rows),
      col: clamp(Math.floor(((event.clientX - rect.left) / rect.width) * cols), cols),
    };
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, at };
    board.setPointerCapture(event.pointerId);
    handlers.onStart(at);
  });

  board.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const rect = grid.getBoundingClientRect();
    const pitch = Math.min(rect.width / cols, rect.height / rows);
    const [fromX, fromY] = [drag.x, drag.y];
    const samples = Math.max(1, Math.ceil(Math.hypot(event.clientX - fromX, event.clientY - fromY) / (pitch * SAMPLE_STEP)));
    for (let i = 1; i <= samples && drag; i++) {
      const tile = tileAt(fromX + ((event.clientX - fromX) * i) / samples, fromY + ((event.clientY - fromY) * i) / samples);
      if (!tile || (tile.row === drag.at.row && tile.col === drag.at.col)) continue;
      drag.at = tile;
      handlers.onEnter(tile);
    }
    if (drag) [drag.x, drag.y] = [event.clientX, event.clientY];
  });

  board.addEventListener('pointerup', (event) => end(event, true));
  board.addEventListener('pointercancel', (event) => end(event, false));
  board.addEventListener('contextmenu', (event) => event.preventDefault());
  board.addEventListener('selectstart', (event) => event.preventDefault());

  return {
    setSize(nextRows, nextCols) {
      rows = nextRows;
      cols = nextCols;
      drag = null;
    },
  };
}
