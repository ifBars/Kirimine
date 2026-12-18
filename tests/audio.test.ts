import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BANK } from '../src/audio/bank'
import { Combustion, readKit } from '../src/audio/combustion.js'
import { defaults, mixLevels } from '../src/audio/levels'
import { listen } from '../src/audio/space'
import { Course } from '../src/sim/course'
import { MixModel, crossfade } from '../src/audio/mix'
import type { Controls, Vehicle } from '../src/sim/types'

const car = (o: Partial<Vehicle> = {}): Vehicle => ({
  s: 0, lateral: 0, yaw: 0, yawRate: 0, forward: 0, side: 0, steer: 0, rpm: 820, gear: 1,
  slip: 0, skid: 0, impact: 0, roll: 0, pitch: 0, ...o,
})
const ctl = (o: Partial<Controls> = {}): Controls => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, ...o })
const run = (m: MixModel, c: Vehicle, k: Controls, seconds: number, mode: 'menu' | 'drive' | 'pause' | 'finish' = 'drive') => {
  let f = m.step(c, k, 1 / 60, mode)
  for (let i = 1; i < seconds * 60; i++) f = m.step(c, k, 1 / 60, mode)
  return f
}

describe('bank', () => {
  test('every referenced file exists in public/audio and loop windows are sane', () => {
    const dir = join(import.meta.dir, '..', 'public', 'audio')
    const loops = Object.values(BANK.loops)
    for (const l of loops) {
      expect(existsSync(join(dir, l.file))).toBe(true)
      expect(l.loopEnd - l.loopStart).toBeGreaterThan(0.5)
      expect(l.loopStart).toBeGreaterThan(0.05)
    }
    for (const takes of Object.values(BANK.shots)) for (const s of takes) expect(statSync(join(dir, s.file)).size).toBeGreaterThan(1000)
    const all=[BANK.engine.file,...loops.map(v=>v.file),...Object.values(BANK.shots).flat().map(v=>v.file)]
    expect(readdirSync(dir).sort()).toEqual(all.sort())
  })
  const bytes=new Uint8Array(readFileSync(join(import.meta.dir,'..','public','audio',BANK.engine.file))).buffer
  test('ignition kernels are complete, nonempty and reject a truncated file',()=>{
    const grains=readKit(bytes,48000)
    expect(grains).toHaveLength(66)
    for(const grain of grains){
      expect(grain).toHaveLength(3072)
      expect(grain.some(v=>Math.abs(v)>.001)).toBe(true)
    }
    expect(()=>readKit(bytes.slice(0,-4),48000)).toThrow()
  })
  for (const rate of [44100,48000]) for (const six of [false,true]) {
    test(`${six?6:4} cylinder ignition follows crank speed at ${rate} Hz without clipping`,()=>{
      const motor=new Combustion(readKit(bytes,rate),rate,173)
      const left=new Float32Array(rate),right=new Float32Array(rate)
      let previous=0
      for(const rpm of [900,3200,6000,7400]){
        motor.setControl({rpm,gain:.81,load:rpm===900?0:1,rate:1,six,cut:1})
        motor.render(left.subarray(0,rate/2),right.subarray(0,rate/2))
        previous=motor.ticks
        motor.render(left,right)
        expect(motor.pitch).toBeCloseTo(rpm,2)
        expect(Math.abs((motor.ticks-previous)-rpm/120*(six?6:4))).toBeLessThan(6)
        expect(left.every(v=>Number.isFinite(v)&&Math.abs(v)<1)).toBe(true)
        expect(right.every(v=>Number.isFinite(v)&&Math.abs(v)<1)).toBe(true)
        expect(left.some((v,i)=>Math.abs(v-right[i])>.005)).toBe(true)
      }
    })
  }
})

describe('crossfade', () => {
  test('equal power between neighbours, clamped at the ends', () => {
    const w = [0, 0, 0]
    for (const x of [500, 1500, 2100, 3000, 4000, 9000]) {
      crossfade([1500, 3000, 4500], x, w)
      expect(w.reduce((a, b) => a + b * b, 0)).toBeCloseTo(1, 6)
      expect(w.filter((v) => v > 0).length).toBeLessThanOrEqual(2)
    }
  })
})

