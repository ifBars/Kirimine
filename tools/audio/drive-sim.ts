/**
 * A scripted 38 s touge run through the real MixModel (src/audio/mix.ts). Writes the per-frame automation the
 * browser would apply, for tools/audio/offline_mix.py to render with the real bank files.
 *
 *   bun tools/audio/drive-sim.ts <out.json>
 */
import { BANK } from '../../src/audio/bank'
import { Combustion,readKit } from '../../src/audio/combustion.js'
import { resolve } from 'node:path'
import { MixModel, type MixFrame } from '../../src/audio/mix'
import {defaults} from '../../src/audio/levels'
import type { AudioMode } from '../../src/audio/types'
import type { Controls, Vehicle } from '../../src/sim/types'

const FPS = 60
const DT = 1 / FPS
const T_END = 38

const car: Vehicle = {
  s: 0, lateral: 0, yaw: 0, yawRate: 0, forward: 0, side: 0, steer: 0, rpm: 820, gear: 1,
  slip: 0, skid: 0, impact: 0, roll: 0, pitch: 0,
}
const controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t))

// a crude drivetrain: rpm = speed * ratio, wheel radius 0.31 m, final drive 4.3
const RATIOS = [0, 3.3, 2.1, 1.55, 1.2, 1.0]
const rpmFor = (v: number, g: number) => (v / 0.31) * RATIOS[g] * 4.3 * (60 / (2 * Math.PI))

const cues: { t: number; cue: 'select' | 'go' | 'finish' | 'reset' }[] = [
  { t: 1.0, cue: 'select' },
  { t: 2.5, cue: 'go' },
  { t: 34.0, cue: 'finish' },
]
const out: { fps: number; frames: unknown[]; marks: Record<string, number> } = {
  fps: FPS,
  frames: [],
  marks: { go: 2.5, launch: 3, limiter: 9.2, lift: 13.5, drift: 15.5, lightSkid: 20, pull: 22, hit: 25, coast: 26.5, idle: 30, finish: 34, pause: 35.5 },
}

