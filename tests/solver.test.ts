import { describe, expect, it } from 'vitest';
import { applyOutcome, outcomeOf } from '../src/engine/swipe.ts';
import { isCleared } from '../src/engine/board.ts';
import { checkStuck, lowerBound, solve, startSolve, startStuckSearch } from '../src/engine/solver.ts';
import { createRng } from '../scripts/levels/rng.ts';
import { board, plainPar } from './helpers.ts';

describe('startSolve', () => {
  it('gives the same answer a few states at a time as in one call', () => {
    const start = board('2..3', '..5.');
    const run = startSolve(start);
    let result = run.step(1);
    let slices = 1;
    while (result === 'pending') {
      result = run.step(1);
      slices++;
    }
    expect(slices).toBeGreaterThan(1);
    expect(result).toEqual(solve(start));
  });
});

describe('startSolve with a shared dead set', () => {
  it('answers unsolvable at once for a board a stuck search proved dead', () => {
    const dead = new Set<string>();
    expect(checkStuck(board('5.#.5'), dead)).toBe('dead');
    expect(startSolve(board('5.#.5'), undefined, dead).step(Number.MAX_SAFE_INTEGER)).toEqual({ status: 'unsolvable', effort: 0 });
  });

  it('still solves a live board with a dead set in hand', () => {
    const dead = new Set<string>();
    checkStuck(board('5.#.5'), dead);
    expect(startSolve(board('4..6'), undefined, dead).step(Number.MAX_SAFE_INTEGER)).toMatchObject({ status: 'solved' });
  });
});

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

  it('keeps answering unknown once the budget is spent', () => {
    const run = startStuckSearch(board('5...5', '.....', '..##.', '.....', '.....'), new Set(), 3);
    let result = run.step(1000);
    expect(result).toBe('unknown');
    for (let i = 0; i < 3; i++) {
      result = run.step(1000);
      expect(result).toBe('unknown');
    }
  });
});

describe('stuck check against a plain search', () => {
  const DRAWS = 300;
  const MIN_EACH = 30;

  /** A seeded board of up to 3 by 4: pairs of tiles that make ten, a stray tile now and then, and up to 3 stones. */
  const randomBoard = (rng: ReturnType<typeof createRng>) => {
    const rows = rng.int(1, 3);
    const cols = rng.int(2, 4);
    const cells = Array.from({ length: rows * cols }, () => '.');
    const put = (symbol: string) => {
      cells[rng.int(0, cells.length - 1)] = symbol;
    };
    for (let pairs = rng.int(1, 3); pairs > 0; pairs--) {
      const digit = rng.int(1, 9);
      put(String(digit));
      put(String(10 - digit));
    }
    if (rng.int(0, 3) === 0) put(String(rng.int(1, 9)));
    for (let stones = rng.int(0, 3); stones > 0; stones--) put('#');
    return board(...Array.from({ length: rows }, (_, row) => cells.slice(row * cols, (row + 1) * cols).join('')));
  };

  it('is never dead where a play clears the board and never alive where none does', () => {
    const rng = createRng(2024);
    let alive = 0;
    let dead = 0;
    for (let draw = 0; draw < DRAWS; draw++) {
      const start = randomBoard(rng);
      const par = plainPar(start, 50_000);
      const verdict = checkStuck(start);
      if (par === 'capped' || verdict === 'unknown') continue;
      if (par === null) dead++;
      else alive++;
      expect(verdict, start.cells.join(',')).toBe(par === null ? 'dead' : 'alive');
    }
    expect(alive).toBeGreaterThanOrEqual(MIN_EACH);
    expect(dead).toBeGreaterThanOrEqual(MIN_EACH);
  });
});
