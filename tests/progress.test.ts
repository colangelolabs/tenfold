import { describe, expect, it } from 'vitest';
import { levelKey } from '../src/engine/board.ts';
import { dailyStreak } from '../src/engine/daily.ts';
import { DAILY_POOL } from '../src/levels/daily-pool.ts';
import { LEVELS } from '../src/levels/levels.ts';
import {
  EMPTY_PROGRESS,
  levelState,
  nextLevel,
  nextStage,
  nextTrick,
  parseProgress,
  parseProgressV1,
  type Progress,
  recordDaily,
  recordEndless,
  recordFlow,
  recordSolve,
  recordStage,
  recordTrick,
  stageState,
  trickState,
  tumbleStarCount,
} from '../src/progress.ts';
import { RULES } from '../src/engine/rules.ts';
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
      tumbleStars: {},
      trickStars: {},
      tumbleBest: 0,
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

describe('Tumble progress', () => {
  const base = recordSolve(EMPTY_PROGRESS, 4, '46/..', 3, 2);
  const saved = (extra: Record<string, unknown>) => JSON.stringify({ ...base, ...extra });

  it('is read back with the rest of the progress', () => {
    const progress = recordEndless(recordTrick(recordStage(recordStage(base, 1, 3), 2, 1), 4, 2), 4200);
    expect(parseProgress(JSON.stringify(progress))).toEqual(progress);
    expect(parseProgress(JSON.stringify(progress))).toMatchObject({ tumbleStars: { '1': 3, '2': 1 }, trickStars: { '4': 2 }, tumbleBest: 4200 });
  });

  it('is empty in a save from before Tumble, and the rest loads', () => {
    const { tumbleStars, trickStars, tumbleBest, ...before } = base;
    expect([tumbleStars, trickStars, tumbleBest]).toEqual([{}, {}, 0]);
    expect(parseProgress(JSON.stringify(before))).toEqual(base);
  });

  it('is empty for trick shots in a save made when only stages had stars, and the stage stars load', () => {
    const { trickStars, ...before } = recordStage(base, 2, 3);
    expect(trickStars).toEqual({});
    expect(parseProgress(JSON.stringify(before))).toEqual(recordStage(base, 2, 3));
  });

  it('refuses a malformed value on its own, leaving the rest of the progress', () => {
    for (const bad of ['3', null, [], [1, 2], true]) {
      const read = parseProgress(saved({ tumbleStars: bad, trickStars: bad, tumbleBest: bad }));
      expect([read.tumbleStars, read.trickStars, read.tumbleBest], JSON.stringify(bad)).toEqual([{}, {}, 0]);
      expect([read.solved, read.best]).toEqual([[4], { '46/..': 3 }]);
    }
  });

  it('drops stars for a stage that cannot exist or a count out of range, and keeps the good ones', () => {
    const read = parseProgress(saved({ tumbleStars: { '1': 2, '0': 3, '100': 1, x: 2, '2': 4, '3': 0, '4': 1.5, '5': 3, '07': 1 } }));
    expect(read.tumbleStars).toEqual({ '1': 2, '5': 3 });
  });

  it('refuses trick shot stars the same way: a number that cannot exist or a count out of range goes, the good ones stay, and the stage stars are untouched', () => {
    const read = parseProgress(saved({ tumbleStars: { '2': 1 }, trickStars: { '1': 3, '0': 3, '100': 1, x: 2, '2': 4, '3': 0, '4': 1.5, '9': 2, '07': 1 } }));
    expect(read.trickStars).toEqual({ '1': 3, '9': 2 });
    expect(read.tumbleStars).toEqual({ '2': 1 });
  });

  it('bounds the endless best to a whole score from 1 to a billion', () => {
    for (const [bad, kept] of [[0, 0], [-5, 0], [2.5, 0], ['9', 0], [1e9 + 1, 0], [1e9, 1e9], [1, 1]] as const) expect(parseProgress(saved({ tumbleBest: bad })).tumbleBest, String(bad)).toBe(kept);
    expect(recordEndless(base, 5e9).tumbleBest).toBe(1e9);
  });

  it('keeps the most stars of a stage and the highest endless score', () => {
    const progress = [2, 3, 1].reduce((p, stars) => recordStage(p, 3, stars), base);
    expect(progress.tumbleStars).toEqual({ '3': 3 });
    expect([2, 3, 1].reduce((p, stars) => recordTrick(p, 5, stars), base).trickStars).toEqual({ '5': 3 });
    expect(recordTrick(recordStage(base, 5, 1), 5, 2).tumbleStars).toEqual({ '5': 1 });
    expect([3000, 9000, 500].reduce(recordEndless, base).tumbleBest).toBe(9000);
    expect(recordEndless(base, 100).solved).toEqual([4]);
  });

  it('counts the stars won over both ladders, the stages and the trick shots that exist', () => {
    const progress = recordTrick(recordTrick(recordStage(recordStage(recordStage(base, 1, 3), 2, 2), 13, 3), 1, 2), 10, 3);
    expect(tumbleStarCount(progress, 12, 9)).toBe(7);
    expect(tumbleStarCount(base, 12, 9)).toBe(0);
  });
});

