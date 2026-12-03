/**
 * Flow: a board of digit tiles that fills up while you make tens. A swipe that
 * makes no ten drops a new tile; the run is lost when no swipe is legal. Pure:
 * a seed and a list of swipes always give the same run.
 */
import { type Board, DIR_LIST, type Dir, EMPTY, isDigit, type Pos, tileCount } from './board.ts';
import { step } from './rng.ts';
import { RULES } from './rules.ts';
import { applyOutcome, type Outcome, outcomeOf } from './swipe.ts';

const FLOW = RULES.flow;

export interface FlowState {
  readonly board: Board;
  /** The round in play, from 1. */
  readonly round: number;
  /** Tens made in this round. */
  readonly tens: number;
  readonly totalTens: number;
  readonly swipes: number;
  /** The random stream's state; the next drop reads it. */
  readonly rng: number;
  /** No swipe is legal: the run is lost. */
  readonly over: boolean;
}

export interface FlowStep {
  readonly state: FlowState;
  readonly outcome: Outcome;
  /** The tile dropped after the swipe, if one was. */
  readonly drop: { readonly pos: Pos; readonly digit: number } | null;
  /** This swipe made the last ten of its round. */
  readonly roundWon: boolean;
}

export interface LegalSwipe {
  readonly row: number;
  readonly col: number;
  readonly dir: Dir;
  readonly outcome: Outcome;
}

/** Tens that win a round. */
export const flowGoal = (round: number): number => FLOW.firstGoal + (round - 1) * FLOW.goalStep;

/** The round to record as reached after a step: the new round of a round won, the round a lost run ended in, else null. */
export const roundToRecord = (step: FlowStep): number | null => (step.roundWon || step.state.over ? step.state.round : null);

/** Every swipe that changes the board. */
export function legalSwipes(board: Board): LegalSwipe[] {
  const found: LegalSwipe[] = [];
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col < board.cols; col++) {
      for (const dir of DIR_LIST) {
        const outcome = outcomeOf(board, row, col, dir);
        if (outcome.kind !== 'refused') found.push({ row, col, dir, outcome });
      }
    }
  }
  return found;
}

/** A stream of floats over a state, read off as it goes. */
function stream(state: number) {
  let current = state;
  return {
    next(): number {
      const drawn = step(current);
      current = drawn.state;
      return drawn.value;
    },
    get state(): number {
      return current;
    },
  };
}

type Stream = ReturnType<typeof stream>;

/** A digit drawn by the round's weights. */
function weightedDigit(roll: Stream, round: number): number {
  const digits = Array.from({ length: RULES.digitMax - RULES.digitMin + 1 }, (_, i) => RULES.digitMin + i);
  const weights = digits.map((digit) => Math.max(FLOW.minWeight, 1 + FLOW.digitLean * (round - 1) * (digit - 5)));
  let at = roll.next() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [i, digit] of digits.entries()) {
    at -= weights[i];
    if (at < 0) return digit;
  }
  return RULES.digitMax;
}

/** With the round's steering chance the partner of a random tile on the board, otherwise a digit drawn by the round's weights. */
function dropDigit(board: Board, round: number, roll: Stream): number {
  const steer = Math.max(FLOW.steerMin, FLOW.steerFirst - FLOW.steerStep * (round - 1));
  const tiles = board.cells.filter(isDigit);
  if (tiles.length > 0 && roll.next() < steer) return RULES.target - tiles[Math.floor(roll.next() * tiles.length)];
  return weightedDigit(roll, round);
}

/** Puts a tile in an empty cell chosen at random; null when the board is full. */
function dropTile(board: Board, round: number, roll: Stream): { board: Board; drop: { pos: Pos; digit: number } } | null {
  const empty = board.cells.flatMap((cell, i) => (cell === EMPTY ? [i] : []));
  if (empty.length === 0) return null;
  const at = empty[Math.floor(roll.next() * empty.length)];
  const digit = dropDigit(board, round, roll);
  const cells = board.cells.slice();
  cells[at] = digit;
  return { board: { ...board, cells }, drop: { pos: { row: Math.floor(at / board.cols), col: at % board.cols }, digit } };
}

/** A new run on a board about half full, drawn from `seed`. */
export function startFlow(seed: number): FlowState {
  const roll = stream(seed | 0);
  const side = FLOW.side;
  const spots = Array.from({ length: side * side }, (_, i) => i);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(roll.next() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  const cells = Array.from({ length: side * side }, () => EMPTY);
  for (const spot of spots.slice(0, FLOW.startTiles)) cells[spot] = weightedDigit(roll, 1);
  return { board: { rows: side, cols: side, cells }, round: 1, tens: 0, totalTens: 0, swipes: 0, rng: roll.state, over: false };
}

/**
 * Applies a swipe by the level rules. A refusal, and any swipe on a lost run,
 * returns the same state. A swipe that makes no ten drops a tile; a ten counts
 * toward the round's goal and drops nothing, except on a board it leaves bare.
 */
export function applyFlowSwipe(state: FlowState, row: number, col: number, dir: Dir): FlowStep {
  const outcome: Outcome = state.over ? { kind: 'refused', reason: 'no-tile' } : outcomeOf(state.board, row, col, dir);
  if (outcome.kind === 'refused') return { state, outcome, drop: null, roundWon: false };
  const made = outcome.kind === 'clear';
  const tens = state.tens + (made ? 1 : 0);
  const roundWon = made && tens >= flowGoal(state.round);
  const round = roundWon ? state.round + 1 : state.round;
  let board = applyOutcome(state.board, outcome);
  let drop: FlowStep['drop'] = null;
  const roll = stream(state.rng);
  if (!made || tileCount(board) === 0) {
    const dropped = dropTile(board, round, roll);
    if (dropped) ({ board, drop } = dropped);
  }
  return {
    state: {
      board,
      round,
      tens: roundWon ? 0 : tens,
      totalTens: state.totalTens + (made ? 1 : 0),
      swipes: state.swipes + 1,
      rng: roll.state,
      over: legalSwipes(board).length === 0,
    },
    outcome,
    drop,
    roundWon,
  };
}
