import { describe, expect, it } from 'vitest';
import { type Board, DIRS, EMPTY, type Pos } from '../src/engine/board.ts';
import { applyTap, canTap, type CascadeState, groupAt, hasMove, type Phase, startCascade } from '../src/engine/cascade.ts';
import { createRng } from '../src/engine/rng.ts';
import { RULES } from '../src/engine/rules.ts';

const CASCADE = RULES.cascade;

/** A board from rows of numbers, 0 for empty. */
const boardOf = (rows: number[][]): Board => ({ rows: rows.length, cols: rows[0].length, cells: rows.flat() });

/** A run in progress on a board made from rows, with the stream at `rng`. */
const runOn = (rows: number[][], extra: Partial<CascadeState> = {}): CascadeState => ({
  board: boardOf(rows),
  score: 0,
  taps: 0,
  tens: 0,
  highest: 0,
  longest: 0,
  rng: 7,
  over: false,
  ...extra,
});

const at = (board: Board, row: number, col: number): number => board.cells[row * board.cols + col];

const rowsOf = (board: Board): number[][] => Array.from({ length: board.rows }, (_, row) => board.cells.slice(row * board.cols, (row + 1) * board.cols));

const kinds = (phases: readonly Phase[]) => phases.map((phase) => phase.kind);

/** Every tile that has an equal neighbour, by a plain scan, to check the engine against. */
function hasEqualNeighbour(board: Board): boolean {
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      const value = at(board, row, col);
      if (value === EMPTY) continue;
      for (const { dr, dc } of Object.values(DIRS)) {
        const [r, c] = [row + dr, col + dc];
        if (r >= 0 && c >= 0 && r < board.rows && c < board.cols && at(board, r, c) === value) return true;
      }
    }
  }
  return false;
}

const tappable = (board: Board): Pos[] =>
  board.cells.flatMap((_, i) => {
    const pos = { row: Math.floor(i / board.cols), col: i % board.cols };
    return canTap(board, pos) ? [pos] : [];
  });

/** A seeded random player: taps a random tappable tile until the run is over or `limit` taps are made. */
function playRandom(seed: number, limit: number) {
  const rng = createRng(seed * 31 + 1);
  const steps = [];
  let state = startCascade(seed);
  for (let i = 0; i < limit && !state.over; i++) {
    const step = applyTap(state, rng.pick(tappable(state.board)));
    steps.push({ before: state, step });
    state = step.state;
  }
  return steps;
}

describe('groups', () => {
  it('join tiles of one number edge to edge, never diagonally', () => {
    const board = boardOf([
      [1, 2, 3],
      [2, 1, 3],
      [4, 5, 6],
    ]);
    expect(groupAt(board, { row: 0, col: 0 })).toEqual([{ row: 0, col: 0 }]);
    expect(groupAt(board, { row: 1, col: 1 })).toEqual([{ row: 1, col: 1 }]);
    expect(groupAt(board, { row: 0, col: 2 })).toEqual([
      { row: 0, col: 2 },
      { row: 1, col: 2 },
    ]);
  });

  it('follow a bend and hold every touching tile, whichever tile is asked', () => {
    const board = boardOf([
      [2, 2, 3],
      [5, 2, 2],
      [4, 5, 2],
    ]);
    const key = (group: Pos[]) => group.map((p) => `${p.row},${p.col}`).sort();
    const expected = ['0,0', '0,1', '1,1', '1,2', '2,2'];
    expect(key(groupAt(board, { row: 0, col: 0 }))).toEqual(expected);
    expect(key(groupAt(board, { row: 2, col: 2 }))).toEqual(expected);
  });

  it('are empty for a cell off the board or empty', () => {
    const board = boardOf([[1, 0]]);
    expect(groupAt(board, { row: 0, col: 1 })).toEqual([]);
    expect(groupAt(board, { row: 3, col: 0 })).toEqual([]);
  });
});

describe('a new run', () => {
  it('starts on a full board of small numbers with no group that would merge by itself and a move to make', () => {
    for (let seed = 0; seed < 50; seed++) {
      const state = startCascade(seed);
      expect([state.board.rows, state.board.cols]).toEqual([CASCADE.rows, CASCADE.cols]);
      expect(state.board.cells.every((cell) => cell >= 1 && cell <= CASCADE.ceilMin)).toBe(true);
      expect(state.board.cells.every((_, i) => groupAt(state.board, { row: Math.floor(i / state.board.cols), col: i % state.board.cols }).length < CASCADE.chainGroupMin)).toBe(true);
      expect([state.score, state.taps, state.tens, state.highest, state.longest, state.over]).toEqual([0, 0, 0, 0, 0, false]);
      expect(hasMove(state.board)).toBe(true);
    }
  });
});

