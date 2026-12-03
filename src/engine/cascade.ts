/**
 * Cascade: a full board of numbered tiles. Tapping a group of touching equal
 * numbers merges it into one tile of the next number, in the tapped cell; the
 * tiles above fall, new ones drop in from a seeded stream, and any group of
 * three or more merges by itself, link after link of a chain. A tile that
 * becomes ten bursts and clears its row. The run is over when no tile has an
 * equal neighbour. Pure: a seed and a list of taps always give the same run.
 */
import { type Board, DIRS, EMPTY, type Pos } from './board.ts';
import { step } from './rng.ts';
import { RULES } from './rules.ts';

const CASCADE = RULES.cascade;

export interface CascadeState {
  readonly board: Board;
  readonly score: number;
  readonly taps: number;
  /** Tens made: rows burst. */
  readonly tens: number;
  /** The highest number made by a merge so far; 0 at the start. */
  readonly highest: number;
  /** The most links one tap has set off. */
  readonly longest: number;
  /** The random stream's state; the next new tile reads it. */
  readonly rng: number;
  /** No tile has an equal neighbour: the run is over. */
  readonly over: boolean;
}

/** One group merged into a single tile at `to`. */
export interface Merge {
  readonly cells: readonly Pos[];
  readonly to: Pos;
  readonly value: number;
  readonly gained: number;
}

/** A step of the settling, with the board as it looks once the step is done. */
export type Phase =
  | { readonly kind: 'merge'; readonly link: number; readonly auto: boolean; readonly merges: readonly Merge[]; readonly board: Board }
  | { readonly kind: 'burst'; readonly link: number; readonly row: number; readonly gained: number; readonly board: Board }
  | { readonly kind: 'fall'; readonly moves: readonly { readonly from: Pos; readonly to: Pos }[]; readonly board: Board }
  /** `fromRow` is the row a new tile starts its drop at, above the board (negative). */
  | { readonly kind: 'fill'; readonly tiles: readonly { readonly pos: Pos; readonly value: number; readonly fromRow: number }[]; readonly board: Board };

export interface CascadeStep {
  readonly state: CascadeState;
  /** The tap was refused: nothing changed. */
  readonly refused: boolean;
  readonly phases: readonly Phase[];
  /** Links the tap set off; the tap is the first. */
  readonly links: number;
  readonly gained: number;
}

const inside = (board: Board, { row, col }: Pos): boolean => row >= 0 && col >= 0 && row < board.rows && col < board.cols;

const at = (board: Board, pos: Pos): number => board.cells[pos.row * board.cols + pos.col];

const NEIGHBOURS = Object.values(DIRS);

/** The tiles of the same number joined edge to edge to the tile at `pos`, the tile included; empty for an empty cell. */
export function groupAt(board: Board, pos: Pos): Pos[] {
  if (!inside(board, pos) || at(board, pos) === EMPTY) return [];
  const value = at(board, pos);
  const seen = new Set([pos.row * board.cols + pos.col]);
  const group = [pos];
  for (const here of group) {
    for (const { dr, dc } of NEIGHBOURS) {
      const next = { row: here.row + dr, col: here.col + dc };
      const key = next.row * board.cols + next.col;
      if (inside(board, next) && !seen.has(key) && at(board, next) === value) {
        seen.add(key);
        group.push(next);
      }
    }
  }
  return group;
}

/** Every group of at least `min` tiles, found in reading order. */
function groupsOf(board: Board, min: number): Pos[][] {
  const taken = new Set<number>();
  const found: Pos[][] = [];
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      if (taken.has(row * board.cols + col)) continue;
      const group = groupAt(board, { row, col });
      for (const tile of group) taken.add(tile.row * board.cols + tile.col);
      if (group.length >= min) found.push(group);
    }
  }
  return found;
}

/** The number a merge of tiles of `value` makes. */
export const nextNumber = (value: number): number => value + 1;

/** True when a tap on the tile at `pos` would merge. */
export const canTap = (board: Board, pos: Pos): boolean => groupAt(board, pos).length >= CASCADE.tapGroupMin;

/** True when some tile has an equal neighbour. */
export function hasMove(board: Board): boolean {
  return board.cells.some((cell, i) => cell !== EMPTY && (cell === board.cells[i + board.cols] || (cell === board.cells[i + 1] && (i + 1) % board.cols !== 0)));
}

/** A stream of floats over a state, read off as it goes. */
function stream(state: number) {
  let current = state;
  return {
    next(): number {
      const drawn = step(current);
      current = drawn.state;
      return drawn.value;
    },
    get state(): number {
      return current;
    },
  };
}

type Stream = ReturnType<typeof stream>;

/** The largest number a new tile can be, once `highest` has been made. */
export const ceilingFor = (highest: number): number => Math.min(CASCADE.ceilMax, Math.max(CASCADE.ceilMin, highest - CASCADE.ceilBelow));

/** A new tile's number, drawn by the weights from 1 up to the ceiling; `not` lists numbers to leave out. */
function newTile(roll: Stream, highest: number, not: readonly number[] = []): number {
  const numbers = Array.from({ length: ceilingFor(highest) }, (_, i) => i + 1).filter((n) => !not.includes(n));
  let left = roll.next() * numbers.reduce((sum, n) => sum + CASCADE.weights[n - 1], 0);
  for (const n of numbers) {
    left -= CASCADE.weights[n - 1];
    if (left < 0) return n;
  }
  return numbers[numbers.length - 1];
}