describe('Tumble stages unlocking', () => {
  const won = (...numbers: number[]) => numbers.reduce((p, n) => recordStage(p, n, 1), EMPTY_PROGRESS);
  const states = (progress: Progress, total = 5) => Array.from({ length: total }, (_, i) => stageState(progress, i + 1));

  it('opens only the first stage at the start, with the number of open unwon stages a rule', () => {
    expect(RULES.tumble.openStages).toBe(1);
    expect(states(EMPTY_PROGRESS)).toEqual(['open', 'locked', 'locked', 'locked', 'locked']);
  });

  it('opens the next stage when one is won, and keeps a won stage won', () => {
    expect(states(won(1))).toEqual(['won', 'open', 'locked', 'locked', 'locked']);
    expect(states(won(1, 2, 3))).toEqual(['won', 'won', 'won', 'open', 'locked']);
  });

  it('does not open a stage past an unwon one, and keeps a won stage after a gap open to replay', () => {
    expect(states(won(1, 3))).toEqual(['won', 'open', 'won', 'locked', 'locked']);
  });

  it('goes to the next stage once it is open, and nowhere after the last or a locked one', () => {
    expect(nextStage(won(1), 1, 12)).toBe(2);
    expect(nextStage(EMPTY_PROGRESS, 1, 12)).toBeUndefined();
    expect(nextStage(won(12), 12, 12)).toBeUndefined();
  });
});

describe('Trick shots unlocking', () => {
  const won = (...numbers: number[]) => numbers.reduce((p, n) => recordTrick(p, n, 1), EMPTY_PROGRESS);
  const states = (progress: Progress, total = 5) => Array.from({ length: total }, (_, i) => trickState(progress, i + 1));

  it('opens the first two at the start, with the number open at once a rule', () => {
    expect(RULES.tumble.openTrickShots).toBe(2);
    expect(states(EMPTY_PROGRESS)).toEqual(['open', 'open', 'locked', 'locked', 'locked']);
  });

  it('opens the next unwon one when one is won, so a player stuck on one always has another', () => {
    expect(states(won(1))).toEqual(['won', 'open', 'open', 'locked', 'locked']);
    expect(states(won(2))).toEqual(['open', 'won', 'open', 'locked', 'locked']);
    expect(states(won(1, 2))).toEqual(['won', 'won', 'open', 'open', 'locked']);
    expect(states(won(1, 3))).toEqual(['won', 'open', 'won', 'open', 'locked']);
  });

  it('does not depend on the stage ladder: winning stages opens no trick shot', () => {
    expect(states(recordStage(recordStage(EMPTY_PROGRESS, 1, 3), 2, 3))).toEqual(['open', 'open', 'locked', 'locked', 'locked']);
    expect(stageState(won(1, 2), 2)).toBe('locked');
  });

  it('goes to the next open unwon trick shot after the one just won, else the first from the start, and nowhere when all are won', () => {
    expect(nextTrick(won(1), 1, 9)).toBe(2);
    expect(nextTrick(won(1, 2), 2, 9)).toBe(3);
    expect(nextTrick(won(2, 3), 4, 9)).toBe(1);
    expect(nextTrick(won(...Array.from({ length: 9 }, (_, i) => i + 1)), 9, 9)).toBeUndefined();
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
    expect(read).toEqual({ solved: [1, 2, 3, 4], best: { '46/..': 3 }, daily: { '2026-12-02': 7 }, stars: {}, dailyStars: {}, flowBest: 0, tumbleStars: {}, trickStars: {}, tumbleBest: 0 });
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
