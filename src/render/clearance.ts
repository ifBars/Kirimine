import {pointAt, type Course} from '../sim/course'
import {excluded,places,wallHeight,byGallery} from './ground'
import {conductors,lineSpan,survey} from './roadside/survey'
import type {Batch} from './geometry'

/** Radii of horizontal slices through every triangle in both tree meshes.
 * Entire foliage quads are included, even where their texture is transparent.
 * The envelope rotates with the trunk and also covers the impostor source. */
export class Crown {
  readonly slices=new Float32Array(54)
  radius=0
  constructor(shapes:{bark:Batch;leaves:Batch}[]){
    for(const shape of shapes)for(const batch of [shape.bark,shape.leaves]){
      const {positions:p,indices:t}=batch
      for(let i=0;i<t.length;i+=3){
        const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3
        const bottom=Math.floor(2*(Math.min(p[a+1],p[b+1],p[c+1])+2))
        const top=Math.floor(2*(Math.max(p[a+1],p[b+1],p[c+1])+2))
        const r=.038+Math.sqrt(Math.max(p[a]**2+p[a+2]**2,p[b]**2+p[b+2]**2,p[c]**2+p[c+2]**2))
        this.radius=Math.max(r,this.radius)
        for(let j=bottom;j<=top;j++)this.slices[j]=Math.max(this.slices[j],r)
      }
    }
  }
  inBand(y0:number,y1:number){
    let r=0
    const hi=Math.min(this.slices.length-1,Math.floor(2*(y1+2)))
    for(let i=Math.max(0,Math.floor(2*(y0+2)));i<=hi;i++)r=Math.max(r,this.slices[i])
    return r
  }
}

interface Volume {
  x:number;z:number;bottom:number;top:number;radius:number
  kind:'wire'|'road'|'wall'|'fixture'|'building'
}
const span=9
const key=(i:number,j:number)=>i*8192+j

/** A guard volume shared by tree planting and rock placement. Each cable
 * segment is bounded with its sag and lateral offset, including the high
 * crossing masts at the gallery. All coordinates are in metres. */
export class Clearance {
  private readonly grid=new Map<number,Volume[]>()
  private readonly empty:Volume[]=[]
  private put(volume:Volume){
    const {x,z,radius}=volume
    // Populate neighbouring buckets once. Placements within 15 m need
    // only one map read regardless of the length of the course.
    const extent=radius+15
    for(let i=Math.floor((x-extent)/span);i<=Math.floor((x+extent)/span);i++){
      for(let j=Math.floor((z-extent)/span);j<=Math.floor((z+extent)/span);j++){
        const cell=key(i,j)
        const list=this.grid.get(cell)
        if(list)list.push(volume)
        else this.grid.set(cell,[volume])
      }
    }
  }
  constructor(course:Course){
    const {fixtures,poles}=survey(course,excluded)
    for(let i=1;i<poles.length;i++){
      const a=poles[i-1],b=poles[i]
      const lower=lineSpan(course,a,b,conductors[0])
      const upper=lineSpan(course,a,b,conductors[8])
      const N=Math.ceil(a.origin.distanceTo(b.origin)/1.1)
      const halfStep=.5*a.origin.distanceTo(b.origin)/N
      for(let j=0;j<N;j++){
        const t=(j+.5)/N
        const {x,z}=a.origin.clone().lerp(b.origin,t)
        const bottom=lower.start.y+(lower.end.y-lower.start.y)*t-4*t*(1-t)*lower.sag
        const top=upper.start.y+(upper.end.y-upper.start.y)*t-4*t*(1-t)*upper.sag
        // Lower wires lie at ±0.22 m from the mast. The widest crossarm
        // is ±1.06 m. Leave space for wind and the radial cable thickness.
        this.put({x,z,bottom:bottom-.58,top:top+.59,radius:1.06+halfStep+.42,kind:'wire'})
      }
    }
    for(const p of fixtures){
      const {x,y,z}=p.origin
      const line=p.kind==='Power'||p.kind==='Line'||p.kind==='Crossing'
      const guide=p.kind==='Kirimine'||p.kind==='Yamaba'
      const radius=guide?1.81:line?1.24:p.kind==='NetPost'?.37:.83
      const height=line?(p.kind==='Crossing'?14.8:11.72):guide||p.kind==='Lantern'?6.88:3.96
      this.put({x,z,radius,bottom:y-.21,top:y+height,kind:'fixture'})
    }
    for(let i=0;i<course.stations.length;i+=3){
      const p=course.stations[i]
      const gallery=byGallery(p.s,1)
      this.put({x:p.x,z:p.z,radius:gallery?6.98:4.66,bottom:p.y-.57,top:p.y+(gallery?7.82:4.87),kind:'road'})
      for(const side of [-1,1]){
        const h=wallHeight(p,side)
        if(h<.012)continue
        const {x,y,z}=pointAt(p,side*(4.65+.31*h))
        this.put({x,z,radius:.97,bottom:y-.57,top:y+h+.32,kind:'wall'})
      }
    }
    for(const l of places){
      const p=course.sample(l.s)
      const half={kiosk:5.41,shrine:2.64,shelter:2.5}[l.id]
      const deep={kiosk:6.33,shrine:9.38,shelter:2.39}[l.id]
      const height={kiosk:4.5,shrine:4.9,shelter:2.6}[l.id]
      for(let m=-half;m<=half+1;m+=1.15)for(let d=0;d<=deep+1;d+=1.16){
        const a=pointAt(p,(l.offset+d)*l.side)
        this.put({x:a.x+p.sin*m,z:a.z-p.cos*m,radius:1.34,bottom:p.y-1.4,top:p.y+height+.67,kind:'building'})
      }
    }
  }
  nearby(x:number,z:number){
    return this.grid.get(key(Math.floor(x/span),Math.floor(z/span)))??this.empty
  }
  obstruction(x:number,y:number,z:number,s:number,sy:number,crown:Crown) {
    // Bound the bending arc and independent tip flutter in a rain gust.
    // Use world units even on a small tree grown above a retaining wall.
    const width=s*crown.radius+.55
    for(const q of this.nearby(x,z)){
      const dx=x-q.x,dz=z-q.z,d2=dx*dx+dz*dz
      if(d2>(width+q.radius)**2)continue
      const r=crown.inBand((q.bottom-y-.06)/sy,(q.top-y+.06)/sy)
      const bend=.17+.38*Math.min(1,Math.max(0,(q.top-y)/12))
      if(r>0&&d2<(r*s+q.radius+bend)**2)return q.kind
    }
    return null
  }
  collides(x:number,y:number,z:number,w:number,h:number) {
    for(const q of this.nearby(x,z)){
      if(y-h>q.top||y+h<q.bottom)continue
      if((x-q.x)**2+(z-q.z)**2<(w+q.radius)**2)return true
    }
    return false
  }
}