describe('a tap', () => {
  it('merges the whole group into the tapped cell as the next number', () => {
    const state = runOn([
      [3, 3, 4],
      [3, 1, 2],
      [5, 6, 7],
    ]);
    const step = applyTap(state, { row: 1, col: 0 });
    expect(step.refused).toBe(false);
    const first = step.phases[0];
    expect(first.kind).toBe('merge');
    if (first.kind !== 'merge') return;
    expect([first.link, first.auto]).toEqual([1, false]);
    expect(first.merges).toHaveLength(1);
    expect(first.merges[0].to).toEqual({ row: 1, col: 0 });
    expect(first.merges[0].value).toBe(4);
    expect(first.merges[0].cells).toHaveLength(3);
    expect(rowsOf(first.board)).toEqual([
      [0, 0, 4],
      [4, 1, 2],
      [5, 6, 7],
    ]);
    expect(step.state.taps).toBe(1);
    expect(step.state.highest).toBeGreaterThanOrEqual(4);
  });

  it('refuses a tile with no equal neighbour, and an empty cell, and changes nothing', () => {
    const state = runOn([
      [3, 3, 4],
      [3, 1, 2],
      [5, 6, 7],
    ]);
    for (const pos of [{ row: 1, col: 1 }, { row: 2, col: 2 }, { row: 9, col: 9 }]) {
      const step = applyTap(state, pos);
      expect(step.refused).toBe(true);
      expect(step.state).toBe(state);
      expect(step.phases).toEqual([]);
      expect([step.links, step.gained]).toEqual([0, 0]);
    }
  });

  it('refuses every tap once the run is over', () => {
    const state = runOn(
      [
        [3, 3],
        [1, 2],
      ],
      { over: true },
    );
    expect(applyTap(state, { row: 0, col: 0 }).refused).toBe(true);
  });
});

describe('the settling', () => {
  it('drops the tiles above a gap, keeps each column in order and fills the top with new tiles', () => {
    const state = runOn([
      [5, 6, 7],
      [8, 9, 1],
      [2, 2, 4],
    ]);
    const step = applyTap(state, { row: 2, col: 0 });
    expect(kinds(step.phases).slice(0, 3)).toEqual(['merge', 'fall', 'fill']);
    const [, fall, fill] = step.phases;
    if (fall.kind !== 'fall' || fill.kind !== 'fill') throw new Error('phases');
    expect(rowsOf(fall.board)).toEqual([
      [5, 0, 7],
      [8, 6, 1],
      [3, 9, 4],
    ]);
    expect(fall.moves).toContainEqual({ from: { row: 1, col: 1 }, to: { row: 2, col: 1 } });
    expect(fall.moves).toContainEqual({ from: { row: 0, col: 1 }, to: { row: 1, col: 1 } });
    expect(fill.tiles).toEqual([{ pos: { row: 0, col: 1 }, value: at(fill.board, 0, 1), fromRow: -1 }]);
    expect(fill.board.cells.every((cell) => cell >= 1)).toBe(true);
    expect(step.state.board.cells.every((cell) => cell >= 1)).toBe(true);
  });

  it('merges a group of three that a fall made, by itself, in its lowest and leftmost cell', () => {
    const state = runOn([
      [6, 7, 8],
      [5, 9, 4],
      [4, 3, 3],
    ]);
    const step = applyTap(state, { row: 2, col: 1 });
    const autos = step.phases.filter((phase) => phase.kind === 'merge' && phase.auto);
    expect(autos.length).toBeGreaterThanOrEqual(1);
    const auto = autos[0];
    if (auto.kind !== 'merge') throw new Error('phase');
    expect(auto.link).toBe(2);
    expect(auto.merges[0].to).toEqual({ row: 2, col: 0 });
    expect(auto.merges[0].cells).toHaveLength(3);
    expect(auto.merges[0].value).toBe(5);
    expect(step.links).toBeGreaterThanOrEqual(2);
  });

  it('leaves a pair that a fall made as it is', () => {
    const state = runOn([
      [6, 7, 8],
      [5, 9, 4],
      [1, 3, 3],
    ]);
    const step = applyTap(state, { row: 2, col: 1 });
    expect(step.links).toBe(1);
    expect(kinds(step.phases)).toEqual(['merge', 'fall', 'fill']);
    expect([at(step.state.board, 2, 1), at(step.state.board, 2, 2)]).toEqual([4, 4]);
  });

  it('scores each merge as the number made times the tiles merged times its link, and counts the chain', () => {
    const state = runOn([
      [6, 7, 8],
      [5, 9, 4],
      [4, 3, 3],
    ]);
    const step = applyTap(state, { row: 2, col: 1 });
    const merges = step.phases.flatMap((phase) => (phase.kind === 'merge' ? phase.merges.map((merge) => ({ merge, link: phase.link })) : []));
    expect(merges[0].merge.gained).toBe(4 * 2 * 1);
    expect(merges[1].merge.gained).toBe(5 * 3 * 2);
    for (const { merge, link } of merges) expect(merge.gained).toBe(merge.value * merge.cells.length * link);
    const bursts = step.phases.filter((phase) => phase.kind === 'burst').length;
    expect(step.gained).toBe(merges.reduce((sum, { merge }) => sum + merge.gained, 0) + bursts * CASCADE.burstBonus);
    expect(step.state.score).toBe(step.gained);
    expect(step.state.longest).toBe(step.links);
    const links = step.phases.flatMap((phase) => (phase.kind === 'merge' ? [phase.link] : []));
    expect(links).toEqual(links.map((_, i) => i + 1));
  });
});

