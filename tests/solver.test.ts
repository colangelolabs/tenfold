import { afterEach, describe, expect, it } from 'vitest';
import { applyOutcome, outcomeOf } from '../src/engine/swipe.ts';
import { DOUBLER, isCleared, STONE, WILD } from '../src/engine/board.ts';
import { RULES } from '../src/engine/rules.ts';
import { checkStuck, lowerBound, solve, startSolve, startStuckSearch, stepsFrom } from '../src/engine/solver.ts';
import { createRng } from '../scripts/levels/rng.ts';
import { board, mechanicsOf, plainPar, randomBoard, rowsOf } from './helpers.ts';

const rules = RULES as { slideMerges: boolean };
afterEach(() => {
  rules.slideMerges = true;
});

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

  const par = (...rows: string[]) => {
    const solution = solve(board(...rows));
    return solution.status === 'solved' ? solution.moves.length : solution.status;
  };

  it('counts every swipe in the par, a slide that joins on contact as one', () => {
    expect(par('46')).toBe(1);
    expect(par('235')).toBe(2);
    expect(par('4..6')).toBe(1);
    expect(par('5.#', '.5.')).toBe(2);
    expect(par('*55')).toBe(1);
    expect(par('*.7', '.5.', 'D..')).toBe(3);
  });

  it('counts a slide that only stops beside a tile as a swipe of its own once the switch is off', () => {
    rules.slideMerges = false;
    expect(par('4..6')).toBe(2);
    expect(par('2..3', '..5.')).toBe(3);
  });

  it('returns no moves for a board that is already clear', () => {
    expect(solve(board('..'))).toMatchObject({ status: 'solved', moves: [] });
    expect(solve(board('X.'))).toMatchObject({ status: 'solved', moves: [] });
  });

  it('says unsolvable for a board with no way out, and unknown when the budget runs out', () => {
    expect(solve(board('1#9')).status).toBe('unsolvable');
    expect(solve(board('2..3', '..5.'), 1).status).toBe('unknown');
  });
});

describe('lowerBound', () => {
  it('is the tiles minus the most groups of ten', () => {
    expect(lowerBound(board('46'))).toBe(1);
    expect(lowerBound(board('235'))).toBe(2);
    expect(lowerBound(board('46', '55'))).toBe(2);
    expect(lowerBound(board('..'))).toBe(0);
    expect(lowerBound(board('X.'))).toBe(0);
  });

  it('is 0 for a board with no number left, whatever stones, wild and doubling tiles stay', () => {
    for (const rows of [['#'], ['#X'], ['*'], ['D'], ['*D'], ['DD'], ['***'], ['#*D', 'X..']]) expect(lowerBound(board(...rows)), rows.join('/')).toBe(0);
  });

  it('does not charge for a stone, a wild or a doubling tile that stays', () => {
    expect(lowerBound(board('46', '.#'))).toBe(1);
    expect(lowerBound(board('#46'))).toBe(1);
    expect(lowerBound(board('*55'))).toBe(1);
    expect(lowerBound(board('D55'))).toBe(1);
    expect(lowerBound(board('*37'))).toBe(1);
    expect(lowerBound(board('46D*'))).toBe(1);
  });

  it('does not mix up boards whose tile counts differ only in a kind that holds many', () => {
    expect(lowerBound(board('****', '****', '****', '***1'))).toBe(1);
    expect(lowerBound(board('1*9'))).toBe(1);
  });

  it('is -1 for numbers that cannot split into tens', () => {
    expect(lowerBound(board('1.1'))).toBe(-1);
    expect(lowerBound(board('1#1'))).toBe(-1);
  });

  it('ignores how far apart stones lie, as none needs breaking', () => {
    expect(lowerBound(board('#...#', '.....', '.46..', '.....', '#....'))).toBe(1);
    expect(lowerBound(board('#....', '.....', '.46..', '.....', '#...#'))).toBe(1);
  });

  it('counts a frozen tile by its digit, and frozen tiles far from every clear that is left as dead', () => {
    expect(lowerBound(board('a9'))).toBe(1);
    expect(lowerBound(board('a469'))).toBe(2);
    expect(lowerBound(board('c7'))).toBe(1);
    expect(lowerBound(board('a1'))).toBe(-1);
    expect(lowerBound(board('c...g', '.....', '..5..', '.....', 'e....'))).toBe(-1);
    expect(lowerBound(board('c...g', '.....', '..5..', '.....', '5....'))).toBe(2);
  });

  it('searches the joins when a wild or doubling tile is on the board', () => {
    expect(lowerBound(board('*5'))).toBe(1);
    expect(lowerBound(board('D5'))).toBe(1);
    expect(lowerBound(board('*355'))).toBe(2);
    expect(lowerBound(board('D34'))).toBe(2);
    expect(lowerBound(board('*3', '5.', '5.'))).toBe(2);
  });

  it('is -1 for numbers that a wild or doubling tile cannot help clear', () => {
    for (const rows of [['*99'], ['*999'], ['D7'], ['D77'], ['D9'], ['D1.2']]) expect(lowerBound(board(...rows)), rows.join('/')).toBe(-1);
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
    expect(verdict('1X9')).toBe('dead');
  });

  it('proves a board dead by a doubling or frozen tile that nothing can use', () => {
    expect(verdict('D7')).toBe('dead');
    expect(verdict('a1')).toBe('dead');
    expect(verdict('a9')).toBe('dead');
  });

  it('finds a board alive when its numbers clear and a stone, wild tile or doubling tile stays', () => {
    for (const rows of [['*'], ['D'], ['#'], ['*37'], ['D55'], ['46', '..', '.#'], ['#.5.5'], ['5.5', 'X*.']]) expect(verdict(...rows), rows.join('/')).toBe('alive');
  });

  it('is dead only for the numbers, not for what stays: a stone that blocks them', () => {
    expect(verdict('5#5')).toBe('dead');
    expect(verdict('5#5', '...')).toBe('alive');
  });

  it('steps in slices and reports pending until it is done', () => {
    const run = startStuckSearch(board('1...9', '.....', '..X..', '.....', '2...8'));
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
    const run = startStuckSearch(board('1...9', '.....', '..X..', '.....', '2...8'), new Set(), 1);
    let result = run.step(1000);
    expect(result).toBe('unknown');
    for (let i = 0; i < 3; i++) {
      result = run.step(1000);
      expect(result).toBe('unknown');
    }
  });
});

