/** What the player has done: validated on the way in, updated without side effects. */
import { RULES } from './engine/rules.ts';

export interface Progress {
  /** The level numbers solved, ascending. */
  readonly solved: readonly number[];
  /** Fewest swipes per level, keyed by the level's board text. */
  readonly best: Readonly<Record<string, number>>;
  /** Fewest swipes per daily, keyed by UTC date. */
  readonly daily: Readonly<Record<string, number>>;
  /** Most stars earned per level, keyed like `best`. */
  readonly stars: Readonly<Record<string, number>>;
  /** Most stars earned per daily, keyed like `daily`. */
  readonly dailyStars: Readonly<Record<string, number>>;
  /** The highest Flow round reached; 0 for none. */
  readonly flowBest: number;
  /** Most stars earned per Tumble stage, keyed by the stage number. */
  readonly tumbleStars: Readonly<Record<string, number>>;
  /** Most stars earned per Tumble trick shot, keyed by the trick shot's number. */
  readonly trickStars: Readonly<Record<string, number>>;
  /** The highest score of an endless Tumble run; 0 for none. */
  readonly tumbleBest: number;
}

export const EMPTY_PROGRESS: Progress = { solved: [], best: {}, daily: {}, stars: {}, dailyStars: {}, flowBest: 0, tumbleStars: {}, trickStars: {}, tumbleBest: 0 };

export type LevelState = 'solved' | 'open' | 'locked';
export type StageState = 'won' | 'open' | 'locked';

const MAX_TEXT = 200_000;
const MAX_ENTRIES = 1000;
const MAX_COUNT = 100_000;
const MAX_STARS = 3;
const MAX_LEVEL = 1000;
const MAX_ROUND = 1000;
const MAX_SCORE = 1_000_000_000;
const BOARD_KEY = /^[.#X*Da-i1-9/]{1,40}$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const STAGE_KEY = /^[1-9]\d?$/;

const isInRange = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max;

/** The entries with the greatest MAX_ENTRIES keys: for dates (YYYY-MM-DD) the newest. */
function newest(entries: [string, number][]): Record<string, number> {
  return Object.fromEntries(entries.length > MAX_ENTRIES ? entries.sort(([a], [b]) => (a < b ? -1 : 1)).slice(-MAX_ENTRIES) : entries);
}

/** Keeps the valid entries (key matches, value is an integer from 1 to `max`) up to the cap; null when not a record. */
function counts(value: unknown, keyShape: RegExp, max: number): Record<string, number> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return newest(Object.entries(value).filter((entry): entry is [string, number] => keyShape.test(entry[0]) && isInRange(entry[1], max)));
}

/** The level numbers of a list, valid ones only, ascending and without repeats; null when not a list. */
function levelNumbers(value: unknown): number[] | null {
  return Array.isArray(value) ? [...new Set(value.filter((entry): entry is number => isInRange(entry, MAX_LEVEL)))].sort((a, b) => a - b) : null;
}

