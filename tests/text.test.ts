import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { parseBoard } from '../src/engine/board.ts';
import {
  aimText,
  burstText,
  dangerText,
  discsLeftText,
  dropText,
  flowTotalsText,
  holdText,
  jarLabelText,
  legendText,
  lineUnder,
  lostTitleText,
  mergeText,
  obstaclesText,
  roundNoticeText,
  STAGE_RULES,
  stageGoalText,
  stageLabel,
  stageLeftOverText,
  stageMadeText,
  stageOpenText,
  trickLabel,
  trickOpenText,
  TUMBLE_RULES,
  tumbleButtonLabel,
  tumbleStarsText,
  tumbleTotalsText,
} from '../src/text.ts';
import { board, mechanicsOf } from './helpers.ts';

/** The longest legend that fits under the board without pushing the buttons off a small phone. */
const MAX_LEGEND_LENGTH = 130;

describe('legendText', () => {
  it('names a stone, a frozen tile, a wild tile and a doubling tile as a screen reader does', () => {
    expect(legendText(board('4#6'))).toMatch(/^Stone: /);
    expect(legendText(board('4a6'))).toMatch(/^Frozen: /);
    expect(legendText(board('4*6'))).toMatch(/^Wild \(★\): /);
    expect(legendText(board('4D6'))).toMatch(/^Doubling \(×2\): /);
  });

  it('states the rule of a wild and a doubling tile', () => {
    expect(legendText(board('*'))).toContain('clears with a digit or wild.');
    expect(legendText(board('D'))).toContain('doubles 1 to 4, clears 5.');
  });

  it('says once, at the end, that only numbers must clear', () => {
    const text = legendText(board('#a*D', '#a*D'));
    expect(text.endsWith(' Only numbers must clear.')).toBe(true);
    expect(text.match(/Only numbers/g)).toHaveLength(1);
  });

  it('names every kind present once, in the order the levels introduce them', () => {
    const text = legendText(board('#a*D', '#a*D'));
    expect(text.match(/Stone:/g)).toHaveLength(1);
    expect(text.indexOf('Stone')).toBeLessThan(text.indexOf('Frozen'));
    expect(text.indexOf('Frozen')).toBeLessThan(text.indexOf('Wild'));
    expect(text.indexOf('Wild')).toBeLessThan(text.indexOf('Doubling'));
  });

  it('names only the kinds present', () => {
    const text = legendText(board('#4', '6a'));
    expect(text).toContain('Stone');
    expect(text).toContain('Frozen');
    expect(text).not.toContain('Wild');
    expect(text).not.toContain('Doubling');
  });

  it('is empty for a plain board and for one with walls alone', () => {
    expect(legendText(board('46'))).toBe('');
    expect(legendText(board('4X6', '...'))).toBe('');
  });

  it('stays short on every shipped level and daily board', () => {
    const longest = Math.max(...[...LEVELS, ...DAILY_POOL].map((level) => legendText(parseBoard(level.rows)).length));
    expect(longest).toBeLessThanOrEqual(MAX_LEGEND_LENGTH);
  });
});

describe('lineUnder', () => {
  const stoneLevel = (hint?: string) => ({ rows: ['4#6'], par: 1, ...(hint ? { hint } : {}) });

  it('is the level hint when it has one, with no legend added', () => {
    expect(lineUnder(stoneLevel('Swipe.'), parseBoard(['4#6']))).toBe('Swipe.');
  });

  it('is the legend of the pieces on a level with no hint, and empty for a plain one', () => {
    expect(lineUnder(stoneLevel(), parseBoard(['4#6']))).toBe(legendText(parseBoard(['4#6'])));
    expect(lineUnder({ rows: ['46'], par: 1 }, parseBoard(['46']))).toBe('');
  });

  it('shows on every shipped level and daily that has a special piece and no hint, and never on a plain one', () => {
    for (const level of [...LEVELS, ...DAILY_POOL]) {
      const { stones, frozen, wild, doubling } = mechanicsOf(level.rows);
      const line = lineUnder(level, parseBoard(level.rows));
      if (level.hint) expect(line).toBe(level.hint);
      else expect(line !== '', level.rows.join('/')).toBe(stones || frozen || wild || doubling);
    }
    expect(DAILY_POOL.some((level) => lineUnder(level, parseBoard(level.rows)) !== '')).toBe(true);
  });
});

