import { describe, expect, it } from 'vitest';
import { applyOutcome, outcomeOf } from '../src/engine/swipe.ts';
import { isCleared } from '../src/engine/board.ts';
import { lowerBound, solve, startStuckSearch } from '../src/engine/solver.ts';
import { board } from './helpers.ts';

describe('solve', () => {
  it('finds the shortest solution and plays it out', () => {
    const start = board('2..3', '..5.');
    const solution = solve(start);
    expect(solution.status).toBe('solved');
    if (solution.status !== 'solved') return;
    expect(solution.moves).toHaveLength(3);
    let now = start;
    for (const move of solution.moves) now = applyOutcome(now, outcomeOf(now, move.row, move.col, move.dir));
    expect(isCleared(now)).toBe(true);
  });

  it('counts every swipe, slides included, in the par', () => {
    const par = (...rows: string[]) => {
      const solution = solve(board(...rows));
      return solution.status === 'solved' ? solution.moves.length : solution.status;
    };
    expect(par('46')).toBe(1);
    expect(par('235')).toBe(2);
    expect(par('4..6')).toBe(2);
    expect(par('5.#', '.5.')).toBe(2);
  });

  it('returns no moves for a board that is already clear', () => {
    expect(solve(board('..'))).toMatchObject({ status: 'solved', moves: [] });
  });

  it('says unsolvable for a board with no way out, and unknown when the budget runs out', () => {
    expect(solve(board('1#9')).status).toBe('unsolvable');
    expect(solve(board('4..6'), 1).status).toBe('unknown');
  });
});

describe('lowerBound', () => {
  it('is the tiles minus the most groups of ten', () => {
    expect(lowerBound(board('46'))).toBe(1);
    expect(lowerBound(board('235'))).toBe(2);
    expect(lowerBound(board('46', '55'))).toBe(2);
    expect(lowerBound(board('..'))).toBe(0);
  });

  it('is -1 for tiles that cannot split into tens and for stones with nothing to break them', () => {
    expect(lowerBound(board('1.1'))).toBe(-1);
    expect(lowerBound(board('#'))).toBe(-1);
  });

  it('is -1 when stones lie too far apart for the clears left to break', () => {
    expect(lowerBound(board('#...#', '.....', '.46..', '.....', '#....'))).toBe(-1);
    expect(lowerBound(board('#....', '.....', '.46..', '.....', '#...#'))).toBe(-1);
    expect(lowerBound(board('#....', '.....', '.46..', '.....', '.....'))).toBe(1);
    expect(lowerBound(board('#..#', '.46.', '....'))).toBe(1);
  });
});

describe('stuck search', () => {
  const verdict = (...rows: string[]) => {
    const run = startStuckSearch(board(...rows));
    let result = run.step(1000);
    while (result === 'pending') result = run.step(1000);
    return result;
  };

  it('finds a live board alive', () => {
    expect(verdict('4..6')).toBe('alive');
    expect(verdict('..')).toBe('alive');
  });

  it('proves a board dead by its tiles, by a stone in the way, and by walls', () => {
    expect(verdict('1.1')).toBe('dead');
    expect(verdict('1#9')).toBe('dead');
    expect(verdict('5.#.5')).toBe('dead');
  });

  it('steps in slices and reports pending until it is done', () => {
    const run = startStuckSearch(board('5...5', '.....', '..##.', '.....', '.....'));
    expect(run.step(1)).toBe('pending');
    let result = run.step(1);
    while (result === 'pending') result = run.step(50);
    expect(['alive', 'dead']).toContain(result);
    expect(run.expanded).toBeGreaterThan(1);
  });

  it('shares dead boards between searches of one level', () => {
    const dead = new Set<string>();
    const first = startStuckSearch(board('5.#.5'), dead);
    expect(first.step(Number.MAX_SAFE_INTEGER)).toBe('dead');
    expect(dead.size).toBeGreaterThan(0);
    const again = startStuckSearch(board('5.#.5'), dead);
    expect(again.step(Number.MAX_SAFE_INTEGER)).toBe('dead');
    expect(again.expanded).toBe(0);
  });
});
