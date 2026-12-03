/**
 * A seeded generator (mulberry32), shared by the level generator, Flow and Sweep, so a
 * seed always gives the same stream.
 */
export interface Rng {
  /** A float in [0, 1). */
  next(): number;
  /** An integer in [min, max]. */
  int(min: number, max: number): number;
  pick<T>(list: readonly T[]): T;
  /** A shuffled copy. */
  shuffle<T>(list: readonly T[]): T[];
}

/** One step of the stream: the next state, a 32-bit integer a caller keeps as plain data, and a float in [0, 1). */
export function step(state: number): { readonly state: number; readonly value: number } {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { state: next, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

/** A stream of floats over a state, read off as it goes; `state` is where it stands, for a caller that keeps it as data. */
export function stream(state: number) {
  let current = state;
  return {
    next(): number {
      const drawn = step(current);
      current = drawn.state;
      return drawn.value;
    },
    get state(): number {
      return current;
    },
  };
}

export type Stream = ReturnType<typeof stream>;

export function createRng(seed: number): Rng {
  let state = seed | 0;
  const next = (): number => {
    const drawn = step(state);
    state = drawn.state;
    return drawn.value;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    pick: (list) => list[int(0, list.length - 1)],
    shuffle: (list) => {
      const copy = list.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = int(0, i);
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}
