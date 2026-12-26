import { describe, expect, it } from 'vitest';
import { CARD_COLORS } from '@rallare/engine';
import { US_MAP, validateMap } from '../src/index.js';
import { distanceKm } from '../src/geo.js';

// One unit of Route length stands for this many great-circle kilometres (DESIGN.md).
const KM_PER_LENGTH = 170;

// The numbers below are the design targets in ../DESIGN.md. Change both together.
describe('the US Map', () => {
  const total = (color: string) => US_MAP.routes.filter((r) => r.color === color).reduce((s, r) => s + r.length, 0);

  it('passes the Map validator', () => {
    expect(validateMap(US_MAP)).toEqual([]);
  });

  it('gives each Route the length round(km / 170), with no Route cut to fit 1 to 6', () => {
    const city = new Map(US_MAP.cities.map((c) => [c.id, c]));
    const wrong = US_MAP.routes.filter((r) =>
      r.length !== Math.round(distanceKm(city.get(r.a)!, city.get(r.b)!) / KM_PER_LENGTH));
    expect(wrong.map((r) => r.id)).toEqual([]);
  });

  it('has about 30 Cities and about 30 Destination tickets', () => {
    expect(US_MAP.cities.length).toBeGreaterThanOrEqual(28);
    expect(US_MAP.cities.length).toBeLessThanOrEqual(36);
    expect(US_MAP.tickets.length).toBeGreaterThanOrEqual(28);
    expect(US_MAP.tickets.length).toBeLessThanOrEqual(36);
  });

  it('keeps the eight card colours within 2 of each other in total length', () => {
    const totals = CARD_COLORS.map(total);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
  });

  it('has 1.2 to 1.5 Route length for each Train piece of four Players', () => {
    const ratio = US_MAP.routes.reduce((s, r) => s + r.length, 0) / (4 * 45);
    expect(ratio).toBeGreaterThanOrEqual(1.2);
    expect(ratio).toBeLessThanOrEqual(1.5);
  });

  it('never gives two Routes at one City the same card colour', () => {
    const clashes = US_MAP.routes.flatMap((r) => US_MAP.routes
      .filter((o) => o.id > r.id && o.color === r.color && r.color !== 'grey')
      .filter((o) => [o.a, o.b].some((c) => c === r.a || c === r.b))
      .map((o) => `${r.id}/${o.id}`));
    expect(clashes).toEqual([]);
  });

  it('puts every City on at least one Destination ticket', () => {
    const named = new Set(US_MAP.tickets.flatMap((t) => [t.a, t.b]));
    expect(US_MAP.cities.filter((c) => !named.has(c.id)).map((c) => c.id)).toEqual([]);
  });
});
