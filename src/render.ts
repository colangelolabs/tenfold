/**
 * The board as a DOM grid, rebuilt for each level's size. Cells are updated in
 * place; motion comes from CSS animations that the effect classes trigger.
 */
import { type Board, type Dir, digitOf, DIRS, DOUBLER, EMPTY, isFrozen, type Pos, STONE, WALL, WILD } from './engine/board.ts';
import { isGold, type SweepMove, tierOf } from './engine/sweep.ts';
import type { Outcome } from './engine/swipe.ts';

/** Cells to animate while drawing a board snapshot. */
export interface Effects {
  /** A cleared pair and the stones it breaks. */
  pop?: readonly Pos[];
  /** A tile that moves onto the tile it joins, next to it or after a slide. */
  into?: { readonly from: Pos; readonly to: Pos };
  /** A tile that slid, drawn at its landing cell. */
  slide?: { readonly from: Pos; readonly to: Pos };
  /** Cells that bump: the tile a merge or a doubling landed on. */
  bump?: readonly Pos[];
  /** Tiles that just thawed. */
  thaw?: readonly Pos[];
  /** A tile that just dropped onto the board. */
  drop?: readonly Pos[];
  /** Cells that throw a burst of sparks. */
  burst?: readonly Pos[];
}

/** What an unfinished drag would do. */
export interface Preview {
  readonly from: Pos;
  readonly dir: Dir;
  readonly outcome: Outcome;
}

const EFFECT_CLASSES = ['fx-pop', 'fx-into', 'fx-slide', 'fx-bump', 'fx-thaw', 'fx-drop', 'fx-shake'];
const HUE_STEP = 47;
/** Gold tiles of this step on the ladder and above share the last shade. */
const LAST_SHADE = 6;

/** The look of a cell's contents: the kind that styles it and the text on its tile. */
function look(cell: number): { kind: string; text: string } {
  if (cell === EMPTY) return { kind: 'empty', text: '' };
  if (cell === STONE) return { kind: 'stone', text: '' };
  if (cell === WALL) return { kind: 'wall', text: '' };
  if (cell === WILD) return { kind: 'wild', text: '★' };
  if (cell === DOUBLER) return { kind: 'doubler', text: '×2' };
  return { kind: isFrozen(cell) ? 'frozen' : 'tile', text: String(digitOf(cell)) };
}

/** What a Sweep cell holds, as its kind and the text on its tile: a digit or a gold value. */
const sweepLook = (cell: number): { kind: string; text: string } => (cell === EMPTY ? look(EMPTY) : { kind: isGold(cell) ? 'gold' : 'tile', text: String(cell) });

export class BoardView {
  private readonly board: HTMLElement;
  private readonly grid: HTMLElement;
  private cols = 0;
  private cells: HTMLElement[] = [];
  private tiles: HTMLElement[] = [];
  private badges: HTMLElement[] = [];
  /** A second tile per cell, shown while a Sweep swipe slides one tile onto another that it merges with. */
  private ghosts: HTMLElement[] = [];
  private sweep = false;

  constructor(board: HTMLElement, grid: HTMLElement) {
    this.board = board;
    this.grid = grid;
  }

  private index(pos: Pos): number {
    return pos.row * this.cols + pos.col;
  }

  /** Rebuilds the grid for a board of `rows` by `cols` cells; `sweep` draws its tiles as Sweep's digits and gold ladder. */
  setSize(rows: number, cols: number, sweep = false): void {
    this.cols = cols;
    this.sweep = sweep;
    this.board.style.setProperty('--rows', String(rows));
    this.board.style.setProperty('--cols', String(cols));
    this.board.style.setProperty('--side', String(Math.max(rows, cols)));
    this.cells = [];
    this.tiles = [];
    this.badges = [];
    this.ghosts = [];
    for (let i = 0; i < rows * cols; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const tile = document.createElement('span');
      tile.className = 'tile';
      const badge = document.createElement('span');
      badge.className = 'badge';
      const burst = document.createElement('span');
      burst.className = 'burst';
      const ghost = document.createElement('span');
      ghost.className = 'tile ghost';
      cell.append(tile, ghost, badge, burst);
      this.cells.push(cell);
      this.tiles.push(tile);
      this.badges.push(badge);
      this.ghosts.push(ghost);
    }
    this.grid.replaceChildren(...this.cells);
  }

  /** Draws a snapshot, replaying the animations named in `effects`. */
  setBoard(board: Board, effects: Effects = {}): void {
    const marks: string[][] = this.tiles.map(() => []);
    for (const pos of effects.pop ?? []) marks[this.index(pos)].push('fx-pop');
    for (const pos of effects.bump ?? []) marks[this.index(pos)].push('fx-bump');
    for (const pos of effects.thaw ?? []) marks[this.index(pos)].push('fx-thaw');
    for (const pos of effects.drop ?? []) marks[this.index(pos)].push('fx-drop');
    const sparks = new Set((effects.burst ?? []).map((pos) => this.index(pos)));
    const offset = (at: Pos, from: Pos, to: Pos, name: string) => {
      marks[this.index(at)].push(name);
      this.tiles[this.index(at)].style.setProperty('--dx', String(from.col - to.col));
      this.tiles[this.index(at)].style.setProperty('--dy', String(from.row - to.row));
    };
    if (effects.into) offset(effects.into.from, effects.into.from, effects.into.to, 'fx-into');
    if (effects.slide) offset(effects.slide.to, effects.slide.from, effects.slide.to, 'fx-slide');

    for (const tile of [...this.tiles, ...this.ghosts]) tile.classList.remove(...EFFECT_CLASSES);
    for (const ghost of this.ghosts) ghost.classList.remove('live');
    this.cells.forEach((cell, i) => cell.classList.toggle('fx-burst', marks[i].includes('fx-pop') || sparks.has(i)));
    void this.grid.offsetWidth; // restart animations that were running

    board.cells.forEach((value, i) => {
      this.cells[i].dataset.kind = this.paint(this.tiles[i], value);
      this.tiles[i].classList.add(...marks[i]);
    });
  }

