// Local x follows a wagon's length. The surface is local y = 0.
export type Shape = 'block' | 'bean' | 'peak'
type Part = (shape:Shape,x:number,y:number,z:number,width:number,height:number,depth:number,color:string)=>void
type Recipe = (part:Part, size:number, tint:string)=>void

export const kit = {
  lighthouse(p,s) {
    p('bean',0,.15*s,0,.91*s,.3*s,.82*s,'#917d69')
    p('block',0,.82*s,0,.8*s,1.4*s,.8*s,'#f8e8c8')
    p('block',0,1.35*s,0,.81*s,.33*s,.81*s,'#bc5142')
    p('block',0,1.76*s,0,.54*s,.53*s,.54*s,'#ffd37f')
    p('peak',0,2.0*s,0,.53*s,.5*s,.53*s,'#b65040')
  },
  tree(p, h, tint) {
    p('block',0,h*.24,0,.29,h*.49,.3,'#966b46')
    p('bean',0,h*.73,0,h*.37,h*.56,h*.34,tint)
  },
  mountain(p, w, tint) {
    p('peak',0,0,0,w,w*1.47,w*.87,tint)
    p('peak',0,w*1.10,0,w*.56,w*.44,w*.48,'#fff0dc')
  },
  cactus(p) {
    p('block',0,.42,0,.31,.9,.32,'#4c997b')
    p('bean',.19,.48,0,.17,.13,.13,'#4c997b')
    p('bean',.29,.58,0,.09,.19,.11,'#4c997b')
  },
  wheat(p,h) {
    for (let j=0;j<3;j++) p('bean',j*.22,.16,j*.07,.08,h*(.22+j*.06),.09,'#dbab4f')
  },
  station(p) {
    p('bean',0,.1,0,1.06,.25,.97,'#dfa55c')
    p('block',-.24,.54,0,.95,.94,.8,'#ffd48a')
    p('block',-.24,1.04,0,1.04,.36,.91,'#cc6952')
    p('block',.38,.71,-.26,.63,1.36,.61,'#ffe3a5')
    p('bean',.38,1.41,-.26,.38,.41,.38,'#da6550')
    p('block',-.24,.34,.4,.26,.52,.09,'#467e83')
  },
  wagon(p,length) {
    p('block',0,.64,0,length*.91,.53,.69,'white')
    for (const end of [-1,1]) {
      p('block',end*.22*length,.71,.343,length*.21,.18,.048,'#93d9de')
      for (const side of [-1,1]) p('bean',end*.27*length,.41,side*.31,.19,.19,.13,'#414956')
    }
    p('block',0,.95,0,length*.72,.23,.62,'#ffe5b4')
  },
} satisfies Record<string,Recipe>
export type PropName = keyof typeof kit
export function drawProp(name:PropName,part:Part,size:number,tint:string) {
  const draw:Recipe = kit[name]
  draw(part,size,tint)
}
