import { describe, expect, it } from 'vitest';
import { dailyIndex, dailyStreak, msUntilNextDaily, utcDate } from '../src/engine/daily.ts';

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

describe('dailyStreak', () => {
  it('counts the consecutive dates solved ending today', () => {
    expect(dailyStreak(['2026-12-02'], '2026-12-02')).toBe(1);
    expect(dailyStreak(['2026-11-30', '2026-12-01', '2026-12-02'], '2026-12-02')).toBe(3);
  });

  it('ends yesterday while today is unsolved, and is 0 once a day is missed', () => {
    expect(dailyStreak(['2026-12-01', '2026-11-30'], '2026-12-02')).toBe(2);
    expect(dailyStreak(['2026-11-30'], '2026-12-02')).toBe(0);
    expect(dailyStreak([], '2026-12-02')).toBe(0);
  });

  it('stops at a gap and ignores later dates', () => {
    expect(dailyStreak(['2026-11-28', '2026-11-30', '2026-12-01', '2026-12-02'], '2026-12-02')).toBe(3);
    expect(dailyStreak(['2026-12-02', '2026-12-03'], '2026-12-02')).toBe(1);
  });

  it('runs across month, year and leap-day boundaries', () => {
    expect(dailyStreak(['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02'], '2026-01-02')).toBe(4);
    expect(dailyStreak(['2026-02-28', '2026-03-01'], '2026-03-01')).toBe(2);
    expect(dailyStreak(['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01')).toBe(3);
    expect(dailyStreak(['2026-01-31', '2026-02-01'], '2026-02-01')).toBe(2);
  });
});

describe('msUntilNextDaily', () => {
  it('counts down to the next UTC midnight', () => {
    expect(msUntilNextDaily(new Date('2026-12-02T23:59:59Z'))).toBe(1000);
    expect(msUntilNextDaily(new Date('2026-12-02T00:00:00Z'))).toBe(86_400_000);
    expect(msUntilNextDaily(new Date('2026-12-31T12:00:00Z'))).toBe(43_200_000);
  });
});