function record(text: string | null): Record<string, unknown> | null {
  if (text === null || text.length > MAX_TEXT) return null;
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reads saved progress; anything unreadable or the wrong shape gives none. Never throws. */
export function parseProgress(text: string | null): Progress {
  const data = record(text);
  if (!data) return EMPTY_PROGRESS;
  const solved = levelNumbers(data.solved);
  const best = counts(data.best, BOARD_KEY, MAX_COUNT);
  const daily = counts(data.daily, DATE_KEY, MAX_COUNT);
  const stars = counts(data.stars, BOARD_KEY, MAX_STARS);
  const dailyStars = counts(data.dailyStars, DATE_KEY, MAX_STARS);
  const flowBest = isInRange(data.flowBest, MAX_ROUND) ? data.flowBest : 0;
  const tumbleStars = counts(data.tumbleStars, STAGE_KEY, MAX_STARS) ?? {};
  const trickStars = counts(data.trickStars, STAGE_KEY, MAX_STARS) ?? {};
  const tumbleBest = isInRange(data.tumbleBest, MAX_SCORE) ? data.tumbleBest : 0;
  return solved && best && daily && stars && dailyStars ? { solved, best, daily, stars, dailyStars, flowBest, tumbleStars, trickStars, tumbleBest } : EMPTY_PROGRESS;
}

/** Reads the earlier format, where `solved` is a count: levels 1 to that number. Bests and dailies carry over. */
export function parseProgressV1(text: string | null): Progress {
  const data = record(text);
  if (!data) return EMPTY_PROGRESS;
  const { solved, best, daily } = data;
  const bests = counts(best, BOARD_KEY, MAX_COUNT);
  const dailies = counts(daily, DATE_KEY, MAX_COUNT);
  if (!Number.isInteger(solved) || (solved as number) < 0 || (solved as number) > MAX_LEVEL || !bests || !dailies) return EMPTY_PROGRESS;
  return { ...EMPTY_PROGRESS, solved: Array.from({ length: solved as number }, (_, i) => i + 1), best: bests, daily: dailies };
}

/**
 * Level `number` (1-based) is open when it is solved or fewer than
 * RULES.openLevels unsolved levels come before it; otherwise locked.
 */
export function levelState(progress: Progress, number: number): LevelState {
  if (progress.solved.includes(number)) return 'solved';
  const unsolvedBefore = number - 1 - progress.solved.filter((n) => n < number).length;
  return unsolvedBefore < RULES.openLevels ? 'open' : 'locked';
}

/** The open unsolved level to go to after `number`: the next one up, else the first from the start; undefined when every level is solved. */
export function nextLevel(progress: Progress, number: number, total: number): number | undefined {
  const open = Array.from({ length: total }, (_, i) => i + 1).filter((n) => levelState(progress, n) === 'open');
  return open.find((n) => n > number) ?? open[0];
}

/** Number `number` (1-based) of a ladder whose stars are `stars` is won when it has stars, open when fewer than `open` before it are unwon, otherwise locked. */
function ladderState(stars: Readonly<Record<string, number>>, number: number, open: number): StageState {
  if (stars[number] !== undefined) return 'won';
  const unwonBefore = Array.from({ length: number - 1 }, (_, i) => i + 1).filter((n) => stars[n] === undefined).length;
  return unwonBefore < open ? 'open' : 'locked';
}

/**
 * Stage `number` (1-based) is won when it has stars, open when fewer than
 * RULES.tumble.openStages stages before it are unwon, otherwise locked.
 */
export const stageState = (progress: Progress, number: number): StageState => ladderState(progress.tumbleStars, number, RULES.tumble.openStages);

/**
 * Trick shot `number` (1-based) is won when it has stars, open when fewer than
 * RULES.tumble.openTrickShots trick shots before it are unwon, otherwise locked,
 * so winning one opens the next unwon one.
 */
export const trickState = (progress: Progress, number: number): StageState => ladderState(progress.trickStars, number, RULES.tumble.openTrickShots);

/** The stage to go to after `number`: the next one up if it is not locked; undefined at the last stage or before an unwon one. */
export function nextStage(progress: Progress, number: number, total: number): number | undefined {
  return number < total && stageState(progress, number + 1) !== 'locked' ? number + 1 : undefined;
}

/** The trick shot to go to after `number`: the first open unwon one after it, else the first open unwon one from the start; undefined when every trick shot is won. */
export function nextTrick(progress: Progress, number: number, total: number): number | undefined {
  const open = Array.from({ length: total }, (_, i) => i + 1).filter((n) => trickState(progress, n) === 'open');
  return open.find((n) => n > number) ?? open[0];
}

const sumStars = (stars: Readonly<Record<string, number>>, total: number): number => Object.entries(stars).reduce((sum, [number, count]) => sum + (Number(number) <= total ? count : 0), 0);

/** Stars earned over every stage up to `stages` stages and every trick shot up to `tricks` trick shots. */
export const tumbleStarCount = (progress: Progress, stages: number, tricks: number): number => sumStars(progress.tumbleStars, stages) + sumStars(progress.trickStars, tricks);

const fewer = (record: Readonly<Record<string, number>>, key: string, swipes: number): Record<string, number> => ({
  ...record,
  [key]: Math.min(swipes, record[key] ?? swipes),
});

const more = (record: Readonly<Record<string, number>>, key: string, stars: number): Record<string, number> => ({
  ...record,
  [key]: Math.max(stars, record[key] ?? stars),
});

/** Records a solved level: its fewest swipes and most stars, and the opening of the levels it frees. */
export const recordSolve = (progress: Progress, number: number, key: string, swipes: number, stars: number): Progress => ({
  ...progress,
  solved: progress.solved.includes(number) ? progress.solved : [...progress.solved, number].sort((a, b) => a - b),
  best: fewer(progress.best, key, swipes),
  stars: more(progress.stars, key, stars),
});

/** Records a solved daily, keeping only the newest MAX_ENTRIES dates. */
export const recordDaily = (progress: Progress, date: string, swipes: number, stars: number): Progress => ({
  ...progress,
  daily: newest(Object.entries(fewer(progress.daily, date, swipes))),
  dailyStars: newest(Object.entries(more(progress.dailyStars, date, stars))),
});

/** Records the Flow round reached, keeping the highest. */
export const recordFlow = (progress: Progress, round: number): Progress => ({ ...progress, flowBest: Math.max(progress.flowBest, round) });

/** Records a won Tumble stage, keeping the most stars. */
export const recordStage = (progress: Progress, number: number, stars: number): Progress => ({ ...progress, tumbleStars: more(progress.tumbleStars, String(number), stars) });

/** Records a won Tumble trick shot, keeping the most stars. */
export const recordTrick = (progress: Progress, number: number, stars: number): Progress => ({ ...progress, trickStars: more(progress.trickStars, String(number), stars) });

/** Records an endless Tumble score, keeping the highest, up to MAX_SCORE. */
export const recordEndless = (progress: Progress, score: number): Progress => ({ ...progress, tumbleBest: Math.min(MAX_SCORE, Math.max(progress.tumbleBest, score)) });