  /** Puts a cell's value on a tile and returns the kind that styles its cell. */
  private paint(tile: HTMLElement, value: number): string {
    const { kind, text } = this.sweep ? sweepLook(value) : look(value);
    if (tile.textContent !== text) tile.textContent = text;
    if (this.sweep) {
      if (kind === 'gold') tile.dataset.tier = String(Math.min(tierOf(value), LAST_SHADE));
      else delete tile.dataset.tier;
      tile.dataset.len = String(text.length);
      tile.style.setProperty('--hue', String((value * HUE_STEP) % 360));
    } else {
      tile.style.setProperty('--hue', String((digitOf(value) * HUE_STEP) % 360));
    }
    return kind;
  }

  /**
   * Draws a Sweep board partway through a swipe: every tile at the cell it slides
   * to, still with its old value and arriving from where it was. A tile that
   * merges there arrives on a second tile above the one it joins.
   */
  slideSweep(moves: readonly SweepMove[]): void {
    for (const tile of [...this.tiles, ...this.ghosts]) tile.classList.remove(...EFFECT_CLASSES);
    for (const ghost of this.ghosts) ghost.classList.remove('live');
    this.cells.forEach((cell) => {
      cell.classList.remove('fx-burst');
      cell.dataset.kind = 'empty';
    });
    void this.grid.offsetWidth; // restart animations that were running
    for (const { from, to, value } of moves) {
      const at = this.index(to);
      const joining = this.cells[at].dataset.kind !== 'empty';
      const tile = joining ? this.ghosts[at] : this.tiles[at];
      const kind = this.paint(tile, value);
      if (joining) tile.classList.add('live');
      else this.cells[at].dataset.kind = kind;
      if (from.row !== to.row || from.col !== to.col) {
        tile.style.setProperty('--dx', String(from.col - to.col));
        tile.style.setProperty('--dy', String(from.row - to.row));
        tile.classList.add('fx-slide');
      }
    }
  }

  /** Draws a Sweep board once its swipe has slid: the tiles the merges made pop, golden ones with sparks, and the dropped tile appears. */
  settleSweep(board: Board, moves: readonly SweepMove[], drop: Pos | null): void {
    const made = moves.filter((move) => move.into !== null);
    this.setBoard(board, {
      bump: made.map((move) => move.to),
      burst: made.filter((move) => isGold(move.into ?? 0)).map((move) => move.to),
      drop: drop ? [drop] : [],
    });
  }

  /** Shows the result of a drag on the cells it touches; null clears it. */
  setPreview(preview: Preview | null): void {
    this.cells.forEach((cell, i) => {
      delete cell.dataset.preview;
      this.badges[i].textContent = '';
    });
    if (!preview) return;
    const { from, dir, outcome } = preview;
    const show = (pos: Pos, mode: string, text = '') => {
      this.cells[this.index(pos)].dataset.preview = mode;
      this.badges[this.index(pos)].textContent = text;
    };
    const next = { row: from.row + DIRS[dir].dr, col: from.col + DIRS[dir].dc };
    switch (outcome.kind) {
      case 'clear':
        show(from, outcome.slid ? 'from' : 'clear');
        show(outcome.to, 'clear');
        for (const stone of outcome.broken) show(stone, 'break');
        for (const ice of outcome.thawed) show(ice, 'thaw');
        break;
      case 'merge':
        show(from, 'from');
        show(outcome.to, 'merge', String(outcome.sum));
        break;
      case 'double':
        show(from, 'from');
        show(outcome.to, 'merge', String(outcome.value));
        break;
      case 'slide':
        show(from, 'from');
        show(outcome.to, 'slide', this.tiles[this.index(from)].textContent ?? '');
        break;
      case 'refused':
        if (outcome.reason === 'no-tile') break;
        show(from, 'refused');
        if (outcome.reason === 'too-large') show(next, 'refused', String(outcome.sum));
        else if (outcome.reason !== 'edge' && this.cells[this.index(from)].dataset.kind !== 'frozen') show(next, 'refused');
        break;
    }
  }

  /** Points an arrow from a cell in a direction; null removes it. */
  setGuide(guide: { readonly from: Pos; readonly dir: Dir } | null): void {
    this.cells.forEach((cell) => delete cell.dataset.guide);
    if (guide) this.cells[this.index(guide.from)].dataset.guide = guide.dir;
  }

  setCursor(row: number, col: number): void {
    this.cells.forEach((cell, i) => cell.classList.toggle('cursor', i === this.index({ row, col })));
  }

  /** Shakes the whole board for a swipe that changes nothing. */
  shakeBoard(): void {
    this.grid.classList.remove('fx-shake');
    void this.grid.offsetWidth;
    this.grid.classList.add('fx-shake');
    this.grid.addEventListener('animationend', () => this.grid.classList.remove('fx-shake'), { once: true });
  }

  /** Shakes a tile whose swipe was refused. */
  shake(pos: Pos): void {
    const tile = this.tiles[this.index(pos)];
    tile.classList.remove('fx-shake');
    void tile.offsetWidth;
    tile.classList.add('fx-shake');
    tile.addEventListener('animationend', () => tile.classList.remove('fx-shake'), { once: true });
  }
}
