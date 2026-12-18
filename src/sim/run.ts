import type { Vehicle } from './types'

/** Ghost pose at a moment of the previous fastest run. */
export interface GhostPose {
  s: number
  lateral: number
  yaw: number
  steer: number
}

type RecordStorage = Pick<Storage, 'getItem' | 'setItem'>

/** Tuning shared with the HUD and tests. Distances in metres, times in seconds, angles in radians. */
export const RUN_RULES = {
  finishMargin: 0.05,
  maxStep: 0.25,
  recoverPenalty: 3,
  minDriftSpeed: 8,
  minDriftAngle: 0.2,
  fullDriftAngle: 0.7,
  fadeDriftAngle: 1.2,
  maxDriftAngle: 1.6,
  spinAngle: 1.75,
  pointsPerMetre: 10,
  referenceSpeed: 25,
  maxSpeedFactor: 1.6,
  chainGrace: 1.25,
  linkMinTime: 0.5,
  linkMinDistance: 5,
  linkBonus: 0.5,
  distanceStep: 50,
  distanceBonus: 0.25,
  maxMultiplier: 5,
  wallTouch: 0.05,
  wallCrash: 0.35,
  wallCooldown: 0.6,
  backtrackLimit: 10,
  ghostInterval: 0.1,
  maxGhostSeconds: 1800,
  maxPlausibleSpeed: 150,
} as const

const R = RUN_RULES
const STORE_VERSION = 1
const S_SCALE = 100 // centimetres
const L_SCALE = 100
const A_SCALE = 1000 // milliradians
const MAX_GHOST_SAMPLES = Math.round(R.maxGhostSeconds / R.ghostInterval) + 2
const MAX_SCORE = 1e9

interface Ghost {
  time: number
  count: number
  s: Float64Array
  lateral: Float64Array
  yaw: Float64Array
  steer: Float64Array
  reach: Float64Array // running maximum of s, for time-at-distance lookups
}

interface EncodedGhost {
  v: number
  len: number
  time: number
  dt: number
  s: number[]
  l: number[]
  y: number[]
  r: number[]
}

/**
 * One downhill session: clock, drift chain scoring, ghost recording, delta and local records.
 * Pure logic; feed it the simulated vehicle each fixed step while the player is driving.
 */
export class Run {
  readonly length: number
  readonly recordKey: string

  /** Elapsed run time including recovery penalties. */
  seconds = 0
  /** Banked points plus the current chain at its multiplier. */
  score = 0
  /** Unmultiplied points of the current drift chain. */
  chain = 0
  multiplier = 1
  /** Linked direction changes in the current chain. */
  links = 0
  /** Distance down the road, clamped to 0..length. */
  progress = 0
  penalties = 0
  /** Chains thrown away by crashes, spins, reversing or recoveries. */
  drops = 0
  bestTime = 0
  bestScore = 0
  /** Seconds behind the saved ghost at the same distance; negative when ahead. */
  delta: number | null = null
  finished = false
  drifting = false
  newBestTime = false
  newBestScore = false

  private readonly storage: RecordStorage | null
  private savedGhost: Ghost | null = null
  private ghost: Ghost | null = null

  private banked = 0
  private chainRaw = 0
  private chainActive = false
  private chainDistance = 0
  private grace = 0
  private segmentSign = 0
  private segmentTime = 0
  private segmentDistance = 0
  private wallCooldown = 0
  private reach = 0

  private prevPose: GhostPose | null = null
  private prevRawS = 0
  private jumped = false
  private sampleIndex = 0
  private recording = true
  private recS: number[] = []
  private recL: number[] = []
  private recY: number[] = []
  private recR: number[] = []

  constructor(length: number, recordKey: string, storage?: RecordStorage) {
    if (!Number.isFinite(length) || length <= R.finishMargin) throw new RangeError('Run length must be a positive distance')
    if (typeof recordKey !== 'string' || recordKey.length === 0) throw new TypeError('Run recordKey must be a non-empty string')
    this.length = length
    this.recordKey = recordKey
    this.storage = storage ?? defaultStorage()
    this.load()
    this.reset()
  }

