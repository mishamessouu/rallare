// Procedural PBR textures and studio environment lighting for the Claytable 3D diorama.
// Zero external asset downloads: every grain, ripple, and softbox reflection is generated
// deterministically in memory so clay, water, wood, and steel rails look rich and tactile.
import * as T from 'three';
import land from './land.json';
import { project } from './tracks.js';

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

  const rt = pmrem.fromScene(envScene, 0.045);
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

/** Bathymetric ocean colour map + subtle wave ripple bump texture. */
export function createOceanTextures(size = 1024): { map: T.CanvasTexture; bump: T.CanvasTexture } {
  const colorCv = document.createElement('canvas');
  colorCv.width = colorCv.height = size;
  const cg = colorCv.getContext('2d')!;

  // Coastal sunlit aqua centre fading to rich deep marine teal at table edges
  const grad = cg.createRadialGradient(size * 0.5, size * 0.48, size * 0.12, size * 0.5, size * 0.5, size * 0.68);
  grad.addColorStop(0, '#337e85');
  grad.addColorStop(0.55, '#1b6575');
  grad.addColorStop(1, '#123f57');
  cg.fillStyle = grad;
  cg.fillRect(0, 0, size, size);

  const rand = makeRng(2719);
  // Soft painted oceanic shimmer bands
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 24 + rand() * 72;
    const h = 0.5 + rand() * 1.8;
    cg.fillStyle = rand() < 0.5 ? '#8fd8d8' : '#356f7e';
    cg.globalAlpha = 0.08 + rand() * 0.08;
    cg.beginPath();
    cg.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    cg.fill();
  }
  cg.globalAlpha = 1;

  cg.save();
  cg.scale(size/63.45,size/35.25);
  cg.translate(63.45/2,35.25/2-1);
  const coast = new Path2D();
  land.outline.forEach(([lon,lat],i) => {
    const {x,z} = project(lon!,lat!);
    if(i===0) coast.moveTo(x,z); else coast.lineTo(x,z);
  });
  coast.closePath();
  cg.lineJoin = 'round';
  for (let ring=18;ring>0;ring--) {
    cg.lineWidth = ring*0.34;
    cg.strokeStyle = 'rgba(86,190,179,0.095)';
    cg.stroke(coast);
  }
  // Narrow, broken wave crests sit just outside the cliff foot.
  cg.setLineDash([0.72,0.22,0.24,0.56]);
  cg.strokeStyle='rgba(183,225,209,0.45)';
  cg.lineWidth=1.1;
  cg.stroke(coast);
  cg.setLineDash([]);
  cg.lineWidth=0.93;
  cg.strokeStyle='#5eaea9';
  cg.stroke(coast);
  cg.setLineDash([]);
  cg.translate(-25,11);
  for(let i=0;i<16;i++) {
    cg.rotate(Math.PI/8);
    cg.strokeStyle='rgba(231,203,142,0.28)';
    cg.lineWidth=0.025;
    cg.beginPath();cg.moveTo(0,0);cg.lineTo(0,-68);cg.stroke();
    if(i%2===0) {
      const r=i%4===0?2.45:1.55;
      for(const side of [-1,1]) {
        cg.fillStyle=side===1?'#bdad78':'#426d6d';
        cg.beginPath();cg.moveTo(0,-r);cg.lineTo(side*0.27,-0.4);cg.lineTo(0,0);cg.fill();
      }
    }
  }
  for(const radius of [1.76,1.83,2.02]) {
    cg.strokeStyle='#beae7e';cg.lineWidth=0.045;
    cg.beginPath();cg.arc(0,0,radius,0,Math.PI*2);cg.stroke();
  }
  cg.restore();

  const map = new T.CanvasTexture(colorCv);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;

  // Wave ripple bump map
  const bumpCv = document.createElement('canvas');
  bumpCv.width = bumpCv.height = size;
  const bg = bumpCv.getContext('2d')!;
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 6) {
    bg.strokeStyle = y % 12 === 0 ? 'rgba(175,175,175,0.22)' : 'rgba(90,90,90,0.2)';
    bg.lineWidth = 2.2;
    bg.beginPath();
    const phase = rand() * 10;
    const freq = 0.025 + rand() * 0.02;
    for (let x = 0; x <= size; x += 16) {
      const yy = y + Math.sin(x * freq + phase) * 2.5;
      if (x === 0) bg.moveTo(x, yy);
      else bg.lineTo(x, yy);
    }
    bg.stroke();
  }

  const bump = new T.CanvasTexture(bumpCv);
  bump.wrapS = bump.wrapT = T.RepeatWrapping;
  bump.repeat.set(3, 2);

  return { map, bump };
}
