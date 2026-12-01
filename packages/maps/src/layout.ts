// Where a Map's Cities and Tracks go in a flat picture. Shared by every
// renderer of a Map, so they agree on the geometry. Pure: no DOM, no I/O.
import type { CityId, GameMap, Route } from '@rallare/engine';

export interface Point {
  x: number;
  y: number;
}

export interface Projection {
  /** Height of the picture for the given width. Always finite. */
  height: number;
  /** Where each City sits. */
  at: Map<CityId, Point>;
}

/**
 * An equirectangular projection, with longitude shrunk by the cosine of the
 * middle latitude. The Map fills the width between the margins. A Map that
 * is taller than wide, or has all its Cities on one longitude, fits a square
 * of that width instead, centred.
 */
export function projectMap(map: GameMap, width: number, margin: number): Projection {
  const lats = map.cities.map((c) => c.lat);
  const lons = map.cities.map((c) => c.lon);
  const minLon = Math.min(...lons);
  const maxLat = Math.max(...lats);
  const k = Math.cos((((Math.min(...lats) + maxLat) / 2) * Math.PI) / 180);
  const spanX = (Math.max(...lons) - minLon) * k;
  const spanY = maxLat - Math.min(...lats);
  const room = width - 2 * margin;
  // The largest scale at which the Map fits `room` in both directions. A span of 0 sets no limit.
  const limits = [spanX, spanY].filter((span) => span > 0).map((span) => room / span);
  const scale = limits.length > 0 ? Math.min(...limits) : 1;
  const left = margin + (room - spanX * scale) / 2;
  const height = Math.round(spanY * scale + 2 * margin);
  const at = new Map<CityId, Point>(map.cities.map((c) => [c.id, {
    x: left + (c.lon - minLon) * k * scale,
    y: margin + (maxLat - c.lat) * scale,
  }]));
  return { height, at };
}

/**
 * The side of the line between its Cities where a Route's Track goes, as a
 * multiple of the perpendicular to the line from `route.a` to `route.b`:
 * 0 for a single Route. The two Routes of a Double route get opposite sides,
 * whatever order each of them names its Cities in.
 */
export function trackSide(route: Route, map: GameMap): -1 | 0 | 1 {
  if (route.parallel === undefined) return 0;
  const other = map.routes.find((r) => r.id === route.parallel);
  // The Route with the smaller id names the reference direction of the pair.
  const first = other !== undefined && other.id < route.id ? other : route;
  const reversed = route.a === first.b && route.b === first.a && route !== first;
  const side = route === first ? -1 : 1;
  return (reversed ? -side : side) as -1 | 1;
}
