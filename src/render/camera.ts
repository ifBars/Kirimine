import type {Vector3} from 'three'
import {clamp, smooth} from '../sim/course'
import {byGallery, type Ground} from './ground'

/** The narrowest clear envelope is the front of the W-beam, a little
 * inside the wall even where the wall has no rail. At the start there's
 * a continuous paved turnout behind the tea house. Ease into it so rotating
 * the camera across the end of the platform doesn't cause a jump. */
export function eyeLimit(s:number,side:number) {
  const width=4.04
  if(side>0||s< -13||s>26)return width
  return width+2.93*smooth(-13,-7,s)*(1-smooth(18,26,s))
}

export function headroom(s:number){
  const guide=Math.min(Math.abs(s-305),Math.abs(s-2517))
  const gallery=Math.abs(s-2082)-24
  return 3.8+1.82*smooth(1.9,6.9,Math.min(guide,gallery))
}

/** Project the sight line into the curved and banked road. Pull the lens
 * in before the first crossing, then lift it to retain the silhouette of
 * the car even when its doors are right against a guardrail. The ratio
 * allows adjusting lens angle to retain the original framing. */
export function constrainOrbit(ground:Ground,eye:Vector3,target:Vector3){
  const dx=eye.x-target.x,dy=eye.y-target.y,dz=eye.z-target.z
  const requested=Math.hypot(dx,dy,dz)
  const span=Math.hypot(dx,dz)
  const n=Math.max(1,Math.ceil(span/.32))
  let end=1,prev=0,roof=Infinity
  function clear(t:number){
    const station=ground.project(target.x+dx*t,target.z+dz*t)
    if(!station)return false
    const {p,across,side}=station
    const floor=p.y+p.bank*across
    if(byGallery(p.s,.76))roof=Math.min(roof,floor+3.88)
    return Math.abs(across)<=eyeLimit(p.s,side)
  }
  for(let i=1;i<=n;i++){
    end=i/n
    if(!clear(end)){
      for(let j=0;j<9;j++){
        const t=(prev+end)*.5
        if(clear(t))prev=t
        else end=t
      }
      end=prev
      break
    }
    prev=end
  }
  eye.x=target.x+end*dx
  eye.z=target.z+end*dz
  const short=span*(1-end)
  const p=ground.project(eye.x,eye.z)!
  const floor=p.p.y+p.p.bank*p.across
  // Smoothly turn travel rejected by the verge into elevation. Only the
  // final 30 cm of the permitted height starts to flatten at the ceiling.
  const base=Math.max(floor+.28,ground.height(eye.x,eye.z)+.28,eye.y)
  const want=base+Math.hypot(.78,.80*short)-.78
  const limit=Math.min(roof,floor+headroom(p.p.s))
  eye.y=want<limit-.3?want:limit-.3*Math.exp(-(want-limit+.3)/.3)
  return clamp(eye.distanceTo(target)/Math.max(.01,requested),.33,1)
}

/** Choose the unobstructed rear quarter for the first photo. The player
 * can still orbit all the way around the body by dragging. */
export function photoSide(ground:Ground,center:Vector3,side:Vector3,forward:Vector3){
  function free(sign:number){
    const a=ground.project(center.x+side.x*4.45*sign-forward.x*4.48,
                           center.z+side.z*4.45*sign-forward.z*4.48)
    return a?eyeLimit(a.p.s,a.side)-Math.abs(a.across):-10
  }
  const left=free(-1),right=free(1)
  return left>=0||left>right?-1:1
}
