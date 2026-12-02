/** Words for what the game shows and says: stars and the result of a swipe. */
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
