import { describe, expect, test } from 'bun:test'
import { Run, RUN_RULES } from '../src/sim/run'
import type { Vehicle } from '../src/sim/types'

const DT = 1 / 120
const LENGTH = 2500
let keySeq = 0
const freshKey = () => `test-run-${keySeq++}`

class MemoryStorage {
  data = new Map<string, string>()
  writes = 0
  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.writes++
    this.data.set(key, String(value))
  }
}

function makeCar(over: Partial<Vehicle> = {}): Vehicle {
  return {
    s: 0,
    lateral: 0,
    yaw: 0,
    yawRate: 0,
    forward: 0,
    side: 0,
    steer: 0,
    rpm: 1000,
    gear: 1,
    slip: 0,
    skid: 0,
    impact: 0,
    roll: 0,
    pitch: 0,
    ...over,
  }
}

/** A synthetic driver: moves the car down the road at `speed` with the given slip, for `ticks` steps. */
function drive(
  run: Run,
  car: Vehicle,
  ticks: number,
  opts: { speed?: number; slip?: number; impact?: number; gear?: number; ds?: number } = {},
): void {
  const speed = opts.speed ?? 25
  const slip = opts.slip ?? 0
  for (let i = 0; i < ticks && !run.finished; i++) {
    car.forward = speed * Math.cos(slip)
    car.side = speed * Math.sin(slip)
    car.slip = slip
    car.yaw = slip * 0.8
    car.steer = -slip * 0.3
    car.impact = opts.impact ?? 0
    car.gear = opts.gear ?? 2
    car.s += opts.ds ?? speed * DT
    run.step(car, DT)
  }
}

function driveToFinish(run: Run, car: Vehicle, speed: number, slip = 0): void {
  let guard = 0
  while (!run.finished && guard++ < 1_000_000) drive(run, car, 1, { speed, slip })
}

describe('timing and finish', () => {
  test('clean grip run finishes with exact crossing time and no score', () => {
    const store = new MemoryStorage()
    const run = new Run(LENGTH, freshKey(), store)
    const car = makeCar()
    expect(run.delta).toBeNull()
    driveToFinish(run, car, 30)
    expect(run.finished).toBe(true)
    expect(run.progress).toBe(LENGTH)
    // The tick that crosses the line is split, so the time is exact rather than tick-quantised.
    expect(run.seconds).toBeCloseTo((LENGTH - RUN_RULES.finishMargin) / 30, 6)
    expect(run.score).toBe(0)
    expect(run.newBestTime).toBe(true)
    expect(run.newBestScore).toBe(false)
    expect(run.bestTime).toBe(run.seconds)
    expect(run.delta).toBeNull()
  })

  test('step after finish and recover after finish are ignored', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    driveToFinish(run, car, 40)
    const t = run.seconds
    drive(run, car, 10, { speed: 40 })
    run.recover()
    expect(run.seconds).toBe(t)
    expect(run.penalties).toBe(0)
  })

  test('invalid dt and non-finite car values do not corrupt state', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    run.step(car, 0)
    run.step(car, Number.NaN)
    run.step(car, -1)
    expect(run.seconds).toBe(0)
    drive(run, car, 10)
    car.s = Number.NaN
    car.slip = Number.NaN
    run.step(car, DT)
    expect(Number.isFinite(run.seconds)).toBe(true)
    expect(Number.isFinite(run.progress)).toBe(true)
    expect(Number.isFinite(run.score)).toBe(true)
  })

  test('constructor rejects nonsense arguments and works without explicit storage', () => {
    expect(() => new Run(0, 'x')).toThrow()
    expect(() => new Run(LENGTH, '')).toThrow()
    const run = new Run(LENGTH, freshKey())
    expect(run.bestTime).toBe(0)
  })
})

