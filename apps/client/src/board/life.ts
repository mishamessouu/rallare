// Everything that moves by itself: smoke, boats, a balloon, windmills and
// clouds, and the train that drives a finished Destination ticket. Cheap on
// purpose: a few instanced meshes, no physics.
import * as T from 'three';
import type { RouteId } from '@rallare/engine';
import { boats, clouds, LAND_TOP, SEA, WINDMILL_HUB } from './content.js';
import { clay } from './materials.js';
import { copiesOf, type Models } from './models.js';
import type { WagonKind } from './berths.js';
import { RAIL_TOP, WAGON_SIZE } from './railway.js';
import { alongTrack, type Point, type Track } from './tracks.js';
import type { Placement } from './world.js';

const dummy = new T.Object3D();
const UP = new T.Vector3(0, 1, 0);

/** Small balls of clay smoke, dust and confetti. They grow, rise and shrink away. */
export class Puffs {
  readonly mesh: T.InstancedMesh;
  private readonly live: { at: T.Vector3; go: T.Vector3; born: number; life: number; size: number; fall: number; colour: T.Color }[] = [];

  constructor(capacity = 180) {
    const material = new T.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 1.1 });
    this.mesh = copiesOf(new T.IcosahedronGeometry(1, 1), material, capacity);
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new T.Color());
  }

  add(x: number, y: number, z: number, go: [number, number, number], size: number, life: number, colour = '#fff7e8', now = performance.now(), fall = 0): void {
    if (this.live.length >= this.mesh.instanceMatrix.count) this.live.shift();
    this.live.push({ at: new T.Vector3(x, y, z), go: new T.Vector3(...go), born: now, life, size, fall, colour: new T.Color(colour) });
  }

  /** A ring of dust where a wagon lands. */
  dust(x: number, z: number): void {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28 + Math.random();
      this.add(x + Math.cos(a) * 0.3, RAIL_TOP, z + Math.sin(a) * 0.3, [Math.cos(a) * 1.3, 0.7, Math.sin(a) * 1.3], 0.17 + Math.random() * 0.12, 620, '#f3dfb8');
    }
  }

  smoke(x: number, y: number, z: number, size = 0.2): void {
    this.add(x, y, z, [(Math.random() - 0.3) * 0.5, 1.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4], size * (0.8 + Math.random() * 0.5), 1100);
  }

  /** A loco lets off steam. */
  steam(x: number, z: number): void {
    for (let i = 0; i < 6; i++) this.add(x, RAIL_TOP + 1.1, z, [(Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.6, (Math.random() - 0.5) * 1.2], 0.22 + Math.random() * 0.14, 1300, '#ffffff');
  }

  confetti(x: number, z: number, colour: string): void {
    const colours = [colour, '#ffd23c', '#ffffff', colour, '#ff7a3c'];
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * 6.28;
      const out = 0.8 + Math.random() * 2.6;
      this.add(x, LAND_TOP + 1.2, z, [Math.cos(a) * out, 4 + Math.random() * 4, Math.sin(a) * out], 0.08 + Math.random() * 0.08, 1500, colours[i % colours.length], performance.now(), 9);
    }
  }

  /** Returns true while there is something to draw. */
  update(now: number): boolean {
    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) if (now - this.live[i]!.born > this.live[i]!.life) this.live.splice(i, 1);
    for (const p of this.live) {
      const s = (now - p.born) / 1000;
      const u = Math.max(0, (now - p.born) / p.life);
      const slow = p.fall ? s : (1 - Math.exp(-3 * s)) / 3 * 1.6;
      dummy.position.set(p.at.x + p.go.x * slow, p.at.y + p.go.y * slow - 0.5 * p.fall * s * s, p.at.z + p.go.z * slow);
      dummy.quaternion.identity();
      dummy.scale.setScalar(p.size * (p.fall ? 1 - u ** 4 : Math.min(1, 0.45 + u * 3) * (1 - u ** 2.4)) + 0.0001);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(n, dummy.matrix);
      this.mesh.setColorAt(n++, p.colour);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return n > 0;
  }
}

/** Boats, clouds, the balloon and the windmill blades. */
export class Drift {
  readonly group = new T.Group();
  private readonly movers: { mesh: T.InstancedMesh; index: number; pose(t: number): void }[] = [];