describe('MixModel', () => {
  test('rpm and throttle drive the firing model and an upshift interrupts combustion', () => {
    const m = new MixModel(BANK)
    const f = run(m, car({ rpm: 5000, forward: 30, gear: 3 }), ctl({ throttle: 1 }), 1)
    expect(f.motor.rpm).toBe(5000)
    expect(f.motor.load).toBeGreaterThan(.99)
    expect(f.motor.gain).toBeGreaterThan(.2)
    expect(f.motor.cut).toBe(1)
    const shift=m.step(car({rpm:4800,forward:30,gear:4}),ctl({throttle:1}),1/60,'drive')
    expect(shift.motor.cut).toBeLessThan(.4)
    expect(shift.shots.some(s=>s.id==='shift')).toBe(true)
    expect(run(m,car({rpm:3700,forward:30,gear:4}),ctl({throttle:1}),.2).motor.cut).toBe(1)
  })

  test('lifting off swaps load for overrun, dumps boost (BOV) and can pop', () => {
    const m = new MixModel(BANK, 3)
    run(m, car({ rpm: 6000, forward: 35, gear: 3 }), ctl({ throttle: 1 }), 2)
    const shots: string[] = []
    let f = m.step(car({ rpm: 6000, forward: 35, gear: 3 }), ctl({ throttle: 0 }), 1 / 60, 'drive')
    shots.push(...f.shots.map((s) => s.id))
    for (let i = 0; i < 90; i++) {
      f = m.step(car({ rpm: 6000 - i * 20, forward: 35, gear: 3 }), ctl({ throttle: 0 }), 1 / 60, 'drive')
      shots.push(...f.shots.map((s) => s.id))
    }
    expect(shots).toContain('bov')
    expect(shots).toContain('pop')
    expect(f.motor.load).toBeLessThan(.01)
  })

  test('tyres are silent at rest and rise with skid; character moves to the hard loop', () => {
    const m = new MixModel(BANK)
    const rest = run(m, car({ skid: 1, forward: 0 }), ctl(), 0.5)
    expect(rest.loops.tyre_hard.gain + rest.loops.tyre_mid.gain).toBeLessThan(1e-3)
    const light = run(m, car({ skid: 0.35, forward: 20, slip: 0.2 }), ctl({ throttle: 0.5 }), 1)
    const lightSum = light.loops.tyre_light.gain + light.loops.tyre_mid.gain + light.loops.tyre_hard.gain
    const hardLevel = run(m, car({ skid: 0.95, forward: 20, slip: 0.6 }), ctl({ throttle: 0.8 }), 1)
    expect(hardLevel.loops.tyre_hard.gain).toBeGreaterThan(hardLevel.loops.tyre_light.gain)
    expect(hardLevel.loops.tyre_hard.gain + hardLevel.loops.tyre_mid.gain).toBeGreaterThan(lightSum)
  })

  test('a guardrail impact fires one hit sized by the pulse', () => {
    const m = new MixModel(BANK)
    run(m, car({ forward: 25 }), ctl({ throttle: 0.5 }), 0.5)
    const hits: string[] = []
    let impact = 0.8
    for (let i = 0; i < 30; i++) {
      const f = m.step(car({ forward: 25, impact }), ctl({ throttle: 0.5 }), 1 / 60, 'drive')
      hits.push(...f.shots.filter((s) => s.id.startsWith('hit')).map((s) => s.id))
      impact *= 0.85
    }
    expect(hits).toEqual(['hit_heavy'])
  })

  test('weather sound only follows falling rain and is attenuated under the gallery',()=>{
    const m=new MixModel(BANK)
    const course=new Course()
    const wet=(s:number)=>listen(course,car({s}),true,'driver',null,0,1,1)
    expect(wet(2090).rain).toBeLessThan(.03)
    expect(wet(2118).rain).toBe(1)
    expect(run(m,car({forward:23}),ctl(),1).loops.rain.gain).toBe(0)
    const frame=m.step(car({forward:20}),ctl(),.1,'drive',wet(350).rain)
    expect(frame.loops.rain.gain).toBeGreaterThan(.01)
    expect(run(m,car(),ctl(),1).loops.rain.gain).toBeLessThan(.0001)
  })
  test('sound settings clamp invalid gains and remember a completely muted channel',()=>{
    expect(mixLevels({road:0,rival:1.34,tyres:-1,weather:NaN})).toEqual({...defaults,road:0,rival:1,tyres:0})
  })
  test('pause, finish and menu fade every driving bus to silence', () => {
    const m = new MixModel(BANK)
    for(const mode of ['menu','finish','pause'] as const) {
      run(m,car({rpm:5200,forward:31,skid:.9}),ctl({throttle:1}),1)
      const p=run(m,car({rpm:5200,forward:31,skid:.9}),ctl({throttle:1}),.65,mode)
      expect(Object.values(p.bus)).toEqual([0,0,0,0])
      expect(p.shots).toHaveLength(0)
    }
  })

  test('bad input never produces NaN', () => {
    const m = new MixModel(BANK)
    const f = m.step(car({ rpm: NaN, forward: NaN, skid: NaN, impact: NaN }), ctl({ throttle: NaN }), NaN, 'drive')
    const values = [...Object.values(f.motor),...Object.values(f.loops).flatMap((v) => [v.gain, v.rate])]
    expect(values.every(Number.isFinite)).toBe(true)
  })
})
