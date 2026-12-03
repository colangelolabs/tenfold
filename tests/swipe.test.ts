import { afterEach, describe, expect, it } from 'vitest';
import { RULES } from '../src/engine/rules.ts';
import { applyOutcome, outcomeOf } from '../src/engine/swipe.ts';
import { board, rowsOf } from './helpers.ts';

type Dir = 'up' | 'down' | 'left' | 'right';

/** The rows after the swipe at (row, col) in a direction. */
const after = (rows: string[], row: number, col: number, dir: Dir) => {
  const start = board(...rows);
  return rowsOf(applyOutcome(start, outcomeOf(start, row, col, dir)));
};

const refusal = (rows: string[], row: number, col: number, dir: Dir) => {
  const outcome = outcomeOf(board(...rows), row, col, dir);
  return outcome.kind === 'refused' ? outcome.reason : outcome.kind;
};

const rules = RULES as { slideMerges: boolean };
afterEach(() => {
  rules.slideMerges = true;
});

describe('clear', () => {
  it('removes both tiles when the sum is the target', () => {
    const start = board('46');
    expect(outcomeOf(start, 0, 0, 'right').kind).toBe('clear');
    expect(after(['46'], 0, 0, 'right')).toEqual(['..']);
  });

  it('breaks stones beside either tile of the pair and no others', () => {
    const rows = ['.#.', '46.', '#.#'];
    const outcome = outcomeOf(board(...rows), 1, 0, 'right');
    expect(outcome).toMatchObject({ kind: 'clear', broken: expect.arrayContaining([{ row: 0, col: 1 }, { row: 2, col: 0 }]) });
    expect(after(rows, 1, 0, 'right')).toEqual(['...', '...', '..#']);
  });

  it('leaves a stone that touches neither tile of the pair', () => {
    expect(after(['#.#', '46.', '..#'], 1, 0, 'right')).toEqual(['..#', '...', '..#']);
  });
});

describe('merge', () => {
  it('puts the smaller sum on the destination and empties the source', () => {
    expect(outcomeOf(board('23'), 0, 0, 'right')).toMatchObject({ kind: 'merge', sum: 5 });
    expect(after(['23'], 0, 0, 'right')).toEqual(['.5']);
  });

  it('merges upward and downward too', () => {
    expect(after(['2', '3'], 1, 0, 'up')).toEqual(['5', '.']);
    expect(after(['2', '3'], 0, 0, 'down')).toEqual(['.', '5']);
  });
});

describe('refusals', () => {
  it('refuses a sum over the target and reports it', () => {
    expect(outcomeOf(board('78'), 0, 0, 'right')).toEqual({ kind: 'refused', reason: 'too-large', sum: 15 });
  });

  it('refuses a stone neighbour', () => {
    expect(refusal(['3#'], 0, 0, 'right')).toBe('stone');
  });

  it('refuses the edge of the board', () => {
    expect(refusal(['3.'], 0, 0, 'left')).toBe('edge');
    expect(refusal(['3.'], 0, 0, 'up')).toBe('edge');
  });

  it('refuses an empty cell, a stone cell and a wall cell', () => {
    expect(refusal(['.3'], 0, 0, 'right')).toBe('no-tile');
    expect(refusal(['#3'], 0, 0, 'right')).toBe('no-tile');
    expect(refusal(['X3'], 0, 0, 'right')).toBe('no-tile');
  });

  it('refuses a cell off the board', () => {
    expect(refusal(['33'], 0, 5, 'left')).toBe('no-tile');
  });

  it('leaves the very same board after a refusal', () => {
    const start = board('78');
    expect(applyOutcome(start, outcomeOf(start, 0, 0, 'right'))).toBe(start);
  });
});

describe('slide', () => {
  it('stops beside a tile it cannot join', () => {
    expect(outcomeOf(board('7..8'), 0, 0, 'right')).toMatchObject({ kind: 'slide', to: { row: 0, col: 2 } });
    expect(after(['7..8'], 0, 0, 'right')).toEqual(['..78']);
  });

  it('stops before a stone', () => {
    expect(after(['4.#'], 0, 0, 'right')).toEqual(['.4#']);
  });

  it('stops at the edge', () => {
    expect(after(['4..'], 0, 0, 'right')).toEqual(['..4']);
    expect(after(['..', '..', '4.'], 2, 0, 'up')).toEqual(['4.', '..', '..']);
  });

  it('moves one cell when only the next cell is empty', () => {
    expect(after(['4.7'], 0, 0, 'right')).toEqual(['.47']);
  });
});

