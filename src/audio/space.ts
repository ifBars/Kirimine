import {clamp,smooth,pointAt,type Course} from '../sim/course'
import {wallHeight,byGallery,galleryLo,galleryHi} from '../render/ground'
import {trackingPoint} from '../render/tracking'
import type {Vehicle} from '../sim/types'

export interface Listen {
  rain:number
  six:boolean
  cockpit:boolean
  engineHeight:number
  distance:number
  pan:number
  doppler:number
  left:number
  right:number
  gallery:number
  rivalGain:number
  rivalPan:number
  rivalDoppler:number
  other?:Vehicle|null
  otherThrottle:number
  pace:number
}

export const standard:Listen={
  rain:0,
  six:true,cockpit:false,engineHeight:0,distance:1,pan:0,doppler:1,
  left:0,right:0,gallery:0,rivalGain:0,rivalPan:0,rivalDoppler:1,
  otherThrottle:0,pace:1,
}

export function listen(course:Course,c:Vehicle,six:boolean,view:string,other:Vehicle|null,otherThrottle:number,pace=1,rain=0):Listen{
  const p=course.sample(c.s)
  const at=pointAt(p,c.lateral)
  const a={...standard,six,other,otherThrottle,pace}
  const gallery=byGallery(c.s,8)?smooth(-6,3,Math.min(c.s-galleryLo,galleryHi-c.s)):0
  const wall=(sign:number)=>smooth(.07,2.17,wallHeight(p,sign))*(1-.11*sign*-c.lateral)
  a.left=wall(-1)
  a.right=wall(1)
  a.gallery=gallery
  a.rain=rain*(1-.98*gallery)
  a.cockpit=view==='driver'
  a.engineHeight=view==='hood'?1:view==='nose'?.64:view==='wide'?-.48:0
  const velocity=(vehicle:Vehicle)=>vehicle.forward*Math.cos(vehicle.yaw)-vehicle.side*Math.sin(vehicle.yaw)
  let x=at.x,z=at.z,listenerV=velocity(c)
  if(view==='trackside'){
    const cut=Math.floor(c.s/36)
    const st=course.sample(cut*36+25.92)
    const sign=Math.abs(st.curvature)>.003?-Math.sign(st.curvature):cut%2?1:-1
    const pos=pointAt(st,sign*4.05)
    x=pos.x;z=pos.z;listenerV=0
    const ds=(at.x-x)*p.sin-(at.z-z)*p.cos
    const r=Math.hypot(x-at.x,z-at.z,2)
    a.pan=.58*sign*ds/r
    a.distance=clamp(6/r,.11,1.04)
    a.doppler=clamp(343/(343+velocity(c)*ds/r),.8,1.22)
  }
  let listenAngle=p.heading+c.yaw
  if(view==='tracking'){
    const spot=trackingPoint(course,c.s)
    x=spot.position.x;z=spot.position.z
    listenAngle=Math.atan2(at.x-x,z-at.z)
    // A rolling microphone stays with the car. In front of it the intake
    // is more exposed. Behind it the tailpipe dominates the same Earshot mix.
    a.distance=clamp(5.68/Math.hypot(x-at.x,z-at.z,1.2),.53,1.01)
    a.engineHeight=spot.offset>0?.63:-.33
  }else if(view==='trackside')listenAngle=Math.atan2(at.x-x,z-at.z)
  if(other&&Math.abs(other.s-c.s)<96){
    const q=course.sample(other.s)
    const to=pointAt(q,other.lateral)
    const dx=to.x-x,dz=to.z-z
    const d=Math.hypot(dx,dz,to.y-at.y,2)
    const right=(dx*Math.cos(listenAngle)+dz*Math.sin(listenAngle))/d
    const radial=(velocity(other)*(dx*q.sin-dz*q.cos)-listenerV*(dx*p.sin-dz*p.cos))/d
    a.rivalPan=clamp(right*.94,-.92,.92)
    a.rivalGain=.53*(1-smooth(36,93,d))/Math.sqrt(1+(d/6.2)**2)
    a.rivalDoppler=clamp(343/(343+radial),.8,1.24)
  }
  return a
}

