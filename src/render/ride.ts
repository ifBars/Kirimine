import {clamp,smooth,type Course} from '../sim/course'
import type {Vehicle} from '../sim/types'
import {VEHICLE_SPEC} from '../sim/vehicle'
import {repairedTravel} from './roadworks'

/** Both the road shader and the axle sampler use the same surveyed
 * positions. Oxide speed strips have 67 repetitions per 100 metres. */
export const stripeFrequency=.67
export function onStrips(course:Course,s:number){
  return course.bends.some(b=>b.radius<37&&s>b.start-39&&s<b.start-5)
}
export function axleTravel(course:Course,s:number,d:number,speed:number){
  if(speed<.2)return 0
  // Road displacement is indexed by distance along the pass. Both axles
  // traverse the same bumps in the right order, including in reverse.
  const wave=2.1*Math.sin(.4583*s+.17*d)+1.17*Math.sin(.833*s-.21*d)+.82*Math.sin(1.46*s+.37*d)
  const grain=(.47*Math.sin(2.071*s-.9*d)+.29*Math.cos(2.78*s+.03*d))*(1.-smooth(23,45,speed))
  const ribs=Math.abs(d)<3.48&&onStrips(course,s)?
    (1.-Math.cos(2*Math.PI*s*stripeFrequency))*.76*(1.-.62*smooth(21,42,speed)):0
  return .001*(wave+grain+ribs)*smooth(.2,14,speed)
}
export class Suspension{
  heave=0
  pitch=0
  roll=0
  sample(course:Course,c:Vehicle){
    const {frontAxle,wheelbase,track}=VEHICLE_SPEC
    const speed=Math.hypot(c.forward,c.side),along=Math.cos(c.yaw),side=Math.sin(c.yaw)
    const s=c.s+along*frontAxle,d=c.lateral+side*frontAxle
    const r=s-along*wheelbase,x=d-side*wheelbase
    const dx=along*track*.5,ds=side*track*.5
    const fl=repairedTravel(course,s+ds,d-dx),fr=repairedTravel(course,s-ds,d+dx)
    const rl=repairedTravel(course,r+ds,x-dx),rr=repairedTravel(course,r-ds,x+dx)
    const damping=1-.58*smooth(18,44,speed)
    const a=axleTravel(course,s,d,speed)+(fl+fr)*.5*damping
    const b=axleTravel(course,r,x,speed)+(rl+rr)*.5*damping
    this.roll=(fl+rl-fr-rr)*damping*.5/track
    this.pitch=(a-b)/wheelbase
    this.heave=a-frontAxle*this.pitch
  }
}

/** Closed-form response of a critically damped spring. Start a new camera
 * cut at equilibrium and leave the springs perfectly still during pauses. */
class Spring{
  x=0
  private velocity=0
  follow(goal:number,rate:number,dt:number,cut:boolean){
    if(cut){this.velocity=0;this.x=goal;return}
    if(dt<=0)return
    const y=this.x-goal,z=this.velocity+rate*y,k=Math.exp(-rate*dt)
    this.x=goal+(y+z*dt)*k
    this.velocity=(this.velocity-rate*z*dt)*k
  }
}

export class HeadMotion{
  private yaw=new Spring()
  private sway=new Spring()
  private lean=new Spring()
  private tilt=new Spring()
  x=0
  z=0
  roll=0
  yawOffset=0
  update(c:Vehicle,course:Course,motion:number,dt:number,cut:boolean){
    const pace=smooth(1,12,c.forward)
    const road=course.sample(c.s)
    const preview=course.sample(c.s+5+clamp(c.forward,0,34)*.36)
    const bend=preview.heading-road.heading
    const curve=Math.atan2(Math.sin(bend),Math.cos(bend))
    // Gaze follows the apex in grip, and follows the path through a slide
    // even while the car is pointing across it. Ignore the rack itself.
    const sliding=smooth(.045,.32,Math.abs(c.slip))
    const ahead=curve*(.31-.17*sliding)+c.slip*(.19+.43*sliding)
    this.yaw.follow(clamp(ahead,-.45,.45)*pace,10.8,dt,cut)
    this.sway.follow(clamp(.37*c.roll,-.024,.024),12.8,dt,cut)
    this.lean.follow(clamp(.79*c.pitch,-.032,.025),13.6,dt,cut)
    this.tilt.follow(clamp(.22*c.roll,-.014,.014),11.2,dt,cut)
    const k=clamp(motion/100)
    this.x=this.sway.x*k
    this.z=this.lean.x*k
    this.yawOffset=this.yaw.x*k
    this.roll=this.tilt.x*k
  }
}
