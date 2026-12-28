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
  /** The width of a Track as drawn, with its ballast. */
  trackWidth: 0.72,
  /** Space between two Slots of one Track: at least `minGap`, at most `maxGap`. */
  minGap: 0.12,
  maxGap: 0.24,
  /** No Slot comes closer than this to its own Stations, measured along the Track. */
  clearance: 0.62,
  /** How far each Track of a Double route sits from the line between the two Cities. */
  doubleOffset: 0.39,
} as const;

/**
 * One degree of latitude on the board plane. Stretched a little, so the Map
 * has its true shape from the default view, where the camera leans.
 */
export const LAT_SCALE = 1.4;

/** The projection the Claytable Look uses. */
export function project(lon: number, lat: number): Point {
  return { x: lon + 96, z: -(lat - 38) * LAT_SCALE };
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
  makeRoom([...tracks.values()], points);
  return tracks;
}

/** Two Slots further apart than this cannot cover each other. */
const REACH = TRACK.slotLength + TRACK.slotWidth;

/** The square of how far apart two points are: quicker than the distance itself. */
const apart2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

/** How deep two Slots cover each other, 0 when they do not. */
export function overlap(a: Slot, b: Slot): number {
  if (apart2(a, b) > REACH * REACH) return 0;
  let depth = Infinity;
  for (const axis of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
    const c = Math.cos(axis);
    const s = Math.sin(axis);
    const half = (q: Slot) => (TRACK.slotLength / 2) * Math.abs(Math.cos(q.heading - axis)) + (TRACK.trackWidth / 2) * Math.abs(Math.sin(q.heading - axis));
    depth = Math.min(depth, half(a) + half(b) - Math.abs((a.x - b.x) * c + (a.z - b.z) * s));
  }
  return Math.max(0, depth);
}

/**
 * Where many Tracks meet in one City, slides each along its own line until no
 * Slot covers another. A single Track that still has no room bows out a little.
 */
function makeRoom(tracks: Track[], points: Map<CityId, Point>): void {
  const crowd = (own: Track, slots: Slot[]) => {
    let sum = 0;
    for (const other of tracks) {
      if (other === own) continue;
      // Most Tracks are too far away to matter. To see that at once makes the page open sooner.
      const theirs = other.slots;
      const half = theirs.length >> 1;
      const middle = theirs[half]!;
      const far = REACH + half * (TRACK.slotLength + TRACK.maxGap);
      for (const s of slots) if (apart2(s, middle) < far * far) for (const o of theirs) sum += overlap(s, o);
    }
    return sum;
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const track of tracks) {
      if (track.bend > 0) continue;
      const a = points.get(track.route.a)!;
      const b = points.get(track.route.b)!;
      const first = track.slots[0]!;
      const last = track.slots[track.slots.length - 1]!;
      const spare = (Math.hypot(b.x - a.x, b.z - a.z) - 2 * TRACK.clearance - TRACK.slotLength - Math.hypot(last.x - first.x, last.z - first.z)) / 2;
      if (spare < 0.02 || crowd(track, track.slots) === 0) continue;
      const middle = { x: (a.x + b.x) / 2 - (first.x + last.x) / 2, z: (a.z + b.z) / 2 - (first.z + last.z) / 2 };
      const c = Math.cos(first.heading);
      const s = Math.sin(first.heading);
      const back = middle.x * c + middle.z * s;
      let best = track.slots;
      let least = Infinity;
      for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
        const slide = back + (spare * step) / 6;
        const slots = track.slots.map((q) => ({ ...q, x: q.x + c * slide, z: q.z + s * slide }));
        const covered = crowd(track, slots);
        if (covered < least - 0.005) { least = covered; best = slots; }
        if (least === 0) break;
      }
      track.slots = best;
      if (pass === 0 || least === 0 || track.route.parallel) continue;
      for (const theta of [0.1, 0.16, 0.22, 0.28]) {
        for (const side of [1, -1] as const) {
          const slots = onArc(a, b, theta, side, track.route.length, TRACK.minGap);
          const covered = crowd(track, slots);
          if (covered < least - 0.005) { least = covered; track.slots = slots; track.bend = theta; }
        }
      }
    }
  }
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
  // Bend: the arc from a to b whose length is the Slots plus both clearances.
  const bend = solveHalfAngle(chord / (needed(L) + 2 * TRACK.clearance));
  return { route, slots: onArc(a, b, bend, side, L, TRACK.minGap), bend };
}

/** `count` Slots in the middle of the arc from a to b with half-angle `theta`, which bulges to `side`. */
function onArc(a: Point, b: Point, theta: number, side: 1 | -1, count: number, gap: number): Slot[] {
  const chord = Math.hypot(b.x - a.x, b.z - a.z);
  const nx = -(b.z - a.z) / chord;
  const nz = (b.x - a.x) / chord;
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
  const lead = (2 * theta * radius - count * TRACK.slotLength - (count - 1) * gap) / 2;
  return Array.from({ length: count }, (_, i) => {
    const s = lead + i * (TRACK.slotLength + gap) + TRACK.slotLength / 2;
    const angle = start + dir * (s / radius);
    const x = cx + radius * Math.cos(angle);
    const z = cz + radius * Math.sin(angle);
    // The tangent of a circle walked in direction dir.
    const heading = Math.atan2(dir * Math.cos(angle), -dir * Math.sin(angle));
    return { x, z, heading };
  });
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

/** The line of a Track from end to end, reaching `reach` past its first and last Slot. */
export function alongTrack(track: Track, reach: number): Point[] {
  const { slots } = track;
  const out = TRACK.slotLength / 2 + reach;
  const first = slots[0]!;
  const last = slots[slots.length - 1]!;
  // A bent Track keeps bending past its last Slot.
  const step = slots.length > 1 ? turn(slots[1]!.heading - first.heading) / Math.hypot(slots[1]!.x - first.x, slots[1]!.z - first.z) : 0;
  const line: Point[] = [];
  const add = (s: Slot, along: number) => {
    const heading = s.heading + (step * along) / 2;
    line.push({ x: s.x + Math.cos(heading) * along, z: s.z + Math.sin(heading) * along });
  };
  add(first, -out);
  slots.forEach((s, i) => {
    if (i === 0) add(s, -TRACK.slotLength / 4);
    line.push({ x: s.x, z: s.z });
    if (i < slots.length - 1) add(s, Math.hypot(slots[i + 1]!.x - s.x, slots[i + 1]!.z - s.z) / 2);
    else add(s, TRACK.slotLength / 4);
  });
  add(last, out);
  return line;
}

function turn(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * The Route whose Slot lies under a point of the board plane at Slot height,
 * or null. Each Slot answers for a box a little longer and wider than itself,
 * so the gaps between Slots count too; the nearest Track wins.
 */
export function slotAt(tracks: Map<RouteId, Track>, x: number, z: number, pad = 0): RouteId | null {
  let best: RouteId | null = null;
  let bestSide = Infinity;
  const maxAlong = (TRACK.slotLength + TRACK.maxGap) / 2 + pad * 0.5;
  const maxSide = 0.42 + pad;
  for (const track of tracks.values()) {
    for (const s of track.slots) {
      const dx = x - s.x;
      const dz = z - s.z;
      const along = dx * Math.cos(s.heading) + dz * Math.sin(s.heading);
      const side = Math.abs(-dx * Math.sin(s.heading) + dz * Math.cos(s.heading));
      if (Math.abs(along) <= maxAlong && side <= maxSide && side < bestSide) {
        best = track.route.id;
        bestSide = side;
      }
    }
  }
  return best;
}
