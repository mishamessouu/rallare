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
    minX: -27.8,
    maxX: 26.8,
    minZ: -13.4,
    maxZ: 16.0,
    dir: [0, 54, 32],
    fill: 0.98,
  },
  west: {
    id: 'west',
    key: '2',
    minX: -27.8,
    maxX: -5.2,
    minZ: -13.2,
    maxZ: 9.8,
    dir: [0, 56, 26],
    fill: 0.95,
  },
  central: {
    id: 'central',
    key: '3',
    minX: -11.8,
    maxX: 11.2,
    minZ: -12.6,
    maxZ: 13.0,
    dir: [0, 56, 26],
    fill: 0.95,
  },
  east: {
    id: 'east',
    key: '4',
    minX: 1.5,
    maxX: 26.8,
    minZ: -10.0,
    maxZ: 16.0,
    dir: [0, 58, 24],
    fill: 0.95,
  },
  top: {
    id: 'top',
    key: '5',
    minX: -27.8,
    maxX: 26.8,
    minZ: -13.4,
    maxZ: 16.0,
    dir: [0, 62, 6],
    fill: 0.98,
  },
};

export function viewByKey(key: string): ViewId | null {
  for (const id of VIEW_ORDER) {
    if (VIEWS[id].key === key) return id;
  }
  return null;
}
