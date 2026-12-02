/**
 * Seeded randomness. The generator state is a plain integer, so an engine
 * state can be copied freely and every spawn comes from one ordered stream.
 */

/** FNV-1a hash of a string, as a signed 32-bit integer. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}

/** mulberry32: returns a float in [0, 1) and the next state. */
export function nextFloat(state: number): [value: number, next: number] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** An integer in [min, max] and the next state. */
export function nextInt(state: number, min: number, max: number): [value: number, next: number] {
  const [value, next] = nextFloat(state);
  return [min + Math.floor(value * (max - min + 1)), next];
}
