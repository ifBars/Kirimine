import type { Course } from './course'
import type { Vehicle } from './types'

// Standing starts on the actual pass. Distances mark the grid and the
// two suggested input changes. Nothing here steers, brakes or adds power.
// Begin with the widest radius, then work up to the long 176° bend.
const sections = [
  { bend:18, approach:18, turn:6, release:27, lane:0 },
  { bend:12, approach:16, turn:5, release:24, lane:0 },
  { bend:23, approach:16, turn:4, release:21, lane:-1 },
  { bend:5,  approach:10, turn:6.5, release:20, lane:.3 },
]
export const hairpins=sections.length
const valleySections=[0,1,6,4].map(bend=>({bend,approach:35,turn:0,release:9,lane:0}))

export function practiceTurn(course:Course,index:number) {
  const number=((index%hairpins)+hairpins)%hairpins
  const plan=(course.id==='aoba'?valleySections:sections)[number]
  const {start,end,angle}=course.bends[plan.bend]
  const direction=Math.sign(angle)
  const grid=start-plan.approach
  const finish=end+13
  return {
    number,direction,angle:Math.round(Math.abs(angle)*180/Math.PI),grid,finish,
    length:finish-grid,lane:plan.lane*direction,
    entry:start+plan.turn,release:end-plan.release,
    driftTime:0,entrySpeed:0,exitSpeed:0,touches:0,
  }
}
export type Practice=ReturnType<typeof practiceTurn>

export function observePractice(turn:Practice,car:Vehicle,drifting:boolean,dt:number,wasTouching:boolean){
  const speed=Math.hypot(car.forward,car.side)*3.6
  if(!turn.entrySpeed&&car.s>=turn.entry)turn.entrySpeed=speed
  if(drifting)turn.driftTime+=dt
  if(car.impact>.05&&!wasTouching)turn.touches++
  turn.exitSpeed=speed
}

export type Cue='approach'|'turn'|'hold'|'release'|'exit'
export function drivingCue(turn:Practice,c:Vehicle):Cue{
  // Lead the marks by a short reaction interval. Timing is based on
  // speed along the road so the instruction holds during a slide.
  const speed=Math.max(0,c.forward*Math.cos(c.yaw)-c.side*Math.sin(c.yaw))
  const position=c.s+.18*speed
  if(position<turn.entry)return 'approach'
  if(position<turn.entry+10&&Math.abs(c.slip)<.18)return 'turn'
  if(position<turn.release)return 'hold'
  if(position<turn.release+16||Math.abs(c.slip)>.12)return 'release'
  return 'exit'
}
