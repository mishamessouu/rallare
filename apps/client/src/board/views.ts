// Fixed camera presets for the 3D Board: a tight full-Map view, three regional
// zoom views (West, Central, East) so dense areas like the East Coast are never
// crowded, and a near-overhead Top-Down view with minimal foreshortening.
// Pure math (no React), so a unit test can check every preset.

export type ViewId = 'full' | 'west' | 'central' | 'east' | 'top';

export const VIEW_ORDER: readonly ViewId[] = ['full', 'west', 'central', 'east', 'top'];

export interface ViewPreset {
  id: ViewId;
  /** Single-key keyboard shortcut ('1'..'5'). */
  key: string;
  /** Board-plane box (x east, z south) to frame tightly inside the free screen area. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Unnormalized look direction from target to camera. */
  dir: readonly [number, number, number];
  /** Fraction of the free rectangle to fill (0..1). */
  fill: number;
}

export const VIEWS: Record<ViewId, ViewPreset> = {
  full: {
    id: 'full',
    key: '1',
    minX: -29.2,
    maxX: 27.6,
    minZ: -14.2,
    maxZ: 16.6,
    dir: [0, 48, 32],
    fill: 0.98,
  },
  west: {
    id: 'west',
    key: '2',
    minX: -29.0,
    maxX: -5.0,
    minZ: -13.6,
    maxZ: 10.2,
    dir: [0, 50, 27],
    fill: 0.94,
  },
  central: {
    id: 'central',
    key: '3',
    minX: -12.0,
    maxX: 11.4,
    minZ: -12.8,
    maxZ: 13.4,
    dir: [0, 50, 27],
    fill: 0.94,
  },
  east: {
    id: 'east',
    key: '4',
    minX: 1.4,
    maxX: 27.6,
    minZ: -10.4,
    maxZ: 16.6,
    dir: [0, 52, 25],
    fill: 0.94,
  },
  top: {
    id: 'top',
    key: '5',
    minX: -29.2,
    maxX: 27.6,
    minZ: -14.2,
    maxZ: 16.6,
    dir: [0, 62, 6],
    fill: 0.95,
  },
};

export function viewByKey(key: string): ViewId | null {
  for (const id of VIEW_ORDER) {
    if (VIEWS[id].key === key) return id;
  }
  return null;
}
