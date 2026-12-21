import type {Controls} from './sim/types'
import {clamp} from './sim/course'

type Button = 'throttle'|'brake'|'left'|'right'|'handbrake'
export const neutral=():Controls=>({steer:0,brake:0,throttle:0,handbrake:false})
const drivingKeys: Record<string, Button> = {
  KeyW:'throttle', ArrowUp:'throttle', KeyS:'brake', ArrowDown:'brake',
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right', Space:'handbrake',
}
const padCodes: Record<number,string> = {
  0:'Enter',1:'Escape',2:'Space',3:'KeyC',4:'KeyR',5:'KeyP',8:'KeyH',9:'Escape',
  12:'ArrowUp',13:'ArrowDown',14:'ArrowLeft',15:'ArrowRight',
}
export function deadzone(axis:number,zone=.13){
  const u=clamp((Math.abs(axis)-zone)/(1-zone))
  return Math.sign(axis)*(.57*u+.43*u*u)
}

/** Pointer IDs stay independent. Releasing a gas pedal with the right thumb
 * cannot drop the steering the left thumb is holding. */
export class Input {
  private held=new Set<string>()
  private touches=new Map<number,Button>()
  private buttons:number[]=[]
  private blocked=false
  private padIndex=-1
  private vibrating=false
  values=neutral()
  usingPad=false
  lookX=0
  lookY=0
  constructor(readonly action:(code:string,pad?:boolean)=>void,readonly wake:()=>void) {
    window.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return
      if(e.code==='Tab')return
      if(e.target instanceof HTMLInputElement&&e.target.type!=='range'&&e.code!=='Escape')return
      if(e.target instanceof HTMLInputElement && /^(Arrow|Home|End|Page|Digit|Numpad)/.test(e.code))return
      if((e.code==='Space'||e.code==='Enter') && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))return
      if(e.code in drivingKeys||e.code==='Enter'||e.code==='Escape')e.preventDefault()
      if(e.repeat)return
      this.usingPad=false
      this.held.add(e.code)
      this.wake()
      this.action(e.code)
    })
    window.addEventListener('keyup',e=>this.held.delete(e.code))
    window.addEventListener('blur',()=>this.reset())
    for(const el of document.querySelectorAll<HTMLButtonElement>('[data-control]')){
      const key=el.dataset.control as Button
      el.addEventListener('pointerdown',e=>{
        e.preventDefault()
        this.wake()
        this.usingPad=false
        el.setPointerCapture(e.pointerId)
        this.touches.set(e.pointerId,key)
        el.classList.add('pressed')
      })
      const release=(e:PointerEvent)=>{
        this.touches.delete(e.pointerId)
        if(![...this.touches.values()].includes(key))el.classList.remove('pressed')
      }
      for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)el.addEventListener(name,release)
    }
  }
  reset(){
    this.held.clear()
    this.touches.clear()
    this.blocked=true
    this.values=neutral()
    this.lookX=this.lookY=0
    document.querySelectorAll('.pressed').forEach(el=>el.classList.remove('pressed'))
  }
  poll(racing:boolean){
    const v=neutral()
    const keys=new Set(this.touches.values())
    for(const code of this.held)if(code in drivingKeys)keys.add(drivingKeys[code])
    v.steer=Number(keys.has('right'))-Number(keys.has('left'))
    v.throttle=Number(keys.has('throttle'))
    v.brake=Number(keys.has('brake'))
    v.handbrake=keys.has('handbrake')
    const pads=navigator.getGamepads?.()??[]
    const pad=Array.from(pads).find(p=>!!p&&p.connected&&p.mapping==='standard')
    this.lookX=this.lookY=0
    if(pad) {
      const b=pad.buttons.map(button=>button.value)
      this.padIndex=pad.index
      if(!b.some(t=>t>.2))this.blocked=false
      for(const [i,code] of Object.entries(padCodes)){
        if(b[+i]>.48 && !(this.buttons[+i]>.48)) {
          this.usingPad=true
          this.wake()
          this.action(code,true)
        }
      }
      this.buttons=b
      const axis=deadzone(pad.axes[0]||0)
      if(Math.abs(axis)>.05||b[6]+b[7]>.03)this.usingPad=true
      this.lookX=deadzone(pad.axes[2]||0)
      this.lookY=deadzone(pad.axes[3]||0)
      if(racing&&!this.blocked){
        v.throttle=Math.max(v.throttle,b[7]||0)
        v.brake=Math.max(v.brake,b[6]||0)
        v.handbrake=v.handbrake||b[0]>.5||b[2]>.5
        if(!v.steer)v.steer=(b[15]||0)-(b[14]||0)||axis
      }
    } else {
      this.padIndex=-1
      this.buttons=[]
      this.blocked=false
    }
    this.values=v
    return v
  }
  rumble(impact:number){
    if(!this.usingPad||this.vibrating||impact<.3||this.padIndex<0)return
    const motor=navigator.getGamepads?.()[this.padIndex]?.vibrationActuator
    if(!motor?.playEffect)return
    this.vibrating=true
    motor.playEffect('dual-rumble',{duration:150,strongMagnitude:impact*.7,weakMagnitude:impact})
      .catch(()=>{}).finally(()=>this.vibrating=false)
  }
}
