// The land under the US Map must hold every City, so no Station stands in the sea.
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import land from '../src/board/land.json';
import { cityPoint } from '../src/board/tracks.js';
import { inside } from '../src/board/world.js';

describe('the land of the Claytable US Map', () => {
  it('holds every City of the US Map', () => {
    const wet = US_MAP.cities.filter((c) => {
      const p = cityPoint(c);
      return !inside(p.x, p.z, land.outline);
    }).map((c) => c.id);
    expect(wet).toEqual([]);
  });
});
