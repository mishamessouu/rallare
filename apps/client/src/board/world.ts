// Builds the Claytable world once: the Table, the land, the Props, the
// Stations, the Tracks with their Slots, and a hidden Wagon on every Slot.
// Every repeated thing is one InstancedMesh per shape, so draw calls stay low
// (ADR-0006). The Board animates it through the handles returned here.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CityId, GameMap, RouteId } from '@rallare/engine';
import { contactShadows } from './contact.js';
import { BED, dressing, GREY_BED, LAND_TOP, landmarks, ROUTE_CLAY, SEA, woodland } from './content.js';
import { drawProp, type PropName, type Shape } from './kit.js';
import land from './land.json';
import { makeTable } from './table.js';
import { cityPoint, layTracks, project, TRACK, type Point, type Track } from './tracks.js';

const GEOMETRY: Record<Shape, T.BufferGeometry> = {
  bean: new T.SphereGeometry(1, 14, 10),
  block: new RoundedBoxGeometry(1, 1, 1, 2, 0.22),
  peak: new T.LatheGeometry(
    [[0, 0], [0.83, 0], [0.98, 0.07], [1, 0.19], [0.91, 0.39], [0.61, 0.72], [0.34, 0.93], [0.16, 0.99], [0, 1]].map(([x, y]) => new T.Vector2(x, y)),
    18,
  ),
};

/** One instance: where it sits and its colour. Heading is about the vertical axis. */
export interface Piece {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  heading: number;
  color: string;
}

/** A Wagon part. Its colour is fixed, or follows the owner. */
export interface WagonPiece extends Piece {
  route: RouteId;
  slot: number;
}

export interface Batch<P extends Piece = Piece> {
  mesh: T.InstancedMesh;
  pieces: P[];
}

export interface World {
  group: T.Group;
  tracks: Map<RouteId, Track>;
  /** The coloured top of every Slot, one instance per Slot, in the order of `slotRoutes`. */
  slotTops: Batch;
  /** Unlit glowing rim under every Slot, shown for Lit routes, Ticket paths, and hovered/selected routes. */
  slotHalos: Batch;
  /** Unlit elevated beacon bar above every Slot, shown for Ticket paths and hovered/selected routes. */
  pathBeacons: Batch;
  slotRoutes: RouteId[];
  wagons: Batch<WagonPiece>[];
  stations: Map<CityId, Point>;
  /** The board's outer box, for fitting the camera. */
  bounds: T.Box3;
}

const dummy = new T.Object3D();

export function matrixOf(p: Piece, lift = 0, scale = 1): T.Matrix4 {
  dummy.position.set(p.x, p.y + lift, p.z);
  // Track headings are measured in the x-z plane with z to the south; three.js turns the other way.
  dummy.rotation.set(0, -p.heading, 0);
  dummy.scale.set(p.sx * scale, p.sy * scale, p.sz * scale);
  dummy.updateMatrix();
  return dummy.matrix;
}

function smoothShape(points: number[][]): T.Shape {
  const shape = new T.Shape();
  const p = points.map(([lon, lat]) => {
    const q = project(lon!, lat!);
    return new T.Vector2(q.x, -q.z);
  });
  if (p[0]!.equals(p[p.length - 1]!)) p.pop();
  const start = p[0]!.clone().lerp(p[p.length - 1]!, 0.22);
  shape.moveTo(start.x, start.y);
  for (let i = 0; i < p.length; i++) {
    const v = p[i]!;
    const next = p[(i + 1) % p.length]!;
    const end = v.clone().lerp(next, 0.22);
    const before = next.clone().lerp(v, 0.22);
    shape.quadraticCurveTo(v.x, v.y, end.x, end.y);
    shape.lineTo(before.x, before.y);
  }
  return shape;
}

/** True when a board point lies inside a polygon of longitude-latitude pairs. */
export function inside(x: number, z: number, poly: number[][]): boolean {
  const lon = x - 96;
  const lat = 38 - z / 1.25;
  let isIn = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i]!;
    const [c, d] = poly[j]!;
    if ((b! > lat) !== (d! > lat) && lon < ((c! - a!) * (lat - b!)) / (d! - b!) + a!) isIn = !isIn;
  }
  return isIn;
}

/** The height of a Slot's top face, where the pointer picks a Track. */
export const SLOT_TOP = LAND_TOP + 0.37;

