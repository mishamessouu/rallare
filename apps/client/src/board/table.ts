import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SEA, TABLE_TOP } from './content.js';
import { makeSea, SEA_SIZE } from './sea.js';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function woodTexture(opts: {
  size?: number; base: string; dark: string; light: string; planks: number; seed: number; knots?: number;
}) {
  const size = opts.size ?? 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const r = rng(opts.seed);
  const ph = size / opts.planks;
  for (let p = 0; p < opts.planks; p++) {
    const y0 = p * ph;
    g.fillStyle = opts.base;
    g.fillRect(0, y0, size, ph);
    // per-plank tone shift
    g.fillStyle = r() < 0.5 ? opts.dark : opts.light;
    g.globalAlpha = 0.14 + r() * 0.18;
    g.fillRect(0, y0, size, ph);
    g.globalAlpha = 1;
    // rich grain lines
    const lines = 32 + Math.floor(r() * 18);
    for (let l = 0; l < lines; l++) {
      const yy = y0 + r() * ph;
      const amp = 1 + r() * 5;
      const freq = 0.002 + r() * 0.01;
      const phase = r() * 10;
      g.strokeStyle = r() < 0.72 ? opts.dark : opts.light;
      g.globalAlpha = 0.1 + r() * 0.22;
      g.lineWidth = 0.7 + r() * 2.3;
      g.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const y = yy + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase * 2) * amp * 0.3;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    // subtle knots
    const knots = opts.knots ?? 1;
    for (let k = 0; k < knots; k++) {
      if (r() < 0.45) continue;
      const kx = r() * size;
      const ky = y0 + ph * (0.28 + r() * 0.44);
      for (let ring = 6; ring > 0; ring--) {
        g.strokeStyle = opts.dark;
        g.globalAlpha = 0.12 + ring * 0.03;
        g.lineWidth = 1.2;
        g.beginPath();
        g.ellipse(kx, ky, ring * 7, ring * 2.4, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // plank seam bevel
    g.globalAlpha = 0.65;
    g.fillStyle = opts.dark;
    g.fillRect(0, y0, size, 3);
    g.globalAlpha = 0.24;
    g.fillStyle = opts.light;
    g.fillRect(0, y0 + 3, size, 1.5);
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function makeTable() {
  const table = new THREE.Group();
  const texture = woodTexture({ base: '#78523d', dark: '#4c2e1b', light: '#c9986d', planks: 6, seed: 8, knots: 1 });
  texture.repeat.set(3, 4);
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 280),
    new THREE.MeshStandardMaterial({
      map: texture,
      bumpMap: texture,
      bumpScale: 0.045,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = TABLE_TOP;
  surface.receiveShadow = true;
  table.add(surface);

  const frameWood = woodTexture({ base: '#9e6b48', dark: '#623a22', light: '#d6a476', planks: 2, seed: 23, knots: 0 });
  frameWood.repeat.set(2, 1);

  /** One layer of the wooden board, `over` wider than the sea on every side. */
  function slab(over: number, height: number, y: number, mat: THREE.Material, radius: number) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(SEA_SIZE.width + 2 * over, height, SEA_SIZE.depth + 2 * over, 3, radius), mat);
    mesh.position.set(SEA_SIZE.x, y, SEA_SIZE.z);
    mesh.castShadow = mesh.receiveShadow = true;
    table.add(mesh);
  }
  slab(1.35, 1.88, -2.38, new THREE.MeshStandardMaterial({ color: '#6b3d28', roughness: 0.55 }), 0.48);
  slab(1.2, 0.20, -1.55, new THREE.MeshStandardMaterial({ color: '#e5b45f', roughness: 0.32, metalness: 0.6 }), 0.08);

  // The frame stands above the sea, so the board is a tray with water in it.
  const wood = new THREE.MeshStandardMaterial({ map: frameWood, bumpMap: frameWood, bumpScale: 0.03, roughness: 0.5 });
  const wide = 1.05;
  const { width, depth, x, z } = SEA_SIZE;
  const rails: [number, number, number, number][] = [
    [width + 2 * wide, wide, x, z - depth / 2 - wide / 2],
    [width + 2 * wide, wide, x, z + depth / 2 + wide / 2],
    [wide, depth, x - width / 2 - wide / 2, z],
    [wide, depth, x + width / 2 + wide / 2, z],
  ];
  for (const [w, d, px, pz] of rails) {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(w, 0.95, d, 3, 0.2), wood);
    rail.position.set(px, -1.1, pz);
    rail.castShadow = rail.receiveShadow = true;
    table.add(rail);
  }
  table.add(makeSea(SEA));
  return table;
}
