/** What the player has done: validated on the way in, updated without side effects. */
import { RULES } from './engine/rules.ts';
import { isGoldValue } from './engine/sweep.ts';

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
  /** The highest Sweep score; 0 for none. */
  readonly sweepBest: number;
  /** The highest gold tile made in Sweep; 0 for none. */
  readonly sweepBestTile: number;
}

export const EMPTY_PROGRESS: Progress = { solved: [], best: {}, daily: {}, stars: {}, dailyStars: {}, flowBest: 0, sweepBest: 0, sweepBestTile: 0 };

export type LevelState = 'solved' | 'open' | 'locked';

const MAX_TEXT = 200_000;
const MAX_ENTRIES = 1000;
const MAX_COUNT = 100_000;
const MAX_STARS = 3;
const MAX_LEVEL = 1000;
const MAX_ROUND = 1000;
const MAX_SCORE = 100_000_000;
const BOARD_KEY = /^[.#X*Da-i1-9/]{1,40}$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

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
  const sweepBest = isInRange(data.sweepBest, MAX_SCORE) ? data.sweepBest : 0;
  const sweepBestTile = isInRange(data.sweepBestTile, MAX_SCORE) && isGoldValue(data.sweepBestTile) ? data.sweepBestTile : 0;
  return solved && best && daily && stars && dailyStars ? { solved, best, daily, stars, dailyStars, flowBest, sweepBest, sweepBestTile } : EMPTY_PROGRESS;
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

/** Records a Sweep run's score and highest gold tile, keeping the highest of each. */
export const recordSweep = (progress: Progress, score: number, tile: number): Progress => ({
  ...progress,
  sweepBest: Math.max(progress.sweepBest, score),
  sweepBestTile: Math.max(progress.sweepBestTile, tile),
});