describe('drift scoring', () => {
  test('sustained drift builds chain and multiplier, then auto-banks after the grace period', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    drive(run, car, 60, { speed: 25 })
    expect(run.score).toBe(0)
    drive(run, car, 120 * 6, { speed: 25, slip: 0.8 }) // 6 s, 150 m sideways
    expect(run.drifting).toBe(true)
    expect(run.chain).toBeGreaterThan(1000)
    expect(run.multiplier).toBe(1 + 3 * RUN_RULES.distanceBonus) // 150 m of drift distance
    const live = run.score
    expect(live).toBe(Math.floor((run as unknown as { chainRaw: number }).chainRaw * run.multiplier))

    drive(run, car, 120, { speed: 25 }) // 1 s of grip: still within grace
    expect(run.drifting).toBe(false)
    expect(run.chain).toBeGreaterThan(0)
    drive(run, car, 60, { speed: 25 })
    expect(run.chain).toBe(0)
    expect(run.multiplier).toBe(1)
    expect(run.score).toBe(live)
  })

  test('more angle and more speed pay more for the same distance', () => {
    const points = (speed: number, slip: number) => {
      const run = new Run(LENGTH, freshKey(), new MemoryStorage())
      const car = makeCar()
      drive(run, car, 1, { speed })
      const ticks = Math.round((100 / speed) * 120)
      drive(run, car, ticks, { speed, slip })
      return run.chain
    }
    expect(points(25, 0.7)).toBeGreaterThan(points(25, 0.3))
    expect(points(35, 0.7)).toBeGreaterThan(points(20, 0.7))
    expect(points(25, 0.1)).toBe(0) // grip
    expect(points(5, 0.7)).toBe(0) // too slow
  })

  test('linked direction changes raise the multiplier; quick wiggles do not', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    drive(run, car, 1)
    drive(run, car, 96, { slip: 0.6 }) // 0.8 s, 20 m
    drive(run, car, 30) // short transition inside grace
    drive(run, car, 96, { slip: -0.6 })
    expect(run.links).toBe(1)
    drive(run, car, 96, { slip: 0.6 })
    expect(run.links).toBe(2)
    // 60 m of credited drift also earns one distance step.
    expect(run.multiplier).toBe(1 + 2 * RUN_RULES.linkBonus + RUN_RULES.distanceBonus)

    const wiggle = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car2 = makeCar()
    drive(wiggle, car2, 1)
    for (let i = 0; i < 40; i++) drive(wiggle, car2, 12, { slip: i % 2 ? 0.6 : -0.6 })
    expect(wiggle.links).toBe(0)
  })

  test('wall contact scores nothing, resets multiplier, and a hard hit drops the chain', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    drive(run, car, 1)
    drive(run, car, 120 * 5, { slip: 0.8 })
    expect(run.multiplier).toBeGreaterThan(1)
    const chain = run.chain
    drive(run, car, 60, { slip: 0.8, impact: 0.15 }) // grinding the barrier
    expect(run.drifting).toBe(false)
    expect(run.multiplier).toBe(1)
    expect(run.chain).toBe(chain)

    drive(run, car, 30, { slip: 0.8 }) // still in wall cooldown
    expect(run.chain).toBe(chain)
    drive(run, car, 120, { slip: 0.8 })
    expect(run.chain).toBeGreaterThan(chain)

    // A long grind outlasts the grace period: the chain banks at x1 instead of growing.
    const grind = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car2 = makeCar()
    drive(grind, car2, 1)
    drive(grind, car2, 120 * 5, { slip: 0.8 })
    const raw = grind.chain
    drive(grind, car2, 240, { slip: 0.8, impact: 0.15 })
    expect(grind.chain).toBe(0)
    expect(grind.score).toBe(raw)

    const before = run.score - Math.floor(run.chain * run.multiplier)
    drive(run, car, 1, { slip: 0.8, impact: 0.6 })
    expect(run.chain).toBe(0)
    expect(run.drops).toBe(1)
    expect(run.score).toBeLessThanOrEqual(before + 1)
  })

  test('reversing, spinning and backtracking drop the chain', () => {
    const setup = () => {
      const run = new Run(LENGTH, freshKey(), new MemoryStorage())
      const car = makeCar()
      drive(run, car, 1)
      drive(run, car, 240, { slip: 0.8 })
      expect(run.chain).toBeGreaterThan(0)
      return { run, car }
    }
    let { run, car } = setup()
    drive(run, car, 1, { speed: 3, gear: -1, ds: -0.02 })
    expect(run.chain).toBe(0)
    ;({ run, car } = setup())
    drive(run, car, 1, { slip: 2.2 })
    expect(run.chain).toBe(0)
    ;({ run, car } = setup())
    drive(run, car, 1, { slip: 0.8, ds: 0 })
    car.s -= 12
    drive(run, car, 1, { slip: 0.8, ds: 0 })
    expect(run.chain).toBe(0)
    expect(run.drops).toBe(1)
  })

  test('farming the same stretch or doing donuts earns nothing', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    drive(run, car, 1)
    drive(run, car, 240, { slip: 0.8 }) // 50 m
    drive(run, car, 120 * 2) // bank
    const banked = run.score
    expect(banked).toBeGreaterThan(0)
    // Shuffle back and forth over already-covered road while sideways.
    for (let lap = 0; lap < 20; lap++) {
      drive(run, car, 60, { slip: 0.8, ds: -6 / 60 })
      drive(run, car, 60, { slip: 0.8, ds: 6 / 60 })
    }
    drive(run, car, 120 * 2)
    // Donuts: fast and sideways but going nowhere.
    drive(run, car, 120 * 5, { speed: 15, slip: 1.0, ds: 0 })
    drive(run, car, 120 * 2)
    expect(run.score).toBe(banked)
  })

  test('teleports along the road are never credited', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar()
    drive(run, car, 1)
    drive(run, car, 12, { slip: 0.8 })
    const chain = run.chain
    drive(run, car, 1, { slip: 0.8, ds: 400 })
    expect(run.chain).toBe(chain)
  })

  test('finish banks the remaining chain', () => {
    const run = new Run(LENGTH, freshKey(), new MemoryStorage())
    const car = makeCar({ s: LENGTH - 60 })
    drive(run, car, 1)
    driveToFinish(run, car, 25, 0.8)
    expect(run.finished).toBe(true)
    expect(run.chain).toBe(0)
    expect(run.multiplier).toBe(1)
    expect(run.score).toBeGreaterThan(0)
    expect(run.bestScore).toBe(run.score)
    expect(run.newBestScore).toBe(true)
  })
})

