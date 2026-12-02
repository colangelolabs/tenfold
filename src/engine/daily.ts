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
