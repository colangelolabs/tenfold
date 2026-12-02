import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_PROGRESS, recordSolve } from '../src/progress.ts';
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
