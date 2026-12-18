/**
 * One sampler for the AudioWorklet, fallback player and offline comparisons.
 * All sound comes from the Earshot Forge grains in ignition.kit. Only firing
 * intervals change with rpm. No pitch shifting the pipe or engine block.
 */
export function readKit(data,rate){
  const tag=new Uint32Array(data,0,4)
  const hz=tag[1],stride=tag[2],count=tag[3]
  if(tag[0]!==0x3252494b||hz!==48000||stride!==3072||count!==66||data.byteLength!==16+2*stride*count)
    throw Error('Unrecognised ignition kit')
  const words=new Int16Array(data,16)
  const size=Math.ceil(stride*rate/hz)
  return Array.from({length:count},(_,n)=>{
    const clip=new Float32Array(size)
    for(let i=0;i<size;i++){
      const t=i*hz/rate,j=t|0,first=n*stride+j
      clip[i]=(words[first]+((words[first+1]||0)-words[first])*(t-j))/32768
    }
    return clip
  })
}

const sat=x=>x/(1+.66*x*x)
export class Combustion {
  constructor(kit,rate,seed=502373){
    this.kit=kit
    this.rate=rate
    this.mask=32767
    this.ring=new Float32Array(this.mask+1)
    this.dry=new Float32Array(this.mask+1)
    this.head=0
    this.rng=seed
    this.phase=0
    this.cylinder=0
    this.pitch=900
    this.rpm=900
    this.power=0
    this.load=0
    this.variation=0
    this.smooth=1-Math.exp(-1/(rate*.023))
    this.pressure=1-Math.exp(-1/(rate*.031))
    this.six=true
    this.level=0
    this.volume=0
    this.drive=1
    this.rateScale=1
    this.exhaust=0
    this.ticks=0
    this.asleep=true
    this.d1=Math.round(.00221*rate)
    this.d2=Math.round(.00676*rate)
    this.d3=Math.round(.01206*rate)
    this.d4=Math.round(.01823*rate)
    this.d5=Math.round(.02641*rate)
    this.d6=Math.round(.03287*rate)
  }
  setControl(c){
    this.rpm=c.rpm
    this.power=c.load
    this.six=c.six
    this.volume=c.gain
    this.drive=c.cut
    this.rateScale=c.rate
    if(this.asleep&&this.volume>0){
      this.asleep=false
      this.pitch=this.rpm*this.rateScale
      this.load=this.power
    }
  }
  random(){
    let u=this.rng
    u^=u<<13;u^=u>>>17;u^=u<<5
    this.rng=u
    return (u>>>0)/4294967296
  }
  lay(index,offset,amount){
    const input=this.kit[index]
    const ring=this.ring,mask=this.mask
    const integer=Math.floor(offset),f=offset-integer
    const a=(1-f)*amount,b=f*amount
    let prev=0,j=this.head+integer
    for(let i=0;i<input.length;i++){
      const value=input[i]
      ring[j++&mask]+=value*a+prev*b
      prev=value
    }
  }
  ignite(interval){
    const six=this.six
    const k=this.cylinder%(six?6:4),i=(six?0:12)+2*k
    this.cylinder=k+1
    const throttle=this.load
    const top=Math.max(0,Math.min(1,(this.pitch-950)/6600))
    const idle=Math.max(0,Math.min(1,(1540-this.pitch)/640))
    const crank=this.random()+this.random()+this.random()-1.5
    const jitter=(six?.82:1)*(.014+.011*(1-throttle))+idle*.033
    this.variation=this.variation*.79+(this.random()-.5)*.021
    const gap=Math.max(2,interval*(1+this.variation+jitter*crank))
    const shift=this.drive<.5
    const skip=(shift&&this.random()>.45)||(!shift&&throttle<.1&&this.random()<.075*top)
    const load=(skip?0:throttle)*(shift?.48:1)
    const variance=six?.32+.18*(1-load)+.16*idle:.19+.22*(1-load)+.26*idle
    const impulse=1+(this.random()+this.random()-1)*variance
    const bark=(six?1.45:1.82)*(1.04-.12*top)
    const flow=bark*Math.sqrt(load)*impulse
    const coast=(six?.84:1.03)*(1-load)*impulse*(skip?.35:1)
    const start=1+Math.max(-1,this.phase)
    if(coast>.001)this.lay(i,start,coast)
    if(flow>.001)this.lay(i+1,start,flow)
    const puff=Math.floor(32*this.random())
    const plume=(six?.95:1)*(.155+.305*load+.085*top)*(.51+this.random()*.82)
    this.lay(22+puff,start+.00051*this.rate,plume*(skip?.53:1))
    // Intake and valve train arrive by a different path, varying with
    // crank position as well as the fixed acoustic travel time.
    const offset=start+gap*.44+this.rate*.00186
    this.lay(six?20:21,offset,(six?.84:1)*(.075+.34*load)*impulse*(.85+top*.35))
    this.lay(54+Math.floor(this.random()*12),start+gap*.81,.044+.068*idle+.053*this.random())
    this.phase+=gap
    this.ticks++
  }
  render(left,right){
    const ring=this.ring,dry=this.dry,mask=this.mask
    if(this.volume===0&&this.level<1e-5){
      if(!this.asleep){
        ring.fill(0)
        dry.fill(0)
        this.exhaust=this.phase=this.level=this.variation=0
        this.asleep=true
      }
      left.fill(0)
      right.fill(0)
      return
    }
    const cycle=this.rate*120/(this.six?6:4)
    const filter=this.six?.535:.61
    const bounce=this.six?.74:1
    for(let i=0;i<left.length;i++){
      this.level+=(this.volume-this.level)*this.pressure
      this.pitch+=(this.rpm*this.rateScale-this.pitch)*this.smooth
      this.load+=(this.power-this.load)*this.pressure
      if(this.phase<=0)this.ignite(cycle/Math.max(500,this.pitch))
      this.phase--
      const h=this.head
      // Downpipe compression, then two short, dissimilar road returns.
      const x=ring[h]
      this.exhaust+=filter*(x-this.exhaust)
      let direct=sat(this.exhaust*1.18)
      ring[h]=0
      dry[h]=direct
      direct+=bounce*dry[(h-this.d1)&mask]*.21
      const l=bounce*dry[(h-this.d2)&mask]*.275+dry[(h-this.d5)&mask]*.14
      const r=bounce*dry[(h-this.d3)&mask]*.24+dry[(h-this.d6)&mask]*.135
      const both=dry[(h-this.d4)&mask]*.138
      left[i]=(direct+l-both)*this.level
      right[i]=(direct+r+both)*this.level
      this.head=(h+1)&mask
    }
  }
}

if(typeof registerProcessor==='function'){
  class CrankPlayer extends AudioWorkletProcessor {
    constructor(options){
      super()
      const config=options.processorOptions
      this.sampler=new Combustion(readKit(config.data,sampleRate),sampleRate,config.seed)
      this.port.onmessage=e=>this.sampler.setControl(e.data)
    }
    process(_,outputs){
      if(outputs[0]?.length===2)this.sampler.render(outputs[0][0],outputs[0][1])
      return true
    }
  }
  registerProcessor('kirimine-crank',CrankPlayer)
}
