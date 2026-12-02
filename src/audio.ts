/** WebAudio tones: one note per resolution wave, rising a step each wave. */
import { CONFIG } from './config';
import { loadMuted, saveMuted } from './storage';

type AudioWindow = typeof window & { webkitAudioContext?: typeof AudioContext };

let context: AudioContext | null = null;
let muted = loadMuted();

/** Creates or resumes the audio context; call from a user gesture. */
export function unlockAudio(): void {
  if (!context) {
    const Ctor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return;
    context = new Ctor();
  }
  if (context.state === 'suspended') void context.resume();
}

function tone(frequency: number, seconds: number, volume: number): void {
  if (muted || !context) return;
  const start = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds + 0.02);
}

/** The note for the k-th wave (1-based) of a swipe. */
export function playWave(wave: number): void {
  const { baseHz, stepSemitones, noteMs } = CONFIG.audio;
  tone(baseHz * 2 ** ((stepSemitones * (wave - 1)) / 12), noteMs / 1000, 0.16);
}

/** A soft low tick for a swipe that starts no chain. */
export function playSwipe(): void {
  tone(CONFIG.audio.baseHz / 2, 0.06, 0.08);
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMuted(): boolean {
  muted = !muted;
  saveMuted(muted);
  return muted;
}
