import { describe, expect, it } from 'vitest';
import { levelKey, parseBoard, stoneCount, tileCount, tileSum } from '../src/engine/board.ts';
import { checkStuck, solve, stepsFrom } from '../src/engine/solver.ts';
import { RULES } from '../src/engine/rules.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { LEVELS } from '../src/levels/levels.ts';
import { canonicalKey } from '../scripts/levels/boards.ts';
import { difficulty } from '../scripts/levels/difficulty.ts';
import { PARAMS } from '../scripts/levels/params.ts';
import { plainPar } from './helpers.ts';

/** Distinct boards the plain search may see per level, and the levels it must finish for the check to count. */
const PAR_SEARCH_CAP = 10_000;
const MIN_PAR_COVERED = 35;

const shipped = [...LEVELS.map((level, i) => ({ level, name: `level ${i + 1}` })), ...DAILY_POOL.map((level, i) => ({ level, name: `daily ${i + 1}` }))];

describe('the shipped levels', () => {
  it('number what the generator parameters ask for', () => {
    expect(LEVELS).toHaveLength(PARAMS.levelCount);
    expect(DAILY_POOL).toHaveLength(PARAMS.dailyPoolSize);
    expect(DAILY_POOL.length).toBeGreaterThan(1);
  });

  it.each(shipped)('$name fits the board limits and sums to a multiple of the target', ({ level }) => {
    const board = parseBoard(level.rows);
    expect(board.rows).toBeLessThanOrEqual(RULES.maxSide);
    expect(board.cols).toBeLessThanOrEqual(RULES.maxSide);
    expect(tileSum(board) % RULES.target).toBe(0);
    expect(tileCount(board)).toBeGreaterThan(0);
  });

  it.each(shipped)('$name is solvable with a shortest solution equal to its par', ({ level }) => {
    const solution = solve(parseBoard(level.rows));
    expect(solution.status).toBe('solved');
    if (solution.status === 'solved') expect(solution.moves).toHaveLength(level.par);
  });

  it('have the par a plain breadth-first search finds, on every level it finishes under the state cap', () => {
    let covered = 0;
    for (const { level, name } of shipped) {
      const par = plainPar(parseBoard(level.rows), PAR_SEARCH_CAP);
      if (par === 'capped') continue;
      covered++;
      expect(par, name).toBe(level.par);
    }
    expect(covered).toBeGreaterThanOrEqual(MIN_PAR_COVERED);
  }, 30_000);

  it.each(shipped)('$name leaves no board one swipe in that the stuck check cannot decide', ({ level }) => {
    for (const step of stepsFrom(parseBoard(level.rows))) expect(checkStuck(step.board)).not.toBe('unknown');
  });

  it('are all different, mirror images and turns included', () => {
    const texts = shipped.map(({ level }) => levelKey(level));
    expect(new Set(texts).size).toBe(texts.length);
    const keys = shipped.map(({ level }) => canonicalKey(parseBoard(level.rows)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('the main set', () => {
  it('opens with a clear, a merge and a slide, each with a hint and an arrow', () => {
    expect(LEVELS.slice(0, 3).map((level) => level.par)).toEqual([1, 2, 2]);
    for (const level of LEVELS.slice(0, 3)) {
      expect(level.hint).toBeTruthy();
      expect(level.tutorial).toBe(true);
    }
    expect(LEVELS.slice(3).some((level) => level.tutorial)).toBe(false);
  });

  it('holds no stone before the first stone level and a stone in every level from it on', () => {
    const first = PARAMS.firstStoneLevel - 1;
    LEVELS.forEach((level, i) => {
      const stones = stoneCount(parseBoard(level.rows));
      if (i < first) expect(stones, `level ${i + 1}`).toBe(0);
      else expect(stones, `level ${i + 1}`).toBeGreaterThan(0);
    });
  });

  it('explains stones on the first stone level only', () => {
    expect(LEVELS[PARAMS.firstStoneLevel - 1].hint).toBe(PARAMS.stoneHint);
    expect(LEVELS.filter((level) => level.hint)).toHaveLength(PARAMS.tutorial.length + 1);
  });

  it('sorts each part by the difficulty the generator uses, so a change to it needs a regeneration', () => {
    const scores = LEVELS.map((level) => {
      const board = parseBoard(level.rows);
      const solution = solve(board);
      return difficulty({
        rows: board.rows,
        cols: board.cols,
        tiles: tileCount(board),
        stones: stoneCount(board),
        par: level.par,
        effort: solution.effort,
      });
    });
    const sorted = (part: number[]) => part.every((score, i) => i === 0 || score >= part[i - 1]);
    expect(sorted(scores.slice(PARAMS.tutorial.length, PARAMS.firstStoneLevel - 1))).toBe(true);
    expect(sorted(scores.slice(PARAMS.firstStoneLevel - 1))).toBe(true);
  }, 30_000);
});
