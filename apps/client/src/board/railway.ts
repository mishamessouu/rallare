// Everything that changes when a Route changes hands: the empty Tracks with
// their Colour symbols, the glow under a Route, and the trains with the Claim
// animation. The Board tells it the state; it writes instance buffers.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { PlayerId, RouteColor, RouteId } from '@rallare/engine';
import { LAND_TOP, ROUTE_CLAY, SEAT_CLAY } from './content.js';
import { clay, clock } from './materials.js';
import { copiesOf, painted, type Models } from './models.js';
import { alongTrack, TRACK, type Point, type Track } from './tracks.js';

export const WAGON_KINDS = ['loco', 'coach', 'freight', 'caboose'] as const;
export type WagonKind = typeof WAGON_KINDS[number];

/** Trains and Tracks are drawn a little bigger than their models, so they read from far away. */
const TRACK_SIZE = new T.Vector3(1.04, 1, 1.2);
/** The coloured inlay of a Track is wider than its model: it carries the Route colour. */
const INLAY_SIZE = new T.Vector3(1.24, 1.12, 1.62);
export const WAGON_SIZE = new T.Vector3(1.09, 1.28, 1.34);
/** The top of the rails, where wheels stand. */
export const RAIL_TOP = LAND_TOP + 0.13;

/** Claim animation, in milliseconds. */
const DROP = { perSlot: 150, fall: 340, bounce: 340, height: 5.2 };

interface Berth extends Point {
  route: RouteId;
  /** 0 is the loco. Wagons drop in this order. */
  order: number;
  heading: number;
  kind: WagonKind;
}

export interface RailwayState {
  claims: Record<RouteId, PlayerId>;
  colors: Record<PlayerId, string>;
  lit: ReadonlySet<RouteId>;
  selected: RouteId | null;
  hovered: RouteId | null;
  path: ReadonlySet<RouteId>;
  lastClaim: RouteId | null;
  /** The colour of the train that hovers over the selected Route. */
  myColor: string;
}

/** Which wagon stands `order` places behind the front of a train of `length` wagons. */
export function wagonKind(order: number, length: number): WagonKind {
  if (order === 0) return 'loco';
  if (length >= 4 && order === length - 1) return 'caboose';
  return order % 2 === 1 ? 'coach' : 'freight';
}

const dummy = new T.Object3D();
const UP = new T.Vector3(0, 1, 0);
/** Track headings turn from east to south; three.js turns the other way. */
function at(x: number, y: number, z: number, heading: number, size: T.Vector3, sx = 1, sy = 1): T.Matrix4 {
  dummy.position.set(x, y, z);
  dummy.quaternion.setFromAxisAngle(UP, -heading);
  dummy.scale.set(size.x * sx, size.y * sy, size.z * sx);
  dummy.updateMatrix();
  return dummy.matrix;
}

const SYMBOLS: RouteColor[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];
const SYMBOL_PATHS: Partial<Record<RouteColor, string>> = {
  red: 'M10 4a6 6 0 1 0 0.01 0z',
  orange: 'M10 2.5L17.5 10L10 17.5L2.5 10z',
  yellow: 'M10 3L17.5 16.5L2.5 16.5z',
  green: 'M4 4h12v12h-12z',
  blue: 'M10 2.5C14 8.5 16 11 16 13A6 6 0 0 1 4 13C4 11 6 8.5 10 2.5z',
  purple: 'M10 2.5L16.5 6.2L16.5 13.8L10 17.5L3.5 13.8L3.5 6.2z',
  black: 'M7 3h6v4h4v6h-4v4H7v-4H3V7h4z',
};

