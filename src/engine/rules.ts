/**
 * The tuning of the play rules. Nothing outside the engine holds one of these
 * values; the generator under `scripts/` reads them too.
 */
export const RULES = {
  /** A pair of tiles clears when it sums to exactly this. */
  target: 10,
  /** Most rows or columns of a board. */
  maxSide: 5,
  /** Tiles are single digits in the level text form, so the range stops at 9. */
  digitMin: 1,
  digitMax: 9,
  /**
   * A slide that ends against a tile acts as a swipe onto it when that swipe is
   * legal. Off, a slide only stops beside what it meets.
   */
  slideMerges: true,
  /** Stars: 3 at par or under, 2 within this many swipes over par, 1 for any solve. */
  twoStarSlack: 2,
  /** Most stars a solve earns once a hint was shown on the way. */
  hintStarCap: 2,
  /** The first this many unsolved levels are open to play. */
  openLevels: 3,
  /**
   * Most states one search expands, the par search and the stuck search alike.
   * A stuck search that runs out of it is undecided, never a loss.
   */
  searchBudget: 20_000,
  /** Flow: a board of digit tiles that fills up while you make tens. */
  flow: {
    /** Rows and columns of the board. */
    side: 5,
    /** Tiles on the board when a run starts. */
    startTiles: 13,
    /** Tens that win round one, and how many more each later round asks. */
    firstGoal: 15,
    goalStep: 5,
    /**
     * How a drop draws its digit in round r. A digit d weighs
     * `max(minWeight, 1 + digitLean * (r - 1) * (d - 5))`, so later rounds lean
     * to high digits. With chance `max(steerMin, steerFirst - steerStep * (r - 1))`
     * the drop is instead the partner of a tile on the board (a digit that
     * makes ten with it).
     */
    digitLean: 0.01,
    minWeight: 0.2,
    steerFirst: 0.3,
    steerStep: 0.015,
    steerMin: 0,
  },
  /** Tumble: numbered discs drop into a jar, bounce, roll and settle, and two equal ones merge up. Lengths are jar units; times are in engine steps unless a name says seconds. */
  tumble: {
    jarWidth: 100,
    jarHeight: 150,
    /** A disc reaching above this height (its top edge) counts as in danger, in the endless jar and in a stage. */
    dangerY: 30,
    /** The fixed time one engine step advances. */
    stepSeconds: 1 / 120,
    gravity: 600,
    /** Fastest a disc moves, kept under one disc radius per step so nothing tunnels. */
    maxSpeed: 480,
    /** Radius of a disc by its number, 1 to 10, each clearly bigger than the last. Mass follows the full area, so a bigger number is heavier. */
    radii: [6, 6.7, 7.5, 8.4, 9.4, 10.5, 11.7, 13, 14.5, 16.1],
    /** Share of the approach speed a disc keeps on bouncing, and the least approach speed that bounces at all. */
    restitution: 0.4,
    bounceMinSpeed: 40,
    /** Share of its load a contact can pull sideways with: the grip that turns a sliding disc into a rolling one. */
    friction: 0.5,
    /** How much rolling is held back: a contact slows the two discs' turning against each other by at most this times its load times the discs' radius. Higher stops a rolling disc sooner and lets a disc rest on a gentler slope. */
    rollResistance: 0.08,
    /** A made disc is born at this share of its smaller parent's radius and swells to its own over growSteps steps. */
    growFrom: 0.75,
    growSteps: 16,
    /** Share of its speed a moving disc loses per second. */
    damping: 0.3,
    velocityPasses: 8,
    positionPasses: 4,
    /** A disc whose centre and rim both move slower than sleepSpeed for sleepSteps in a row sleeps: it stops, keeps no spin and meets awake discs as a wall does. A swelling disc coming near wakes it, and so does a disc whose mass times speed squared exceeds the sleeper's mass times wakeSpeed squared, so a heavy disc shoves a small one and a small one cannot stir a big one, and so does any merge or burst. */
    sleepSpeed: 4,
    sleepSteps: 24,
    wakeSpeed: 22,
    /** Two equal discs closer than this gap merge. */
    mergeGap: 0.6,
    /** A merge within this many steps of the last one continues its chain. */
    chainWindow: 100,
    /** Points for making each number, 1 to 10 (a 1 is never made); a chain's link multiplies by its position. */
    mergeScore: [0, 10, 20, 40, 80, 160, 320, 640, 1280, 2000],
    /** A made 10 bursts after this many steps. */
    fuseSteps: 60,
    /** Discs whose centres are within blastRadius of the 10 are removed; those within blastPushRange beyond are shoved. */
    blastRadius: 40,
    blastPush: 220,
    blastPushRange: 30,
    burstScore: 1000,
    burstDiscScore: 50,
    /** The endless jar drops the numbers 1 to dropWeights.length, each as often as its weight says; a stage sets its own in `src/engine/tumble-stages.ts`. */
    dropWeights: [6, 5, 4, 3, 2, 1],
    /** After a stage's last disc, a pile still awake counts as at rest once this many steps pass with no disc moved more than restShift (jar units) from where the wait began; a merge or burst begins the wait again. */
    restSteps: 600,
    restShift: 0.5,
    /** Steps after a stage's last drop at which a pile still awake counts as at rest whatever it is doing (30 seconds at 120 steps a second). */
    restLimitSteps: 3600,
    /** Stages not yet won that are open to play at once. */
    openStages: 1,
    /** Trick shots not yet won that are open to play at once. */
    openTrickShots: 2,
    /** Steps after a drop before the next. */
    cooldownSteps: 36,
    /** Where the held disc hangs above the jar and a thrown disc leaves from (a negative y: the jar's top is 0). */
    holdY: -15,
    /** A flat ceiling this far above the jar's top (a negative y) stops a disc that bounces or is thrown upward; the side walls reach up to it. */
    ceilingY: -30,
    /** A thrown disc leaves at up to this speed (jar units a second), under `maxSpeed` so it cannot pass through a wall or an obstacle; a throw slower than `throwMinSpeed` is a straight drop. */
    throwMaxSpeed: 360,
    throwMinSpeed: 12,
    /** A throw's preview marks the disc's place every previewEvery steps for at most previewSteps steps, and stops previewAfterBounce marks after its first bounce. */
    previewEvery: 4,
    previewSteps: 96,
    previewAfterBounce: 3,
    /** Steps a disc may stay over the danger line before the run ends. */
    graceSteps: 240,
    /** Most discs in the jar; a drop onto a full jar ends the run. */
    maxDiscs: 64,
    /** Impacts at least this fast report a hit. */
    hitSpeed: 60,
  },
} as const;
