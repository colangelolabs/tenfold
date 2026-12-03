/** Candidate boards: how they are drawn, compared and checked against the engine. */
import { type Board, boardKey, DOUBLER, EMPTY, freeze, isCleared, isConnected, STONE, WALL, WILD } from '../../src/engine/board.ts';
import { lowerBound, startStuckSearch, solve, stepsFrom } from '../../src/engine/solver.ts';
import { RULES } from '../../src/engine/rules.ts';
import { type Band, PARAMS, type Range } from './params.ts';
import type { Rng } from '../../src/engine/rng.ts';

/** Tile digits in groups that each sum to the target, so the whole sums to a multiple of it. */
function drawDigits(tiles: number, rng: Rng): number[] {
  const digits: number[] = [];
  while (digits.length < tiles) {
    const left = tiles - digits.length;
    const size = rng.pick(PARAMS.groupSizes.filter((k) => k <= left && left - k !== 1));
    const cuts = rng.shuffle(Array.from({ length: RULES.target - 1 }, (_, i) => i + 1)).slice(0, size - 1).sort((a, b) => a - b);
    for (let i = 0; i < size; i++) digits.push((cuts[i] ?? RULES.target) - (cuts[i - 1] ?? 0));
  }
  return digits;
}

/** The cells (by index) of `count` walls on a board, the rest staying connected; each wall tends to sit near the last, so the board reads as a shape. */
function drawWalls(rows: number, cols: number, count: number, rng: Rng): Set<number> {
  const walls = new Set<number>();
  const board = (extra: number): Board => ({ rows, cols, cells: Array.from({ length: rows * cols }, (_, i) => (walls.has(i) || i === extra ? WALL : EMPTY)) });
  const touches = (i: number) => [...walls].some((wall) => Math.abs(Math.floor(wall / cols) - Math.floor(i / cols)) <= 1 && Math.abs((wall % cols) - (i % cols)) <= 1);
  while (walls.size < count) {
    const options = Array.from({ length: rows * cols }, (_, i) => i).filter((i) => !walls.has(i) && isConnected(board(i)));
    if (options.length === 0) break;
    const near = options.filter(touches);
    walls.add(rng.pick(near.length > 0 && rng.next() < PARAMS.wallCluster ? near : options));
  }
  return walls;
}

const roll = (range: Range | undefined, rng: Rng): number => rng.int(...(range ?? [0, 0]));

/**
 * A random board of the band. Its digits make tens, except one free digit for
 * each wild tile and, for each doubling tile, a digit shown at half its value
 * (and so even in the tens it belongs to). Tiles, stones and walls sit on
 * distinct cells, the cells left open forming one region.
 */
export function drawBoard(band: Band, rng: Rng): Board {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const [rows, cols] = rng.pick(band.sizes);
    const walls = drawWalls(rows, cols, roll(band.walls, rng), rng);
    const open = rng.shuffle(Array.from({ length: rows * cols }, (_, i) => i).filter((i) => !walls.has(i)));
    const tiles = rng.int(...band.tiles);
    const [wilds, doublers, stones] = [roll(band.wild, rng), roll(band.doubling, rng), roll(band.stones, rng)];
    const grouped = tiles - 2 * wilds - doublers;
    if ((grouped !== 0 && grouped < 2) || tiles + stones > open.length) continue;
    const digits = grouped > 0 ? drawDigits(grouped, rng) : [];
    const halvable = rng.shuffle(digits.map((digit, i) => (digit % 2 === 0 ? i : -1)).filter((i) => i >= 0));
    if (halvable.length < doublers) continue;
    for (const i of halvable.slice(0, doublers)) digits[i] /= 2;
    for (let i = 0; i < wilds; i++) digits.push(rng.int(RULES.digitMin, RULES.digitMax));
    const iced = new Set(rng.shuffle(digits.map((_, i) => i)).slice(0, roll(band.frozen, rng)));
    const pieces = [
      ...digits.map((digit, i) => (iced.has(i) ? freeze(digit) : digit)),
      ...Array<number>(wilds).fill(WILD),
      ...Array<number>(doublers).fill(DOUBLER),
      ...Array<number>(stones).fill(STONE),
    ];
    const cells: number[] = Array.from({ length: rows * cols }, (_, i) => (walls.has(i) ? WALL : EMPTY));
    pieces.forEach((piece, i) => (cells[open[i]] = piece));
    return { rows, cols, cells };
  }
  throw new Error(`No board fits the band: ${JSON.stringify(band)}`);
}

type Turn = (row: number, col: number, rows: number, cols: number) => [row: number, col: number];

