import { describe, expect, it } from 'vitest';
import { isDigit, type Pos } from '../src/engine/board.ts';
import {
  applyLinkPath,
  canExtend,
  extension,
  givesMove,
  hasTen,
  isTen,
  linkGoal,
  type LinkState,
  pathSum,
  posesOf,
  searchTens,
  startLink,
  tenScore,
  touches,
} from '../src/engine/link.ts';
import { RULES } from '../src/engine/rules.ts';
import { linkRulesText } from '../src/text.ts';
import { board } from './helpers.ts';

const LINK = RULES.link;

/** A later round, whose goal is out of reach of one ten. */
const LATER = { round: 3 } as const;

const at = (row: number, col: number): Pos => ({ row, col });

/** A run in progress on a board made from rows. */
const linkOn = (rows: string[], extra: Partial<LinkState> = {}): LinkState => ({
  board: board(...rows),
  round: 1,
  points: 0,
  moves: LINK.movesPerRound,
  score: 0,
  longest: 0,
  rng: 7,
  over: false,
  ...extra,
});

/** Plays the longest ten on the board until the run ends or `limit` moves are made; returns every step. */
function playOut(seed: number, limit: number) {
  const steps = [];
  let state = startLink(seed);
  for (let i = 0; i < limit && !state.over; i++) {
    let best: readonly number[] = [];
    searchTens(state.board, (path) => {
      if (path.length > best.length) best = path.slice();
    });
    const step = applyLinkPath(state, posesOf(state.board, best));
    steps.push({ before: state, step });
    state = step.state;
  }
  return steps;
}

describe('what makes a ten', () => {
  const grid = board('123', '456', '789');

  it('is two or more touching cells that add up to ten', () => {
    expect(isTen(grid, [at(0, 2), at(0, 1), at(0, 0), at(1, 0)])).toBe(true); // 3 + 2 + 1 + 4
    expect(isTen(grid, [at(0, 0), at(0, 1), at(0, 2), at(1, 0)])).toBe(false); // 3 and 4 do not touch
    expect(isTen(grid, [at(0, 2), at(1, 1)])).toBe(false); // 3 + 5
    expect(isTen(grid, [at(0, 0), at(1, 1), at(0, 1), at(0, 2)])).toBe(false); // 1 + 5 + 2 + 3
    expect(isTen(grid, [at(0, 2), at(1, 2), at(0, 1)])).toBe(false); // 3 + 6 + 2 is over
    expect(isTen(grid, [at(0, 0), at(0, 1), at(1, 0)])).toBe(false); // 1 + 2 + 4 is under
  });

  it('counts a diagonal as touching', () => {
    expect(isTen(grid, [at(0, 0), at(1, 1), at(1, 0)])).toBe(true); // 1 + 5 + 4, the first step diagonal
    expect(isTen(grid, [at(0, 0), at(2, 2)])).toBe(false); // 1 + 9 do not touch
    expect(touches(at(2, 2), at(3, 3))).toBe(true);
    expect(touches(at(2, 2), at(2, 4))).toBe(false);
    expect(touches(at(2, 2), at(2, 2))).toBe(false);
  });

  it('is not a ten with a cell used twice, a single cell, no cells or a cell off the board', () => {
    expect(isTen(board('55'), [at(0, 0), at(0, 1), at(0, 0)])).toBe(false);
    expect(isTen(board('19'), [at(0, 0)])).toBe(false);
    expect(isTen(board('19'), [])).toBe(false);
    expect(isTen(board('19'), [at(0, 0), at(0, 2)])).toBe(false);
    expect(isTen(board('19'), [at(0, 0), at(0, 1)])).toBe(true);
  });

  it('adds up the digits of a path', () => {
    expect(pathSum(grid, [at(0, 0), at(2, 2)])).toBe(10);
    expect(pathSum(grid, [])).toBe(0);
  });
});

describe('extending a path', () => {
  const grid = board('123', '456', '789');

  it('takes a touching cell not in the path while the sum stays within ten', () => {
    expect(extension(grid, [], at(2, 2))).toBe('ok');
    expect(extension(grid, [at(0, 0)], at(1, 1))).toBe('ok'); // 1 + 5
    expect(canExtend(grid, [at(0, 0), at(1, 1)], at(1, 2))).toBe(false); // 1 + 5 + 6
    expect(extension(grid, [at(0, 0), at(1, 1)], at(1, 2))).toBe('too-large');
    expect(extension(grid, [at(0, 0), at(1, 1)], at(0, 0))).toBe('not-next');
    expect(extension(grid, [at(0, 0)], at(2, 2))).toBe('not-next');
    expect(extension(grid, [at(0, 0)], at(0, 3))).toBe('not-next');
  });
});

