import { describe, expect, it } from 'vitest';
import { DIR_LIST, type Dir, EMPTY, isDigit, tileCount } from '../src/engine/board.ts';
import { createRng } from '../src/engine/rng.ts';
import { RULES } from '../src/engine/rules.ts';
import { applySweepSwipe, isGold, isGoldValue, legalDirs, startSweep, type SweepState, tierOf } from '../src/engine/sweep.ts';

const SIDE = RULES.sweep.side;
const GOAL = RULES.sweep.goalTile;

/** The text form of a Sweep board: a digit, `.` for empty, and a gold tile as a letter, `a` for 10, `b` for 20, `c` for 40, `d` for 80, `e` for 160. */
const GOLD = 'abcde';
const cellsOf = (rows: readonly string[]): number[] =>
  Array.from({ length: SIDE }, (_, row) => [...(rows[row] ?? '').padEnd(SIDE, '.')]).flatMap((line) =>
    line.map((c) => (c === '.' ? EMPTY : GOLD.includes(c) ? RULES.target * 2 ** GOLD.indexOf(c) : Number(c))),
  );
const rowsOf = (cells: readonly number[]): string[] =>
  Array.from({ length: SIDE }, (_, row) =>
    cells
      .slice(row * SIDE, (row + 1) * SIDE)
      .map((cell) => (cell === EMPTY ? '.' : isGold(cell) ? GOLD[tierOf(cell)] : String(cell)))
      .join(''),
  );

/** A run in progress on a board made from rows (the missing rows empty), with the stream at `rng`. */
const sweepOn = (rows: readonly string[], extra: Partial<SweepState> = {}): SweepState => ({
  board: { rows: SIDE, cols: SIDE, cells: cellsOf(rows) },
  score: 0,
  swipes: 0,
  top: 0,
  rng: 7,
  over: false,
  ...extra,
});

/** The board after swiping `rows` toward `dir`, as text, with the tile the swipe dropped taken off again. */
function slid(rows: readonly string[], dir: Dir): string[] {
  const step = applySweepSwipe(sweepOn(rows), dir);
  const cells = step.state.board.cells.slice();
  if (step.drop) cells[step.drop.pos.row * SIDE + step.drop.pos.col] = EMPTY;
  return rowsOf(cells);
}

const left = (row: string): string => slid([row], 'left')[0];

describe('what a swipe does to a line', () => {
  it('slides every tile as far as it goes and merges digits while their sum is within ten', () => {
    expect(left('1111.')).toBe('22...');
    expect(left('123..')).toBe('33...');
    expect(left('.6.5.')).toBe('65...');
    expect(left('.4.2.')).toBe('6....');
    expect(left('7.3..')).toBe('a....');
  });

  it('makes a gold ten from digits that sum to exactly ten', () => {
    expect(left('46...')).toBe('a....');
    expect(left('5.5..')).toBe('a....');
    expect(left('1234.')).toBe('37...');
  });

  it('does not merge two digits whose sum is over ten', () => {
    expect(left('66...')).toBe('66...');
    expect(left('.9.2.')).toBe('92...');
    expect(left('559..')).toBe('a9...');
  });

  it('does not merge a tile made by a merge again in the same swipe', () => {
    expect(left('55a..')).toBe('aa...');
    expect(left('4.6.a')).toBe('aa...');
    expect(left('aab..')).toBe('bb...');
    expect(left('1111a')).toBe('22a..');
    expect(left('1123.')).toBe('25...');
  });

  it('merges the pair nearest the edge first, so three equal tiles leave one over', () => {
    expect(left('111..')).toBe('21...');
    expect(left('aaa..')).toBe('ba...');
  });

  it('doubles equal gold tiles and only equal ones', () => {
    expect(left('aa...')).toBe('b....');
    expect(left('bb...')).toBe('c....');
    expect(left('.dd..')).toBe('e....');
    expect(left('ab...')).toBe('ab...');
    expect(left('a.b.a')).toBe('aba..');
  });

  it('never merges a digit with a gold tile', () => {
    expect(left('1a...')).toBe('1a...');
    expect(left('a1...')).toBe('a1...');
    expect(left('9a1..')).toBe('9a1..');
  });

  it('merges toward the edge it slides to, whichever it is', () => {
    expect(slid(['12...'], 'right')[0]).toBe('....3');
    expect(slid(['111..'], 'right')[0]).toBe('...12');
    const column = ['1....', '1....', '2....', '.....', '.....'];
    expect(slid(column, 'up').map((row) => row[0]).join('')).toBe('22...');
    expect(slid(column, 'down').map((row) => row[0]).join('')).toBe('...13');
  });

  it('works every line on its own', () => {
    expect(slid(['11...', '..22.', '5.5..', '.....', '6...6'], 'left')).toEqual(['2....', '4....', 'a....', '.....', '66...']);
  });
});

