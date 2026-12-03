import { describe, expect, it } from 'vitest';
import { applySwipe, isStuck, isWon, markHinted, previewSwipe, restart, starsFor, starsOf, startLevel, swipeCount, undo } from '../src/engine/game.ts';
import { gameOn, rowsOf } from './helpers.ts';

describe('swipes', () => {
  it('counts one swipe per legal swipe and records the board for undo', () => {
    const start = gameOn('4..7');
    const slid = applySwipe(start, 0, 0, 'right');
    expect(slid.outcome.kind).toBe('slide');
    expect(swipeCount(slid.state)).toBe(1);
    expect(rowsOf(slid.state.board)).toEqual(['..47']);
  });

  it('counts a slide that clears on contact as one swipe', () => {
    const slid = applySwipe(gameOn('4..6'), 0, 0, 'right');
    expect(slid.outcome).toMatchObject({ kind: 'clear', slid: true });
    expect(swipeCount(slid.state)).toBe(1);
    expect(isWon(slid.state)).toBe(true);
  });

  it('leaves state and count alone on a refusal', () => {
    const start = gameOn('78');
    const refused = applySwipe(start, 0, 0, 'right');
    expect(refused.outcome).toMatchObject({ kind: 'refused', reason: 'too-large', sum: 15 });
    expect(refused.state).toBe(start);
    expect(swipeCount(refused.state)).toBe(0);
  });

  it('previews without changing the state', () => {
    const start = gameOn('23');
    expect(previewSwipe(start, 0, 0, 'right')).toMatchObject({ kind: 'merge', sum: 5 });
    expect(rowsOf(start.board)).toEqual(['23']);
    expect(swipeCount(start)).toBe(0);
  });

  it('reports the stones a clear breaks', () => {
    const { outcome } = applySwipe(gameOn('#46'), 0, 1, 'right');
    expect(outcome).toMatchObject({ kind: 'clear', broken: [{ row: 0, col: 0 }] });
  });
});

describe('undo and restart', () => {
  const play = () => {
    let state = gameOn('235');
    for (const [row, col, dir] of [[0, 0, 'right'], [0, 1, 'right']] as const) state = applySwipe(state, row, col, dir).state;
    return state;
  };

  it('takes back one swipe and its count, down to the start', () => {
    const played = play();
    expect(swipeCount(played)).toBe(2);
    const once = undo(played);
    expect(swipeCount(once)).toBe(1);
    expect(rowsOf(once.board)).toEqual(['.55']);
    const twice = undo(once);
    expect(swipeCount(twice)).toBe(0);
    expect(rowsOf(twice.board)).toEqual(['235']);
    expect(undo(twice)).toBe(twice);
  });

  it('restarts from the first board with no swipes', () => {
    const fresh = restart(play());
    expect(swipeCount(fresh)).toBe(0);
    expect(rowsOf(fresh.board)).toEqual(['235']);
  });
});

describe('undo across every kind of swipe', () => {
  const swipes = {
    slide: [['4..7'], 0, 0, 'right'],
    merge: [['23'], 0, 0, 'right'],
    clear: [['46'], 0, 0, 'right'],
    'clear beside a stone and a frozen tile': [['#46a'], 0, 1, 'right'],
    'clear on contact after a slide': [['4..6', 'X.a.'], 0, 0, 'right'],
    doubling: [['D3'], 0, 0, 'right'],
    'doubling that clears with a 5': [['D5', '#.'], 0, 0, 'right'],
    'wild clear': [['*8c'], 0, 0, 'right'],
  } as const;

  it.each(Object.entries(swipes))('takes back a %s and its count', (_name, [rows, row, col, dir]) => {
    const start = gameOn(...rows);
    const played = applySwipe(start, row, col, dir);
    expect(played.outcome.kind).not.toBe('refused');
    expect(rowsOf(played.state.board)).not.toEqual(rows);
    const back = undo(played.state);
    expect(rowsOf(back.board)).toEqual(rows);
    expect(swipeCount(back)).toBe(0);
  });
});

