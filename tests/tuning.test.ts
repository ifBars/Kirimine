import { describe, expect, test } from 'bun:test'
import { Course } from '../src/sim/course'
import type { Controls, Track, Vehicle } from '../src/sim/types'
import {
  VEHICLE_SPEC,
  createVehicle,
  readVehicleTelemetry,
  readVehicleTune,
  setVehicleTune,
  stepVehicle,
} from '../src/sim/vehicle'
import { STOCK_CAR, TUNE_LIMITS, stockTune, tuneSpecs, validateTune, type Tune } from '../src/sim/tuning'

const DT = 1 / 120
const KMH = 1 / 3.6
const rad = Math.PI / 180

function flat(curvature = 0, halfWidth = 60): Track {
  return { length: 1e6, sample: () => ({ curvature, grade: 0, bank: 0, halfWidth }) }
}
function controls(o: Partial<Controls>): Controls {
  return { throttle: 0, brake: 0, steer: 0, handbrake: false, ...o }
}
function tuned(tune: Partial<Tune>, speed = 0, s = 0, lateral = 0): Vehicle {
  const car = createVehicle(s, lateral, speed)
  setVehicleTune(car, validateTune(tune))
  return car
}

/** Seconds from 80 to 130 km/h at full throttle on a level road. */
function rollOn(tune: Partial<Tune>): number {
  const car = tuned(tune, 80 * KMH)
  const road = flat()
  let time = 0
  while (time < 20 && car.forward < 130 * KMH) {
    stepVehicle(car, controls({ throttle: 1 }), road, DT)
    time += DT
  }
  return time
}

/** Metres to stop from 100 km/h at full pedal on a level road. */
function stopping(tune: Partial<Tune>): number {
  const car = tuned(tune, 100 * KMH)
  const road = flat()
  for (let i = 0; i < 1200 && car.forward > 0.3; i++) stepVehicle(car, controls({ brake: 1 }), road, DT)
  return car.s
}

/** Holds a constant-radius line at `speed` for 6 s; returns the car (or null if it could not). */
function holdCircle(tune: Partial<Tune>, speed: number, radius = 40): Vehicle | null {
  const road = flat(1 / radius)
  const car = tuned(tune, speed)
  for (let i = 0; i < 720; i++) {
    const steer = Math.max(-1, Math.min(1, 0.3 * (speed / radius) + 0.1 - 0.5 * car.lateral - 2 * car.yaw - 0.3 * car.yawRate))
    const throttle = Math.max(0, Math.min(1, (speed - car.forward) * 0.6 + 0.25))
    stepVehicle(car, controls({ throttle, steer }), road, DT)
  }
  return Math.abs(car.lateral) < 2 && car.forward > speed - 1.5 ? car : null
}

/** Highest speed (0.25 m/s steps) the car holds on a 40 m circle. */
function cornerSpeed(tune: Partial<Tune>): number {
  let best = 0
  for (let v = 15; v < 30; v += 0.25) {
    if (!holdCircle(tune, v)) break
    best = v
  }
  return best
}

/** A scripted mix of throttle, brake, steering and handbrake: exercises every subsystem. */
function drive(car: Vehicle, track: Track, seconds: number, response: Controls['response'] = 'road'): number[] {
  const trace: number[] = []
  for (let i = 0; i < seconds * 120; i++) {
    const t = i / 120
    stepVehicle(car, {
      response,
      throttle: Math.sin(t * 0.7) > -0.3 ? 1 : 0.2,
      brake: Math.sin(t * 0.7) < -0.6 ? 1 : 0,
      steer: Math.sin(t * 0.9) * 0.8 + (t % 17 < 1 ? -1 : 0),
      handbrake: t % 11 < 0.4,
    }, track, DT)
    const tel = readVehicleTelemetry(car)
    trace.push(car.s, car.lateral, car.yaw, car.forward, car.side, car.rpm, car.gear, car.roll, car.pitch, car.skid,
      tel.boost, tel.wheelSpeed, tel.driftMode, tel.wheelSpin)
  }
  return trace
}

const MAXED: Partial<Tune> = { engine: 2, tyres: 2, brakes: 2, weight: 2 }