describe('recovery', () => {
  test('recover adds the time penalty, drops the chain and holds the ghost while waiting', () => {
    const store = new MemoryStorage()
    const key = freshKey()
    const run = new Run(LENGTH, key, store)
    const car = makeCar()
    drive(run, car, 1)
    drive(run, car, 120 * 3, { slip: 0.8 })
    const t = run.seconds
    run.recover()
    expect(run.seconds).toBeCloseTo(t + RUN_RULES.recoverPenalty, 9)
    expect(run.penalties).toBe(1)
    expect(run.chain).toBe(0)
    expect(run.drops).toBe(1)
    car.lateral = 2
    const resumeS = car.s
    drive(run, car, 1, { ds: 0 })
    driveToFinish(run, car, 40)

    const replay = new Run(LENGTH, key, store)
    const mid = replay.ghostAt(t + RUN_RULES.recoverPenalty / 2)
    expect(mid).not.toBeNull()
    expect(mid!.s).toBeCloseTo(resumeS, 1)
    expect(mid!.lateral).toBeCloseTo(2, 2)
  })
})

describe('records, ghost and delta', () => {
  test('records and ghost persist; delta tracks the saved ghost', () => {
    const store = new MemoryStorage()
    const key = freshKey()
    const first = new Run(LENGTH, key, store)
    driveToFinish(first, makeCar(), 30)
    const bestTime = first.seconds
    expect(store.data.has(key)).toBe(true)
    expect(store.data.has(`${key}:ghost`)).toBe(true)
    expect(store.data.get(`${key}:ghost`)!.length).toBeLessThan(40_000)

    const second = new Run(LENGTH, key, store)
    expect(second.bestTime).toBe(bestTime)
    expect(second.delta).toBe(0)
    const car = makeCar()
    drive(second, car, 120 * 10, { speed: 25 })
    // At 25 m/s we covered 250 m in 10 s; the 30 m/s ghost needed 8.33 s.
    expect(second.delta!).toBeCloseTo(10 - 250 / 30, 2)
    driveToFinish(second, car, 25)
    expect(second.delta!).toBeCloseTo(second.seconds - bestTime, 9)
    expect(second.delta!).toBeGreaterThan(0)
    expect(second.newBestTime).toBe(false)
    expect(second.bestTime).toBe(bestTime)

    const third = new Run(LENGTH, key, store)
    driveToFinish(third, makeCar(), 35)
    expect(third.newBestTime).toBe(true)
    expect(third.delta!).toBeLessThan(0)
    third.reset()
    expect(third.bestTime).toBeCloseTo((LENGTH - RUN_RULES.finishMargin) / 35, 6)
    expect(third.ghostAt(1)!.s).toBeCloseTo(35, 1)
  })

  test('ghostAt interpolates between samples and holds at both ends', () => {
    const store = new MemoryStorage()
    const key = freshKey()
    const run = new Run(LENGTH, key, store)
    expect(run.ghostAt(1)).toBeNull()
    const car = makeCar()
    let i = 0
    while (!run.finished) {
      // State handed to step i is the car at the end of that step, time (i + 1) * DT.
      car.lateral = Math.sin((i + 1) * DT)
      drive(run, car, 1, { speed: 50 })
      i++
    }
    const replay = new Run(LENGTH, key, store)
    for (const t of [0, 0.05, 0.37, 1.234, 10.01, 30]) {
      const g = replay.ghostAt(t)!
      expect(g.s).toBeCloseTo(50 * t, 1)
      // Within one launch tick plus centimetre quantisation.
      expect(Math.abs(g.lateral - Math.sin(t))).toBeLessThan(0.012)
    }
    expect(replay.ghostAt(-5)!.s).toBe(replay.ghostAt(0)!.s)
    const end = replay.ghostAt(1e6)!
    expect(end.s).toBe(LENGTH)
    expect(replay.ghostAt(Number.NaN)).toBeNull()
  })

  test('ghost yaw interpolates the short way across +-pi', () => {
    const store = new MemoryStorage()
    const key = freshKey()
    const run = new Run(LENGTH, key, store)
    const car = makeCar()
    drive(run, car, 1, { speed: 60 })
    for (let i = 0; i < 24; i++) {
      car.s += 0.5
      car.forward = 60
      car.yaw = i < 12 ? 3.1 : -3.1
      run.step(car, DT)
    }
    driveToFinish(run, car, 60)
    const g = new Run(LENGTH, key, store).ghostAt(0.1 + 0.05)!
    expect(Math.abs(g.yaw)).toBeGreaterThan(3.0)
  })

  test('a slower run with a better score updates only the score record', () => {
    const store = new MemoryStorage()
    const key = freshKey()
    const fast = new Run(LENGTH, key, store)
    driveToFinish(fast, makeCar(), 40)
    const ghostJson = store.data.get(`${key}:ghost`)
    const drift = new Run(LENGTH, key, store)
    driveToFinish(drift, makeCar(), 25, 0.8)
    expect(drift.newBestTime).toBe(false)
    expect(drift.newBestScore).toBe(true)
    expect(store.data.get(`${key}:ghost`)).toBe(ghostJson)
    const after = new Run(LENGTH, key, store)
    expect(after.bestTime).toBe(fast.seconds)
    expect(after.bestScore).toBe(drift.score)
    expect(after.delta).toBe(0)
  })

  test('identical inputs give identical results and stored bytes', () => {
    const play = () => {
      const store = new MemoryStorage()
      const run = new Run(LENGTH, 'determinism', store)
      const car = makeCar()
      let i = 0
      while (!run.finished) {
        drive(run, car, 1, { speed: 20 + 10 * Math.sin(i / 300), slip: Math.sin(i / 200) })
        if (i === 4000) run.recover()
        i++
      }
      return { seconds: run.seconds, score: run.score, data: [...store.data.entries()] }
    }
    expect(play()).toEqual(play())
  })
})