describe('a ten', () => {
  it('made by a tap bursts its row, scores the bonus and counts', () => {
    const state = runOn([
      [1, 2, 3],
      [4, 5, 6],
      [9, 9, 7],
    ]);
    const step = applyTap(state, { row: 2, col: 0 });
    expect(kinds(step.phases).slice(0, 2)).toEqual(['merge', 'burst']);
    const [merge, burst] = step.phases;
    if (merge.kind !== 'merge' || burst.kind !== 'burst') throw new Error('phases');
    expect(at(merge.board, 2, 0)).toBe(RULES.target);
    expect(burst.row).toBe(2);
    expect(rowsOf(burst.board)[2]).toEqual([0, 0, 0]);
    expect(rowsOf(burst.board).slice(0, 2)).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(burst.gained).toBe(CASCADE.burstBonus);
    expect(step.state.tens).toBe(1);
    expect(step.state.highest).toBe(RULES.target);
    expect(step.gained).toBeGreaterThanOrEqual(RULES.target * 2 + CASCADE.burstBonus);
    expect(step.state.board.cells.every((cell) => cell >= 1 && cell < RULES.target)).toBe(true);
  });

  it('made in a chain bursts its row too', () => {
    const state = runOn([
      [1, 2, 3],
      [5, 6, 9],
      [9, 8, 8],
    ]);
    const step = applyTap(state, { row: 2, col: 1 });
    const burst = step.phases.find((phase) => phase.kind === 'burst');
    expect(burst).toBeDefined();
    if (burst?.kind !== 'burst') return;
    expect(burst.link).toBe(2);
    expect(burst.row).toBe(2);
    expect(step.state.tens).toBeGreaterThanOrEqual(1);
    expect(step.links).toBeGreaterThanOrEqual(2);
  });
});

describe('the end of a run', () => {
  it('has no tile with an equal neighbour exactly when it is over', () => {
    expect(
      hasMove(
        boardOf([
          [1, 2, 1],
          [2, 1, 2],
          [1, 2, 1],
        ]),
      ),
    ).toBe(false);
    expect(
      hasMove(
        boardOf([
          [1, 2, 1],
          [2, 1, 2],
          [1, 2, 2],
        ]),
      ),
    ).toBe(true);
    for (let seed = 0; seed < 25; seed++) {
      for (const { step } of playRandom(seed, 400)) {
        expect(step.state.over).toBe(!hasEqualNeighbour(step.state.board));
      }
    }
  });

  it('is over for a tap that leaves no equal neighbour', () => {
    const state = runOn([
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 8],
    ]);
    const step = applyTap(state, { row: 2, col: 1 });
    expect(step.state.over).toBe(!hasEqualNeighbour(step.state.board));
  });

  it('is reached by random play within a few hundred taps', () => {
    for (let seed = 0; seed < 25; seed++) {
      const steps = playRandom(seed, 3000);
      expect(steps[steps.length - 1].step.state.over).toBe(true);
    }
  });
});

describe('seeded runs', () => {
  it('always end each settling within the cap on a full board with nothing left to merge by itself', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const { before, step } of playRandom(seed, 400)) {
        expect(step.refused).toBe(false);
        expect(step.links).toBeGreaterThanOrEqual(1);
        expect(step.links).toBeLessThanOrEqual(CASCADE.maxRounds);
        const { board } = step.state;
        expect(board.cells.every((cell) => cell >= 1 && cell < RULES.target)).toBe(true);
        for (let i = 0; i < board.cells.length; i++) {
          expect(groupAt(board, { row: Math.floor(i / board.cols), col: i % board.cols }).length).toBeLessThan(CASCADE.chainGroupMin);
        }
        expect(step.state.taps).toBe(before.taps + 1);
        expect(step.state.score).toBe(before.score + step.gained);
        expect(step.state.highest).toBeGreaterThanOrEqual(before.highest);
      }
    }
  });

  it('give the same run for the same seed and taps, and another for another seed', () => {
    expect(playRandom(11, 60)).toEqual(playRandom(11, 60));
    expect(startCascade(11)).toEqual(startCascade(11));
    expect(startCascade(11).board).not.toEqual(startCascade(12).board);
  });
});
