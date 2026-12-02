/** The shareable result text of a finished game, and how to send it. */
import type { Mode } from './engine/board';

export interface Result {
  mode: Mode;
  /** `daily-YYYY-MM-DD`. */
  seedId: string;
  score: number;
  longestChain: number;
  swipesUsed: number;
}

const MAX_FLAMES = 10;

export function modeLabel(mode: Mode): string {
  return mode === 'carry' ? 'Carry' : 'Split';
}

export function resultText(result: Result): string {
  const date = result.seedId.replace(/^daily-/, '');
  const flames = '🔥'.repeat(Math.min(result.longestChain, MAX_FLAMES)) || '🧩';
  return [
    `Tenfold ${modeLabel(result.mode)} ${date}`,
    `Score ${result.score}, longest chain ${result.longestChain}, ${result.swipesUsed} swipes`,
    flames,
  ].join('\n');
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Uses the native share sheet when there is one, else the clipboard. */
export async function shareResult(text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