  /** Start over from the line with the current records and fastest ghost. */
  reset(): void {
    this.seconds = 0
    this.score = 0
    this.chain = 0
    this.multiplier = 1
    this.links = 0
    this.progress = 0
    this.penalties = 0
    this.drops = 0
    this.finished = false
    this.drifting = false
    this.newBestTime = false
    this.newBestScore = false
    this.ghost = this.savedGhost
    this.delta = this.ghost ? 0 : null

    this.banked = 0
    this.clearChain()
    this.wallCooldown = 0
    this.reach = 0

    this.prevPose = null
    this.prevRawS = 0
    this.jumped = false
    this.sampleIndex = 0
    this.recording = true
    this.recS = []
    this.recL = []
    this.recY = []
    this.recR = []
  }

  /** Advance the session by one fixed step while the car is being driven. */
  step(car: Vehicle, dt: number): void {
    if (this.finished || !(dt > 0) || !Number.isFinite(dt)) return
    dt = Math.min(dt, R.maxStep)

    const finishS = this.length - R.finishMargin
    const rawS = Number.isFinite(car.s) ? car.s : this.prevPose ? this.prevRawS : 0
    const cur = this.pose(car, rawS)
    const fresh = this.prevPose === null || this.jumped
    const speed = Math.hypot(finite(car.forward), finite(car.side))
    let prev = cur
    if (this.prevPose && !this.jumped) prev = this.prevPose
    else if (!this.prevPose) {
      // Launch: the car given here is already one step down the road; estimate where it began.
      prev = { ...cur, s: clamp(cur.s - Math.max(0, finite(car.forward)) * dt, 0, this.length) }
    }
    const prevRawS = fresh ? rawS : this.prevRawS
    const discontinuous = fresh || Math.abs(rawS - prevRawS) > speed * dt * 3 + 3

    let frac = 1
    const crossed = rawS >= finishS
    if (crossed && !discontinuous && rawS > prevRawS && prevRawS < finishS) {
      frac = clamp((finishS - prevRawS) / (rawS - prevRawS), 0, 1)
    }
    const t0 = this.seconds
    const t1 = t0 + dt * frac
    const end = crossed ? lerpPose(prev, cur, frac) : cur
    if (crossed) end.s = this.length

    this.seconds = t1
    this.recordSamples(prev, end, t0, t1, crossed)
    this.progress = crossed ? this.length : cur.s
    this.updateScoring(car, dt * frac, speed, discontinuous)

    this.prevPose = cur
    this.prevRawS = rawS
    this.jumped = false

    if (crossed) this.finish(end)
    else this.delta = this.deltaAt(this.progress)
  }

  /** The car was put back on the road after a crash: lose the chain and pay time. */
  recover(): void {
    if (this.finished) return
    this.seconds += R.recoverPenalty
    this.penalties++
    this.dropChain()
    this.drifting = false
    this.jumped = true
    this.wallCooldown = 0
    this.publish()
    this.delta = this.deltaAt(this.progress)
  }

  /** Pose of the previous fastest run at a run-clock time, held at both ends, or null without one. */
  ghostAt(seconds: number): GhostPose | null {
    const g = this.ghost
    if (!g || !Number.isFinite(seconds)) return null
    const last = g.count - 1
    if (seconds <= 0) return sampleOf(g, 0)
    if (seconds >= g.time) return sampleOf(g, last)
    let i = Math.floor(seconds / R.ghostInterval)
    if (i >= last) i = last - 1
    const ta = i * R.ghostInterval
    const tb = i + 1 === last ? g.time : (i + 1) * R.ghostInterval
    const u = tb > ta ? clamp((seconds - ta) / (tb - ta), 0, 1) : 1
    return {
      s: lerp(g.s[i], g.s[i + 1], u),
      lateral: lerp(g.lateral[i], g.lateral[i + 1], u),
      yaw: lerpAngle(g.yaw[i], g.yaw[i + 1], u),
      steer: lerp(g.steer[i], g.steer[i + 1], u),
    }
  }

  private pose(car: Vehicle, rawS: number): GhostPose {
    return {
      s: clamp(rawS, 0, this.length),
      lateral: finite(car.lateral),
      yaw: wrapAngle(finite(car.yaw)),
      steer: finite(car.steer),
    }
  }

