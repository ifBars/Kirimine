import {Vector3,type PerspectiveCamera} from 'three'
import {clamp,mix,pointAt,smooth,type Course} from '../sim/course'

// Distance-indexed dolly moves for a replay. Avoid cutting across any of
// the four hairpins. Enter from the braking zone and hold through the exit.
// [cut, forward travel at start/end, lane at start/end, height at start/end]
const rolls=[
  [0,5.38,6.56,3.52,1.61,.56,1.1],
  [105,-7.63,-5.91,-2.95,1.76,1.94,.86],
  [203,6.82,5.28,-.43,-3.42,1.27,.46],
  [302,-5.39,-6.47,3.47,2.53,.68,1.54],
  [382,7.4,5.52,-2.99,1.55,1.19,.61],
  [456,5.29,6.38,-2.78,-3.66,.63,1.1],
  [617,-5.83,-8.45,2.92,-2.28,.52,2.13],
  [756,6.58,5.43,1.25,3.48,1.43,.61],
  [857,-6.15,-5.72,-2.7,-3.54,.93,.58],
  [972,5.96,7.12,3.51,-1.61,.65,1.17],
  [1079,5.81,5.2,2.48,3.55,1.26,.63],
  [1216,-5.47,-7.09,-2.49,-3.62,.58,1.72],
  [1322,6.2,5.21,-1.93,3.21,1.73,.6],
  [1436,-7.17,-5.22,-2.81,-3.37,2.6,.85],
  [1524,6.62,5.44,1.23,3.43,1.41,.62],
  [1587,-5.41,-6.33,3.42,2.88,.56,1.5],
  [1756,5.31,6.42,-2.3,3.32,.63,1.11],
  [1854,-6.51,-5.5,-2.63,-3.5,2.21,.68],
  [1953,6.57,5.84,-1.58,3.48,1.44,.51],
  [2040,5.75,6.24,2.58,3.33,.46,1.09],
  [2198,-5.92,-7.63,-2.65,-3.33,.66,1.93],
  [2297,5.64,5.97,3.41,1.41,1.38,.49],
  [2404,-6.55,-5.55,2.93,-1.11,1.55,.77],
  [2512,6.7,5.65,-2.48,-3.52,.94,.59],
  [2602,-6.18,-5.31,3.43,2.15,2.21,.52],
  [2711,5.53,7.34,2.94,-1.24,.64,1.16],
  [2810,-5.19,-8.5,3.31,-.59,.67,2.16],
] as const

export function trackingPoint(road:Course,s:number){
  let i=0
  while(i+1<rolls.length&&s>=rolls[i+1][0])i++
  const [start,a,b,c,d,e,f]=rolls[i]
  const t=smooth(start,rolls[i+1]?.[0]??road.length,s)
  const pos=road.sample(s+mix(a,b,t))
  const lateral=mix(c,d,t)
  const height=mix(e,f,t)
  return {cut:i,position:pointAt(pos,lateral,height),lateral,height,heading:pos.heading,offset:mix(a,b,t)}
}

type Subject={root:{position:Vector3},side:Vector3,forward:Vector3,normal:Vector3}

/** A wide, stable frame for rolling shots. Solve the two extremal viewing
 * rays on each axis around the actual car, then centre the projected bounds.
 * This keeps the splitters in frame even as the car yaws into a slide. */
export class TrackingCamera{
  private target=new Vector3()
  private right=new Vector3()
  private up=new Vector3()
  private head=new Vector3()
  private corner=new Vector3()
  private offset=new Vector3()
  place(camera:PerspectiveCamera,subject:Subject,road:Course,s:number){
    const spot=trackingPoint(road,s)
    const {position}=spot
    const eye=camera.position.set(position.x,position.y,position.z)
    const center=this.target.copy(subject.root.position).addScaledVector(subject.normal,.675)
    const up=camera.up.set(0,1,0).lerp(subject.normal,.16).normalize()
    const aim=this.offset.copy(center).sub(eye)
    const length=aim.length()
    let field=.1
    for(let j=0;j<2;j++){
      const dir=this.head.copy(aim).normalize()
      const x=this.right.crossVectors(dir,up).normalize()
      const y=this.up.crossVectors(x,dir)
      let left=1e3,right=-1e3,bottom=1e3,top=-1e3
      for(let i=0;i<8;i++){
        const c=this.corner.copy(center).sub(eye)
          .addScaledVector(subject.side,i&1?.994:-.994)
          .addScaledVector(subject.forward,i&2?2.36:-2.36)
          .addScaledVector(subject.normal,i&4?.705:-.681)
        const z=Math.max(.2,c.dot(dir)),a=c.dot(x)/z,b=c.dot(y)/z
        left=Math.min(left,a);right=Math.max(right,a)
        top=Math.max(top,b);bottom=Math.min(bottom,b)
      }
      if(!j)aim.addScaledVector(x,length*.495*(left+right)).addScaledVector(y,length*.42*(top+bottom))
      else{
        const width=Math.max(-left,right)/camera.aspect
        field=Math.max(width/.849,Math.max(-bottom,top)/.805,1.31/length,2.54/(length*camera.aspect))
      }
    }
    camera.lookAt(aim.add(eye))
    camera.fov=clamp(Math.atan(field)*360/Math.PI,12,124)
    camera.updateProjectionMatrix()
    return spot.cut
  }
}
