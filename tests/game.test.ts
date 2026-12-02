import { describe, expect, it } from 'vitest';
import { CONFIG, targetFor } from '../src/config';
import { DIR_LIST, type GameState, type Mode } from '../src/engine/board';
import { dailySeed, dailySeedId, utcDate } from '../src/engine/daily';
import { applySwipe, newGame, peekSpawn } from '../src/engine/game';
import { hintGrid } from '../src/engine/hints';
import { hashString, nextInt } from '../src/engine/rng';
import { findRuns, hasLegalSplit } from '../src/engine/split';
import { boardOf, stateFrom } from './helpers';

/** Plays `steps` swipes, each the first valid one found from a rotating starting point. */
function play(mode: Mode, seed: number, steps: number): GameState[] {
  const moves = Array.from({ length: 25 }, (_, i) => DIR_LIST.map((dir) => [Math.floor(i / 5), i % 5, dir] as const)).flat();
  const states = [newGame(mode, seed)];
  for (let step = 0; step < steps && !states[step].over; step++) {
    for (let k = 0; k < moves.length; k++) {
      const [row, col, dir] = moves[(step * 37 + k) % moves.length];
      const result = applySwipe(states[step], row, col, dir);
      if (result.valid) {
        states.push(result.state);
        break;
      }
    }
    if (states.length === step + 1) break;
  }
  return states;
}

describe('target curve', () => {
  it('starts at 10, rises 5 every 250 points and caps at 150', () => {
    expect(targetFor(0)).toBe(10);
    expect(targetFor(249)).toBe(10);
    expect(targetFor(250)).toBe(15);
    expect(targetFor(500)).toBe(20);
    expect(targetFor(250 * 28)).toBe(150);
    expect(targetFor(1_000_000)).toBe(150);
  });
});

describe('seeding', () => {
  it('derives different seeds for different days and modes', () => {
    expect(dailySeed('carry', '2026-12-02')).not.toBe(dailySeed('carry', '2026-12-03'));
    expect(dailySeed('split', '2026-12-02')).not.toBe(dailySeed('split', '2026-12-03'));
    expect(dailySeed('carry', '2026-12-02')).not.toBe(dailySeed('split', '2026-12-02'));
    expect(dailySeed('carry', '2026-12-02')).toBe(hashString('tenfold:carry:2026-12-02'));
  });

  it('names a daily game by its UTC date', () => {
    expect(utcDate(new Date('2026-12-02T23:59:59Z'))).toBe('2026-12-02');
    expect(utcDate(new Date('2026-12-03T00:00:00Z'))).toBe('2026-12-03');
    expect(dailySeedId('2026-12-02')).toBe('daily-2026-12-02');
  });

  it.each<Mode>(['carry', 'split'])('%s: the same seed gives identical boards and results for the same moves', (mode) => {
    const seed = dailySeed(mode, '2026-12-02');
    expect(newGame(mode, seed)).toEqual(newGame(mode, seed));
    const first = play(mode, seed, 20);
    const second = play(mode, seed, 20);
    expect(first.length).toBeGreaterThan(1);
    expect(second).toEqual(first);
  });

  it.each<Mode>(['carry', 'split'])('%s: different seeds give different boards', (mode) => {
    expect(newGame(mode, 1).board).not.toEqual(newGame(mode, 2).board);
  });

  it('draws the carry spawn at the top of the swiped column, whatever the move', () => {
    const start = newGame('carry', 12345);
    const expected = peekSpawn(start);
    const [, rngAfterOne] = nextInt(start.rng, CONFIG.carry.digitMin, CONFIG.carry.digitMax);
    const quiet: { col: number; board0: number; rng: number }[] = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        for (const dir of DIR_LIST) {
          const result = applySwipe(start, row, col, dir);
          if (result.valid && result.waves.length === 0) {
            quiet.push({ col, board0: result.state.board[0][col], rng: result.state.rng });
          }
        }
      }
    }
    expect(new Set(quiet.map((q) => q.col)).size).toBeGreaterThan(1);
    for (const q of quiet) {
      expect(q.board0).toBe(expected);
      expect(q.rng).toBe(rngAfterOne);
    }
  });

  it('starts carry boards with digits 1 to 9 and split boards with no run and a legal swipe', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const carry = newGame('carry', seed);
      expect(carry.board.flat().every((v) => v >= 1 && v <= 9)).toBe(true);
      expect(carry.swipesLeft).toBe(CONFIG.startingSwipes);

      const split = newGame('split', seed);
      expect(split.board.flat().every((v) => v >= 1 && v <= 99)).toBe(true);
      expect(findRuns(split.board, split.target)).toEqual([]);
      expect(hasLegalSplit(split.board)).toBe(true);
      expect(split.target).toBe(10);
    }
  });
});

describe('hints', () => {
  it('flags tiles whose swipe pops and not a dud, without touching the stream', () => {
    const state = stateFrom('carry', boardOf(3, [[3, 0, 5], [4, 0, 5]]));
    const before = applySwipe(state, 3, 0, 'down');
    const hints = hintGrid(state);
    expect(hints[3][0]).toBe(true);
    expect(hints[4][0]).toBe(true);
    expect(hints[0][4]).toBe(false);
    expect(hints.flat().filter(Boolean)).toHaveLength(2);
    expect(applySwipe(state, 3, 0, 'down')).toEqual(before);
  });

  it('flags the tile whose split clears a run in split mode', () => {
    const state = stateFrom('split', boardOf(50, [[2, 1, 34], [2, 2, 3]]));
    const hints = hintGrid(state);
    expect(hints[2][1]).toBe(true);
    expect(hints.flat().filter(Boolean)).toHaveLength(1);
  });

  it('flags nothing once the run is over', () => {
    const state = { ...stateFrom('carry', boardOf(3, [[3, 0, 5], [4, 0, 5]])), over: true };
    expect(hintGrid(state).flat().some(Boolean)).toBe(false);
  });
});
