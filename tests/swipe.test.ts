import { describe, expect, it } from 'vitest';
import { applyOutcome, outcomeOf } from '../src/engine/swipe.ts';
import { board, rowsOf } from './helpers.ts';

/** The rows after the swipe at (row, col) in a direction. */
const after = (rows: string[], row: number, col: number, dir: 'up' | 'down' | 'left' | 'right') => {
  const start = board(...rows);
  return rowsOf(applyOutcome(start, outcomeOf(start, row, col, dir)));
};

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
    expect(outcomeOf(board('3#'), 0, 0, 'right')).toMatchObject({ kind: 'refused', reason: 'stone' });
  });

  it('refuses the edge of the board', () => {
    expect(outcomeOf(board('3.'), 0, 0, 'left')).toMatchObject({ kind: 'refused', reason: 'edge' });
    expect(outcomeOf(board('3.'), 0, 0, 'up')).toMatchObject({ kind: 'refused', reason: 'edge' });
  });

  it('refuses an empty cell and a stone cell', () => {
    expect(outcomeOf(board('.3'), 0, 0, 'right')).toMatchObject({ kind: 'refused', reason: 'no-tile' });
    expect(outcomeOf(board('#3'), 0, 0, 'right')).toMatchObject({ kind: 'refused', reason: 'no-tile' });
  });

  it('leaves the very same board after a refusal', () => {
    const start = board('78');
    expect(applyOutcome(start, outcomeOf(start, 0, 0, 'right'))).toBe(start);
  });
});

describe('slide', () => {
  it('stops beside a tile without merging', () => {
    expect(outcomeOf(board('4..6'), 0, 0, 'right')).toMatchObject({ kind: 'slide', to: { row: 0, col: 2 } });
    expect(after(['4..6'], 0, 0, 'right')).toEqual(['..46']);
  });

  it('stops before a stone', () => {
    expect(after(['4.#'], 0, 0, 'right')).toEqual(['.4#']);
  });

  it('stops at the edge', () => {
    expect(after(['4..'], 0, 0, 'right')).toEqual(['..4']);
    expect(after(['..', '..', '4.'], 2, 0, 'up')).toEqual(['4.', '..', '..']);
  });

  it('moves one cell when only the next cell is empty', () => {
    expect(after(['4.6'], 0, 0, 'right')).toEqual(['.46']);
  });
});