  private updateScoring(car: Vehicle, dt: number, speed: number, discontinuous: boolean): void {
    const slip = finite(car.slip)
    const angle = Math.abs(slip)
    const impact = finite(car.impact)
    const forward = finite(car.forward)
    const reversing = car.gear < 0 || forward < -0.5

    this.wallCooldown = Math.max(0, this.wallCooldown - dt)
    if (impact >= R.wallCrash) {
      this.dropChain()
      this.wallCooldown = R.wallCooldown
    } else if (impact > R.wallTouch) {
      // Scraping the barrier scores nothing and resets the chain's multiplier.
      this.wallCooldown = R.wallCooldown
      this.links = 0
      this.chainDistance = 0
      this.segmentTime = 0
      this.segmentDistance = 0
    }

    const spun = speed >= R.minDriftSpeed && angle >= R.spinAngle
    const backtracked = this.progress < this.reach - R.backtrackLimit
    if (this.chainActive && (reversing || spun || backtracked)) this.dropChain()

    // Only road the run has not covered yet pays, so laps of the same corner or donuts score nothing.
    let credit = 0
    if (!discontinuous && this.progress > this.reach) {
      credit = Math.min(this.progress - this.reach, speed * dt * 2 + 0.01)
    }
    this.reach = Math.max(this.reach, this.progress)

    const angleWeight = angleFactor(angle)
    this.drifting =
      angleWeight > 0 &&
      speed >= R.minDriftSpeed &&
      forward > 0 &&
      !reversing &&
      this.wallCooldown <= 0 &&
      !backtracked

    if (this.drifting) {
      const sign = slip > 0 ? 1 : -1
      if (!this.chainActive) {
        this.chainActive = true
        this.segmentSign = sign
      } else if (sign !== this.segmentSign) {
        if (this.segmentTime >= R.linkMinTime && this.segmentDistance >= R.linkMinDistance) this.links++
        this.segmentSign = sign
        this.segmentTime = 0
        this.segmentDistance = 0
      }
      this.grace = 0
      this.segmentTime += dt
      this.segmentDistance += credit
      this.chainDistance += credit
      const speedWeight = clamp(speed / R.referenceSpeed, 0, R.maxSpeedFactor)
      this.chainRaw += credit * R.pointsPerMetre * angleWeight * speedWeight
    } else if (this.chainActive) {
      this.grace += dt
      if (this.grace >= R.chainGrace) this.bankChain()
    }
    this.publish()
  }

  private currentMultiplier(): number {
    if (!this.chainActive) return 1
    const m = 1 + this.links * R.linkBonus + Math.floor(this.chainDistance / R.distanceStep) * R.distanceBonus
    return Math.min(R.maxMultiplier, m)
  }

  private publish(): void {
    this.multiplier = this.currentMultiplier()
    this.chain = Math.floor(this.chainRaw)
    this.score = this.banked + Math.floor(this.chainRaw * this.multiplier)
  }

  private bankChain(): void {
    if (this.chainActive) this.banked = Math.min(MAX_SCORE, this.banked + Math.floor(this.chainRaw * this.currentMultiplier()))
    this.clearChain()
    this.publish()
  }

  private dropChain(): void {
    if (this.chainActive && this.chainRaw > 0) this.drops++
    this.clearChain()
    this.publish()
  }

  private clearChain(): void {
    this.chainRaw = 0
    this.chainActive = false
    this.chainDistance = 0
    this.grace = 0
    this.links = 0
    this.segmentSign = 0
    this.segmentTime = 0
    this.segmentDistance = 0
  }

  private recordSamples(prev: GhostPose, cur: GhostPose, t0: number, t1: number, crossed: boolean): void {
    while (this.recording) {
      const t = this.sampleIndex * R.ghostInterval
      if (crossed ? t >= t1 : t > t1) break
      if (this.recS.length >= MAX_GHOST_SAMPLES - 1) {
        this.recording = false
        break
      }
      const u = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 1
      this.pushSample(lerpPose(prev, cur, u))
      this.sampleIndex++
    }
  }

  private pushSample(p: GhostPose): void {
    this.recS.push(Math.round(p.s * S_SCALE))
    this.recL.push(Math.round(p.lateral * L_SCALE))
    this.recY.push(Math.round(wrapAngle(p.yaw) * A_SCALE))
    this.recR.push(Math.round(p.steer * A_SCALE))
  }

