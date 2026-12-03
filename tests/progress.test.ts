import { describe, expect, it } from 'vitest';
import { levelKey } from '../src/engine/board.ts';
import { dailyStreak } from '../src/engine/daily.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { LEVELS } from '../src/levels/levels.ts';
import { EMPTY_PROGRESS, levelState, nextLevel, parseProgress, parseProgressV1, type Progress, recordDaily, recordFlow, recordSolve, recordSweep } from '../src/progress.ts';
import { resultText } from '../src/share.ts';
import { cellText, clockText, outcomeText, starsText } from '../src/text.ts';

const solve = (progress: Progress, number: number, swipes = 3, stars = 3) => recordSolve(progress, number, `k${number}`, swipes, stars);
const solveAll = (numbers: number[]) => numbers.reduce((progress, number) => solve(progress, number), EMPTY_PROGRESS);
const states = (progress: Progress, total: number) => Array.from({ length: total }, (_, i) => levelState(progress, i + 1));

describe('parseProgress', () => {
  it('gives empty progress for nothing, bad JSON and the wrong shape', () => {
    const wrong = [
      null,
      '',
      'not json',
      '[]',
      'null',
      '7',
      '{}',
      '{"solved":3,"best":{},"daily":{},"stars":{},"dailyStars":{}}',
      '{"solved":"3","best":{},"daily":{},"stars":{},"dailyStars":{}}',
      '{"solved":[],"best":[],"daily":{},"stars":{},"dailyStars":{}}',
      '{"solved":[],"best":{},"daily":{},"stars":{}}',
    ];
    for (const text of wrong) expect(parseProgress(text)).toEqual(EMPTY_PROGRESS);
  });

  it('reads what it wrote', () => {
    const saved = recordDaily(recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2), '2026-12-02', 9, 1);
    expect(parseProgress(JSON.stringify(saved))).toEqual(saved);
  });

  it('drops entries with a bad key, count or star count and keeps the rest', () => {
    const text = JSON.stringify({
      solved: [3, 1, 3, 0, -2, 1.5, 'x', 1001, null],
      best: { '46/..': 3, '<script>': 4, '12/..': 0, '23/..': 'x', '34/..': 2.5 },
      daily: { '2026-12-02': 7, today: 1 },
      stars: { '46/..': 2, '55/..': 4, '66/..': 0 },
      dailyStars: { '2026-12-02': 3, '2026-12-03': 9, soon: 1 },
    });
    expect(parseProgress(text)).toEqual({
      solved: [1, 3],
      best: { '46/..': 3 },
      daily: { '2026-12-02': 7 },
      stars: { '46/..': 2 },
      dailyStars: { '2026-12-02': 3 },
      flowBest: 0,
      sweepBest: 0,
      sweepBestTile: 0,
    });
  });

  it('holds the caps on entries', () => {
    const best = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [(i + 1024).toString(2).replace(/0/g, '.').replace(/1/g, '5'), 1]));
    const read = parseProgress(JSON.stringify({ solved: Array.from({ length: 5000 }, (_, i) => i), best, daily: { '2026-12-02': 4 }, stars: {}, dailyStars: {} }));
    expect(read.solved).toHaveLength(1000);
    expect(Object.keys(read.best)).toHaveLength(1000);
    expect(read.daily).toEqual({ '2026-12-02': 4 });
  });

  it('refuses text that is far too large', () => {
    expect(parseProgress(' '.repeat(300_000))).toEqual(EMPTY_PROGRESS);
  });
});

describe('the best Flow round', () => {
  const saved = (flowBest: unknown) => JSON.stringify({ ...recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2), flowBest });

  it('is read back with the rest of the progress', () => {
    const progress = recordFlow(recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2), 6);
    expect(parseProgress(JSON.stringify(progress))).toEqual(progress);
    expect(parseProgress(JSON.stringify(progress)).flowBest).toBe(6);
  });

  it('is 0 when a save from before Flow has none', () => {
    const { flowBest, ...before } = recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2);
    expect(flowBest).toBe(0);
    expect(parseProgress(JSON.stringify(before))).toEqual(recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2));
  });

  it('is 0 for a bad stored value, and the other progress stays', () => {
    for (const bad of ['7', 0, -3, 2.5, 1001, null, [], {}, true]) {
      const read = parseProgress(saved(bad));
      expect(read.flowBest, JSON.stringify(bad)).toBe(0);
      expect(read.solved).toEqual([4]);
      expect(read.best).toEqual({ '46/..': 3 });
    }
  });

  it('is kept as the highest round reached', () => {
    const progress = [3, 7, 5, 7].reduce(recordFlow, EMPTY_PROGRESS);
    expect(progress.flowBest).toBe(7);
    expect(recordFlow(progress, 1).flowBest).toBe(7);
  });

  it('leaves the levels and dailies alone', () => {
    const before = recordDaily(recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2), '2026-12-02', 9, 1);
    expect(recordFlow(before, 4)).toEqual({ ...before, flowBest: 4 });
  });
});

