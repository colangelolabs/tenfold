/**
 * The board as a DOM grid, rebuilt for each level's size. Cells are updated in
 * place; motion comes from CSS animations that the effect classes trigger.
 */
import { type Board, type Dir, digitOf, DIRS, DOUBLER, EMPTY, isFrozen, type Pos, STONE, WALL, WILD } from './engine/board.ts';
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
  /** Tiles that fell, drawn at their landing cell. */
  falls?: readonly { readonly from: Pos; readonly to: Pos }[];
  /** Tiles that dropped in from above the board, each starting `rows` cells above its cell. */
  rain?: readonly { readonly pos: Pos; readonly rows: number }[];
}

/** What an unfinished drag would do. */
export interface Preview {
  readonly from: Pos;
  readonly dir: Dir;
  readonly outcome: Outcome;
}

const EFFECT_CLASSES = ['fx-pop', 'fx-into', 'fx-slide', 'fx-bump', 'fx-thaw', 'fx-drop', 'fx-rain', 'fx-shake'];
const SVG = 'http://www.w3.org/2000/svg';
const HUE_STEP = 47;

/** The look of a cell's contents: the kind that styles it and the text on its tile. */
function look(cell: number): { kind: string; text: string } {
  if (cell === EMPTY) return { kind: 'empty', text: '' };
  if (cell === STONE) return { kind: 'stone', text: '' };
  if (cell === WALL) return { kind: 'wall', text: '' };
  if (cell === WILD) return { kind: 'wild', text: '★' };
  if (cell === DOUBLER) return { kind: 'doubler', text: '×2' };
  return { kind: isFrozen(cell) ? 'frozen' : 'tile', text: String(digitOf(cell)) };
}

export class BoardView {
  private readonly board: HTMLElement;
  private readonly grid: HTMLElement;
  private cols = 0;
  private cells: HTMLElement[] = [];
  private tiles: HTMLElement[] = [];
  private badges: HTMLElement[] = [];
  private readonly line: SVGPathElement;
  private readonly digits: SVGGElement;

  constructor(board: HTMLElement, grid: HTMLElement) {
    this.board = board;
    this.grid = grid;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'path-line');
    svg.setAttribute('aria-hidden', 'true');
    this.line = document.createElementNS(SVG, 'path');
    this.digits = document.createElementNS(SVG, 'g');
    svg.append(this.line, this.digits);
    board.append(svg);
  }

  private index(pos: Pos): number {
    return pos.row * this.cols + pos.col;
  }

  /** Rebuilds the grid for a board of `rows` by `cols` cells. */
  setSize(rows: number, cols: number): void {
    this.cols = cols;
    this.board.style.setProperty('--rows', String(rows));
    this.board.style.setProperty('--cols', String(cols));
    this.board.style.setProperty('--side', String(Math.max(rows, cols)));
    this.cells = [];
    this.tiles = [];
    this.badges = [];
    for (let i = 0; i < rows * cols; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const tile = document.createElement('span');
      tile.className = 'tile';
      const badge = document.createElement('span');
      badge.className = 'badge';
      const burst = document.createElement('span');
      burst.className = 'burst';
      cell.append(tile, badge, burst);
      this.cells.push(cell);
      this.tiles.push(tile);
      this.badges.push(badge);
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
    const offset = (at: Pos, from: Pos, to: Pos, name: string) => {
      marks[this.index(at)].push(name);
      this.tiles[this.index(at)].style.setProperty('--dx', String(from.col - to.col));
      this.tiles[this.index(at)].style.setProperty('--dy', String(from.row - to.row));
    };
    for (const { from, to } of effects.falls ?? []) offset(to, from, to, 'fx-slide');
    for (const { pos, rows } of effects.rain ?? []) offset(pos, { row: pos.row - rows, col: pos.col }, pos, 'fx-rain');
    if (effects.into) offset(effects.into.from, effects.into.from, effects.into.to, 'fx-into');
    if (effects.slide) offset(effects.slide.to, effects.slide.from, effects.slide.to, 'fx-slide');

    for (const tile of this.tiles) tile.classList.remove(...EFFECT_CLASSES);
    this.cells.forEach((cell, i) => cell.classList.toggle('fx-burst', marks[i].includes('fx-pop')));
    void this.grid.offsetWidth; // restart animations that were running

    board.cells.forEach((value, i) => {
      const tile = this.tiles[i];
      const { kind, text } = look(value);
      if (tile.textContent !== text) tile.textContent = text;
      this.cells[i].dataset.kind = kind;
      tile.style.setProperty('--hue', String((digitOf(value) * HUE_STEP) % 360));
      tile.classList.add(...marks[i]);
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

  /** The middle of a cell, in pixels from the board's top left corner. */
  private centre(pos: Pos): { x: number; y: number } {
    const cell = this.cells[this.index(pos)];
    return { x: cell.offsetLeft + cell.offsetWidth / 2, y: cell.offsetTop + cell.offsetHeight / 2 };
  }

  /** The middle of a group of cells, in pixels from the board's top left corner. */
  centroid(path: readonly Pos[]): { x: number; y: number } {
    const centres = path.map((pos) => this.centre(pos));
    return { x: centres.reduce((sum, c) => sum + c.x, 0) / centres.length, y: centres.reduce((sum, c) => sum + c.y, 0) / centres.length };
  }

  /** Highlights a Link path and joins its tiles by a line drawn under their digits, in the success colour once it makes ten; an empty path clears both. */
  setPath(path: readonly Pos[], ten = false): void {
    this.cells.forEach((cell) => delete cell.dataset.path);
    path.forEach((pos, i) => (this.cells[this.index(pos)].dataset.path = i === path.length - 1 ? 'head' : 'on'));
    this.board.classList.toggle('is-ten', ten);
    const points = path.map((pos) => this.centre(pos));
    const d = points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join('');
    this.line.setAttribute('d', points.length === 1 ? `${d}L${points[0].x} ${points[0].y}` : d);
    this.digits.replaceChildren(
      ...path.map((pos, i) => {
        const text = document.createElementNS(SVG, 'text');
        text.setAttribute('x', String(points[i].x));
        text.setAttribute('y', String(points[i].y));
        text.textContent = this.tiles[this.index(pos)].textContent;
        return text;
      }),
    );
  }

  /** Points an arrow from a cell in a direction; null removes it. */
  setGuide(guide: { readonly from: Pos; readonly dir: Dir } | null): void {
    this.cells.forEach((cell) => delete cell.dataset.guide);
    if (guide) this.cells[this.index(guide.from)].dataset.guide = guide.dir;
  }

  setCursor(row: number, col: number): void {
    this.cells.forEach((cell, i) => cell.classList.toggle('cursor', i === this.index({ row, col })));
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
