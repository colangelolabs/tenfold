export type Screen = 'levels' | 'play';
export type UpdateAction = 'ignore' | 'prompt' | 'reload';

/**
 * What to do when a new service worker has taken control. A first install (no
 * controller before) is not an update, and a page reloads at most once.
 */
export function updateAction(hadController: boolean, screen: Screen, reloaded: boolean): UpdateAction {
  if (!hadController || reloaded) return 'ignore';
  return screen === 'levels' ? 'reload' : 'prompt';
}

/** Whether a check for a new version is due: none yet, or the interval has passed since the last. */
export function checkDue(now: number, lastCheck: number | undefined, intervalMs: number): boolean {
  return lastCheck === undefined || now - lastCheck >= intervalMs;
}

/** The build stamp shown on the level select. */
export function stampText(version: string, commit: string): string {
  return commit === 'dev' ? `v${version} dev` : `v${version} (${commit})`;
}
