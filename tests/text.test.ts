import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { parseBoard } from '../src/engine/board.ts';
import { dropText, flowTotalsText, legendText, lineUnder, roundNoticeText } from '../src/text.ts';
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
