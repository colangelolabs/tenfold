/** Seed identifiers: one shared seed per mode per UTC day, or a free seed. */
import type { Mode } from './board';
import { hashString } from './rng';

export const FREE_SEED_ID = 'free';

/** UTC calendar date of a moment, as YYYY-MM-DD. */
export function utcDate(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

/** Storage and display id of a daily game. */
export function dailySeedId(date: string): string {
  return `daily-${date}`;
}

export function dailySeed(mode: Mode, date: string): number {
  return hashString(`tenfold:${mode}:${date}`);
}
