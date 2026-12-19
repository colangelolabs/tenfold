import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_PROGRESS, recordEndless, recordFlow, recordSolve, recordStage } from '../src/progress.ts';
import { loadProgress } from '../src/storage.ts';

const v1 = '{"solved":2,"best":{},"daily":{}}';
const v2 = JSON.stringify(recordSolve(EMPTY_PROGRESS, 7, '46/..', 5, 2));
const v2Progress = recordSolve(EMPTY_PROGRESS, 7, '46/..', 5, 2);

const stubStorage = (items: Record<string, string>) =>
  vi.stubGlobal('localStorage', { getItem: (key: string) => items[key] ?? null });

afterEach(() => vi.unstubAllGlobals());

describe('loadProgress', () => {
  it('reads the earlier format when only it is saved', () => {
    stubStorage({ 'tenfold:progress:v1': v1 });
    expect(loadProgress().solved).toEqual([1, 2]);
  });

  it('reads the current format when only it is saved', () => {
    stubStorage({ 'tenfold:progress:v2': v2 });
    expect(loadProgress()).toEqual(v2Progress);
  });

  it('reads the best Flow round saved with it, and 0 from a save without one', () => {
    stubStorage({ 'tenfold:progress:v2': JSON.stringify(recordFlow(recordSolve(EMPTY_PROGRESS, 7, '46/..', 5, 2), 4)) });
    expect(loadProgress()).toEqual({ ...v2Progress, flowBest: 4 });
    stubStorage({ 'tenfold:progress:v2': '{"solved":[7],"best":{"46/..":5},"daily":{},"stars":{"46/..":2},"dailyStars":{}}' });
    expect(loadProgress()).toEqual(v2Progress);
  });

  it('reads the Tumble stars and the endless best saved with it, and none from a save without them', () => {
    const tumble = recordEndless(recordStage(v2Progress, 3, 2), 1500);
    stubStorage({ 'tenfold:progress:v2': JSON.stringify(tumble) });
    expect(loadProgress()).toEqual({ ...v2Progress, tumbleStars: { '3': 2 }, tumbleBest: 1500 });
    stubStorage({ 'tenfold:progress:v2': '{"solved":[7],"best":{"46/..":5},"daily":{},"stars":{"46/..":2},"dailyStars":{},"flowBest":0}' });
    expect(loadProgress()).toEqual(v2Progress);
  });

  it('prefers the current format when both are saved', () => {
    stubStorage({ 'tenfold:progress:v1': v1, 'tenfold:progress:v2': v2 });
    expect(loadProgress()).toEqual(v2Progress);
  });

  it('gives empty progress for a corrupt current save, without falling back to the earlier one', () => {
    stubStorage({ 'tenfold:progress:v1': v1, 'tenfold:progress:v2': 'not json' });
    expect(loadProgress()).toEqual(EMPTY_PROGRESS);
  });

  it('gives empty progress when nothing is saved', () => {
    stubStorage({});
    expect(loadProgress()).toEqual(EMPTY_PROGRESS);
  });

  it('gives empty progress when storage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
    });
    expect(loadProgress()).toEqual(EMPTY_PROGRESS);
  });
});
