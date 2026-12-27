// Everything of the Board that stands still, as plain numbers for Blender
// (art/board.py). It runs in a browser, because relief.ts paints with a canvas.
// Coordinates are Board units: x east, y up, z south. Colours of points are linear.
import * as T from 'three';
import { US_MAP } from '@rallare/maps';
import { berthsOf } from '../src/board/berths.js';
import { boats, clouds, LAND_TOP, ROUTE_CLAY, SEA, TABLE_TOP, tableProps } from '../src/board/content.js';
import land from '../src/board/land.json';
import { PHOTO, PHOTO_EYE } from '../src/board/photo-camera.js';
import { INLAY_SIZE, RAIL_TOP, TRACK_SIZE, WAGON_SIZE } from '../src/board/railway.js';
import { SEA_SIZE } from '../src/board/sea.js';
import { alongTrack, cityPoint, layTracks, project, TRACK, type Track } from '../src/board/tracks.js';
import { relief, SAND } from './relief.js';
import { scatter } from './scatter.js';

/** The coastline with round corners and a point about every `step` units, so the edge of the cliff never folds over itself. */
function coastline(step: number): T.Vector2[] {
  const corners = land.outline.map(([lon, lat]) => {
    const q = project(lon!, lat!);
    return new T.Vector2(q.x, q.z);
  });
  if (corners[0]!.equals(corners[corners.length - 1]!)) corners.pop();
  const path = new T.Path();
  corners.forEach((v, i) => {
    const from = v.clone().lerp(corners[(i + corners.length - 1) % corners.length]!, 0.3);
    const to = v.clone().lerp(corners[(i + 1) % corners.length]!, 0.3);
    if (i === 0) path.moveTo(from.x, from.y); else path.lineTo(from.x, from.y);
    path.quadraticCurveTo(v.x, v.y, to.x, to.y);
  });
  path.closePath();
  let points = path.getSpacedPoints(Math.round(path.getLength() / 0.1)).slice(0, -1);
  const near = (i: number) => points[(i + points.length) % points.length]!;
  for (let pass = 0; pass < 10; pass++) points = points.map((p, i) => p.clone().multiplyScalar(2).add(near(i - 1)).add(near(i + 1)).divideScalar(4));
  return points.filter((_, i) => i % Math.round(step / 0.1) === 0);
}

/** One layer of the cliff under the land, cut finely for the pictures or roughly for the 3D Board. */
function cliff(colour: string, y: number, depth: number, bevel: number, step: number, bevelSegments: number) {
  const shape = new T.Shape(coastline(step).map((p) => new T.Vector2(p.x, -p.y)));
  const geometry = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments, bevelSize: bevel, bevelThickness: bevel });
  geometry.rotateX(-Math.PI / 2).translate(0, y, 0);
  return { colour, position: [...geometry.attributes.position!.array] };
}
const cliffs = (step: number, bevelSegments: number) => [cliff('#b9713c', -1.2, 0.85, 0.24, step, bevelSegments), cliff(SAND, -0.42, 0.62, 0.18, step, bevelSegments)];

/** The worn gravel path of a Track, from Station to Station: for each point where it is, how far along and how far aside. */
function roadbed(track: Track) {
  const half = 0.5;
  const line = alongTrack(track, TRACK.clearance);
  let along = 0;
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (i > 0) along += Math.hypot(p.x - a.x, p.z - a.z);
    return { x: p.x, z: p.z, sideX: (-(b.z - a.z) / length) * half, sideZ: ((b.x - a.x) / length) * half, along };
  });
}

function scene() {
  const tracks = [...layTracks(US_MAP).values()];
  const slots = tracks.flatMap((t) => t.slots);
  const stations = new Map(US_MAP.cities.map((c) => [c.id, cityPoint(c)]));
  const ground = relief(slots, [...stations.values()]);
  return {
    photo: { ...PHOTO, eye: PHOTO_EYE },
    heights: { land: LAND_TOP, sea: SEA, table: TABLE_TOP, rail: RAIL_TOP },
    sizes: { track: TRACK_SIZE.toArray(), inlay: INLAY_SIZE.toArray(), wagon: WAGON_SIZE.toArray() },
    sea: SEA_SIZE,
    coast: coastline(0.2).map((p) => [p.x, p.y]),
    land: ground.land,
    fields: { url: ground.fields.picture.toDataURL('image/png'), rect: ground.fields.rect },
    water: ground.water,
    cliffs: cliffs(0.2, 5),
    simpleCliffs: cliffs(0.6, 2),
    roadbeds: tracks.map(roadbed),
    slots: tracks.flatMap((t) => berthsOf(t).map((b) => ({ x: b.x, z: b.z, heading: b.heading, colour: ROUTE_CLAY[t.route.color] }))),
    stations: [...stations.values()],
    placements: scatter(slots, stations, ground.rivers, ground.height),
    tableProps: tableProps.map((p) => ({ ...p, y: TABLE_TOP, tint: p.tint ?? '#ffffff' })),
    boats,
    clouds,
  };
}

declare global {
  interface Window { bakeScene?: typeof scene }
}
window.bakeScene = scene;