  private finish(end: GhostPose): void {
    this.bankChain()
    this.drifting = false
    this.finished = true
    this.progress = this.length
    if (this.recording) this.pushSample(end)
    this.delta = this.ghost ? this.seconds - this.ghost.time : null

    const time = this.seconds
    this.newBestTime = this.bestTime === 0 || time < this.bestTime
    this.newBestScore = this.score > this.bestScore
    let encoded: EncodedGhost | null = null
    if (this.newBestTime) {
      this.bestTime = time
      encoded = this.recording ? this.encodeRecording(time) : null
      this.savedGhost = encoded ? decodeGhost(encoded, this.length) : null
    }
    if (this.newBestScore) this.bestScore = this.score
    if (this.newBestTime) this.write(this.ghostKey(), encoded ? JSON.stringify(encoded) : 'null')
    if (this.newBestTime || this.newBestScore) {
      this.write(
        this.recordKey,
        JSON.stringify({ v: STORE_VERSION, len: this.length, time: this.bestTime, score: this.bestScore }),
      )
    }
  }

  private encodeRecording(time: number): EncodedGhost {
    return {
      v: STORE_VERSION,
      len: this.length,
      time,
      dt: R.ghostInterval,
      s: deltaEncode(this.recS),
      l: deltaEncode(this.recL),
      y: deltaEncode(this.recY),
      r: deltaEncode(this.recR),
    }
  }

  private deltaAt(s: number): number | null {
    const g = this.ghost
    if (!g) return null
    const t = ghostTimeAt(g, s)
    return t === null ? null : this.seconds - t
  }

  private ghostKey(): string {
    return `${this.recordKey}:ghost`
  }

  private load(): void {
    const records = parseRecords(this.read(this.recordKey), this.length)
    this.bestTime = records.time
    this.bestScore = records.score
    this.savedGhost = null
    if (records.time > 0) {
      const ghost = decodeGhost(parseJson(this.read(this.ghostKey())), this.length)
      // A ghost from an older record (failed or partial write) is not the fastest run: ignore it.
      if (ghost && Math.abs(ghost.time - records.time) <= 1e-6) this.savedGhost = ghost
    }
  }

  private read(key: string): string | null {
    if (volatileStore.has(key)) return volatileStore.get(key) ?? null
    if (!this.storage) return null
    try {
      return this.storage.getItem(key)
    } catch {
      return null
    }
  }

  private write(key: string, value: string): void {
    if (this.storage) {
      try {
        this.storage.setItem(key, value)
        volatileStore.delete(key)
        return
      } catch {
        // Quota, privacy mode or a revoked store: keep the record for this page session.
      }
    }
    volatileStore.set(key, value)
  }
}

/** Fallback for records the storage refused; lives as long as the page. */
const volatileStore = new Map<string, string>()

function defaultStorage(): RecordStorage | null {
  try {
    const ls = (globalThis as { localStorage?: RecordStorage }).localStorage
    if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') return ls
  } catch {
    // Accessing localStorage throws in some sandboxed and privacy contexts.
  }
  return null
}

