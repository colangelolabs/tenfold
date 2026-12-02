/** Every tuning value of the game lives here. */
export const CONFIG = {
  boardSize: 5,
  startingSwipes: 30,
  /** Swipes returned for each pop (carry mode) or each cleared run (split mode). */
  refundPerClear: 1,
  carry: {
    digitMin: 1,
    digitMax: 9,
    /** Points per carrying tile, times the wave multiplier. */
    carryScore: 1,
    /** Points per popped tile, times the wave multiplier. */
    popScore: 10,
  },
  split: {
    valueMin: 1,
    valueMax: 99,
    /** A cleared run scores target x run length x this x the wave multiplier. */
    runScoreFactor: 1,
  },
  target: {
    start: 10,
    step: 5,
    /** The target grows by `step` every `every` points. */
    every: 250,
    max: 150,
  },
  input: {
    /** A swipe fires once the pointer travels this fraction of a cell. */
    swipeFraction: 0.3,
    /** Smallest swipe distance, in CSS pixels. */
    minSwipePx: 12,
  },
  /** Safety cap on resolution waves within one swipe. */
  maxWaves: 64,
  /** Animation time per resolution wave. */
  waveMs: 180,
  audio: {
    baseHz: 330,
    /** Pitch rise per wave, in semitones. */
    stepSemitones: 2,
    noteMs: 160,
  },
} as const;

/** The split-mode target sum for a given score. */
export function targetFor(score: number): number {
  const { start, step, every, max } = CONFIG.target;
  return Math.min(max, start + step * Math.floor(score / every));
}
