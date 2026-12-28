// The Photo board shows the right part of the Photo on every screen.
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { LAND_TOP } from '../src/board/content.js';
import { onPhoto } from '../src/board/photo-camera.js';
import { drift, fitView, keepOnMap, mixViews, viewOf, zoomAt } from '../src/board/photo-view.js';
import { cityPoint } from '../src/board/tracks.js';

const screens = [
  { width: 1366, height: 768, free: { left: 6, top: 57, right: 1317, bottom: 606 } },
  { width: 1920, height: 1080, free: { left: 0, top: 80, right: 1860, bottom: 860 } },
  { width: 390, height: 844, free: { left: 6, top: 110, right: 384, bottom: 560 } },
];
const { width, height, free } = screens[0]!;
const whole = fitView('full', width, height, free);

describe('the view of the Photo board', () => {
  it('puts every City inside the free part of the screen', () => {
    for (const s of screens) {
      const v = fitView('full', s.width, s.height, s.free);
      for (const c of US_MAP.cities) {
        const at = cityPoint(c);
        const p = onPhoto(at.x, 0.5, at.z);
        const [x, y] = [p.x * v.scale + v.x, p.y * v.scale + v.y];
        expect(x >= s.free.left && x <= s.free.right && y >= s.free.top && y <= s.free.bottom, `${c.id} at ${s.width}x${s.height}`).toBe(true);
      }
    }
  });

  it('goes on where the 3D board was, as big as it was', () => {
    const v = { x: -210, y: -95, scale: 0.7 };
    const at = cityPoint(US_MAP.cities[0]!);
    const p = onPhoto(at.x, LAND_TOP, at.z);
    const now = viewOf({ x: at.x, z: at.z, left: p.x * v.scale + v.x, top: p.y * v.scale + v.y, unit: p.scale * v.scale });
    for (const key of ['x', 'y', 'scale'] as const) expect(now[key]).toBeCloseTo(v[key], 6);
  });

  it('comes closer for a part of the country', () => {
    for (const id of ['west', 'central', 'east'] as const) expect(fitView(id, width, height, free).scale).toBeGreaterThan(whole.scale * 1.3);
  });

  it('keeps the point under the pointer when it zooms', () => {
    const point = { x: (900 - whole.x) / whole.scale, y: (200 - whole.y) / whole.scale };
    const near = zoomAt(whole, 900, 200, 1.7, whole);
    expect(near.scale).toBeCloseTo(whole.scale * 1.7);
    expect(point.x * near.scale + near.x).toBeCloseTo(900);
    expect(point.y * near.scale + near.y).toBeCloseTo(200);
  });

  it('stops zooming before the Photo gets soft or the Map gets tiny', () => {
    expect(zoomAt(whole, 600, 300, 100, whole).scale).toBeLessThanOrEqual(1.8);
    expect(zoomAt(whole, 600, 300, 0.01, whole).scale).toBeGreaterThan(whole.scale * 0.85);
  });

  it('never lets the Map leave the screen, and leaves a good view alone', () => {
    expect(keepOnMap(whole, whole, free)).toEqual({ scale: whole.scale, x: expect.closeTo(whole.x), y: expect.closeTo(whole.y) });
    const lost = keepOnMap({ ...whole, x: whole.x + 5000, y: whole.y - 5000 }, whole, free);
    expect(Math.abs(lost.x - whole.x)).toBeLessThan(300);
    expect(Math.abs(lost.y - whole.y)).toBeLessThan(300);
  });

  it('glides from one view to the next without a jump', () => {
    const east = fitView('east', width, height, free);
    expect(mixViews(whole, east, 0).x).toBeCloseTo(whole.x);
    expect(mixViews(whole, east, 1)).toEqual(east);
    const half = mixViews(whole, east, 0.5);
    expect(half.scale).toBeCloseTo(Math.sqrt(whole.scale * east.scale));
    expect(half.x).toBeGreaterThan(Math.min(whole.x, east.x));
    expect(half.x).toBeLessThan(Math.max(whole.x, east.x));
  });

  it('drifts slowly on the front page', () => {
    for (let t = 0; t < 300; t += 7) {
      const [a, b] = [drift(t, free), drift(t + 1, free)];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(12);
      expect(a.scale).toBe(b.scale);
    }
  });
});
