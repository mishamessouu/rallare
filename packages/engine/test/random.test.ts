import { describe, expect, it } from 'vitest';
import { nextFloat, nextInt, seedRng, shuffle } from '../src/random.js';
import { DEFAULT_RULES } from '../src/rules.js';
import type { Seed } from '../src/types.js';

const LONG_SEED = '00112233445566778899aabbccddeeff';

describe.each([['a number Seed', 42, 43], ['a 128-bit Seed', LONG_SEED, `1${LONG_SEED.slice(1)}`]])('seeded random with %s', (_, seedA, seedB) => {
  it('gives the same sequence for the same seed', () => {
    const run = (seed: Seed) => {
      let rng = seedRng(seed);
      const out: number[] = [];
      for (let i = 0; i < 5; i++) {
        let v: number;
        [v, rng] = nextFloat(rng);
        out.push(v);
      }
      return out;
    };
    expect(run(seedA)).toEqual(run(seedA));
    expect(run(seedA)).not.toEqual(run(seedB));
  });

  it('keeps floats in [0, 1) and ints in [0, n)', () => {
    let rng = seedRng(seedA);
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
    const [out] = shuffle(input, seedRng(seedA));
    expect(out).not.toEqual(input);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
    expect(input[0]).toBe(0);
  });
});

describe('a 128-bit Seed', () => {
  it('fills every number evenly, so no Train card is more likely on top', () => {
    const counts = Array.from({ length: 10 }, () => 0);
    let rng = seedRng(LONG_SEED);
    for (let i = 0; i < 100_000; i++) {
      let n: number;
      [n, rng] = nextInt(rng, 10);
      counts[n]!++;
    }
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });

  it('uses all 128 bits: changing any hex digit changes the Game', () => {
    const order = (seed: string) => shuffle(Array.from({ length: 110 }, (_, i) => i), seedRng(seed))[0].join();
    const orders = new Set([order(LONG_SEED)]);
    for (let i = 0; i < 32; i++) orders.add(order(`${LONG_SEED.slice(0, i)}${LONG_SEED[i] === '7' ? '8' : '7'}${LONG_SEED.slice(i + 1)}`));
    expect(orders.size).toBeGreaterThanOrEqual(32);
  });
});

describe('default rules', () => {
  it('matches the deck size in docs/rules.md', () => {
    expect(8 * DEFAULT_RULES.cardsPerColor + DEFAULT_RULES.wildCards).toBe(110);
  });
});