describe('searching for tens', () => {
  it('finds every ten, honours the tile limit and stops when asked', () => {
    const grid = board('19', '55');
    const found: number[][] = [];
    searchTens(grid, (path) => void found.push(path.slice()), 2);
    // 1+9 and 5+5 (the 5s touch), each from both ends.
    expect(found.filter((path) => path.length === 2)).toHaveLength(found.length);
    expect(found.map((path) => [...path].sort().join())).toContain('0,1');
    expect(found.map((path) => [...path].sort().join())).toContain('2,3');
    let calls = 0;
    searchTens(grid, () => ++calls === 2);
    expect(calls).toBe(2);
    expect(hasTen(board('11', '11'))).toBe(false);
    expect(hasTen(board('37', '11'))).toBe(true);
  });
});

describe('a move', () => {
  it('clears the tiles, drops the ones above straight down and fills the top of each column from the stream', () => {
    const state = linkOn(['34', '56', '19', '28']);
    const step = applyLinkPath(state, [at(2, 0), at(2, 1)]);
    expect(step.played).toBe(true);
    const { cells, rows, cols } = step.state.board;
    expect([rows, cols]).toEqual([4, 2]);
    expect(cells.slice(2)).toEqual([3, 4, 5, 6, 2, 8]);
    expect(cells.every(isDigit)).toBe(true);
    expect(step.cleared).toEqual([at(2, 0), at(2, 1)]);
    expect(step.falls).toEqual([
      { from: at(1, 0), to: at(2, 0) },
      { from: at(0, 0), to: at(1, 0) },
      { from: at(1, 1), to: at(2, 1) },
      { from: at(0, 1), to: at(1, 1) },
    ]);
    expect(step.fresh.map(({ pos, rows: up }) => [pos, up])).toEqual([[at(0, 0), 1], [at(0, 1), 1]]);
    expect(step.fresh.map(({ digit }) => digit)).toEqual([cells[0], cells[1]]);
  });

  it('leaves the tiles below the cleared ones where they are', () => {
    const step = applyLinkPath(linkOn(['19', '55', '11']), [at(0, 0), at(0, 1)]);
    expect(step.state.board.cells.slice(2)).toEqual([5, 5, 1, 1]);
    expect(step.falls).toEqual([]);
    expect(step.fresh).toHaveLength(2);
  });

  it('changes nothing, and costs no move, for a path that is not a ten', () => {
    const state = linkOn(['19', '55']);
    for (const path of [[at(0, 0)], [at(0, 0), at(1, 0)], [at(0, 0), at(1, 1), at(0, 1)], [at(0, 0), at(0, 0)], []]) {
      const step = applyLinkPath(state, path);
      expect(step.state).toBe(state);
      expect(step.played).toBe(false);
      expect(step.cleared).toEqual([]);
    }
  });

  it('scores a ten by its length, steeply', () => {
    expect([2, 3, 4, 5, 6].map(tenScore)).toEqual([10, 40, 90, 160, 250]);
    const step = applyLinkPath(linkOn(['1234'], LATER), [at(0, 0), at(0, 1), at(0, 2), at(0, 3)]);
    expect(step.gained).toBe(90);
    expect([step.state.points, step.state.score, step.state.longest]).toEqual([90, 90, 4]);
  });

  it('gives a move back from a ten of five tiles or more, and only then', () => {
    const long = applyLinkPath(linkOn(['11116'], LATER), [at(0, 0), at(0, 1), at(0, 2), at(0, 3), at(0, 4)]);
    expect([long.moveBack, long.state.moves]).toEqual([true, LINK.movesPerRound]);
    const short = applyLinkPath(linkOn(['1234'], LATER), [at(0, 0), at(0, 1), at(0, 2), at(0, 3)]);
    expect([short.moveBack, short.state.moves]).toEqual([false, LINK.movesPerRound - 1]);
    expect([givesMove(LINK.bonusMoveAt - 1), givesMove(LINK.bonusMoveAt)]).toEqual([false, true]);
  });

  it('keeps the longest ten made', () => {
    const state = linkOn(['19'], { longest: 6 });
    expect(applyLinkPath(state, [at(0, 0), at(0, 1)]).state.longest).toBe(6);
  });
});

