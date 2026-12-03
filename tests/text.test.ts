import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { parseBoard } from '../src/engine/board.ts';
import { legendText, lineUnder } from '../src/text.ts';
import { board, mechanicsOf } from './helpers.ts';

describe('legendText', () => {
  it('names a stone, a frozen tile, a wild tile and a doubling tile, each in its own words', () => {
    expect(legendText(board('4#6'))).toMatch(/^Stone: /);
    expect(legendText(board('4a6'))).toMatch(/^Frozen: /);
    expect(legendText(board('4*6'))).toMatch(/^Star: /);
    expect(legendText(board('4D6'))).toMatch(/^×2: /);
  });

  it('says a stone and an unused wild or doubling tile may stay', () => {
    expect(legendText(board('#'))).toContain('may stay');
    expect(legendText(board('*'))).toContain('unused');
    expect(legendText(board('D'))).toContain('may stay');
  });

  it('names every kind present once, in the order the levels introduce them', () => {
    const text = legendText(board('#a*D', '#a*D'));
    expect(text.match(/Stone:/g)).toHaveLength(1);
    expect(text.indexOf('Stone')).toBeLessThan(text.indexOf('Frozen'));
    expect(text.indexOf('Frozen')).toBeLessThan(text.indexOf('Star'));
    expect(text.indexOf('Star')).toBeLessThan(text.indexOf('×2'));
    expect(legendText(board('*#'))).toBe(`${legendText(board('#'))} ${legendText(board('*'))}`);
  });

  it('names only the kinds present', () => {
    const text = legendText(board('#4', '6a'));
    expect(text).toContain('Stone');
    expect(text).toContain('Frozen');
    expect(text).not.toContain('Star');
    expect(text).not.toContain('×2');
  });

  it('is empty for a plain board and for one with walls alone', () => {
    expect(legendText(board('46'))).toBe('');
    expect(legendText(board('4X6', '...'))).toBe('');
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
