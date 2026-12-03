/** The daily level: one pool index per UTC day, so consecutive days never repeat. */

const DAY_MS = 86_400_000;

/** UTC calendar date of a moment, as YYYY-MM-DD. */
export const utcDate = (moment: Date): string => moment.toISOString().slice(0, 10);

/** The index in a pool of `size` levels for a UTC date: whole days since the Unix epoch, modulo the pool. */
export function dailyIndex(date: string, size: number): number {
  const days = Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
  if (!Number.isInteger(days)) throw new RangeError(`Not a YYYY-MM-DD date: ${date}`);
  return ((days % size) + size) % size;
}

const shiftDate = (date: string, days: number): string => utcDate(new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS));

/**
 * The run of consecutive solved UTC dates ending `today`, or ending yesterday
 * while today's is unsolved; 0 when neither is solved.
 */
export function dailyStreak(solvedDates: Iterable<string>, today: string): number {
  const solved = new Set(solvedDates);
  let day = solved.has(today) ? today : shiftDate(today, -1);
  let streak = 0;
  for (; solved.has(day); day = shiftDate(day, -1)) streak++;
  return streak;
}

/** Milliseconds from a moment to the next UTC midnight, when the next daily opens. */
export const msUntilNextDaily = (moment: Date): number =>
  Date.parse(`${utcDate(moment)}T00:00:00Z`) + DAY_MS - moment.getTime();
