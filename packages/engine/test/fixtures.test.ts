import { describe, expect, it } from 'vitest';
import { hand, orderedDeck, testState, tinyMap } from './fixtures.js';

describe('test fixtures', () => {
  it('gives a tiny map whose routes and tickets name real cities', () => {
    const ids = new Set(tinyMap.cities.map(c => c.id));
    for (const r of tinyMap.routes) expect(ids.has(r.a) && ids.has(r.b)).toBe(true);
    for (const t of tinyMap.tickets) expect(ids.has(t.a) && ids.has(t.b)).toBe(true);
  });

  it('pairs each double route both ways', () => {
    const byId = new Map(tinyMap.routes.map(r => [r.id, r]));
    for (const r of tinyMap.routes) if (r.parallel) expect(byId.get(r.parallel)?.parallel).toBe(r.id);
  });

  it('builds a full deck and a hand with zeros for unlisted cards', () => {
    expect(orderedDeck()).toHaveLength(110);
    expect(hand({ red: 2 })).toMatchObject({ red: 2, blue: 0, wild: 0 });
  });

  it('lets a test override any part of the state', () => {
    expect(testState({ current: 1 }).current).toBe(1);
    expect(testState().players).toHaveLength(2);
  });
});