/** A full board with no group of the size that merges by itself, and a move to make. */
function startBoard(roll: Stream): Board {
  const { rows, cols } = CASCADE;
  for (;;) {
    let board: Board = { rows, cols, cells: Array.from({ length: rows * cols }, () => EMPTY) };
    for (let i = 0; i < rows * cols; i++) {
      const pos = { row: Math.floor(i / cols), col: i % cols };
      const spoils: number[] = [];
      for (let n = 1; n <= ceilingFor(0); n++) {
        const cells = board.cells.slice();
        cells[i] = n;
        if (groupAt({ rows, cols, cells }, pos).length >= CASCADE.chainGroupMin) spoils.push(n);
      }
      const cells = board.cells.slice();
      cells[i] = newTile(roll, 0, spoils);
      board = { rows, cols, cells };
    }
    if (hasMove(board)) return board;
  }
}

/** A new run on a full board with no chain waiting in it, drawn from `seed`. */
export function startCascade(seed: number): CascadeState {
  const roll = stream(seed | 0);
  const board = startBoard(roll);
  return { board, score: 0, taps: 0, tens: 0, highest: 0, longest: 0, rng: roll.state, over: false };
}

/** The lowest cell of a group, the leftmost of those. */
function landing(group: readonly Pos[]): Pos {
  return group.reduce((best, p) => (p.row > best.row || (p.row === best.row && p.col < best.col) ? p : best));
}

/**
 * Applies a tap. A refusal (no tile, a tile with no equal neighbour, a finished
 * run) returns the same state. Otherwise the whole settling is returned in
 * order. An automatic merge lands in its group's lowest cell, the leftmost of
 * those; groups of one link merge together.
 */
export function applyTap(state: CascadeState, pos: Pos): CascadeStep {
  const refused: CascadeStep = { state, refused: true, phases: [], links: 0, gained: 0 };
  if (state.over || !canTap(state.board, pos)) return refused;
  const { rows, cols } = state.board;
  const roll = stream(state.rng);
  const phases: Phase[] = [];
  let cells = state.board.cells.slice();
  let gained = 0;
  let tens = 0;
  let highest = state.highest;
  const board = (): Board => ({ rows, cols, cells: cells.slice() });

  const merge = (groups: { cells: Pos[]; to: Pos }[], link: number, auto: boolean): void => {
    const merges = groups.map((group): Merge => {
      const value = nextNumber(cells[group.to.row * cols + group.to.col]);
      const score = value * group.cells.length * link;
      for (const tile of group.cells) cells[tile.row * cols + tile.col] = EMPTY;
      cells[group.to.row * cols + group.to.col] = value;
      highest = Math.max(highest, value);
      gained += score;
      return { cells: group.cells, to: group.to, value, gained: score };
    });
    phases.push({ kind: 'merge', link, auto, merges, board: board() });
    for (let row = 0; row < rows; row++) {
      if (!cells.slice(row * cols, (row + 1) * cols).includes(RULES.target)) continue;
      cells = cells.map((cell, i) => (Math.floor(i / cols) === row ? EMPTY : cell));
      tens++;
      gained += CASCADE.burstBonus;
      phases.push({ kind: 'burst', link, row, gained: CASCADE.burstBonus, board: board() });
    }
  };

  const group = groupAt(state.board, pos);
  merge([{ cells: group, to: pos }], 1, false);
  let links = 1;
  for (let round = 0; round < CASCADE.maxRounds; round++) {
    const moves: { from: Pos; to: Pos }[] = [];
    const fresh: { pos: Pos; value: number; fromRow: number }[] = [];
    const next = cells.slice();
    for (let col = 0; col < cols; col++) {
      let floor = rows - 1;
      for (let row = rows - 1; row >= 0; row--) {
        const cell = cells[row * cols + col];
        if (cell === EMPTY) continue;
        next[floor * cols + col] = cell;
        if (floor !== row) moves.push({ from: { row, col }, to: { row: floor, col } });
        floor--;
      }
      const gap = floor + 1;
      for (let row = floor; row >= 0; row--) next[row * cols + col] = EMPTY;
      for (let row = gap - 1; row >= 0; row--) {
        const value = newTile(roll, highest);
        next[row * cols + col] = value;
        fresh.push({ pos: { row, col }, value, fromRow: row - gap });
      }
    }
    if (moves.length > 0) {
      const fallen = next.map((cell, i) => (fresh.some((t) => t.pos.row * cols + t.pos.col === i) ? EMPTY : cell));
      phases.push({ kind: 'fall', moves, board: { rows, cols, cells: fallen } });
    }
    cells = next;
    if (fresh.length > 0) phases.push({ kind: 'fill', tiles: fresh, board: board() });
    const found = groupsOf(board(), CASCADE.chainGroupMin);
    if (found.length === 0 || round === CASCADE.maxRounds - 1) break;
    links++;
    merge(
      found.map((cellsOf) => ({ cells: cellsOf, to: landing(cellsOf) })),
      links,
      true,
    );
  }
  const settled = board();
  return {
    state: {
      board: settled,
      score: state.score + gained,
      taps: state.taps + 1,
      tens: state.tens + tens,
      highest,
      longest: Math.max(state.longest, links),
      rng: roll.state,
      over: !hasMove(settled),
    },
    refused: false,
    phases,
    links,
    gained,
  };
}