describe('validateTune', () => {
  test('fills stock values and keeps a valid tune exactly', () => {
    expect(validateTune()).toEqual({ ...stockTune })
    expect(validateTune(null)).toEqual({ ...stockTune })
    expect(validateTune({})).toEqual({ ...stockTune })
    const full: Tune = { engine: 2, tyres: 1, brakes: 2, weight: 1, finalDrive: 107.5, frontPsi: 30, rearPsi: 34.5, brakeBias: 64, suspension: 118 }
    expect(validateTune(full)).toEqual(full)
    expect(stockTune).toEqual({ engine: 0, tyres: 0, brakes: 0, weight: 0, finalDrive: 100, frontPsi: 32, rearPsi: 32, brakeBias: 68, suspension: 100 })
    expect(Object.isFrozen(stockTune)).toBe(true)
  })

  test('upgrade levels are a strict enum', () => {
    for (const bad of [3, -1, 1.5, NaN, Infinity, '1', true, null, {}, []]) {
      const tune = validateTune({ engine: bad, tyres: bad, brakes: bad, weight: bad } as unknown as Partial<Tune>)
      expect([tune.engine, tune.tyres, tune.brakes, tune.weight]).toEqual([0, 0, 0, 0])
    }
  })

  test('numbers are clamped into bounds and non-finite or non-numbers fall back to stock', () => {
    const low = validateTune({ finalDrive: 1, frontPsi: -5, rearPsi: 0, brakeBias: 10, suspension: 0 })
    const high = validateTune({ finalDrive: 900, frontPsi: 99, rearPsi: 40, brakeBias: 99, suspension: 1e9 })
    for (const key of Object.keys(TUNE_LIMITS) as (keyof typeof TUNE_LIMITS)[]) {
      expect(low[key]).toBe(TUNE_LIMITS[key].min)
      expect(high[key]).toBe(TUNE_LIMITS[key].max)
    }
    const junk = validateTune({ finalDrive: NaN, frontPsi: Infinity, rearPsi: '30', brakeBias: undefined, suspension: null } as unknown as Partial<Tune>)
    expect(junk).toEqual({ ...stockTune })
    expect(TUNE_LIMITS.brakeBias).toEqual({ min: 60, max: 76, stock: 68 })
  })

  test('does not mutate or alias its input', () => {
    const input = { engine: 1, finalDrive: 200 } as Partial<Tune>
    const out = validateTune(input)
    expect(input).toEqual({ engine: 1, finalDrive: 200 })
    expect(out.finalDrive).toBe(115)
    expect(out).not.toBe(input)
  })
})

describe('tuneSpecs', () => {
  test('stock numbers match the simulated car', () => {
    expect(STOCK_CAR.mass).toBe(VEHICLE_SPEC.mass)
    expect(tuneSpecs(stockTune)).toEqual({ mass: 1280, power: 297, grip: 100, braking: 100 })
  })

  test('each upgrade step improves its own figure', () => {
    const at = (key: 'engine' | 'tyres' | 'brakes' | 'weight', level: 0 | 1 | 2) => tuneSpecs(validateTune({ [key]: level }))
    expect(at('engine', 1).power).toBeGreaterThan(at('engine', 0).power)
    expect(at('engine', 2).power).toBeGreaterThan(at('engine', 1).power + 30)
    expect(at('tyres', 1).grip).toBeGreaterThan(104)
    expect(at('tyres', 2).grip).toBeGreaterThan(at('tyres', 1).grip + 4)
    expect(at('brakes', 2).braking).toBeGreaterThan(at('brakes', 1).braking)
    expect(at('brakes', 1).braking).toBeGreaterThan(100)
    expect([at('weight', 1).mass, at('weight', 2).mass]).toEqual([1230, 1170])
    // Off-optimum pressures cost grip either way.
    expect(tuneSpecs(validateTune({ frontPsi: 26 })).grip).toBeLessThan(100)
    expect(tuneSpecs(validateTune({ frontPsi: 38 })).grip).toBeLessThan(100)
  })
})