/** The eight ways to turn or mirror a board; the last four swap its rows and columns. */
const TURNS: readonly Turn[] = [
  (r, c) => [r, c],
  (r, c, _rows, cols) => [r, cols - 1 - c],
  (r, c, rows) => [rows - 1 - r, c],
  (r, c, rows, cols) => [rows - 1 - r, cols - 1 - c],
  (r, c) => [c, r],
  (r, c, rows) => [c, rows - 1 - r],
  (r, c, _rows, cols) => [cols - 1 - c, r],
  (r, c, rows, cols) => [cols - 1 - c, rows - 1 - r],
];

/** The same key for a board and its rotations and mirror images. */
export function canonicalKey(board: Board): string {
  const { rows, cols, cells } = board;
  return TURNS.map((turn, i) => {
    const [turnedRows, turnedCols] = i < 4 ? [rows, cols] : [cols, rows];
    const turned = new Array<number>(cells.length);
    cells.forEach((cell, index) => {
      const [r, c] = turn(Math.floor(index / cols), index % cols, rows, cols);
      turned[r * turnedCols + c] = cell;
    });
    return boardKey({ rows: turnedRows, cols: turnedCols, cells: turned });
  }).sort()[0];
}

export type Assessment =
  | { readonly ok: true; readonly par: number; readonly effort: number }
  | { readonly ok: false; readonly reason: string };

/** True when the stuck search proves a board dead, false when it finds it alive; null if undecided or too costly. */
function isDead(board: Board): boolean | null {
  const run = startStuckSearch(board);
  let verdict = run.step(500);
  while (verdict === 'pending') verdict = run.step(500);
  if (verdict === 'unknown' || run.expanded > PARAMS.search.maxCheckStates) return null;
  return verdict === 'dead';
}

/**
 * Plays random games from the start and checks every board met, so the stuck
 * search is known to decide them cheaply. Returns the share of first swipes
 * that ruin the level, or null if some board was undecided or too costly.
 */
function sampleStuckChecks(start: Board, rng: Rng): number | null {
  const checked = new Set<string>();
  if (isDead(start) === null) return null;
  const first = stepsFrom(start);
  let ruined = 0;
  for (const step of first) {
    checked.add(boardKey(step.board));
    const dead = isDead(step.board);
    if (dead === null) return null;
    if (dead) ruined++;
  }
  for (let walk = 0; walk < PARAMS.search.walks; walk++) {
    let board = start;
    for (let swipe = 0; swipe < PARAMS.search.walkSwipes && !isCleared(board); swipe++) {
      const steps = stepsFrom(board);
      if (steps.length === 0) break;
      board = rng.pick(steps).board;
      const key = boardKey(board);
      if (checked.has(key)) continue;
      checked.add(key);
      if (isDead(board) === null) return null;
    }
  }
  return ruined / first.length;
}

/** The board with every cell of one kind emptied. */
const without = (board: Board, kind: number): Board => ({ ...board, cells: board.cells.map((cell) => (cell === kind ? EMPTY : cell)) });

/**
 * Why a piece the board holds does nothing, or null when each matters. A win
 * leaves stones, wild tiles and doubling tiles standing, so a piece is kept only
 * when the board plays differently without it: all its stones taken off change
 * the par or leave it unwinnable (they block or stop something the shortest solution meets), and the
 * board cannot be won with all its wild tiles, or all its doubling tiles, taken off.
 */
function uselessPiece(board: Board, par: number): string | null {
  if (board.cells.includes(STONE)) {
    const bare = solve(without(board, STONE), PARAMS.search.maxEffort);
    if (bare.status === 'unknown') return 'not decided without stones';
    if (bare.status === 'solved' && bare.moves.length === par) return 'stones change nothing';
  }
  for (const [kind, name] of [[WILD, 'wild'], [DOUBLER, 'doubling']] as const) {
    if (!board.cells.includes(kind)) continue;
    const dead = isDead(without(board, kind));
    if (dead === null) return `stuck check undecided without the ${name} tile`;
    if (!dead) return `${name} tile not needed`;
  }
  return null;
}

/** Solves a board and applies the filters that keep trivial or unchecked boards out. */
export function assess(board: Board, band: Band, rng: Rng): Assessment {
  const solution = solve(board, PARAMS.search.maxEffort);
  if (solution.status !== 'solved') return { ok: false, reason: `not solved (${solution.status})` };
  const par = solution.moves.length;
  if (par < band.par[0]) return { ok: false, reason: 'par too low' };
  if (par > band.par[1]) return { ok: false, reason: 'par too high' };
  const useless = uselessPiece(board, par);
  if (useless) return { ok: false, reason: useless };
  const trapShare = sampleStuckChecks(board, rng);
  if (trapShare === null) return { ok: false, reason: 'stuck check undecided or costly' };
  if (trapShare < PARAMS.search.minTrapShare && par === lowerBound(board)) return { ok: false, reason: 'no trap and no detour' };
  return { ok: true, par, effort: solution.effort };
}
