/** A level in play: swipes, undo, restart, the stars. Pure: a state and a swipe always give the same result. */
import { type Board, type Dir, isCleared, type Level, parseBoard } from './board.ts';
import { RULES } from './rules.ts';
import { checkStuck } from './solver.ts';
import { applyOutcome, type Outcome, outcomeOf } from './swipe.ts';

export interface GameState {
  readonly level: Level;
  readonly board: Board;
  /** The board before each swipe taken, oldest first; its length is the swipe count. */
  readonly history: readonly Board[];
  /** A hint was shown on the way: undo keeps the mark, restart clears it. */
  readonly hinted: boolean;
}

export const startLevel = (level: Level): GameState => ({ level, board: parseBoard(level.rows), history: [], hinted: false });

export const swipeCount = (state: GameState): number => state.history.length;

export const isWon = (state: GameState): boolean => isCleared(state.board);

/** True when the board is not clear and no run of swipes can clear it. An undecided check is not stuck. */
export const isStuck = (state: GameState): boolean => !isWon(state) && checkStuck(state.board) === 'dead';

/** What a swipe would do, leaving the state alone. */
export const previewSwipe = (state: GameState, row: number, col: number, dir: Dir): Outcome =>
  outcomeOf(state.board, row, col, dir);

/** Applies a swipe. A refusal returns the same state and spends no swipe. */
export function applySwipe(state: GameState, row: number, col: number, dir: Dir): { state: GameState; outcome: Outcome } {
  const outcome = previewSwipe(state, row, col, dir);
  if (outcome.kind === 'refused') return { state, outcome };
  return {
    state: { ...state, board: applyOutcome(state.board, outcome), history: [...state.history, state.board] },
    outcome,
  };
}

/** Takes back the last swipe and its count. */
export function undo(state: GameState): GameState {
  const board = state.history.at(-1);
  return board ? { ...state, board, history: state.history.slice(0, -1) } : state;
}

/** Back to the level's starting board with no swipes. */
export const restart = (state: GameState): GameState => startLevel(state.level);

/** Notes that a hint was shown; a tutorial level's free arrow leaves no mark. */
export const markHinted = (state: GameState): GameState => (state.level.tutorial || state.hinted ? state : { ...state, hinted: true });

/** 3 at par or under, 2 within the slack over par, 1 for any solve; a hint caps it. */
export function starsFor(swipes: number, par: number, hinted = false): 1 | 2 | 3 {
  const stars = swipes <= par ? 3 : swipes <= par + RULES.twoStarSlack ? 2 : 1;
  return hinted ? (Math.min(stars, RULES.hintStarCap) as 1 | 2) : stars;
}

/** The stars a play earns: its swipes against par, and whether a hint was shown. */
export const starsOf = (state: GameState): 1 | 2 | 3 => starsFor(swipeCount(state), state.level.par, state.hinted);
