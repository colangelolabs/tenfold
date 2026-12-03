/** Vibration for a clear and a refused swipe, where the browser has it (iOS Safari does not). Mute silences it. */
import { isMuted } from './audio.ts';
import { CONFIG } from './config.ts';

export function buzz(kind: keyof typeof CONFIG.haptics): void {
  if (!isMuted() && typeof navigator.vibrate === 'function') navigator.vibrate([...CONFIG.haptics[kind]]);
}