  useModels(models: Models, placements: Placement[]): void {
    const material = clay();
    const add = (name: string, poses: ((t: number) => void)[]) => {
      const geometry = models.get(name)?.clay;
      if (!geometry || poses.length === 0) return;
      const mesh = copiesOf(geometry, material, poses.length);
      mesh.castShadow = false;
      poses.forEach((pose, index) => this.movers.push({ mesh, index, pose }));
      this.group.add(mesh);
    };
    for (const name of new Set(boats.map((b) => b.model))) {
      add(name, boats.filter((b) => b.model === name).map((b, i) => (t: number) => {
        const phase = b.x + i;
        // Boats sail a slow loop; the whale comes up and dives.
        const whale = name === 'whale';
        const sail = whale ? 0 : Math.sin(t * 0.06 + phase) * 1.1;
        dummy.position.set(b.x + Math.cos(b.heading) * sail, SEA + (whale ? -0.18 + 0.16 * Math.sin(t * 0.8 + phase) : 0.03 * Math.sin(t * 1.6 + phase)), b.z + Math.sin(b.heading) * sail);
        dummy.rotation.set(0.05 * Math.sin(t * 1.1 + phase), -b.heading, 0.07 * Math.sin(t * 1.4 + phase), 'YXZ');
        dummy.scale.setScalar(b.size);
      }));
    }
    add('cloud', clouds.map((c) => (t: number) => {
      dummy.position.set(c.x + 0.7 * Math.sin(t * 0.07 + c.z), c.y + 0.1 * Math.sin(t * 0.5 + c.x), c.z);
      dummy.rotation.set(0, 0.12 * Math.sin(t * 0.05 + c.x), 0);
      dummy.scale.setScalar(c.size);
    }));
    add('balloon', [(t) => {
      dummy.position.set(-6.6 + 0.35 * Math.sin(t * 0.13), 2.9 + 0.18 * Math.sin(t * 0.7), 7.9 + 0.25 * Math.sin(t * 0.17));
      dummy.rotation.set(0.04 * Math.sin(t * 0.9), t * 0.12, 0.04 * Math.sin(t * 0.7));
      dummy.scale.setScalar(1.15);
    }]);
    add('windmill-blades', placements.filter((p) => p.model === 'windmill').map((p, i) => (t: number) => {
      dummy.position.set(p.x - Math.sin(p.heading) * WINDMILL_HUB.z * p.size, p.y + WINDMILL_HUB.y * p.size, p.z + Math.cos(p.heading) * WINDMILL_HUB.z * p.size);
      dummy.rotation.set(0, -p.heading, -t * (0.9 + 0.13 * (i % 4)) - i, 'YXZ');
      dummy.scale.setScalar(p.size);
    }));
    this.update(0);
  }

  update(t: number): void {
    const touched = new Set<T.InstancedMesh>();
    for (const m of this.movers) {
      m.pose(t);
      dummy.updateMatrix();
      m.mesh.setMatrixAt(m.index, dummy.matrix);
      touched.add(m.mesh);
    }
    dummy.rotation.set(0, 0, 0, 'XYZ');
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
  }
}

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

const JOURNEY = { ms: 4200, fade: 700, size: 1.55, height: 1.02 };
const JOURNEY_TRAIN: WagonKind[] = ['loco', 'coach', 'freight', 'caboose'];

/** A big bright train on a ribbon of light, above the trains that stand on the Routes. */
export class JourneyTrain {
  readonly group = new T.Group();
  private curve: T.CatmullRomCurve3 | null = null;
  private started = 0;
  private colour = '#ffffff';
  private puffed = 0;
  private ended = false;
  private readonly wagons: { clay: T.Mesh | null; tint: T.Mesh | null }[] = [];
  private readonly ribbon: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly tint = clay({ roughness: 0.38 });

