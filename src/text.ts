/** Words for what the game shows and says: stars, cells, the result of a swipe, hints and streaks. */
import { type Board, type Dir, type Level, digitOf, DOUBLER, EMPTY, isFrozen, STONE, WALL, WILD } from './engine/board.ts';
import { isGold } from './engine/sweep.ts';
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

/** The special pieces, in the order the levels introduce them, each named as a screen reader hears it, with its one rule. */
const PIECES: readonly { readonly has: (cell: number) => boolean; readonly text: string }[] = [
  { has: (cell) => cell === STONE, text: 'Stone: breaks by a clear.' },
  { has: isFrozen, text: 'Frozen: thaws by a clear.' },
  { has: (cell) => cell === WILD, text: 'Wild (★): clears with a digit or wild.' },
  { has: (cell) => cell === DOUBLER, text: 'Doubling (×2): doubles 1 to 4, clears 5.' },
];

const LEGEND_END = 'Only numbers must clear.';

/** The short legend of a board's special pieces, one rule each, ending with what must be cleared; empty for a board with none. */
export function legendText(board: Board): string {
  const rules = PIECES.filter(({ has }) => board.cells.some(has)).map(({ text }) => text);
  return rules.length === 0 ? '' : [...rules, LEGEND_END].join(' ');
}

/** The line under a level's board: its own hint, else the legend of the special pieces it holds. */
export const lineUnder = (level: Level, board: Board): string => level.hint ?? legendText(board);

/** The notice after a Flow round is won, naming the next round's goal. */
export const roundNoticeText = (round: number, nextGoal: number): string => `Round ${round} complete. Round ${round + 1}: ${nextGoal} tens.`;

/** What a dropped tile is and where, for a screen reader. */
export const dropText = (digit: number, row: number, col: number): string => `New ${digit}, row ${row + 1}, column ${col + 1}.`;

/** What a Flow run made in all: its tens and its swipes. */
export const flowTotalsText = (totalTens: number, swipes: number): string => `${plural(totalTens, 'ten')} in ${plural(swipes, 'swipe')}.`;

/** The one line of rules under Sweep's board. */
export const sweepRulesText = 'Swipe to slide every tile. Digits merge up to ten. Gold tiles merge with their equal.';

/** The goal stat of the Sweep screen: the goal to make, then the highest tile made once it is. */
export const sweepGoalText = (goal: number, top: number): { readonly label: string; readonly value: string } =>
  top >= goal ? { label: 'Top tile', value: String(top) } : { label: 'Goal', value: `Make ${goal}` };

/** The notice when the goal tile is first made. */
export const sweepGoalNoticeText = (goal: number): string => `${goal}! Keep going.`;

/** The Sweep button's lines under its name: the best score and the best tile; none before there is a score, and no tile line before there is a gold tile. */
export const sweepBestLines = (score: number, tile: number): readonly string[] => (score > 0 ? [`Best ${score}`, ...(tile > 0 ? [`Tile ${tile}`] : [])] : []);

/** The Sweep button's label for a screen reader. */
export const sweepButtonLabel = (score: number, tile: number): string =>
  score > 0 ? `Sweep, best score ${score}${tile > 0 ? `, best tile ${tile}` : ''}` : 'Sweep';

/** What a Sweep swipe did, for a screen reader: its direction, the gold tiles it made, the drop and the score. */
export function sweepSwipeText(dir: Dir, made: readonly number[], drop: { readonly digit: number; readonly row: number; readonly col: number } | null, score: number): string {
  const gold = made.filter(isGold);
  return [
    `Swiped ${dir}.`,
    gold.length > 0 && `Made ${gold.join(', ')}.`,
    drop && dropText(drop.digit, drop.row, drop.col),
    `Score ${score}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** What a Sweep run reached, for the end dialog: the highest gold tile and the swipes. */
export const sweepTotalsText = (top: number, swipes: number): string =>
  `${top > 0 ? `Best tile ${top}` : 'No gold tile'} in ${plural(swipes, 'swipe')}.`;

/** The end dialog's line on the best score: a new one, or the saved one. */
export const sweepBestScoreText = (isNew: boolean, best: number): string => (isNew ? 'New best score!' : `Best score: ${best}`);

/** What a Sweep swipe that changed nothing says. */
export const sweepRefusedText = (dir: Dir): string => `Nothing moves ${dir}.`;

/** The Sweep board's label: what it is, how many tiles it holds and how to play with the keyboard. */
export const sweepBoardLabel = (side: number, tiles: number): string =>
  `Sweep board, ${side} rows by ${side} columns, ${plural(tiles, 'tile')}. The arrow keys swipe the whole board.`;
