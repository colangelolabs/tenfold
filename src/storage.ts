/** Persistence in localStorage; every access tolerates storage being unavailable. */
import { parseProgress, parseProgressV1, type Progress } from './progress.ts';

const MUTE_KEY = 'tenfold:muted';
const PROGRESS_KEY = 'tenfold:progress:v2';
const PROGRESS_KEY_V1 = 'tenfold:progress:v1';
const LEGACY_PREFIX = 'tenfold:best:';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or a full quota: the value is simply not kept.
  }
}

/** The saved progress, or the earlier format's when nothing is saved in the current one. */
export function loadProgress(): Progress {
  const saved = read(PROGRESS_KEY);
  return saved === null ? parseProgressV1(read(PROGRESS_KEY_V1)) : parseProgress(saved);
}

export function saveProgress(progress: Progress): void {
  write(PROGRESS_KEY, JSON.stringify(progress));
}

export const loadMuted = (): boolean => read(MUTE_KEY) === '1';

export function saveMuted(muted: boolean): void {
  write(MUTE_KEY, muted ? '1' : '0');
}

/** Removes the best scores saved under the earlier `tenfold:best:` keys. */
export function dropLegacyScores(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(LEGACY_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Storage is unavailable: there is nothing to remove.
  }
}
