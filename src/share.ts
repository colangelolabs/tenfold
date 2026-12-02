/** The shareable result of a solved daily, and how to send it. */
import { plural, starsText, streakText } from './text.ts';

export interface Result {
  /** UTC date, YYYY-MM-DD. */
  date: string;
  swipes: number;
  par: number;
  stars: number;
  /** Consecutive days solved up to this one; shown from 2. */
  streak: number;
}

export function resultText(result: Result): string {
  return [
    `Tenfold daily ${result.date}`,
    `Solved in ${plural(result.swipes, 'swipe')} (par ${result.par})`,
    starsText(result.stars),
    ...(result.streak >= 2 ? [streakText(result.streak)] : []),
  ].join('\n');
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Uses the native share sheet when there is one, else the clipboard. */
export async function shareResult(text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
