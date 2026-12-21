import { Rival, type RivalSkill } from './rival'
import { Run, RUN_RULES } from './run'
import { createVehicle, readVehicleTelemetry, setVehicleTune, stepVehicle } from './vehicle'
import {isStockTune,stockTune,validateTune,type Tune} from './tuning'
import { clamp,type Course } from './course'
import { practiceTurn,observePractice,type Practice } from './practice'
import type { Controls, Track, Vehicle } from './types'

export const step = 1 / 120
export type EventType = 'attack' | 'drift' | RivalSkill | 'practice'
export type Phase = 'menu' | 'grid' | 'countdown' | 'drive' | 'finish'
export const events: EventType[] = ['attack', 'drift', 'club', 'pro','practice']
export const eventName = { attack:'Time attack', drift:'Drift run', club:'Club duel', pro:'Pro duel',practice:'Hairpin practice' }
export const recordKey = 'kirimine:38:descent:v1'
const courseKey=(track:Course)=>track.id==='aoba'?'aoba:valley:descent:v1':recordKey
export const isDuel = (event: EventType):event is RivalSkill => event === 'club' || event === 'pro'

/** One fixed-rate simulation. The human and the pace car share a race clock,
 * including the three seconds it costs to return a car to the road. */
export class Stage {
  private readonly descent:Run
  private modifiedDescent?:Run
  private tune:Tune=stockTune
  get modified(){return !isStockTune(this.tune)}
  run:Run
  practice:Practice|null=null
  private readonly road:Track
  private readonly drivers:Partial<Record<RivalSkill, Rival>> = {}
  car = createVehicle()
  phase: Phase = 'menu'
  event: EventType = 'attack'
  other: Vehicle | null = null
  otherBrake = 0
  otherTime = 0
  online=false
  remoteGas=0
  get otherThrottle(){return this.online?this.remoteGas:this.other?readVehicleTelemetry(this.other).throttle:0}
  countdown = 0
  // Replay duration is actual driving time. The race clock also counts
  // recovery penalties, during which the rival keeps moving.
  elapsed = 0
  private pending = 0
  private gridTicks = 0
  private ticks = 0
  private driver: Rival | null = null
  private lastImpact = 0
  maxAngle = 0
  peakSpeed = 0
  maxChain = 0
  maxLinks = 0
  collisions = 0
  constructor(readonly track: Course, run = new Run(track.length, courseKey(track))) {
    this.descent = this.run = run
    // Give the final physics step a metre of runoff. The timing beam is
    // upstream of the hard stop, so a replay keeps the crossing velocity
    // and the clock can interpolate the fraction of a step past the beam.
    this.road={length:track.length+1,sample:s=>track.sample(Math.min(s,track.length))}
  }

  get ahead() {
    if (!this.other) return false
    if (this.run.finished) return !this.otherTime || this.run.seconds < this.otherTime
    return this.car.s >= this.other.s && !this.otherTime
  }

  start(event: EventType,turnIndex=0,tune:Tune=stockTune) {
    this.menu()
    this.phase = 'grid'
    this.event = event
    // Snapshot the selected car's setup. The pace car remains on its stock
    // suspension and gearing, even if that model has a saved player tune.
    this.tune=validateTune(tune)
    const suffix=this.modified?':modified':''
    if(event==='practice'){
      const turn=this.practice=practiceTurn(this.track,turnIndex)
      this.car=createVehicle(turn.grid,turn.lane)
      this.run=new Run(turn.length,courseKey(this.track)+':practice:'+turn.number+suffix)
    }else if(this.modified){
      this.run=this.modifiedDescent??=new Run(this.track.length,courseKey(this.track)+suffix)
      this.run.reset()
    }
    setVehicleTune(this.car,this.tune)
    if (isDuel(event)) {
      this.driver = this.drivers[event] ??= new Rival(this.track, event)
      this.other = createVehicle(0, 1.6)
    }
  }

  startOnline(guest:boolean,delay:number){
    this.menu()
    this.online=true
    this.event='attack'
    this.run=new Run(this.track.length,'friendly',{getItem:()=>null,setItem:()=>{}})
    this.car=createVehicle(0,guest?1.6:-1.6)
    this.other=createVehicle(0,guest?-1.6:1.6)
    this.gridTicks=Math.max(1,Math.round(delay/step))
    this.countdown=this.gridTicks*step
    this.phase='countdown'
  }

  menu() {
    this.online=false
    this.remoteGas=0
    this.phase = 'menu'
    this.tune=stockTune
    this.practice=null
    this.run=this.descent
    this.run.reset()
    this.car = createVehicle()
    this.driver = this.other = null
    this.otherBrake = this.otherTime = this.countdown = 0
    this.elapsed = this.pending = this.ticks = this.gridTicks = 0
    this.maxAngle = this.peakSpeed = this.maxChain = this.maxLinks = this.collisions = 0
    this.lastImpact = 0
  }

  recover() {
    if (this.phase !== 'drive'||this.practice) return false
    this.car = createVehicle(this.car.s, -1.6)
    setVehicleTune(this.car,this.tune)
    this.run.recover()
    this.lastImpact = 0
    for (let i = 0; i < Math.round(RUN_RULES.recoverPenalty / step); i++) {
      this.stepOther()
      this.ticks++
    }
    return true
  }

  private stepOther() {
    const c = this.other
    if (!c || !this.driver || this.otherTime) return
    const last = c.s
    const inputs = this.driver.controls(c, step)
    this.otherBrake = inputs.brake
    stepVehicle(c, inputs, this.road, step)
    const line = this.track.length - RUN_RULES.finishMargin
    if (c.s >= line) {
      this.otherTime = (this.ticks + clamp((line-last) / Math.max(1e-6,c.s-last))) * step
      c.s=this.track.length
      this.otherBrake = 1
    }
  }

  update(dt: number, input: Controls, observe?: (stage: Stage) => void) {
    if (this.phase === 'menu' || this.phase === 'finish' || !Number.isFinite(dt)) return
    this.pending += clamp(dt, 0, .18)
    while (this.pending >= step - 1e-10) {
      this.pending -= step
      if (this.phase === 'grid') {
        if (input.throttle < .075) continue
        this.gridTicks = this.other ? Math.round(3/step) : 0
        this.phase = this.other ? 'countdown' : 'drive'
      }
      if (this.phase === 'countdown') {
        this.countdown = --this.gridTicks * step
        if (!this.gridTicks) this.phase = 'drive'
        continue
      }
      const c = this.car
      stepVehicle(c, input, this.road, step)
      this.stepOther()
      this.ticks++
      this.elapsed += step
      const turn=this.practice
      if(turn){
        this.run.step({...c,s:c.s-turn.grid},step)
        observePractice(turn,c,this.run.drifting,step,this.lastImpact>.05)
      }else this.run.step(c, step)
      if(this.run.finished)c.s=turn?.finish??this.track.length
      this.peakSpeed = Math.max(this.peakSpeed, Math.hypot(c.forward, c.side) * 3.6)
      if (c.impact >= .35 && this.lastImpact < .35) this.collisions++
      this.lastImpact = c.impact
      if (this.run.drifting) {
        this.maxAngle = Math.max(this.maxAngle, Math.abs(c.slip) * (180 / Math.PI))
        this.maxLinks = Math.max(this.maxLinks, this.run.links)
        this.maxChain = Math.max(this.maxChain, this.run.chain * this.run.multiplier)
      }
      observe?.(this)
      if (this.run.finished) {
        this.phase = 'finish'
        this.pending = 0
        return
      }
    }
  }
}
