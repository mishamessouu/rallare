import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { cityPoint } from '../src/board/tracks.js';
import { VIEW_ORDER, viewByKey, VIEWS } from '../src/board/views.js';

describe('fixed camera views', () => {
  const cities = US_MAP.cities.map((c) => ({ id: c.id, ...cityPoint(c) }));

  it('frames every US City inside Full Map and Top-Down views', () => {
    for (const id of ['full', 'top'] as const) {
      const v = VIEWS[id];
      for (const c of cities) {
        expect(c.x, `${c.id} inside ${id}.x`).toBeGreaterThanOrEqual(v.minX);
        expect(c.x, `${c.id} inside ${id}.x`).toBeLessThanOrEqual(v.maxX);
        expect(c.z, `${c.id} inside ${id}.z`).toBeGreaterThanOrEqual(v.minZ);
        expect(c.z, `${c.id} inside ${id}.z`).toBeLessThanOrEqual(v.maxZ);
      }
    }
  });

  it('covers every US City across the three regional zoom views (West, Central, East)', () => {
    const regions = [VIEWS.west, VIEWS.central, VIEWS.east];
    for (const c of cities) {
      const covered = regions.some((v) => c.x >= v.minX && c.x <= v.maxX && c.z >= v.minZ && c.z <= v.maxZ);
      expect(covered, `${c.id} covered by at least one regional view`).toBe(true);
    }
  });

  it('maps unique keyboard shortcuts 1-5 to every view preset', () => {
    const keys = new Set<string>();
    for (const id of VIEW_ORDER) {
      const key = VIEWS[id].key;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
      expect(viewByKey(key)).toBe(id);
    }
    expect(viewByKey('9')).toBeNull();
  });
});
