// Real distance between Cities. A Map's design notes state how its Route lengths follow it.
import type { City } from '@rallare/engine';

/** Great-circle distance between two Cities, in kilometres. */
export function distanceKm(a: City, b: City): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
