import {Vector2} from 'three'
import {smooth,pointAt,type Station} from '../sim/course'
import type {Vehicle} from '../sim/types'
import {byGallery,excluded,wallHeight,type Ground} from './ground'
import {shoulder} from './understory'
import {windAt} from './wind'

export interface LeafSeed {s:number;d:number;size:number;angle:number;color:number}
export interface Leaf extends LeafSeed {
  y:number
  along:number
  across:number
  vertical:number
  phase:number
  spin:number
  roll:number
  pitch:number
  air:boolean
  rest:number
  resistance:number
  count:number
  terrain:number
}
export const createLeaf=(v:LeafSeed,height:number,rng:()=>number):Leaf=>({
  ...v,y:height,terrain:height,along:0,across:0,vertical:0,spin:0,roll:0,pitch:0,air:false,
  phase:rng()*Math.PI*2,rest:100,resistance:.15+.79*rng(),count:0,
})

/** Velocity components along and across the road. In a drift the wake
 * follows the actual travel direction, while the release point follows
 * the rotating body, just aft of the rear axle. */
export type Wake={s:number;d:number;along:number;across:number;speed:number;slip:number;wet:number;radius:number}
export function wakeOf(car:Vehicle,wet:number):Wake|null{
  const speed=Math.hypot(car.forward,car.side)
  if(speed<2.05)return null
  const cos=Math.cos(car.yaw),sin=Math.sin(car.yaw)
  const sign=car.forward>=0?1:-1
  return {s:car.s-1.56*cos*sign,d:car.lateral-1.56*sin*sign,
    along:(car.forward*cos-car.side*sin)/speed,across:(car.forward*sin+car.side*cos)/speed,
    speed,slip:Math.abs(car.slip),wet,radius:1.31+1.46*smooth(4,29,speed)+Math.min(.48,Math.abs(car.slip)*.7)}
}

export function stir(leaf:Leaf,wake:Wake){
  if(leaf.air||leaf.rest<.62)return false
  const x=leaf.d-wake.d,z=leaf.s-wake.s
  if(Math.abs(z)>5||Math.abs(x)>wake.radius+1.7)return false
  const along=z*wake.along+x*wake.across,across=x*wake.along-z*wake.across
  const side=Math.abs(across)
  // The outer bow wave precedes the front wing. Leaves between the
  // wheels stay down until the low-pressure region behind the tail.
  const bow=smooth(.93,1.53,side)*smooth(5,21,wake.speed)
  if(along>.26+3.75*bow||along< -3.6||side>wake.radius)return false
  const speed=smooth(2,33,wake.speed),edge=1-smooth(.75,wake.radius,side)
  const wakeCore=(.67+.33*smooth(.08,.77,side))*(1-smooth(1.15,3.6,-along))
  const wind=speed**.66*edge*wakeCore
  const threshold=.068+leaf.resistance*.39+wake.wet*(.35+leaf.resistance*.31)
  if(wind<threshold)return false
  const roll=Math.sin(leaf.phase*3.7)
  const impulse=(.31+wind*1.87)*(.69+.52*leaf.resistance)*(1-.62*wake.wet)
  const sideways=Math.sign(across+.001)*impulse*(.76+.36*roll+.55*bow)
  const pull=impulse*(1.41+.54*Math.cos(leaf.phase)+.42*speed)
  leaf.along=pull*wake.along-sideways*wake.across
  leaf.across=pull*wake.across+sideways*wake.along
  leaf.vertical=impulse*(1.38+.49*roll+.58*speed+.34*wake.slip)
  leaf.spin=impulse*(4.12+3.64*roll)*Math.sign(across+.001)
  leaf.air=true
  leaf.count++
  leaf.rest=0
  return true
}

