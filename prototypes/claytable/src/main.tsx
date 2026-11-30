import React,{useMemo,useRef,useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Canvas,useFrame,useThree} from '@react-three/fiber'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import * as T from 'three'
import {cities,routes,build,matrix} from './board'
import data from '../../scene.json'
import './style.css'

type Claims=Map<string,{color:string,start:number}>
const red=data.players[0].color
function Board({claims,claim}:{claims:Claims,claim:(id:string)=>void}){
 const {camera,gl,size}=useThree(), world=useMemo(build,[])
 const previous=useRef({claims:null as Claims|null,hover:'',animated:true}),hover=useRef(''),perf=useRef({last:0,count:0})
 const {group,batches}=world
 useEffect(()=>{
 const c=camera as T.OrthographicCamera
 c.zoom=Math.min(size.width/70,size.height/49);c.updateProjectionMatrix()
 },[camera,size])
 useEffect(()=>{
 const ctrl=new OrbitControls(camera,gl.domElement);ctrl.target.set(0,-.6,1)
 ctrl.enableDamping=true;ctrl.minZoom=6;ctrl.maxZoom=50;ctrl.minPolarAngle=.08;ctrl.maxPolarAngle=1.05
 ctrl.update();camera.userData.controls=ctrl
 return ()=>ctrl.dispose()
 },[camera,gl])
 useEffect(()=>{
 const ray=new T.Raycaster(),pt=new T.Vector2(),canvas=gl.domElement
 const slots=batches.filter(b=>b.pieces[0].route&&b.pieces[0].car==null)
 function hit(e:PointerEvent){const bounds=canvas.getBoundingClientRect()
 pt.set(2*(e.clientX-bounds.left)/bounds.width-1,1-2*(e.clientY-bounds.top)/bounds.height)
 ray.setFromCamera(pt,camera);const contact=ray.intersectObjects(slots.map(b=>b.mesh),false)[0]
 return contact?slots.find(b=>b.mesh===contact.object)!.pieces[contact.instanceId!].route||'':''}
 function move(e:PointerEvent){hover.current=hit(e);canvas.style.cursor=hover.current?'pointer':'grab'}
 let down=[0,0];function start(e:PointerEvent){down=[e.clientX,e.clientY]}
 function end(e:PointerEvent){if(Math.hypot(e.clientX-down[0],e.clientY-down[1])<6){const id=hit(e);if(id)claim(id)}}
 function leave(){hover.current=''}
 canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerdown',start);canvas.addEventListener('pointerup',end);canvas.addEventListener('pointerleave',leave)
 return ()=>{canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerdown',start);canvas.removeEventListener('pointerup',end);canvas.removeEventListener('pointerleave',leave)}
 },[batches,claim,camera,gl])
 useFrame(()=>{
 camera.userData.controls?.update()
 const now=performance.now()
 const animated=[...claims.values()].some(s=>now-s.start<1600)
 if(animated||previous.current.animated||claims!==previous.current.claims||hover.current!==previous.current.hover)for(const {mesh,pieces} of batches){
 if(!pieces[0].route)continue
 pieces.forEach((p,i)=>{
 const state=claims.get(p.route!),color=new T.Color(p.color)
 if(p.car!=null){
 const length=routes.find(r=>r.id===p.route)!.length
 const t=state?Math.min(1,(now-state.start-p.car*1100/(Math.max(1,length-1)))/450):-1
 const lift=t<0?0:t<.65?2.4*(1-(t/.65)**2):.32*Math.sin((t-.65)/.35*Math.PI)
 mesh.setMatrixAt(i,matrix(p,lift,t>=0?1:0))
 if(p.color==='white'&&state)color.set(state.color)
 }else if(p.route===hover.current)color.lerp(new T.Color('#fff2c2'),.55)
 mesh.setColorAt(i,color)
 })
 mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
 }
 previous.current={claims,hover:hover.current,animated}
 for(const c of cities){const v=new T.Vector3(c.x,2,c.z).project(camera),el=document.getElementById(c.id)
 if(el)el.style.transform='translate('+((v.x+1)*size.width/2)+'px,'+((1-v.y)*size.height/2)+'px) translate(-50%,'+(c.id==='LAX'?'25px':'-100%')+')'}
 const p=perf.current;p.count++;if(now-p.last>1000){const el=document.getElementById('stats');if(el)el.textContent=Math.round(p.count*1000/(now-p.last))+' FPS   /   '+gl.info.render.calls+' CALLS';p.count=0;p.last=now}
 })
 return <><hemisphereLight args={['#fff1de','#b29279',1.25]}/><directionalLight castShadow position={[-19,38,12]} color="#ffead1" intensity={1.85} shadow-mapSize={[2048,2048]} shadow-camera-far={100} shadow-camera-left={-38} shadow-camera-right={38} shadow-camera-top={28} shadow-camera-bottom={-28} shadow-normalBias={.055} shadow-bias={-.0003}/><directionalLight position={[13,8,-15]} color="#fff8c9" intensity={.7}/><primitive object={group}/></>
}
function Engine(){return <svg width="43" height="40" viewBox="0 0 48 44" aria-hidden="true"><path fill="#ffd891" d="M4 9q0-3 3-3h14q3 0 3 3v4h-2v9h6v-7h7v7q7 1 7 9v3H6V13H4z"/><rect x="10" y="12" width="7" height="8" rx="2" fill="#a54a32"/><path d="M3 34h41" stroke="#fff1d0" strokeWidth="4" strokeLinecap="round"/>{[10,22,35].map(x=><circle key={x} cx={x} cy="37" r="4" fill="#3e4946"/>)}<circle cx="31" cy="9" r="3" fill="#fff4df"/><circle cx="36" cy="4" r="2" fill="#fff4df"/></svg>}
function App(){
 const [claims,setClaims]=useState<Claims>(()=>new Map(data.preClaimed.map(p=>[p.route,{color:data.players.find(q=>q.id===p.player)!.color,start:-10000}])))
 const [recent,setRecent]=useState('')
 const claim=React.useCallback((id:string)=>{setClaims(old=>{if(old.has(id))return old;return new Map(old).set(id,{color:red,start:performance.now()})});setRecent(id)},[])
 const rr=routes.find(r=>r.id===(recent||data.demoClaim.route))!
 return <><Canvas shadows orthographic dpr={[1,1.6]} camera={{position:[0,51,39],near:.1,far:200}} gl={{antialias:true}}><Board claims={claims} claim={claim}/></Canvas>
 <div className="labels">{cities.map(c=><span id={c.id} key={c.id}>{c.name}</span>)}</div>
 <header><div className="logo"><Engine/></div><div><small>RALLARE</small><h1>Claytable</h1></div></header>
 <aside id="stats">… FPS</aside><footer><div><small>{recent?'ROUTE CLAIMED':'FEATURED ROUTE'}</small><b>{cities.find(c=>c.id===rr.a)?.name} <i>→</i> {cities.find(c=>c.id===rr.b)?.name}</b></div><button data-test="claim" onClick={()=>claim(data.demoClaim.route)}>Claim a route <strong>↗</strong></button></footer></>
}
createRoot(document.getElementById('root')!).render(<App/>)
