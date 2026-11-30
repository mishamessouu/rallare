// A painted height field in Board coordinates. The coastline clips the surface;
// the same height sampler seats the Kit's Props and grades the railway corridors.
import * as T from 'three';
import land from './land.json';
import { LAND_TOP } from './content.js';
import { project, type Point } from './tracks.js';

const width = 64, depth = 36;
const left = -32, north = -17;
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

function ribbon(points: number[][]) {
  const curve = new T.SplineCurve(points.map(([a,b]) => {
    const q = project(a!, b!);
    return new T.Vector2(q.x,q.z);
  }));
  const p = new Path2D();
  curve.getPoints(points.length * 8).forEach((q,i) => i ? p.lineTo(q.x,q.y) : p.moveTo(q.x,q.y));
  return p;
}

const smooth = (lo: number, hi: number, v: number) => T.MathUtils.smoothstep(v,lo,hi);
const bell = (v: number) => Math.exp(-v*v);

export function relief(slots: Point[], stations: Point[]) {
  const cv = document.createElement('canvas');
  const scale = 32;
  cv.width = width*scale;
  cv.height = depth*scale;
  const g = cv.getContext('2d')!;
  g.setTransform(scale,0,0,scale,-left*scale,-north*scale);
  const coast = path(land.outline,true);
  g.clip(coast);
  g.fillStyle = '#000000';
  g.fill(coast);
  const water = [...rivers.map(ribbon), ...land.lakes.map(lake => path(lake,true))];
  g.strokeStyle = g.fillStyle = '#ffffff';
  g.lineWidth = 0.36;
  water.forEach((p,i) => i < rivers.length ? g.stroke(p) : g.fill(p));
  for(let i=12;i>0;i--) {
    g.strokeStyle = `rgba(255,255,255,${1/i})`;
    g.lineWidth = i*0.22;
    g.stroke(coast);
  }
  const mask = g.getImageData(0,0,cv.width,cv.height).data;
  function ground(x: number,z: number) {
    const wave = Math.sin(x*1.72 + Math.sin(z*1.83)) * Math.cos(z*1.31-x*0.53);
    const crest = (axis: number, span: number) => bell((x-axis)/span)*(0.35+0.65*Math.abs(Math.sin(z*0.74+x*0.36)));
    const rockies = crest(-15+z*0.36+Math.sin(z*0.7),2.6);
    const pacific = crest(-24.6+z*0.30+Math.sin(z*0.46),1.6);
    const east = crest(15-z*0.79+Math.sin(z*0.53),1.45);
    const desert = bell((x+15)/8)*bell((z-4)/4.3);
    const hills = (rockies*3.1 + pacific*2.7 + east*1.65)*(1+wave*0.36);
    return { h: 0.09+(wave+1)*0.20+hills+desert*(0.5+0.45*Math.tanh(wave*5)), desert };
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
  function height(x:number,z:number) {
    let grade = 1;
    for(const {point,radius} of buckets.get(key(x,z)) ?? []) {
      grade = Math.min(grade,smooth(radius,radius+1.25,Math.hypot(x-point.x,z-point.z)));
    }
    const pixel = (Math.floor((z-north)*scale)*cv.width+Math.floor((x-left)*scale))*4;
    return LAND_TOP-0.035 + ground(x,z).h*grade*((mask[pixel+3]??0)-(mask[pixel]??0))/255;
  }
  // Wheat and fallow fields follow survey parcels across the Great Plains.
  g.fillStyle = '#ffffff';
  g.fill(coast);
  let seed = 727;
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  g.save();
  g.clip(path(land.regions.find(r => r.kind==='plains')!.polygon,true));
  g.rotate(-0.15);
  for(let x=-15;x<10;x+=1.02) for(let z=-20;z<20;z+=0.68) {
    if (rand() < 0.14+0.38*smooth(0,5,Math.abs(x+2))) continue;
    const ink = ['#eac576','#c8ae65','#ded494','#b4bc77','#b3c18e'];
    g.fillStyle = ink[Math.floor(rand()*ink.length)]!;
    g.fillRect(x,z,0.995,0.65);
    g.strokeStyle = '#ffffff55';
    g.lineWidth = 0.023;
    for(let k=1;k<6;k++) {g.beginPath();g.moveTo(x+k/6,z);g.lineTo(x+k/6,z+0.65);g.stroke();}
  }
  g.restore();
  g.strokeStyle='#c8ad76';
  g.lineWidth=0.48;
  g.stroke(coast);
  water.forEach((p,i) => {
    g.fillStyle=g.strokeStyle='#438dba';
    g.lineWidth=i===0?0.17:0.11;
    if(i>=rivers.length) g.fill(p);
    g.stroke(p);
    g.strokeStyle='#91ddd7';
    g.lineWidth=0.035;
    g.stroke(p);
  });

  const geo = new T.PlaneGeometry(width,depth,256,144);
  geo.rotateX(-Math.PI/2);
  geo.translate(left+width/2,0,north+depth/2);
  const verts = geo.attributes.position!;
  const colors:number[]=[];
  const base=new T.Color(), tint=new T.Color();
  for(let i=0;i<verts.count;i++) {
    const x=verts.getX(i),z=verts.getZ(i),y=height(x,z);
    verts.setY(i,y);
    const h=y-LAND_TOP;
    base.set('#91ac67').lerp(tint.set('#568058'),(1+Math.sin(x*0.8+Math.cos(z*1.35))*Math.cos(z*0.73))/2);
    base.lerp(tint.set('#d79760'),Math.min(1,ground(x,z).desert*1.45));
    base.lerp(tint.set('#746e62'),smooth(0.65,1.7,h));
    base.lerp(tint.set('#e5e6d6'),smooth(1.65,2.65,h));
    const pixel = (Math.floor((z-north)*scale)*cv.width+Math.floor((x-left)*scale))*4;
    base.lerp(tint.set('#f5e9c7'),(mask[pixel]??0)/255);
    colors.push(base.r,base.g,base.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const map=new T.CanvasTexture(cv);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map,vertexColors:true,alphaTest:0.48,flatShading:true,roughness:0.91,envMapIntensity:0.28}));
  mesh.receiveShadow=true;
  return {mesh,height};
}