describe('the best Sweep score and tile', () => {
  const base = recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2);
  const saved = (fields: Record<string, unknown>) => JSON.stringify({ ...base, ...fields });

  it('are read back with the rest of the progress', () => {
    const progress = recordSweep(base, 1240, 80);
    expect(parseProgress(JSON.stringify(progress))).toEqual(progress);
    expect(parseProgress(JSON.stringify(progress))).toMatchObject({ sweepBest: 1240, sweepBestTile: 80 });
  });

  it('are 0 when a save from before Sweep has none, and the rest loads as it was', () => {
    const { sweepBest, sweepBestTile, ...before } = base;
    expect([sweepBest, sweepBestTile]).toEqual([0, 0]);
    expect(parseProgress(JSON.stringify(before))).toEqual(base);
    expect(parseProgress(JSON.stringify({ ...before, flowBest: 5 }))).toEqual({ ...base, flowBest: 5 });
  });

  it('are 0 for a bad stored score, and the other progress stays', () => {
    for (const bad of ['7', 0, -3, 2.5, 100_000_001, null, [], {}, true]) {
      const read = parseProgress(saved({ sweepBest: bad, sweepBestTile: 40 }));
      expect(read.sweepBest, JSON.stringify(bad)).toBe(0);
      expect(read.sweepBestTile).toBe(40);
      expect(read.solved).toEqual([4]);
      expect(read.best).toEqual({ '46/..': 3 });
    }
  });

  it('are 0 for a stored tile that no gold tile can be', () => {
    for (const bad of ['80', 0, -10, 5, 10.5, 30, 100, 15, 2 ** 40, null, [], {}, true]) {
      const read = parseProgress(saved({ sweepBest: 500, sweepBestTile: bad }));
      expect(read.sweepBestTile, JSON.stringify(bad)).toBe(0);
      expect(read.sweepBest).toBe(500);
    }
    for (const good of [10, 20, 40, 160, 640, 10 * 2 ** 20]) expect(parseProgress(saved({ sweepBestTile: good })).sweepBestTile).toBe(good);
  });

  it('keep the highest of each over runs, apart from each other', () => {
    const progress = recordSweep(recordSweep(recordSweep(EMPTY_PROGRESS, 900, 80), 1500, 40), 400, 160);
    expect([progress.sweepBest, progress.sweepBestTile]).toEqual([1500, 160]);
    expect(recordSweep(progress, 10, 10)).toEqual(progress);
  });

  it('leave the levels, the dailies and Flow alone', () => {
    const before = recordFlow(recordDaily(base, '2026-12-02', 9, 1), 3);
    expect(recordSweep(before, 300, 40)).toEqual({ ...before, sweepBest: 300, sweepBestTile: 40 });
  });
});

describe('board keys', () => {
  it('read the symbol of every tile kind, a wall and a stone', () => {
    const saved = recordSolve(EMPTY_PROGRESS, 61, 'aX*D#/1.i/9.5', 5, 2);
    expect(parseProgress(JSON.stringify(saved))).toEqual(saved);
  });

  it('drop a key with a symbol no board has', () => {
    const best = { 'j.': 1, 'Z.': 1, 'x.': 1, '?.': 1, '0.': 1, ' .': 1 };
    expect(parseProgress(JSON.stringify({ solved: [], best, daily: {}, stars: best, dailyStars: {} }))).toEqual(EMPTY_PROGRESS);
  });

  it('take the text of every shipped level and daily board', () => {
    for (const level of [...LEVELS, ...DAILY_POOL]) {
      const saved = recordSolve(EMPTY_PROGRESS, 1, levelKey(level), 5, 2);
      expect(parseProgress(JSON.stringify(saved)), levelKey(level)).toEqual(saved);
    }
  });
});

describe('progress saved on earlier boards', () => {
  const EARLIER = '7.7/3../..3';
  const first = levelKey(LEVELS[0]);

  it('keeps the solved levels and gives no level a best or stars earned on another board', () => {
    expect(LEVELS.map(levelKey)).not.toContain(EARLIER);
    const saved = { solved: [1, 2, 3, 4, 5], best: { [EARLIER]: 3, [first]: 1 }, daily: {}, stars: { [EARLIER]: 3, [first]: 2 }, dailyStars: {} };
    const read = parseProgress(JSON.stringify(saved));
    expect(read.solved).toEqual([1, 2, 3, 4, 5]);
    expect(levelState(read, 5)).toBe('solved');
    for (const level of LEVELS) {
      const key = levelKey(level);
      expect(read.best[key], key).toBe(key === first ? 1 : undefined);
      expect(read.stars[key], key).toBe(key === first ? 2 : undefined);
    }
  });

  it('records a new solve under the text of its board and keeps the old records beside it', () => {
    const solved = recordSolve(parseProgress(JSON.stringify({ solved: [1], best: { [EARLIER]: 3 }, daily: {}, stars: { [EARLIER]: 3 }, dailyStars: {} })), 2, levelKey(LEVELS[1]), 2, 3);
    expect(solved.best).toEqual({ [EARLIER]: 3, [levelKey(LEVELS[1])]: 2 });
    expect(solved.solved).toEqual([1, 2]);
  });
});