/** Directional early reflections on open bends and a short diffuse tail
 * inside the covered rockfall gallery. The dry cabin path has its own
 * high-frequency loss. All input signals come from the Earshot bank. */
export class RoadAcoustics {
  readonly vehicle:GainNode
  readonly ambience:GainNode
  readonly player:StereoPannerNode
  readonly opponent:StereoPannerNode
  private readonly rivalLevel:GainNode
  private readonly cabin:BiquadFilterNode
  private readonly body:BiquadFilterNode
  private readonly screen:BiquadFilterNode
  private readonly taps:GainNode[]=[]
  private readonly send:GainNode
  private readonly exterior:GainNode
  constructor(readonly ctx:AudioContext,destination:AudioNode){
    const filter=(kind:BiquadFilterType,hz:number,q=.7,gain=0)=>{
      const node=ctx.createBiquadFilter()
      node.type=kind
      node.frequency.value=hz
      node.Q.value=q
      node.gain.value=gain
      return node
    }
    this.vehicle=ctx.createGain()
    this.ambience=ctx.createGain()
    this.ambience.connect(destination)
    this.player=ctx.createStereoPanner()
    this.opponent=ctx.createStereoPanner()
    this.rivalLevel=ctx.createGain()
    this.rivalLevel.gain.value=0
    this.opponent.connect(filter('lowpass',4050)).connect(this.rivalLevel).connect(this.vehicle)
    this.cabin=filter('lowpass',9700)
    this.body=filter('lowshelf',218,.73,2.5)
    this.screen=filter('peaking',880,.71,-.8)
    this.exterior=ctx.createGain()
    this.player.connect(this.vehicle)
    this.vehicle.connect(filter('highpass',41)).connect(this.body).connect(this.screen).connect(this.cabin)
    this.cabin.connect(this.exterior).connect(destination)
    this.send=ctx.createGain()
    this.send.gain.value=0
    this.vehicle.connect(this.send)
    for(const [i,t] of [.0175,.0269,.0471,.0587,.0941,.1163].entries()){
      const k=ctx.createGain(),d=ctx.createDelay(.2),p=ctx.createStereoPanner()
      k.gain.value=0
      d.delayTime.value=t
      p.pan.value=(i%2?1:-1)*(i<2?.79:.52)
      const input=i<2?this.vehicle:this.send
      const low=filter('lowpass',i<2?2720:1860+251*i)
      input.connect(d).connect(low).connect(k).connect(p).connect(this.cabin)
      if(i>=2){
        k.gain.value=[0,0,.37,.32,.29,.275][i]
        const fb=ctx.createGain()
        fb.gain.value=.49-i*.021
        low.connect(fb).connect(d)
      }
      this.taps.push(k)
    }
  }
  update(a:Listen,now:number){
    this.cabin.frequency.setTargetAtTime(a.cockpit?2050:9250,now,.087)
    this.body.gain.setTargetAtTime(a.cockpit?4.4:2.84,now,.084)
    this.screen.gain.setTargetAtTime(a.cockpit?-3.8:a.engineHeight*1.43-.81,now,.073)
    this.exterior.gain.setTargetAtTime(a.cockpit?.79:1,now,.072)
    this.player.pan.setTargetAtTime(a.pan,now,.038)
    this.opponent.pan.setTargetAtTime(a.rivalPan,now,.039)
    this.rivalLevel.gain.setTargetAtTime(a.rivalGain,now,.055)
    this.taps[0].gain.setTargetAtTime(.061+.153*a.left+.125*a.gallery,now,.125)
    this.taps[1].gain.setTargetAtTime(.055+.147*a.right+.146*a.gallery,now,.125)
    this.send.gain.setTargetAtTime(.088+.545*a.gallery,now,.134)
  }
}
