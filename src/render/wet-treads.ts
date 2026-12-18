import {DataTexture, LinearFilter, RepeatWrapping, RGFormat} from 'three'
import {clamp, smooth} from '../sim/course'
import type {Track, Vehicle} from '../sim/types'
import {exposed} from './weather'
import {standingWater} from './puddles'

// The GLBs share the same wheel centres. Use the contact patches of the
// rendered tyres, including the wider rear arches, rather than the bicycle
// model's equivalent wheelbase.
const hubs=[[-.802,1.294],[.802,1.294],[-.815,-1.291],[.815,-1.291]]
export const treadLength=64, treadWidth=9
const cols=256,rows=1024,px=cols/treadWidth,py=rows/treadLength
const count=cols*rows,mask=rows-1

/** A small scrolling patch of the road, laid out in survey coordinates so it
 * stays attached to the pavement through bends, reverse gear and camera cuts.
 * R is the thin film behind a tyre, G the displaced water at its shoulders. */
export class WetTreads {
  private pixels=new Uint8Array(2*count)
  readonly map=new DataTexture(this.pixels,cols,rows,RGFormat)
  private occupied=new Uint32Array(count)
  private live=0
  private fractions=[0,0]
  private previous=new Float64Array(2*8).fill(NaN)
  private last=NaN
  readonly origin={value:0}
  readonly water=new Float32Array(8)
  constructor(){
    this.map.magFilter=this.map.minFilter=LinearFilter
    this.map.wrapT=RepeatWrapping
    this.map.needsUpdate=true
  }
  clear(){
    if(this.live){
      this.pixels.fill(0)
      this.live=0
      this.map.needsUpdate=true
    }
    this.previous.fill(NaN)
    this.fractions.fill(0)
    this.water.fill(0)
    this.last=NaN
  }
  private decay(dt:number,rain:number,s:number){
    const lost=this.fractions[0]+dt*(78+115*rain)
    const spill=this.fractions[1]+dt*(348+157*rain)
    const thin=lost|0,wave=spill|0,buf=this.pixels
    this.fractions[0]=lost-thin
    this.fractions[1]=spill-wave
    // Retire rows before they wrap in front of the car. All writes are
    // within 30 m, and large gaps are handled by clear() before advancing.
    const center=Math.floor(this.last*py),move=Math.floor(s*py)-center
    let n=0
    for(let i=0;i<this.live;i++){
      const j=this.occupied[i]
      const d=(((j>>>9)-center+rows/2)&mask)-rows/2
      if(Math.abs(d-move)>31*py){buf[j]=buf[j+1]=0;continue}
      const a=buf[j]=Math.max(0,buf[j]-thin)
      const b=buf[j+1]=Math.max(0,buf[j+1]-wave)
      if(a+b)this.occupied[n++]=j
    }
    this.live=n
  }
  private imprint(x:number,s:number,X:number,S:number,power:number){
    const dx=X-x,ds=S-s,d2=dx*dx+ds*ds
    if(d2<.000001||d2>6*6)return
    const i0=Math.max(0,Math.floor((Math.min(x,X)+4.5-.2)*px))
    const i1=Math.min(cols,Math.ceil((Math.max(x,X)+4.5+.2)*px))
    const j0=Math.floor((Math.min(s,S)-.2)*py), j1=Math.ceil((Math.max(s,S)+.2)*py)
    const buf=this.pixels
    for(let j=j0;j<j1;j++){
      const v=(j+.5)/py-s,row=(j&mask)*cols
      for(let i=i0;i<i1;i++){
        const u=(i+.5)/px-4.5-x,along=(u*dx+v*ds)/d2
        const t=clamp(along)
        const r2=(u-dx*t)**2+(v-ds*t)**2
        if(r2>.038)continue
        const r=Math.sqrt(r2),idx=(row+i)*2
        const pressure=(1-smooth(.078,.127,r))*power
        // Never paint a transverse line at the join between segments.
        const crest=along>=0&&along<=1?(1-smooth(.008,.057,Math.abs(r-.137)))*power:0
        const a=Math.round(pressure*255),b=Math.round(crest*255)
        if(a+b===0)continue
        if(buf[idx]+buf[idx+1]===0)this.occupied[this.live++]=idx
        buf[idx]=Math.max(a,buf[idx])
        buf[idx+1]=Math.min(255-a,Math.max(b,buf[idx+1]))
      }
    }
  }
  private paint(track:Track,car:Vehicle,base:number,wet:number){
    const {s,lateral,yaw}=car,prev=this.previous,curvature=track.sample(s).curvature
    const si=Math.sin(yaw),co=Math.cos(yaw)
    const power=smooth(.24,7,Math.hypot(car.forward,car.side)) * (1-smooth(22,26,Math.abs(s-this.last)))
    for(const [x,z] of hubs){
      const delta=(z*co-x*si)/(1-lateral*curvature)
      const X=lateral+x*co+z*si-.5*curvature*delta*delta,S=s+delta
      const moving=power>.01&&Number.isFinite(prev[base])
      if(moving)this.imprint(prev[base],prev[base+1],X,S,power*exposed(S))
      const mid=moving&&Math.abs(prev[base+1]-S)<2.5?
        standingWater((X+prev[base])*.5,(S+prev[base+1])*.5,wet):0
      this.water[base>>1]=power*Math.max(mid,standingWater(X,S,wet))
      prev[base++]=X
      prev[base++]=S
    }
  }
  update(track:Track,player:Vehicle,other:Vehicle|undefined,dt:number,wet:number,rain:number){
    if(!wet){
      if(Number.isFinite(this.last))this.clear()
      return
    }
    if(Math.abs(player.s-this.last)>6)this.clear()
    this.origin.value=player.s
    if(dt<=0&&Number.isFinite(this.last))return
    const previous=this.live
    if(previous)this.decay(dt,rain,player.s)
    this.last=player.s
    this.paint(track,player,0,wet)
    if(other&&Math.abs(other.s-player.s)<26)this.paint(track,other,8,wet)
    else {
      this.previous.fill(NaN,8)
      this.water.fill(0,4)
    }
    if(previous||this.live)this.map.needsUpdate=true
  }
}