describe('won and stuck', () => {
  it('is won when the board is empty', () => {
    const start = gameOn('46');
    expect(isWon(start)).toBe(false);
    expect(isWon(applySwipe(start, 0, 0, 'right').state)).toBe(true);
  });

  it('is not won while a digit tile or a frozen tile remains', () => {
    for (const symbol of ['3', 'c']) {
      expect(isWon(gameOn(`${symbol}.`)), symbol).toBe(false);
      expect(isWon(gameOn(`${symbol}#*D`)), symbol).toBe(false);
    }
  });

  it('is won when only walls are left', () => {
    expect(isWon(gameOn('X.', '.X'))).toBe(true);
    const cleared = applySwipe(gameOn('46X'), 0, 0, 'right').state;
    expect(rowsOf(cleared.board)).toEqual(['..X']);
    expect(isWon(cleared)).toBe(true);
  });

  it('is won with a stone, a wild tile or a doubling tile left behind', () => {
    for (const [rows, left] of [
      [['46', '..', '.#'], '#'],
      [['46', '..', '.*'], '*'],
      [['46', '..', '.D'], 'D'],
      [['46X#', '...*', '..D.'], '#*D'],
    ] as const) {
      const won = applySwipe(gameOn(...rows), 0, 0, 'right').state;
      expect(isWon(won), left).toBe(true);
      expect(isStuck(won), left).toBe(false);
      for (const piece of left) expect(rowsOf(won.board).join('')).toContain(piece);
    }
  });

  it('is not won with a frozen tile left, one that thawed included', () => {
    const cleared = applySwipe(gameOn('46', 'a.'), 0, 0, 'right').state;
    expect(rowsOf(cleared.board)).toEqual(['..', '1.']);
    expect(isWon(cleared)).toBe(false);
    expect(isStuck(cleared)).toBe(true);
  });

  it('is won by clearing a frozen tile once it thaws', () => {
    let state = gameOn('a46', '..9');
    for (const [row, col, dir] of [[0, 1, 'right'], [0, 0, 'right'], [0, 2, 'down']] as const) {
      expect(isWon(state)).toBe(false);
      state = applySwipe(state, row, col, dir).state;
    }
    expect(rowsOf(state.board)).toEqual(['...', '...']);
    expect(isWon(state)).toBe(true);
    expect(swipeCount(state)).toBe(3);
  });

  it('reports numbers that no swipes can clear', () => {
    expect(isStuck(gameOn('1#9'))).toBe(true);
    expect(isStuck(gameOn('5.#.5'))).toBe(true);
    expect(isStuck(gameOn('1.1'))).toBe(true);
    expect(isStuck(gameOn('D7'))).toBe(true);
    expect(isStuck(gameOn('a.1'))).toBe(true);
    expect(isStuck(gameOn('a9'))).toBe(true);
  });

  it('does not report numbers that can still be cleared, whatever else stays', () => {
    expect(isStuck(gameOn('4.6'))).toBe(false);
    expect(isStuck(gameOn('235'))).toBe(false);
    expect(isStuck(gameOn('46', '..', '.#'))).toBe(false);
    expect(isStuck(gameOn('*37'))).toBe(false);
    expect(isStuck(gameOn('D55'))).toBe(false);
  });

  it('does not report a won board, with only a wild tile or a stone on it', () => {
    expect(isStuck(gameOn('*.'))).toBe(false);
    expect(isStuck(gameOn('#D'))).toBe(false);
  });

  it('turns stuck after a swipe that ruins the board, and live again after undo', () => {
    const live = gameOn('14', '96');
    expect(isStuck(live)).toBe(false);
    const ruined = applySwipe(live, 0, 0, 'right').state;
    expect(isStuck(ruined)).toBe(true);
    expect(isStuck(undo(ruined))).toBe(false);
  });
});

describe('stars with a stone left', () => {
  it('scores a win that leaves a stone like any other: swipes against par', () => {
    const won = applySwipe(startLevel({ rows: ['46', '..', '.#'], par: 1 }), 0, 0, 'right').state;
    expect(isWon(won)).toBe(true);
    expect(swipeCount(won)).toBe(1);
    expect(starsOf(won)).toBe(3);
    expect(starsOf({ ...won, history: Array(4).fill(won.board) })).toBe(1);
  });
});

describe('stars', () => {
  it('gives 3 at par or under, 2 within par + 2 and 1 beyond', () => {
    expect([2, 3, 4, 5, 6, 7].map((swipes) => starsFor(swipes, 4))).toEqual([3, 3, 3, 2, 2, 1]);
    expect(starsFor(5, 4)).toBe(2);
    expect(starsFor(6, 4)).toBe(2);
    expect(starsFor(7, 4)).toBe(1);
    expect(starsFor(1, 4)).toBe(3);
  });
});

describe('stars with a hint', () => {
  it('caps a hinted solve at two stars at par, and leaves two and one alone', () => {
    expect(starsFor(4, 4, true)).toBe(2);
    expect(starsFor(3, 4, true)).toBe(2);
    expect(starsFor(6, 4, true)).toBe(2);
    expect(starsFor(7, 4, true)).toBe(1);
    expect(starsFor(4, 4, false)).toBe(3);
  });

  it('applies to the stars of a play whose hint was shown, over par too', () => {
    const solved = (hinted: boolean, extra: number) => {
      let state = startLevel({ rows: ['46'], par: 1 });
      if (hinted) state = markHinted(state);
      return starsOf({ ...state, history: Array(1 + extra).fill(state.board) });
    };
    expect(solved(false, 0)).toBe(3);
    expect(solved(true, 0)).toBe(2);
    expect(solved(true, 2)).toBe(2);
    expect(solved(true, 3)).toBe(1);
  });

  it('exempts a tutorial level: its free arrow leaves no mark and no cap', () => {
    const state = markHinted(startLevel({ rows: ['46'], par: 1, tutorial: true }));
    expect(state.hinted).toBe(false);
    expect(starsOf(applySwipe(state, 0, 0, 'right').state)).toBe(3);
  });

  it('keeps the mark through undo and swipes, and clears it on restart', () => {
    const hinted = markHinted(startLevel({ rows: ['235'], par: 2 }));
    const moved = applySwipe(hinted, 0, 0, 'right').state;
    expect(moved.hinted).toBe(true);
    expect(undo(moved).hinted).toBe(true);
    expect(restart(moved).hinted).toBe(false);
    expect(starsOf(applySwipe(applySwipe(restart(moved), 0, 0, 'right').state, 0, 1, 'right').state)).toBe(3);
  });
});

describe('starting a level', () => {
  it('parses the rows and starts at zero swipes', () => {
    const state = startLevel({ rows: ['4.6'], par: 2 });
    expect(rowsOf(state.board)).toEqual(['4.6']);
    expect(swipeCount(state)).toBe(0);
  });
});
