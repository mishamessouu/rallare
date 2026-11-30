// Tracks: where the Board draws each Route. Pure geometry, no three.js, so a
// test can check it. Every Slot on the Map has the same length (ADR-0004).
// A Track runs straight between its two Stations when its Slots fit, and
// bends into a circular arc when they do not. On an arc the Slots are placed
// at equal arc lengths, so they stay equal and evenly spaced.
import type { City, CityId, GameMap, Route, RouteId } from '@rallare/engine';

/** A point on the board plane. x grows east, z grows south. One unit is about one degree of longitude. */
export interface Point {
  x: number;
  z: number;
}

/** One Slot: its centre on the board plane and its heading, in radians about the vertical axis. */
export interface Slot extends Point {
  heading: number;
}

export interface Track {
  route: Route;
  slots: Slot[];
  /** 0 for a straight Track. Otherwise the half-angle of the arc, in radians. */
  bend: number;
}

/** The sizes every Track shares. */
export const TRACK = {
  /** The length of every Slot on the Map. */
  slotLength: 1.1,
  slotWidth: 0.5,
  /** Space between two Slots of one Track: at least `minGap`, at most `maxGap`. */
  minGap: 0.12,
  maxGap: 0.42,
  /** No Slot comes closer than this to its own Stations, measured along the Track. */
  clearance: 0.62,
  /** How far each Track of a Double route sits from the line between the two Cities. */
  doubleOffset: 0.34,
} as const;

/** The projection the Claytable Look uses, the same as the prototype's land data. */
export function project(lon: number, lat: number): Point {
  return { x: lon + 96, z: -(lat - 38) * 1.25 };
}

export function cityPoint(city: City): Point {
  return project(city.lon, city.lat);
}

/** Lay out one Track for every Route of the Map. */
export function layTracks(map: GameMap): Map<RouteId, Track> {
  const points = new Map<CityId, Point>(map.cities.map((c) => [c.id, cityPoint(c)]));
  const tracks = new Map<RouteId, Track>();
  for (const route of map.routes) {
    if (tracks.has(route.id)) continue;
    const pair = route.parallel ? map.routes.find((r) => r.id === route.parallel) : undefined;
    const a = points.get(route.a);
    const b = points.get(route.b);
    if (!a || !b) throw new Error(`Route ${route.id} names a City that is not on the Map`);
    const others = map.cities.filter((c) => c.id !== route.a && c.id !== route.b).map(cityPoint);
    const side = bulgeSide(a, b, others);
    if (pair) {
      // The lower id goes on the left of the line from a to b, seen from a.
      const [left, right] = route.id < pair.id ? [route, pair] : [pair, route];
      tracks.set(left.id, layOne(left, a, b, -TRACK.doubleOffset, side));
      tracks.set(right.id, layOne(right, a, b, TRACK.doubleOffset, side));
    } else {
      tracks.set(route.id, layOne(route, a, b, 0, side));
    }
  }
  return tracks;
}

/** The arc length a Track needs for its Slots, with the smallest gaps. */
function needed(length: number): number {
  return length * TRACK.slotLength + (length - 1) * TRACK.minGap;
}

function layOne(route: Route, from: Point, to: Point, offset: number, side: 1 | -1): Track {
  // A and B follow the Route's own direction, so a Double route's offset is per pair, not per Route.
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const chord = Math.hypot(dx, dz);
  const nx = -dz / chord;
  const nz = dx / chord;
  const a = { x: from.x + nx * offset, z: from.z + nz * offset };
  const b = { x: to.x + nx * offset, z: to.z + nz * offset };
  const L = route.length;
  const room = chord - 2 * TRACK.clearance;
  if (needed(L) <= room) {
    const gap = L > 1 ? Math.min(TRACK.maxGap, (room - L * TRACK.slotLength) / (L - 1)) : 0;
    const used = L * TRACK.slotLength + (L - 1) * gap;
    const start = TRACK.clearance + (room - used) / 2;
    const heading = Math.atan2(dz, dx);
    const slots = Array.from({ length: L }, (_, i) => {
      const s = start + i * (TRACK.slotLength + gap) + TRACK.slotLength / 2;
      return { x: a.x + (dx / chord) * s, z: a.z + (dz / chord) * s, heading };
    });
    return { route, slots, bend: 0 };
  }
  // Bend: find the arc from a to b whose length is the Slots plus both clearances.
  const total = needed(L) + 2 * TRACK.clearance;
  const theta = solveHalfAngle(chord / total);
  const radius = chord / (2 * Math.sin(theta));
  // The arc's centre sits on the far side of the chord from its bulge.
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const back = radius * Math.cos(theta);
  const cx = mx - side * nx * back;
  const cz = mz - side * nz * back;
  const start = Math.atan2(a.z - cz, a.x - cx);
  const end = Math.atan2(b.z - cz, b.x - cx);
  // Walk from a to b the short way round the far side: the direction whose sweep is 2 * theta.
  let sweep = end - start;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  if (Math.abs(Math.abs(sweep) - 2 * theta) > 1e-6) sweep = sweep > 0 ? sweep - 2 * Math.PI : sweep + 2 * Math.PI;
  const dir = Math.sign(sweep);
  const slots = Array.from({ length: L }, (_, i) => {
    const s = TRACK.clearance + i * (TRACK.slotLength + TRACK.minGap) + TRACK.slotLength / 2;
    const angle = start + dir * (s / radius);
    const x = cx + radius * Math.cos(angle);
    const z = cz + radius * Math.sin(angle);
    // The tangent of a circle walked in direction dir.
    const heading = Math.atan2(dir * Math.cos(angle), -dir * Math.sin(angle));
    return { x, z, heading };
  });
  return { route, slots, bend: theta };
}

/** Solve sin(t) / t = ratio for t in (0, pi). ratio is chord / arc length, below 1. */
function solveHalfAngle(ratio: number): number {
  let lo = 1e-6;
  let hi = Math.PI - 1e-6;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (Math.sin(mid) / mid > ratio) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Bend away from the nearest other City, so a bent Track does not run into a Station. */
function bulgeSide(a: Point, b: Point, others: Point[]): 1 | -1 {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const probe = (side: number) => {
    const px = mx + side * (-dz / len) * 0.8;
    const pz = mz + side * (dx / len) * 0.8;
    return Math.min(...others.map((o) => Math.hypot(o.x - px, o.z - pz)));
  };
  return probe(1) >= probe(-1) ? 1 : -1;
}

/** The two ends of a Slot, as drawn: a straight piece of `slotLength` along its heading. */
export function slotEnds(slot: Slot): [Point, Point] {
  const hx = (Math.cos(slot.heading) * TRACK.slotLength) / 2;
  const hz = (Math.sin(slot.heading) * TRACK.slotLength) / 2;
  return [{ x: slot.x - hx, z: slot.z - hz }, { x: slot.x + hx, z: slot.z + hz }];
}
