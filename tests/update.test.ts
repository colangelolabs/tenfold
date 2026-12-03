import { describe, expect, it } from 'vitest';
import { checkDue, stampText, updateAction } from '../src/update.ts';

describe('taking an update', () => {
  it('ignores a first install, which had no controller', () => {
    expect(updateAction(false, 'levels', false)).toBe('ignore');
    expect(updateAction(false, 'play', false)).toBe('ignore');
  });

  it('reloads at once on the level select', () => {
    expect(updateAction(true, 'levels', false)).toBe('reload');
  });

  it('asks during a level or with a dialog open, then reloads on returning to the level select', () => {
    expect(updateAction(true, 'play', false)).toBe('prompt');
    expect(updateAction(true, 'levels', false)).toBe('reload');
  });

  it('ignores any update after a reload', () => {
    expect(updateAction(true, 'levels', true)).toBe('ignore');
    expect(updateAction(true, 'play', true)).toBe('ignore');
  });
});

describe('checking for an update', () => {
  it('is due when none has run, and only once the interval has passed', () => {
    const interval = 300_000;
    expect(checkDue(1000, undefined, interval)).toBe(true);
    expect(checkDue(1000 + interval - 1, 1000, interval)).toBe(false);
    expect(checkDue(1000 + interval, 1000, interval)).toBe(true);
  });
});

describe('the build stamp', () => {
  it('names the version and the short commit', () => {
    expect(stampText('1.2.3', 'abc1234')).toBe('v1.2.3 (abc1234)');
  });

  it('falls back to dev', () => {
    expect(stampText('1.2.3', 'dev')).toBe('v1.2.3 dev');
  });
});
