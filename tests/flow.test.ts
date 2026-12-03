import { describe, expect, it } from 'vitest';
import { cellAt, DIR_LIST, EMPTY, isDigit, tileCount } from '../src/engine/board.ts';
import { applyFlowSwipe, type FlowState, flowGoal, legalSwipes, roundToRecord, startFlow } from '../src/engine/flow.ts';
import { RULES } from '../src/engine/rules.ts';
import { applyOutcome } from '../src/engine/swipe.ts';
import { board, rowsOf } from './helpers.ts';

/** A run in progress on a board made from rows, with the stream at `rng`. */
const flowOn = (rows: string[], extra: Partial<FlowState> = {}): FlowState => ({
  board: board(...rows),
  round: 1,
  tens: 0,
  totalTens: 0,
  swipes: 0,
  rng: 7,
  over: false,
  ...extra,
});

/** Plays the first legal swipe until the run is lost or `limit` swipes are made; returns every step. */
function playOut(seed: number, limit: number) {
  const steps = [];
  let state = startFlow(seed);
  for (let i = 0; i < limit && !state.over; i++) {
    const swipe = legalSwipes(state.board)[(state.rng >>> 0) % legalSwipes(state.board).length];
    const step = applyFlowSwipe(state, swipe.row, swipe.col, swipe.dir);
    steps.push({ before: state, step });
    state = step.state;
  }
  return steps;
}

describe('a new run', () => {
  it('starts about half full of digit tiles on a 5 by 5 board, in round 1 with nothing made', () => {
    const state = startFlow(42);
    expect([state.board.rows, state.board.cols]).toEqual([RULES.flow.side, RULES.flow.side]);
    expect(tileCount(state.board)).toBe(RULES.flow.startTiles);
    expect(state.board.cells.every((cell) => cell === EMPTY || isDigit(cell))).toBe(true);
    expect([state.round, state.tens, state.totalTens, state.swipes, state.over]).toEqual([1, 0, 0, 0, false]);
    expect(legalSwipes(state.board).length).toBeGreaterThan(0);
  });

  it('is the same for the same seed and different for another', () => {
    expect(startFlow(42)).toEqual(startFlow(42));
    expect(startFlow(42).board).not.toEqual(startFlow(43).board);
  });
});

describe('the goal', () => {
  it('is 15 in round 1 and 5 more each round', () => {
    expect([1, 2, 3, 4].map(flowGoal)).toEqual([15, 20, 25, 30]);
  });
});

describe('a swipe in Flow', () => {
  it('drops one tile into an empty cell after a merge', () => {
    const before = flowOn(['12.', '...']);
    const { state, outcome, drop } = applyFlowSwipe(before, 0, 0, 'right');
    expect(outcome.kind).toBe('merge');
    expect(drop).not.toBeNull();
    expect(tileCount(state.board)).toBe(2);
    expect(cellAt(state.board, drop!.pos.row, drop!.pos.col)).toBe(drop!.digit);
    expect(cellAt(applyOutcome(before.board, outcome), drop!.pos.row, drop!.pos.col)).toBe(EMPTY);
    expect(state.swipes).toBe(1);
  });

  it('drops one tile after a slide', () => {
    const { state, outcome, drop } = applyFlowSwipe(flowOn(['4...', '....']), 0, 0, 'right');
    expect(outcome.kind).toBe('slide');
    expect(drop).not.toBeNull();
    expect(tileCount(state.board)).toBe(2);
  });

  it('drops one tile after a slide that merges on contact', () => {
    const { state, outcome, drop } = applyFlowSwipe(flowOn(['2..3', '....']), 0, 0, 'right');
    expect(outcome).toMatchObject({ kind: 'merge', slid: true });
    expect(drop).not.toBeNull();
    expect(tileCount(state.board)).toBe(2);
  });

  it('drops nothing after a ten and counts it', () => {
    const { state, outcome, drop, roundWon } = applyFlowSwipe(flowOn(['46.', '1..']), 0, 0, 'right');
    expect(outcome.kind).toBe('clear');
    expect(drop).toBeNull();
    expect(roundWon).toBe(false);
    expect(rowsOf(state.board)).toEqual(['...', '1..']);
    expect([state.tens, state.totalTens, state.swipes]).toEqual([1, 1, 1]);
  });

  it('refuses a larger sum, costing nothing and changing nothing', () => {
    const before = flowOn(['78.', '...'], { tens: 3, totalTens: 9, swipes: 5 });
    const step = applyFlowSwipe(before, 0, 0, 'right');
    expect(step.outcome).toMatchObject({ kind: 'refused', reason: 'too-large' });
    expect(step.state).toBe(before);
    expect(step.drop).toBeNull();
  });

  it('refuses a swipe off the edge and from an empty cell', () => {
    const before = flowOn(['5..', '...']);
    expect(applyFlowSwipe(before, 0, 0, 'left').state).toBe(before);
    expect(applyFlowSwipe(before, 1, 1, 'up').state).toBe(before);
  });

  it('refills a board a ten leaves bare', () => {
    const { state, drop } = applyFlowSwipe(flowOn(['55.', '...']), 0, 0, 'right');
    expect(drop).not.toBeNull();
    expect(tileCount(state.board)).toBe(1);
    expect(state.tens).toBe(1);
  });

  it('never drops on an occupied cell, and drops a digit from 1 to 9', () => {
    let drops = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (const { before, step } of playOut(seed, 150)) {
        if (!step.drop) continue;
        drops++;
        const { row, col } = step.drop.pos;
        expect(cellAt(applyOutcome(before.board, step.outcome), row, col)).toBe(EMPTY);
        expect(step.drop.digit).toBeGreaterThanOrEqual(RULES.digitMin);
        expect(step.drop.digit).toBeLessThanOrEqual(RULES.digitMax);
        expect(cellAt(step.state.board, row, col)).toBe(step.drop.digit);
      }
    }
    expect(drops).toBeGreaterThan(500);
  });

  it('drops after exactly the swipes that make no ten', () => {
    const dropless = (before: FlowState, step: ReturnType<typeof applyFlowSwipe>) =>
      step.outcome.kind === 'clear' && tileCount(applyOutcome(before.board, step.outcome)) > 0;
    for (const { before, step } of playOut(3, 150)) expect(step.drop === null).toBe(dropless(before, step));
    const bare = flowOn(['55.', '...']);
    const step = applyFlowSwipe(bare, 0, 0, 'right');
    expect(dropless(bare, step)).toBe(false);
    expect(step.drop).not.toBeNull();
  });

  it('gives the same run for the same seed and swipes, and another for another seed', () => {
    const run = (seed: number) => playOut(seed, 60).map(({ step }) => step.state);
    expect(run(11)).toEqual(run(11));
    expect(run(11)).not.toEqual(run(12));
  });

  it('drops higher digits in a later round', () => {
    const meanDrop = (round: number) => {
      let sum = 0;
      const runs = 3000;
      for (let seed = 1; seed <= runs; seed++) sum += applyFlowSwipe(flowOn(['5...'], { round, rng: seed }), 0, 0, 'right').drop!.digit;
      return sum / runs;
    };
    expect(meanDrop(12)).toBeGreaterThan(meanDrop(1) + 0.3);
  });
});