describe('the moves a swipe reports', () => {
  it('give every tile of the board with where it came from, where it went and what it merged into', () => {
    const step = applySweepSwipe(sweepOn(['46...', '.2...']), 'left');
    const text = step.moves.map((m) => `${m.value}:${m.from.row},${m.from.col}>${m.to.row},${m.to.col}:${m.into}`);
    expect(text).toEqual(['4:0,0>0,0:10', '6:0,1>0,0:10', '2:1,1>1,0:null']);
    expect(step.made).toEqual([10]);
  });

  it('are empty for a refused swipe', () => {
    expect(applySweepSwipe(sweepOn(['66...']), 'left').moves).toEqual([]);
  });
});

describe('a swipe that changes nothing', () => {
  it('is refused: the same state, no drop, no swipe counted, no score', () => {
    const before = sweepOn(['66...', '1....'], { score: 12, swipes: 3 });
    const step = applySweepSwipe(before, 'left');
    expect(step.refused).toBe(true);
    expect(step.state).toBe(before);
    expect(step.drop).toBeNull();
    expect(step.made).toEqual([]);
    expect(step.gained).toBe(0);
    expect(step.goalReached).toBe(false);
  });

  it('is refused in every direction on a full board where nothing merges', () => {
    const jam = sweepOn(Array.from({ length: SIDE }, () => '6'.repeat(SIDE)));
    for (const dir of DIR_LIST) expect(applySweepSwipe(jam, dir).refused).toBe(true);
    expect(legalDirs(jam.board)).toEqual([]);
  });

  it('is told from one that moves a tile, in the directions legalDirs lists', () => {
    const almost = sweepOn(['66666', '66666', '66666', '66666', '6666.']);
    expect(legalDirs(almost.board)).toEqual(['down', 'right']);
    expect(legalDirs(sweepOn(['1....']).board)).toEqual(['down', 'right']);
  });
});

describe('the drop', () => {
  it('is one digit, in a cell the swipe left empty', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const step = applySweepSwipe(sweepOn(['1....'], { rng: seed }), 'right');
      const { row, col } = step.drop!.pos;
      expect([row, col]).not.toEqual([0, SIDE - 1]);
      expect(step.state.board.cells[row * SIDE + col]).toBe(step.drop!.digit);
      expect(tileCount(step.state.board)).toBe(2);
    }
  });

  it('can land in any empty cell and be any digit', () => {
    const cells = new Set<number>();
    const digits = new Set<number>();
    for (let seed = 1; seed <= 4000; seed++) {
      const { drop } = applySweepSwipe(sweepOn(['1....'], { rng: seed }), 'right');
      cells.add(drop!.pos.row * SIDE + drop!.pos.col);
      digits.add(drop!.digit);
    }
    expect(cells.size).toBe(SIDE * SIDE - 1);
    expect([...digits].sort()).toEqual(Array.from({ length: RULES.digitMax }, (_, i) => RULES.digitMin + i));
  });

  it('lands in the last empty cell that a merge frees on a full board', () => {
    const step = applySweepSwipe(sweepOn(['55666', '66666', '66666', '66666', '66666']), 'left');
    expect(step.drop!.pos).toEqual({ row: 0, col: 4 });
    expect(step.state.board.cells.includes(EMPTY)).toBe(false);
  });
});

