// Builds the Claytable world once: the Table, the painted terrain, the sculpted
// Props & Landmarks, gabled Stations, miniature steel-rail Tracks with Slots,
// and hidden Steam Locomotives + Passenger Coaches on every Slot.
// Every repeated thing is one InstancedMesh per shape, so draw calls stay low
// (ADR-0006). The Board animates it through the handles returned here.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CityId, GameMap, RouteId } from '@rallare/engine';
import { contactShadows } from './contact.js';
import { BED, dressing, GREY_BED, LAND_TOP, landmarks, ROUTE_CLAY, SEA, woodland } from './content.js';
import { drawProp, type PropName, type Shape } from './kit.js';
import land from './land.json';
import { relief } from './relief.js';
import { createClayBumpTexture } from './materials.js';
import { makeTable } from './table.js';
import { cityPoint, layTracks, project, TRACK, type Point, type Track } from './tracks.js';

function makeGableGeometry(): T.BufferGeometry {
  const s = new T.Shape();
  s.moveTo(-0.5, -0.5);
  s.lineTo(0.5, -0.5);
  s.lineTo(0, 0.5);
  s.closePath();
  const geo = new T.ExtrudeGeometry(s, {
    depth: 0.92,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  });
  geo.center();
  // Ridge runs along local X (width), slope spans local Z (depth), height along Y.
  geo.rotateY(Math.PI / 2);
  return geo;
}

