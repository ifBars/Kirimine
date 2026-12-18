import {clamp,mix} from './course'
import type {Stage} from './stage'
import type {Vehicle} from './types'
import {readVehicleTelemetry,type VehicleTelemetry} from './vehicle'

type Frame={time:number;cut:boolean;car:Vehicle;brake:number;throttle:number;power:VehicleTelemetry;other?:Vehicle;otherBrake:number;otherThrottle:number}

const interpolate=(a:Vehicle,b:Vehicle,u:number):Vehicle=>{
  const yaw=b.yaw-a.yaw
  return {
    s:mix(a.s,b.s,u),lateral:mix(a.lateral,b.lateral,u),
    yaw:a.yaw+Math.atan2(Math.sin(yaw),Math.cos(yaw))*u,
    yawRate:mix(a.yawRate,b.yawRate,u),forward:mix(a.forward,b.forward,u),
    side:mix(a.side,b.side,u),steer:mix(a.steer,b.steer,u),
    slip:mix(a.slip,b.slip,u),rpm:mix(a.rpm,b.rpm,u),gear:u<.5?a.gear:b.gear,
    skid:mix(a.skid,b.skid,u),impact:mix(a.impact,b.impact,u),
    roll:mix(a.roll,b.roll,u),pitch:mix(a.pitch,b.pitch,u),
  }
}

/** Instant replay retains suspension, steering and both competitors. It never
 * steps physics or writes records. Recovery is an edit, not a high speed slide. */
export class Replay {
  private frames:Frame[]=[]
  private origin=0
  time=0
  rate=1
  playing=false
  get duration(){return (this.frames.at(-1)?.time??0)-this.origin}
  reset(){
    this.time=this.origin=0
    this.frames.length=0
    this.playing=false
    this.rate=1
  }
  record(stage:Stage,brake:number,cut=false){
    const t=stage.elapsed
    if(!cut&&this.frames.length&&t-this.frames.at(-1)!.time<1/30-1e-7&&!stage.run.finished)return
    if(this.frames.length>=30*60*15){
      // Bound memory on unusually long free drives. Drop a minute at a time.
      this.frames.splice(0,1800)
      this.origin=this.frames[0].time
    }
    const power=readVehicleTelemetry(stage.car)
    this.frames.push({time:t,cut,car:{...stage.car},brake,throttle:power.throttle,power,
      other:stage.other?{...stage.other}:undefined,otherBrake:stage.otherBrake,
      otherThrottle:stage.other?readVehicleTelemetry(stage.other).throttle:0})
  }
  start(){
    this.time=0
    this.playing=true
  }
  advance(dt:number){
    const previous=this.time
    if(this.playing)this.time=clamp(this.time+dt*this.rate,0,this.duration)
    if(this.time===this.duration)this.playing=false
    return this.at(this.time,previous)
  }
  at(time:number,previous?:number):Frame{
    if(!this.frames.length)throw new Error('Record a run before playing it back')
    const t=clamp(time,0,this.duration)+this.origin
    let lo=0,hi=this.frames.length-1
    while(lo+1<hi){
      const mid=(lo+hi)>>>1
      if(this.frames[mid].time<=t)lo=mid
      else hi=mid
    }
    const b=this.frames[hi]
    const index=t>=b.time?hi:lo
    const a=this.frames[index]
    // A recovery is instantaneous. At 2x or on a slow frame the playhead
    // can cross several recorded poses without landing exactly on the cut.
    let cut=a.cut
    if(previous!==undefined){
      cut=false
      for(let j=index;j>=0&&this.frames[j].time>previous+this.origin;j--){
        if(this.frames[j].cut){cut=true;break}
      }
    }
    if(a===b||b.cut||t<=a.time)return cut===a.cut?a:{...a,cut}
    const f=(t-a.time)/(b.time-a.time)
    return {time:t,cut,car:interpolate(a.car,b.car,f),brake:mix(a.brake,b.brake,f),power:f<.5?a.power:b.power,
      throttle:mix(a.throttle,b.throttle,f),otherThrottle:mix(a.otherThrottle,b.otherThrottle,f),
      other:a.other&&b.other?interpolate(a.other,b.other,f):undefined,otherBrake:mix(a.otherBrake,b.otherBrake,f)}
  }
}
