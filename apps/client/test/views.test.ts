import { Vector3, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { applyPose, viewPose } from '../src/board/camera.js';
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

  it('puts every City inside the free part of the screen, on wide and tall screens', () => {
    for (const [width, height, free] of [
      [1440, 900, { left: 12, top: 70, right: 1130, bottom: 720 }],
      [1920, 1080, { left: 0, top: 80, right: 1920, bottom: 860 }],
      [390, 844, { left: 6, top: 110, right: 384, bottom: 560 }],
    ] as const) {
      const camera = new PerspectiveCamera();
      applyPose(camera, viewPose('full', width, height, free), width, height);
      camera.updateMatrixWorld();
      for (const c of cities) {
        const p = new Vector3(c.x, 0.5, c.z).project(camera);
        const x = ((p.x + 1) / 2) * width;
        const y = ((1 - p.y) / 2) * height;
        expect(x >= free.left && x <= free.right && y >= free.top && y <= free.bottom, `${c.id} at ${width}x${height}`).toBe(true);
      }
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