describe('rounds', () => {
  const goal = flowGoal(1);

  it('is won exactly at the goal, with the count reset and the total kept', () => {
    const almost = flowOn(['46.', '...'], { tens: goal - 2, totalTens: 40 });
    const first = applyFlowSwipe(almost, 0, 0, 'right');
    expect([first.roundWon, first.state.round, first.state.tens]).toEqual([false, 1, goal - 1]);

    const last = applyFlowSwipe(flowOn(['46.', '...'], { tens: goal - 1, totalTens: 40 }), 0, 0, 'right');
    expect(last.roundWon).toBe(true);
    expect([last.state.round, last.state.tens, last.state.totalTens, last.state.over]).toEqual([2, 0, 41, false]);
  });

  it('asks 5 more in the next round and continues on the same board', () => {
    const won = applyFlowSwipe(flowOn(['46.', '1..'], { tens: goal - 1 }), 0, 0, 'right').state;
    expect(rowsOf(won.board)).toEqual(['...', '1..']);
    const inRound2 = (tens: number) => applyFlowSwipe({ ...won, board: board('46.', '...'), tens }, 0, 0, 'right');
    expect(inRound2(flowGoal(2) - 2).roundWon).toBe(false);
    expect(inRound2(flowGoal(2) - 1).roundWon).toBe(true);
  });
});

describe('losing', () => {
  /** A slide that leaves one hole, which the drop then fills: lost or not by the drawn digit. */
  const finalSwipe = (seed: number) => applyFlowSwipe(flowOn(['98', '9.'], { rng: seed }), 0, 1, 'down');

  it('is called when the board is full and no tiles can merge or clear, and not on a full board where a merge or a ten exists', () => {
    const lost: number[] = [];
    const open: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const { state, drop } = finalSwipe(seed);
      expect(tileCount(state.board)).toBe(4);
      expect(drop).not.toBeNull();
      expect(state.over).toBe(legalSwipes(state.board).length === 0);
      expect(state.board.cells.includes(EMPTY)).toBe(false);
      (state.over ? lost : open).push(seed);
    }
    expect(lost.length).toBeGreaterThan(0);
    expect(open.length).toBeGreaterThan(0);
  });

  it('refuses every swipe once the run is lost', () => {
    const seed = Array.from({ length: 200 }, (_, i) => i + 1).find((s) => finalSwipe(s).state.over)!;
    const lost = finalSwipe(seed).state;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        for (const dir of DIR_LIST) {
          const step = applyFlowSwipe(lost, row, col, dir);
          expect(step.outcome.kind).toBe('refused');
          expect(step.state).toBe(lost);
          expect(step.drop).toBeNull();
        }
      }
    }
  });

  it('refuses swipes on a lost run even where a swipe would otherwise be legal', () => {
    const lost = flowOn(['12'], { over: true });
    expect(applyFlowSwipe(lost, 0, 0, 'right').state).toBe(lost);
  });
});

describe('the round to record', () => {
  it('is the new round of a round won, the round a run was lost in, and none for an ordinary swipe', () => {
    const won = applyFlowSwipe(flowOn(['46.', '...'], { tens: flowGoal(1) - 1 }), 0, 0, 'right');
    expect(roundToRecord(won)).toBe(2);
    const lostStep = Array.from({ length: 200 }, (_, i) => applyFlowSwipe(flowOn(['98', '9.'], { round: 3, rng: i + 1 }), 0, 1, 'down')).find((s) => s.state.over)!;
    expect(roundToRecord(lostStep)).toBe(3);
    expect(roundToRecord(applyFlowSwipe(flowOn(['12.', '...']), 0, 0, 'right'))).toBeNull();
    expect(roundToRecord(applyFlowSwipe(flowOn(['46.', '...']), 0, 0, 'right'))).toBeNull();
  });
});
