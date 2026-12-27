// The way and the timing of a Journey, the same on both boards. Pure.
import type { RouteId } from '@rallare/engine';
import type { WagonKind } from './berths.js';
import { alongTrack, type Point, type Track } from './tracks.js';

/** A Journey takes `ms`, then its light fades. The train is `size` times a normal one and runs `height` above the rails. */
export const JOURNEY = { ms: 4200, fade: 700, size: 1.55, height: 1.02 };
export const JOURNEY_TRAIN: WagonKind[] = ['loco', 'coach', 'freight', 'caboose'];

/** The way through a chain of Routes in travel order, as one smooth line from Station to Station. */
export function journeyPoints(routes: RouteId[], tracks: Map<RouteId, Track>, stations: Map<string, Point>): Point[] {
  const list = routes.map((id) => tracks.get(id)).filter((t): t is Track => t !== undefined);
  if (list.length === 0) return [];
  const first = list[0]!.route;
  const second = list[1]?.route;
  // Start in the City the second Route does not touch.
  let city = second && (first.a === second.a || first.a === second.b) ? first.b : first.a;
  const line: Point[] = [stations.get(city)!];
  for (const track of list) {
    const along = alongTrack(track, 0);
    if (track.route.a !== city) along.reverse();
    line.push(...along);
    city = track.route.a === city ? track.route.b : track.route.a;
    line.push(stations.get(city)!);
  }
  return line;
}
