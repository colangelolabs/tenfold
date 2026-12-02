/** Persistence in localStorage; every access tolerates storage being unavailable. */
import type { Mode } from './engine/board';

const MUTE_KEY = 'tenfold:muted';

function bestKey(mode: Mode, seedId: string): string {
  return `tenfold:best:${mode}:${seedId}`;
}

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

export function loadBest(mode: Mode, seedId: string): number {
  const value = Number(read(bestKey(mode, seedId)));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function saveBest(mode: Mode, seedId: string, score: number): void {
  if (score > loadBest(mode, seedId)) write(bestKey(mode, seedId), String(score));
}

export function loadMuted(): boolean {
  return read(MUTE_KEY) === '1';
}

export function saveMuted(muted: boolean): void {
  write(MUTE_KEY, muted ? '1' : '0');
}
