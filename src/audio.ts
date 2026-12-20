/** WebAudio tones: a tick for a move, a rising note for a clear, a short rise for a win. */
import { CONFIG } from './config.ts';
import { loadMuted, saveMuted } from './storage.ts';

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

function tone(frequency: number, seconds: number, volume: number, delay = 0): void {
  if (muted || !context) return;
  const start = context.currentTime + delay;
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

const pitch = (semitones: number): number => CONFIG.audio.baseHz * 2 ** (semitones / 12);

/** A soft low tick for a slide or a merge. */
export function playMove(): void {
  tone(CONFIG.audio.baseHz / 2, 0.06, 0.08);
}

/** A dull thud for a disc landing, louder for a harder hit (`speed` in jar units per second). */
export function playThud(speed: number): void {
  tone(CONFIG.audio.baseHz / 3, 0.09, Math.min(0.14, 0.03 + speed / 4000));
}

/** One note for a pair that clears, a step higher for each clear in a row before it (`chain`). */
export function playClear(chain: number): void {
  const { clearSemitones } = CONFIG.audio;
  tone(pitch(clearSemitones[Math.min(chain, clearSemitones.length - 1)]), CONFIG.audio.noteMs / 1000, 0.16);
}

/** A short rising run for a solved level. */
export function playWin(): void {
  const seconds = CONFIG.audio.noteMs / 1000;
  CONFIG.audio.winSemitones.forEach((semitones, i) => tone(pitch(semitones), seconds, 0.16, i * seconds * 0.7));
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMuted(): boolean {
  muted = !muted;
  saveMuted(muted);
  return muted;
}
