import { describe, expect, test } from 'bun:test'
import { Course } from '../src/sim/course'
import type { Controls, RoadSample, Track, Vehicle } from '../src/sim/types'
import {
  VEHICLE_SPEC,
  createVehicle,
  readVehicleTelemetry,
  steeringLock,
  stepVehicle,
} from '../src/sim/vehicle'

const DT = 1 / 120
const HZ = 120

// ---------------------------------------------------------------------------------------------
// Synthetic roads

function road(o: Partial<RoadSample & { length: number }> = {}): Track {
  const sample: RoadSample = {
    curvature: o.curvature ?? 0,
    grade: o.grade ?? -0.055,
    bank: o.bank ?? 0,
    halfWidth: o.halfWidth ?? 4.3,
  }
  return { length: o.length ?? 100_000, sample: () => ({ ...sample }) }
}

/** A downhill pass: straights and bends from R20 hairpins to R150 sweepers, banked into turns. */
function touge(): Track {
  // [straight before, radius, sweep in degrees (positive = right)]
  const plan: [number, number, number][] = [
    [60, 60, 70], [35, 25, -150], [50, 120, 40], [30, 20, 170], [70, 150, -35],
    [35, 45, 90], [30, 80, -60], [40, 30, 120], [25, 55, -80], [45, 22, -160],
    [60, 100, 50], [30, 35, -110], [80, 140, 30], [30, 26, 140], [70, 0, 0],
  ]
  const ramp = 12
  const bends: { start: number; end: number; k: number }[] = []
  let s = 0
  for (const [straight, radius, sweep] of plan) {
    s += straight
    if (!radius) continue
    const arc = (Math.abs(sweep) * Math.PI * radius) / 180
    bends.push({ start: s, end: s + arc + ramp, k: Math.sign(sweep) / radius })
    s += arc + ramp
  }
  const length = s
  const curvature = (x: number) => {
    for (const b of bends) {
      if (x >= b.start && x <= b.end) return b.k * Math.min(1, (x - b.start) / ramp, (b.end - x) / ramp)
    }
    return 0
  }
  return {
    length,
    sample(x: number): RoadSample {
      const at = Math.min(length, Math.max(0, x))
      const k = curvature(at)
      return {
        curvature: k,
        grade: -0.055 + 0.015 * Math.sin(at / 90),
        bank: -Math.max(-0.055, Math.min(0.055, k * 1.6)),
        halfWidth: 4.3,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Helpers

const controls = (c: Partial<Controls> = {}): Controls => ({
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  ...c,
})
const speedOf = (car: Vehicle) => Math.hypot(car.forward, car.side)
const extent = (yaw: number) =>
  (VEHICLE_SPEC.length / 2) * Math.abs(Math.sin(yaw)) + (VEHICLE_SPEC.width / 2) * Math.abs(Math.cos(yaw))

function run(car: Vehicle, track: Track, seconds: number, drive: (t: number, car: Vehicle) => Controls): void {
  const steps = Math.round(seconds * HZ)
  for (let i = 0; i < steps; i++) stepVehicle(car, drive(i * DT, car), track, DT)
}

/** Lane-keeping driver: pure pursuit on the centre line plus curvature-aware speed planning. */
function driver(car: Vehicle, track: Track, cruise: number, lane = 0, lateralGrip = 6.5): Controls {
  const speed = Math.max(speedOf(car), 1)
  const look = 6 + speed * 0.5
  let heading = 0
  let offset = 0
  const n = 12
  for (let i = 0; i < n; i++) {
    const d = (look * (i + 0.5)) / n
    heading += track.sample(car.s + d).curvature * (look / n)
    offset += Math.sin(heading) * (look / n)
  }
  const error = Math.atan2(offset + lane - car.lateral, look) - car.yaw
  const wanted = Math.atan((2 * VEHICLE_SPEC.wheelbase * Math.sin(error)) / look)
  const steer = Math.max(-1, Math.min(1, wanted / steeringLock(car.forward)))
  let target = cruise
  for (let d = 0; d <= 90; d += 5) {
    const k = Math.abs(track.sample(car.s + d).curvature)
    if (k > 1e-6) target = Math.min(target, Math.sqrt(lateralGrip / k + 2 * 6 * d))
  }
  const dv = target - speed
  return controls({
    steer,
    throttle: Math.max(0, Math.min(1, dv * 0.8)),
    brake: Math.max(0, Math.min(1, -dv * 0.5)),
  })
}

function lcg(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function expectSane(car: Vehicle, track: Track): void {
  for (const key of Object.keys(car) as (keyof Vehicle)[]) expect(Number.isFinite(car[key])).toBe(true)
  const half = track.sample(car.s).halfWidth
  expect(Math.abs(car.lateral) + extent(car.yaw)).toBeLessThanOrEqual(half + 1e-6)
  expect(car.s).toBeGreaterThanOrEqual(0)
  expect(car.s).toBeLessThanOrEqual(track.length)
  expect(Math.abs(car.yaw)).toBeLessThanOrEqual(Math.PI + 1e-9)
  expect(car.rpm).toBeGreaterThanOrEqual(700)
  expect(car.rpm).toBeLessThanOrEqual(7800)
  expect(car.skid).toBeGreaterThanOrEqual(0)
  expect(car.skid).toBeLessThanOrEqual(1)
  expect(car.impact).toBeGreaterThanOrEqual(0)
  expect(car.impact).toBeLessThanOrEqual(1)
  expect(Math.abs(car.roll)).toBeLessThanOrEqual(0.15)
  expect(Math.abs(car.pitch)).toBeLessThanOrEqual(0.1)
  expect([-1, 1, 2, 3, 4, 5]).toContain(car.gear)
}

/** Handbrake into a right-hand slide, then hold it with steering and throttle. */
function enterDrift(car: Vehicle, track: Track, hold: (car: Vehicle) => Controls, seconds: number) {
  const slips: number[] = []
  let peak = 0
  let slowest = Infinity
  run(car, track, seconds, (t, c) => {
    if (t > 1.5) slips.push(Math.abs(c.slip))
    peak = Math.max(peak, Math.abs(c.slip))
    slowest = Math.min(slowest, speedOf(c))
    return t < 0.3 ? controls({ steer: 1, handbrake: true }) : hold(c)
  })
  const mean = slips.reduce((a, b) => a + b, 0) / slips.length
  return { mean, peak, slowest }
}

// ---------------------------------------------------------------------------------------------

describe('vehicle: rest, launch and braking', () => {
  test('starts at rest, idling in first gear', () => {
    const car = createVehicle()
    expect(car).toMatchObject({ s: 0, lateral: -1.6, yaw: 0, forward: 0, side: 0, gear: 1, impact: 0 })
    expect(car.rpm).toBe(VEHICLE_SPEC.idleRpm)
    const placed = createVehicle(120, 1.2)
    expect(placed.s).toBe(120)
    expect(placed.lateral).toBe(1.2)
  })

  test('idles in place on the downhill grade with no input', () => {
    const track = road()
    const car = createVehicle(50, 0)
    run(car, track, 3, () => controls())
    expect(Math.abs(car.s - 50)).toBeLessThan(0.05)
    expect(car.forward).toBe(0)
    expect(car.gear).toBe(1)
    expect(car.rpm).toBeGreaterThan(850)
    expect(car.rpm).toBeLessThan(950)
  })

  test('launches, shifts up through the gears and tracks straight', () => {
    const track = road({ halfWidth: 30 })
    const car = createVehicle(10, 0)
    let to100 = -1
    let lastGear = 1
    let minRpm = Infinity
    let maxRpm = 0
    let pitchSeen = 0
    run(car, track, 12, (t, c) => {
      if (to100 < 0 && speedOf(c) * 3.6 >= 100) to100 = t
      expect(c.gear).toBeGreaterThanOrEqual(lastGear)
      lastGear = c.gear
      minRpm = Math.min(minRpm, c.rpm)
      maxRpm = Math.max(maxRpm, c.rpm)
      pitchSeen = Math.max(pitchSeen, c.pitch)
      return controls({ throttle: 1 })
    })
    expect(to100).toBeGreaterThan(4.5)
    expect(to100).toBeLessThan(7.5)
    expect(car.gear).toBeGreaterThanOrEqual(3)
    expect(minRpm).toBeGreaterThan(850)
    expect(maxRpm).toBeLessThan(7700)
    expect(Math.abs(car.lateral)).toBeLessThan(0.02)
    expect(Math.abs(car.yaw)).toBeLessThan(0.005)
    expect(pitchSeen).toBeGreaterThan(0.005) // squat: nose up under power
    expect(readVehicleTelemetry(car).boost).toBeGreaterThan(0.8)
  })

  test('brakes straight from 108 km/h with ABS and downshifts to first', () => {
    const track = road()
    const car = createVehicle(100, 0, 30)
    const start = car.s
    let maxSkid = 0
    let minPitch = 0
    let stoppedAt = -1
    while (car.forward > 0.05 && stoppedAt < 0) {
      stepVehicle(car, controls({ brake: 1 }), track, DT)
      maxSkid = Math.max(maxSkid, car.skid)
      minPitch = Math.min(minPitch, car.pitch)
      if (car.s - start > 200) stoppedAt = 0
    }
    const distance = car.s - start
    expect(distance).toBeGreaterThan(42)
    expect(distance).toBeLessThan(65)
    expect(Math.abs(car.lateral)).toBeLessThan(0.02)
    expect(Math.abs(car.yaw)).toBeLessThan(0.005)
    expect(maxSkid).toBeLessThan(0.3) // ABS: no locked-wheel smoke
    expect(minPitch).toBeLessThan(-0.015) // dive
    expect(car.gear).toBe(1)
    // Keep holding: the car stays put, then reverse engages after a short hold.
    run(car, track, 0.2, () => controls({ brake: 1 }))
    expect(Math.abs(car.forward)).toBeLessThan(0.05)
    expect(car.gear).toBe(1)
  })
})

describe('vehicle: cornering', () => {
  test.each([
    [60, 18],
    [25, 11.5],
    [150, 28],
  ])('holds a steady R%p m corner at %p m/s', (radius, speed) => {
    const track = road({ curvature: 1 / radius, bank: -0.04 })
    const car = createVehicle(100, 0, speed)
    run(car, track, 4, (_, c) => driver(c, track, speed, 0, 99))
    let maxSlip = 0
    let maxSkid = 0
    let worstLane = 0
    run(car, track, 4, (_, c) => {
      maxSlip = Math.max(maxSlip, Math.abs(c.slip))
      maxSkid = Math.max(maxSkid, c.skid)
      worstLane = Math.max(worstLane, Math.abs(c.lateral))
      return driver(c, track, speed, 0, 99)
    })
    const v = speedOf(car)
    expect(Math.abs(v - speed)).toBeLessThan(1)
    expect(Math.abs(car.yawRate - v / radius) / (v / radius)).toBeLessThan(0.1)
    expect(maxSlip).toBeLessThan(0.06)
    expect(maxSkid).toBeLessThan(0.1)
    expect(worstLane).toBeLessThan(2)
    expect(car.roll).toBeLessThan(-0.01) // right-hander: the left (outside) side dips
  })

  test('grip limit is near 0.9 g and the car runs wide rather than spinning', () => {
    const radius = 30
    const track = road({ curvature: 1 / radius, halfWidth: 25, grade: 0 })
    const car = createVehicle(100, 0, 10)
    let bestAy = 0
    let maxSlip = 0
    run(car, track, 14, (t, c) => {
      const v = speedOf(c)
      if (Math.abs(c.lateral) < 1) bestAy = Math.max(bestAy, (v * v) / radius)
      maxSlip = Math.max(maxSlip, Math.abs(c.slip))
      return driver(c, track, 10 + t * 0.7, 0, 99)
    })
    expect(bestAy / 9.81).toBeGreaterThan(0.8)
    expect(bestAy / 9.81).toBeLessThan(1.0)
    expect(car.lateral).toBeLessThan(-1) // pushed to the outside of the right-hander
    expect(maxSlip).toBeLessThan(0.25)
  })

  test('steering is progressive: less lock at speed, full lock when parking', () => {
    expect(steeringLock(0)).toBeCloseTo(VEHICLE_SPEC.maxSteer)
    expect(steeringLock(10)).toBeLessThan(steeringLock(5))
    expect(steeringLock(40)).toBeLessThan(steeringLock(20))
    expect(steeringLock(40)).toBeGreaterThan(0.12)
  })

  test('steering is mirror symmetric and slip has the sign of the side velocity', () => {
    const track = road({ halfWidth: 200, grade: 0 })
    const right = createVehicle(100, 0, 15)
    const left = createVehicle(100, 0, 15)
    let sameSign = true
    run(right, track, 2.5, (_, c) => {
      if (Math.abs(c.side) > 0.3) sameSign &&= Math.sign(c.slip) === Math.sign(c.side)
      return controls({ steer: 1, throttle: 1 })
    })
    run(left, track, 2.5, () => controls({ steer: -1, throttle: 1 }))
    expect(sameSign).toBe(true)
    expect(right.yaw).toBeGreaterThan(0.3)
    expect(right.yawRate).toBeGreaterThan(0)
    // Grip by default: full power at full lock turns the car on its tyres. The small sideslip
    // still points to the outside of the turn, as a car at the limit does.
    expect(right.slip).toBeLessThan(0)
    expect(right.slip).toBeGreaterThan(-0.1)
    expect(right.side).toBeLessThan(0)
    for (const key of ['lateral', 'yaw', 'yawRate', 'side', 'steer', 'slip', 'roll'] as const) {
      expect(left[key]).toBeCloseTo(-right[key], 6)
    }
    for (const key of ['s', 'forward', 'rpm', 'skid', 'pitch'] as const) {
      expect(left[key]).toBeCloseTo(right[key], 6)
    }
  })
})

describe('vehicle: slides', () => {
  const wideBend = () => road({ curvature: 1 / 45, halfWidth: 60 })

  test('handbrake swings the tail out within half a second', () => {
    const track = road({ halfWidth: 60 })
    const car = createVehicle(100, 0, 20)
    run(car, track, 0.5, () => controls({ steer: 1, handbrake: true }))
    expect(car.yawRate).toBeGreaterThan(1.2)
    expect(car.slip).toBeLessThan(-0.15)
    expect(car.skid).toBeGreaterThan(0.8)
  })

  test('a drift can be held with partial lock and throttle without losing all speed', () => {
    const track = wideBend()
    const car = createVehicle(200, 0, 19)
    run(car, track, 1, (_, c) => driver(c, track, 19, 0, 99))
    const drift = enterDrift(car, track, () => controls({ steer: 0.35, throttle: 0.8 }), 5)
    // Moderate steering leaves room to increase the angle on the throttle.
    expect(drift.mean).toBeGreaterThan(0.5)
    expect(drift.mean).toBeLessThan(0.59)
    expect(drift.peak).toBeLessThan(.79)
    expect(drift.slowest).toBeGreaterThan(10)
  })

  test('a throttle-modulated drift stays in the scoring band', () => {
    const track = wideBend()
    const car = createVehicle(200, 0, 19)
    run(car, track, 1, (_, c) => driver(c, track, 19, 0, 99))
    const drift = enterDrift(
      car,
      track,
      c => controls({ steer: 0.4, throttle: Math.max(0, Math.min(1, 0.6 + 2 * (0.65 - Math.abs(c.slip)))) }),
      5,
    )
    expect(drift.mean).toBeGreaterThan(0.45)
    expect(drift.mean).toBeLessThan(0.9)
    expect(drift.peak).toBeLessThan(1.1)
    expect(drift.slowest).toBeGreaterThan(8)
  })

  test('letting go recovers the slide quickly without snapping the other way', () => {
    const track = wideBend()
    const car = createVehicle(200, 0, 19)
    run(car, track, 1, (_, c) => driver(c, track, 19, 0, 99))
    enterDrift(car, track, () => controls({ steer: 0.35, throttle: 0.8 }), 3)
    expect(car.slip).toBeLessThan(-0.5)
    let recovered = -1
    let overshoot = 0
    run(car, track, 3, (t, c) => {
      if (recovered < 0 && Math.abs(c.slip) < 0.1) recovered = t
      overshoot = Math.max(overshoot, c.slip)
      return controls({ throttle: 0.2 })
    })
    expect(recovered).toBeGreaterThan(0)
    expect(recovered).toBeLessThan(1.5)
    expect(overshoot).toBeLessThan(0.1)
    expect(Math.abs(car.yawRate)).toBeLessThan(0.15)
  })

  test('a held drift links into the other direction with a flick and throttle', () => {
    const track = road({ halfWidth: 400 })
    const car = createVehicle(100, 0, 20)
    run(car, track, 0.3, () => controls({ steer: 1, handbrake: true }))
    expect(readVehicleTelemetry(car).driftMode).toBe(1)
    let first = 0
    run(car, track, 1.7, (_, c) => {
      first = Math.min(first, c.slip)
      return controls({ steer: 0.35, throttle: 0.8 })
    })
    expect(first).toBeLessThan(-0.55)
    expect(first).toBeGreaterThan(-0.66)
    // Lift and steer left: the tail swings through, then power holds the left-hand drift.
    run(car, track, 0.8, () => controls({ steer: -1 }))
    let second = 0
    run(car, track, 2.5, (_, c) => {
      second = Math.max(second, c.slip)
      return controls({ steer: -0.4, throttle: 1 })
    })
    expect(second).toBeGreaterThan(0.6)
    expect(second).toBeLessThan(.8)
    expect(speedOf(car)).toBeGreaterThan(12)
    expect(readVehicleTelemetry(car).driftMode).toBe(1)
    // Letting go grips up and hands the car back to grip mode.
    run(car, track, 2.5, () => controls({ throttle: 0.2 }))
    expect(Math.abs(car.slip)).toBeLessThan(0.05)
    expect(Math.abs(car.yawRate)).toBeLessThan(0.1)
    expect(readVehicleTelemetry(car).driftMode).toBe(0)
  })

  test('the same entry without the handbrake stays on its tyres', () => {
    // Identical speed, bend and hold inputs to the held-drift test, minus the handbrake pull.
    const track = wideBend()
    const car = createVehicle(200, 0, 19)
    run(car, track, 1, (_, c) => driver(c, track, 19, 0, 99))
    let peak = 0
    run(car, track, 5, (t, c) => {
      peak = Math.max(peak, Math.abs(c.slip))
      return t < 0.3 ? controls({ steer: 1 }) : controls({ steer: 0.35, throttle: 0.8 })
    })
    expect(peak).toBeLessThan(0.12)
    expect(readVehicleTelemetry(car).driftMode).toBe(0)
  })
})

describe('vehicle: handbrake drifting feel (keyboard)', () => {
  // The old tune needed ~1 s after a handbrake tap to reach 30 degrees, lost 1.6-2.5 m/s^2
  // while held on full throttle, took ~1.3 s to straighten when let go (and never with the
  // throttle pinned), and would not link with a deliberate opposite lock.
  const flat = () => road({ halfWidth: 400 })

  /** Yaw acceleration as felt: filtered over 30 ms. */
  function yawMeter() {
    let prev = NaN
    let filtered = 0
    let peak = 0
    return {
      update(car: Vehicle) {
        if (!Number.isNaN(prev)) filtered += ((car.yawRate - prev) * HZ - filtered) * (1 - Math.exp(-DT / 0.03))
        prev = car.yawRate
        peak = Math.max(peak, Math.abs(filtered))
      },
      get peak() {
        return peak
      },
    }
  }

  test.each([
    [20, 0.1],
    [26, 0.15],
    [32, 0.2],
  ])('a %p m/s handbrake tap of %p s starts a slide promptly but smoothly', (v0, tap) => {
    const car = createVehicle(100, 0, v0)
    const meter = yawMeter()
    let to30 = -1
    let peakRate = 0
    run(car, flat(), 1.5, (t, c) => {
      meter.update(c)
      peakRate = Math.max(peakRate, Math.abs(c.yawRate))
      if (to30 < 0 && Math.abs(c.slip) > 0.5) to30 = t
      return t < tap ? controls({ steer: 1, handbrake: true }) : controls({ steer: 1, throttle: 1 })
    })
    expect(to30).toBeGreaterThan(0.45) // no instant snap
    expect(to30).toBeLessThan(0.85) // ~30 degrees inside a second
    expect(meter.peak).toBeLessThan(4.55) // rad/s^2
    expect(peakRate).toBeLessThan(1.9)
    expect(readVehicleTelemetry(car).driftMode).toBe(1)
  })

  test('a handbrake pull at cruise drops to a gear with torque for the slide', () => {
    const car = createVehicle(100, 0, 25)
    run(car, flat(), 4, () => controls({ throttle: 0.15 }))
    expect(car.gear).toBeGreaterThanOrEqual(4)
    run(car, flat(), 0.3, () => controls({ steer: 1, handbrake: true }))
    expect(car.gear).toBeLessThanOrEqual(3)
  })

  test.each([16, 22, 28])('held on the throttle at %p m/s the drift keeps its speed and its line', v0 => {
    const car = createVehicle(100, 0, v0)
    const track = flat()
    run(car, track, 1.5, t => (t < 0.15 ? controls({ steer: 1, handbrake: true }) : controls({ steer: 1, throttle: 1 })))
    const v1 = speedOf(car)
    let lateralG = 0
    let n = 0
    let prevHeading = car.yaw + Math.atan2(car.side, car.forward)
    run(car, track, 1.5, (_, c) => {
      const heading = c.yaw + Math.atan2(c.side, c.forward)
      lateralG += ((heading - prevHeading) * HZ * speedOf(c)) / 9.81
      prevHeading = heading
      n++
      return controls({ steer: 1, throttle: 1 })
    })
    expect((speedOf(car) - v1) / 1.5).toBeGreaterThan(-0.3) // was -1.6 .. -2.5 m/s^2
    expect(lateralG / n).toBeGreaterThan(0.72)
    expect(Math.abs(car.slip)).toBeGreaterThan(0.6)
    expect(Math.abs(car.slip)).toBeLessThan(0.9)
  })

  test.each([
    ['released', 0.3, 0],
    ['released with the throttle pinned', 1, 0],
    ['countersteered', 0.3, 0.3],
  ] as const)('%s, the drift straightens in about a second without snapping', (_, throttle, counter) => {
    for (const v0 of [20, 28]) {
      const car = createVehicle(100, 0, v0)
      run(car, flat(), 1.5, t => (t < 0.15 ? controls({ steer: 1, handbrake: true }) : controls({ steer: 1, throttle: 1 })))
      expect(car.slip).toBeLessThan(-0.6)
      const meter = yawMeter()
      let recovered = -1
      let overshoot = 0
      run(car, flat(), 2.5, (t, c) => {
        meter.update(c)
        if (recovered < 0 && Math.abs(c.slip) < 0.1) recovered = t
        overshoot = Math.max(overshoot, c.slip)
        return controls({ steer: t < counter ? -1 : 0, throttle })
      })
      expect(recovered).toBeGreaterThan(0.4)
      expect(recovered).toBeLessThan(1.15)
      expect(overshoot).toBeLessThan(0.05)
      expect(meter.peak).toBeLessThan(6)
      expect(Math.abs(car.yawRate)).toBeLessThan(0.1)
    }
  })

  test('holding opposite lock swings the drift through into the other direction', () => {
    const car = createVehicle(100, 0, 22)
    run(car, flat(), 1.5, t => (t < 0.15 ? controls({ steer: 1, handbrake: true }) : controls({ steer: 1, throttle: 1 })))
    let crossed = -1
    let second = 0
    run(car, flat(), 2.5, (t, c) => {
      if (crossed < 0 && c.slip > 0.3) crossed = t
      second = Math.max(second, c.slip)
      return controls({ steer: -1, throttle: t < 0.5 ? 0.3 : 1 })
    })
    expect(crossed).toBeGreaterThan(0.7)
    expect(crossed).toBeLessThan(1.7)
    expect(second).toBeGreaterThan(0.6)
    expect(second).toBeLessThan(0.95)
    expect(readVehicleTelemetry(car).driftMode).toBe(1)
  })

  test('off the throttle a drift settles shallow and stays stable', () => {
    const car = createVehicle(100, 0, 24)
    run(car, flat(), 1.2, t => (t < 0.15 ? controls({ steer: 1, handbrake: true }) : controls({ steer: 1, throttle: 1 })))
    let peak = 0
    run(car, flat(), 2, (_, c) => {
      peak = Math.max(peak, Math.abs(c.slip))
      return controls({ steer: 1 })
    })
    expect(peak).toBeLessThan(0.9)
    expect(Math.abs(car.slip)).toBeLessThan(0.45)
    expect(Math.abs(car.yawRate)).toBeLessThan(1.5)
  })
})

describe('vehicle: grip by default (keyboard inputs)', () => {
  // Before this tune, holding full lock at 18-30 m/s slid the car 47-56 degrees with or without
  // throttle, and lifting or braking at full lock mid-corner on a descent swung it 36-60 degrees.
  // A sports car on its tyres runs a few degrees of sideslip at most; 0.12 rad is ~7 degrees.

  test.each([10, 15, 22])('keyboard full lock and full throttle from %p m/s turns without a power slide', v0 => {
    const track = road({ halfWidth: 400, grade: 0 })
    const car = createVehicle(100, 0, v0)
    let peak = 0
    run(car, track, 4, (_, c) => {
      peak = Math.max(peak, Math.abs(c.slip))
      return controls({ steer: 1, throttle: 1 })
    })
    expect(peak).toBeLessThan(0.1)
    expect(Math.abs(car.yaw)).toBeGreaterThan(0.8) // it really turns
    let settled = -1
    run(car, track, 2, (t, c) => {
      if (settled < 0 && Math.abs(c.slip) < 0.02 && Math.abs(c.yawRate) < 0.05) settled = t
      return controls()
    })
    expect(settled).toBeGreaterThanOrEqual(0)
    expect(settled).toBeLessThan(1)
  })

  test.each([
    [18, 0],
    [28, 0],
    [28, 0.5],
    [36, 1],
  ])('holding full lock at %p m/s with throttle %p never slides', (v0, throttle) => {
    const track = road({ halfWidth: 400 })
    const car = createVehicle(100, 0, v0)
    let peak = 0
    run(car, track, 3, (_, c) => {
      peak = Math.max(peak, Math.abs(c.slip))
      return controls({ steer: 1, throttle })
    })
    expect(peak).toBeLessThan(0.14)
    expect(car.yawRate).toBeGreaterThan(0.15)
  })

  test.each([
    [25, 'lift'],
    [45, 'lift'],
    [80, 'lift'],
    [45, 'brake'],
    [80, 'brake'],
    [45, 'power'],
  ] as const)('at the limit of a downhill R%p bend, %s at full keyboard lock stays gripping', (radius, action) => {
    const track = road({ curvature: 1 / radius, grade: -0.07, halfWidth: 200 })
    const speed = 0.92 * Math.sqrt(8 * radius)
    const car = createVehicle(100, 0, speed)
    run(car, track, 3, (_, c) => driver(c, track, speed, 0, 99))
    let peak = 0
    run(car, track, 2.5, (_, c) => {
      // Braking ends at walking pace, where sideslip is geometry rather than a slide.
      if (speedOf(c) > 6) peak = Math.max(peak, Math.abs(c.slip))
      return controls({ steer: 1, throttle: action === 'power' ? 1 : 0, brake: action === 'brake' ? 1 : 0 })
    })
    expect(peak).toBeLessThan(0.12)
  })

  test.each([20, 32, 42])('panic braking at full lock from %p m/s on a steep descent does not spin', v0 => {
    const track = road({ grade: -0.09, halfWidth: 400 })
    for (const brake of [0.5, 1]) {
      const car = createVehicle(100, 0, v0)
      let peak = 0
      run(car, track, 2.5, (_, c) => {
        if (speedOf(c) > 6) peak = Math.max(peak, Math.abs(c.slip))
        return controls({ steer: 1, brake })
      })
      expect(peak).toBeLessThan(0.2)
      expect(Math.abs(car.yaw)).toBeLessThan(1.2)
    }
  })

  test.each([20, 28, 36])('keyboard taps at %p m/s turn proportionally, settle quickly and repeat exactly', v0 => {
    const track = road({ halfWidth: 400, grade: 0 })
    const headings: number[] = []
    for (const tap of [0.15, 0.3, 0.6]) {
      const car = createVehicle(100, 0, v0)
      let peak = 0
      let reversed = false
      let settled = -1
      run(car, track, 3, (t, c) => {
        peak = Math.max(peak, Math.abs(c.slip))
        if (t > tap && c.yawRate < -0.03) reversed = true
        if (t > tap && settled < 0 && Math.abs(c.yawRate) < 0.03 && Math.abs(c.slip) < 0.02) settled = t - tap
        return controls({ steer: t < tap ? 1 : 0, throttle: 0.7 })
      })
      expect(peak).toBeLessThan(0.11)
      expect(reversed).toBe(false) // recentring does not snap the car the other way
      expect(settled).toBeGreaterThan(0)
      expect(settled).toBeLessThan(0.9)
      headings.push(car.yaw)
    }
    // A 150 ms road correction turns 1.1–3.5 degrees and gets gentler
    // with speed. Longer holds must retain full cornering authority.
    expect(headings[0]).toBeGreaterThan(.02)
    expect(headings[0]).toBeLessThan(.061)
    expect(headings[1]).toBeGreaterThan(headings[0] * 1.8)
    expect(headings[2]).toBeGreaterThan(headings[1] * 1.2)

    // Two taps in a row turn the car by the same amount each time.
    const car = createVehicle(100, 0, v0)
    const turned: number[] = []
    for (let i = 0; i < 3; i++) {
      const before = car.yaw
      run(car, track, 1.5, t => controls({ steer: t < 0.3 ? 1 : 0, throttle: 0.7 }))
      turned.push(car.yaw - before)
    }
    expect(Math.abs(turned[1] - turned[0])).toBeLessThan(0.15 * turned[0])
    expect(Math.abs(turned[2] - turned[1])).toBeLessThan(0.15 * turned[1])
  })

  test.each([15, 22, 31])('response changes only the steering transient at %p m/s', speed=>{
    const track=road({halfWidth:400,grade:0})
    const samples=(['smooth','road','sport'] as const).map(response=>{
      const c=createVehicle(100,0,speed)
      run(c,track,.15,()=>controls({steer:1,throttle:.3,response}))
      const first=c.steer
      run(c,track,.8,()=>controls({steer:1,throttle:.3,response}))
      return [first,c.steer/steeringLock(c.forward)]
    })
    expect(samples[0][0]).toBeLessThan(samples[1][0]*.9)
    expect(samples[1][0]).toBeLessThan(samples[2][0]*.8)
    // Caster takes a little lock out at high speed. Its effect at the
    // limit should be the same regardless of the input setting.
    for(const [,lock] of samples){
      expect(lock).toBeGreaterThan(.85)
      expect(Math.abs(lock-samples[1][1])).toBeLessThan(.025)
    }
  })

  test.each([20, 30])('a keyboard slalom at %p m/s on full throttle stays on its tyres', v0 => {
    const track = road({ halfWidth: 400 })
    const car = createVehicle(100, 0, v0)
    let peak = 0
    run(car, track, 4, (t, c) => {
      peak = Math.max(peak, Math.abs(c.slip))
      return controls({ steer: Math.floor(t / 0.6) % 2 ? -1 : 1, throttle: 1 })
    })
    expect(peak).toBeLessThan(0.15)
  })

  test('a bang-bang keyboard driver gets down the real course with no slides or hits', () => {
    const course = new Course()
    const car = createVehicle(0, -1.6, 0)
    let time = 0
    let peak = 0
    let hits = 0
    while (car.s < course.length - 1 && time < 240) {
      const d = driver(car, course, 40, 0, 7)
      stepVehicle(
        car,
        controls({
          steer: Math.abs(d.steer) > 0.25 ? Math.sign(d.steer) : 0,
          throttle: d.throttle > 0.3 ? 1 : 0,
          brake: d.brake > 0.2 ? 1 : 0,
        }),
        course,
        DT,
      )
      time += DT
      peak = Math.max(peak, Math.abs(car.slip))
      if (car.impact > 0.35) hits++
    }
    expect(car.s).toBeGreaterThan(course.length - 1)
    expect(peak).toBeLessThan(0.17)
    expect(hits).toBe(0)
    expect(time).toBeLessThan(160)
  })
})

describe('vehicle: reverse, barriers and road ends', () => {
  test('holding the brake at a standstill selects reverse; throttle drives off again', () => {
    const track = road()
    const car = createVehicle(100, 0)
    run(car, track, 0.2, () => controls({ brake: 1 }))
    expect(car.gear).toBe(1)
    run(car, track, 3, () => controls({ brake: 1 }))
    expect(car.gear).toBe(-1)
    expect(car.forward).toBeLessThan(-1.5)
    expect(car.s).toBeLessThan(99)
    expect(Math.abs(car.slip)).toBeLessThan(0.02) // measured from the tail while backing up
    expect(car.rpm).toBeLessThan(4600)
    run(car, track, 4, () => controls({ throttle: 1 }))
    expect(car.gear).toBeGreaterThanOrEqual(1)
    expect(car.forward).toBeGreaterThan(3)
  })

  test.each([0.15, 0.4, 0.9, 1.5])('a %p rad barrier hit at 90 km/h is contained and the car drives on', yaw => {
    const track = road()
    const car = createVehicle(100, 0, 25)
    car.yaw = yaw
    let peak = 0
    run(car, track, 4, (_, c) => {
      expectSane(c, track)
      peak = Math.max(peak, c.impact)
      return controls({ throttle: 0.6 })
    })
    if (yaw >= 0.4) expect(peak).toBeGreaterThan(0.35)
    else {
      expect(peak).toBeGreaterThan(0.05)
      expect(peak).toBeLessThan(0.35)
    }
    expect(speedOf(car)).toBeGreaterThan(5)
  })

  test('impact pulses on a hit and decays quickly once clear of the barrier', () => {
    const track = road()
    const car = createVehicle(100, 0, 25)
    car.yaw = 0.4
    let peak = 0
    run(car, track, 0.6, (_, c) => {
      peak = Math.max(peak, c.impact)
      return controls()
    })
    expect(peak).toBeGreaterThan(0.5)
    car.lateral = 0
    car.yaw = 0
    car.side = 0
    car.yawRate = 0
    run(car, track, 0.5, () => controls())
    expect(car.impact).toBeLessThan(0.02)
  })

  test('a car nosed into the barrier slides round instead of sticking', () => {
    const track = road()
    const car = createVehicle(100, 0)
    car.yaw = Math.PI / 2
    car.lateral = 1.8
    run(car, track, 3, (_, c) => {
      expectSane(c, track)
      return controls({ throttle: 1 })
    })
    expect(Math.abs(car.yaw)).toBeLessThan(0.6)
    expect(speedOf(car)).toBeGreaterThan(3)
  })

  test('s stays within the road at both ends', () => {
    const track = road({ length: 400 })
    const start = createVehicle(1, 0)
    run(start, track, 4, () => controls({ brake: 1 }))
    expect(start.s).toBe(0)
    const end = createVehicle(380, 0, 20)
    run(end, track, 3, () => controls({ throttle: 1 }))
    expect(end.s).toBe(400)
  })
})

describe('vehicle: robustness', () => {
  test('is deterministic, and dt = 1/60 matches two 1/120 steps', () => {
    const track = touge()
    const a = createVehicle()
    const b = createVehicle()
    const c = createVehicle()
    const random = lcg(7)
    for (let i = 0; i < 60 * 20; i++) {
      const input = controls({
        throttle: random(),
        brake: random() < 0.2 ? random() : 0,
        steer: random() * 2 - 1,
        handbrake: random() < 0.05,
      })
      stepVehicle(a, input, track, DT)
      stepVehicle(a, input, track, DT)
      stepVehicle(b, input, track, DT)
      stepVehicle(b, input, track, DT)
      stepVehicle(c, input, track, 2 * DT)
    }
    expect(b).toEqual(a)
    expect(c).toEqual(a)
  })

  test('stays sane under two minutes of random inputs on a twisty pass', () => {
    const track = touge()
    const car = createVehicle()
    const random = lcg(1234)
    let input = controls()
    for (let i = 0; i < 120 * HZ; i++) {
      if (i % 30 === 0) {
        input = controls({
          throttle: random() < 0.7 ? random() : 0,
          brake: random() < 0.25 ? random() : 0,
          steer: random() < 0.5 ? Math.round(random() * 2 - 1) : random() * 2 - 1,
          handbrake: random() < 0.1,
        })
      }
      stepVehicle(car, input, track, DT)
      expectSane(car, track)
    }
  })

  test('ignores garbage input and recovers to a valid state', () => {
    const track = road()
    const car = createVehicle(100, 0, 10)
    stepVehicle(car, { throttle: NaN, brake: Infinity, steer: -Infinity, handbrake: false }, track, DT)
    stepVehicle(car, controls({ throttle: 1 }), track, NaN)
    stepVehicle(car, controls({ throttle: 1 }), track, -1)
    expectSane(car, track)
    stepVehicle(car, controls({ throttle: 1 }), track, 5) // a long hitch is clamped, not integrated
    expectSane(car, track)
  })

  test('a lane-keeping driver gets down the pass without getting stuck', () => {
    const track = touge()
    const car = createVehicle()
    let time = 0
    let stuck = 0
    let hits = 0
    let fastest = 0
    while (car.s < track.length - 1 && time < 240) {
      stepVehicle(car, driver(car, track, 38), track, DT)
      expectSane(car, track)
      time += DT
      stuck = speedOf(car) < 1 && time > 3 ? stuck + DT : 0
      expect(stuck).toBeLessThan(2)
      if (car.impact > 0.35) hits++
      fastest = Math.max(fastest, speedOf(car))
    }
    expect(car.s).toBeGreaterThan(track.length - 1)
    expect(track.length / time).toBeGreaterThan(12) // average speed, m/s
    expect(fastest).toBeGreaterThan(25)
    expect(hits).toBe(0)
  })
})
