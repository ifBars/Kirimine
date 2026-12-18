/**
 * The Earshot bank supplies the engine's per-firing pulses, mechanical
 * transients and environmental textures. The running engine clocks those
 * pulses in the audio thread. mix.ts sets the dynamics and event timing.
 *
 *   const sound = new SoundEngine()
 *   button.onclick = () => sound.unlock()          // on a user gesture; safe to call again
 *   loop: sound.update(car, controls, dt, mode)    // every rendered frame
 *   sound.cue('go'); sound.setVolume(0.8); sound.dispose()
 */
import type { Controls, Vehicle } from '../sim/types'
import type { VehicleTelemetry } from '../sim/vehicle'
import { asset as assetUrl } from '../assets'
import { BANK } from './bank'
import {mixLevels,type Levels} from './levels'
import { MotorBank, type MotorVoice } from './motor'
import { RoadAcoustics,standard,type Listen } from './space'
import { MixModel, type MixFrame, type ShotEvent, type Voice } from './mix'
import type { AudioCue, AudioMode, LoopAsset, LoopId, ShotId } from './types'

type BusName = 'engine' | 'tyres' | 'world' | 'road' | 'ambience' | 'ui'

interface LoopVoice {
  gain: GainNode
  src: AudioBufferSourceNode | null
  rate: number
  level: number
}

const SMOOTH = 0.03 // s, time constant for gain / rate changes between frames
const MAX_SHOTS = 14