function makeBoilerGeometry(): T.BufferGeometry {
  const geo = new T.CylinderGeometry(0.48, 0.48, 1, 16);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

// Uneven rock faces meet a snow line that follows each face of the summit.
function alpinePeak() {
  const pos:number[] = [], rgb:number[] = [];
  const rings = [0,0.37,0.68,1].map((level,j) => Array.from({length:8},(_,i) => {
    const angle=i*Math.PI/4;
    const r=(1-level)*(0.94+0.14*Math.sin(i*3.4+j));
    return new T.Vector3(Math.cos(angle)*r+level*0.17,level+(j===2?Math.sin(i*3.3)*0.12:0),Math.sin(angle)*r-level*0.12);
  }));
  function face(a:T.Vector3,b:T.Vector3,c:T.Vector3,color:string) {
    const ink=new T.Color(color);
    for(const v of [a,b,c]) {pos.push(v.x,v.y,v.z);rgb.push(ink.r,ink.g,ink.b);}
  }
  for(let j=0;j<3;j++) for(let i=0;i<8;i++) {
    const k=(i+1)%8, low=rings[j]!,high=rings[j+1]!;
    const ink=j===2?'#f1f0df':['#797971','#8d887b','#697572'][i%3]!;
    face(low[i]!,high[i]!,low[k]!,ink);
    if(j<2) face(low[k]!,high[i]!,high[k]!,ink);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();
  return geo;
}

function wheel() {
  const spokes = Array.from({length:8},(_,i) => {
    const shape = new T.Shape();
    const a = i*Math.PI/4;
    shape.moveTo(0,0);
    shape.lineTo(Math.cos(a),Math.sin(a));
    shape.lineTo(0.9*Math.cos(a+0.32),0.9*Math.sin(a+0.32));
    shape.closePath();
    return shape;
  });
  return new T.ExtrudeGeometry(spokes,{depth:0.3,bevelEnabled:false});
}

const GEOMETRY: Record<Shape, T.BufferGeometry> = {
  bean: new T.SphereGeometry(1, 10, 7),
  block: new RoundedBoxGeometry(1, 1, 1, 1, 0.12),
  peak: alpinePeak(),
  disc: new T.CylinderGeometry(0.5,0.5,1,16).rotateX(Math.PI/2),
  sail: wheel(),
  rock: new T.CylinderGeometry(0.45,0.55,1,7),
  brace: new T.BoxGeometry(1,1,1).scale(1.05,0.12,1).rotateZ(Math.PI/4),
  cyl: new T.CylinderGeometry(0.47, 0.50, 1, 14),
  cone: new T.ConeGeometry(0.50, 1, 14),
  gable: makeGableGeometry(),
  boiler: makeBoilerGeometry(),
};

/** One instance: where it sits and its colour. Heading is about the vertical axis. */
export interface Piece {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  heading: number;
  color: string;
}

/** A Wagon/Locomotive part. Its colour is fixed, or follows the owner. */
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
export function slotAt(tracks: Map<RouteId, Track>, x: number, z: number, pad = 0): RouteId | null {
  let best: RouteId | null = null;
  let bestSide = Infinity;
  const maxAlong = (TRACK.slotLength + TRACK.maxGap) / 2 + pad * 0.5;
  const maxSide = 0.36 + pad;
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
  const statics = new Map<Shape, Piece[]>();
  const wagonBins = new Map<Shape, WagonPiece[]>();
  const tops: Piece[] = [];
  const beds: Piece[] = [];
  const ties: Piece[] = [];
  const rails: Piece[] = [];
  const halos: Piece[] = [];
  const beacons: Piece[] = [];
  const slotRoutes: RouteId[] = [];
  const footprints: T.Matrix4[] = [];

  const clayBump = createClayBumpTexture();


  let seed = 1748;
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function landLayer(
    poly: number[][],
    mat: T.Material,
    y: number,
    depth: number,
    bevel: number,
  ): void {
    const geo = new T.ExtrudeGeometry(smoothShape(poly), {
      depth,
      bevelEnabled: true,
      bevelSegments: 4,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 6,
    });
    geo.rotateX(-Math.PI / 2);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.y = y;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Warm sandy-clay coastal cliff base + painted miniature meadow continent
  landLayer(
    land.outline,
    new T.MeshStandardMaterial({ color: '#dfa461', bumpMap: clayBump, bumpScale: 0.03, roughness: 0.82, envMapIntensity: 0.55 }),
    -0.69,
    0.99,
    0.18,
  );
  const allSlots = [...tracks.values()].flatMap((t) => t.slots);
  const terrain = relief(allSlots,[...stations.values()],clayBump);
  group.add(terrain.mesh,terrain.surface);
  // Camera looks from the south (+z): keep tall props well clear of track sightlines so no mesa/tree/cactus hides a Track.
  const clear = (x: number, z: number, r: number, tall = true) =>
    allSlots.every((s) => {
      const dx = x - s.x;
      const dz = z - s.z;
      if (Math.hypot(dx, dz) <= r + TRACK.slotLength * 0.56) return false;
      if (tall && dz > 0 && dz < r * 1.45 + 0.95 && Math.abs(dx) < r + 0.72) return false;
      return true;
    })
    && [...stations.values()].every((c) => Math.hypot(c.x - x, c.z - z) > Math.max(1.85, r + 1.05));

  function place(name: PropName, x: number, z: number, size: number, tint: string, heading: number, y = terrain.height(x,z)): void {
    const radius = Math.max(0.42, size * 0.82);
    footprints.push(new T.Matrix4().makeScale(radius, 1, radius).setPosition(x, y + 0.006, z));
    const cs = Math.cos(heading);
    const sn = Math.sin(heading);
    drawProp(name, (shape, dx, dy, dz, w, h, d, color) => {
      const list = statics.get(shape) ?? [];
      statics.set(shape, list);
      list.push({ x: x + dx * cs - dz * sn, y: y + dy, z: z + dx * sn + dz * cs, sx: w, sy: h, sz: d, color, heading });
    }, size, tint);
  }

  const dry = (x:number,z:number) => inside(x,z,land.outline) && !land.lakes.some(lake => inside(x,z,lake));
  function grove(name:'tree'|'pine'|'palm'|'cactus', x:number,z:number) {
    const palette = name === 'pine' ? woodland.pineTints : woodland.tints;
    const count = name === 'cactus' ? 2 + Math.floor(rand() * 3) : 4 + Math.floor(rand() * 5);
    const minClear = name === 'cactus' ? 0.72 : 0.64;
    for(let i=0;i<count;i++) {
      const angle=i*2.4+rand()*0.5;
      const radius=Math.sqrt(i)*0.40;
      const px=x+Math.cos(angle)*radius, pz=z+Math.sin(angle)*radius;
      if(dry(px,pz) && clear(px,pz,minClear,true)) {
        place(name,px,pz,0.52+rand()*0.58,palette[Math.floor(rand()*palette.length)]!,angle);
      }
    }
  }
  for (const region of land.regions) {
    const style = dressing[region.kind];
    if (!style?.prop) continue;
    let n = 0;
    for (let i = 0; i < 5000 && n < style.count; i++) {
      const x = rand() * 59 - 29;
      const z = rand() * 30 - 14;
      if (land.lakes.some(lake => inside(x,z,lake)) || !inside(x, z, region.polygon) || !inside(x, z, land.outline) || !clear(x, z, 1.05, true)) continue;
      if(region.name==='Appalachians') grove('tree',x,z);
      else if(style.prop==='cactus') {
        grove('cactus',x,z);
        if(clear(x+0.65,z+0.54,0.45,false)) place('scrub',x+0.65,z+0.54,0.9,'#fff',0);
        if(n%2===0 && clear(x,z,1.45,true)) place('mesa',x,z,0.58+rand()*0.38,'#be7145',rand()*6);
      } else if(style.prop==='wheat' && n%4===0) {
        place(n%12===0?'windmill':'barn',x,z,0.92,'#fff',rand()*2);
      } else place(style.prop, x, z, 0.50 + rand() * 0.52, style.prop === 'mountain' ? '#ffffff' : style.tints[n % Math.max(1, style.tints.length)] ?? '#fff', rand() * 6);
      if(style.prop==='mountain' && x<0) grove('pine',x+0.65,z);
      n++;
    }
  }
  for (let i = 0; i < woodland.attempts; i++) {
    const x = rand() * 57 - 28;
    const z = rand() * 29 - 14;
    if (!inside(x, z, land.outline) || !clear(x, z, 1.0) || land.regions.some((r) => inside(x, z, r.polygon))) continue;
    if(z>8 && x>0) grove('palm',x,z);
    else if(x<-9 && z>1) grove('cactus',x,z);
    else grove(x < -9 ? 'pine' : 'tree',x,z);
  }
  for(const river of terrain.channels.slice(0,2)) {
    for(let i=3;i<river.length;i+=5) {
      const point=river[i]!, next=river[i+1] ?? point;
      const bank=next.clone().sub(point).normalize();
      const side=i%2 ? 0.62 : -0.62;
      grove('tree',point.x-bank.y*side,point.y+bank.x*side);
    }
  }
  for (const l of landmarks) {
    const c = stations.get(l.city);
    if (c) place(l.prop, c.x + l.dx, c.z + l.dz, l.size, '#fff8e8', l.heading ?? 0, l.y < LAND_TOP ? l.y : undefined);
  }

  const coastPoints = land.outline.map(([lon,lat]) => project(lon!,lat!));
  function quay(city: Point) {
    let edge=city, nearest=Infinity;
    for(let i=1;i<coastPoints.length;i++) {
      const a=coastPoints[i-1]!, b=coastPoints[i]!;
      const dx=b.x-a.x, dz=b.z-a.z;
      const t=T.MathUtils.clamp(((city.x-a.x)*dx+(city.z-a.z)*dz)/(dx*dx+dz*dz),0,1);
      const x=a.x+t*dx, z=a.z+t*dz, d=Math.hypot(city.x-x,city.z-z);
      if(d<nearest) {nearest=d; edge={x,z};}
    }
    const heading=Math.atan2(edge.z-city.z,edge.x-city.x);
    place('pier',edge.x+Math.cos(heading)*0.84,edge.z+Math.sin(heading)*0.84,1,'#fff',heading,SEA);
  }
  const ports = new Set(['new-york','boston','san-francisco','new-orleans','miami']);
  for (const [city,c] of stations) {
    if(ports.has(city)) quay(c);
    place('station', c.x, c.z, 0.72, '#fff', 0);
    // Keep satellite buildings outside approaches to the Station.
    let placed = 0;
    for (let i=0;i<12 && placed<3;i++) {
      const angle = i*2.4;
      const x = c.x+Math.cos(angle)*0.95, z = c.z+Math.sin(angle)*0.95;
      if (!inside(x,z,land.outline) || allSlots.some(s => Math.hypot(s.x-x,s.z-z)<1.02)) continue;
      const prop = placed===0 && (city==='new-york' || city==='chicago') ? 'tower'
        : ports.has(city) ? 'warehouse' : c.x < -9 && c.z>0 ? 'adobe' : 'house';
      place(prop,x,z,0.86+rand()*0.24,c.x < -9 ? '#cfaa78' : c.x > 8 ? '#ae6850' : '#ead19c',angle);
      placed++;
    }
  }

  // Miniature railroad tracks: gravel bed, timber sleepers, satin coloured clay tile, metallic steel rails,
  // glowing halos/beacons, and hidden lead Steam Locomotive (slot 0) + Passenger Coaches (slots 1..N).
  for (const track of tracks.values()) {
    const grey = track.route.color === 'grey';
    track.slots.forEach((s, i) => {
      const cs = Math.cos(s.heading);
      const sn = Math.sin(s.heading);
      if (terrain.crossesRiver(s,TRACK.slotLength+TRACK.maxGap)) {
        place('bridge',s.x,s.z,TRACK.slotLength,'#576561',s.heading,LAND_TOP);
      }
      // Gravel ballast bed
      beds.push({ x: s.x, y: LAND_TOP + 0.06, z: s.z, sx: TRACK.slotLength + 0.14, sy: 0.18, sz: TRACK.slotWidth + 0.16, color: grey ? GREY_BED : BED, heading: s.heading });
      // Three wooden cross-tie sleepers peeking past the rails
      for (const tx of [-0.34, 0, 0.34]) {
        const dx = tx * TRACK.slotLength;
        ties.push({ x: s.x + dx * cs, y: LAND_TOP + 0.16, z: s.z + dx * sn, sx: 0.11, sy: 0.08, sz: TRACK.slotWidth + 0.10, color: '#583d28', heading: s.heading });
      }
      // Vibrant clay colour tile seated between the rails
      tops.push({ x: s.x, y: LAND_TOP + 0.21, z: s.z, sx: TRACK.slotLength * 0.96, sy: 0.26, sz: TRACK.slotWidth * 0.84, color: ROUTE_CLAY[track.route.color], heading: s.heading });
      // Twin metallic steel rails running along both edges of the slot
      for (const rz of [-1, 1]) {
        const dz = rz * (TRACK.slotWidth * 0.44);
        rails.push({ x: s.x - dz * sn, y: LAND_TOP + 0.32, z: s.z + dz * cs, sx: TRACK.slotLength + 0.08, sy: 0.075, sz: 0.055, color: '#dde5ec', heading: s.heading });
      }
      // Crisp per-slot glowing rim (never merges across gaps or parallel Double routes) + ticket path beacon
      halos.push({ x: s.x, y: LAND_TOP + 0.14, z: s.z, sx: TRACK.slotLength + 0.15, sy: 0.16, sz: TRACK.slotWidth + 0.16, color: '#ffcf24', heading: s.heading });
      beacons.push({ x: s.x, y: LAND_TOP + 0.52, z: s.z, sx: TRACK.slotLength * 0.92, sy: 0.14, sz: TRACK.slotWidth * 0.58, color: '#ffdf42', heading: s.heading });
      slotRoutes.push(track.route.id);

      // Lead Steam Locomotive on slot 0, Passenger Coaches on slots 1..N
      const propName: PropName = i === 0 ? 'loco' : 'wagon';
      drawProp(propName, (shape, dx, dy, dz, w, h, d, color) => {
        const list = wagonBins.get(shape) ?? [];
        wagonBins.set(shape, list);
        list.push({ x: s.x + dx * cs - dz * sn, y: LAND_TOP + 0.20 + dy, z: s.z + dx * sn + dz * cs, sx: w, sy: h, sz: d, color, heading: s.heading, route: track.route.id, slot: i });
      }, TRACK.slotLength, '#fff');
    });
  }

  group.add(contactShadows(footprints));

  const clayMaterial = () => new T.MeshStandardMaterial({
    roughness: 0.62,
    metalness: 0.03,
    bumpMap: clayBump,
    bumpScale: 0.022,
    envMapIntensity: 0.68,
  });
  const railMaterial = new T.MeshStandardMaterial({
    roughness: 0.28,
    metalness: 0.78,
    envMapIntensity: 1.25,
  });

  function instanced<P extends Piece>(shape: Shape, pieces: P[], hidden = false, mat?: T.Material, castShadow = true): Batch<P> {
    const mesh = new T.InstancedMesh(GEOMETRY[shape], mat ?? clayMaterial(), pieces.length);
    const color = new T.Color();
    pieces.forEach((p, i) => {
      mesh.setMatrixAt(i, matrixOf(p, 0, hidden ? 0 : 1));
      mesh.setColorAt(i, color.set(p.color.startsWith('#') ? p.color : '#ffffff'));
    });
    mesh.castShadow = castShadow;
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

  for (const [shape, pieces] of statics) {
    const mat = clayMaterial();
    mat.vertexColors = shape === 'peak';
    instanced(shape,pieces,false,mat);
  }
  // Flat track beds, timber sleepers, and thin steel rails sit flush on the land, so skipping shadow-casting cuts shadow-pass work ~60%.
  instanced('block', beds, false, undefined, false);
  instanced('block', ties, false, undefined, false);
  const slotTops = instanced('block', tops, false, undefined, false);
  instanced('block', rails, false, railMaterial, false);
  const slotHalos = unlitInstanced(halos);
  const pathBeacons = unlitInstanced(beacons);
  const wagons = [...wagonBins].map(([shape, pieces]) => instanced(shape, pieces, true));

  // The land with a little sea around it. The Table's frame may fall under the panels.
  const bounds = new T.Box3(new T.Vector3(-30.2, -1.2, -15.2), new T.Vector3(30.4, 1.4, 17.3));
  return { group, tracks, slotTops, slotHalos, pathBeacons, slotRoutes, wagons, stations, bounds };
}