describe('parseProgressV1', () => {
  it('reads solved n as levels 1 to n and carries bests and dailies over', () => {
    const read = parseProgressV1('{"solved":4,"best":{"46/..":3},"daily":{"2026-12-02":7}}');
    expect(read).toEqual({ solved: [1, 2, 3, 4], best: { '46/..': 3 }, daily: { '2026-12-02': 7 }, stars: {}, dailyStars: {}, flowBest: 0, sweepBest: 0, sweepBestTile: 0 });
    expect(parseProgressV1('{"solved":0,"best":{},"daily":{}}')).toEqual(EMPTY_PROGRESS);
  });

  it('drops bad entries and gives nothing for bad input, never throwing', () => {
    expect(parseProgressV1('{"solved":2,"best":{"46/..":3,"<x>":1,"12":0},"daily":{"soon":2}}')).toEqual({
      ...EMPTY_PROGRESS,
      solved: [1, 2],
      best: { '46/..': 3 },
    });
    for (const text of [null, '', 'not json', '[]', 'null', '{}', '{"solved":"3","best":{},"daily":{}}', '{"solved":-1,"best":{},"daily":{}}', '{"solved":1.5,"best":{},"daily":{}}', '{"solved":1e9,"best":{},"daily":{}}', '{"solved":3,"best":[],"daily":{}}']) {
      expect(parseProgressV1(text)).toEqual(EMPTY_PROGRESS);
    }
  });
});

describe('open and locked levels', () => {
  it('opens the first three levels when nothing is solved', () => {
    expect(states(EMPTY_PROGRESS, 6)).toEqual(['open', 'open', 'open', 'locked', 'locked', 'locked']);
  });

  it('opens the next unsolved level as each is solved', () => {
    expect(states(solveAll([1]), 6)).toEqual(['solved', 'open', 'open', 'open', 'locked', 'locked']);
    expect(states(solveAll([2]), 6)).toEqual(['open', 'solved', 'open', 'open', 'locked', 'locked']);
  });

  it('keeps skipped levels open and counts only unsolved levels before a level', () => {
    expect(states(solveAll([3, 4, 5]), 8)).toEqual(['open', 'open', 'solved', 'solved', 'solved', 'open', 'locked', 'locked']);
    expect(states(solveAll([1, 2, 3, 5]), 8)).toEqual(['solved', 'solved', 'solved', 'open', 'solved', 'open', 'open', 'locked']);
  });

  it('leaves no level locked once all are solved', () => {
    expect(states(solveAll([1, 2, 3, 4, 5, 6]), 6)).toEqual(Array(6).fill('solved'));
  });

  it('goes next to the next open unsolved level, else back to the first one', () => {
    expect(nextLevel(solveAll([1]), 1, 10)).toBe(2);
    expect(nextLevel(solveAll([1, 2, 3]), 3, 10)).toBe(4);
    expect(nextLevel(solveAll([3]), 3, 10)).toBe(4);
    expect(nextLevel(solveAll([1, 2, 4]), 1, 10)).toBe(3);
    expect(nextLevel(solveAll([3, 4, 5, 6]), 6, 10)).toBe(7);
    expect(nextLevel(solveAll([1, 2, 3, 4, 6, 8]), 8, 8)).toBe(5);
    expect(nextLevel(solveAll([1, 2, 3, 4, 5]), 5, 5)).toBeUndefined();
  });
});