describe('storage robustness', () => {
  test('throwing storage never breaks the run and records survive in the page session', () => {
    const broken = {
      getItem(): string | null {
        throw new Error('denied')
      },
      setItem(): void {
        throw new Error('quota')
      },
    }
    const key = freshKey()
    const run = new Run(LENGTH, key, broken)
    expect(run.bestTime).toBe(0)
    driveToFinish(run, makeCar(), 30)
    expect(run.newBestTime).toBe(true)
    const again = new Run(LENGTH, key, broken)
    expect(again.bestTime).toBe(run.seconds)
    expect(again.delta).toBe(0)
  })

  test('corrupt, mismatched or tampered data is ignored', () => {
    const cases: Array<(store: MemoryStorage, key: string) => void> = [
      (s, k) => s.data.set(k, '{not json'),
      (s, k) => s.data.set(k, JSON.stringify({ v: 1, len: 1234, time: 80, score: 10 })),
      (s, k) => s.data.set(k, JSON.stringify({ v: 1, len: LENGTH, time: 1, score: 10 })), // impossible pace
      (s, k) => s.data.set(k, JSON.stringify({ v: 1, len: LENGTH, time: -5, score: 10 })),
      (s, k) => s.data.set(k, JSON.stringify({ v: 1, len: LENGTH, time: 80, score: 1.5 })),
      (s, k) => s.data.set(k, JSON.stringify({ v: 9, len: LENGTH, time: 80, score: 10 })),
    ]
    for (const corrupt of cases) {
      const store = new MemoryStorage()
      const key = freshKey()
      corrupt(store, key)
      const run = new Run(LENGTH, key, store)
      expect(run.bestTime).toBe(0)
      expect(run.bestScore).toBe(0)
      expect(run.delta).toBeNull()
    }
  })

  test('a damaged or stale ghost is dropped but records stay', () => {
    const store = new MemoryStorage()
    const key = freshKey()
    driveToFinish(new Run(LENGTH, key, store), makeCar(), 30)
    const good = JSON.parse(store.data.get(`${key}:ghost`)!)

    const variants = [
      { ...good, s: good.s.slice(1) },
      { ...good, y: good.y.map((v: number, i: number) => (i === 5 ? 'x' : v)) },
      { ...good, time: good.time + 1 },
      { ...good, s: good.s.map((v: number, i: number) => (i === 3 ? v + 1e9 : v)) },
      null,
    ]
    for (const ghost of variants) {
      store.data.set(`${key}:ghost`, JSON.stringify(ghost))
      const run = new Run(LENGTH, key, store)
      expect(run.bestTime).toBeGreaterThan(0)
      expect(run.delta).toBeNull()
      expect(run.ghostAt(1)).toBeNull()
    }
  })
})