describe('the solver against a plain search', () => {
  const MIN_EACH = 25;
  /** Boards the shortest solution wins with a stone, a wild tile or a doubling tile left, of each. */
  const MIN_LEFT = 10;
  const PLAIN_CAP = 20_000;

  /** Draws seeded boards and calls `check` on each that the plain search settles under its cap. */
  const sample = (seed: number, draws: number, check: (start: ReturnType<typeof randomBoard>, par: number | null, name: string) => void) => {
    const rng = createRng(seed);
    const seen = { walls: 0, stones: 0, frozen: 0, wild: 0, doubling: 0 };
    const left = { stone: 0, wild: 0, doubling: 0 };
    let alive = 0;
    let dead = 0;
    for (let draw = 0; draw < draws; draw++) {
      const start = randomBoard(rng);
      const par = plainPar(start, PLAIN_CAP);
      if (par === 'capped') continue;
      check(start, par, rowsOf(start).join('/'));
      if (par === null) dead++;
      else {
        alive++;
        const solution = solve(start);
        if (solution.status === 'solved') {
          const won = solution.moves.reduce((now, move) => applyOutcome(now, outcomeOf(now, move.row, move.col, move.dir)), start);
          if (won.cells.includes(STONE)) left.stone++;
          if (won.cells.includes(WILD)) left.wild++;
          if (won.cells.includes(DOUBLER)) left.doubling++;
        }
      }
      for (const [mechanic, shown] of Object.entries(mechanicsOf(rowsOf(start)))) if (shown) seen[mechanic as keyof typeof seen]++;
    }
    return { alive, dead, seen, left };
  };

  it('keeps the bound at or under the par, -1 only for boards no play clears, and falling by at most a swipe a step', () => {
    const { alive, dead, seen } = sample(77, 250, (start, par, name) => {
      const bound = lowerBound(start);
      if (par === null) return;
      expect(bound, name).toBeGreaterThanOrEqual(0);
      expect(bound, name).toBeLessThanOrEqual(par);
      for (const step of stepsFrom(start)) {
        const next = lowerBound(step.board);
        if (next >= 0) expect(bound, `${name} to ${rowsOf(step.board).join('/')}`).toBeLessThanOrEqual(next + 1);
      }
    });
    expect(alive).toBeGreaterThanOrEqual(MIN_EACH);
    expect(dead).toBeGreaterThanOrEqual(MIN_EACH);
    for (const count of Object.values(seen)) expect(count).toBeGreaterThanOrEqual(MIN_EACH);
  }, 30_000);

  it('finds the plain par, and a stuck check is never dead where a play clears the board and never alive where none does', () => {
    const { alive, dead, seen, left } = sample(2024, 250, (start, par, name) => {
      const solution = solve(start);
      if (solution.status !== 'unknown') expect(solution.status === 'solved' ? solution.moves.length : null, name).toBe(par);
      const verdict = checkStuck(start);
      if (verdict !== 'unknown') expect(verdict, name).toBe(par === null ? 'dead' : 'alive');
    });
    expect(alive).toBeGreaterThanOrEqual(MIN_EACH);
    expect(dead).toBeGreaterThanOrEqual(MIN_EACH);
    for (const count of Object.values(seen)) expect(count).toBeGreaterThanOrEqual(MIN_EACH);
    for (const count of Object.values(left)) expect(count).toBeGreaterThanOrEqual(MIN_LEFT);
  }, 30_000);

  it('agrees with the plain search with the slide switch off too', () => {
    rules.slideMerges = false;
    const { alive, dead } = sample(31, 120, (start, par, name) => {
      const solution = solve(start);
      if (solution.status !== 'unknown') expect(solution.status === 'solved' ? solution.moves.length : null, name).toBe(par);
      const verdict = checkStuck(start);
      if (verdict !== 'unknown') expect(verdict, name).toBe(par === null ? 'dead' : 'alive');
    });
    expect(alive + dead).toBeGreaterThanOrEqual(80);
  }, 30_000);
});
