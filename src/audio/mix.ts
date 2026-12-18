/**
 * The sound mix as a pure model: car state in, per-layer gains / playback rates and one-shot events out.
 * No Web Audio here, so the same code drives the browser (sound.ts), the unit tests and the offline drive render
 * (tools/audio/drive-sim.ts -> tools/audio/offline_mix.py).
 */
import type { Controls, Vehicle } from '../sim/types'
import type { VehicleTelemetry } from '../sim/vehicle'
import type { AudioCue, AudioMode, Bank, LoopId, ShotId } from './types'

export interface Voice {
  gain: number
  rate: number
}

export interface ShotEvent {
  id: ShotId
  take: number
  gain: number
  rate: number
  pan: number
  /** which bus the shot plays on */
  bus: 'engine' | 'world' | 'ui'
}

export interface BusGains {
  engine: number
  tyres: number
  world: number
  ambience: number
}

export interface MixFrame {
  motor:{rpm:number;load:number;gain:number;cut:number}
  loops: Record<LoopId, Voice>
  /** stereo position of the tyre group, -1 left .. 1 right */
  tyrePan: number
  /** low-pass cutoff on the wind layer, Hz */
  windCutoff: number
  bus: BusGains
  shots: ShotEvent[]
}

/** Tuning in one place. Levels are linear gains applied on top of the normalised loops (about -20 dBFS RMS). */
export const TUNING = {
  limiterRpm: 7560,
  stallRpm: 300,
  turboDb: -26,
  tyreDb: [-38, -11] as const,
  rollingDb: [-32, -13] as const,
  windDb: [-49, -17] as const,
  scrapeDb: -14,
  rainDb: -15,
  tyreSlots: [0.12, 0.38, 0.62, 0.88] as const, // scrub, light, mid, hard
}

const TYRES: LoopId[] = ['tyre_scrub', 'tyre_light', 'tyre_mid', 'tyre_hard']
const ALL_LOOPS: LoopId[] = ['turbo', ...TYRES, 'rolling', 'wind', 'rain', 'scrape']

export const dbToGain = (db: number): number => Math.pow(10, db / 20)
const clamp = (x: number, lo = 0, hi = 1): number => (x > hi ? hi : x >= lo ? x : lo) // NaN -> lo
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
/** one-pole approach toward a target with separate rise and fall time constants (s) */
const approach = (cur: number, target: number, dt: number, up: number, down: number): number => {
  const tau = target > cur ? up : down
  return tau <= 0 ? target : cur + (target - cur) * (1 - Math.exp(-dt / tau))
}

/** a small deterministic PRNG so the offline render and the tests repeat exactly */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Equal-power crossfade weights over sorted points, positioned in log space (pitch). Writes into `out`.
 * Below the first point or above the last, that end point takes all of it.
 */
export function crossfade(points: readonly number[], x: number, out: number[], log = true): void {
  out.fill(0)
  const n = points.length
  if (n === 0) return
  const p = (v: number) => (log ? Math.log(Math.max(v, 1e-6)) : v)
  const px = p(x)
  if (px <= p(points[0])) {
    out[0] = 1
    return
  }
  if (px >= p(points[n - 1])) {
    out[n - 1] = 1
    return
  }
  for (let i = 0; i < n - 1; i++) {
    const a = p(points[i])
    const b = p(points[i + 1])
    if (px >= a && px <= b) {
      const t = (px - a) / (b - a)
      out[i] = Math.cos((t * Math.PI) / 2)
      out[i + 1] = Math.sin((t * Math.PI) / 2)
      return
    }
  }
}

export class MixModel {
  readonly idleRpm=900
  readonly takes: Record<ShotId, number>
  private readonly frame: MixFrame
  private readonly wTyre = [0, 0, 0, 0]
  private rand: () => number