/**
 * The Route whose Slot lies under a point of the board plane at Slot height,
 * or null. Each Slot answers for a box a little longer and wider than itself,
 * so the gaps between Slots count too; the nearest Track wins.
 */
export function slotAt(tracks: Map<RouteId, Track>, x: number, z: number): RouteId | null {
  let best: RouteId | null = null;
  let bestSide = Infinity;
  for (const track of tracks.values()) {
    for (const s of track.slots) {
      const dx = x - s.x;
      const dz = z - s.z;
      const along = dx * Math.cos(s.heading) + dz * Math.sin(s.heading);
      const side = Math.abs(-dx * Math.sin(s.heading) + dz * Math.cos(s.heading));
      if (Math.abs(along) <= (TRACK.slotLength + TRACK.maxGap) / 2 && side <= 0.36 && side < bestSide) {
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
  const statics = new Map<Shape, Piece[]>();
  const wagonBins = new Map<Shape, WagonPiece[]>();
  const tops: Piece[] = [];
  const beds: Piece[] = [];
  const halos: Piece[] = [];
  const beacons: Piece[] = [];
  const slotRoutes: RouteId[] = [];
  const footprints: T.Matrix4[] = [];

  let seed = 1748;
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function landLayer(poly: number[][], color: string, y: number, depth: number, bevel: number): void {
    const geo = new T.ExtrudeGeometry(smoothShape(poly), { depth, bevelEnabled: true, bevelSegments: 3, bevelSize: bevel, bevelThickness: bevel, curveSegments: 5 });
    geo.rotateX(-Math.PI / 2);
    const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: 0.82 }));
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  landLayer(land.outline, '#ebb575', -0.69, 0.63, 0.34);
  landLayer(land.outline, '#b9d888', -0.06, 0.23, 0.29);
  for (const region of land.regions) {
    const color = dressing[region.kind]?.ground;
    if (color) landLayer(region.polygon, color, 0.457, 0.025, 0.036);
  }
  for (const lake of land.lakes) landLayer(lake, '#5dbfcc', 0.46, 0.025, 0.03);

  const allSlots = [...tracks.values()].flatMap((t) => t.slots);
  const clear = (x: number, z: number, r: number) =>
    allSlots.every((s) => Math.hypot(s.x - x, s.z - z) > r + TRACK.slotLength * 0.42)
    && [...stations.values()].every((c) => Math.hypot(c.x - x, c.z - z) > 1.7);

  function place(name: PropName, x: number, z: number, size: number, tint: string, heading: number, y = LAND_TOP): void {
    const radius = Math.max(0.42, size * 0.8);
    footprints.push(new T.Matrix4().makeScale(radius, 1, radius).setPosition(x, y + 0.006, z));
    const cs = Math.cos(heading);
    const sn = Math.sin(heading);
    drawProp(name, (shape, dx, dy, dz, w, h, d, color) => {
      const list = statics.get(shape) ?? [];
      statics.set(shape, list);
      list.push({ x: x + dx * cs - dz * sn, y: y + dy, z: z + dx * sn + dz * cs, sx: w, sy: h, sz: d, color, heading });
    }, size, tint);
  }

  for (const region of land.regions) {
    const style = dressing[region.kind];
    if (!style?.prop) continue;
    let n = 0;
    for (let i = 0; i < 5000 && n < style.count; i++) {
      const x = rand() * 59 - 29;
      const z = rand() * 30 - 14;
      if (!inside(x, z, region.polygon) || !inside(x, z, land.outline) || !clear(x, z, 0.9)) continue;
      place(style.prop, x, z, 0.66 + rand() * 0.8, style.tints[n % Math.max(1, style.tints.length)] ?? '#fff', rand() * 6);
      n++;
    }
  }
  for (let i = 0; i < woodland.attempts; i++) {
    const x = rand() * 57 - 28;
    const z = rand() * 29 - 14;
    if (!inside(x, z, land.outline) || !clear(x, z, 1.0) || land.regions.some((r) => inside(x, z, r.polygon))) continue;
    place('tree', x, z, 0.75 + rand() * 0.75, woodland.tints[Math.floor(rand() * woodland.tints.length)]!, 0);
  }
  for (const l of landmarks) {
    const c = stations.get(l.city);
    if (c) place(l.prop, c.x + l.dx, c.z + l.dz, l.size, '#fff', 0, l.y);
  }
  // Ripples on the sea, in small groups around the coast.
  const ripples: Piece[] = [];
  for (let i = 0; i < 90; i++) {
    const x = rand() * 60 - 30;
    const z = rand() * 33 - 15.5;
    if (inside(x, z, land.outline)) continue;
    ripples.push({ x, y: SEA + 0.025, z, sx: 0.26 + rand() * 0.64, sy: 0.035, sz: 0.072, color: '#a5dcd5', heading: 0 });
    if (i % 3 === 0) ripples.push({ x: x + 0.49, y: SEA + 0.025, z: z + 0.23, sx: 0.26, sy: 0.035, sz: 0.068, color: '#a5dcd5', heading: 0 });
  }
  statics.set('bean', [...(statics.get('bean') ?? []), ...ripples]);
  for (const c of stations.values()) place('station', c.x, c.z, 0.7, '#fff', 0);

  for (const track of tracks.values()) {
    const grey = track.route.color === 'grey';
    track.slots.forEach((s, i) => {
      beds.push({ x: s.x, y: LAND_TOP + 0.07, z: s.z, sx: TRACK.slotLength + 0.1, sy: 0.2, sz: TRACK.slotWidth + 0.1, color: grey ? GREY_BED : BED, heading: s.heading });
      tops.push({ x: s.x, y: LAND_TOP + 0.22, z: s.z, sx: TRACK.slotLength, sy: 0.3, sz: TRACK.slotWidth, color: ROUTE_CLAY[track.route.color], heading: s.heading });
      halos.push({ x: s.x, y: LAND_TOP + 0.14, z: s.z, sx: TRACK.slotLength + 0.42, sy: 0.16, sz: TRACK.slotWidth + 0.42, color: '#ffe454', heading: s.heading });
      beacons.push({ x: s.x, y: LAND_TOP + 0.52, z: s.z, sx: TRACK.slotLength * 0.94, sy: 0.15, sz: TRACK.slotWidth * 0.64, color: '#ffdf42', heading: s.heading });
      slotRoutes.push(track.route.id);
      const cs = Math.cos(s.heading);
      const sn = Math.sin(s.heading);
      drawProp('wagon', (shape, dx, dy, dz, w, h, d, color) => {
        const list = wagonBins.get(shape) ?? [];
        wagonBins.set(shape, list);
        list.push({ x: s.x + dx * cs - dz * sn, y: LAND_TOP + 0.22 + dy, z: s.z + dx * sn + dz * cs, sx: w, sy: h, sz: d, color, heading: s.heading, route: track.route.id, slot: i });
      }, TRACK.slotLength, '#fff');
    });
  }

  group.add(contactShadows(footprints));

  const material = () => new T.MeshStandardMaterial({ roughness: 0.7 });
  function instanced<P extends Piece>(shape: Shape, pieces: P[], hidden = false): Batch<P> {
    const mesh = new T.InstancedMesh(GEOMETRY[shape], material(), pieces.length);
    const color = new T.Color();
    pieces.forEach((p, i) => {
      mesh.setMatrixAt(i, matrixOf(p, 0, hidden ? 0 : 1));
      mesh.setColorAt(i, color.set(p.color.startsWith('#') ? p.color : '#ffffff'));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, pieces };
  }
  function unlitInstanced(pieces: Piece[]): Batch {
    const mesh = new T.InstancedMesh(GEOMETRY.block, new T.MeshBasicMaterial({ color: '#ffffff' }), pieces.length);
    const color = new T.Color();
    pieces.forEach((p, i) => {
      mesh.setMatrixAt(i, matrixOf(p, 0, 0));
      mesh.setColorAt(i, color.set(p.color));
    });
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, pieces };
  }
  for (const [shape, pieces] of statics) instanced(shape, pieces);
  instanced('block', beds);
  const slotTops = instanced('block', tops);
  const slotHalos = unlitInstanced(halos);
  const pathBeacons = unlitInstanced(beacons);
  const wagons = [...wagonBins].map(([shape, pieces]) => instanced(shape, pieces, true));

  // The land with a little sea around it. The Table's frame may fall under the panels.
  const bounds = new T.Box3(new T.Vector3(-30.2, -1.2, -15.2), new T.Vector3(30.4, 1.4, 17.3));
  return { group, tracks, slotTops, slotHalos, pathBeacons, slotRoutes, wagons, stations, bounds };
}
