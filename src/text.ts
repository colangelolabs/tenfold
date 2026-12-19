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

/** The one rules line under the endless jar. */
export const TUMBLE_RULES = 'Drop discs. Two of the same number merge into the next. A 10 bursts and clears the discs around it. Do not let the jar overflow.';

/** The one rules line under a stage's jar. */
export const STAGE_RULES = 'Equal discs merge into the next number. A 10 bursts. Reach the goal before the discs run out or the jar overflows.';

/** The line about throwing, after a jar's rules line. */
export const THROW_RULES = 'Slide to place a disc and lift to drop it. To throw, slide up or down to stretch a line, then lift.';

/** What a Tumble run made in all, for the dialog and a screen reader. */
export const tumbleTotalsText = (tens: number, highest: number): string => `${plural(tens, 'ten')} made. Highest number: ${highest}.`;

/** A number with its article: "a 6", "an 8". */
const aNumber = (n: number): string => `${n === 8 ? 'an' : 'a'} ${n}`;

/** A stage's goal in words, with the progress when it asks for more than one: "Make a 6", "Make a 10: 1 of 2". */
export const stageGoalText = (goal: { readonly n: number; readonly count: number }, made: number): string =>
  `Make ${aNumber(goal.n)}${goal.count > 1 ? `: ${Math.min(made, goal.count)} of ${goal.count}` : ''}`;

/** The discs a stage has left to drop. */
export const discsLeftText = (left: number): string => (left === 0 ? 'No discs left' : `${plural(left, 'disc')} left`);

/** What a stage's stars read as on the stage's button and for a screen reader: "Stage 3, won, 2 stars", "Stage 4, open". */
export const stageLabel = (number: number, state: 'won' | 'open' | 'locked', stars: number | undefined): string =>
  `Stage ${number}, ${state === 'won' && stars !== undefined ? `won, ${plural(stars, 'star')}` : state}`;

/** The Tumble button's line once stars are won: "★ 7/36". */
export const tumbleStarsText = (won: number, total: number): string => `★ ${won}/${total}`;

/** The Tumble button's label for a screen reader. */
export const tumbleButtonLabel = (won: number, total: number): string => (won > 0 ? `Tumble, ${won} of ${total} stars` : 'Tumble');

/** The numbers the player holds and gets next, for a screen reader. */
export function holdText(held: number, next: number): string {
  if (held === 0) return 'No discs left.';
  return next === 0 ? `Holding ${aNumber(held)}. Then no more.` : `Holding ${aNumber(held)}, then ${aNumber(next)}.`;
}

/** What a merge made, and the chain it belongs to when there is one. */
export const mergeText = (n: number, chain: number): string => `${chain >= 2 ? `Chain ${chain}. ` : ''}Made ${aNumber(n)}.`;

/** What a made 10's burst took with it. */
export const burstText = (cleared: number): string => `Ten bursts. ${plural(cleared, 'disc')} cleared.`;

export const dangerText = (on: boolean): string => (on ? 'Danger: a disc is over the line.' : 'Clear of the line.');

/** The title of the dialog for a lost stage. */
export const lostTitleText = (reason: 'overflow' | 'out-of-discs'): string => (reason === 'overflow' ? 'The jar overflowed' : 'Out of discs');

/** What a lost stage had made of its goal. */
export const stageMadeText = (goal: { readonly count: number }, made: number): string => `Made ${Math.min(made, goal.count)} of ${goal.count}.`;

/** What a won stage left over. */
export const stageLeftOverText = (left: number): string => (left === 0 ? 'Won with the last disc.' : `${plural(left, 'disc')} left over.`);

/** What the jar's canvas is and how to play it by keyboard, for a screen reader. */
export const jarLabelText = (title: string): string => `${title}. Left and Right move the disc, Space or Enter drops it, R restarts, Escape leaves.`;

/** The line a screen reader hears when a stage opens. */
export const stageOpenText = (number: number, goal: string, discs: number): string => `Stage ${number}. ${goal}. ${plural(discs, 'disc')}.`;
