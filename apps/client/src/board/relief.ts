// A painted height field in Board coordinates. The coastline clips the surface;
// the same height sampler seats the Kit's Props and grades the railway corridors.
import * as T from 'three';
import land from './land.json';
import { LAND_TOP } from './content.js';
import { underClouds } from './materials.js';
import { LAT_SCALE, project, type Point } from './tracks.js';

const width = 64, depth = 39;
const left = -32, north = -18.5;
function path(points: number[][], close = false) {
  const p = new Path2D();
  for (const [i, pair] of points.entries()) {
    const { x, z } = project(pair[0]!, pair[1]!);
    if (i === 0) p.moveTo(x, z);
    else p.lineTo(x, z);
  }
  if (close) p.closePath();
  return p;
}

const rivers = [
  [[-94.9,47.4],[-94,46],[-93.1,45],[-91.3,43.5],[-90.9,42.7],[-90.3,41.8],[-91.3,40.5],[-90.2,38.7],[-89.2,37],[-90.1,35.8],[-90.4,34.4],[-91.2,33],[-91,31],[-90,30],[-89.5,29.3]],
  [[-111.5,46],[-110.9,47.5],[-108,47.6],[-104,48],[-101.2,47.4],[-100.5,46],[-100.4,44.5],[-98.5,43],[-96.5,42.6],[-96,41.3],[-95.5,40.5],[-94.6,39.2],[-93,39],[-92,38.6],[-90.2,38.7]],
  [[-80,40.45],[-80.8,40.2],[-81.7,39.1],[-82.8,38.6],[-84.4,39],[-85.7,38.3],[-87,37.9],[-88.2,37.8],[-89.2,37]],
  [[-105.8,40.4],[-107.2,39.7],[-108.6,39.1],[-110,38.4],[-110.5,37.7],[-111.5,36.9],[-111.9,36],[-113.3,36.2],[-114.6,36],[-114.6,34.6],[-114.3,34.2],[-114.7,32.8]],
  [[-107.3,37.7],[-106.1,37.1],[-105.8,36.5],[-106.7,35],[-107.1,33],[-106.5,31.8],[-104.5,29.7],[-103,29.3],[-101.5,29.8],[-100,28],[-97.5,26.1]],
];

function riverPoints(points: number[][]) {
  const curve = new T.SplineCurve(points.map(([a,b]) => {
    const q = project(a!, b!);
    return new T.Vector2(q.x,q.z);
  }));
  return curve.getPoints(points.length * 8);
}

const channels = rivers.map(riverPoints);
function ribbon(points: T.Vector2[]) {
  const p = new Path2D();
  points.forEach((q,i) => i ? p.lineTo(q.x,q.y) : p.moveTo(q.x,q.y));
  return p;
}

/** The sand along the coast: the top of the cliff and the edge of the painted land. */
export const SAND = '#f0bd74';
const PAINT = { meadow: new T.Color('#a5c973') };
/** The ground colours of the country, as soft blots round a point. */
const PAINTED = [
  { lon: -122, lat: 45.5, wide: 5, high: 5, strength: 1.5, colour: new T.Color('#6fae72') },
  { lon: -120.5, lat: 37, wide: 3, high: 3.6, strength: 1.3, colour: new T.Color('#d3c67c') },
  { lon: -112, lat: 42.5, wide: 5.5, high: 4, strength: 1.1, colour: new T.Color('#bcc083') },
  { lon: -111.5, lat: 34.6, wide: 7, high: 3.7, strength: 2.2, colour: new T.Color('#e8ad70') },
  { lon: -114.5, lat: 36.8, wide: 2.8, high: 2, strength: 0.9, colour: new T.Color('#e0935f') },
  { lon: -103, lat: 31, wide: 3.6, high: 2.5, strength: 1.2, colour: new T.Color('#dfb878') },
  { lon: -100.5, lat: 42.5, wide: 5, high: 7.5, strength: 1.5, colour: new T.Color('#e3d08a') },
  { lon: -91, lat: 46.5, wide: 5, high: 2.6, strength: 1.1, colour: new T.Color('#7fb873') },
  { lon: -88, lat: 32.5, wide: 7, high: 3, strength: 1.1, colour: new T.Color('#8cc468') },
  { lon: -81, lat: 27, wide: 2.5, high: 3, strength: 1.4, colour: new T.Color('#b7d678') },
  { lon: -72, lat: 44.5, wide: 5, high: 2.8, strength: 1.1, colour: new T.Color('#c4bd74') },
];

const smooth = (lo: number, hi: number, v: number) => T.MathUtils.smoothstep(v,lo,hi);
const bell = (v: number) => Math.exp(-v*v);

