export type Screen = 'levels' | 'play';
export type UpdateAction = 'ignore' | 'prompt' | 'reload';

export interface UpdateState {
  /** A new service worker took control; `screen` is where the player is. */
  controllerChanged(screen: Screen): UpdateAction;
  /** The level select was shown; reloads if a prompted update is waiting. */
  levelsShown(): UpdateAction;
}

/**
 * Tracks taking an update. A first install (no controller before) is not an
 * update, an update seen in play is prompted and taken on the next level
 * select, and a page reloads at most once.
 */
export function createUpdateState(controlled: boolean): UpdateState {
  let pending = false;
  let reloaded = false;
  return {
    controllerChanged(screen) {
      const wasControlled = controlled;
      controlled = true;
      if (!wasControlled || reloaded) return 'ignore';
      if (screen === 'levels') {
        reloaded = true;
        return 'reload';
      }
      pending = true;
      return 'prompt';
    },
    levelsShown() {
      if (!pending || reloaded) return 'ignore';
      reloaded = true;
      return 'reload';
    },
  };
}

/** Whether a check for a new version is due: the interval has passed since the last. */
export function checkDue(now: number, lastCheck: number, intervalMs: number): boolean {
  return now - lastCheck >= intervalMs;
}

/** The build stamp shown on the level select. */
export function stampText(version: string, commit: string): string {
  return commit === 'dev' ? `v${version} dev` : `v${version} (${commit})`;
}
