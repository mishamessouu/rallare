// The sea round the land. Its colours, foam and shadows are in the picture of
// the ground. Here the picture sways a little and gets glints that wander, so the water lives.
import * as T from 'three';
import { GROUND_RECT } from './baked.js';
import { SEA } from './content.js';
import { CLOUDS, clock } from './materials.js';

export const SEA_SIZE = { width: 63.45, depth: 38.6, x: 0, z: 1.2 };

export function makeSea(ground: T.Texture): T.Mesh {
  const { width, depth, x, z } = SEA_SIZE;
  const material = new T.ShaderMaterial({
    uniforms: { map: { value: ground }, rect: { value: new T.Vector4(...GROUND_RECT) }, reach: { value: new T.Vector2(width / 2, depth / 2) }, middle: { value: new T.Vector2(x, z) }, time: clock },
    // The slow waves are worked out in the points of a grid: two units apart is close enough for them.
    vertexShader: `${CLOUDS}
      uniform vec4 rect; uniform vec2 reach; uniform vec2 middle;
      varying vec2 vUv; varying vec2 vWave; varying vec3 vShade;
      void main() {
        vec2 p = position.xz;
        vec2 sway = vec2(sin(p.y * 0.9 + time * 0.7) + 0.6 * sin(p.x * 0.7 - time * 0.5), sin(p.x * 1.0 + time * 0.8) + 0.6 * sin(p.y * 0.8 + time * 0.6)) * 0.055;
        // Never over the edge, where the wood of the tray is.
        vec2 at = clamp(p + sway, middle - reach + 0.04, middle + reach - 0.04);
        vUv = (at - rect.xy) / rect.zw;
        vWave = vec2(p.y * 2.7 + 1.1 * sin(p.x * 0.55 + time * 0.22) + time * 0.3, p.x * 0.95 + 2.2 * sin(p.y * 0.75) - time * 0.16);
        vShade = underClouds(p);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv; varying vec2 vWave; varying vec3 vShade;
      void main() {
        vec3 colour = texture2D(map, vUv).rgb;
        // Short bright strokes that wander over the swell.
        float glint = smoothstep(0.972, 0.994, sin(vWave.x)) * smoothstep(0.62, 0.95, sin(vWave.y));
        gl_FragColor = vec4((colour + vec3(0.13, 0.19, 0.19) * glint) * vShade, 1.0);
      }`,
  });
  return new T.Mesh(new T.PlaneGeometry(width, depth, 36, 22).rotateX(-Math.PI / 2).translate(x, SEA, z), material);
}
