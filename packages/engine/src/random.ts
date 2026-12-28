// Seeded random numbers. The engine's only source of randomness.
// Every function takes the generator state and returns the new state, so the
// engine stays pure and a Game replays exactly from its Seed and Actions.
//
// Two generators, chosen by the kind of Seed (issue #60):
// - A string Seed of 128 bits runs sfc32, with 128 bits of state. Real Games.
// - A number Seed runs mulberry32, with 32 bits of state. Tests, the tutorial,
//   and Game records from before string Seeds, which so still replay.
import type { RngState, Seed } from './types.js';

const STRING_SEED = /^[0-9a-f]{32}$/;

/** True for a whole number, or a string of 32 lowercase hex digits. */
export function isSeed(seed: unknown): seed is Seed {
  return typeof seed === 'string' ? STRING_SEED.test(seed) : Number.isSafeInteger(seed);
}

/** Turn a Seed into a generator state. */
export function seedRng(seed: Seed): RngState {
  if (typeof seed === 'number') return seed >>> 0;
  let state: RngState = [0, 8, 16, 24].map(at => parseInt(seed.slice(at, at + 8), 16)) as [number, number, number, number];
  // Mix the words before the first use, so near-equal Seeds give unrelated Games.
  for (let i = 0; i < 16; i++) state = nextFloat(state)[1];
  return state;
}

/** Return a float in [0, 1) and the next generator state. */
export function nextFloat(rng: RngState): [number, RngState] {
  return typeof rng === 'number' ? mulberry32(rng) : sfc32(rng);
}

function sfc32([a, b, c, counter]: [number, number, number, number]): [number, RngState] {
  const out = (a + b + counter) >>> 0;
  const next: RngState = [
    (b ^ (b >>> 9)) >>> 0,
    (c + (c << 3)) >>> 0,
    (((c << 21) | (c >>> 11)) + out) >>> 0,
    (counter + 1) >>> 0,
  ];
  return [out / 4294967296, next];
}

function mulberry32(rng: number): [number, RngState] {
  const next = (rng + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** Return an integer in [0, n) and the next generator state. */
export function nextInt(rng: RngState, n: number): [number, RngState] {
  const [f, next] = nextFloat(rng);
  return [Math.floor(f * n), next];
}

/** Return a shuffled copy (Fisher-Yates) and the next generator state. */
export function shuffle<T>(items: readonly T[], rng: RngState): [T[], RngState] {
  const out = items.slice();
  let state = rng;
  for (let i = out.length - 1; i > 0; i--) {
    let j: number;
    [j, state] = nextInt(state, i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return [out, state];
}
