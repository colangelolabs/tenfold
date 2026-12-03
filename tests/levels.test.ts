import { describe, expect, it } from 'vitest';
import { type Board, DOUBLER, EMPTY, isCleared, isConnected, levelKey, parseBoard, STONE, tileCount, tileSum, WILD } from '../src/engine/board.ts';
import { checkStuck, solve, stepsFrom } from '../src/engine/solver.ts';
import { applyOutcome, outcomeOf } from '../src/engine/swipe.ts';
import { RULES } from '../src/engine/rules.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { LEVELS } from '../src/levels/levels.ts';
import { canonicalKey } from '../scripts/levels/boards.ts';
import { difficulty } from '../scripts/levels/difficulty.ts';
import { firstLevelOf, MECHANICS, PARAMS } from '../scripts/levels/params.ts';
import { mechanicsOf, plainPar } from './helpers.ts';

/** Distinct boards the plain search may see per level, and the levels of each kind it must finish for the check to count. */
const PAR_SEARCH_CAP = 20_000;
/** The cap for the fixed finale levels, which the usual cap leaves undecided. */
const FINALE_SEARCH_CAP = 4_000_000;
const MIN_PAR_COVERED = { plain: 15, walls: 45, stones: 25, frozen: 20, wild: 15, doubling: 10 };

const shipped = [...LEVELS.map((level, i) => ({ level, name: `level ${i + 1}` })), ...DAILY_POOL.map((level, i) => ({ level, name: `daily ${i + 1}` }))];

const kindsOf = (rows: readonly string[]): string[] => {
  const shown = Object.entries(mechanicsOf(rows)).filter(([, present]) => present);
  return shown.length > 0 ? shown.map(([mechanic]) => mechanic) : ['plain'];
};

