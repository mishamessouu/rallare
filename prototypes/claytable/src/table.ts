import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
function rng(seed:number){return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}}
export function woodTexture(opts: {
  size?: number; base: string; dark: string; light: string; planks: number; seed: number; knots?: number
}) {
  const size = opts.size ?? 1024
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')!
  const r = rng(opts.seed)
  const ph = size / opts.planks
  for (let p = 0; p < opts.planks; p++) {
    const y0 = p * ph
    g.fillStyle = opts.base
    g.fillRect(0, y0, size, ph)
    // per-plank tone shift
    g.fillStyle = r() < 0.5 ? opts.dark : opts.light
    g.globalAlpha = 0.12 + r() * 0.18
    g.fillRect(0, y0, size, ph)
    g.globalAlpha = 1
    // grain lines
    const lines = 26 + Math.floor(r() * 16)
    for (let l = 0; l < lines; l++) {
      const yy = y0 + r() * ph
      const amp = 1 + r() * 5
      const freq = 0.002 + r() * 0.01
      const phase = r() * 10
      g.strokeStyle = r() < 0.7 ? opts.dark : opts.light
      g.globalAlpha = 0.08 + r() * 0.2
      g.lineWidth = 0.6 + r() * 2.2
      g.beginPath()
      for (let x = 0; x <= size; x += 16) {
        const y = yy + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase * 2) * amp * 0.3
        if (x === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.stroke()
    }
    // knots
    const knots = opts.knots ?? 1
    for (let k = 0; k < knots; k++) {
      if (r() < 0.5) continue
      const kx = r() * size, ky = y0 + ph * (0.3 + r() * 0.4)
      for (let ring = 6; ring > 0; ring--) {
        g.strokeStyle = opts.dark
        g.globalAlpha = 0.12 + ring * 0.03
        g.lineWidth = 1.2
        g.beginPath()
        g.ellipse(kx, ky, ring * 7, ring * 2.4, 0, 0, Math.PI * 2)
        g.stroke()
      }
    }
    g.globalAlpha = 0.55
    g.fillStyle = opts.dark
    g.fillRect(0, y0, size, 2)
    g.globalAlpha = 1
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  return tex
}

export function makeTable() {
  const table = new THREE.Group()
  const texture = woodTexture({base:'#805b46',dark:'#583821',light:'#c79970',planks:6,seed:8,knots:0})
  texture.repeat.set(3,4)
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(280,280),
    new THREE.MeshStandardMaterial({map:texture,roughness:.9}))
  surface.rotation.x = -Math.PI/2
  surface.position.y = -3.34
  surface.receiveShadow = true
  table.add(surface)
  function slab(width:number, depth:number, height:number, y:number, color:string, radius:number) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(width,height,depth,3,radius),
      new THREE.MeshStandardMaterial({color,roughness:.71}))
    mesh.position.set(0,y,1)
    mesh.castShadow = mesh.receiveShadow = true
    table.add(mesh)
  }
  slab(65,36.8,1.86,-2.38,'#714533',.45)
  slab(64.8,36.6,.18,-1.83,'#d6a167',.08)
  slab(65,36.8,.52,-1.52,'#ab7651',.24)
  slab(63.8,35.6,.24,-1.33,'#ebc895',.11)
  slab(63.45,35.25,.27,-1.29,'#66abae',.13)
  return table
}