describe('rounds', () => {
  it('starts the next round at once, with all its moves and no points, when the goal is reached; the score carries on', () => {
    const state = linkOn(['19'], { points: linkGoal(1) - 10, moves: 3, score: 500 });
    const step = applyLinkPath(state, [at(0, 0), at(0, 1)]);
    expect(step.roundWon).toBe(true);
    expect(step.state).toMatchObject({ round: 2, points: 0, moves: LINK.movesPerRound, score: 510, over: false });
  });

  it('asks more of each round', () => {
    expect(linkGoal(2)).toBeGreaterThan(linkGoal(1));
    expect(linkGoal(3) - linkGoal(2)).toBe(LINK.goalStep);
  });

  it('wins the round with its last move rather than losing the run', () => {
    const state = linkOn(['19'], { points: linkGoal(1) - 10, moves: 1 });
    const step = applyLinkPath(state, [at(0, 0), at(0, 1)]);
    expect([step.roundWon, step.state.over, step.state.round]).toEqual([true, false, 2]);
  });

  it('ends the run when the moves run out short of the goal, and then takes no path', () => {
    const state = linkOn(['19'], { moves: 1 });
    const step = applyLinkPath(state, [at(0, 0), at(0, 1)]);
    expect([step.state.over, step.state.moves, step.state.round]).toEqual([true, 0, 1]);
    const after = applyLinkPath(step.state, [at(0, 0), at(0, 1)]);
    expect(after.played).toBe(false);
    expect(after.state).toBe(step.state);
  });

  it('does not end the run on a move that is given back', () => {
    const step = applyLinkPath(linkOn(['11116'], { ...LATER, moves: 1 }), [at(0, 0), at(0, 1), at(0, 2), at(0, 3), at(0, 4)]);
    expect([step.state.over, step.state.moves]).toEqual([false, 1]);
  });
});

describe('a dead board', () => {
  it('is drawn again from the stream until a ten exists, at no cost of a move', () => {
    // A board of two tiles refills with two random digits, which rarely make a ten.
    let found = 0;
    for (let rng = 0; rng < 200 && found === 0; rng++) {
      const state = linkOn(['19'], { rng });
      const step = applyLinkPath(state, [at(0, 0), at(0, 1)]);
      if (!step.reshuffled) continue;
      found++;
      expect(step.state.board.cells).toHaveLength(LINK.rows * LINK.cols);
      expect(step.state.board.cells.every(isDigit)).toBe(true);
      expect(hasTen(step.state.board)).toBe(true);
      expect(step.state.moves).toBe(state.moves - 1);
    }
    expect(found).toBe(1);
  });
});

describe('a new run', () => {
  it('starts on a full board of digits with a ten on it, in round 1 with all its moves', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const state = startLink(seed);
      expect([state.board.rows, state.board.cols]).toEqual([LINK.rows, LINK.cols]);
      expect(state.board.cells).toHaveLength(LINK.rows * LINK.cols);
      expect(state.board.cells.every(isDigit)).toBe(true);
      expect(hasTen(state.board)).toBe(true);
      expect([state.round, state.points, state.moves, state.score, state.longest, state.over]).toEqual([1, 0, LINK.movesPerRound, 0, 0, false]);
    }
  });

  it('is the same for the same seed and different for another', () => {
    expect(startLink(5)).toEqual(startLink(5));
    expect(startLink(5).board).not.toEqual(startLink(6).board);
  });
});

describe('a played run', () => {
  it('is the same for the same seed and paths', () => {
    expect(playOut(11, 60)).toEqual(playOut(11, 60));
  });

  it('keeps the board full of digits with a ten on it, and moves and points in range, until it ends', () => {
    for (const seed of [1, 2, 3]) {
      const steps = playOut(seed, 400);
      expect(steps.length).toBeGreaterThan(10);
      for (const { step } of steps) {
        expect(step.played).toBe(true);
        expect(step.state.board.cells.every(isDigit)).toBe(true);
        expect(step.state.moves).toBeGreaterThanOrEqual(0);
        expect(step.state.points).toBeLessThan(linkGoal(step.state.round));
        if (!step.state.over) expect(hasTen(step.state.board)).toBe(true);
      }
      expect(steps[steps.length - 1].step.state.over).toBe(true);
    }
  });
});

describe('the rules line', () => {
  it('fits in 130 characters', () => {
    expect(linkRulesText().length).toBeLessThanOrEqual(130);
  });
});
