import { describe, expect, it } from 'vitest';
import { applySwipe } from '../src/engine/game';
import { boardOf, spawns, stateFrom } from './helpers';

/** A tile no run can use at target 10: a multiple of ten, so it cannot be split either. */
const F = 50;
const [s0, s1, s2, s3, s4] = spawns('split', 2, 5);

describe('split mode', () => {
  it('pushes the ones digit into the next cell and shifts the line', () => {
    const state = stateFrom('split', boardOf(F, [[2, 1, 34], [2, 2, 61], [2, 3, 72], [2, 4, 55]]));
    const result = applySwipe(state, 2, 1, 'right');
    expect(result.valid).toBe(true);
    expect(result.waves).toEqual([]);
    expect(result.state.board[2]).toEqual([F, 3, 4, 61, 72]);
    expect(result.state.swipesLeft).toBe(29);
    expect(result.state.score).toBe(0);
  });

  it('loses the last tile of the line when it is pushed past the edge', () => {
    const state = stateFrom('split', boardOf(F, [[0, 2, 47], [1, 2, 11], [2, 2, 22], [3, 2, 33], [4, 2, 44]]));
    const result = applySwipe(state, 0, 2, 'down');
    expect(result.state.board.map((row) => row[2])).toEqual([4, 7, 11, 22, 33]);
  });

  it('drops the ones digit of an edge tile swiped outward', () => {
    const state = stateFrom('split', boardOf(F, [[2, 4, 47], [3, 0, 29]]));
    const right = applySwipe(state, 2, 4, 'right');
    expect(right.valid).toBe(true);
    expect(right.state.board[2][4]).toBe(4);
    const left = applySwipe(state, 3, 0, 'left');
    expect(left.state.board[3][0]).toBe(2);
    expect(left.state.swipesLeft).toBe(29);
  });

  it('rejects one-digit tiles and multiples of ten without spending a swipe', () => {
    const state = stateFrom('split', boardOf(F, [[2, 2, 7], [1, 1, 40], [3, 3, 34]]));
    for (const [row, col] of [
      [2, 2],
      [1, 1],
      [0, 0],
    ]) {
      const result = applySwipe(state, row, col, 'right');
      expect(result.valid).toBe(false);
      expect(result.state).toBe(state);
    }
  });

  it('clears a row run that sums to the target, scoring target x length and refunding', () => {
    const state = stateFrom('split', boardOf(F, [[2, 1, 34], [2, 2, 3]]));
    const result = applySwipe(state, 2, 1, 'right');
    expect(result.waves).toHaveLength(1);
    expect(result.waves[0].cleared).toEqual([
      { row: 2, col: 1 },
      { row: 2, col: 2 },
      { row: 2, col: 3 },
    ]);
    expect(result.state.score).toBe(10 * 3);
    expect(result.state.swipesLeft).toBe(30);
    expect(result.state.board).toEqual([
      [F, s0, s1, s2, F],
      [F, F, F, F, F],
      [F, F, F, F, F],
      [F, F, F, F, F],
      [F, F, F, F, F],
    ]);
  });

  it('clears a column run', () => {
    const state = stateFrom('split', boardOf(F, [[1, 2, 34], [2, 2, 3]]));
    const result = applySwipe(state, 1, 2, 'down');
    expect(result.state.score).toBe(30);
    expect(result.state.board.map((row) => row[2])).toEqual([s0, s1, s2, F, F]);
  });

  it('clears overlapping runs as a union but scores and refunds each run', () => {
    const state = stateFrom('split', boardOf(F, [[2, 0, 23], [2, 1, 5], [2, 2, 5]]));
    const result = applySwipe(state, 2, 0, 'right');
    expect(result.state.board[2]).toEqual([F, F, F, F, F]);
    expect(result.waves).toHaveLength(1);
    expect(result.waves[0].cleared).toHaveLength(4);
    expect(result.waves[0].groups).toBe(2);
    expect(result.state.score).toBe(10 * 3 + 10 * 2);
    expect(result.state.swipesLeft).toBe(30 - 1 + 2);
    expect(result.state.board[0]).toEqual([s0, s1, s2, s3, F]);
  });

  it('cascades when the refill lines up a new run, doubling the multiplier', () => {
    const state = stateFrom('split', boardOf(F, [[1, 1, 6], [2, 0, 4], [2, 1, 34], [2, 2, 3]]));
    const result = applySwipe(state, 2, 1, 'right');
    expect(result.waves.map((wave) => wave.multiplier)).toEqual([1, 2]);
    expect(result.waves.map((wave) => wave.points)).toEqual([30, 40]);
    expect(result.state.score).toBe(70);
    expect(result.state.swipesLeft).toBe(30 - 1 + 2);
    expect(result.state.longestChain).toBe(2);
    expect(result.state.board).toEqual([
      [s3, s4, s1, s2, F],
      [F, s0, F, F, F],
      [F, F, F, F, F],
      [F, F, F, F, F],
      [F, F, F, F, F],
    ]);
  });

  it('raises the target after a swipe that crosses a score step', () => {
    const state = stateFrom('split', boardOf(F, [[2, 1, 34], [2, 2, 3]]), { score: 245 });
    expect(state.target).toBe(10);
    const result = applySwipe(state, 2, 1, 'right');
    expect(result.state.score).toBe(275);
    expect(result.state.target).toBe(15);
  });

  it('ends the run when no legal swipe remains', () => {
    const state = stateFrom('split', boardOf(F, [[2, 2, 34]]));
    const result = applySwipe(state, 2, 2, 'right');
    expect(result.state.swipesLeft).toBe(29);
    expect(result.state.over).toBe(true);
  });
});
