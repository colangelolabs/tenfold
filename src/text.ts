/** Words for what the game shows and says: stars, cells, the result of a swipe, hints and streaks. */
import { type Board, type Dir, type Level, digitOf, DOUBLER, EMPTY, isFrozen, STONE, WALL, WILD } from './engine/board.ts';
import type { Outcome, Refusal } from './engine/swipe.ts';

export const starsText = (stars: number): string => '★'.repeat(stars) + '☆'.repeat(3 - stars);

export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

const REFUSALS: Readonly<Record<Exclude<Refusal, 'too-large'>, string>> = {
  'no-tile': 'there is no tile there',
  edge: 'the edge of the board',
  wall: 'a wall is in the way',
  stone: 'a stone is in the way',
  frozen: 'a frozen tile cannot be swiped or joined',
  'no-pair': 'those two tiles do not combine',
};

/** What a cell holds, for a screen reader. */
export function cellText(cell: number): string {
  if (cell === EMPTY) return 'empty';
  if (cell === STONE) return 'stone';
  if (cell === WALL) return 'wall';
  if (cell === WILD) return 'wild tile';
  if (cell === DOUBLER) return 'doubling tile';
  return `${isFrozen(cell) ? 'frozen tile' : 'tile'} ${digitOf(cell)}`;
}

/** A sentence for a screen reader about what a swipe did or why it was refused. */
export function outcomeText(outcome: Outcome): string {
  switch (outcome.kind) {
    case 'clear': {
      const effects = [
        outcome.broken.length > 0 ? `broke ${plural(outcome.broken.length, 'stone')}` : '',
        outcome.thawed.length > 0 ? `thawed ${plural(outcome.thawed.length, 'tile')}` : '',
      ].filter(Boolean);
      return `${outcome.slid ? 'Slid and cleared' : 'Cleared'} a pair${effects.length > 0 ? `, ${effects.join(' and ')}` : ''}.`;
    }
    case 'merge':
      return `${outcome.slid ? 'Slid and merged' : 'Merged'} into ${outcome.sum}.`;
    case 'double':
      return `${outcome.slid ? 'Slid and doubled' : 'Doubled'} to ${outcome.value}.`;
    case 'slide':
      return `Slid to row ${outcome.to.row + 1}, column ${outcome.to.col + 1}.`;
    case 'refused':
      return outcome.reason === 'too-large' ? `Refused: the sum would be ${outcome.sum}.` : `Refused: ${REFUSALS[outcome.reason]}.`;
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

/** The special pieces, in the order the levels introduce them, each with what it does in a few words. */
const PIECES: readonly { readonly has: (cell: number) => boolean; readonly text: string }[] = [
  { has: (cell) => cell === STONE, text: 'Stone: blocks the way and breaks when a pair clears beside it. It may stay.' },
  { has: isFrozen, text: 'Frozen: thaws when a pair clears beside it, then clear it too.' },
  { has: (cell) => cell === WILD, text: 'Star: clears with any one tile, or stays unused.' },
  { has: (cell) => cell === DOUBLER, text: '×2: doubles the tile it meets, or clears with a 5. It may stay.' },
];

/** One line naming each special piece a board holds and what it does; empty for a board with none. */
export const legendText = (board: Board): string => PIECES.filter(({ has }) => board.cells.some(has)).map(({ text }) => text).join(' ');

/** The line under a level's board: its own hint, else the legend of the special pieces it holds. */
export const lineUnder = (level: Level, board: Board): string => level.hint ?? legendText(board);
