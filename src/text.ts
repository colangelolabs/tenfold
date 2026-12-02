/** Words for what the game shows and says: stars, the result of a swipe, hints and streaks. */
import type { Dir } from './engine/board.ts';
import type { Outcome } from './engine/swipe.ts';

export const starsText = (stars: number): string => '★'.repeat(stars) + '☆'.repeat(3 - stars);

export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A sentence for a screen reader about what a swipe did or why it was refused. */
export function outcomeText(outcome: Outcome): string {
  switch (outcome.kind) {
    case 'clear':
      return outcome.broken.length > 0 ? `Cleared a pair and broke ${plural(outcome.broken.length, 'stone')}.` : 'Cleared a pair.';
    case 'merge':
      return `Merged into ${outcome.sum}.`;
    case 'slide':
      return `Slid to row ${outcome.to.row + 1}, column ${outcome.to.col + 1}.`;
    case 'refused':
      return outcome.reason === 'too-large'
        ? `Refused: the sum would be ${outcome.sum}.`
        : outcome.reason === 'stone'
          ? 'Refused: a stone is in the way.'
          : outcome.reason === 'edge'
            ? 'Refused: the edge of the board.'
            : 'Refused: there is no tile there.';
  }
}

export const streakText = (days: number): string => `${days}-day streak`;

/** A clock face, HH:MM:SS, for a span of milliseconds rounded up to a whole second. */
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export const hintCostText = (cap: number): string => `Hint used: ${plural(cap, 'star')} at most.`;

/** What a hint's arrow asks for, for a screen reader. */
export const hintMoveText = (row: number, col: number, dir: Dir): string => `Hint: swipe row ${row + 1}, column ${col + 1} ${dir}.`;
