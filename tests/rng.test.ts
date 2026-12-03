import { describe, expect, it } from 'vitest';
import { createRng, step } from '../src/engine/rng.ts';

describe('the seeded stream', () => {
  it('keeps the stream the level generator has always drawn', () => {
    const rng = createRng(1);
    expect([rng.next(), rng.next(), rng.next()]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    const ints = createRng(-7);
    expect([ints.int(1, 9), ints.int(1, 9), ints.int(1, 9), ints.int(1, 9)]).toEqual([4, 3, 5, 5]);
  });

  it('gives the same values from a state kept as plain data', () => {
    const rng = createRng(99);
    let state = 99;
    for (let i = 0; i < 20; i++) {
      const drawn = step(state);
      state = drawn.state;
      expect(drawn.value).toBe(rng.next());
    }
  });

  it('draws floats in [0, 1)', () => {
    const rng = createRng(5);
    for (let i = 0; i < 1000; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
