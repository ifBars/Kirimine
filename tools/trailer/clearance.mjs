// Run with Bun. Check the footprint of each fitted vehicle at 240 Hz in
// world space. The arcade wall checks alone cannot detect car-to-car contact.
import {readFile} from 'node:fs/promises'
import {Euler,Matrix4,Quaternion,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {ConvexHull} from 'three/addons/math/ConvexHull.js'
import {orient} from '../../src/render/car/model.ts'
import {bodyTravelScale} from '../../src/render/car/aero.ts'
import {Suspension} from '../../src/render/ride.ts'
import {VEHICLE_SPEC} from '../../src/sim/vehicle.ts'
import {pointAt} from '../../src/sim/course.ts'
import {course,performanceOf} from './performance.mjs'

const loader=new GLTFLoader()
async function read(name){
  const source=await readFile(new URL('../../public/models/'+name+'.glb',import.meta.url))
  return (await loader.parseAsync(new Uint8Array(source).buffer,'')).scene
}
async function envelope(name){
  const root=await read(name)
  const shell=root.getObjectByName('Body')
  if(name==='kaido'){
    const kit=(await read('aero')).getObjectByName('KaidoStreet')
    kit.position.set(0,0,0)
    shell.add(kit)
  }
  root.updateMatrixWorld()
  const points=[]
  shell.traverse(node=>{
    if(!node.isMesh)return
    const p=node.geometry.getAttribute('position')
    for(let i=0;i<p.count;i++)points.push(new Vector3().fromBufferAttribute(p,i).applyMatrix4(node.matrixWorld))
  })
  // Discard only interior vertices. All projecting wing tips, body kits and
  // mirror housings are retained and follow the shell's pitch and roll.
  const faces=new ConvexHull().setFromPoints(points).faces
  const skin=[...new Set(faces.flatMap(f=>[f.edge.head().point,f.edge.next.head().point,f.edge.prev.head().point]))]
  const hubs=['FL','FR','RL','RR'].map(id=>{
    const hub=root.getObjectByName('Hub_'+id)
    return {pos:hub.getWorldPosition(new Vector3()),front:id[0]==='F',sign:id[1]==='L'?-1:1}
  })
  const ride=new Suspension(),unit=new Vector3(1,1,1)
  const q=new Quaternion(),m=new Matrix4(),local=new Matrix4()
  const {wheelbase,track}=VEHICLE_SPEC
  const v=new Vector3(),w=new Vector3(),rotation=new Euler()
  return car=>{
    const p=course.sample(car.s),at=pointAt(p,car.lateral)
    orient(p,car.yaw,q)
    m.compose(v.set(at.x,at.y+.005,at.z),q,unit)
    ride.sample(course,car)
    const lean=car.roll+ride.roll,dive=car.pitch+ride.pitch,heave=ride.heave
    const scale=bodyTravelScale(lean,dive,heave)
    const roll=lean*scale,pitch=dive*scale
    local.compose(v.set(-roll*.44,heave,-pitch*.44),q.setFromEuler(rotation.set(pitch,0,-roll,'ZXY')),unit)
    local.premultiply(m)
    const pts=skin.map(pt=>pt.clone().applyMatrix4(local))
    const tangent=Math.tan(car.steer)
    for(const hub of hubs){
      const angle=hub.front?Math.atan2(tangent,1-hub.sign*track*.5*tangent/wheelbase):0
      q.setFromEuler(rotation.set(0,(hub.sign<0?Math.PI:0)-angle,.019,'YXZ'))
      // A swept tyre, enlarged to contain every rotating spoke at any phase.
      for(const x of [-.144,.144])for(const z of [-.331,.331])for(const y of [-.331,.331]){
        pts.push(w.set(x,y,z).applyQuaternion(q).add(hub.pos).applyMatrix4(m).clone())
      }
    }
    return polygon(pts)
  }
}
function polygon(p){
  p.sort((a,b)=>a.x-b.x||a.z-b.z)
  const turn=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
  function half(points){
    const result=[]
    for(const c of points){
      while(result.length>1&&turn(result[result.length-2],result[result.length-1],c)<=0)result.pop()
      result.push(c)
    }
    result.pop()
    return result
  }
  return half(p).concat(half(p.reverse()))
}
// Largest separating interval on any edge normal of either convex hull.
// A positive value is a conservative lower bound on Euclidean separation.
function separation(a,b){
  let clearance=-Infinity
  for(const [p,q] of [[a,b],[b,a]]){
    let last=p[p.length-1]
    for(const v of p){
      const x=v.z-last.z,z=last.x-v.x
      const d=Math.hypot(x,z)
      if(d>1e-8){
        let gap=Infinity
        for(const w of q)gap=Math.min(gap,(w.x-last.x)*x+(w.z-last.z)*z)
        clearance=Math.max(clearance,gap/d)
      }
      last=v
    }
  }
  return clearance
}

export async function makeGauge(){
  const white=await envelope('kaido'),red=await envelope('tsuru')
  return (c,r)=>separation(white(c),red(r))
}

export async function measure(take,gauge){
  let smallest=Infinity,when=0,wasAhead=false,pass=null
  for(let k=0;k<=Math.floor((take.duration-take.zero)*240);k++){
    const t=k/240
    const {car:c,rival:r}=take.sample(t)
    if(c.impact||r.impact)throw Error('Wall contact at '+t)
    const ahead=c.s>=r.s
    if(ahead&&!wasAhead)pass={time:t,station:c.s,angle:c.slip*180/Math.PI}
    if(!ahead&&wasAhead)throw Error('The red car retakes the lead at '+t)
    wasAhead=ahead
    if(Math.abs(c.s-r.s)>7)continue
    const gap=gauge(c,r)
    if(gap<smallest){smallest=gap;when=t}
  }
  return {pass,smallest,when}
}
if(import.meta.main){
  const gauge=await makeGauge()
  for(const run of ['duel','sprint']){
    const result=await measure(performanceOf({run}),gauge)
    console.log(run,result)
    if(!(result.smallest>.085))throw Error('Insufficient clearance in '+run)
  }
}