describe('Flow words', () => {
  it('names the round won and the next goal', () => {
    expect(roundNoticeText(1, 20)).toBe('Round 1 complete. Round 2: 20 tens.');
    expect(roundNoticeText(4, 35)).toBe('Round 4 complete. Round 5: 35 tens.');
  });

  it('sums a run up as the tens made and the swipes, singular where it is one', () => {
    expect(flowTotalsText(41, 150)).toBe('41 tens in 150 swipes.');
    expect(flowTotalsText(1, 1)).toBe('1 ten in 1 swipe.');
    expect(flowTotalsText(0, 12)).toBe('0 tens in 12 swipes.');
  });

  it('says what dropped and where in few words, counting from 1', () => {
    expect(dropText(7, 0, 4)).toBe('New 7, row 1, column 5.');
  });
});

describe('Tumble words', () => {
  it('keep the rules lines under the length that fits a small phone', () => {
    expect(TUMBLE_RULES.length).toBeLessThanOrEqual(MAX_LEGEND_LENGTH);
    expect(STAGE_RULES.length).toBeLessThanOrEqual(MAX_LEGEND_LENGTH);
    expect(STAGE_RULES).toBe('Equal discs merge into the next number. A 10 bursts. Reach the goal before the discs run out or the jar overflows.');
  });

  it('state a goal with its progress only when it asks for more than one, and never past the count', () => {
    expect(stageGoalText({ n: 6, count: 1 }, 0)).toBe('Make a 6');
    expect(stageGoalText({ n: 8, count: 1 }, 0)).toBe('Make an 8');
    expect(stageGoalText({ n: 10, count: 2 }, 1)).toBe('Make a 10: 1 of 2');
    expect(stageGoalText({ n: 10, count: 3 }, 0)).toBe('Make a 10: 0 of 3');
    expect(stageGoalText({ n: 10, count: 2 }, 5)).toBe('Make a 10: 2 of 2');
  });

  it('count discs left, singular for one and plain for none', () => {
    expect(discsLeftText(12)).toBe('12 discs left');
    expect(discsLeftText(1)).toBe('1 disc left');
    expect(discsLeftText(0)).toBe('No discs left');
    expect(stageLeftOverText(4)).toBe('4 discs left over.');
    expect(stageLeftOverText(1)).toBe('1 disc left over.');
    expect(stageLeftOverText(0)).toBe('Won with the last disc.');
  });

  it('label a stage button with its state and, once won, its stars', () => {
    expect(stageLabel(3, 'won', 2)).toBe('Stage 3, won, 2 stars');
    expect(stageLabel(3, 'won', 1)).toBe('Stage 3, won, 1 star');
    expect(stageLabel(4, 'open', undefined)).toBe('Stage 4, open');
    expect(stageLabel(5, 'locked', undefined)).toBe('Stage 5, locked');
  });

  it('show the stars won out of the total on the Tumble button and say the same to a screen reader', () => {
    expect(tumbleStarsText(7, 63)).toBe('★ 7/63');
    expect(tumbleButtonLabel(7, 63)).toBe('Tumble, 7 of 63 stars');
    expect(tumbleButtonLabel(0, 63)).toBe('Tumble');
  });

  it('say what is held and what follows, with the end of the discs', () => {
    expect(holdText(4, 2)).toBe('Holding a 4, then a 2.');
    expect(holdText(8, 3)).toBe('Holding an 8, then a 3.');
    expect(holdText(5, 0)).toBe('Holding a 5. Then no more.');
    expect(holdText(0, 0)).toBe('No discs left.');
  });

  it('say a merge, a chain, a burst and the danger line briefly', () => {
    expect(mergeText(6, 1)).toBe('Made a 6.');
    expect(mergeText(8, 3)).toBe('Chain 3. Made an 8.');
    expect(burstText(5)).toBe('Ten bursts. 5 discs cleared.');
    expect(burstText(1)).toBe('Ten bursts. 1 disc cleared.');
    expect(dangerText(true)).toBe('Danger: a disc is over the line.');
    expect(dangerText(false)).toBe('Clear of the line.');
  });

  it('title a lost stage by how it was lost and say how much of the goal was made', () => {
    expect(lostTitleText('overflow')).toBe('The jar overflowed');
    expect(lostTitleText('out-of-discs')).toBe('Out of discs');
    expect(stageMadeText({ count: 2 }, 1)).toBe('Made 1 of 2.');
    expect(stageMadeText({ count: 1 }, 0)).toBe('Made 0 of 1.');
  });

  it('say what the jar is and how to play it, and how a stage opens', () => {
    expect(jarLabelText('Stage 2 jar')).toBe(
      'Stage 2 jar. Left and Right move the disc, Down drops it straight, A and D turn a throw, W and S set its power, Space or Enter throws it once aimed or drops it, R restarts, Escape cancels an aim or leaves.',
    );
    expect(jarLabelText('Stage 5 jar', 'Obstacles: a shelf, middle.')).toContain('Stage 5 jar. Obstacles: a shelf, middle. Left and Right move the disc');
    expect(stageOpenText(2, 'Make a 7', 18)).toBe('Stage 2. Make a 7. 18 discs.');
    expect(trickOpenText('Bank', 'Make a 6', 3)).toBe('Trick shot Bank. Make a 6. 3 discs.');
  });

  it('label a trick shot button with its state and, once won, its stars', () => {
    expect(trickLabel('Bank', 'won', 3)).toBe('Trick shot Bank, won, 3 stars');
    expect(trickLabel('Bank', 'won', 1)).toBe('Trick shot Bank, won, 1 star');
    expect(trickLabel('Needle', 'open', undefined)).toBe('Trick shot Needle, open');
    expect(trickLabel('Lob', 'locked', undefined)).toBe('Trick shot Lob, locked');
  });

  it('say a throw in plain words: its direction from straight down, its side, and its power', () => {
    expect(aimText(90, 0.6)).toBe('Aiming straight down, power 60 percent.');
    expect(aimText(120, 0.85)).toBe('Aiming 30 degrees left of down, power 85 percent.');
    expect(aimText(61, 1)).toBe('Aiming 29 degrees right of down, power 100 percent.');
    expect(aimText(91, 0.1)).toBe('Aiming 1 degree left of down, power 10 percent.');
    expect(aimText(180, 0.5)).toBe('Aiming level to the left, power 50 percent.');
    expect(aimText(0, 0.5)).toBe('Aiming level to the right, power 50 percent.');
    expect(aimText(-45, 0.3)).toBe('Aiming 45 degrees right of up, power 30 percent.');
    expect(aimText(-135, 0.3)).toBe('Aiming 45 degrees left of up, power 30 percent.');
  });

  it('describe the obstacles of a jar in one sentence, by kind and place, left to right', () => {
    const shelf = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2, r: 2 });
    expect(obstaclesText([], 100)).toBe('');
    expect(obstaclesText([shelf(46, 104, 102, 104)], 100)).toBe('Obstacles: a shelf, lower right.');
    expect(obstaclesText([shelf(40, 30, 60, 30)], 100)).toBe('Obstacles: a shelf, upper.');
    expect(obstaclesText([shelf(40, 75, 60, 75)], 100)).toBe('Obstacles: a shelf, middle.');
    expect(obstaclesText([shelf(10, 60, 40, 100)], 100)).toBe('Obstacles: a ramp, left.');
    expect(obstaclesText([shelf(50, 60, 50, 150)], 100)).toBe('Obstacles: a divider, lower.');
    expect(obstaclesText([shelf(90, 20, 90, 20), shelf(10, 20, 10, 20)], 100)).toBe('Obstacles: a peg, upper left; and a peg, upper right.');
    expect(obstaclesText([shelf(60, 120, 100, 120), shelf(4, 16, 4, 16), shelf(50, 80, 50, 140)], 100)).toBe('Obstacles: a peg, upper left; a divider, lower; and a shelf, lower right.');
  });

  it('sum an endless run up as its tens and highest number', () => {
    expect(tumbleTotalsText(2, 10)).toBe('2 tens made. Highest number: 10.');
    expect(tumbleTotalsText(1, 9)).toBe('1 ten made. Highest number: 9.');
  });
});
