/** Whole-route clearance regression. Run with bun tools/check-world.ts.
 * Probe the actual piecewise planar terrain and the segments used to draw
 * each sagging conductor. This is independent of the planting grid. */
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Course, pointAt, CUT_IN, RUNOUT} from '../src/sim/course'
import {Ground,excluded,wallHeight,places,byGallery} from '../src/render/ground'
import {Clearance} from '../src/render/clearance'
import {Planting} from '../src/render/trees'
import {portalHeight} from '../src/render/portal'
import {survey,conductors,lineSpan} from '../src/render/roadside/survey'

const course=new Course(process.argv.includes('--aoba')?'aoba':'kirimine'),ground=new Ground(course)
const clearance=new Clearance(course),forest=new Planting(ground,clearance,portalHeight)
const {poles}=survey(course,excluded)
const bins=new Map<number,number[]>()
const minimum:Record<string,{m:number;station:number;probes:number}>={}
function check(what:string,m:number,station:number) {
  assert(Number.isFinite(m))
  const entry=minimum[what]??={m:Infinity,station:0,probes:0}
  entry.probes++
  if(m<entry.m){entry.m=m;entry.station=station}
}
const sizes=forest.trees.map(({x,y,z,kind,matrix},i)=>{
  const key=Math.floor(x/18)*8192+Math.floor(z/18)
  const cell=bins.get(key)??[]
  cell.push(i)
  bins.set(key,cell)
  const size=new Vector3().setFromMatrixScale(matrix)
  const crown=forest.crowns[kind]
  assert(size.x*crown.radius<15,'Crown exceeds placement lookup radius')
  assert.equal(clearance.obstruction(x,y,z,size.x,size.y,crown),null,'Obstructed planting '+i)
  return size
})
for(let s=-CUT_IN;s<=course.length+RUNOUT;s+=.25){
  const p=course.sample(s)
  for(const side of [-1,1]) {
    for(const d of [0,.7,1.25,2,2.5,3.25,3.65,4.02,4.19,4.38]){
      const v=pointAt(p,d*side,-.044)
      check('Pavement and gutter',v.y-ground.height(v.x,v.z),s)
    }
    const h=wallHeight(p,side)
    if(h>.01&&s<=course.length+32){
      for(let k=0;k<=12;k++){
        const f=k/12
        const v=pointAt(p,side*(4.65+.31*h*f),h*f)
        check('Wall face',v.y-ground.height(v.x,v.z),s)
      }
    }
    if(byGallery(s))for(let d=4.5;d<=5.84;d+=.15){
      const v=pointAt(p,side*d)
      check('Gallery bed',v.y-ground.height(v.x,v.z),s)
    }
  }
}
places.forEach(({s,half,depth,side},i)=>{
  const p=course.sample(s)
  for(let ds=1-half;ds<=half-1;ds+=.16)for(let d=4.38;d<=depth-.7;d+=.13){
    const f=Math.min(1,(d-4.38)/(6.16-4.38))
    const a=pointAt(course.sample(s+ds),4.38*side,-.006)
    const b=pointAt(p,side*d)
    const x=a.x*(1-f)+(b.x+ds*p.sin)*f
    const z=a.z*(1-f)+(b.z-ds*p.cos)*f
    const y=a.y*(1-f)+ground.sites[i].position.y*f
    check('Forecourt',y-ground.height(x,z),s+ds)
  }
})
const at=new Vector3(),p0=new Vector3(),p1=new Vector3()
let segments=0
for(let j=1;j<poles.length;j++)for(const wire of conductors){
  const a=poles[j-1],b=poles[j]
  const {start,end,steps,sag,radius}=lineSpan(course,a,b,wire)
  p0.copy(start)
  for(let k=1;k<=steps;k++){
    const t=k/steps
    p1.lerpVectors(start,end,t)
    p1.y-=4*sag*t*(1-t)
    const n=Math.ceil(p0.distanceTo(p1)/.34)
    segments++
    for(let i=0;i<=n;i++){
      at.lerpVectors(p0,p1,i/n)
      const s=a.s+(b.s-a.s)*(k-1+i/n)/steps
      check('Cable to hillside',at.y-ground.height(at.x,at.z)-radius,s)
      const cx=Math.floor(at.x/18),cz=Math.floor(at.z/18)
      for(let u=cx-1;u<=cx+1;u++)for(let v=cz-1;v<=cz+1;v++){
        const ids=bins.get(u*8192+v)
        if(!ids)continue
        for(const id of ids){
          const tree=forest.trees[id],scale=sizes[id]
          const dy=at.y-tree.y
          // Expand the vertical query to cover between samples, flutter and
          // cable width. The shadow caster and both tree meshes use these bounds.
          const r=forest.crowns[tree.kind].inBand((dy-.32)/scale.y,(dy+.32)/scale.y)
          if(!r)continue
          const dist=Math.hypot(at.x-tree.x,at.z-tree.z)
          check('Cable to crown in height band',dist-r*scale.x-radius,s)
        }
      }
    }
    p0.copy(p1)
  }
}
console.log(forest.trees.length+' trees, '+segments+' cable segments')
for(const [what,m] of Object.entries(minimum))console.log(what,m.m.toFixed(3)+' m at '+m.station.toFixed(2)+' m, '+m.probes+' probes')
for(const [what,m] of Object.entries(minimum)){
  const limit=what.startsWith('Cable')?.18:.03
  assert(m.m>=limit,what+' clearance at station '+m.station.toFixed(2)+' m')
}
assert(forest.trees.length>15000&&forest.stats.overTunnel>18)
