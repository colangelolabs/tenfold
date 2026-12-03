import { describe, expect, it } from 'vitest';
import { checkDue, createUpdateState, stampText } from '../src/update.ts';

describe('taking an update', () => {
  it('ignores a first install, which had no controller', () => {
    const state = createUpdateState(false);
    expect(state.controllerChanged('levels')).toBe('ignore');
    expect(state.levelsShown()).toBe('ignore');
  });

  it('reloads at once on the level select', () => {
    expect(createUpdateState(true).controllerChanged('levels')).toBe('reload');
  });

  it('prompts in play, then reloads when the level select is shown', () => {
    const state = createUpdateState(true);
    expect(state.controllerChanged('play')).toBe('prompt');
    expect(state.levelsShown()).toBe('reload');
  });

  it('does nothing on the level select with nothing pending', () => {
    expect(createUpdateState(true).levelsShown()).toBe('ignore');
  });

  it('takes an update that follows an install on a page loaded without a controller', () => {
    const state = createUpdateState(false);
    expect(state.controllerChanged('play')).toBe('ignore');
    expect(state.controllerChanged('play')).toBe('prompt');
    expect(state.levelsShown()).toBe('reload');
  });

  it('ignores any change after a reload', () => {
    const state = createUpdateState(true);
    expect(state.controllerChanged('levels')).toBe('reload');
    expect(state.controllerChanged('levels')).toBe('ignore');
    expect(state.controllerChanged('play')).toBe('ignore');
    expect(state.levelsShown()).toBe('ignore');
  });

  it('reloads only once after a prompt', () => {
    const state = createUpdateState(true);
    state.controllerChanged('play');
    expect(state.levelsShown()).toBe('reload');
    expect(state.levelsShown()).toBe('ignore');
  });
});

describe('checking for an update', () => {
  it('is due only once the interval has passed', () => {
    const interval = 300_000;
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
