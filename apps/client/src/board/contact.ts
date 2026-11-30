import * as T from 'three'

// Approximate contact occlusion with one instanced, feathered footprint per static prop.
export function contactShadows(footprints:T.Matrix4[]) {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')!
  const fade=ctx.createRadialGradient(32,32,3,32,32,32)
  fade.addColorStop(0,'rgba(62,45,30,.38)')
  fade.addColorStop(.55,'rgba(62,45,30,.16)')
  fade.addColorStop(1,'rgba(62,45,30,0)')
  ctx.fillStyle=fade
  ctx.fillRect(0,0,64,64)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const material=new T.MeshBasicMaterial({map,opacity:.32,transparent:true,depthWrite:false})
  const plane=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2)
  const mesh=new T.InstancedMesh(plane,material,footprints.length)
  footprints.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
  return mesh
}
