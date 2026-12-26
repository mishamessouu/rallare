// The surfaces and the light around them: clay, its fine grain, the soft room
// the glossy parts reflect, and cloud shadows that drift over everything.
import * as T from 'three';

/** Seconds since the Board started, for everything that moves by itself. The Board writes it. */
export const clock = { value: 0 };

/** Lets soft cloud shadows drift over a surface: they dim the sun, not the sky. */
export function underClouds<M extends T.Material>(material: M): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = clock;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec2 vGround;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 onGround = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          onGround = instanceMatrix * onGround;
        #endif
        vGround = (modelMatrix * onGround).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform float time; varying vec2 vGround;
        float cloudShade() {
          vec2 p = vGround * 0.13 + vec2(-time * 0.022, time * 0.007);
          float c = sin(p.x + 1.7 * sin(p.y * 0.8)) * sin(p.y * 1.3 + 1.2 * sin(p.x * 0.7)) + 0.35 * sin(p.x * 2.9 + p.y * 2.1);
          return 1.0 - 0.36 * smoothstep(0.42, 0.95, c);
        }
        void main() {`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float cloud = cloudShade();
        reflectedLight.directDiffuse *= cloud;
        reflectedLight.directSpecular *= cloud;`);
  };
  material.customProgramCacheKey = () => 'under-clouds';
  return material;
}

/** Painted clay: the models carry their colours in the vertices. */
export function clay(options: T.MeshStandardMaterialParameters = {}): T.MeshStandardMaterial {
  return underClouds(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.8, ...options }));
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates a warm studio IBL cubemap (sunlit sky dome, warm oak bounce floor,
 * and three softbox panels) so every MeshStandardMaterial catches realistic sheen.
 */
export function createStudioEnvironment(gl: T.WebGLRenderer): T.Texture {
  const pmrem = new T.PMREMGenerator(gl);
  pmrem.compileEquirectangularShader();

  const envScene = new T.Scene();
  envScene.background = new T.Color('#d8e6ee');

  const disposables: (T.BufferGeometry | T.Material)[] = [];
  const track = <G extends T.BufferGeometry | T.Material>(x: G): G => { disposables.push(x); return x; };

  // Warm tabletop bounce floor
  const floor = new T.Mesh(
    track(new T.PlaneGeometry(40, 40)),
    track(new T.MeshBasicMaterial({ color: '#9a7052' })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -6;
  envScene.add(floor);

  // Soft sunlit sky ceiling
  const sky = new T.Mesh(
    track(new T.PlaneGeometry(40, 40)),
    track(new T.MeshBasicMaterial({ color: '#eef5fc' })),
  );
  sky.rotation.x = Math.PI / 2;
  sky.position.y = 14;
  envScene.add(sky);

  // Warm key softbox (top-west, matching the sun)
  const keyPanel = new T.Mesh(
    track(new T.PlaneGeometry(14, 10)),
    track(new T.MeshBasicMaterial({ color: new T.Color('#fff5dd').multiplyScalar(2.4) })),
  );
  keyPanel.position.set(-12, 11, 8);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  // Cool sky fill softbox (east)
  const fillPanel = new T.Mesh(
    track(new T.PlaneGeometry(12, 8)),
    track(new T.MeshBasicMaterial({ color: new T.Color('#d7ecff').multiplyScalar(1.5) })),
  );
  fillPanel.position.set(14, 8, 6);
  fillPanel.lookAt(0, 0, 0);
  envScene.add(fillPanel);

  // Golden rim backlight panel (north-east)
  const rimPanel = new T.Mesh(
    track(new T.PlaneGeometry(14, 6)),
    track(new T.MeshBasicMaterial({ color: new T.Color('#ffe4ad').multiplyScalar(1.9) })),
  );
  rimPanel.position.set(8, 7, -14);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  const rt = pmrem.fromScene(envScene, 0.035);
  for (const d of disposables) d.dispose();
  pmrem.dispose();
  return rt.texture;
}

/** Subtle matte polymer-clay micro-bump texture so sculpted pieces feel handmade. */
export function createClayBumpTexture(size = 256): T.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const rand = makeRng(4091);

  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);

  // Soft cloudy clay undulations
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 18;
    const v = rand() < 0.5 ? 148 : 108;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
    grad.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // Fine tactile grain specks
  for (let i = 0; i < 2400; i++) {
    const v = 112 + Math.floor(rand() * 32);
    g.fillStyle = `rgba(${v},${v},${v},0.22)`;
    g.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  const tex = new T.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

