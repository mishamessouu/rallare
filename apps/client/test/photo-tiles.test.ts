// The Photo board paints the right tiles first, and only what has changed.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { layOut } from '../src/board/layout.js';
import { PhotoPainter, type PhotoState } from '../src/board/photo-paint.js';
import { cellsIn, partOf, STEP, TILE } from '../src/board/photo-tiles.js';

describe('the tiles of the Photo board', () => {
  const screen = { l: -100, t: 700, r: 1266, b: 1468 };

  it('cover the whole screen without a hole', () => {
    const cells = cellsIn(screen);
    for (let x = screen.l; x < screen.r; x += 7) {
      for (let y = screen.t; y < screen.b; y += 7) {
        expect(cells.some((c) => partOf(c, { l: x, t: y, r: x + 1, b: y + 1 }))).toBe(true);
      }
    }
  });

  it('come from the middle of the screen outwards', () => {
    const far = cellsIn(screen).map((c) => Math.hypot((c.col + 0.5) * STEP - 583, (c.row + 0.5) * STEP - 1084));
    expect(far).toEqual([...far].sort((a, b) => a - b));
  });

  it('know which part of them a change touches, in whole pixels', () => {
    expect(partOf({ col: 1, row: 0 }, { l: STEP - 40, t: 10.4, r: STEP + 20.2, b: 30.6 })).toEqual({ l: 0, t: 10, r: 21, b: 31 });
    expect(partOf({ col: 1, row: 0 }, { l: 0, t: 0, r: STEP - 1, b: TILE })).toBeNull();
    expect(partOf({ col: -2, row: 3 }, { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity })).toEqual({ l: 0, t: 0, r: TILE, b: TILE });
  });
});

describe('what has changed on the Photo board', () => {
  const calm: PhotoState = { claims: {}, colors: { anna: '#1f8a8a' }, lit: new Set(), selected: null, hovered: null, path: new Set(), focusCities: new Set(), lastClaim: null, marks: [], falling: new Set() };
  const [one, two] = US_MAP.routes.map((r) => r.id) as [string, string];
  let painter: PhotoPainter;

  beforeAll(() => {
    // Only a browser has this one. No test draws with it.
    vi.stubGlobal('Path2D', class { addPath() {} });
    painter = new PhotoPainter(layOut(US_MAP));
  });

  it('is nothing when the state says the same in new objects', () => {
    expect(painter.changes(calm, { ...calm, claims: {}, lit: new Set(), marks: [] })).toEqual([]);
  });

  it('is one Route for a hover, and two when a Claim takes the light from the last one', () => {
    expect(painter.changes(calm, { ...calm, hovered: one })).toEqual([painter.rails.get(one)!.box]);
    const first = { ...calm, claims: { [one]: 'anna' }, lastClaim: one };
    const second = { ...calm, claims: { [one]: 'anna', [two]: 'anna' }, lastClaim: two };
    expect(painter.changes(first, second)).toHaveLength(2);
  });

  it('is every unclaimed Route when a Ticket path steps forward, and the City that gets a flag', () => {
    expect(painter.changes(calm, { ...calm, path: new Set([one]) })).toHaveLength(US_MAP.routes.length);
    expect(painter.changes(calm, { ...calm, marks: [{ city: US_MAP.cities[0]!.id, color: '#1f8a8a' }] })).toHaveLength(1);
  });
});