  constructor(private readonly puffs: Puffs) {
    this.ribbon = new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { head: { value: 0 }, fade: { value: 1 }, colour: { value: new T.Color() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float head; uniform float fade; uniform vec3 colour; varying vec2 vUv;
        void main() {
          if (vUv.x > head) discard;
          float across = abs(vUv.y);
          float core = 1.0 - smoothstep(0.30, 0.42, across);
          float halo = 1.0 - smoothstep(0.35, 1.0, across);
          vec3 light = mix(vec3(1.0, 0.76, 0.16), mix(vec3(1.0, 0.97, 0.78), colour, 0.12), core);
          gl_FragColor = vec4(light, max(core * 0.95, halo * 0.75) * fade);
          #include <colorspace_fragment>
        }`,
    }));
    this.ribbon.renderOrder = 4;
    this.ribbon.frustumCulled = false;
    this.group.add(this.ribbon);
    this.group.visible = false;
  }

  useModels(models: Models): void {
    for (const kind of JOURNEY_TRAIN) {
      const model = models.get(kind);
      const mesh = (geometry: T.BufferGeometry | null | undefined, material: T.Material) => {
        if (!geometry) return null;
        const m = new T.Mesh(geometry, material);
        m.castShadow = true;
        this.group.add(m);
        return m;
      };
      this.wagons.push({ clay: mesh(model?.clay, clay()), tint: mesh(model?.tint, this.tint) });
    }
  }

  start(points: Point[], colour: string, now: number): void {
    if (points.length < 2) return;
    this.curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(p.x, 0, p.z)), false, 'centripetal');
    this.curve.arcLengthDivisions = points.length * 12;
    this.started = now;
    this.colour = colour;
    this.puffed = 0;
    this.ended = false;
    this.tint.color.set(colour);
    this.ribbon.material.uniforms.colour!.value.set(colour);
    this.ribbon.geometry.dispose();
    this.ribbon.geometry = this.strip(points.length * 6);
    this.group.visible = true;
  }

  stop(): void { this.curve = null; this.group.visible = false; }
  get running(): boolean { return this.curve !== null; }

  update(now: number): boolean {
    const curve = this.curve;
    if (!curve) return false;
    const t = (now - this.started) / JOURNEY.ms;
    const over = Math.max(0, (now - this.started - JOURNEY.ms) / JOURNEY.fade);
    if (over >= 1) { this.stop(); return false; }
    const length = curve.getLength();
    const u = Math.min(1, t);
    const eased = u * u * (3 - 2 * u);
    const step = (1.06 * WAGON_SIZE.x * JOURNEY.size) / length;
    this.ribbon.material.uniforms.head!.value = Math.min(1, eased + 0.4 / length);
    this.ribbon.material.uniforms.fade!.value = 1 - over;
    const grow = Math.min(1, t * 9) * (1 - over ** 2);
    this.wagons.forEach((wagon, i) => {
      const at = T.MathUtils.clamp(eased - i * step, 0, 1);
      const p = curve.getPointAt(at);
      const ahead = curve.getPointAt(Math.min(1, at + 0.3 / length));
      const back = curve.getPointAt(Math.max(0, at - 0.3 / length));
      const heading = Math.atan2(ahead.z - back.z, ahead.x - back.x);
      const waiting = eased - i * step < 0;
      const hop = 0.07 * Math.abs(Math.sin(now * 0.017 - i * 0.9)) * (u < 1 ? 1 : 0);
      const size = waiting ? 0.0001 : JOURNEY.size * grow;
      for (const mesh of [wagon.clay, wagon.tint]) {
        if (!mesh) continue;
        mesh.position.set(p.x, RAIL_TOP + JOURNEY.height + hop, p.z);
        mesh.quaternion.setFromAxisAngle(UP, -heading);
        mesh.scale.copy(WAGON_SIZE).multiplyScalar(size);
      }
      if (i === 0 && u < 1 && now - this.puffed > 70) {
        this.puffed = now;
        this.puffs.smoke(p.x + Math.cos(heading) * 0.45, RAIL_TOP + JOURNEY.height + 1.7, p.z + Math.sin(heading) * 0.45, 0.3);
      }
    });
    if (u >= 1 && !this.ended) {
      this.ended = true;
      const end = curve.getPointAt(1);
      this.puffs.confetti(end.x, end.z, this.colour);
    }
    return true;
  }

  private strip(steps: number): T.BufferGeometry {
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const p = this.curve!.getPointAt(u);
      const d = this.curve!.getTangentAt(u);
      for (const side of [-1, 1]) {
        position.push(p.x - d.z * 0.62 * side, RAIL_TOP + JOURNEY.height, p.z + d.x * 0.62 * side);
        uv.push(u, side);
      }
      if (i > 0) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return geometry;
  }
}
