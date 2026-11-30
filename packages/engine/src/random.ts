// Seeded random numbers. The engine's only source of randomness.
// The generator is mulberry32: small, fast, and good enough for card games.
// Every function takes the generator state and returns the new state, so the
// engine stays pure and a game replays exactly from its seed and actions.

/** Turn any integer seed into a generator state. */
export function seedRng(seed: number): number {
  return seed >>> 0;
}

/** Return a float in [0, 1) and the next generator state. */
export function nextFloat(rng: number): [number, number] {
  const next = (rng + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** Return an integer in [0, n) and the next generator state. */
export function nextInt(rng: number, n: number): [number, number] {
  const [f, next] = nextFloat(rng);
  return [Math.floor(f * n), next];
}

/** Return a shuffled copy (Fisher-Yates) and the next generator state. */
export function shuffle<T>(items: readonly T[], rng: number): [T[], number] {
  const out = items.slice();
  let state = rng;
  for (let i = out.length - 1; i > 0; i--) {
    let j: number;
    [j, state] = nextInt(state, i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return [out, state];
}
