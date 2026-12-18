// The camera can be anywhere, but tyres and powertrain always run through the game.
// The 120 Hz performances are sampled at the time of each shutter ray.
import {Course,clamp,smooth} from '../../src/sim/course.ts'
import {Stage,step} from '../../src/sim/stage.ts'
import {createVehicle,readVehicleTelemetry,steeringLock,stepVehicle,VEHICLE_SPEC} from '../../src/sim/vehicle.ts'
import {drivingCue} from '../../src/sim/practice.ts'
import {Rival} from '../../src/sim/rival.ts'

const saved=new Map()
export const course=new Course()
const still={throttle:0,brake:0,steer:0,handbrake:true}
const gas={...still,handbrake:false,throttle:1}
// After the timing beam the Tsuru lifts first. Let both drivers settle
// onto the brakes before the portal, including the lights and engine load.
function coast(s,lift,pressure){
  if(s<=lift)return gas
  return {...gas,throttle:1-smooth(lift,lift+4,s),brake:pressure*smooth(lift+4,lift+10,s)}
}
// The Tsuru sets up wide for the left and starts to close the door on
// exit. Track that line with actual steering and pedals. No pose keyframes
// or changes to either car's physics while the two bodies are overlapping
// in the view of the camera.
function outside(s){
  return -1.45+3.577*smooth(2066,2118,s)-1.49*smooth(2164,2200,s)
}
function defend(r){
  const {s,forward:v}=r
  const d=s+v*.16,curve=course.sample(d).curvature
  const tangent=Math.atan((outside(s+.25)-outside(s-.25))*2)
  const base=curve/(1-curve*outside(d))+outside(d+1)-2*outside(d)+outside(d-1)
  const error=r.yaw+Math.atan2(r.side,v)-tangent
  const gain=2.86/v
  const k=base-gain*gain*(r.lateral-outside(s))-gain*1.76*error
  const wheel=Math.atan(VEHICLE_SPEC.wheelbase*k)+.0019*k*v*v+.061*(k*v-r.yawRate)
  const target=clamp(wheel/steeringLock(v),-1,1)
  const expo=.4*clamp((v-6)/28)
  const steer=expo<1e-5?target:Math.sign(target)*(Math.sqrt((1-expo)**2+4*expo*Math.abs(target))-(1-expo))/(2*expo)
  const entry=s<2097.8
  const speed=13.2+.17*Math.max(0,s-2166)
  const brake=entry?0:clamp((v-speed-.19)*.52,0,.692)
  const throttle=brake?0:entry?.134:clamp(.211+.72*(speed-v))
  return {steer,throttle,brake,handbrake:false,response:'road'}
}
// One rolling take from the rain gallery to the exit of the last hairpin.
// The Kaido brakes on the strips, flicks in and slips under the Tsuru.
function rollingDuel(){
  const r=createVehicle(2063.95,-1.45,22.25)
  const frames=[],c=createVehicle(2051.7,1.7,22.7)
  let flick=-1
  for(let k=0;k<=1200;k++){
    if(c.impact||r.impact)throw Error('Wall contact at '+k)
    frames.push({car:{...c},power:readVehicleTelemetry(c),rival:{...r},rpower:readVehicleTelemetry(r)})
    const brake=c.s>=2090.12&&c.s<2110.48?.77:0
    if(flick<0&&c.s>=2115.97)flick=k
    const steer=flick>=0&&c.s<2171.2?-1:0
    const throttle=brake?0:c.s<2090.12?.165:1
    stepVehicle(c,{throttle,brake,steer,handbrake:!!steer&&k<flick+20,response:'road'},course,step)
    stepVehicle(r,defend(r),course,step)
    if(c.s>2209)break
  }
  return frames
}
function drive(name){
  if(name==='duel')return rollingDuel()
  const track=new Stage(course), pace=new Rival(course,'pro')
  const reprise=name==='reprise'
  const slide=name.startsWith('slide'),hold=name.startsWith('hold')||reprise
  const number=reprise?0:Number(name.slice(slide?5:4))||0
  track.start(slide?'practice':'attack',number)
  track.phase='drive'
  if(hold)track.car=createVehicle(number, -1.52)
  const frames=[]
  let entry=0,exit=0
  const sprint=name==='sprint'||name==='miss'
  if(sprint){
    // Measured at the game's timing beam. Identical lanes and two different
    // approaches put the Kaido 0.08 s behind, then 0.08 s ahead, rounded
    // to the hundredths spoken on the radio.
    track.car=createVehicle(2798,-1.56,name==='sprint'?25.1748314:22.3300066)
    // Red claws back part of the gap on the straight but never draws level.
    track.other=name==='sprint'?createVehicle(2792,1.56,26.65251763):createVehicle(2806.3,1.56,19.6)
  }
  const road={sample:d=>course.sample(d),length:course.length+88}
  const launch=name==='launch'
  if(launch)track.other=createVehicle(0,1.6)
  for(let k=0;k<18000;k++){
    const c=track.car,r=track.other
    const snapshot={car:{...c},power:readVehicleTelemetry(c)}
    if(r){snapshot.rival={...r};snapshot.rpower=readVehicleTelemetry(r)}
    frames.push(snapshot)
    if(sprint||launch){
      if(c.s>=course.length+83||r.s>=course.length+83||(launch&&c.s>40))break
      const race=name==='sprint'
      stepVehicle(c,race?coast(c.s,course.length+27,.45):gas,road,step)
      stepVehicle(r,race?coast(r.s,course.length+17,.58):k<7&&launch?still:gas,road,step)
    }else if(hold){
      if(k>=8*120)break
      // The last word is the cue to lift off the foot brake. Let the real
      // hill hold, brake lamps and clutch bite lead into the moving shot.
      const t=k*step
      stepVehicle(c,reprise?{...gas,brake:.29*(1-smooth(5.125,5.217,t)),
        throttle:.7*smooth(5.256,5.672,t)}:still,road,step)
    }else if(slide){
      if(track.phase==='finish')break
      const turn=track.practice,cue=drivingCue(turn,c)
      if(!entry&&cue==='turn')entry=k+22
      if(!exit&&cue==='release')exit=k+22
      const steer=entry&&k>=entry&&(!exit||k<exit)?turn.direction:0
      track.update(step,{...gas,steer,handbrake:!!steer&&k<entry+20,response:'road'})
    }else{
      if(track.phase==='finish')break
      track.update(step,pace.controls(c,step))
    }
  }
  return frames
}
const sampler=(a,b,t)=>{
  const c={}
  for(const k of Object.keys(a))c[k]=typeof a[k]==='number'&&!['gear','shiftDirection'].includes(k)?a[k]+(b[k]-a[k])*t:a[k]
  return c
}
const at=(frames,t)=>{
  const f=clamp(t*120,0,frames.length-1),i=Math.floor(f),k=f-i
  const a=frames[i],b=frames[i+1]
  if(!b||k<.00001)return a
  return {car:sampler(a.car,b.car,k),power:sampler(a.power,b.power,k),
    ...(a.rival?{rival:sampler(a.rival,b.rival,k),rpower:sampler(a.rpower,b.rpower,k)}:{})}
}
export function performanceOf({run='pace',station,time,lead=0}){
  if(!saved.has(run))saved.set(run,drive(run))
  const frames=saved.get(run)
  const index=station==null?0:frames.findIndex(f=>f.car.s>=station)
  if(index===-1)throw Error('Station outside '+run+' '+station)
  const zero=index/120+(time??0)
  const sample=t=>{
    const shot=at(frames,zero+t)
    if(!lead)return shot
    const opponent=at(frames,zero+t+lead)
    return {...shot,rival:opponent.car,rpower:opponent.power}
  }
  return {frames,sample,zero,duration:(frames.length-1)/120}
}
