/** What the player has done: validated on the way in, updated without side effects. */

export interface Progress {
  /** The highest level number solved; levels up to the next one are open. */
  readonly solved: number;
  /** Fewest swipes per level, keyed by the level's board text. */
  readonly best: Readonly<Record<string, number>>;
  /** Fewest swipes per daily, keyed by UTC date. */
  readonly daily: Readonly<Record<string, number>>;
}

export const EMPTY_PROGRESS: Progress = { solved: 0, best: {}, daily: {} };

const MAX_TEXT = 200_000;
const MAX_ENTRIES = 1000;
const MAX_COUNT = 100_000;
const BOARD_KEY = /^[.#1-9/]{1,40}$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_COUNT;

/** The entries with the greatest MAX_ENTRIES keys: for dates (YYYY-MM-DD) the newest. */
function newest(entries: [string, number][]): Record<string, number> {
  return Object.fromEntries(entries.length > MAX_ENTRIES ? entries.sort(([a], [b]) => (a < b ? -1 : 1)).slice(-MAX_ENTRIES) : entries);
}

/** Keeps the valid entries (key matches, value is a swipe count) up to the cap; null when not a record. */
function counts(value: unknown, keyShape: RegExp): Record<string, number> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return newest(Object.entries(value).filter((entry): entry is [string, number] => keyShape.test(entry[0]) && isCount(entry[1])));
}

/** Reads saved progress; anything unreadable or the wrong shape gives none. Never throws. */
export function parseProgress(text: string | null): Progress {
  if (text === null || text.length > MAX_TEXT) return EMPTY_PROGRESS;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return EMPTY_PROGRESS;
  }
  if (typeof data !== 'object' || data === null) return EMPTY_PROGRESS;
  const { solved, best, daily } = data as Record<string, unknown>;
  const bests = counts(best, BOARD_KEY);
  const dailies = counts(daily, DATE_KEY);
  if (!Number.isInteger(solved) || (solved as number) < 0 || (solved as number) > MAX_COUNT || !bests || !dailies) return EMPTY_PROGRESS;
  return { solved: solved as number, best: bests, daily: dailies };
}

/** Level `number` (1-based) is open when the one before it is solved. */
export const isUnlocked = (progress: Progress, number: number): boolean => number <= progress.solved + 1;

const fewer = (record: Readonly<Record<string, number>>, key: string, swipes: number): Record<string, number> => ({
  ...record,
  [key]: Math.min(swipes, record[key] ?? swipes),
});

/** Records a solved level: its fewest swipes, and the unlocking of the next one. */
export const recordSolve = (progress: Progress, number: number, key: string, swipes: number): Progress => ({
  ...progress,
  solved: Math.max(progress.solved, number),
  best: fewer(progress.best, key, swipes),
});

/** Records a solved daily, keeping only the newest MAX_ENTRIES dates. */
export const recordDaily = (progress: Progress, date: string, swipes: number): Progress => ({
  ...progress,
  daily: newest(Object.entries(fewer(progress.daily, date, swipes))),
});
