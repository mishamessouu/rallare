// Decides where every Prop stands. Only the bake runs it: the Board reads the
// result from src/board/baked.json.
import type { CityId } from '@rallare/engine';
import { cityStyle, growth, LAND_TOP, landmarks, plainStyle, SEA, type Growth } from '../src/board/content.js';
import land from '../src/board/land.json';
import { LAT_SCALE, project, type Point } from '../src/board/tracks.js';

/** One Prop: which model, where, and its colour if the model has a `tint` part. */
export interface Placement { model: string; x: number; y: number; z: number; size: number; heading: number; tint: string }

/** True when a board point lies inside a polygon of longitude-latitude pairs. */
export function inside(x: number, z: number, poly: number[][]): boolean {
  const lon = x - 96;
  const lat = 38 - z / LAT_SCALE;
  let isIn = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i]!;
    const [c, d] = poly[j]!;
    if ((b! > lat) !== (d! > lat) && lon < ((c! - a!) * (lat - b!)) / (d! - b!) + a!) isIn = !isIn;
  }
  return isIn;
}

/** Decides where every Prop stands. Seeded, so every Player sees the same board. */
export function scatter(slots: Point[], stations: Map<CityId, Point>, rivers: { x: number; y: number }[], height: (x: number, z: number) => number): Placement[] {
  let seed = 1748;
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const between = ([lo, hi]: [number, number]) => lo + rand() * (hi - lo);
  const pick = <V,>(list: V[]) => list[Math.floor(rand() * list.length)]!;

  const placements: Placement[] = [];
  const taken: { x: number; z: number; r: number }[] = [];
  const coast = land.outline.map(([lon, lat]) => project(lon!, lat!));
  const dry = (x: number, z: number, r: number) => inside(x, z, land.outline)
    && !land.lakes.some((lake) => inside(x, z, lake) || lake.some(([lon, lat]) => { const p = project(lon!, lat!); return Math.hypot(p.x - x, p.z - z) < r; }))
    && rivers.every((p) => Math.hypot(p.x - x, p.y - z) > r + 0.16)
    && coast.every((p, i) => fromLine(x, z, p, coast[(i + 1) % coast.length]!) > r + 0.1);
  /** Free of Tracks, Stations and other Props, and not in front of a Track as the camera sees it. */
  const free = (x: number, z: number, r: number, tall: number, apart = 0.85) =>
    slots.every((s) => {
      const dx = Math.abs(x - s.x);
      const dz = z - s.z;
      if (Math.hypot(dx, dz) < r + 0.62) return false;
      return !(dz > 0 && dx < r + 0.45 && dz < r + tall * 0.72 + 0.25);
    })
    && [...stations.values()].every((c) => Math.hypot(c.x - x, c.z - z) > r + 0.72 && !(z > c.z && Math.abs(x - c.x) < r + 0.5 && z - c.z < r + tall * 0.72 + 0.4))
    && taken.every((o) => Math.hypot(o.x - x, o.z - z) > (o.r + r) * apart);
  const put = (model: string, x: number, z: number, size: number, heading: number, r: number, tint = '#ffffff', y = height(x, z) - 0.02) => {
    placements.push({ model, x, y, z, size, heading, tint });
    taken.push({ x, z, r });
  };

  for (const [city, c] of stations) {
    const style = cityStyle.find((s) => s.cities.includes(city)) ?? plainStyle;
    put(style.station, c.x, c.z, 0.94, 0, 0.6, '#ffffff', LAND_TOP - 0.03);
  }
  for (const l of landmarks) {
    const c = stations.get(l.city);
    if (!c) continue;
    let size = l.size ?? 1;
    if (l.sea) { put(l.model, c.x + l.dx, c.z + l.dz, size, l.heading ?? 0, 0.9 * size, '#ffffff', SEA); continue; }
    // The free place nearest to where it wants to stand.
    const place = (): Point | null => {
      let best: Point | null = null;
      let near = 2.2;
      for (let dx = -2.4; dx <= 2.4; dx += 0.15) {
        for (let dz = -2.4; dz <= 2.4; dz += 0.15) {
          const far = Math.hypot(dx, dz);
          const x = c.x + l.dx + dx;
          const z = c.z + l.dz + dz;
          if (far < near && dry(x, z, 0.4) && free(x, z, 0.5 * size, (l.tall ?? 1) * size, 1)) { near = far; best = { x, z }; }
        }
      }
      return best;
    };
    let best = place();
    // Without room for its full size it is a little smaller.
    while (!best && size > 0.85) { size -= 0.1; best = place(); }
    if (best) put(l.model, best.x, best.z, size, l.heading ?? 0, 0.62 * size);
  }
  for (const [city, c] of stations) {
    const style = cityStyle.find((s) => s.cities.includes(city)) ?? plainStyle;
    let built = 0;
    for (let i = 0; i < 40 && built < style.houses.length; i++) {
      const angle = i * 2.4 + 1;
      const reach = 0.98 + (i / 40) * 0.9;
      const x = c.x + Math.cos(angle) * reach;
      const z = c.z + Math.sin(angle) * reach;
      if (!dry(x, z, 0.22) || !free(x, z, 0.26, 0.45, 0.9)) continue;
      put(style.houses[built]!, x, z, 0.95 + rand() * 0.2, pick([-0.25, 0, 0.2]), 0.3);
      built++;
    }
  }

  const grow = (plants: Growth[], x: number, z: number) => {
    let ticket = rand() * plants.reduce((n, p) => n + p.share, 0);
    const plant = plants.find((p) => (ticket -= p.share) <= 0) ?? plants[0]!;
    const count = plant.group ? Math.round(between(plant.group)) : 1;
    for (let i = 0; i < count; i++) {
      const size = between(plant.size);
      const r = plant.radius * size;
      const angle = i * 2.4 + rand();
      const reach = i === 0 ? 0 : Math.sqrt(i) * plant.radius * 1.75;
      const px = x + Math.cos(angle) * reach;
      const pz = z + Math.sin(angle) * reach;
      if (free(px, pz, r, plant.tall * size) && dry(px, pz, r * 0.8)) {
        const turned = plant.radius > 0.38 ? (rand() - 0.5) * 0.9 : rand() * 6.28;
        put(plant.model, px, pz, size, turned, r, plant.tints ? pick(plant.tints) : undefined);
      }
    }
  };
  for (const region of land.regions) {
    const kind = growth[region.kind];
    if (!kind) continue;
    const corners = region.polygon.map(([lon, lat]) => project(lon!, lat!));
    const xs = corners.map((p) => p.x);
    const zs = corners.map((p) => p.z);
    // Mountains, mesas and barns first, while there is room for them.
    for (const plants of [kind.plants.filter((p) => p.radius > 0.55), kind.plants]) {
      for (let i = 0; plants.length > 0 && i < kind.tries; i++) {
        const x = between([Math.min(...xs), Math.max(...xs)]);
        const z = between([Math.min(...zs), Math.max(...zs)]);
        if (inside(x, z, region.polygon) && (plants === kind.plants || i % kind.big === 0)) grow(plants, x, z);
      }
    }
  }
  const woods = growth.woods!;
  for (let i = 0; i < woods.tries; i++) {
    const x = rand() * 58 - 29;
    const z = rand() * 34 - 16;
    if (!land.regions.some((r) => inside(x, z, r.polygon))) grow(woods.plants, x, z);
  }
  return placements;
}

function fromLine(x: number, z: number, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
}
