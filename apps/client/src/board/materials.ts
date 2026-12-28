// How everything on the 3D Board is painted. The light on the ground is already
// in its picture (art/board.py). The models get the same light from one cheap
// formula, so both look alike. No lamp, shadow map or reflection of three.js is used.
import * as T from 'three';
import type { FromAbove } from './baked.js';

/** Seconds since the Board started, for everything that moves by itself. The Board writes it. */
export const clock = { value: 0 };

/** Where the sun stands, seen from the Board: the same place as in art/board.py. */
export const SUN = new T.Vector3(-34, 33, 15);

/** Soft cloud shadows that drift over the board. Worked out in the points only, so they cost almost nothing. */
export const CLOUDS = `
  uniform float time;
  vec3 underClouds(vec2 p) {
    float inside = (1.0 - smoothstep(26.0, 32.0, abs(p.x))) * (1.0 - smoothstep(14.0, 19.0, abs(p.y - 1.2)));
    p = p * 0.13 + vec2(-time * 0.022, time * 0.007);
    float c = sin(p.x + 1.7 * sin(p.y * 0.8)) * sin(p.y * 1.3 + 1.2 * sin(p.x * 0.7)) + 0.35 * sin(p.x * 2.9 + p.y * 2.1);
    return mix(vec3(1.0), vec3(0.86, 0.89, 0.93), inside * smoothstep(0.42, 0.95, c));
  }`;

/**
 * Painted clay, for every model. `paint` is the colour of a point with the shade
 * of its corners in it; its fourth number says how much of the copy's own colour it takes.
 * The numbers for sun, sky and warm ground are those of the bake.
 */
export const clay = new T.ShaderMaterial({
  uniforms: { time: clock, sun: { value: SUN.clone().normalize() } },
  vertexShader: `${CLOUDS}
    uniform vec3 sun;
    attribute vec4 paint;
    varying vec3 vLight; varying vec3 vNormal; varying vec3 vHalf; varying vec3 vShade;
    void main() {
      vec4 at = vec4(position, 1.0);
      vec3 n = normal;
      vec3 colour = paint.rgb;
      #ifdef USE_INSTANCING
        at = instanceMatrix * at;
        n = mat3(instanceMatrix) * n;
      #endif
      #ifdef USE_INSTANCING_COLOR
        colour *= mix(vec3(1.0), instanceColor, paint.a);
      #endif
      at = modelMatrix * at;
      vNormal = normalize(mat3(modelMatrix) * n);
      vHalf = normalize(sun + normalize(cameraPosition - at.xyz));
      float lit = max(0.0, (dot(vNormal, sun) + 0.12) / 1.12);
      vec3 around = mix(vec3(0.33, 0.25, 0.14), vec3(0.37, 0.46, 0.59), 0.5 + 0.5 * vNormal.y);
      vLight = colour * (vec3(1.25, 0.895, 0.476) * lit + around);
      vShade = underClouds(at.xz);
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `
    varying vec3 vLight; varying vec3 vNormal; varying vec3 vHalf; varying vec3 vShade;
    void main() {
      // The soft shine of clay.
      float shine = max(0.0, dot(normalize(vNormal), normalize(vHalf)));
      shine *= shine; shine *= shine; shine *= shine; shine *= shine;
      vec3 light = vLight + vec3(0.10, 0.08, 0.05) * shine;
      // From light to picture, the same as in art/board.py.
      float peak = max(light.r, max(light.g, light.b));
      float low = peak > 0.76 ? 1.0 - 0.0576 / (peak - 0.52) : peak;
      light *= low / max(peak, 0.0001);
      light = mix(vec3(low), light, 1.0 / (0.15 * (peak - low) + 1.0));
      gl_FragColor = vec4(light, 1.0);
      #include <colorspace_fragment>
      gl_FragColor.rgb *= vShade;
    }`,
});

/** A baked picture laid on the Board from straight above. It is drawn as it is: the light is in it. */
export function picture(map: T.Texture, rect: FromAbove): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: { map: { value: map }, rect: { value: new T.Vector4(...rect) }, time: clock },
    vertexShader: `${CLOUDS}
      uniform vec4 rect;
      varying vec2 vUv; varying vec3 vShade;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vUv = (at.xz - rect.xy) / rect.zw;
        vShade = underClouds(at.xz);
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv; varying vec3 vShade;
      void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb * vShade, 1.0); }`,
  });
}

/** For meshes with their light in their points. */
export const ownLight = new T.ShaderMaterial({
  vertexShader: `
    #include <colorspace_pars_fragment>
    attribute vec4 paint; varying vec4 vPaint;
    void main() {
      vPaint = sRGBTransferOETF(vec4(paint.rgb, 1.0));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: 'varying vec4 vPaint; void main() { gl_FragColor = vPaint; }',
});