describe('walls', () => {
  it('stop a slide before them', () => {
    expect(after(['4..X'], 0, 0, 'right')).toEqual(['..4X']);
    expect(after(['4.X.'], 0, 0, 'right')).toEqual(['.4X.']);
    expect(after(['X', '.', '4'], 2, 0, 'up')).toEqual(['X', '4', '.']);
  });

  it('refuse a swipe straight into them', () => {
    expect(outcomeOf(board('3X'), 0, 0, 'right')).toEqual({ kind: 'refused', reason: 'wall' });
    expect(refusal(['3', 'X'], 0, 0, 'down')).toBe('wall');
  });

  it('never join a pair, so a clear beside one leaves it standing', () => {
    expect(after(['X46'], 0, 1, 'right')).toEqual(['X..']);
  });
});

describe('slide and merge', () => {
  it('clears a slid tile with the tile it meets when they make the target', () => {
    expect(outcomeOf(board('4..6'), 0, 0, 'right')).toMatchObject({ kind: 'clear', slid: true, from: { row: 0, col: 0 }, to: { row: 0, col: 3 } });
    expect(after(['4..6'], 0, 0, 'right')).toEqual(['....']);
    expect(after(['6', '.', '.', '4'], 3, 0, 'up')).toEqual(['.', '.', '.', '.']);
  });

  it('merges a slid tile into the tile it meets when the sum is smaller', () => {
    expect(outcomeOf(board('2..3'), 0, 0, 'right')).toMatchObject({ kind: 'merge', slid: true, sum: 5, to: { row: 0, col: 3 } });
    expect(after(['2..3'], 0, 0, 'right')).toEqual(['...5']);
  });

  it('leaves a slid tile beside a tile it would make too large a sum with', () => {
    expect(after(['7..8'], 0, 0, 'right')).toEqual(['..78']);
  });

  it('leaves a slid tile beside a stone, a frozen tile, a wall and the edge', () => {
    expect(after(['4..#'], 0, 0, 'right')).toEqual(['..4#']);
    expect(after(['4..f'], 0, 0, 'right')).toEqual(['..4f']);
    expect(after(['4..X'], 0, 0, 'right')).toEqual(['..4X']);
    expect(after(['4..'], 0, 0, 'right')).toEqual(['..4']);
  });

  it('breaks and thaws beside the cell where the slid tile met its partner, not where it started', () => {
    expect(after(['#.#.', '4..6', 'b.a.'], 1, 0, 'right')).toEqual(['#...', '....', 'b.1.']);
  });

  it('is a plain swipe when the two are already side by side', () => {
    expect(outcomeOf(board('46'), 0, 0, 'right')).toMatchObject({ kind: 'clear', slid: false });
    expect(outcomeOf(board('23'), 0, 0, 'right')).toMatchObject({ kind: 'merge', slid: false });
  });

  it('only stops beside what it meets when the switch is off, and a plain swipe still joins', () => {
    rules.slideMerges = false;
    expect(after(['4..6'], 0, 0, 'right')).toEqual(['..46']);
    expect(after(['2..3'], 0, 0, 'right')).toEqual(['..23']);
    expect(after(['*..6'], 0, 0, 'right')).toEqual(['..*6']);
    expect(after(['D..3'], 0, 0, 'right')).toEqual(['..D3']);
    expect(after(['46'], 0, 0, 'right')).toEqual(['..']);
    expect(after(['23'], 0, 0, 'right')).toEqual(['.5']);
  });
});

describe('wild tile', () => {
  it('clears with any digit tile, swiped either way and whatever the digit', () => {
    for (const digit of '123456789') {
      expect(after(['*' + digit], 0, 0, 'right')).toEqual(['..']);
      expect(after([digit + '*'], 0, 0, 'right')).toEqual(['..']);
    }
    expect(outcomeOf(board('*1'), 0, 0, 'right')).toMatchObject({ kind: 'clear' });
  });

  it('clears with another wild tile', () => {
    expect(after(['**'], 0, 0, 'right')).toEqual(['..']);
  });

  it('is refused by a doubling tile, swiped either way', () => {
    expect(refusal(['*D'], 0, 0, 'right')).toBe('no-pair');
    expect(refusal(['D*'], 0, 0, 'right')).toBe('no-pair');
  });

  it('slides, and clears with the tile it meets', () => {
    expect(after(['*...'], 0, 0, 'right')).toEqual(['...*']);
    expect(after(['*..7'], 0, 0, 'right')).toEqual(['....']);
    expect(after(['7..*'], 0, 0, 'right')).toEqual(['....']);
    expect(after(['*..D'], 0, 0, 'right')).toEqual(['..*D']);
  });

  it('breaks stones and thaws frozen tiles beside its pair', () => {
    expect(after(['#*5a'], 0, 1, 'right')).toEqual(['...1']);
  });

  it('cannot join a frozen tile', () => {
    expect(refusal(['*a'], 0, 0, 'right')).toBe('frozen');
    expect(after(['*.a'], 0, 0, 'right')).toEqual(['.*a']);
  });
});