  // smoothed state
  private t = 0
  private load = 0
  private boost = 0
  private skid = 0
  private scrape = 0
  private bus: BusGains = { engine: 0, tyres: 0, world: 0, ambience: 0 }
  private rain = 0
  // event state
  private prevGear = 0
  private prevShift = 0
  private prevImpact = 0
  private prevThrottle = 0
  private sinceLift = 99
  private shiftCut = 0
  private limiterCut = false
  private limiterTimer = 0
  private hitCooldown = 0
  private bovCooldown = 0
  private popCooldown = 0
  private started = false

  constructor(bank: Bank, seed = 1) {
    this.takes = Object.fromEntries(
      (Object.keys(bank.shots) as ShotId[]).map((k) => [k, bank.shots[k].length]),
    ) as Record<ShotId, number>
    this.rand = mulberry32(seed)
    const loops = {} as Record<LoopId, Voice>
    for (const id of ALL_LOOPS) loops[id] = { gain: 0, rate: 1 }
    this.frame = {
      motor:{rpm:this.idleRpm,load:0,gain:1,cut:1},
      loops,
      tyrePan: 0,
      windCutoff: 800,
      bus: { ...this.bus },
      shots: [],
    }
  }

  /** forget transient state (after a reset / respawn) */
  reset(): void {
    this.load = 0
    this.boost = 0
    this.skid = 0
    this.scrape = 0
    this.sinceLift = 99
    this.shiftCut = 0
    this.prevShift = 0
    this.limiterCut = false
    this.prevImpact = 0
    this.started = false
  }

  /** a UI cue as a one-shot event ('reset' also clears the car's transient state) */
  cue(c: AudioCue): ShotEvent {
    if (c === 'reset') this.reset()
    const id: ShotId = c === 'select' ? 'ui_select' : c === 'go' ? 'ui_go' : c === 'finish' ? 'ui_finish' : 'ui_reset'
    return { id, take: 0, gain: c === 'select' ? 0.076 : 0.144, rate: 1, pan: 0, bus: 'ui' }
  }

  private shot(id: ShotId, gain: number, rate: number, pan: number, bus: ShotEvent['bus']): void {
    const n = this.takes[id] ?? 0
    if (n <= 0) return
    const take = Math.min(n - 1, Math.floor(this.rand() * n))
    this.frame.shots.push({ id, take, gain, rate, pan, bus })
  }

