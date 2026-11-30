import type {PropName} from './kit'

type City = {id:string,name:string,lon:number,lat:number}
type Region = {name:string,kind:string,polygon:number[][]}
type Landmark = {prop:PropName,city:string,dx:number,dz:number,y:number,size:number}
type Dressing = {prop?:PropName,count:number,tints:string[],ground?:string}
export const extraCities:City[] = []
export const extraRegions:Region[] = []
export const landmarks:Landmark[] = [
  {prop:'lighthouse',city:'SFO',dx:-3.4,dz:1.3,y:-1.155,size:1.2},
]
export const dressing:Record<string,Dressing> = {
  mountains:{prop:'mountain',count:20,tints:['#a098ad','#b9a4b1','#958d9e']},
  desert:{prop:'cactus',count:16,tints:[],ground:'#efc989'},
  plains:{prop:'wheat',count:25,tints:[],ground:'#cfcc88'},
  lakes:{count:0,tints:[]},
}
export const woodland = {attempts:470,tints:['#448264','#78a05f','#96ad64','#478879']}