const air=new Vector2()
const shoulderHeight=(p:Station,d:number)=>p.y+p.bank*d
export function floorUnder(ground:Ground,p:Station,d:number){
  const w=Math.abs(d),level=shoulderHeight(p,d)
  if(w<=4.09)return level
  if(w<4.36)return level-.044
  if(w<4.65)return level-.018
  const side=Math.sign(d),wall=wallHeight(p,side)
  if(wall>.25&&w>=4.65&&w<=4.84+wall*.31)return level+wall+.126
  return shoulder(ground,p,d)
}

/** Small, lightly cupped bodies have far more drag falling broadside than
 * edge-on. Bank into each flutter, tumble on a strong impulse and settle
 * flat when the last bounce loses its energy. */
export function advect(leaf:Leaf,ground:Ground,t:number,dt:number,wet:number,rain:number){
  const l=leaf
  if(!l.air){l.rest+=dt;return}
  const before=ground.course.sample(l.s),pos=pointAt(before,l.d)
  windAt(pos.x,pos.z,t,rain,air)
  const gust=(.14+.86*smooth(0,1.48,l.y-l.terrain))*shelter(l.s)
  const turn=l.phase+t*(3.86+.81*l.resistance)
  const edge=Math.cos(turn+.41*Math.sin(turn*1.77))
  const curl=Math.sin(turn*.83+l.phase)
  const airAlong=(air.x*before.sin-air.y*before.cos+.55*curl)*gust
  const airAcross=(air.x*before.cos+air.y*before.sin+.84*edge)*gust
  const couple=1-Math.exp(-dt*(l.vertical>0?1.4:2.45))
  l.along+=(airAlong-l.along)*couple
  l.across+=(airAcross-l.across)*couple
  const sink=(.64+.48*l.resistance+.34*edge*edge)*(1+.82*wet)
  if(l.vertical>0)l.vertical-=dt*(9.8+.78*l.vertical*l.vertical)
  else l.vertical+=(-sink-l.vertical)*(1-Math.exp(-8*dt))
  l.s+=dt*l.along/Math.max(.4,1-l.d*before.curvature)
  const p=ground.course.sample(l.s)
  const old=l.d
  l.d+=dt*l.across
  l.y+=dt*l.vertical
  // A skitter against the guard rail or wall falls back into the gutter.
  // A leaf above its top can continue over the outside of the pass.
  const side=Math.sign(l.d)
  if(Math.abs(l.d)>3.99||Math.abs(old)>3.99){
    const wall=wallHeight(p,side)
    const lip=wall>.25?4.57:4.22
    const top=p.y+p.bank*side*lip+(wall>.25?wall+.15:.87)
    if(l.y<top&&(Math.abs(old)-lip)*(Math.abs(l.d)-lip)<0){
      l.d=old
      l.across*=-.21
    }
    if(Math.abs(l.d)>4.33&&excluded(p.s,side)){l.rest=1000;l.air=false;return}
  }
  if(byGallery(l.s,.4)&&l.y>p.y+3.63){l.rest=1000;l.air=false;return}
  l.terrain=floorUnder(ground,p,l.d)
  const height=Math.max(0,l.y-l.terrain)
  const weight=smooth(.002,.134,height)
  l.spin*=Math.exp(-dt*1.58)
  l.angle+=dt*(l.spin+(edge+1.04)*(.35+l.resistance)*weight)
  const pitch=.77*curl+.14*Math.sin(t*7.5+l.phase)+l.spin*.043
  const bank=.58*edge+.23*Math.sin(turn*1.21)+l.spin*.11
  l.pitch+=(pitch*weight-l.pitch)*(1-Math.exp(-dt*13))
  l.roll+=(bank*weight-l.roll)*(1-Math.exp(-dt*13))
  if(l.y>l.terrain)return
  l.y=l.terrain
  if(l.vertical<-.73&&l.rest===0&&wet<.6){
    l.vertical=-l.vertical*(.31+.22*l.resistance)
    l.along*=.48;l.across*=.48;l.rest=.01
  }else{
    l.air=false
    l.rest=0
    l.spin=l.along=l.across=l.vertical=l.roll=l.pitch=0
  }
}

const shelter=(s:number)=>byGallery(s)?0:1