describe('a new run', () => {
  it('has the start tiles as digits on a 5 by 5 board, with nothing made', () => {
    const state = startSweep(42);
    expect([state.board.rows, state.board.cols]).toEqual([SIDE, SIDE]);
    expect(tileCount(state.board)).toBe(RULES.sweep.startTiles);
    expect(state.board.cells.every((cell) => cell === EMPTY || isDigit(cell))).toBe(true);
    expect([state.score, state.swipes, state.top, state.over]).toEqual([0, 0, 0, false]);
    expect(legalDirs(state.board).length).toBeGreaterThan(0);
  });

  it('is the same for the same seed and different for another', () => {
    expect(startSweep(42)).toEqual(startSweep(42));
    expect(startSweep(42).board).not.toEqual(startSweep(43).board);
  });
});

describe('score and the highest tile', () => {
  it('adds the value of every tile a merge makes', () => {
    const step = applySweepSwipe(sweepOn(['1122a', 'aa...', '46...']), 'left');
    expect(step.made).toEqual([2, 4, 20, 10]);
    expect(step.gained).toBe(36);
    expect(step.state.score).toBe(36);
  });

  it('counts a digit merge as its sum, a ten as 10 and a gold merge as the doubled value', () => {
    expect(applySweepSwipe(sweepOn(['12...']), 'left').gained).toBe(3);
    expect(applySweepSwipe(sweepOn(['55...']), 'left').gained).toBe(10);
    expect(applySweepSwipe(sweepOn(['cc...']), 'left').gained).toBe(80);
  });

  it('keeps adding to the score a run already has', () => {
    expect(applySweepSwipe(sweepOn(['55...'], { score: 100, swipes: 4 }), 'left').state).toMatchObject({ score: 110, swipes: 5 });
  });

  it('keeps the highest gold tile made, and none while only digits have merged', () => {
    expect(applySweepSwipe(sweepOn(['12...']), 'left').state.top).toBe(0);
    const ten = applySweepSwipe(sweepOn(['55...']), 'left').state;
    expect(ten.top).toBe(10);
    const twenty = applySweepSwipe({ ...ten, board: sweepOn(['aa...']).board }, 'left').state;
    expect(twenty.top).toBe(20);
    expect(applySweepSwipe({ ...twenty, board: sweepOn(['55...']).board }, 'left').state.top).toBe(20);
  });
});

describe('the goal tile', () => {
  it('is reported by the swipe that first makes it and by no other', () => {
    const first = applySweepSwipe(sweepOn(['dd...', 'dd...'], { top: GOAL / 2 }), 'left');
    expect(first.goalReached).toBe(true);
    expect(first.state.top).toBe(GOAL);
    expect(first.state.over).toBe(false);
    const second = applySweepSwipe(first.state, 'down');
    expect(second.refused).toBe(false);
    expect(second.state.top).toBe(GOAL * 2);
    expect(second.goalReached).toBe(false);
  });

  it('lets play go on: later swipes are not refused for it', () => {
    const made = applySweepSwipe(sweepOn(['dd...'], { top: GOAL / 2 }), 'left').state;
    expect(made.top).toBe(GOAL);
    expect(legalDirs(made.board).length).toBeGreaterThan(0);
  });
});

describe('the end of a run', () => {
  /** A swipe that leaves one empty cell on a board of 6s, which the dropped digit fills: it is over unless that digit can merge with a 6. */
  const filled = (seed: number) => applySweepSwipe(sweepOn(['66666', '66666', '66666', '66666', '6666.'], { rng: seed }), 'right').state;

  it('is when no direction changes the board, and not while one does', () => {
    const lost: number[] = [];
    const open: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const state = filled(seed);
      expect(state.board.cells.includes(EMPTY)).toBe(false);
      expect(state.over).toBe(DIR_LIST.every((dir) => applySweepSwipe({ ...state, over: false }, dir).refused));
      (state.over ? lost : open).push(seed);
    }
    expect(lost.length).toBeGreaterThan(0);
    expect(open.length).toBeGreaterThan(0);
  });

  it('refuses every swipe once it is over', () => {
    const seed = Array.from({ length: 200 }, (_, i) => i + 1).find((s) => filled(s).over)!;
    const over = filled(seed);
    for (const dir of DIR_LIST) {
      const step = applySweepSwipe(over, dir);
      expect(step.refused).toBe(true);
      expect(step.state).toBe(over);
    }
  });
});