export function relief(slots: Point[], stations: Point[], bumpMap: T.Texture) {
  const cv = document.createElement('canvas');
  const scale = 20;
  cv.width = width*scale;
  cv.height = depth*scale;
  // Read back below: a canvas in main memory reads the same on every computer.
  const g = cv.getContext('2d',{willReadFrequently:true})!;
  g.setTransform(scale,0,0,scale,-left*scale,-north*scale);
  const coast = path(land.outline,true);
  g.clip(coast);
  g.fillStyle = '#000000';
  g.fill(coast);
  const water = [...channels.map(ribbon), ...land.lakes.map(lake => path(lake,true))];
  g.strokeStyle = g.fillStyle = '#ffffff';
  g.lineJoin = g.lineCap = 'round';
  for (const w of [1.4, 1.0, 0.7]) {
    g.strokeStyle = w === 0.7 ? '#ffffff' : w === 1 ? '#c8c8c8' : '#686868';
    g.lineWidth = w;
    water.forEach(p => g.stroke(p));
  }
  g.lineWidth = 0.36;
  water.forEach((p,i) => i < rivers.length ? g.stroke(p) : g.fill(p));
  for(let i=12;i>0;i--) {
    g.strokeStyle = `rgba(255,255,255,${1/i})`;
    g.lineWidth = i*0.22;
    g.stroke(coast);
  }
  // The blue channel marks only the outer shelf, red grades valleys and shore.
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#ff0000';
  g.fill(coast);
  g.globalCompositeOperation = 'lighter';
  // It fades out over several cells of the ground mesh. A hard edge would show them as a staircase.
  g.strokeStyle = '#000015';
  for (let w = 1.0; w < 3.4; w += 0.19) { g.lineWidth = w; g.stroke(coast); }
  g.globalCompositeOperation = 'source-over';
  const mask = g.getImageData(0,0,cv.width,cv.height).data;
  // Soft clay hills. The mountains themselves are Props.
  function ground(x: number, south: number) {
    const z = (south*1.25)/LAT_SCALE;
    const wave = Math.sin(x*1.72 + Math.sin(z*1.83)) * Math.cos(z*1.31-x*0.53);
    const crest = (axis: number, span: number) => bell((x-axis)/span)*(0.35+0.65*Math.abs(Math.sin(z*0.74+x*0.36)));
    const hills = crest(-15+z*0.36,3)*1.0 + crest(-24.6+z*0.30,1.8)*0.8 + crest(15-z*0.79,1.8)*0.7;
    const desert = bell((x+15.5)/7.5)*bell((z-4.4)/3.7);
    return { h: 0.06+(wave+1)*0.13+hills*(1+wave*0.36)+desert*0.12, wave };
  }

  // Local buckets bound the clearance search at each terrain vertex.
  const buckets = new Map<number, {point: Point; radius:number}[]>();
  const key = (x:number,z:number) => Math.floor(x/4)+64*Math.floor(z/4);
  function protect(point:Point,radius:number) {
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      const k = key(point.x+i*4,point.z+j*4);
      const list = buckets.get(k) ?? [];
      list.push({point,radius});
      buckets.set(k,list);
    }
  }
  slots.forEach(s => protect(s,1.02));
  stations.forEach(s => protect(s,1.35));
  function height(x:number,z:number, elevation=ground(x,z).h) {
    let grade = 1;
    for(const {point,radius} of buckets.get(key(x,z)) ?? []) {
      const dx=x-point.x, dz=z-point.z;
      // Camera looks from the south (+z): keep slopes immediately south of a track gentle so hills never hide tracks.
      const effDz = dz > 0 ? dz * 0.62 : dz;
      const squared=dx*dx+effDz*effDz;
      if (squared <= radius*radius) { grade=0; break; }
      if (squared < (radius+1.35)**2) grade=Math.min(grade,smooth(radius,radius+1.35,Math.sqrt(squared)));
    }
    const pixel = (Math.floor((z-north)*scale)*cv.width+Math.floor((x-left)*scale))*4;
    return LAND_TOP-0.035 - (mask[pixel+2] ?? 0)/255*0.14 + elevation*grade*((mask[pixel+3]??0)-(mask[pixel]??0))/255;
  }
  // Wheat and fallow fields follow survey parcels across the Great Plains.
  g.fillStyle = '#ffffff';
  g.fill(coast);
  let seed = 727;
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  g.save();
  const plains = land.regions.find(r => r.kind==='plains');
  g.clip(plains ? path(plains.polygon,true) : new Path2D());
  g.rotate(-0.15);
  for(let x=-15;x<10;x+=1.02) for(let z=-20;z<20;z+=0.68) {
    if (rand() < 0.14+0.38*smooth(0,5,Math.abs(x+2))) continue;
    const ink = ['#eac576','#c8ae65','#ded494','#b4bc77','#b3c18e'];
    g.globalAlpha = 0.22 * bell((x+3)/4.3) * bell((z+3)/12);
    g.fillStyle = ink[Math.floor(rand()*ink.length)]!;
    g.fillRect(x,z,0.995,0.65);
    g.strokeStyle = '#ffffff55';
    g.lineWidth = 0.023;
    for(let k=1;k<6;k++) {g.beginPath();g.moveTo(x+k/6,z);g.lineTo(x+k/6,z+0.65);g.stroke();}
  }
  g.restore();
  const geo = new T.PlaneGeometry(width,depth,256,156);
  geo.rotateX(-Math.PI/2);
  geo.translate(left+width/2,0,north+depth/2);
  const verts = geo.attributes.position!;
  const colors:number[]=[];
  const inland: boolean[] = [];
  const base=new T.Color(), shade=new T.Color();
  for(let i=0;i<verts.count;i++) {
    const x=verts.getX(i),z=verts.getZ(i);
    const {h:elevation,wave}=ground(x,z);
    const y=height(x,z,elevation);
    verts.setY(i,y);
    // Wandering borders, so no Terrain region has a straight edge.
    const lon=x-96+0.9*Math.sin(z*0.9+x*0.3)+0.5*wave, lat=38-z/LAT_SCALE+0.7*Math.sin(x*0.8);
    base.copy(PAINT.meadow);
    let total=0;
    for (const p of PAINTED) {
      const w=bell((lon-p.lon)/p.wide)*bell((lat-p.lat)/p.high)*p.strength;
      total+=w;
      if (w>0.01) base.lerp(p.colour,Math.min(1,w/Math.max(1,total)));
    }
    // Hand-painted patches: a little lighter, a little darker.
    const patch=Math.sin(x*2.1+2*Math.sin(z*1.1))*Math.cos(z*1.9+Math.sin(x*1.3));
    base.offsetHSL(patch*0.008,0,patch*0.022+Math.min(0.05,(y-LAND_TOP)*0.05));
    const pixel = (Math.floor((z-north)*scale)*cv.width+Math.floor((x-left)*scale))*4;
    inland.push((mask[pixel+3] ?? 0) > 250);
    base.lerp(shade.set('#f0d79a'), ((mask[pixel] ?? 0)/255)*0.45);
    // The last cells are the sand of the cliff below, so nobody sees where the mesh ends.
    base.lerp(shade.set(SAND), smooth(0.02,0.6,(mask[pixel+2] ?? 0)/255));
    colors.push(base.r,base.g,base.b);
  }
  // The mesh edge ends inside the sandy extrusion. The shelf hides its last
  // grid cell, so no transparent texel or cut triangle defines the coastline.
  const triangles: number[] = [];
  const indices = geo.index!;
  for (let i=0; i<indices.count; i+=3) {
    const a=indices.getX(i), b=indices.getX(i+1), c=indices.getX(i+2);
    if (inland[a] && inland[b] && inland[c]) triangles.push(a,b,c);
  }
  geo.setIndex(triangles);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const map=new T.CanvasTexture(cv);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const mesh=new T.Mesh(geo,underClouds(new T.MeshStandardMaterial({map,vertexColors:true,bumpMap,bumpScale:0.05,roughness:0.88,envMapIntensity:0.5})));
  mesh.receiveShadow=true;
  const positions: number[] = [], uv: number[] = [];
  function vertex(v: T.Vector2) { positions.push(v.x, LAND_TOP + 0.025, v.y); uv.push(v.x/5,v.y/5); }
  channels.forEach((points, river) => {
    const banks = points.map((point,i) => {
      const along = points[Math.min(i+1,points.length-1)]!.clone().sub(points[Math.max(0,i-1)]!).normalize();
      const normal = new T.Vector2(-along.y,along.x).multiplyScalar((river===0 ? 0.14 : 0.095)*(0.65+0.35*i/points.length));
      return [point.clone().sub(normal),point.clone().add(normal)] as const;
    });
    banks.slice(1).forEach(([c,d],i) => {
      const [a,b] = banks[i]!;
      [a,b,c,b,d,c].forEach(vertex);
    });
  });
  for (const lake of land.lakes) {
    const points = lake.map(([lon,lat]) => {
      const {x,z} = project(lon!,lat!);
      return new T.Vector2(x,z);
    });
    const curve = new T.SplineCurve([points.at(-1)!, ...points, points[0]!, points[1]!]);
    const contour = curve.getPoints((points.length+2)*8).slice(8,-8);
    for (const face of T.ShapeUtils.triangulateShape(contour,[])) {
      for (const index of face) vertex(contour[index]!);
    }
  }
  const waterGeo = new T.BufferGeometry();
  waterGeo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  waterGeo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  waterGeo.computeVertexNormals();
  const surface = new T.Mesh(waterGeo,underClouds(new T.MeshStandardMaterial({
    color:'#2f9fb3', roughness:0.16, metalness:0.05, bumpMap, bumpScale:0.018, side:T.DoubleSide,
  })));
  function crossesRiver(slot: Point & {heading:number}, length:number) {
    const dx=Math.cos(slot.heading), dz=Math.sin(slot.heading);
    return channels.some(points => points.some((b,i) => {
      if (!i) return false;
      const a=points[i-1]!;
      const ax=a.x-slot.x, az=a.y-slot.z;
      const sideA=az*dx-ax*dz, sideB=(b.y-slot.z)*dx-(b.x-slot.x)*dz;
      if (sideA*sideB>0 || sideA===sideB) return false;
      const t=sideA/(sideA-sideB);
      return Math.abs((ax+t*(b.x-a.x))*dx+(az+t*(b.y-a.y))*dz)<=length/2;
    }));
  }
  return {mesh,height,surface,crossesRiver,channels};
}
