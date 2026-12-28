// A train on the Photo board is always in sight: it falls, lies still, and only then the still picture takes it over.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { dropTime } from '../src/board/berths.js';
import { layOut } from '../src/board/layout.js';
import { Falling, Puffs } from '../src/board/photo-life.js';
import { PhotoPainter } from '../src/board/photo-paint.js';

describe('a train that has just been claimed', () => {
  const route = US_MAP.routes[0]!;
  let painter: PhotoPainter;
  beforeAll(() => {
    // Only a browser has this one. No test draws with it.
    vi.stubGlobal('Path2D', class { addPath() {} });
    painter = new PhotoPainter(layOut(US_MAP));
  });
  const claimed = () => {
    const falling = new Falling(painter, new Puffs(), () => {});
    falling.claim({}, 0, true);
    falling.claim({ [route.id]: 'anna' }, 0, false);
    return falling;
  };

  it('is still drawn after it has landed, until the still picture shows it', () => {
    const falling = claimed();
    expect(falling.step(dropTime(route.length))).toBe(true);
    expect(falling.routes.size).toBe(0);
    expect(falling.boxes()).toHaveLength(route.length);
    expect(falling.handOver()).toBe(true);
    expect(falling.boxes()).toEqual([]);
    expect(falling.handOver()).toBe(false);
  });

  it('is still drawn when the Player skips its fall', () => {
    const falling = claimed();
    falling.skip();
    expect(falling.routes.size).toBe(0);
    expect(falling.boxes()).toHaveLength(route.length);
  });
});
