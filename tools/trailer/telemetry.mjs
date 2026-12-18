// The sound negative. Resample driving inputs at 120 Hz on the EDIT clock.
// Validate against each frame recorded by the browser, then derive the two
// distances, viewing angles and stereo positions for the virtual microphones.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {Vector3} from 'three'
import {course,performanceOf} from './performance.mjs'
import {timeOf} from './rig.mjs'
import {edit} from './timeline.mjs'
import {pointAt,clamp} from '../../src/sim/course.ts'

const base=new URL('../../.qa/trailer/',import.meta.url)
const read=key=>JSON.parse(readFileSync(new URL(key,base),'utf8'))
const micRate=120, pad=.6
const mix=(x,y,z)=>x+(y-x)*z
const vec=arr=>new Vector3(...arr)
const data={}
function map(q,f){
  const k=clamp(f,0,q.n)
  const rate=(f<0?q.speedMap?.[0][1]:q.speedMap?.at(-1)[1])??q.speed??1
  return timeOf(q,k)+(f-k)/24*rate
}
for(const q of edit){
  if(q.type!=='plate'||q.unseen)continue
  const p=performanceOf(q)
  const {records:frames}=read('master/'+q.id+'/shot.json')
  if(frames.length!==q.n)throw Error(q.id+' missing frames')
  for(const [i,v] of frames.entries()){
    const {car:c,rival:r}=p.sample(timeOf(q,i+.5))
    if(Math.abs(c.rpm-v.rpm)>.1||Math.abs(c.s-v.s)>.001||c.gear!==v.gear||
        Math.abs((r?.s||0)-(v.s2||0))>.001)throw Error('Stale picture or simulation '+q.id+' '+i)
  }
  const M=q.samples??12
  // Records contain the camera pose on the *last* shutter ray.
  const offset=.5+.5*(1-1/M)*(q.shutter??172)/360
  const angles=(f,key)=>{
    const idx=key==='axis'?clamp(f-offset,0,q.n-1):f-offset
    const i=clamp(Math.floor(idx),0,q.n-2)
    return vec(frames[i][key].map((x,j)=>mix(x,frames[i+1][key][j],idx-i)))
  }
  const first={time:[],source:[],cars:[]}
  const up=vec(q.up??[0,1,0]).normalize()
  for(let i=-Math.round(pad*micRate);i<=q.n*5+Math.round(pad*micRate);i++){
    const f=i/5,dt=map(q,f)
    const {car:c,power:v,rival:r,rpower:w}=p.sample(dt)
    const eye=angles(f,'eye'),axis=angles(f,'axis').normalize()
    const right=new Vector3().crossVectors(axis,up).normalize()
    first.time.push(i/micRate)
    first.source.push(p.zero+dt)
    for(const [j,[car,motor]] of [[c,v],[r,w]].entries()){
      if(!car)continue
      const six=(q.model!=='tsuru')!==!!j
      const a=first.cars[j]??={six}
      const here=course.sample(car.s),angle=here.heading+car.yaw
      const {x,y,z}=pointAt(here,car.lateral,.57)
      const forward=new Vector3(Math.sin(angle),here.grade,-Math.cos(angle)).normalize()
      const dir=new Vector3(x,y,z).sub(eye)
      const dist=dir.length(),pan=right.dot(dir)/Math.max(dist,1)
      const values={road:car.s,rpm:car.rpm,gear:car.gear,speed:Math.hypot(car.side,car.forward),
        slip:car.slip,skid:car.skid,throttle:motor.throttle,boost:motor.boost,
        spin:motor.wheelSpin,brake:motor.braking,limiter:+motor.limiter,shift:motor.shifting?motor.shiftDirection:0,
        dist,front:-dir.dot(forward)/Math.max(dist,1),pan}
      for(const [k,v] of Object.entries(values)){
        if(!Number.isFinite(v))throw Error(q.id+' '+k)
        ;(a[k]??=[]).push(+v.toFixed(6))
      }
    }
  }
  first.lamp=frames.map(f=>f.lift)
  data[q.id]=first
}
mkdirSync(new URL('mix/',base),{recursive:true})
writeFileSync(new URL('mix/telemetry.json',base),JSON.stringify(data))
console.log(Object.keys(data).length,'camera setups,',Object.values(data).reduce((n,d)=>n+d.cars.length,0),'vehicle tracks, verified against rendered pictures')
