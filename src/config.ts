/** Presentation tuning: input, animation and audio. The play rules are tuned in `src/engine/rules.ts`. */
export const CONFIG = {
  input: {
    /** A drag shows its preview once the pointer travels this fraction of a cell. */
    swipeFraction: 0.3,
    /** Smallest drag distance, in CSS pixels. */
    minSwipePx: 12,
  },
  /** Animation time of one step of a swipe. */
  stepMs: 180,
  /** States the stuck check expands per timer slice, so a swipe never waits on it. */
  stuckSliceStates: 300,
  audio: {
    baseHz: 330,
    noteMs: 160,
    /** The notes of the win jingle, in semitones above the base pitch. */
    winSemitones: [0, 4, 7, 12],
  },
} as const;
