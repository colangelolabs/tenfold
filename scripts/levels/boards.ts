/** Candidate boards: how they are drawn, compared and checked against the engine. */
import { type Board, boardKey, EMPTY, isCleared, STONE } from '../../src/engine/board.ts';
import { lowerBound, startStuckSearch, solve, stepsFrom } from '../../src/engine/solver.ts';
import { RULES } from '../../src/engine/rules.ts';
import { type Band, PARAMS } from './params.ts';
import type { Rng } from './rng.ts';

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

/** A random board of the band: its tiles and stones on distinct random cells. */
export function drawBoard(band: Band, rng: Rng): Board {
  const [rows, cols] = rng.pick(band.sizes);
  const digits = drawDigits(rng.int(...band.tiles), rng);
  const stones = Math.min(rng.int(...band.stones), rows * cols - digits.length);
  const spots = rng.shuffle(Array.from({ length: rows * cols }, (_, i) => i));
  const cells = new Array<number>(rows * cols).fill(EMPTY);
  digits.forEach((digit, i) => (cells[spots[i]] = digit));
  for (let i = 0; i < stones; i++) cells[spots[digits.length + i]] = STONE;
  return { rows, cols, cells };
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

/** Solves a board and applies the filters that keep trivial or unchecked boards out. */
export function assess(board: Board, band: Band, rng: Rng): Assessment {
  const solution = solve(board, PARAMS.search.maxEffort);
  if (solution.status !== 'solved') return { ok: false, reason: `not solved (${solution.status})` };
  const par = solution.moves.length;
  if (par < band.minPar) return { ok: false, reason: 'par too low' };
  const trapShare = sampleStuckChecks(board, rng);
  if (trapShare === null) return { ok: false, reason: 'stuck check undecided or costly' };
  if (trapShare < PARAMS.search.minTrapShare && par === lowerBound(board)) return { ok: false, reason: 'no trap and no slide' };
  return { ok: true, par, effort: solution.effort };
}