describe('records', () => {
  it('keeps every solved level once, in order, and the fewest swipes and most stars', () => {
    const high = solve(EMPTY_PROGRESS, 5, 8, 2);
    const replayed = solve(solve(solve(high, 2, 4, 3), 5, 6, 1), 5, 9, 1);
    expect(replayed.solved).toEqual([2, 5]);
    expect(replayed.best).toEqual({ k2: 4, k5: 6 });
    expect(replayed.stars).toEqual({ k2: 3, k5: 2 });
    expect(recordDaily(recordDaily(EMPTY_PROGRESS, '2026-12-02', 5, 3), '2026-12-02', 7, 1)).toMatchObject({
      daily: { '2026-12-02': 5 },
      dailyStars: { '2026-12-02': 3 },
    });
  });

  it('keeps solved and the level bests when the 1,001st daily is recorded, dropping the oldest date', () => {
    let progress = recordSolve(EMPTY_PROGRESS, 12, '46/..', 3, 3);
    const date = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    for (let i = 0; i < 1001; i++) progress = recordDaily(progress, date(i), 5, 2);
    expect(Object.keys(progress.daily)).toHaveLength(1000);
    expect(Object.keys(progress.dailyStars)).toHaveLength(1000);
    expect(progress.daily[date(0)]).toBeUndefined();
    expect(progress.daily[date(1000)]).toBe(5);
    const read = parseProgress(JSON.stringify(progress));
    expect(read).toEqual(progress);
    expect(read.solved).toEqual([12]);
    expect(read.best).toEqual({ '46/..': 3 });
  });
});

describe('the daily streak', () => {
  it('counts up to the 1,000 dates a save keeps', () => {
    const start = Date.UTC(2023, 0, 1);
    const dates = Array.from({ length: 1200 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
    const saved = dates.reduce((progress, date) => recordDaily(progress, date, 3, 3), EMPTY_PROGRESS);
    expect(dailyStreak(Object.keys(saved.daily), dates[1199])).toBe(1000);
  }, 20_000);
});

describe('words', () => {
  it('writes the daily result on three lines', () => {
    expect(resultText({ date: '2026-12-02', swipes: 9, par: 7, stars: 2, streak: 0 })).toBe('Tenfold daily 2026-12-02\nSolved in 9 swipes (par 7)\n★★☆');
    expect(resultText({ date: '2026-12-02', swipes: 1, par: 1, stars: 3, streak: 0 })).toContain('Solved in 1 swipe (par 1)');
  });

  it('adds the streak to the daily result from 2 days', () => {
    const result = { date: '2026-12-02', swipes: 9, par: 7, stars: 2 };
    expect(resultText({ ...result, streak: 1 })).toBe(resultText({ ...result, streak: 0 }));
    expect(resultText({ ...result, streak: 2 })).toBe('Tenfold daily 2026-12-02\nSolved in 9 swipes (par 7)\n★★☆\n2-day streak');
    expect(resultText({ ...result, streak: 12 }).endsWith('\n12-day streak')).toBe(true);
  });

  it('writes a clock face', () => {
    expect(clockText(3_723_000)).toBe('01:02:03');
    expect(clockText(1)).toBe('00:00:01');
    expect(clockText(-5)).toBe('00:00:00');
  });

  it('names what a cell holds', () => {
    expect([0, -1, -2, -3, -4, 5, 14].map(cellText)).toEqual(['empty', 'stone', 'wall', 'wild tile', 'doubling tile', 'tile 5', 'frozen tile 5']);
  });

  it('describes a swipe that joins, doubles, thaws or slides to meet', () => {
    const [from, to] = [{ row: 0, col: 0 }, { row: 0, col: 3 }];
    expect(outcomeText({ kind: 'clear', from, to, broken: [], thawed: [], slid: false })).toBe('Cleared a pair.');
    expect(outcomeText({ kind: 'clear', from, to, broken: [from], thawed: [to, to], slid: true })).toBe('Slid and cleared a pair, broke 1 stone and thawed 2 tiles.');
    expect(outcomeText({ kind: 'double', from, to, value: 6, slid: false })).toBe('Doubled to 6.');
    expect(outcomeText({ kind: 'merge', from, to, sum: 5, slid: true })).toBe('Slid and merged into 5.');
  });

  it('says why a swipe was refused', () => {
    const refusal = (reason: 'no-tile' | 'edge' | 'wall' | 'stone' | 'frozen' | 'no-pair') => outcomeText({ kind: 'refused', reason });
    expect(refusal('wall')).toBe('Refused: a wall is in the way.');
    expect(refusal('frozen')).toBe('Refused: a frozen tile cannot be swiped or joined.');
    expect(refusal('no-pair')).toBe('Refused: those two tiles do not combine.');
    expect(refusal('stone')).toBe('Refused: a stone is in the way.');
    expect(refusal('edge')).toBe('Refused: the edge of the board.');
    expect(refusal('no-tile')).toBe('Refused: there is no tile there.');
  });

  it('draws stars and describes outcomes', () => {
    expect(starsText(1)).toBe('★☆☆');
    expect(outcomeText({ kind: 'refused', reason: 'too-large', sum: 12 })).toBe('Refused: the sum would be 12.');
    expect(outcomeText({ kind: 'merge', from: { row: 0, col: 0 }, to: { row: 0, col: 1 }, sum: 7, slid: false })).toBe('Merged into 7.');
  });
});
