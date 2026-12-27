// Where everything on the Board is, for both boards: the Tracks, the Stations
// and what a City label should not cover. Pure, no three.js.
import type { CityId, GameMap, RouteId } from '@rallare/engine';
import { placements } from './baked.js';
import { LAND_TOP, landmarks } from './content.js';
import { cityPoint, layTracks, type Point, type Track } from './tracks.js';

/** A landmark or a Slot, as a box: `x`, `z` its foot in the middle. */
export interface Sight { x: number; y: number; z: number; wide: number; tall: number }

export interface Layout {
  tracks: Map<RouteId, Track>;
  stations: Map<CityId, Point>;
  /** What a City label should not hide if it can: the landmarks and the Slots. */
  sights: Sight[];
}

export function layOut(map: GameMap): Layout {
  const tracks = layTracks(map);
  const stations = new Map(map.cities.map((c) => [c.id, cityPoint(c)]));
  const sights = placements.flatMap((p) => {
    const l = landmarks.find((o) => o.model === p.model && o.model !== 'silo' && (o.sea || o.tall));
    return l ? [{ x: p.x, y: p.y, z: p.z, wide: p.size, tall: (l.tall ?? 1.3) * p.size }] : [];
  });
  for (const t of tracks.values()) for (const s of t.slots) sights.push({ x: s.x, y: LAND_TOP, z: s.z + 0.25, wide: 0.7, tall: 0.4 });
  return { tracks, stations, sights };
}
