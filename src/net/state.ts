import {clamp} from '../sim/course'
import type {Track,Vehicle} from '../sim/types'
import {advanceOnRoad} from '../sim/vehicle'
import {interpolate} from '../sim/replay'

export const codePattern=/^[AK][A-Z2-9]{5}$/
export const carKeys=['s','lateral','yaw','yawRate','forward','side','steer','rpm','gear','slip','skid','impact','roll','pitch'] as const
const bounds=[4000,5,7,20,150,150,2,20000,10,7,1,1,2,2,1,1]
export function validPose(data:unknown):data is number[]{
  return Array.isArray(data)&&data.length===bounds.length&&data[0]>=0&&
    data.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=bounds[i]&&(i<14||v>=0))
}
export function encode(car:Vehicle,brake:number,gas:number){
  return [...carKeys.map(k=>Math.round(car[k]*10000)/10000),brake,gas]
}
export type Snapshot={car:Vehicle,brake:number,gas:number,time:number}
export function decode(values:number[],time:number):Snapshot{
  const car={} as Vehicle
  carKeys.forEach((k,i)=>car[k]=values[i])
  return {car,brake:values[14],gas:values[15],time}
}

// A short interpolation delay absorbs bursty Wi-Fi delivery. Keep the latest
// pose through packet gaps and jump across recoveries instead of sliding.
export class RemoteCar{
  private frames:Snapshot[]=[]
  push(sample:Snapshot){
    if(this.frames.length>=12)this.frames.shift()
    this.frames.push(sample)
  }
  sample(now:number){
    const t=now-90,q=this.frames
    while(q.length>1&&q[1].time<=t)q.shift()
    const a=q[0],b=q[1]
    if(!b||t<=a.time||Math.abs(b.car.lateral-a.car.lateral)>2||Math.abs(b.car.s-a.car.s)>12)return a
    const f=clamp((t-a.time)/(b.time-a.time))
    return {...a,time:t,car:interpolate(a.car,b.car,f)}
  }
  // Compensate for interpolation and estimated transit time. Only move
  // the displayed copy, never a buffered packet or either driver's clock.
  display(now:number,transit:number,track:Track){
    const pose=this.sample(now)
    if(!pose)return
    const car={...pose.car}
    const road=track.sample(car.s)
    const delay=clamp((now-pose.time+transit)*.001,0,.15)
    if(car.impact<.25)advanceOnRoad(car,road,delay)
    car.s=clamp(car.s,0,track.length)
    const edge=Math.max(road.halfWidth-.9,Math.abs(pose.car.lateral))
    car.lateral=clamp(car.lateral,-edge,edge)
    return {...pose,car}
  }
}