const model = new MixModel(BANK, 7)
const hz=48000, block=hz/FPS
const kit=await Bun.file(resolve(import.meta.dir,'../../public/audio',BANK.engine.file)).arrayBuffer()
const voice=new Combustion(readKit(kit,hz),hz,412301)
const left=new Float32Array(block),right=new Float32Array(block)
const engine=new Float32Array(T_END*hz*2)
let v = 0
let impact = 0
for (let i = 0; i < T_END * FPS; i++) {
  const t = i * DT
  const mode: AudioMode = t < 2.5 ? 'menu' : t < 34 ? 'drive' : t < 35.5 ? 'finish' : t < 37 ? 'pause' : 'finish'
  controls.throttle = 0
  controls.brake = 0
  car.skid = 0
  car.slip = 0
  let rpm = 0
  if (t < 3) {
    rpm = 820 + (t > 2.6 ? 1400 * (t - 2.6) : 0)
  } else if (t < 13.5) {
    // launch and pull through 1-2-3, then hold the limiter in 3rd
    controls.throttle = 1
    const accel = car.gear === 1 ? 7.5 : car.gear === 2 ? 5.0 : 3.4
    v += accel * DT
    if (car.gear < 3 && rpmFor(v, car.gear) > 7000) car.gear += 1
    rpm = Math.max(2200, rpmFor(v, car.gear))
    if (t < 3.5) car.skid = 0.35 * (1 - (t - 3) / 0.5) // launch wheelspin chirp
    if (t > 9.2 && t < 10.0) {
      rpm = 7350 + 60 * Math.sin(t * 70)
      v -= accel * DT
    }
    if (t >= 10 && car.gear === 3) car.gear = 4
    rpm = Math.max(rpm, 2200)
  } else if (t < 15.5) {
    // lift and brake for the hairpin, downshift 4 -> 3
    controls.throttle = 0
    controls.brake = 0.6
    v = Math.max(18, v - 9 * DT)
    if (t > 14.6 && car.gear === 4) car.gear = 3
    rpm = rpmFor(v, car.gear)
    car.skid = 0.18 * Math.min(1, (t - 13.5) / 0.6) // trail-braking scrub
  } else if (t < 20) {
    // the drift: throttle on, full lock, the rear out
    controls.throttle = 0.75 + 0.2 * Math.sin(t * 3)
    v = lerp(18, 21, (t - 15.5) / 4.5)
    rpm = 5600 + 300 * Math.sin(t * 2.2)
    car.skid = lerp(0.3, 0.9, (t - 15.5) / 1.2)
    car.slip = 0.55
  } else if (t < 22) {
    controls.throttle = 0.6
    v += 1.5 * DT
    rpm = rpmFor(v, 3)
    car.skid = lerp(0.45, 0.1, (t - 20) / 2)
    car.slip = -0.15
  } else if (t < 25) {
    controls.throttle = 1
    v += 3.0 * DT
    rpm = Math.min(7300, rpmFor(v, 3))
  } else if (t < 26.5) {
    // into the guardrail at speed: a big hit, a scrape, then off the rail
    controls.throttle = t < 25.3 ? 0 : 0.2
    v = Math.max(14, v - 14 * DT)
    rpm = rpmFor(v, 3)
    if (t < 25 + DT * 1.5) impact = 0.85
    car.skid = t < 25.6 ? 0.55 : 0.2
    car.slip = 0.3
  } else if (t < 30) {
    controls.throttle = 0
    controls.brake = 0.4
    v = Math.max(0, v - 4.5 * DT)
    if (car.gear > 1 && rpmFor(v, car.gear) < 1700) car.gear -= 1
    rpm = Math.max(900, rpmFor(v, car.gear))
    car.skid = t < 28 ? 0.12 : 0
  } else {
    v = Math.max(0, v - 4 * DT)
    rpm = lerp(rpmFor(v, 1), 820, (t - 30) / 1.0)
    rpm = Math.max(820, Math.min(rpm, 2000))
  }
  impact = t >= 25 && t < 25.8 ? Math.max(impact * Math.exp(-DT / 0.25), 0.28) : impact * Math.exp(-DT / 0.12)
  car.impact = impact
  car.rpm = rpm
  car.forward = v
  car.side = car.slip * v * 0.5
  for (const c of cues) if (Math.abs(c.t - t) < DT / 2) out.frames.push({ t, cue: model.cue(c.cue) })
  const f: MixFrame = model.step(car, controls, DT, mode)
  voice.setControl({...f.motor,six:!process.argv.includes('--four'),rate:1})
  voice.render(left,right)
  for(let j=0;j<block;j++){
    engine[(i*block+j)*2]=left[j]
    engine[(i*block+j)*2+1]=right[j]
  }
  out.frames.push({
    t,
    rpm,
    speed: v,
    motor:{...f.motor},
    loops: Object.fromEntries(Object.entries(f.loops).map(([k, x]) => [k, [x.gain, x.rate]])),
    tyrePan: f.tyrePan,
    windCutoff: f.windCutoff,
    bus: { ...f.bus },
    shots: f.shots.map((s) => ({ ...s })),
  })
}
const path = process.argv[2]
if (!path) throw new Error('usage: bun tools/audio/drive-sim.ts <out.json>')
await Bun.write(path, JSON.stringify({...out,levels:defaults}))
await Bun.write(path+'.f32',engine)
const shots = (out.frames as { shots?: { id: string }[]; cue?: { id: string } }[]).flatMap((f) => f.shots ?? (f.cue ? [f.cue] : []))
const counts: Record<string, number> = {}
for (const s of shots) counts[s.id] = (counts[s.id] ?? 0) + 1
console.log(`wrote ${path}: ${T_END * FPS} frames; one-shots`, counts)
