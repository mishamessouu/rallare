// Builds everything on the Table that no Player changes: the board, the land,
// the Stations and the Props. Land and sea show at once; `dress` adds the
// models when they have loaded. Things that move by themselves are in `life.ts`.
import * as T from 'three';
import type { CityId, GameMap, RouteId } from '@rallare/engine';
import { contactShadows } from './contact.js';
import { cityStyle, growth, LAND_TOP, landmarks, plainStyle, SEA, TABLE_TOP, tableProps, type Growth } from './content.js';
import land from './land.json';
import { clay, createClayBumpTexture, underClouds } from './materials.js';
import { bake, copiesOf, type Models } from './models.js';
import { relief, SAND } from './relief.js';
import { makeTable } from './table.js';
import { cityPoint, LAT_SCALE, layTracks, project, TRACK, type Point, type Track } from './tracks.js';

/** One Prop: which model, where, and its colour if the model has a `tint` part. */
export interface Placement { model: string; x: number; y: number; z: number; size: number; heading: number; tint: string }

export interface World {
  group: T.Group;
  tracks: Map<RouteId, Track>;
  stations: Map<CityId, Point>;
  placements: Placement[];
  /** What a City label should not hide if it can: the landmarks and the Slots. */
  sights: { x: number; y: number; z: number; wide: number; tall: number }[];
  /** Every model name the Board needs, except the trains and the Tracks. */
  models: string[];
  /** Puts the loaded models on the board. */
  dress(models: Models): void;
}

function smoothShape(points: number[][]): T.Shape {
  const shape = new T.Shape();
  const p = points.map(([lon, lat]) => {
    const q = project(lon!, lat!);
    return new T.Vector2(q.x, -q.z);
  });
  if (p[0]!.equals(p[p.length - 1]!)) p.pop();
  const start = p[0]!.clone().lerp(p[p.length - 1]!, 0.3);
  shape.moveTo(start.x, start.y);
  for (let i = 0; i < p.length; i++) {
    const v = p[i]!;
    const next = p[(i + 1) % p.length]!;
    const end = v.clone().lerp(next, 0.3);
    const before = next.clone().lerp(v, 0.3);
    shape.quadraticCurveTo(v.x, v.y, end.x, end.y);
    shape.lineTo(before.x, before.y);
  }
  return shape;
}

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

/** The height of a Slot's top face, where the pointer picks a Track. */
export const SLOT_TOP = LAND_TOP + 0.16;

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

export function buildWorld(map: GameMap): World {
  const group = makeTable();
  const tracks = layTracks(map);
  const stations = new Map(map.cities.map((c) => [c.id, cityPoint(c)]));
  const slots = [...tracks.values()].flatMap((t) => t.slots);
  const bump = createClayBumpTexture();

  // The land: a cliff of layered clay, and the painted country on top.
  const layer = (color: string, y: number, depth: number, bevel: number) => {
    const geometry = new T.ExtrudeGeometry(smoothShape(land.outline), { depth, bevelEnabled: true, bevelSegments: 4, bevelSize: bevel, bevelThickness: bevel, curveSegments: 6 });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new T.Mesh(geometry, underClouds(new T.MeshStandardMaterial({ color, bumpMap: bump, bumpScale: 0.04, roughness: 0.82, envMapIntensity: 0.55 })));
    mesh.position.y = y;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  layer('#b9713c', -1.2, 0.85, 0.24);
  layer(SAND, -0.42, 0.62, 0.18);
  const terrain = relief(slots, [...stations.values()], bump);
  group.add(terrain.mesh, terrain.surface);

  const placements = scatter(slots, stations, terrain.channels.flat(), terrain.height);
  group.add(contactShadows(placements.map((p) => {
    const r = (RADIUS[p.model] ?? 0.42) * p.size * 1.5;
    return new T.Matrix4().makeScale(r, 1, r).setPosition(p.x, p.y + 0.03, p.z);
  })));

  const onTable = tableProps.map((p): Placement => ({ ...p, y: TABLE_TOP, tint: p.tint ?? '#ffffff' }));
  const everything = [...placements, ...onTable];
  const names = [...new Set(everything.map((p) => p.model))];

  function dress(models: Models): void {
    const material = clay();
    const few: Parameters<typeof bake>[0] = [];
    for (const name of names) {
      const model = models.get(name);
      if (!model) continue;
      const copies = everything.filter((p) => p.model === name).map((p) => ({ matrix: matrixOf(p), tint: new T.Color(p.tint) }));
      if (copies.length < 9) {
        few.push(...copies.map((copy) => ({ model, copy })));
        continue;
      }
      for (const kind of ['clay', 'tint'] as const) {
        const geometry = model[kind];
        if (!geometry) continue;
        const mesh = copiesOf(geometry, material, copies.length);
        copies.forEach((c, i) => {
          mesh.setMatrixAt(i, c.matrix);
          if (kind === 'tint') mesh.setColorAt(i, c.tint);
        });
        group.add(mesh);
      }
    }
    const single = bake(few);
    if (single) {
      const mesh = new T.Mesh(single, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  const sights = placements.flatMap((p) => {
    const l = landmarks.find((o) => o.model === p.model && o.model !== 'silo' && (o.sea || o.tall));
    return l ? [{ x: p.x, y: p.y, z: p.z, wide: p.size, tall: (l.tall ?? 1.3) * p.size }] : [];
  });
  for (const s of slots) sights.push({ x: s.x, y: LAND_TOP, z: s.z + 0.25, wide: 0.7, tall: 0.4 });
  return { group, tracks, stations, placements, sights, models: names, dress };
}

export function matrixOf(p: { x: number; y: number; z: number; size: number; heading: number }): T.Matrix4 {
  return new T.Matrix4().makeRotationY(-p.heading).scale(new T.Vector3(p.size, p.size, p.size)).setPosition(p.x, p.y, p.z);
}

const RADIUS: Record<string, number> = Object.fromEntries([
  ...Object.values(growth).flatMap((g) => g.plants.map((p) => [p.model, p.radius] as const)),
  ...['station', 'station-grand', 'station-port', 'station-adobe'].map((name) => [name, 0.62] as const),
]);

/** Decides where every Prop stands. Seeded, so every Player sees the same board. */
function scatter(slots: Point[], stations: Map<CityId, Point>, rivers: { x: number; y: number }[], height: (x: number, z: number) => number): Placement[] {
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
