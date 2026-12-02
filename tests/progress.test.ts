import { describe, expect, it } from 'vitest';
import { EMPTY_PROGRESS, isUnlocked, parseProgress, recordDaily, recordSolve } from '../src/progress.ts';
import { resultText } from '../src/share.ts';
import { outcomeText, starsText } from '../src/text.ts';

describe('parseProgress', () => {
  it('gives empty progress for nothing, bad JSON and the wrong shape', () => {
    for (const text of [null, '', 'not json', '[]', 'null', '7', '{}', '{"solved":"3","best":{},"daily":{}}', '{"solved":3,"best":[],"daily":{}}', '{"solved":-1,"best":{},"daily":{}}', '{"solved":1.5,"best":{},"daily":{}}']) {
      expect(parseProgress(text)).toEqual(EMPTY_PROGRESS);
    }
  });

  it('reads what it wrote', () => {
    const saved = recordDaily(recordSolve(EMPTY_PROGRESS, 4, '46/..', 3), '2026-12-02', 9);
    expect(parseProgress(JSON.stringify(saved))).toEqual(saved);
  });

  it('drops entries with a bad key or a bad count and keeps the rest', () => {
    const text = JSON.stringify({
      solved: 2,
      best: { '46/..': 3, '<script>': 4, '12/..': 0, '23/..': 'x', '34/..': 2.5 },
      daily: { '2026-12-02': 7, today: 1 },
    });
    expect(parseProgress(text)).toEqual({ solved: 2, best: { '46/..': 3 }, daily: { '2026-12-02': 7 } });
  });

  it('keeps the valid entries of a record that holds an invalid one or more than the cap', () => {
    const one = parseProgress(JSON.stringify({ solved: 3, best: { '46/..': 3, bad: 2 }, daily: { '2026-12-01': 5, '2026-12-02': 'x' } }));
    expect(one).toEqual({ solved: 3, best: { '46/..': 3 }, daily: { '2026-12-01': 5 } });
    const best = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [(i + 1024).toString(2).replace(/0/g, '.').replace(/1/g, '5'), 1]));
    const read = parseProgress(JSON.stringify({ solved: 7, best, daily: { '2026-12-02': 4 } }));
    expect(read.solved).toBe(7);
    expect(Object.keys(read.best)).toHaveLength(1000);
    expect(read.daily).toEqual({ '2026-12-02': 4 });
  });

  it('refuses text that is far too large', () => {
    expect(parseProgress(' '.repeat(300_000))).toEqual(EMPTY_PROGRESS);
  });
});

describe('unlocking and records', () => {
  it('opens level 1 and then one level past the highest solved', () => {
    expect(isUnlocked(EMPTY_PROGRESS, 1)).toBe(true);
    expect(isUnlocked(EMPTY_PROGRESS, 2)).toBe(false);
    const solved = recordSolve(EMPTY_PROGRESS, 1, '46', 1);
    expect(isUnlocked(solved, 2)).toBe(true);
    expect(isUnlocked(solved, 3)).toBe(false);
  });

  it('never lowers the highest solved level, and keeps the fewest swipes', () => {
    const high = recordSolve(EMPTY_PROGRESS, 5, 'a', 8);
    const replayed = recordSolve(recordSolve(high, 2, 'b', 4), 5, 'a', 6);
    expect(replayed.solved).toBe(5);
    expect(replayed.best).toEqual({ a: 6, b: 4 });
    expect(recordSolve(replayed, 5, 'a', 9).best.a).toBe(6);
    expect(recordDaily(recordDaily(EMPTY_PROGRESS, '2026-12-02', 5), '2026-12-02', 7).daily).toEqual({ '2026-12-02': 5 });
  });

  it('keeps solved and the level bests when the 1,001st daily is recorded, dropping the oldest date', () => {
    let progress = recordSolve(EMPTY_PROGRESS, 12, '46/..', 3);
    const date = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    for (let i = 0; i < 1001; i++) progress = recordDaily(progress, date(i), 5);
    expect(Object.keys(progress.daily)).toHaveLength(1000);
    expect(progress.daily[date(0)]).toBeUndefined();
    expect(progress.daily[date(1000)]).toBe(5);
    const read = parseProgress(JSON.stringify(progress));
    expect(read).toEqual(progress);
    expect(read.solved).toBe(12);
    expect(read.best).toEqual({ '46/..': 3 });
  });
});

describe('words', () => {
  it('writes the daily result on three lines', () => {
    expect(resultText({ date: '2026-12-02', swipes: 9, par: 7, stars: 2 })).toBe('Tenfold daily 2026-12-02\nSolved in 9 swipes (par 7)\n★★☆');
    expect(resultText({ date: '2026-12-02', swipes: 1, par: 1, stars: 3 })).toContain('Solved in 1 swipe (par 1)');
  });

  it('draws stars and describes outcomes', () => {
    expect(starsText(1)).toBe('★☆☆');
    expect(outcomeText({ kind: 'refused', reason: 'too-large', sum: 12 })).toBe('Refused: the sum would be 12.');
    expect(outcomeText({ kind: 'merge', from: { row: 0, col: 0 }, to: { row: 0, col: 1 }, sum: 7 })).toBe('Merged into 7.');
  });
});