function parseJson(text: string | null): unknown {
  if (typeof text !== 'string' || text.length === 0) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function parseRecords(text: string | null, length: number): { time: number; score: number } {
  const none = { time: 0, score: 0 }
  const raw = parseJson(text)
  if (!isObject(raw) || raw.v !== STORE_VERSION || !sameLength(raw.len, length)) return none
  const { time, score } = raw
  if (typeof time !== 'number' || typeof score !== 'number') return none
  if (!Number.isFinite(time) || time < 0 || time > R.maxGhostSeconds * 10) return none
  if (time > 0 && time < (length - R.finishMargin) / R.maxPlausibleSpeed) return none
  if (!Number.isSafeInteger(score) || score < 0 || score > MAX_SCORE) return none
  return { time, score }
}

function decodeGhost(raw: unknown, length: number): Ghost | null {
  if (!isObject(raw) || raw.v !== STORE_VERSION || !sameLength(raw.len, length)) return null
  const { time, dt, s, l, y, r } = raw
  if (dt !== R.ghostInterval || typeof time !== 'number' || !Number.isFinite(time) || time <= 0) return null
  if (!Array.isArray(s) || !Array.isArray(l) || !Array.isArray(y) || !Array.isArray(r)) return null
  const count = s.length
  if (count < 2 || count > MAX_GHOST_SAMPLES || l.length !== count || y.length !== count || r.length !== count) return null
  // Grid samples sit at i * dt strictly before the finish; the last sample is the finish itself.
  if (!((count - 2) * R.ghostInterval < time + 1e-9 && time <= (count - 1) * R.ghostInterval + 1e-9)) return null

  const sMax = Math.round(length * S_SCALE) + 1
  const ds = deltaDecode(s, 0, sMax)
  const dl = deltaDecode(l, -1000 * L_SCALE, 1000 * L_SCALE)
  const dy = deltaDecode(y, -3200, 3200)
  const dr = deltaDecode(r, -2000, 2000)
  if (!ds || !dl || !dy || !dr) return null
  if (ds[count - 1] < Math.round((length - R.finishMargin) * S_SCALE) - 1) return null

  const ghost: Ghost = {
    time,
    count,
    s: new Float64Array(count),
    lateral: new Float64Array(count),
    yaw: new Float64Array(count),
    steer: new Float64Array(count),
    reach: new Float64Array(count),
  }
  let reach = 0
  for (let i = 0; i < count; i++) {
    ghost.s[i] = ds[i] / S_SCALE
    ghost.lateral[i] = dl[i] / L_SCALE
    ghost.yaw[i] = dy[i] / A_SCALE
    ghost.steer[i] = dr[i] / A_SCALE
    reach = Math.max(reach, ghost.s[i])
    ghost.reach[i] = reach
  }
  return ghost
}

/** Run-clock time at which the ghost first reached distance s, or null if it never did. */
function ghostTimeAt(g: Ghost, s: number): number | null {
  const reach = g.reach
  const last = g.count - 1
  if (s <= reach[0]) return 0
  if (s > reach[last]) return null
  let lo = 1
  let hi = last
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (reach[mid] >= s) hi = mid
    else lo = mid + 1
  }
  const a = reach[lo - 1]
  const b = reach[lo]
  const u = b > a ? (s - a) / (b - a) : 1
  const ta = (lo - 1) * R.ghostInterval
  const tb = lo === last ? g.time : lo * R.ghostInterval
  return ta + u * (tb - ta)
}

function sampleOf(g: Ghost, i: number): GhostPose {
  return { s: g.s[i], lateral: g.lateral[i], yaw: g.yaw[i], steer: g.steer[i] }
}

function deltaEncode(values: number[]): number[] {
  const out = new Array<number>(values.length)
  let prev = 0
  for (let i = 0; i < values.length; i++) {
    out[i] = values[i] - prev
    prev = values[i]
  }
  return out
}

function deltaDecode(values: unknown[], min: number, max: number): number[] | null {
  const out = new Array<number>(values.length)
  let acc = 0
  for (let i = 0; i < values.length; i++) {
    const d = values[i]
    if (typeof d !== 'number' || !Number.isSafeInteger(d)) return null
    acc += d
    if (acc < min || acc > max) return null
    out[i] = acc
  }
  return out
}

function angleFactor(angle: number): number {
  if (angle < R.minDriftAngle || angle >= R.maxDriftAngle) return 0
  if (angle < R.fullDriftAngle) {
    const u = (angle - R.minDriftAngle) / (R.fullDriftAngle - R.minDriftAngle)
    return 0.3 + 0.7 * u * u * (3 - 2 * u)
  }
  if (angle <= R.fadeDriftAngle) return 1
  return 1 - (angle - R.fadeDriftAngle) / (R.maxDriftAngle - R.fadeDriftAngle)
}

function lerpPose(a: GhostPose, b: GhostPose, u: number): GhostPose {
  return {
    s: lerp(a.s, b.s, u),
    lateral: lerp(a.lateral, b.lateral, u),
    yaw: lerpAngle(a.yaw, b.yaw, u),
    steer: lerp(a.steer, b.steer, u),
  }
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u
}

function lerpAngle(a: number, b: number, u: number): number {
  return wrapAngle(a + wrapAngle(b - a) * u)
}

function wrapAngle(a: number): number {
  if (a > -Math.PI && a <= Math.PI) return a
  const t = (a + Math.PI) % (2 * Math.PI)
  return (t <= 0 ? t + 2 * Math.PI : t) - Math.PI
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x
}

function finite(x: number): number {
  return Number.isFinite(x) ? x : 0
}

function sameLength(value: unknown, length: number): boolean {
  return typeof value === 'number' && Math.abs(value - length) <= 1e-6 * Math.max(1, length)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
