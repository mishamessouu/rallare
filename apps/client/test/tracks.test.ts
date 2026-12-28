// ADR-0004: every Slot on the Map has the same length, and Tracks bend where
// a straight line between two Stations has no room for them.
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { cityPoint, layTracks, overlap, slotEnds, TRACK, type Point } from '../src/board/tracks.js';

const tracks = layTracks(US_MAP);
const all = [...tracks.values()];
const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.z - q.z);
const city = (id: string) => cityPoint(US_MAP.cities.find((c) => c.id === id)!);

describe('Tracks of the US Map', () => {
  it('give every Route a Track with one Slot per unit of length', () => {
    expect(tracks.size).toBe(US_MAP.routes.length);
    for (const r of US_MAP.routes) expect(tracks.get(r.id)?.slots.length).toBe(r.length);
  });

  it('draw every Slot on the Map with the same length', () => {
    const lengths = all.flatMap((t) => t.slots.map((s) => dist(...slotEnds(s))));
    expect(lengths).toHaveLength(US_MAP.routes.reduce((n, r) => n + r.length, 0));
    for (const l of lengths) expect(l).toBeCloseTo(TRACK.slotLength, 9);
  });

  it('never let two Slots of one Track overlap, on straight and bent Tracks', () => {
    for (const t of all) {
      for (let i = 1; i < t.slots.length; i++) {
        // The end of one Slot and the start of the next stay apart, also where the Track bends.
        const [, end] = slotEnds(t.slots[i - 1]!);
        const [start] = slotEnds(t.slots[i]!);
        expect(dist(end, start), `${t.route.id} Slots ${i - 1} and ${i}`).toBeGreaterThanOrEqual(TRACK.minGap * 0.8);
      }
    }
  });

  it('space the Slots of a bent Track evenly along its arc', () => {
    const bent = all.filter((t) => t.bend > 0);
    expect(bent.length).toBeGreaterThan(0);
    for (const t of bent) {
      const gaps = t.slots.slice(1).map((s, i) => dist(t.slots[i]!, s));
      for (const g of gaps) expect(g).toBeCloseTo(gaps[0]!, 6);
    }
  });

  it('bend only the Tracks whose Slots do not fit on the straight line, or that need room next to another', () => {
    let bowed = 0;
    for (const t of all) {
      const room = dist(city(t.route.a), city(t.route.b)) - 2 * TRACK.clearance;
      const need = t.route.length * TRACK.slotLength + (t.route.length - 1) * TRACK.minGap;
      // A Double route's Tracks sit off the line, so allow a little either way.
      if (need < room - 0.05 && t.bend > 0) { bowed++; expect(t.bend, t.route.id).toBeLessThan(0.3); }
      if (need > room + 0.05) expect(t.bend, t.route.id).toBeGreaterThan(0);
    }
    expect(bowed).toBeLessThanOrEqual(3);
  });

  it('never lets the Tracks of two Routes cover each other', () => {
    for (const t of all) for (const o of all) {
      if (t.route.id >= o.route.id) continue;
      for (const [i, a] of t.slots.entries()) for (const [j, b] of o.slots.entries()) {
        expect(overlap(a, b), `${t.route.id} Slot ${i} and ${o.route.id} Slot ${j}`).toBeLessThan(0.1);
      }
    }
  });

  it('keep every Slot off its own two Stations', () => {
    for (const t of all) {
      for (const s of t.slots) {
        for (const end of [t.route.a, t.route.b]) {
          for (const p of slotEnds(s)) expect(dist(p, city(end)), `${t.route.id} near ${end}`).toBeGreaterThan(0.45);
        }
      }
    }
  });

  it('lay the two Tracks of a Double route side by side, never on top of each other', () => {
    const doubles = all.filter((t) => t.route.parallel && t.route.id < t.route.parallel);
    expect(doubles.length).toBe(15);
    for (const t of doubles) {
      const other = tracks.get(t.route.parallel!)!;
      for (const s of t.slots) {
        for (const o of other.slots) expect(dist(s, o), `${t.route.id} next to ${other.route.id}`).toBeGreaterThan(TRACK.slotWidth);
      }
    }
  });
});
