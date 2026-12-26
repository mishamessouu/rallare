// The sea round the land: glossy, shallow and turquoise at the coast, with
// slow foam lines that roll in. One plane and one shader, so it costs little.
import * as T from 'three';
import land from './land.json';
import { clock } from './materials.js';
import { project } from './tracks.js';

export const SEA_SIZE = { width: 63.45, depth: 38.6, x: 0, z: 1.2 };
/** How far from the coast the shader knows the distance, in board units. */
const REACH = 5;

/** Brightness says how near the coast is: 1 at the land, 0 at REACH and beyond. */
function coastTexture(): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * SEA_SIZE.depth) / SEA_SIZE.width);
  const g = canvas.getContext('2d')!;
  const scale = canvas.width / SEA_SIZE.width;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(scale, scale);
  g.translate(SEA_SIZE.width / 2 - SEA_SIZE.x, SEA_SIZE.depth / 2 - SEA_SIZE.z);
  const coast = new Path2D();
  land.outline.forEach(([lon, lat], i) => {
    const { x, z } = project(lon!, lat!);
    if (i === 0) coast.moveTo(x, z); else coast.lineTo(x, z);
  });
  coast.closePath();
  g.lineJoin = 'round';
  const steps = 96;
  for (let i = 1; i <= steps; i++) {
    const near = Math.round((255 * i) / steps);
    g.strokeStyle = `rgb(${near},${near},${near})`;
    g.lineWidth = 2 * REACH * (1 - i / steps) + 0.05;
    g.stroke(coast);
  }
  g.fillStyle = '#fff';
  g.fill(coast);
  const texture = new T.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  return texture;
}

export function makeSea(y: number): T.Mesh {
  const material = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, metalness: 0, envMapIntensity: 0.9 });
  const coast = { value: coastTexture() };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = clock;
    shader.uniforms.coast = coast;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec2 vSea; varying vec2 vCoast;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xz; vCoast = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform float time; uniform sampler2D coast; varying vec2 vSea; varying vec2 vCoast;
        float swell(vec2 p) {
          return sin(p.x * 1.1 + time * 0.55 + 1.6 * sin(p.y * 0.6 + time * 0.2))
            + sin(p.y * 1.9 - time * 0.48 + 1.4 * sin(p.x * 0.8 - time * 0.16))
            + 0.6 * sin((p.x + p.y) * 2.7 + time * 0.8);
        }
        void main() {`)
      .replace('#include <color_fragment>', `
        float away = (1.0 - texture2D(coast, vCoast).r) * ${REACH.toFixed(1)};
        float wobble = 0.10 * sin(vSea.x * 2.3 + time * 0.5) + 0.10 * sin(vSea.y * 2.9 - time * 0.4) + 0.05 * sin(vSea.x * 6.1 - vSea.y * 5.3);
        vec3 shallow = vec3(0.115, 0.560, 0.545);
        vec3 middle = vec3(0.018, 0.265, 0.360);
        vec3 deep = vec3(0.008, 0.105, 0.205);
        diffuseColor.rgb = mix(shallow, middle, smoothstep(0.35, 2.1, away + wobble));
        diffuseColor.rgb = mix(diffuseColor.rgb, deep, smoothstep(1.8, 4.9, away + wobble));
        // Painted light: short bright strokes that wander over the swell.
        float s = swell(vSea);
        float crest = sin(vSea.y * 2.7 + 1.1 * sin(vSea.x * 0.55 + time * 0.22) + time * 0.3);
        float piece = sin(vSea.x * 0.95 + 2.2 * sin(vSea.y * 0.75) - time * 0.16) + 0.5 * sin(vSea.x * 2.3 + vSea.y * 1.9);
        diffuseColor.rgb += vec3(0.05, 0.15, 0.16) * smoothstep(0.955, 0.985, crest) * smoothstep(0.75, 1.0, piece);
        diffuseColor.rgb *= 1.0 + 0.10 * s / 2.6;
        // Foam: a broken line at the cliff foot, and two that roll in and fade.
        float foam = 1.0 - smoothstep(0.34, 0.42, away + wobble * 0.7);
        for (int i = 0; i < 2; i++) {
          float roll = fract(time * 0.05 + float(i) * 0.5);
          float at = mix(1.75, 0.45, roll);
          float line = 1.0 - smoothstep(0.035, 0.075, abs(away + wobble - at));
          float broken = smoothstep(-0.35, 0.25, sin(vSea.x * 1.9 + vSea.y * 1.3 + float(i) * 2.0) + 0.5 * sin(vSea.x * 3.7 - vSea.y * 4.1));
          foam = max(foam, line * broken * sin(roll * 3.1416) * 0.75);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.95, 0.90), foam);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 e = vec2(0.08, 0.0);
        vec2 slope = vec2(swell(vSea + e.xy) - s, swell(vSea + e.yx) - s) / e.x;
        normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x * 0.018, 1.0, -slope.y * 0.018)), 0.0)).xyz);`);
  };
  const plane = new T.PlaneGeometry(SEA_SIZE.width, SEA_SIZE.depth).rotateX(-Math.PI / 2).translate(SEA_SIZE.x, 0, SEA_SIZE.z);
  const mesh = new T.Mesh(plane, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}