/** The eight Colour symbols on one small texture, four in a row. */
function symbolTexture(): T.CanvasTexture {
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cell * 4;
  canvas.height = cell * 2;
  const g = canvas.getContext('2d')!;
  g.lineJoin = 'round';
  SYMBOLS.forEach((color, i) => {
    g.save();
    g.translate((i % 4) * cell + 12, Math.floor(i / 4) * cell + 12);
    g.scale((cell - 24) / 20, (cell - 24) / 20);
    const shape = new Path2D(SYMBOL_PATHS[color]);
    if (color === 'white') {
      // A dark ring on a white plate.
      g.fillStyle = '#fffdf6';
      g.beginPath(); g.arc(10, 10, 9.6, 0, 7); g.fill();
      g.strokeStyle = '#4d4334';
      g.lineWidth = 3.4;
      g.beginPath(); g.arc(10, 10, 5.8, 0, 7); g.stroke();
    } else {
      g.strokeStyle = color === 'yellow' ? '#6b4a06' : 'rgba(20,14,10,0.6)';
      g.lineWidth = 3;
      g.stroke(shape);
      g.fillStyle = '#ffffff';
      g.fill(shape);
    }
    g.restore();
  });
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A flat ribbon along each Track. `u` runs along it in board units, `v` across it. */
function ribbons(tracks: Track[], half: number, reach: number, y: number): T.BufferGeometry {
  const position: number[] = [];
  const ribbon: number[] = [];
  const index: number[] = [];
  tracks.forEach((track, row) => {
    const line = alongTrack(track, reach);
    let u = 0;
    const lengths = line.map((p, i) => (i ? (u += Math.hypot(p.x - line[i - 1]!.x, p.z - line[i - 1]!.z)) : 0));
    line.forEach((p, i) => {
      const before = line[Math.max(0, i - 1)]!;
      const after = line[Math.min(line.length - 1, i + 1)]!;
      const len = Math.hypot(after.x - before.x, after.z - before.z) || 1;
      const nx = -(after.z - before.z) / len;
      const nz = (after.x - before.x) / len;
      const base = position.length / 3;
      for (const side of [-1, 1]) {
        position.push(p.x + nx * half * side, y, p.z + nz * half * side);
        ribbon.push(lengths[i]!, half * side, u, row);
      }
      if (i > 0) index.push(base - 2, base - 1, base, base - 1, base + 1, base);
    });
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('ribbon', new T.Float32BufferAttribute(ribbon, 4));
  geometry.setIndex(index);
  return geometry;
}

/** The way a glow moves. The second number of its texel makes it wider, the third gives it a cream edge and no halo. */
const STILL = 0;
const BREATHE = 0.5;
const FLOW = 1;

const GLOW = {
  lit: new T.Color('#ffe02e'),
  hovered: new T.Color('#fff3bd'),
  selected: new T.Color('#ffffff'),
  path: new T.Color('#ffb300'),
  last: new T.Color('#fff6da'),
};

export class Railway {
  readonly group = new T.Group();
  /** Called when a wagon lands. `last` is the Route when its whole train is down. */
  onLand: (x: number, z: number, last: RouteId | null) => void = () => {};

  private readonly routes: RouteId[];
  private readonly berths: Berth[] = [];
  private readonly byRoute = new Map<RouteId, Berth[]>();
  private readonly bed: { clay: T.InstancedMesh | null; tint: T.InstancedMesh };
  private readonly symbols: T.InstancedMesh;
  private readonly symbolRoutes: { berth: Berth; colour: RouteColor }[] = [];
  private readonly glow: T.DataTexture;
  private readonly wagons: Record<WagonKind, { clay: T.InstancedMesh | null; tint: T.InstancedMesh; count: number }>;
  private readonly claimedAt = new Map<RouteId, number>();
  private readonly landed = new Map<RouteId, number>();
  private readonly colour = new T.Color();
  private state: RailwayState | null = null;

  constructor(private readonly tracks: Map<RouteId, Track>) {
    this.routes = [...tracks.keys()];
    for (const track of tracks.values()) {
      const n = track.slots.length;
      // Trains face east where they can, so every loco looks alike.
      const east = n > 1 ? track.slots[n - 1]!.x - track.slots[0]!.x : Math.cos(track.slots[0]!.heading);
      const forward = east >= 0;
      const list = track.slots.map((s, i): Berth => {
        const order = forward ? n - 1 - i : i;
        return { x: s.x, z: s.z, heading: forward ? s.heading : s.heading + Math.PI, route: track.route.id, order, kind: wagonKind(order, n) };
      });
      this.byRoute.set(track.route.id, list);
      this.berths.push(...list);
    }

    // Simple shapes until the models arrive.
    const material = clay();
    const plate = painted(new RoundedBoxGeometry(0.98, 0.1, 0.34, 1, 0.03).translate(0, 0.08, 0), '#ffffff');
    this.bed = { clay: null, tint: copiesOf(plate, material, this.berths.length) };
    this.bed.tint.castShadow = false;
    const box = painted(new RoundedBoxGeometry(1, 0.6, 0.46, 2, 0.1).translate(0, 0.36, 0), '#ffffff');
    this.wagons = Object.fromEntries(WAGON_KINDS.map((kind) => {
      const capacity = Math.max(1, this.berths.filter((b) => b.kind === kind).length);
      const tint = copiesOf(box, clay({ roughness: 0.42 }), capacity);
      tint.count = 0;
      return [kind, { clay: null, tint, count: 0 }];
    })) as unknown as Railway['wagons'];
    this.group.add(this.bed.tint, ...WAGON_KINDS.map((kind) => this.wagons[kind].tint));

    this.symbols = this.makeSymbols();
    this.glow = new T.DataTexture(new Float32Array(this.routes.length * 2 * 4), this.routes.length, 2, T.RGBAFormat, T.FloatType);
    this.group.add(this.makeRoadbed(), this.makeGlow());
  }

  /** Swaps the simple shapes for the clay models. */
  useModels(models: Models): void {
    const track = models.get('track');
    if (track?.tint) this.bed.tint.geometry = track.tint;
    if (track?.clay) {
      this.bed.clay = copiesOf(track.clay, clay(), this.berths.length);
      this.bed.clay.castShadow = false;
      this.group.add(this.bed.clay);
    }
    for (const kind of WAGON_KINDS) {
      const model = models.get(kind);
      if (!model?.tint) continue;
      const wagon = this.wagons[kind];
      wagon.tint.geometry = model.tint;
      if (model.clay) {
        wagon.clay = copiesOf(model.clay, clay({ roughness: 0.5 }), wagon.tint.instanceMatrix.count);
        wagon.clay.count = 0;
        this.group.add(wagon.clay);
      }
    }
    if (this.state) this.draw(this.state);
  }

  /** Starts the Claim animation of new Claims. With `still`, their trains just stand there. */
  claim(claims: Record<RouteId, PlayerId>, now: number, still: boolean): void {
    for (const route of Object.keys(claims)) {
      if (!this.claimedAt.has(route)) {
        this.claimedAt.set(route, still ? -Infinity : now);
        this.landed.set(route, still ? Infinity : 0);
      }
    }
    for (const route of [...this.claimedAt.keys()]) if (!claims[route]) this.claimedAt.delete(route);
  }

  /** How many Claim animations run now. */
  running(now: number): number {
    let n = 0;
    for (const [route, start] of this.claimedAt) {
      if (now - start < ((this.byRoute.get(route)?.length ?? 1) - 1) * DROP.perSlot + DROP.fall + DROP.bounce) n++;
    }
    return n;
  }

  skip(): void {
    for (const route of this.claimedAt.keys()) { this.claimedAt.set(route, -Infinity); this.landed.set(route, Infinity); }
  }

  /** The front of the train on a claimed Route, where its smoke comes from. */
  chimney(route: RouteId): { x: number; z: number; heading: number } | null {
    return this.byRoute.get(route)?.find((b) => b.order === 0) ?? null;
  }

  /** Draws what depends on the state only: Tracks, symbols and glows. */
  draw(state: RailwayState): void {
    this.state = state;
    const { claims, path } = state;
    const lift = (route: RouteId) => (claims[route] ? 0
      : route === state.selected || route === state.hovered ? 0.12
        : state.lit.has(route) || path.has(route) ? 0.05 : 0);

    this.berths.forEach((b, i) => {
      const route = this.tracks.get(b.route)!.route;
      const owner = claims[b.route];
      const y = LAND_TOP + lift(b.route);
      this.bed.clay?.setMatrixAt(i, at(b.x, y, b.z, b.heading, TRACK_SIZE));
      this.bed.tint.setMatrixAt(i, at(b.x, y, b.z, b.heading, this.bed.clay ? INLAY_SIZE : TRACK_SIZE));
      this.colour.set(owner ? seatClay(state.colors[owner]) : ROUTE_CLAY[route.color]);
      if (owner) this.colour.multiplyScalar(0.55);
      else if (path.size > 0 && !path.has(b.route) && b.route !== state.hovered) this.colour.lerp(DIM, 0.4);
      this.bed.tint.setColorAt(i, this.colour);
    });
    this.symbolRoutes.forEach(({ berth }, i) => {
      const size = claims[berth.route] ? 0 : 0.64;
      dummy.position.set(berth.x, LAND_TOP + 0.175 + lift(berth.route), berth.z);
      dummy.quaternion.identity();
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      this.symbols.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of [this.bed.clay, this.bed.tint, this.symbols]) refresh(mesh);

    const data = this.glow.image.data as Float32Array;
    this.routes.forEach((route, i) => {
      const owner = claims[route];
      let colour = GLOW.lit;
      let strength = 0;
      let motion = STILL;
      let wider = 0;
      let edge = 0;
      if (route === state.selected) { colour = GLOW.selected; strength = 1; }
      else if (path.has(route)) { colour = GLOW.path; strength = 1; motion = FLOW; wider = 0.2; }
      else if (route === state.hovered && !owner) { colour = GLOW.hovered; strength = state.lit.has(route) ? 1 : 0.5; }
      else if (state.lit.has(route)) { strength = path.size > 0 ? 0.4 : 1; motion = BREATHE; }
      else if (owner && route === state.lastClaim) { colour = this.colour.set(seatClay(state.colors[owner])).lerp(GLOW.last, 0.4); strength = 0.9; motion = BREATHE; wider = 0.04; }
      else if (owner) { colour = this.colour.set(seatClay(state.colors[owner])); strength = path.size > 0 ? 0.4 : 0.95; wider = 0.04; edge = 1; }
      data.set([colour.r, colour.g, colour.b, strength], i * 4);
      data.set([motion, wider, edge, 0], (this.routes.length + i) * 4);
    });
    this.glow.needsUpdate = true;
  }

  /** Draws the trains. Returns true while something moves. */
  drawTrains(now: number): boolean {
    const state = this.state;
    if (!state) return false;
    for (const kind of WAGON_KINDS) this.wagons[kind].count = 0;
    const put = (b: Berth, y: number, colour: string, wide = 1, high = 1) => {
      const wagon = this.wagons[b.kind];
      const matrix = at(b.x, y, b.z, b.heading, WAGON_SIZE, wide, high);
      wagon.tint.setMatrixAt(wagon.count, matrix);
      wagon.clay?.setMatrixAt(wagon.count, matrix);
      wagon.tint.setColorAt(wagon.count, this.colour.set(colour));
      wagon.count++;
    };

    // When claimed Routes are pointed out, as in the Final scores, the other trains step back.
    const show = [...state.path].some((route) => state.claims[route]);
    for (const [route, start] of this.claimedAt) {
      const owner = state.claims[route];
      const berths = this.byRoute.get(route);
      if (!owner || !berths) continue;
      const seat = seatClay(state.colors[owner]);
      const colour = show && !state.path.has(route) ? `#${this.colour.set(seat).lerp(DIM, 0.6).getHexString()}` : seat;
      let down = 0;
      for (const b of berths) {
        const t = now - start - b.order * DROP.perSlot;
        if (t < 0) continue;
        if (t < DROP.fall) {
          // Speeds up as it falls, a little stretched.
          const u = t / DROP.fall;
          put(b, RAIL_TOP + DROP.height * (1 - u * u), colour, 0.94, 1.12);
          continue;
        }
        down++;
        const u = Math.min(1, (t - DROP.fall) / DROP.bounce);
        // Squash, spring up, settle.
        const spring = Math.cos(u * Math.PI * 3) * (1 - u) ** 2;
        put(b, RAIL_TOP + 0.34 * Math.max(0, Math.sin(u * Math.PI * 1.5 - 0.6)) * (1 - u), colour, 1 + 0.2 * spring, 1 - 0.38 * spring);
      }
      const before = this.landed.get(route) ?? Infinity;
      if (down > before) {
        this.landed.set(route, down);
        for (const b of berths) if (b.order >= before && b.order < down) this.onLand(b.x, b.z, b.order === berths.length - 1 ? route : null);
      }
    }
    // Your train waits above the Route you picked.
    if (state.selected && !state.claims[state.selected]) {
      for (const b of this.byRoute.get(state.selected) ?? []) {
        put(b, RAIL_TOP + 0.75 + 0.12 * Math.sin(clock.value * 3.2 - b.order * 0.7), seatClay(state.myColor));
      }
    }
    for (const kind of WAGON_KINDS) {
      const { clay: body, tint, count } = this.wagons[kind];
      for (const mesh of [body, tint]) if (mesh) { mesh.count = count; refresh(mesh); }
    }
    return this.running(now) > 0;
  }

  private makeSymbols(): T.InstancedMesh {
    for (const b of this.berths) {
      const colour = this.tracks.get(b.route)!.route.color;
      if (SYMBOLS.includes(colour)) this.symbolRoutes.push({ berth: b, colour });
    }
    const quad = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const cells = this.symbolRoutes.flatMap(({ colour }) => {
      const i = SYMBOLS.indexOf(colour);
      return [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 2];
    });
    quad.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(cells), 2));
    const material = new T.MeshBasicMaterial({ map: symbolTexture(), transparent: true, depthWrite: false, toneMapped: false });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'attribute vec2 cell;\nvoid main() {')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = uv * vec2(0.25, 0.5) + cell;');
    };
    const mesh = copiesOf(quad, material, this.symbolRoutes.length);
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.renderOrder = 3;
    this.group.add(mesh);
    return mesh;
  }

  /** A worn gravel path from Station to Station, so a Track always reads as one line. */
  private makeRoadbed(): T.Mesh {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'attribute vec4 ribbon; varying vec4 r; void main() { r = ribbon; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec4 r;
        void main() {
          float edge = 1.0 - smoothstep(0.24, 0.40, abs(r.y) + 0.03 * sin(r.x * 9.0 + r.w));
          gl_FragColor = vec4(0.30, 0.20, 0.115, edge * 0.55);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new T.Mesh(ribbons([...this.tracks.values()], 0.5, TRACK.clearance, LAND_TOP + 0.01), material);
    mesh.renderOrder = 1;
    return mesh;
  }

  /** One ribbon of light under every Route. A small texture holds the colour of each, so all of them are one draw call. */
  private makeGlow(): T.Mesh {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { glow: { value: this.glow }, time: clock },
      vertexShader: `attribute vec4 ribbon; uniform sampler2D glow; varying vec4 r; varying vec4 light; varying vec3 way;
        void main() {
          r = ribbon;
          light = texelFetch(glow, ivec2(int(ribbon.w), 0), 0);
          way = texelFetch(glow, ivec2(int(ribbon.w), 1), 0).xyz;
          gl_Position = light.a > 0.0 ? projectionMatrix * modelViewMatrix * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `uniform float time; varying vec4 r; varying vec4 light; varying vec3 way;
        void main() {
          float motion = way.x;
          // Distance from the edge of the Track: 0 on it, growing outwards.
          vec2 q = vec2(abs(r.x - r.z * 0.5) - r.z * 0.5 + 0.84, abs(r.y) - 0.26);
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.16 - way.y;
          bool still = motion < 0.25;
          bool flow = motion > 0.75;
          float breathe = still ? 1.0 : 0.80 + 0.20 * sin(time * 3.0);
          float solid = 1.0 - smoothstep(0.075, 0.105, d);
          float halo = exp(-max(d, 0.0) * 7.5) * 0.75 * (1.0 - smoothstep(0.30, 0.42, d));
          vec3 colour = light.rgb;
          if (flow) {
            float wave = smoothstep(0.35, 0.65, abs(fract(r.x * 0.45 - time * 0.9) - 0.5) * 2.0);
            colour = mix(colour, vec3(1.0, 0.97, 0.75), wave * 0.9);
            halo = min(1.0, exp(-max(d, 0.0) * 4.5) * 1.1) * (1.0 - smoothstep(0.32, 0.58, d));
          }
          if (way.z > 0.5) colour = mix(colour, vec3(1.0, 0.90, 0.70), smoothstep(0.045, 0.06, d));
          float alpha = way.z > 0.5 || (still && light.a < 0.7) ? solid * light.a : max(solid, halo * breathe) * light.a;
          gl_FragColor = vec4(colour, alpha);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new T.Mesh(ribbons([...this.tracks.values()], 1.2, 0.7, LAND_TOP + 0.03), material);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return mesh;
  }
}

const DIM = new T.Color('#a39d8c');

/** The clay of a Seat colour, for everything that is a train. */
export const seatClay = (colour = '#888888') => SEAT_CLAY[colour] ?? colour;

function refresh(mesh: T.InstancedMesh | null): void {
  if (!mesh) return;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
