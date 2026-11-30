import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import data from '../../scene.json'

import { drawProp, type PropName } from './kit'
import { extraCities, extraRegions, landmarks, dressing, woodland } from './content'
import { contactShadows } from './contact'
import { makeTable } from './table'
const regions=[...data.terrainHints,...extraRegions]
export const cities=[...data.cities,...extraCities].map(c=>({...c,x:c.lon+96,z:-(c.lat-38)*1.25}))
export const routes=data.routes.map(r=>{
 const a=cities.find(c=>c.id===r.a)!, b=cities.find(c=>c.id===r.b)!
 const dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dz), off=r.parallel?(r.id<r.parallel?-.53:.53):0
 const cells=Array.from({length:r.length},(_,i)=>{
 const t=(1.05+(dist-2.1)*(i+.5)/r.length)/dist
 return {x:a.x+dx*t-off*dz/dist,z:a.z+dz*t+off*dx/dist}
 })
 return {...r,cells,angle:-Math.atan2(dz,dx),size:(dist-2.1)/r.length*.84}
})
const geometries={
 bean:new T.SphereGeometry(1,14,10),
 block:new RoundedBoxGeometry(1,1,1,2,.22),
 peak:new T.LatheGeometry([[0,0],[.83,0],[.98,.07],[1,.19],[.91,.39],[.61,.72],[.34,.93],[.16,.99],[0,1]].map(([x,y])=>new T.Vector2(x,y)),18),
 lid:new RoundedBoxGeometry(1,1,1,3,.17)
}
type Kind=keyof typeof geometries
type Piece={x:number,y:number,z:number,sx:number,sy:number,sz:number,angle:number,color:string,route?:string,car?:number}
export type Batch={mesh:T.InstancedMesh, pieces:Piece[]}
export const dummy=new T.Object3D()
export function matrix(p:Piece,lift=0,scale=1){
 dummy.position.set(p.x,p.y+lift,p.z);dummy.rotation.set(0,p.angle,0);dummy.scale.set(p.sx*scale,p.sy*scale,p.sz*scale);dummy.updateMatrix();return dummy.matrix
}
function smoothShape(points:number[][]){
 const shape=new T.Shape(),p=points.map(([lon,lat])=>new T.Vector2(lon+96,(lat-38)*1.25))
 if(p[0].equals(p[p.length-1]))p.pop()
 const start=p[0].clone().lerp(p[p.length-1],.22);shape.moveTo(start.x,start.y)
 for(let i=0;i<p.length;i++){
 const v=p[i],next=p[(i+1)%p.length],end=v.clone().lerp(next,.22),before=next.clone().lerp(v,.22)
 shape.quadraticCurveTo(v.x,v.y,end.x,end.y);shape.lineTo(before.x,before.y)
 }return shape
}
export function build(){
 const group=makeTable(),bins=new Map<string,Piece[]>(),batches:Batch[]=[]
 function put(k:Kind,x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,angle=0,route?:string,car?:number){
 const key=k+(car!=null?'Car':route?'Slot':'');if(!bins.has(key))bins.set(key,[])
 bins.get(key)!.push({x,y,z,sx,sy,sz,color,angle,route,car})
 }
 let seed=1748
 function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
 function land(poly:number[][],color:string,y:number,depth:number,bevel:number){
 const geo=new T.ExtrudeGeometry(smoothShape(poly),{depth,bevelEnabled:true,bevelSegments:3,bevelSize:bevel,bevelThickness:bevel,curveSegments:5})
 geo.rotateX(-Math.PI/2)
 const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.82}))
 mesh.position.y=y;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh)
 }
 land(data.outline,'#ebb575',-.69,.63,.34)
 land(data.outline,'#b9d888',-.06,.23,.29)
 // A broad, low relief layer lets the region colours follow the shared boundaries.
 for(const region of regions){
   const color=dressing[region.kind]?.ground
   if(color)land(region.polygon,color,.457,.025,.036)
 }
 for(const lake of [
 [[-92,46.8],[-90.3,47.25],[-88.8,47.2],[-87,46.65],[-85.1,46.5],[-87.6,46.25],[-90.6,46.35]],
 [[-87.2,45.8],[-86.2,45.65],[-85.8,44.25],[-86.3,42.15],[-87.25,42.25],[-87.65,43.5]],
 [[-84.55,45.9],[-83.2,45.95],[-82.5,44.45],[-82.8,43.25],[-84,43.85]],
 [[-83.1,42.15],[-81.3,42.65],[-79.15,42.85],[-80.4,42.15],[-82.6,41.85]]
 ])land(lake,'#5dbfcc',.46,.025,.03)
 const top=.53
 function inPoly(x:number,z:number,p:number[][]){
 const lon=x-96,lat=38-z/1.25;let inside=false
 for(let i=0,j=p.length-1;i<p.length;j=i++){
 const [a,b]=p[i],[c,d]=p[j]
 if((b>lat)!==(d>lat)&&lon<(c-a)*(lat-b)/(d-b)+a)inside=!inside
 }return inside
 }
 function clear(x:number,z:number,r:number){
 return routes.every(q=>q.cells.every(c=>Math.hypot(c.x-x,c.z-z)>r+q.size*.38))&&cities.every(c=>Math.hypot(c.x-x,c.z-z)>2)
 }
 const footprints:T.Matrix4[]=[]
 function place(name:PropName,x:number,z:number,size=1,tint='#fff',angle=0,y=top,route?:string,car?:number){
   if(car==null){
     const radius=Math.max(.42,size*.80)
     footprints.push(new T.Matrix4().makeScale(radius,1,radius).setPosition(x,y+.006,z))
   }
   const cs=Math.cos(angle),sn=Math.sin(angle)
   drawProp(name,(shape,dx,dy,dz,w,h,d,color)=>{
     put(shape,x+dx*cs+dz*sn,y+dy,z-dx*sn+dz*cs,w,h,d,color,angle,route,car)
   },size,tint)
 }
 for(const region of regions){
   const style=dressing[region.kind]
   if(!style?.prop)continue
   let n=0
   for(let i=0;i<5000&&n<style.count;i++){
     const x=rand()*59-29,z=rand()*30-14
     if(!inPoly(x,z,region.polygon)||!inPoly(x,z,data.outline)||!clear(x,z,1.04))continue
     place(style.prop,x,z,.72+rand()*.9,style.tints[n%style.tints.length],rand()*6)
     n++
   }
 }
 for(let i=0;i<woodland.attempts;i++){
   const x=rand()*57-28,z=rand()*29-14
   if(!inPoly(x,z,data.outline)||!clear(x,z,1.18)||regions.some(h=>inPoly(x,z,h.polygon)))continue
   place('tree',x,z,.83+rand()*.86,woodland.tints[Math.floor(rand()*woodland.tints.length)])
 }
 for(const l of landmarks){
   const c=cities.find(c=>c.id===l.city)!
   place(l.prop,c.x+l.dx,c.z+l.dz,l.size,undefined,0,l.y)
 }
 // Surface ripples sit in small groups around the coastline.
 for(let i=0;i<84;i++){
 const x=rand()*60-30,z=rand()*33-15.5
 if(inPoly(x,z,data.outline))continue
 put('bean',x,-1.13,z,.26+rand()*.64,.035,.072,'#a5dcd5')
 if(i%3===0)put('bean',x+.49,-1.13,z+.23,.26,.035,.068,'#a5dcd5')
 }
 for(const c of cities)place('station',c.x,c.z)
 for(const r of routes)r.cells.forEach(({x,z},i)=>{
 const color=data.routeColors[r.color as keyof typeof data.routeColors]
 put('block',x,top+.08,z,r.size+.10,.23,.82,'#947e60',r.angle,r.id)
 put('block',x,top+.24,z,r.size,.34,.74,color,r.angle,r.id)
 place('wagon',x,z,r.size,undefined,r.angle,top,r.id,i)
 })
 group.add(contactShadows(footprints))
 for(const [key,pieces] of bins){
 const geo=geometries[key.replace(/Car|Slot/g,'') as Kind]
 const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.7}),pieces.length)
 pieces.forEach((p,i)=>{mesh.setMatrixAt(i,matrix(p,0,p.car==null?1:0));mesh.setColorAt(i,new T.Color(p.color))})
 mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false
 group.add(mesh);batches.push({mesh,pieces})
 }
 return {group,batches}
}