  step(car: Vehicle, controls: Controls, dtIn: number, mode: AudioMode, rain=0,
       power?:Pick<VehicleTelemetry,'shiftDirection'|'boost'|'limiter'>): MixFrame {
    const f = this.frame
    f.shots.length = 0
    const dt = clamp(Number.isFinite(dtIn) ? dtIn : 0, 0, 0.1)
    this.t += dt
    const live = mode === 'drive'

    // ----- inputs
    const speed = Math.hypot(car.forward || 0, car.side || 0)
    let rpm = Number.isFinite(car.rpm) ? car.rpm : 0
    if (mode === 'menu'||mode==='finish') rpm = this.idleRpm
    const throttle = live ? clamp(controls.throttle) : 0
    this.load = approach(this.load, throttle, dt, 0.05, 0.12)
    const u = clamp((rpm - 800) / 6500)
    const running = smoothstep(TUNING.stallRpm * 0.6, TUNING.stallRpm * 1.4, rpm)

    // ----- events: shifts, lift-off, limiter, pops, impacts
    this.hitCooldown -= dt
    this.bovCooldown -= dt
    this.popCooldown -= dt
    this.shiftCut = Math.max(0, this.shiftCut - dt)
    const gear = car.gear | 0
    if (!this.started) {
      this.prevGear = gear
      this.prevImpact = car.impact || 0
      this.prevThrottle = throttle
      this.started = true
    }
    // The gearbox changes its reported gear after the clutch closes. The
    // cut and the air dump belong at disengagement, before the revs fall.
    const shift=power?.shiftDirection??0
    const change=shift!==0&&this.prevShift===0
    const missed=gear!==this.prevGear&&this.prevShift===0&&shift===0
    if (live && (change||missed) && gear > 0 && this.prevGear > 0) {
      const up = change?shift>0:gear>this.prevGear
      this.shot('shift', up ? 0.158 : 0.104, 0.95 + 0.1 * this.rand(), 0, 'engine')
      if (up && this.load > 0.4) {
        if(!power)this.shiftCut = 0.12 // fallback for scripted RPM traces
        if (this.boost > 0.45 && this.bovCooldown <= 0) {
          this.shot('bov', 0.033 + 0.058 * this.boost, 0.90 + 0.1 * this.rand(), 0, 'engine')
          this.bovCooldown = 0.6
          this.boost *= 0.55
        }
      }
    }
    this.prevGear = gear
    this.prevShift = shift

    const lifted = this.prevThrottle > 0.55 && throttle < 0.25
    if (live && lifted) {
      this.sinceLift = 0
      if (this.boost > 0.45 && this.bovCooldown <= 0) {
        this.shot('bov', 0.045 + 0.091 * this.boost, 0.90 + 0.1 * this.rand(), 0, 'engine')
        this.bovCooldown = 0.8
        this.boost *= 0.3
      }
    }
    this.sinceLift = throttle > 0.3 ? 99 : this.sinceLift + dt
    this.prevThrottle = throttle

    // afterfire pops on the overrun, a few in the first two seconds after a high-rpm lift
    if (live && this.load < 0.1 && rpm > 3600 && this.sinceLift < 2.2 && this.popCooldown <= 0) {
      const lambda = 4.5 * (1 - this.sinceLift / 2.2) * clamp((rpm - 3600) / 3000)
      if (this.rand() < 1 - Math.exp(-lambda * dt)) {
        this.shot('pop', 0.102 + 0.103 * this.rand(), 0.9 + 0.22 * this.rand(), 0, 'engine')
        this.popCooldown = 0.07
      }
    }

    // Physical fuel cut is also captured on replay. Traces recorded
    // without driveline telemetry use a timed limiter above redline.
    if(power){
      this.limiterCut=power.limiter
    }else if (live && rpm >= TUNING.limiterRpm && throttle > 0.5) {
      this.limiterTimer -= dt
      if (this.limiterTimer <= 0) {
        this.limiterCut = !this.limiterCut
        this.limiterTimer = this.limiterCut ? 0.03 : 0.05
      }
    } else {
      this.limiterCut = false
      this.limiterTimer = 0
    }

    // guardrail: a new rise of the impact pulse is a hit; its height picks the weight
    const impact = clamp(car.impact || 0)
    if (live && impact > .145 && impact - this.prevImpact > 0.118 && this.hitCooldown <= 0) {
      const id: ShotId = impact < 0.33 ? 'hit_light' : impact < 0.66 ? 'hit_medium' : 'hit_heavy'
      this.shot(id, 0.11 + 0.42 * impact, 0.93 + 0.12 * this.rand(), clamp(car.lateral * 0.15, -0.5, 0.5), 'world')
      this.hitCooldown = 0.38
    }
    this.prevImpact = impact

    // ----- engine
    const cut = shift>0||this.shiftCut > 0 ? 0.25 : this.limiterCut ? 0.18 : 1
    f.motor.rpm=clamp(rpm,650,8200)
    f.motor.load=live?this.load:0
    // Breath on lift. Retain some overrun as the throttle closes but let
    // it sit behind the tyre noise and the occasional exhaust crackle.
    f.motor.gain=live?running*lerp(.53+.074*u,.81,Math.sqrt(this.load)):0
    f.motor.cut=live?cut:1

    // turbo: spools with rpm under load, dumps when the throttle closes
    const boostTarget = clamp((rpm - 2000) / 3000) * Math.pow(this.load, 1.5) * (cut < 1 ? 0.6 : 1)
    this.boost = power&&live?clamp(power.boost):approach(this.boost, boostTarget, dt, 0.7, 0.25)
    f.loops.turbo.gain = running * dbToGain(TUNING.turboDb) * Math.pow(this.boost, 1.6) * (0.3 + 0.7 * this.load)
    f.loops.turbo.rate = 0.55 + 0.6 * this.boost + 0.15 * u

    // ----- tyres: one intensity picks the character (scrub -> light -> mid -> hard) and the level
    const moving = smoothstep(0.8, 4, speed)
    const slide = Math.max(smoothstep(.039,.27,Math.abs(car.slip||0)),smoothstep(.85,5,Math.abs(car.side||0)),
      controls.handbrake ? 1 : 0,clamp(controls.brake)*.49)
    this.skid = approach(this.skid, clamp(car.skid || 0) * moving * (.22+.78*slide), dt, 0.066, 0.164)
    const I = this.skid
    crossfade(TUNING.tyreSlots, I, this.wTyre, false)
    const tyreLevel = smoothstep(.04,.16,I) * dbToGain(lerp(TUNING.tyreDb[0], TUNING.tyreDb[1], Math.pow(I, 0.7)))
    const slipAbs = Math.abs(car.slip || 0)
    const wob = 0.018 * Math.sin(this.t * 2.3) + 0.012 * Math.sin(this.t * 5.1 + 1.3) + 0.008 * Math.sin(this.t * 11.7)
    const tyreRate = clamp(0.9 + 0.12 * clamp(speed / 40) + 0.08 * clamp(slipAbs / 0.6) + wob, 0.7, 1.3)
    for (let i = 0; i < TYRES.length; i++) {
      const v = f.loops[TYRES[i]]
      v.gain = tyreLevel * this.wTyre[i] * (0.6 + 0.4 * smoothstep(3, 25, speed))
      v.rate = tyreRate * (i === 0 ? 0.95 : 1)
    }
    f.tyrePan = clamp((car.slip || 0) * 0.8, -0.3, 0.3) * I

    // ----- road and air
    const sp = clamp(speed / 50)
    f.loops.rolling.gain =
      smoothstep(0.3, 2, speed) * dbToGain(lerp(TUNING.rollingDb[0], TUNING.rollingDb[1], Math.pow(sp, 0.6))) * (1 - 0.4 * I)
    f.loops.rolling.rate = 0.7 + 0.6 * sp
    f.loops.wind.gain = smoothstep(3, 14, speed) * dbToGain(lerp(TUNING.windDb[0], TUNING.windDb[1], Math.pow(sp, 0.9)))
    f.loops.wind.rate = 0.85 + 0.3 * sp
    f.windCutoff = 500 + 7500 * Math.pow(sp, 1.5)
    this.scrape = approach(this.scrape, live ? smoothstep(0.05, 0.3, impact) * smoothstep(2, 10, speed) : 0, dt, 0.03, 0.15)
    f.loops.scrape.gain = dbToGain(TUNING.scrapeDb) * this.scrape
    f.loops.scrape.rate = 0.8 + 0.4 * clamp(speed / 30)

    // ----- ambience and mode buses
    this.rain = approach(this.rain, live?clamp(rain)*dbToGain(TUNING.rainDb):0, dt, .36, .13)
    f.loops.rain.gain = this.rain
    f.loops.rain.rate = 1
    const target: BusGains =
      mode === 'drive'
        ? { engine: 1, tyres: 1, world: 1, ambience: 1 }
        : { engine: 0, tyres: 0, world: 0, ambience: 0 }
    for (const k of ['engine', 'tyres', 'world', 'ambience'] as const) {
      this.bus[k] = approach(this.bus[k], target[k], dt, .082, .045)
      if(this.bus[k]<1e-5)this.bus[k]=0
      f.bus[k] = this.bus[k]
    }
    return f
  }
}
