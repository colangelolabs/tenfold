import { describe, expect, it } from 'vitest';
import { applySwipe } from '../src/engine/game';
import { boardOf, spawns, stateFrom } from './helpers';

const [s0, s1, s2] = spawns('carry', 2, 3);

describe('carry mode', () => {
  it('keeps the ones digit and adds one to the four neighbours', () => {
    const state = stateFrom('carry', boardOf(3, [[2, 1, 5], [2, 2, 7]]));
    const result = applySwipe(state, 2, 1, 'right');
    expect(result.valid).toBe(true);
    expect(result.waves).toHaveLength(1);
    expect(result.waves[0].carried).toEqual([{ row: 2, col: 2 }]);
    expect(result.state.board).toEqual([
      [3, s0, 3, 3, 3],
      [3, 3, 4, 3, 3],
      [3, 4, 2, 4, 3],
      [3, 3, 4, 3, 3],
      [3, 3, 3, 3, 3],
    ]);
    expect(result.state.score).toBe(1);
    expect(result.state.swipesLeft).toBe(29);
  });

  it('clips carries at an edge and at a corner', () => {
    const edge = applySwipe(stateFrom('carry', boardOf(3, [[2, 3, 6], [2, 4, 5]])), 2, 3, 'right');
    expect(edge.state.board).toEqual([
      [3, 3, 3, s0, 3],
      [3, 3, 3, 3, 4],
      [3, 3, 3, 4, 1],
      [3, 3, 3, 3, 4],
      [3, 3, 3, 3, 3],
    ]);

    const corner = applySwipe(stateFrom('carry', boardOf(3, [[4, 3, 6], [4, 4, 5]])), 4, 3, 'right');
    expect(corner.state.board).toEqual([
      [3, 3, 3, s0, 3],
      [3, 3, 3, 3, 3],
      [3, 3, 3, 3, 3],
      [3, 3, 3, 3, 4],
      [3, 3, 3, 4, 1],
    ]);
  });

  it('falls with the column when the target sits directly above the source', () => {
    const state = stateFrom('carry', boardOf(3, [[2, 2, 5], [3, 2, 6]]));
    const result = applySwipe(state, 3, 2, 'up');
    expect(result.waves[0].carried).toEqual([{ row: 3, col: 2 }]);
    expect(result.state.board).toEqual([
      [3, 3, s0, 3, 3],
      [3, 3, 3, 3, 3],
      [3, 3, 4, 3, 3],
      [3, 4, 1, 4, 3],
      [3, 3, 4, 3, 3],
    ]);
  });

  it('pops a tile left at exactly 0: clears it, refills from the stream, scores and refunds a swipe', () => {
    const state = stateFrom('carry', boardOf(3, [[3, 0, 5], [4, 0, 5]]));
    const result = applySwipe(state, 3, 0, 'down');
    expect(result.waves).toHaveLength(1);
    expect(result.waves[0].cleared).toEqual([{ row: 4, col: 0 }]);
    expect(result.waves[0].points).toBe(1 + 10);
    expect(result.state.score).toBe(11);
    expect(result.state.swipesLeft).toBe(30);
    expect(result.state.board.map((row) => row[0])).toEqual([s1, s0, 3, 3, 4]);
    expect(result.state.board[4][1]).toBe(4);
  });

  it('chains waves with multipliers x1, x2, x4 and sums the score', () => {
    const board = boardOf(3, [[3, 0, 7], [4, 0, 5], [4, 1, 9], [4, 2, 9]]);
    const result = applySwipe(stateFrom('carry', board), 3, 0, 'down');
    expect(result.waves.map((wave) => wave.multiplier)).toEqual([1, 2, 4]);
    expect(result.waves.map((wave) => wave.points)).toEqual([1, 2 + 20, 4 + 40]);
    expect(result.state.score).toBe(67);
    expect(result.state.swipesLeft).toBe(30 - 1 + 2);
    expect(result.state.longestChain).toBe(3);
    expect(result.state.board).toEqual([
      [s0, s1, s2, 3, 3],
      [3, 3, 3, 3, 3],
      [3, 3, 3, 3, 3],
      [4, 3, 3, 3, 3],
      [3, 5, 4, 4, 3],
    ]);
  });

  it('rejects a swipe off the board edge without spending a swipe', () => {
    const state = stateFrom('carry', boardOf(3));
    for (const [row, col, dir] of [
      [0, 0, 'up'],
      [0, 0, 'left'],
      [4, 4, 'down'],
      [4, 4, 'right'],
    ] as const) {
      const result = applySwipe(state, row, col, dir);
      expect(result.valid).toBe(false);
      expect(result.waves).toEqual([]);
      expect(result.state).toBe(state);
    }
  });

  it('ends the run when swipes reach 0 after resolution', () => {
    const last = stateFrom('carry', boardOf(3), { swipesLeft: 1 });
    const result = applySwipe(last, 0, 0, 'right');
    expect(result.state.swipesLeft).toBe(0);
    expect(result.state.over).toBe(true);
    expect(applySwipe(result.state, 0, 1, 'right').valid).toBe(false);
  });

  it('keeps the run going when a pop refunds the last swipe', () => {
    const board = boardOf(3, [[3, 0, 5], [4, 0, 5]]);
    const result = applySwipe(stateFrom('carry', board, { swipesLeft: 1 }), 3, 0, 'down');
    expect(result.state.swipesLeft).toBe(1);
    expect(result.state.over).toBe(false);
  });
});
