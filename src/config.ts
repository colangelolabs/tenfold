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
  /** States a hint search expands per timer slice. */
  hintSliceStates: 300,
  /** Delay between one earned star landing and the next on the win dialog. */
  starLandMs: 280,
  /** How long the notice after a Flow round stays on screen. */
  flowNoticeMs: 3000,
  /** Tumble's screen: the loop, the effects and the audio. The jar's physics are tuned in `src/engine/rules.ts`. */
  tumble: {
    /** Most engine steps one frame runs, so a stalled tab does not spiral. */
    maxStepsPerFrame: 8,
    /** Wait between a run being lost and its dialog, so the overflow is seen. */
    overDelayMs: 900,
    /** Wait between a stage being won and its dialog, counted from when no made 10 is left burning, and the most it waits in all. */
    winDelayMs: 700,
    winMaxMs: 4000,
    /** How far, in jar units, one press of an arrow key moves the held disc. */
    aimStep: 3,
    /** The discs-left counts a stage says aloud as the player reaches them. */
    leftSpoken: [10, 5, 3],
    /** Spoken results of one drop within this time are said together. */
    speakDelayMs: 450,
    /** Room above the jar for the held disc, in jar units. */
    zoneHeight: 30,
    /**
     * The throwing gesture, in CSS pixels so a thumb has the same room on every jar size: sliding armPx up or down from the press starts a throw,
     * coming back within cancelPx of where the stretch began cancels it, and a pull of the full length is full power. The full length is
     * fullPullShare of the screen's width, kept between fullPullMinPx and fullPullMaxPx. From the keyboard, each turn key press turns the throw by
     * keyTurnDegrees (keyFineDegrees with Shift), each power key press changes its power by keyPowerStep (keyFinePowerStep with Shift) of full power
     * from the keyStartPower it begins at, down to keyMinPower, the least that is still a throw, and the line is drawn keyLineUnits long at full power.
     */
    aim: {
      armPx: 16,
      cancelPx: 8,
      fullPullShare: 0.6,
      fullPullMinPx: 150,
      fullPullMaxPx: 260,
      keyTurnDegrees: 2,
      keyFineDegrees: 0.5,
      keyPowerStep: 0.05,
      keyFinePowerStep: 0.01,
      keyStartPower: 0.6,
      keyMinPower: 0.1,
      keyLineUnits: 40,
    },
    /** Silence after an aim key press before the new direction and power are spoken. */
    aimSpeakMs: 600,
    /** A disc moving faster than this (jar units a second) leaves a trail. */
    trailSpeed: 170,
    flashMs: 240,
    /** A hard landing squashes the discs that met for this long, by up to squashMax of their size at landing speeds of squashSpeed (jar units a second) and above. */
    squashMs: 200,
    squashMax: 0.2,
    squashSpeed: 320,
    particleMs: 650,
    ringMs: 520,
    floatMs: 1000,
    shakeMs: 380,
    shakeAmpPx: 6,
    mergeParticles: 7,
    burstParticlesPerDisc: 6,
    /** Shortest time between two landing thuds. */
    thudGapMs: 70,
  },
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
