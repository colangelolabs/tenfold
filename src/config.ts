/** Presentation tuning: input, animation and audio. The play rules are tuned in `src/engine/rules.ts`. */
export const CONFIG = {
  input: {
    /** A drag shows its preview once the pointer travels this fraction of a cell. */
    swipeFraction: 0.3,
    /** Smallest drag distance, in CSS pixels. */
    minSwipePx: 12,
    /** A Link drag joins a tile once the pointer is inside a circle of this fraction of the tile, so a diagonal drag does not pick up the corner neighbours. */
    linkHitFraction: 0.7,
  },
  /** Animation time of one step of a swipe. */
  stepMs: 180,
  /** States the stuck check expands per timer slice, so a swipe never waits on it. */
  stuckSliceStates: 300,
  /** States a hint search expands per timer slice. */
  hintSliceStates: 300,
  /** Delay between one earned star landing and the next on the win dialog. */
  starLandMs: 280,
  /** How long the notice after a Flow round stays on screen. */
  flowNoticeMs: 3000,
  /** How long the score a Link ten made floats over the board. */
  linkFloatMs: 1100,
  /** Shortest time between checks for a new version when the page returns to view. */
  updateCheckMs: 5 * 60 * 1000,
  /** Vibration patterns in milliseconds, on phones that have it. */
  haptics: {
    clear: [20],
    refused: [30, 40, 30],
  },
  audio: {
    baseHz: 330,
    noteMs: 160,
    /** The clear's note, in semitones above the base pitch, for each consecutive clearing swipe; the last repeats. */
    clearSemitones: [0, 2, 4, 5, 7, 9, 11, 12],
    /** The notes of the win jingle, in semitones above the base pitch. */
    winSemitones: [0, 4, 7, 12],
  },
} as const;