describe('a whole run', () => {
  /** A run of random legal directions from `seed`, every step kept. */
  const playOut = (seed: number) => {
    const rng = createRng(seed ^ 99);
    const steps: { before: SweepState; dir: Dir; step: ReturnType<typeof applySweepSwipe> }[] = [];
    let state = startSweep(seed);
    while (!state.over) {
      const dir = rng.pick(legalDirs(state.board));
      const step = applySweepSwipe(state, dir);
      steps.push({ before: state, dir, step });
      state = step.state;
    }
    return steps;
  };

  it('gives the same run for the same seed and directions, and another for another seed', () => {
    const states = (seed: number) => playOut(seed).map(({ step }) => step.state);
    expect(states(5)).toEqual(states(5));
    expect(states(5)).not.toEqual(states(6));
  });

  it('reports moves that rebuild the slid board, in every direction', () => {
    const dirs = new Set<Dir>();
    const at = (pos: { row: number; col: number }): number => pos.row * SIDE + pos.col;
    for (let seed = 1; seed <= 40; seed++) {
      for (const { before, dir, step } of playOut(seed)) {
        dirs.add(dir);
        const cells = step.state.board.cells.slice();
        cells[at(step.drop!.pos)] = EMPTY;
        const tiles = before.board.cells.flatMap((cell, i) => (cell === EMPTY ? [] : [i]));
        expect(step.moves.map((m) => at(m.from)).sort((a, b) => a - b)).toEqual(tiles);
        for (const m of step.moves) expect(m.value).toBe(before.board.cells[at(m.from)]);
        cells.forEach((cell, i) => {
          const into = step.moves.filter((m) => at(m.to) === i);
          if (cell === EMPTY) expect(into).toEqual([]);
          else if (into.length === 1) expect([into[0].into, into[0].value]).toEqual([null, cell]);
          else expect(into.map((m) => m.into)).toEqual([cell, cell]);
        });
      }
    }
    expect([...dirs].sort()).toEqual([...DIR_LIST].sort());
  });

  it('keeps every tile a digit or a gold value, and the tile count and the value by what the merges and the drop say', () => {
    let swipes = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const steps = playOut(seed);
      expect(steps.length).toBeGreaterThan(5);
      for (const { before, step } of steps) {
        swipes++;
        const { board } = step.state;
        for (const cell of board.cells) expect(cell === EMPTY || isDigit(cell) || isGoldValue(cell)).toBe(true);
        expect(tileCount(board)).toBe(tileCount(before.board) - step.made.length + 1);
        expect(board.cells.reduce((sum, cell) => sum + cell, 0)).toBe(before.board.cells.reduce((sum, cell) => sum + cell, 0) + step.drop!.digit);
        expect(step.state.score).toBe(before.score + step.gained);
        expect(step.state.swipes).toBe(before.swipes + 1);
        expect(step.state.top).toBeGreaterThanOrEqual(before.top);
      }
      const last = steps[steps.length - 1].step.state;
      expect(last.over).toBe(true);
      expect(legalDirs(last.board)).toEqual([]);
    }
    expect(swipes).toBeGreaterThan(1500);
  });
});

describe('the gold ladder', () => {
  it('is the target times a power of two', () => {
    expect([10, 20, 40, 80, 160, 320, 640].every(isGoldValue)).toBe(true);
    expect([0, 1, 9, 15, 30, 60, 100, 10.5, -10, Number.NaN, Infinity].some(isGoldValue)).toBe(false);
    expect([10, 20, 40, 160, 320].map(tierOf)).toEqual([0, 1, 2, 4, 5]);
  });
});
