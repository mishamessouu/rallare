// What a Player's own Destination tickets put on the Board: a small flag on
// every City they name, and a ring with a beam of light on the two Cities of
// the ticket the Player points at.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityId } from '@rallare/engine';
import { LAND_TOP } from './content.js';
import { clay, clock } from './materials.js';
import { copiesOf } from './models.js';
import type { Point } from './tracks.js';

const FLAG = { x: 0.5, z: -0.34, size: 0.95 };

function painted(geometry: T.BufferGeometry, colour: string): T.BufferGeometry {
  const c = new T.Color(colour);
  const n = geometry.attributes.position!.count;
  geometry.deleteAttribute('uv');
  geometry.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return geometry;
}

export class Beacons {
  readonly group = new T.Group();
  private readonly poles: T.InstancedMesh;
  private readonly cloths: T.InstancedMesh;
  private readonly rings: T.InstancedMesh;
  private readonly beams: T.InstancedMesh;

  constructor(private readonly stations: Map<CityId, Point>) {
    const pole = mergeGeometries([
      painted(new T.CylinderGeometry(0.045, 0.055, 1.9, 7).translate(0, 0.95, 0), '#7a4c2c'),
      painted(new T.SphereGeometry(0.1, 9, 7).translate(0, 1.95, 0), '#ffd23c'),
    ]);
    const shape = new T.Shape([new T.Vector2(0, 0.27), new T.Vector2(0.82, 0), new T.Vector2(0, -0.27)]);
    const cloth = painted(new T.ExtrudeGeometry(shape, { depth: 0.05, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).translate(0.05, 1.56, -0.02), '#ffffff');
    const capacity = Math.max(1, stations.size);
    this.poles = copiesOf(pole, clay(), capacity);
    this.cloths = copiesOf(cloth, clay({ roughness: 0.5 }), capacity);

    const light = (fragmentShader: string, additive: boolean) => new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
      uniforms: { time: clock },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; varying vec2 vUv; void main() { ${fragmentShader}\n#include <colorspace_fragment>\n}`,
    });
    this.rings = copiesOf(new T.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2), light(`
      float d = length(vUv - 0.5) * 2.0;
      float ring = smoothstep(0.34, 0.37, d) * (1.0 - smoothstep(0.47, 0.50, d));
      float wave = fract(time * 0.55);
      float ripple = (1.0 - smoothstep(0.0, 0.05, abs(d - mix(0.48, 0.98, wave)))) * (1.0 - wave);
      float a = max(ring, ripple * 0.8);
      vec3 c = mix(vec3(1.0, 0.70, 0.05), vec3(1.0, 0.95, 0.65), smoothstep(0.38, 0.42, d) * (1.0 - smoothstep(0.42, 0.46, d)));
      gl_FragColor = vec4(c, a);`, false), 8);
    this.beams = copiesOf(new T.CylinderGeometry(0.62, 0.86, 5.4, 24, 1, true).translate(0, 2.7, 0), light(`
      float a = pow(1.0 - vUv.y, 1.8) * (0.34 + 0.05 * sin(time * 2.6));
      gl_FragColor = vec4(vec3(1.0, 0.80, 0.30) * a, a);`, true), 8);
    for (const mesh of [this.rings, this.beams]) { mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = 5; }
    this.group.add(this.poles, this.cloths, this.rings, this.beams);
    this.show([], new Set());
  }

  show(marks: { city: CityId; color: string }[], focus: ReadonlySet<CityId>): void {
    const matrix = new T.Matrix4();
    const colour = new T.Color();
    let n = 0;
    for (const { city, color } of marks) {
      const at = this.stations.get(city);
      if (!at) continue;
      matrix.makeScale(FLAG.size, FLAG.size, FLAG.size).setPosition(at.x + FLAG.x, LAND_TOP, at.z + FLAG.z);
      this.poles.setMatrixAt(n, matrix);
      this.cloths.setMatrixAt(n, matrix);
      this.cloths.setColorAt(n++, colour.set(color));
    }
    this.poles.count = this.cloths.count = n;
    n = 0;
    for (const city of focus) {
      const at = this.stations.get(city);
      if (!at || n >= 8) continue;
      matrix.makeTranslation(at.x, LAND_TOP + 0.06, at.z);
      this.rings.setMatrixAt(n, matrix);
      this.beams.setMatrixAt(n++, matrix);
    }
    this.rings.count = this.beams.count = n;
    for (const mesh of [this.poles, this.cloths, this.rings, this.beams]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
