import { describe, expect, it } from 'vitest';
import { dailyIndex, utcDate } from '../src/engine/daily.ts';

describe('utcDate', () => {
  it('is the UTC calendar date of a moment', () => {
    expect(utcDate(new Date('2026-12-02T23:59:59Z'))).toBe('2026-12-02');
    expect(utcDate(new Date('2026-12-03T00:00:00Z'))).toBe('2026-12-03');
  });
});

describe('dailyIndex', () => {
  it('counts whole days since the Unix epoch, modulo the pool', () => {
    expect(dailyIndex('1970-01-01', 100)).toBe(0);
    expect(dailyIndex('1970-01-02', 100)).toBe(1);
    expect(dailyIndex('1970-04-11', 100)).toBe(0);
    expect(dailyIndex('1969-12-31', 100)).toBe(99);
  });

  it('is stable for a date', () => {
    expect(dailyIndex('2026-12-02', 100)).toBe(dailyIndex('2026-12-02', 100));
  });

  it('differs on consecutive days, across month and year ends', () => {
    let date = new Date('2026-01-01T00:00:00Z');
    let previous = dailyIndex(utcDate(date), 100);
    for (let day = 0; day < 800; day++) {
      date = new Date(date.getTime() + 86_400_000);
      const index = dailyIndex(utcDate(date), 100);
      expect(index).not.toBe(previous);
      previous = index;
    }
  });

  it('refuses a date it cannot read', () => {
    expect(() => dailyIndex('soon', 100)).toThrow(RangeError);
  });
});