describe('setVehicleTune', () => {
  const pass = new Course()

  test('a stock tune changes nothing, bit for bit', () => {
    for (const response of ['road', 'sport', 'smooth'] as const) {
      const plain = createVehicle(5, -1.6, 20)
      const fitted = createVehicle(5, -1.6, 20)
      setVehicleTune(fitted, stockTune)
      setVehicleTune(fitted, validateTune({}))
      expect(drive(fitted, pass, 40, response)).toEqual(drive(plain, pass, 40, response))
    }
    expect(readVehicleTune(createVehicle())).toEqual({ ...stockTune })
  })

  test('tunes are per car and deterministic; an untuned car beside a tuned one stays stock', () => {
    const tune = validateTune({ ...MAXED, finalDrive: 110, frontPsi: 30, rearPsi: 34, brakeBias: 64, suspension: 120 })
    const alone = drive(createVehicle(5, -1.6, 20), pass, 20)
    const a = createVehicle(5, -1.6, 20)
    const b = createVehicle(5, 1.6, 20)
    const c = createVehicle(5, 1.6, 20)
    setVehicleTune(b, tune)
    setVehicleTune(c, tune)
    const ta: number[] = []
    const tb: number[] = []
    // Interleave the cars frame by frame, as the stage does with the rival.
    for (let i = 0; i < 20 * 120; i++) {
      const t = i / 120
      const input = { throttle: Math.sin(t * 0.7) > -0.3 ? 1 : 0.2, brake: Math.sin(t * 0.7) < -0.6 ? 1 : 0,
        steer: Math.sin(t * 0.9) * 0.8 + (t % 17 < 1 ? -1 : 0), handbrake: t % 11 < 0.4, response: 'road' as const }
      stepVehicle(a, input, pass, DT)
      stepVehicle(b, input, pass, DT)
      const tel = readVehicleTelemetry(a)
      ta.push(a.s, a.lateral, a.yaw, a.forward, a.side, a.rpm, a.gear, a.roll, a.pitch, a.skid, tel.boost, tel.wheelSpeed, tel.driftMode, tel.wheelSpin)
      tb.push(b.s, b.lateral, b.forward, b.rpm)
    }
    expect(ta).toEqual(alone)
    const tc: number[] = []
    const replay = drive(c, pass, 20)
    for (let i = 0; i < replay.length; i += 14) tc.push(replay[i], replay[i + 1], replay[i + 3], replay[i + 5])
    expect(tc).toEqual(tb)
    expect(readVehicleTune(b)).toEqual(tune)
    expect(readVehicleTune(a)).toEqual({ ...stockTune })
  })

  test('survives the NaN safety net and validates garbage input', () => {
    const car = tuned({ engine: 2, weight: 2 }, 20)
    car.forward = NaN
    stepVehicle(car, controls({ throttle: 1 }), flat(), DT)
    expect(Number.isFinite(car.s) && car.forward === 0).toBe(true)
    expect(readVehicleTune(car).engine).toBe(2)
    const odd = createVehicle(0, 0, 15)
    setVehicleTune(odd, { engine: 7, finalDrive: NaN, frontPsi: 1e9 } as unknown as Tune)
    expect(readVehicleTune(odd)).toEqual({ ...stockTune, frontPsi: 38 })
  })

  test('re-syncs the engine of a rolling car to the new final drive', () => {
    const car = createVehicle(0, 0, 30)
    const gear = car.gear
    const rpm = car.rpm
    setVehicleTune(car, validateTune({ finalDrive: 112 }))
    expect(car.gear).toBe(gear)
    expect(car.rpm / rpm).toBeCloseTo(1.12, 6)
  })
})

describe('measured effects', () => {
  test('engine and lightening upgrades quicken the 80-130 km/h pull', () => {
    const stock = rollOn({})
    expect(rollOn({ engine: 1 })).toBeLessThan(stock * 0.96)
    expect(rollOn({ engine: 2 })).toBeLessThan(stock * 0.9)
    expect(rollOn({ weight: 2 })).toBeLessThan(stock * 0.96)
    expect(rollOn(MAXED)).toBeLessThan(stock * 0.82)
  })

  test('tyres, brakes and bias shorten the stop from 100 km/h as tuneSpecs predicts', () => {
    const stock = stopping({})
    expect(stock).toBeGreaterThan(38)
    expect(stock).toBeLessThan(44)
    for (const tune of [{ tyres: 1 }, { tyres: 2 }, { brakes: 1 }, { brakes: 2 }, { brakeBias: 60 }, { brakeBias: 76 }, { frontPsi: 26, rearPsi: 26 }, MAXED] as Partial<Tune>[]) {
      const measured = (100 * stock) / stopping(tune)
      expect(Math.abs(measured - tuneSpecs(validateTune(tune)).braking)).toBeLessThan(2)
    }
    expect(stopping({ tyres: 2 })).toBeLessThan(stock * 0.92)
    expect(stopping({ brakes: 2 })).toBeLessThan(stock * 0.985)
    expect(stopping({ brakeBias: 60 })).toBeLessThan(stopping({ brakeBias: 76 }) - 2)
  })

  test('tyres raise and bad pressures lower the cornering limit', () => {
    const stock = cornerSpeed({})
    expect(cornerSpeed({ tyres: 2 })).toBeGreaterThanOrEqual(stock + 0.75)
    expect(cornerSpeed({ frontPsi: 38 })).toBeLessThan(stock)
  })

  test('stiffer suspension rolls less on the same circle', () => {
    const roll = (suspension: number) => Math.abs(holdCircle({ suspension }, 16)!.roll)
    const soft = roll(75)
    const stock = roll(100)
    const stiff = roll(130)
    expect(stock).toBeGreaterThan(1.5 * rad)
    expect(soft).toBeGreaterThan(stock * 1.2)
    expect(stiff).toBeLessThan(stock * 0.85)
  })

  test('final drive scales engine speed per gear and trades top speed', () => {
    const rpmAt = (finalDrive: number) => {
      const car = tuned({ finalDrive }, 20)
      const tel = readVehicleTelemetry(car)
      expect(tel.wheelSpeed).toBe(20)
      return { gear: car.gear, rpm: car.rpm }
    }
    const stock = rpmAt(100)
    const short = rpmAt(115)
    expect(short.gear).toBe(stock.gear)
    expect(short.rpm / stock.rpm).toBeCloseTo(1.15, 6)
    const topSpeed = (finalDrive: number) => {
      const car = tuned({ finalDrive })
      for (let i = 0; i < 120 * 40; i++) stepVehicle(car, controls({ throttle: 1 }), flat(), DT)
      return car.forward
    }
    expect(topSpeed(115)).toBeLessThan(topSpeed(100) - 5)
  })
})