describe('frozen tile', () => {
  it('cannot be swiped', () => {
    expect(refusal(['a.'], 0, 0, 'right')).toBe('frozen');
    expect(refusal(['a.'], 0, 0, 'up')).toBe('frozen');
  });

  it('takes nothing: no merge, clear or doubling swiped into it', () => {
    expect(refusal(['2a'], 0, 0, 'right')).toBe('frozen');
    expect(refusal(['4f'], 0, 0, 'right')).toBe('frozen');
    expect(refusal(['*a'], 0, 0, 'right')).toBe('frozen');
    expect(refusal(['Da'], 0, 0, 'right')).toBe('frozen');
  });

  it('stops a slide beside it, even when the two would make the target', () => {
    expect(after(['4.f'], 0, 0, 'right')).toEqual(['.4f']);
  });

  it('thaws into an ordinary tile when a pair clears beside either cell of the pair', () => {
    expect(outcomeOf(board('a46'), 0, 1, 'right')).toMatchObject({ kind: 'clear', thawed: [{ row: 0, col: 0 }] });
    expect(after(['a46'], 0, 1, 'right')).toEqual(['1..']);
    expect(after(['46a'], 0, 0, 'right')).toEqual(['..1']);
    expect(after(['4', '6', 'e'], 0, 0, 'down')).toEqual(['.', '.', '5']);
  });

  it('stays frozen when the clear is not beside it, or it is a merge or a doubling', () => {
    expect(after(['46..a'], 0, 0, 'right')).toEqual(['....a']);
    expect(after(['.46', 'a..'], 0, 1, 'right')).toEqual(['...', 'a..']);
    expect(after(['a23'], 0, 1, 'right')).toEqual(['a.5']);
    expect(after(['aD3'], 0, 1, 'right')).toEqual(['a.6']);
  });

  it('thaws a tile that then joins swipes like any other', () => {
    expect(after(['a.9', '46.'], 1, 0, 'right')).toEqual(['1.9', '...']);
    expect(after(['1.9'], 0, 0, 'right')).toEqual(['...']);
  });
});

describe('doubling tile', () => {
  it('doubles a digit under 5 into the cell it was swiped toward, whichever of the two moved', () => {
    expect(outcomeOf(board('D3'), 0, 0, 'right')).toMatchObject({ kind: 'double', value: 6, slid: false });
    expect(after(['D3.'], 0, 0, 'right')).toEqual(['.6.']);
    expect(after(['3D.'], 0, 0, 'right')).toEqual(['.6.']);
    expect(after(['D3'], 0, 1, 'left')).toEqual(['6.']);
    expect(after(['D4'], 0, 1, 'left')).toEqual(['8.']);
    expect(after(['D1'], 0, 0, 'right')).toEqual(['.2']);
  });

  it('clears with a 5, breaking stones and thawing frozen tiles beside the pair', () => {
    expect(after(['#D5', '..a'], 0, 1, 'right')).toEqual(['...', '..1']);
    expect(after(['5D'], 0, 0, 'right')).toEqual(['..']);
  });

  it('is refused by a digit over 5', () => {
    expect(outcomeOf(board('D7'), 0, 0, 'right')).toEqual({ kind: 'refused', reason: 'too-large', sum: 14 });
    expect(refusal(['6D'], 0, 0, 'right')).toBe('too-large');
    expect(refusal(['D9'], 0, 0, 'right')).toBe('too-large');
  });

  it('is refused by another doubling tile', () => {
    expect(refusal(['DD'], 0, 0, 'right')).toBe('no-pair');
  });

  it('slides, and doubles or clears the tile it meets', () => {
    expect(outcomeOf(board('D..3'), 0, 0, 'right')).toMatchObject({ kind: 'double', slid: true, value: 6, to: { row: 0, col: 3 } });
    expect(after(['D..3'], 0, 0, 'right')).toEqual(['...6']);
    expect(after(['3..D'], 0, 0, 'right')).toEqual(['...6']);
    expect(after(['D..5'], 0, 0, 'right')).toEqual(['....']);
    expect(after(['D..7'], 0, 0, 'right')).toEqual(['..D7']);
    expect(after(['D..D'], 0, 0, 'right')).toEqual(['..DD']);
  });

  it('turns a doubled digit into an ordinary tile that merges and clears on', () => {
    expect(after(['3D4'], 0, 0, 'right')).toEqual(['.64']);
    expect(after(['.64'], 0, 1, 'right')).toEqual(['...']);
  });
});
