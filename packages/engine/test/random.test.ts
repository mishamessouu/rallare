import { describe, expect, it } from 'vitest';
import { nextFloat, nextInt, seedRng, shuffle } from '../src/random.js';
import { DEFAULT_RULES } from '../src/rules.js';

describe('seeded random', () => {
  it('gives the same sequence for the same seed', () => {
    const run = (seed: number) => {
      let rng = seedRng(seed);
      const out: number[] = [];
      for (let i = 0; i < 5; i++) {
        let v: number;
        [v, rng] = nextFloat(rng);
        out.push(v);
      }
      return out;
    };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });

  it('keeps floats in [0, 1) and ints in [0, n)', () => {
    let rng = seedRng(7);
    for (let i = 0; i < 10_000; i++) {
      let f: number;
      let n: number;
      [f, rng] = nextFloat(rng);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      [n, rng] = nextInt(rng, 6);
      expect(Number.isInteger(n) && n >= 0 && n < 6).toBe(true);
    }
  });

  it('shuffles without losing or adding items and leaves the input alone', () => {
    const input = Array.from({ length: 110 }, (_, i) => i);
    const [out] = shuffle(input, seedRng(1));
    expect(out).not.toEqual(input);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
    expect(input[0]).toBe(0);
  });
});

describe('default rules', () => {
  it('matches the deck size in docs/rules.md', () => {
    expect(8 * DEFAULT_RULES.cardsPerColor + DEFAULT_RULES.wildCards).toBe(110);
  });
});
