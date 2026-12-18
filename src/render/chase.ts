import {clamp,smooth,type Course,type Station} from '../sim/course'
import type {Vehicle} from '../sim/types'
import type {Vector3} from 'three'
import {headroom} from './camera'

/** Degrees, percent of speed widening and centimetres relative to the
 * calibrated driving position. Seat offsets only affect the cockpit. */
export const defaultFraming={lensOffset:0,speedZoom:100,seatHeight:0,seatForward:0,headMotion:80}
export type Framing=typeof defaultFraming
export function framing(source?:Partial<Framing>):Framing {
  const read=(key:keyof Framing,lo:number,hi:number,step=1)=>{
    const v=source?.[key]
    return typeof v==='number'&&Number.isFinite(v)?clamp(Math.round(v/step)*step,lo,hi):defaultFraming[key]
  }
  return {
    lensOffset:read('lensOffset',-8,12),speedZoom:read('speedZoom',0,125,5),
    seatHeight:read('seatHeight',-3,3),seatForward:read('seatForward',0,8),
    headMotion:read('headMotion',0,100,5),
  }
}

const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const approach=(value:number,goal:number,rate:number,dt:number)=>goal+(value-goal)*Math.exp(-rate*dt)

/** Most of the useful spread is between a hairpin and a fast sweeper.
 * Keep some headroom for straights. The input is ground speed, in m/s. */
export function speedPerspective(speed:number){
  return .28*smooth(1.5,17,speed)+.52*smooth(7,31,speed)+.20*smooth(20,49,speed)
}

/** Shutter time in units of the previous frame interval. Preserve the
 * same roadside streak length at 60 and 144 Hz, including in a slide. */
export function roadShutter(car:Vehicle,dt:number){
  const speed=Math.hypot(car.forward,car.side)
  return smooth(3,16,speed)*(.007+.006*speedPerspective(speed))/Math.max(1/180,dt)
}

/** Smoothly protect both road edges. The camera can move almost a metre
 * through the transition before the guardrail actually constrains it. */
export function roadLimit(x:number){
  const a=Math.abs(x)
  return a<3.01?x:Math.sign(x)*(3.76-.75*Math.exp(-(a-3.01)/.75))
}

/** A camera follows the path of the tyres while the body rotates within the
 * frame. Keep its pivot relative to the car. Filtering the world-space target
 * would move the framing as soon as the driver touched the brakes. */
export class Chase {
  private yaw=0
  private rate=0
  private speed=0
  private aim=0
  private reverse=0
  place(eye:Vector3,look:Vector3,pivot:Vector3,car:Vehicle,course:Course,p:Station,
        wide:boolean,dt:number,reset:boolean,frame=defaultFraming){
    const speed=Math.hypot(car.forward,car.side)
    const travelling=smooth(1.1,7.6,car.forward)
    const path=p.heading+car.yaw+clamp(car.slip,-1.18,1.18)*.835*travelling
    const preview=course.sample(car.s+6+Math.min(speed,34)*.285)
    const apex=clamp(wrap(preview.heading-p.heading),-.51,.51)*travelling
    const target=path+apex*.11
    const backing=smooth(-.12,-1.4,car.forward)
    if(reset){
      this.yaw=target
      this.rate=0
      this.speed=speed
      this.aim=apex
      this.reverse=backing
    }else{
      // Analytic critically damped angular spring, with bounded error on
      // impacts and a shortest-path delta through the ±pi seam.
      const dtSafe=clamp(dt,0,.1),w=wide?11.8:13.2
      const error=clamp(wrap(this.yaw-target),-.54,.54)
      const along=this.rate+w*error
      const decay=Math.exp(-w*dtSafe)
      this.yaw+=(error+along*dtSafe)*decay-error
      this.rate=(this.rate-w*along*dtSafe)*decay
      this.speed=approach(this.speed,speed,4.3,dtSafe)
      this.aim=approach(this.aim,apex,7.7,dtSafe)
      this.reverse=approach(this.reverse,backing,6.6,dtSafe)
    }
    const sin=Math.sin(this.yaw),cos=Math.cos(this.yaw)
    const rush=speedPerspective(this.speed)*frame.speedZoom/100
    // Move towards the road as the lens opens up. Close road texture
    // crosses the periphery sooner while the car keeps its screen size.
    const dist=wide?8.7-1.49*rush:6.16-1.18*rush
    const height=wide?3.41-1.03*rush:2.04-.65*rush
    const along=dist*Math.cos(this.yaw-p.heading)
    const behind=course.sample(car.s-along)
    eye.set(pivot.x-sin*dist,pivot.y+height-along*p.grade,pivot.z+cos*dist)
    const offset=(eye.x-behind.x)*behind.cos+(eye.z-behind.z)*behind.sin
    const correction=roadLimit(offset)-offset
    eye.x+=correction*behind.cos
    eye.z+=correction*behind.sin
    // Lead the line into the corner. Lateral corrections bleed into the
    // look target so the car never wanders off screen against a wall.
    const lead=1.43*this.aim
    look.set(pivot.x+sin*6.7+cos*lead-correction*.72*behind.cos,
             pivot.y+.89+6.7*p.grade,
             pivot.z-cos*6.7+sin*lead-correction*.72*behind.sin)
    // Looking across the pass, a lateral clamp can put the lens right
    // on the boot. Convert lost camera distance into a higher viewpoint
    // and keep both bumpers in view through a three-point turn.
    const room=Math.hypot(eye.x-pivot.x,eye.z-pivot.z)
    const sideways=smooth(.23,.94,Math.abs(Math.sin(this.yaw-p.heading)))
    const slow=1-smooth(5,11,this.speed)
    const park=Math.max(slow*Math.max(sideways,this.reverse*.78),smooth(.91,.51,room/dist))
    const lift=Math.max(0,dist-room)
    const roof=behind.y+behind.bank*roadLimit(offset)+headroom(behind.s)
    eye.y=Math.min(roof,eye.y+park*(.93+.71*lift))
    // Aim slightly behind the roof when looking down at the car. Its
    // nearer bumper otherwise fills more of the frame than the nose.
    const aim=.068-.264*smooth(6.4,2.65,room)
    look.x+=(pivot.x+(pivot.x-eye.x)*aim-look.x)*park
    look.z+=(pivot.z+(pivot.z-eye.z)*aim-look.z)*park
    look.y+=(pivot.y+.49-look.y)*park
    // At a low ceiling (avalanche gallery, gantries) the room above the
    // car runs out first. Widen only enough to keep both bumpers in shot.
    const distance=Math.hypot(room,eye.y-pivot.y-.64)
    const clear=Math.atan2(2.93,distance)*360/Math.PI
    return Math.max(clear*park,(wide?58:50)+(wide?16:20)*rush+7*park+frame.lensOffset)
  }
}