describe('the shipped levels', () => {
  it('number what the generator parameters ask for', () => {
    expect(LEVELS).toHaveLength(PARAMS.levelCount);
    expect(DAILY_POOL).toHaveLength(PARAMS.dailyPoolSize);
    expect(DAILY_POOL.length).toBeGreaterThan(1);
  });

  it.each(shipped)('$name fits the board limits, is one connected shape, and has tiles that can make tens', ({ level }) => {
    const board = parseBoard(level.rows);
    expect(board.rows).toBeLessThanOrEqual(RULES.maxSide);
    expect(board.cols).toBeLessThanOrEqual(RULES.maxSide);
    expect(isConnected(board)).toBe(true);
    expect(tileCount(board)).toBeGreaterThan(0);
    if (!board.cells.includes(WILD) && !board.cells.includes(DOUBLER)) expect(tileSum(board) % RULES.target).toBe(0);
  });

  it.each(shipped)('$name is solvable with a shortest solution equal to its par', ({ level }) => {
    const solution = solve(parseBoard(level.rows));
    expect(solution.status).toBe('solved');
    if (solution.status === 'solved') expect(solution.moves).toHaveLength(level.par);
  });

  it('have the par a plain breadth-first search finds, on every level it finishes under the state cap, for every mechanic', () => {
    const covered: Record<string, number> = {};
    for (const { level, name } of shipped) {
      const par = plainPar(parseBoard(level.rows), PAR_SEARCH_CAP);
      if (par === 'capped') continue;
      expect(par, name).toBe(level.par);
      for (const kind of kindsOf(level.rows)) covered[kind] = (covered[kind] ?? 0) + 1;
    }
    for (const [kind, least] of Object.entries(MIN_PAR_COVERED)) expect(covered[kind] ?? 0, kind).toBeGreaterThanOrEqual(least);
  }, 60_000);

  it('have the par a plain search finds on finale levels it cannot finish at the usual cap', () => {
    for (const [number, par] of [[91, 9], [93, 9], [95, 10]] as const) {
      const level = LEVELS[number - 1];
      expect(level?.par, `level ${number}`).toBe(par);
      expect(plainPar(parseBoard(level?.rows ?? []), FINALE_SEARCH_CAP), `level ${number}`).toBe(par);
    }
  }, 60_000);

  it.each(shipped)('$name is not already won, and its shortest solution wins it', ({ level }) => {
    const board = parseBoard(level.rows);
    expect(isCleared(board)).toBe(false);
    const solution = solve(board);
    expect(solution.status).toBe('solved');
    if (solution.status !== 'solved') return;
    const won = solution.moves.reduce((now, move) => applyOutcome(now, outcomeOf(now, move.row, move.col, move.dir)), board);
    expect(isCleared(won)).toBe(true);
  });

  it('keep every stone, wild tile and doubling tile meaningful: the par changes without the stones, and no win is left without the wild or doubling tiles', () => {
    const without = (board: Board, kind: number): Board => ({ ...board, cells: board.cells.map((cell) => (cell === kind ? EMPTY : cell)) });
    const seen = { stones: 0, wild: 0, doubling: 0 };
    for (const { level, name } of shipped) {
      const board = parseBoard(level.rows);
      if (board.cells.includes(STONE)) {
        seen.stones++;
        const bare = solve(without(board, STONE));
        expect(bare.status, name).not.toBe('unknown');
        if (bare.status === 'solved') expect(bare.moves.length, `${name} without stones`).not.toBe(level.par);
      }
      for (const [kind, mechanic] of [[WILD, 'wild'], [DOUBLER, 'doubling']] as const) {
        if (!board.cells.includes(kind)) continue;
        seen[mechanic]++;
        expect(checkStuck(without(board, kind)), `${name} without ${mechanic} tiles`).toBe('dead');
      }
    }
    for (const count of Object.values(seen)) expect(count).toBeGreaterThanOrEqual(20);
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

  it('mix every mechanic in the daily pool', () => {
    for (const mechanic of MECHANICS) {
      expect(DAILY_POOL.filter((level) => mechanicsOf(level.rows)[mechanic]).length, mechanic).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('the main set', () => {
  it('opens with a clear, a merge and a slide that clears on contact, each with a hint and an arrow', () => {
    expect(LEVELS.slice(0, PARAMS.tutorial.length).map((level) => level.par)).toEqual(PARAMS.tutorial.map((level) => level.par));
    expect(LEVELS.slice(0, 3).map((level) => level.par)).toEqual([1, 2, 1]);
    for (const level of LEVELS.slice(0, 3)) {
      expect(level.hint).toBeTruthy();
      expect(level.tutorial).toBe(true);
    }
    expect(LEVELS.slice(3).some((level) => level.tutorial)).toBe(false);
  });

  it('holds no mechanic before its section, and every board of a section holds the mechanic it introduces', () => {
    LEVELS.forEach((level, i) => {
      const shown = mechanicsOf(level.rows);
      for (const mechanic of MECHANICS) {
        if (shown[mechanic]) expect(i + 1, `${mechanic} in level ${i + 1}`).toBeGreaterThanOrEqual(firstLevelOf(mechanic));
      }
    });
    PARAMS.sections.forEach((section, index) => {
      if (!section.introduces) return;
      const end = PARAMS.sections[index + 1]?.first ?? PARAMS.levelCount + 1;
      for (const level of LEVELS.slice(section.first - 1, end - 1)) expect(mechanicsOf(level.rows)[section.introduces.mechanic]).toBe(true);
    });
  });

  it('explains each mechanic on the first level that has it, and nowhere else but the tutorial', () => {
    const introduced = PARAMS.sections.flatMap((section) => (section.introduces ? [section.first] : []));
    expect(introduced).toHaveLength(MECHANICS.length);
    for (const section of PARAMS.sections) {
      if (section.introduces) expect(LEVELS[section.first - 1].hint).toBe(section.introduces.hint);
    }
    LEVELS.forEach((level, i) => {
      if (i >= PARAMS.tutorial.length && !introduced.includes(i + 1)) expect(level.hint, `level ${i + 1}`).toBeUndefined();
    });
  });

  it('tells the player on the first stone level that only the numbers need clearing', () => {
    expect(LEVELS[firstLevelOf('stones') - 1].hint).toContain('You only need to clear the numbers.');
  });

  it('sorts each section by the difficulty the generator uses, so a change to it needs a regeneration', () => {
    const scores = LEVELS.map((level) => {
      const board = parseBoard(level.rows);
      return difficulty(board, level.par, solve(board).effort);
    });
    PARAMS.sections.forEach((section, index) => {
      const part = scores.slice(section.first - 1, (PARAMS.sections[index + 1]?.first ?? PARAMS.levelCount + 1) - 1);
      expect(part.every((score, i) => i === 0 || score >= part[i - 1]), `section from level ${section.first}`).toBe(true);
    });
  }, 30_000);
});