export class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private buses = new Map<BusName, GainNode>()
  private tyrePan: StereoPannerNode | null = null
  private windFilter: BiquadFilterNode | null = null
  private motor:MotorVoice|null=null
  private rival:MotorVoice|null=null
  private space:RoadAcoustics|null=null
  private motors:Pick<MotorBank,'attach'>|null=null
  private loopVoices = new Map<LoopId, LoopVoice>()
  private shotBuffers = new Map<ShotId, (AudioBuffer | null)[]>()
  private liveShots = new Set<AudioBufferSourceNode>()
  private model = new MixModel(BANK, (Date.now() & 0xffff) + 1)
  private loading: Promise<void> | null = null
  private volume = 1
  private levels=mixLevels()
  private disposed = false
  private hidden = false
  private onVisibility = (): void => {
    this.hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    if (!this.ctx || this.disposed) return
    if (this.hidden) void this.ctx.suspend().catch(() => undefined)
    else void this.ctx.resume().catch(() => undefined)
  }

  /** Create / resume the audio context and load the bank. Call from a user gesture; repeat calls only resume. */
  unlock(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        typeof window !== 'undefined'
          ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined
      if (!Ctor) return Promise.resolve()
      this.ctx = new Ctor({ latencyHint: 'interactive' })
      this.buildGraph(this.ctx)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility)
    }
    const ctx = this.ctx
    // a silent one-sample buffer started inside the gesture unlocks older iOS Safari
    try {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate)
      const s = ctx.createBufferSource()
      s.buffer = b
      s.connect(ctx.destination)
      s.start()
    } catch {
      /* ignore */
    }
    const resumed = ctx.state === 'running' ? Promise.resolve() : ctx.resume().catch(() => undefined)
    if (!this.loading) this.loading = this.load(ctx).catch(error=>{
      // A transient request failure must not silence the engine until reload.
      this.loading=null
      throw error
    })
    return Promise.all([resumed, this.loading]).then(() => undefined)
  }

  /** Advance the mix by one rendered frame. Cheap no-op for the audio graph until unlock() has run. */
  update(car: Vehicle, controls: Controls, dt: number, mode: AudioMode, scene:Listen=standard, power?:VehicleTelemetry): number {
    if (this.disposed) return 0
    const frame = this.model.step(car, controls, dt, mode,scene.rain,power)
    if (this.ctx?.state==='running') this.apply(frame,scene)
    // Use the event before the volume controls. Mute cannot turn off the
    // corresponding visible exhaust pulse or create a second ignition.
    for(const shot of frame.shots)if(shot.id==='pop')return shot.gain
    return 0
  }

  cue(event: AudioCue): void {
    if (this.disposed) return
    const shot = this.model.cue(event)
    if (this.ctx && this.ctx.state === 'running') this.play(shot)
  }

  /** master volume, 0..1 (perceptual: applied squared) */
  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.volume * this.volume, this.ctx.currentTime, 0.05)
  }

  setLevels(levels:Levels) {
    this.levels=mixLevels(levels)
    if(this.ctx)this.buses.get('ui')?.gain.setTargetAtTime(this.levels.ui,this.ctx.currentTime,SMOOTH)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility)
    const stop = (v: LoopVoice | null | undefined) => {
      try {
        v?.src?.stop()
      } catch {
        /* never started */
      }
    }
    this.motor?.stop()
    this.rival?.stop()
    this.loopVoices.forEach(stop)
    this.liveShots.forEach((s) => {
      try {
        s.stop()
      } catch {
        /* ignore */
      }
    })
    this.liveShots.clear()
    void this.ctx?.close().catch(() => undefined)
    this.ctx = null
  }

  // ------------------------------------------------------------------------------------------------ graph
  private buildGraph(ctx: AudioContext): void {
    this.master = ctx.createGain()
    this.master.gain.value = this.volume * this.volume
    // a gentle bus limiter: catches a guardrail hit on top of a screaming engine without pumping the bed
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 6
    limiter.ratio.value = 10
    limiter.attack.value = 0.003
    limiter.release.value = 0.15
    this.master.connect(limiter).connect(ctx.destination)
    this.space=new RoadAcoustics(ctx,this.master)
    for (const name of ['engine', 'tyres', 'world', 'road', 'ambience', 'ui'] as BusName[]) {
      const g = ctx.createGain()
      g.gain.value = name === 'ui' ? this.levels.ui : 0
      g.connect(name==='ui'?this.master:name==='ambience'?this.space.ambience:name==='engine'?this.space.player:this.space.vehicle)
      this.buses.set(name, g)
    }
    this.tyrePan = ctx.createStereoPanner()
    this.tyrePan.connect(this.buses.get('tyres')!)
    this.windFilter = ctx.createBiquadFilter()
    this.windFilter.type = 'lowpass'
    this.windFilter.frequency.value = 800
    this.windFilter.Q.value = 0.5
    this.windFilter.connect(this.buses.get('road')!)
  }

  private voice(ctx: AudioContext, out: AudioNode): LoopVoice {
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(out)
    return { gain, src: null, rate: 1, level: 0 }
  }

  private loopOut(id: LoopId): AudioNode {
    if (id.startsWith('tyre_')) return this.tyrePan!
    if (id === 'wind') return this.windFilter!
    if (id === 'turbo') return this.buses.get('engine')!
    if (id === 'rain') return this.buses.get('ambience')!
    if (id === 'rolling') return this.buses.get('road')!
    return this.buses.get('world')!
  }

  private async load(ctx: AudioContext,loadMotors:(ctx:AudioContext,file:string)=>Promise<Pick<MotorBank,'attach'>>=MotorBank.load): Promise<void> {
    const fetchBuf = async (file: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(assetUrl('audio/' + file))
        if (!res.ok) throw new Error(`${res.status} ${file}`)
        return await ctx.decodeAudioData(await res.arrayBuffer())
      } catch (err) {
        console.warn('[audio] could not load', file, err)
        return null
      }
    }
    const engineBus = this.buses.get('engine')!
    const first = loadMotors(ctx,BANK.engine.file).then(bank=>{
      if(this.disposed)return
      this.motor=bank.attach(engineBus,412301)
      this.motors=bank
    })
    // The environmental and tyre loops decode independently. Reuse them
    // when only the ignition kit needs a retry after a lost connection.
    if(this.loopVoices.size)return first
    for (const id of Object.keys(BANK.loops) as LoopId[]) this.loopVoices.set(id, this.voice(ctx, this.loopOut(id)))

    const startLoop = (v: LoopVoice, asset: LoopAsset, buf: AudioBuffer | null) => {
      if (!buf || this.disposed) return
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      src.loopStart = asset.loopStart
      src.loopEnd = Math.min(asset.loopEnd, buf.duration)
      src.playbackRate.value = v.rate
      src.connect(v.gain)
      // random phase so equal loops never line up
      src.start(0, asset.loopStart + Math.random() * (src.loopEnd - asset.loopStart))
      v.src = src
    }
    // engine and tyres first: they carry the game
    const loopIds = Object.keys(BANK.loops) as LoopId[]
    const tyreFirst = loopIds.sort((a, b) => Number(!a.startsWith('tyre')) - Number(!b.startsWith('tyre')))
    const rest = [
      ...tyreFirst.map((id) => fetchBuf(BANK.loops[id].file).then((b) => startLoop(this.loopVoices.get(id)!, BANK.loops[id], b))),
      ...(Object.keys(BANK.shots) as ShotId[]).map(async (id) => {
        this.shotBuffers.set(id, await Promise.all(BANK.shots[id].map((s) => fetchBuf(s.file))))
      }),
    ]
    await Promise.all([first, ...rest])
  }

  // ------------------------------------------------------------------------------------------------ per frame
  private setVoice(v: LoopVoice | null | undefined, target: Voice, now: number): void {
    if (!v) return
    if (Math.abs(target.gain - v.level) > 1e-4) {
      v.gain.gain.setTargetAtTime(target.gain, now, SMOOTH)
      v.level = target.gain
    }
    if (v.src && Math.abs(target.rate - v.rate) > 1e-4) {
      v.src.playbackRate.setTargetAtTime(target.rate, now, SMOOTH)
      v.rate = target.rate
    } else if (!v.src) v.rate = target.rate
  }

  private apply(f: MixFrame,scene:Listen): void {
    const ctx = this.ctx!
    const now = ctx.currentTime
    this.space?.update(scene,now)
    const rate=scene.doppler*scene.pace
    this.motor?.update({...f.motor,six:scene.six,rate})
    if(this.motors&&scene.other&&!this.rival)this.rival=this.motors.attach(this.space!.opponent,1764321)
    if(this.rival)this.rival.update({rpm:scene.other?.rpm??900,six:!scene.six,cut:1,rate:scene.rivalDoppler*scene.pace,
      load:scene.otherThrottle,gain:scene.other&&scene.rivalGain>.002?f.bus.engine*.81*this.levels.rival:0})
    this.loopVoices.forEach((v, id) => this.setVoice(v, f.loops[id], now))
    this.tyrePan?.pan.setTargetAtTime(f.tyrePan, now, 0.08)
    this.windFilter?.frequency.setTargetAtTime(f.windCutoff, now, 0.1)
    const levels=this.levels
    this.buses.get('engine')!.gain.setTargetAtTime(f.bus.engine*scene.distance*levels.engine, now, SMOOTH)
    this.buses.get('tyres')!.gain.setTargetAtTime(f.bus.tyres*scene.distance*levels.tyres, now, SMOOTH)
    this.buses.get('road')!.gain.setTargetAtTime(f.bus.world*scene.distance*levels.road, now, SMOOTH)
    this.buses.get('world')!.gain.setTargetAtTime(f.bus.world*scene.distance*levels.impacts, now, SMOOTH)
    this.buses.get('ambience')!.gain.setTargetAtTime(f.bus.ambience*levels.weather, now, SMOOTH)
    for (const s of f.shots) this.play(s)
  }

  private play(s: ShotEvent): void {
    const ctx = this.ctx
    const buf = this.shotBuffers.get(s.id)?.[s.take]
    if (!ctx || !buf || this.liveShots.size >= MAX_SHOTS) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = s.rate
    const g = ctx.createGain()
    g.gain.value = s.gain
    let tail: AudioNode = g
    if (s.pan !== 0) {
      const p = ctx.createStereoPanner()
      p.pan.value = s.pan
      g.connect(p)
      tail = p
    }
    tail.connect(this.buses.get(s.bus)!)
    src.connect(g)
    this.liveShots.add(src)
    src.onended = () => {
      this.liveShots.delete(src)
      src.disconnect()
      tail.disconnect()
      if (tail !== g) g.disconnect()
    }
    src.start()
  }
}

export type { AudioCue, AudioMode } from './types'
