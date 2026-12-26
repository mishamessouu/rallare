// Fixed camera presets for the 3D Board: the whole Map, three regional views
// (West, Central, East), and a view from straight above. Pure data and math
// (no React, no three.js), so a unit test can check every preset.
import land from './land.json';
import { project, type Point } from './tracks.js';

export type ViewId = 'full' | 'west' | 'central' | 'east' | 'top';

export const VIEW_ORDER: readonly ViewId[] = ['full', 'west', 'central', 'east', 'top'];

export interface ViewPreset {
  id: ViewId;
  /** Single-key keyboard shortcut ('1'..'5'). */
  key: string;
  /** Board-plane box (x east, z south) to frame inside the free screen area. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** How far the camera leans from straight above, in degrees. */
  tilt: number;
  /** Fraction of the free rectangle to fill (0..1). */
  fill: number;
}

const WHOLE = { minX: -28.9, maxX: 29.2, minZ: -15.8, maxZ: 18.5 };

export const VIEWS: Record<ViewId, ViewPreset> = {
  full: { id: 'full', key: '1', ...WHOLE, tilt: 33, fill: 0.985 },
  west: { id: 'west', key: '2', minX: -29.0, maxX: -4.6, minZ: -15.0, maxZ: 9.6, tilt: 44, fill: 1 },
  central: { id: 'central', key: '3', minX: -12.0, maxX: 13.4, minZ: -14.0, maxZ: 13.4, tilt: 44, fill: 1 },
  east: { id: 'east', key: '4', minX: 4.0, maxX: 27.6, minZ: -8.6, maxZ: 18.6, tilt: 44, fill: 1 },
  top: { id: 'top', key: '5', ...WHOLE, tilt: 4, fill: 0.985 },
};

/** The points a view must show: the box, cut to the shape of the land, so the Map fills the screen. */
export function viewPoints(id: ViewId): Point[] {
  const v = VIEWS[id];
  return land.outline
    .map(([lon, lat]) => project(lon!, lat!))
    .map((p) => ({ x: Math.min(v.maxX, Math.max(v.minX, p.x)), z: Math.min(v.maxZ, Math.max(v.minZ, p.z)) }));
}

export function viewByKey(key: string): ViewId | null {
  for (const id of VIEW_ORDER) {
    if (VIEWS[id].key === key) return id;
  }
  return null;
}
