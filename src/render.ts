/**
 * The board as a DOM grid. Cells are updated in place; motion comes from CSS
 * animations that the effect classes below trigger.
 */
import type { Cell, Grid } from './engine/board';

/** Cells to mark while drawing a board snapshot. */
export interface Effects {
  /** Tiles that carry. */
  carried?: readonly Cell[];
  /** Tiles about to pop or clear. */
  cleared?: readonly Cell[];
  /** Tiles that fell or spawned. */
  moved?: readonly Cell[];
  /** Tiles the swipe itself changed. */
  changed?: readonly Cell[];
}

const EFFECT_CLASSES = ['fx-carry', 'fx-pop', 'fx-fall', 'fx-bump', 'fx-shake'];
const HUE_STEP = 47;

export class BoardView {
  private readonly cells: HTMLElement[] = [];
  private readonly tiles: HTMLElement[] = [];

  constructor(
    private readonly grid: HTMLElement,
    private readonly size: number,
  ) {
    grid.style.setProperty('--size', String(size));
    for (let i = 0; i < size * size; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const tile = document.createElement('span');
      tile.className = 'tile';
      cell.append(tile);
      grid.append(cell);
      this.cells.push(cell);
      this.tiles.push(tile);
    }
  }

  private index(cell: Cell): number {
    return cell.row * this.size + cell.col;
  }

  /** Draws a snapshot, replaying the animations of the cells named in `effects`. */
  setBoard(board: Grid, effects: Effects = {}): void {
    const marks: string[][] = this.tiles.map(() => []);
    const mark = (cells: readonly Cell[] | undefined, name: string) => {
      for (const cell of cells ?? []) marks[this.index(cell)].push(name);
    };
    mark(effects.carried, 'fx-carry');
    mark(effects.cleared, 'fx-pop');
    mark(effects.moved, 'fx-fall');
    mark(effects.changed, 'fx-bump');

    for (const tile of this.tiles) tile.classList.remove(...EFFECT_CLASSES);
    void this.grid.offsetWidth; // restart animations that were running

    board.forEach((line, row) =>
      line.forEach((value, col) => {
        const i = row * this.size + col;
        const tile = this.tiles[i];
        const text = String(value);
        if (tile.textContent !== text) tile.textContent = text;
        tile.style.setProperty('--hue', String((value * HUE_STEP) % 360));
        tile.classList.toggle('two', value >= 10);
        tile.classList.add(...marks[i]);
      }),
    );
  }

  /** Marks the tiles with a scoring swipe; null clears the marks. */
  setHints(hints: readonly (readonly boolean[])[] | null): void {
    this.cells.forEach((cell, i) => {
      const row = Math.floor(i / this.size);
      cell.classList.toggle('glow', hints?.[row][i % this.size] === true);
    });
  }

  setCursor(row: number, col: number): void {
    this.cells.forEach((cell, i) => cell.classList.toggle('cursor', i === row * this.size + col));
  }

  /** Shakes a tile whose swipe was refused. */
  shake(row: number, col: number): void {
    const tile = this.tiles[row * this.size + col];
    tile.classList.remove('fx-shake');
    void tile.offsetWidth;
    tile.classList.add('fx-shake');
    tile.addEventListener('animationend', () => tile.classList.remove('fx-shake'), { once: true });
  }
}