describe('stability under combinations', () => {
  const pass = new Course()
  const combos: Partial<Tune>[] = [
    { ...MAXED, finalDrive: 115, suspension: 130 },
    { engine: 2, brakes: 2, weight: 2, finalDrive: 115, frontPsi: 38, rearPsi: 26, brakeBias: 60, suspension: 130 },
    { tyres: 2, frontPsi: 26, rearPsi: 38, brakeBias: 76, suspension: 75, finalDrive: 85 },
    { engine: 2, tyres: 2, frontPsi: 38, rearPsi: 26, suspension: 75 },
  ]
  // Same digital handbrake entries as the handling suite, without driver corrections.
  const entries = [[0, 105, 5, 22, 0.125, 0], [4, 74, 1, 7, 0.2, 0], [5, 57, 8, 22, 0.2, 0], [13, 77, 6, 22, 0.125, 0], [23, 57, 4, 22, 0.125, -1.6]]

  test.each(combos.map((tune, i) => [i, tune] as const))('combo %i: handbrake drifts stay controlled and straighten out', (_, tune) => {
    for (const [index, speed, entry, release, tap, lane] of entries) {
      const bend = pass.bends[index]
      const direction = Math.sign(bend.angle)
      const car = tuned(tune, speed / 3.6, bend.start + entry, lane * direction)
      let peak = 0
      for (let i = 0; i < 1200 && car.s < bend.end + 8; i++) {
        const pull = i * DT < tap
        stepVehicle(car, { steer: car.s < bend.end - release ? direction : 0, throttle: pull ? 0 : 1, brake: 0, handbrake: pull, response: 'road' }, pass, DT)
        peak = Math.max(peak, -direction * car.slip)
      }
      expect(car.s).toBeGreaterThanOrEqual(bend.end + 8)
      expect(peak / rad).toBeGreaterThan(25)
      expect(peak / rad).toBeLessThan(52)
      expect(Math.abs(car.slip / rad)).toBeLessThan(14)
    }
  })

  test.each(combos.map((tune, i) => [i, tune] as const))('combo %i: grip mode braking and lifting mid-corner stays tidy', (_, tune) => {
    for (const index of [0, 4, 5, 12, 18]) {
      const bend = pass.bends[index]
      const direction = Math.sign(bend.angle)
      const car = tuned(tune, 22, bend.start - 20)
      let worst = 0
      for (let i = 0; i < 600; i++) {
        const t = i * DT
        stepVehicle(car, { steer: car.s > bend.start - 5 && car.s < bend.end ? direction * 0.7 : 0,
          throttle: t < 1 || t >= 1.8 ? 1 : 0, brake: t >= 1 && t < 1.8 ? 1 : 0, handbrake: false, response: 'road' }, pass, DT)
        worst = Math.max(worst, Math.abs(car.slip))
        expect(Number.isFinite(car.s + car.forward + car.yawRate + car.roll + car.pitch)).toBe(true)
      }
      expect(readVehicleTelemetry(car).driftMode).toBe(0)
      expect(worst / rad).toBeLessThan(14)
    }
  })
})
