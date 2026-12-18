import { describe, expect, test } from 'bun:test'
import { Course } from '../src/sim/course'
import { Rival, RIVAL_PROFILES, type RivalSkill } from '../src/sim/rival'
import { Run, RUN_RULES } from '../src/sim/run'
import type { Controls, Vehicle } from '../src/sim/types'
import { createVehicle, readVehicleTelemetry, stepVehicle, VEHICLE_SPEC } from '../src/sim/vehicle'

const DT = 1 / 120
const RIVAL_LANE = 1.6
const PLAYER_LANE = -1.6
const course = new Course()

class MemoryStorage {
  private readonly data = new Map<string, string>()
  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

interface Drive {
  seconds: number
  finished: boolean
  /** Rising edges of the impact signal past the run's wall-touch threshold. */
  strikes: number
  /** Strikes past the run's crash threshold. */
  crashes: number
  contactFrames: number
  maxSlip: number
  minClearance: number
  maxLineError: number
}

interface Tracked {
  car: Vehicle
  run: Run
  stats: Drive
  prevImpact: number
  cooldown: number
}

function track(car: Vehicle, key: string): Tracked {
  return {
    car,
    run: new Run(course.length, key, new MemoryStorage()),
    stats: {
      seconds: 0,
      finished: false,
      strikes: 0,
      crashes: 0,
      contactFrames: 0,
      maxSlip: 0,
      minClearance: Infinity,
      maxLineError: 0,
    },
    prevImpact: 0,
    cooldown: 0,
  }
}

function checkControls(c: Controls): void {
  if (!(c.throttle >= 0 && c.throttle <= 1)) throw new Error(`throttle out of range: ${c.throttle}`)
  if (!(c.brake >= 0 && c.brake <= 1)) throw new Error(`brake out of range: ${c.brake}`)
  if (!(c.steer >= -1 && c.steer <= 1)) throw new Error(`steer out of range: ${c.steer}`)
  if (c.handbrake !== false) throw new Error('unexpected handbrake')
}

/** One fixed step for one car: drive, simulate, time and watch for barrier strikes. */
function tick(rival: Rival, t: Tracked): void {
  const { car, run, stats } = t
  const controls = rival.controls(car, DT)
  checkControls(controls)
  stepVehicle(car, controls, course, DT)
  run.step(car, DT)
  t.cooldown -= DT
  if (car.impact > t.prevImpact + 0.02 && car.impact > RUN_RULES.wallTouch && t.cooldown <= 0) {
    stats.strikes++
    if (car.impact > RUN_RULES.wallCrash) stats.crashes++
    t.cooldown = RUN_RULES.wallCooldown
  }
  t.prevImpact = car.impact
  if (readVehicleTelemetry(car).wallContact) stats.contactFrames++
  if (car.s < course.length - 3) stats.maxSlip = Math.max(stats.maxSlip, Math.abs(car.slip))
  const extent =
    (VEHICLE_SPEC.length / 2) * Math.abs(Math.sin(car.yaw)) + (VEHICLE_SPEC.width / 2) * Math.abs(Math.cos(car.yaw))
  stats.minClearance = Math.min(stats.minClearance, course.sample(car.s).halfWidth - extent - Math.abs(car.lateral))
  if (car.s > 70 && car.s < course.length - 3) {
    stats.maxLineError = Math.max(stats.maxLineError, Math.abs(car.lateral - rival.lineAt(car.s)))
  }
  if (run.finished && !stats.finished) {
    stats.finished = true
    stats.seconds = run.seconds
  }
}

function race(rival: Rival, cars: Tracked[], limit = 300): void {
  for (let i = 0; i < limit / DT && cars.some(t => !t.stats.finished); i++) {
    for (const t of cars) if (!t.stats.finished) tick(rival, t)
  }
}

function soloRun(skill: RivalSkill, lane: number): Drive {
  const rival = new Rival(course, skill)
  const t = track(createVehicle(0, lane, 0), `rival-${skill}-${lane}`)
  race(rival, [t])
  return t.stats
}

const results = new Map<string, Drive>()
function resultFor(skill: RivalSkill, lane: number): Drive {
  const key = `${skill}:${lane}`
  let r = results.get(key)
  if (!r) {
    r = soloRun(skill, lane)
    results.set(key, r)
    console.log(
      `[rival] ${skill.padEnd(4)} lane ${lane > 0 ? '+' : ''}${lane}: ${r.seconds.toFixed(2)} s, ` +
        `${r.strikes} wall strikes, ${r.contactFrames} contact frames, ` +
        `peak slip ${r.maxSlip.toFixed(2)} rad, min clearance ${r.minClearance.toFixed(2)} m, ` +
        `max line error ${r.maxLineError.toFixed(2)} m`,
    )
  }
  return r
}

describe('plan', () => {
  test('racing line stays inside the barriers with the skill margin', () => {
    for (const skill of ['club', 'pro'] as const) {
      const rival = new Rival(course, skill)
      const margin = RIVAL_PROFILES[skill].wallMargin
      for (let s = 0; s <= course.length; s += 0.5) {
        const room = course.sample(s).halfWidth - VEHICLE_SPEC.width / 2 - margin
        expect(Math.abs(rival.lineAt(s))).toBeLessThanOrEqual(room + 1e-9)
        const v = rival.targetSpeedAt(s)
        expect(v).toBeGreaterThan(5)
        expect(v).toBeLessThanOrEqual(RIVAL_PROFILES[skill].topSpeed + 1e-9)
      }
    }
  })

  test('pro uses more of the road and plans faster corners than club', () => {
    const club = new Rival(course, 'club')
    const pro = new Rival(course, 'pro')
    let clubWidth = 0
    let proWidth = 0
    let slowestClub = Infinity
    let slowestPro = Infinity
    for (let s = 0; s <= course.length; s += 1) {
      clubWidth = Math.max(clubWidth, Math.abs(club.lineAt(s)))
      proWidth = Math.max(proWidth, Math.abs(pro.lineAt(s)))
      slowestClub = Math.min(slowestClub, club.targetSpeedAt(s))
      slowestPro = Math.min(slowestPro, pro.targetSpeedAt(s))
      expect(pro.targetSpeedAt(s)).toBeGreaterThanOrEqual(club.targetSpeedAt(s) - 1e-9)
    }
    expect(proWidth).toBeGreaterThan(clubWidth + 0.5)
    expect(slowestPro).toBeGreaterThan(slowestClub)
  })

  test('planning is deterministic and the default skill is club', () => {
    const a = new Rival(course)
    const b = new Rival(course, 'club')
    expect(a.skill).toBe('club')
    for (let s = 0; s <= course.length; s += 7.3) {
      expect(a.lineAt(s)).toBe(b.lineAt(s))
      expect(a.targetSpeedAt(s)).toBe(b.targetSpeedAt(s))
    }
  })
})

describe('full descent on the real course and physics', () => {
  for (const skill of ['club', 'pro'] as const) {
    for (const lane of [RIVAL_LANE, PLAYER_LANE]) {
      test(`${skill} from lateral ${lane} finishes clean`, () => {
        const r = resultFor(skill, lane)
        expect(r.finished).toBe(true)
        expect(r.crashes).toBe(0)
        expect(r.strikes).toBeLessThanOrEqual(1)
        expect(r.contactFrames).toBeLessThan(30)
        expect(r.minClearance).toBeGreaterThan(0)
        // A believable grip drive: small slides at most, no spins.
        expect(r.maxSlip).toBeLessThan(skill === 'club' ? 0.12 : 0.3)
        expect(r.maxLineError).toBeLessThan(1.2)
      })
    }
  }

  test('pro is clearly faster than club, both in a plausible window', () => {
    for (const lane of [RIVAL_LANE, PLAYER_LANE]) {
      const club = resultFor('club', lane)
      const pro = resultFor('pro', lane)
      expect(pro.seconds).toBeGreaterThan(115)
      expect(pro.seconds).toBeLessThan(150)
      expect(club.seconds).toBeGreaterThan(140)
      expect(club.seconds).toBeLessThan(180)
      expect(club.seconds - pro.seconds).toBeGreaterThan(8)
    }
  })

  test('start side barely changes the time', () => {
    for (const skill of ['club', 'pro'] as const) {
      expect(Math.abs(resultFor(skill, RIVAL_LANE).seconds - resultFor(skill, PLAYER_LANE).seconds)).toBeLessThan(1.5)
    }
  })
})

describe('one driver, several cars', () => {
  test('a shared rival drives a rival car and a QA player car side by side, independently', () => {
    const rival = new Rival(course, 'pro')
    const a = track(createVehicle(0, RIVAL_LANE, 0), 'shared-a')
    const b = track(createVehicle(0, PLAYER_LANE, 0), 'shared-b')
    race(rival, [a, b])
    expect(a.stats.finished && b.stats.finished).toBe(true)
    // Interleaving two cars through one driver must not change either run.
    expect(a.stats.seconds).toBe(resultFor('pro', RIVAL_LANE).seconds)
    expect(b.stats.seconds).toBe(resultFor('pro', PLAYER_LANE).seconds)
  })
})

describe('recovery', () => {
  const cases = [
    { name: 'facing back up the road at rest', s: 500, lateral: 0, yaw: 2.8 },
    { name: 'stopped across the road', s: 900, lateral: 0.5, yaw: -1.5 },
    { name: 'nosed into the right barrier', s: 1300, lateral: 2.6, yaw: 1.3 },
    { name: 'nosed into the left barrier', s: 1700, lateral: -2.6, yaw: -1.3 },
  ]
  for (const c of cases) {
    test(`gets going again when ${c.name}`, () => {
      const rival = new Rival(course, 'club')
      const car = createVehicle(c.s, c.lateral, 0)
      car.yaw = c.yaw
      const t = track(car, `recover-${c.s}`)
      race(rival, [t], 240)
      expect(t.stats.finished).toBe(true)
      expect(t.stats.crashes).toBe(0)
    })
  }

  test('after the finish the driver brakes to a halt without selecting reverse', () => {
    const rival = new Rival(course, 'club')
    const car = createVehicle(course.length - 1, 0, 20)
    for (let i = 0; i < 6 / DT; i++) stepVehicle(car, rival.controls(car, DT), course, DT)
    expect(Math.hypot(car.forward, car.side)).toBeLessThan(0.5)
    expect(car.gear).toBeGreaterThan(0)
  })
})
