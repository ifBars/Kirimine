/**
 * Downhill chase rival and QA autopilot.
 *
 * The rival plans once, in the constructor, from the Track interface alone:
 * - integrates the centre line into a flat plan view (heading from curvature);
 * - relaxes a minimum-curvature racing line inside a skill-dependent share of the road
 *   (coarse-to-fine; roughly 10-20 ms once per Rival on the 2.9 km course, linear in length);
 * - builds a speed profile from the line's curvature, the friction it is willing to use,
 *   grade, bank and a backward braking pass with trail-braking on a friction circle.
 *
 * Each frame `controls` does a constant amount of work: a speed-scheduled line tracker
 * (curvature feed-forward plus lateral and heading feedback), a speed controller with a
 * traction budget and slide guard, a barrier guard and a small recovery routine for spins
 * and wall pins. It reads only the public Vehicle state and returns Controls for
 * `stepVehicle`, so the same driver can run any car, including a QA car started on the
 * player's side of the road. State for each driven car lives in a WeakMap owned by the
 * Rival instance: no globals, no clocks, no randomness.
 */
import type { Controls, Track, Vehicle } from './types'
import { steeringLock, VEHICLE_SPEC } from './vehicle'

export type RivalSkill = 'club' | 'pro'

/** Tuning for one skill level. Distances in metres, accelerations in m/s^2. */
export interface RivalProfile {
  /** Lateral acceleration the speed plan allows in corners. */
  cornerGrip: number
  /** Deceleration the braking plan expects on a level road. */
  brakeDecel: number
  /** Clear space kept between the body and the barrier on the planned line. */
  wallMargin: number
  /** Share of the available road width the racing line may use, 0 .. 1. */
  lineWidth: number
  /** Speed ceiling. */
  topSpeed: number
  /** Natural frequency of the line tracker, rad/s; lower is smoother and lazier. */
  trackingFrequency: number
  /** Throttle and brake pedal rates, per second. */
  pedalRate: number
  /** Sideslip angle at which the driver starts to feather the throttle. */
  slipLimit: number
  /** Seconds of speed-plan preview, the driver's reaction time. */
  reaction: number
  /** Share of the planned braking rate at which the driver begins to brake, 0 .. 1. */
  brakeOnset: number
}

export const RIVAL_PROFILES: Readonly<Record<RivalSkill, Readonly<RivalProfile>>> = Object.freeze({
  club: Object.freeze({
    cornerGrip: 5.6,
    brakeDecel: 5.2,
    wallMargin: 1.05,
    lineWidth: 0.72,
    topSpeed: 33,
    trackingFrequency: 1.7,
    pedalRate: 2.5,
    slipLimit: 0.06,
    reaction: 0.45,
    brakeOnset: 0.55,
  }),
  pro: Object.freeze({
    cornerGrip: 7.5,
    brakeDecel: 7.4,
    wallMargin: 0.55,
    lineWidth: 1,
    topSpeed: 58,
    trackingFrequency: 2.3,
    pedalRate: 6,
    slipLimit: 0.09,
    reaction: 0.3,
    brakeOnset: 0.9,
  }),
})

const GRAVITY = 9.81
const GRID = 1 // metres between plan points
const RUN_ON = 80 // planned distance past the finish, for previews near the line
const START_BLEND = 55 // distance over which the start offset fades into the line
const HARD_GRIP = 8.2 // lateral acceleration the tracker never asks beyond (car limit is ~8.6)
const UNDERSTEER = 0.0019 // extra wheel angle per m/s^2 of lateral acceleration (measured)
const YAW_DAMPING = 0.06 // wheel angle per rad/s of yaw-rate error
const BALANCE_THROTTLE = 0.22 // roughly cancels engine drag torque at mid revs
const FULL_BRAKE = 8.4 // deceleration from a full brake pedal on a level road (measured, ABS)
const BRAKE_LOOK_DECEL = 2.5 // braking horizon assumes this gentle deceleration
const MAX_BRAKE_LOOK = 240 // metres; bounds the per-frame scan to 120 plan points
const WRONG_WAY = 1.15 // radians of yaw from the road direction
const STUCK_SPEED = 1.2
const STUCK_TIME = 1.4
const REVERSE_TIME = 1.3

interface DriverState {
  startS: number
  startOffset: number
  lastS: number
  throttle: number
  brake: number
  stuck: number
  reversing: number
}

/** One planned rival line and speed profile, able to drive any number of cars. */
export class Rival {
  readonly track: Track
  readonly skill: RivalSkill
  readonly profile: Readonly<RivalProfile>

  // Centre line in plan view, indexed by s / GRID.
  private readonly count: number
  private readonly cx: Float64Array
  private readonly cy: Float64Array
  private readonly theta: Float64Array
  // Racing line: lateral offset, heading, curvature and target speed.
  private readonly lineN: Float64Array
  private readonly lineHeading: Float64Array
  private readonly lineCurvature: Float64Array
  private readonly speed: Float64Array
  private readonly cars = new WeakMap<Vehicle, DriverState>()

  constructor(track: Track, skill: RivalSkill = 'club') {
    this.track = track
    this.skill = skill
    this.profile = RIVAL_PROFILES[skill]
    const count = Math.ceil((track.length + RUN_ON) / GRID) + 1
    this.count = count
    this.cx = new Float64Array(count)
    this.cy = new Float64Array(count)
    this.theta = new Float64Array(count)
    this.lineN = new Float64Array(count)
    this.lineHeading = new Float64Array(count)
    this.lineCurvature = new Float64Array(count)
    this.speed = new Float64Array(count)
    this.planCentre()
    this.planLine()
    this.planSpeed()
  }

  /** Planned lateral offset of the racing line at distance s. */
  lineAt(s: number): number {
    return this.lerpAt(this.lineN, s)
  }

  /** Planned speed at distance s, m/s. */
  targetSpeedAt(s: number): number {
    return this.lerpAt(this.speed, s)
  }

  /**
   * Controls for this frame. Call once per fixed step, right before `stepVehicle(car, ...)`
   * with the same dt, and only while the car is live (not during a countdown or pause):
   * the driver's pedal smoothing and stuck detection integrate dt.
   */
  controls(car: Vehicle, dt: number): Controls {
    const st = this.stateFor(car)
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
    const p = this.profile
    const u = car.forward
    const speed = Math.hypot(u, car.side)
    const s = car.s

    // Past the finish: settle to a stop without selecting reverse.
    st.lastS = s
    if (s >= this.track.length - 0.01) return command(0, speed > 1 ? 0.6 : 0, 0)
    const rescue = this.recover(car, st, step, speed)
    if (rescue) return rescue

    // --- Steering: follow the line with feed-forward curvature and speed-scheduled feedback.
    const v = Math.max(u, 0)
    const vFb = Math.max(v, 7)
    const fade = 1 - smoothstep(0, START_BLEND, s - st.startS)
    const offset = st.startOffset * fade
    const lineN = this.lineAt(s) + offset
    const thetaHere = this.lerpAt(this.theta, s)
    const beta = u > 2 ? Math.atan2(car.side, u) : 0
    const heading = thetaHere + car.yaw + beta
    const lineHeading = this.lerpAt(this.lineHeading, s) + offsetHeading(st.startOffset, s - st.startS)
    const lateralError = (car.lateral - lineN) * Math.cos(lineHeading - thetaHere)
    const headingError = wrapAngle(heading - lineHeading)
    const preview = s + v * 0.22 + 1
    const w = p.trackingFrequency
    let curvature =
      this.lerpAt(this.lineCurvature, preview) -
      ((w * w) / (vFb * vFb)) * lateralError -
      ((2 * 0.85 * w) / vFb) * headingError

    // Barrier guard: if the car will be near a wall within half a second, turn away hard.
    const road = this.track.sample(clamp(s, 0, this.track.length))
    const extent = VEHICLE_SPEC.length * 0.5 * Math.abs(Math.sin(car.yaw)) + VEHICLE_SPEC.width * 0.5 * Math.abs(Math.cos(car.yaw))
    const wallRoom = road.halfWidth - extent
    const vn = u * Math.sin(car.yaw) + car.side * Math.cos(car.yaw)
    const ahead = car.lateral + vn * 0.5
    const danger = ahead * vn > 0 ? smoothstep(wallRoom - 0.45, wallRoom + 0.05, Math.abs(ahead)) : 0
    if (danger > 0) curvature -= Math.sign(ahead) * danger * (HARD_GRIP / Math.max(v * v, 25))

    const grip = HARD_GRIP / Math.max(v * v, 1)
    curvature = clamp(curvature, -grip, grip)
    const lateralAccel = curvature * v * v
    let wheel = Math.atan(VEHICLE_SPEC.wheelbase * curvature) + UNDERSTEER * lateralAccel
    wheel += YAW_DAMPING * (curvature * v - car.yawRate)
    const steer = steerInputFor(wheel, u)

    // --- Speed: plan with preview, a traction budget and a slide guard.
    let target = this.minSpeedAhead(s, s + Math.max(2, v * p.reaction))
    // Running wide of the line in a corner: the car is at its limit, so ease off.
    const outward = -Math.sign(this.lerpAt(this.lineCurvature, s)) * lateralError
    if (outward > 0.35) target -= (outward - 0.35) * 3
    if (danger > 0.3 && v > 4) target = Math.min(target, v - 2 * danger)
    const error = target - v
    // Deceleration needed to make every slower point of the plan within braking range.
    const need = this.decelNeeded(s + v * p.reaction * 0.5, v)
    // The brakes must also hold back the slope (grade is negative downhill).
    const brakeAccel = Math.max(0, need - GRAVITY * road.grade)
    let throttle = need > 0.25 * p.brakeDecel ? 0 : clamp(error * 0.45 + (error > 0 ? 0.15 : 0), 0, 1)
    let brake = 0
    if (need > p.brakeOnset * p.brakeDecel) brake = clamp(brakeAccel / FULL_BRAKE, 0, 1)
    if (error < -0.4) brake = Math.max(brake, clamp((-error - 0.4) * 0.3, 0, 1))

    const usage = Math.abs(lateralAccel) / HARD_GRIP
    throttle = Math.min(throttle, clamp(1.25 - usage, 0.25, 1))
    // Mid-corner, hold a balancing throttle: a closed throttle on a descent means engine
    // braking on the driven rear axle, which lets the tail step out.
    if (usage > 0.35 && error > -1.8 && brake === 0) throttle = Math.max(throttle, BALANCE_THROTTLE * smoothstep(0.35, 0.6, usage))
    const slide = Math.abs(car.slip)
    if (slide > p.slipLimit) throttle *= clamp(1 - (slide - p.slipLimit) / 0.12, 0, 1)
    if (Math.abs(car.yawRate) > Math.abs(curvature * v) + 0.25 && car.yawRate * curvature >= 0) throttle *= 0.4
    if (slide > 0.35) brake = Math.min(brake, 0.2)

    // Low-speed: never press the brake hard enough at a standstill to select reverse.
    if (speed < 1.5) brake = Math.min(brake, 0.2)
    if (car.gear < 0) {
      throttle = 0.8
      brake = 0
    }

    const rate = p.pedalRate * step
    st.throttle = approach(st.throttle, throttle, throttle < st.throttle ? rate * 2.5 : rate)
    st.brake = approach(st.brake, brake, brake > st.brake ? rate * 1.5 : rate * 3)
    if (st.brake > 0.05) st.throttle = Math.min(st.throttle, 0.05)
    return command(st.throttle, st.brake, steer)
  }

  // -------------------------------------------------------------------------------------------
  // Per-car state and recovery

  private stateFor(car: Vehicle): DriverState {
    let st = this.cars.get(car)
    if (!st || Math.abs(car.s - st.lastS) > 25) {
      st = {
        startS: car.s,
        startOffset: car.lateral - this.lineAt(car.s),
        lastS: car.s,
        throttle: 0,
        brake: 0,
        stuck: 0,
        reversing: 0,
      }
      this.cars.set(car, st)
    }
    return st
  }

  /** Handles spins and wall pins. Returns controls while a rescue is under way, else null. */
  private recover(car: Vehicle, st: DriverState, dt: number, speed: number): Controls | null {
    // Not getting anywhere in a forward gear (nosed into a barrier, or wedged across the road).
    if (st.reversing <= 0) {
      if (speed < STUCK_SPEED && car.gear > 0) st.stuck += dt
      else if (speed > 2.5) st.stuck = 0
      if (st.stuck > STUCK_TIME) {
        st.stuck = 0
        st.reversing = REVERSE_TIME
      }
    }
    if (st.reversing > 0) {
      st.reversing -= dt
      st.throttle = 0
      st.brake = 0
      // Holding the brake at a standstill selects reverse and then drives it. Reversing with
      // the wheels turned toward the yaw swings the nose back down the road.
      return command(0, car.gear < 0 ? 0.9 : 1, Math.sign(car.yaw))
    }
    if (Math.abs(car.yaw) < WRONG_WAY) return null
    if (speed < 8) {
      // Facing across or up the road at low speed: turn round at full lock, gently.
      st.throttle = 0.45
      st.brake = 0
      return command(st.throttle, 0, -Math.sign(car.yaw))
    }
    // Still sliding quickly the wrong way: scrub speed and let the slide aids straighten it.
    st.throttle = 0
    st.brake = 0.7
    return command(0, 0.7, 0)
  }

  // -------------------------------------------------------------------------------------------
  // Planning

  private planCentre(): void {
    const { cx, cy, theta, count, track } = this
    const sub = 4
    const h = GRID / sub
    let x = 0
    let y = 0
    let heading = 0
    for (let i = 0; i < count; i++) {
      cx[i] = x
      cy[i] = y
      theta[i] = heading
      for (let k = 0; k < sub; k++) {
        const s = i * GRID + (k + 0.5) * h
        const turn = track.sample(clamp(s, 0, track.length)).curvature * h
        x += Math.cos(heading + turn * 0.5) * h
        y += Math.sin(heading + turn * 0.5) * h
        heading += turn
      }
    }
  }

  /** Minimum-curvature line by coarse-to-fine constrained relaxation. */
  private planLine(): void {
    const { cx, cy, theta, lineN, count, track, profile } = this
    const limit = new Float64Array(count)
    const half = VEHICLE_SPEC.width * 0.5
    for (let i = 0; i < count; i++) {
      const road = track.sample(clamp(i * GRID, 0, track.length))
      limit[i] = Math.max(0, (road.halfWidth - half - profile.wallMargin) * profile.lineWidth)
    }
    const nx = new Float64Array(count)
    const ny = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      nx[i] = -Math.sin(theta[i])
      ny[i] = Math.cos(theta[i])
    }
    const last = count - 1
    for (const stride of [32, 16, 8, 4, 2, 1]) {
      const iterations = stride >= 8 ? 200 : stride === 4 ? 80 : 40
      for (let it = 0; it < iterations; it++) {
        for (let i = stride; i <= last - stride; i += stride) {
          const a = i - stride
          const b = i + stride
          const mx = 0.5 * (cx[a] + nx[a] * lineN[a] + cx[b] + nx[b] * lineN[b])
          const my = 0.5 * (cy[a] + ny[a] * lineN[a] + cy[b] + ny[b] * lineN[b])
          const ideal = (mx - cx[i]) * nx[i] + (my - cy[i]) * ny[i]
          const next = lineN[i] + 1.6 * (ideal - lineN[i])
          lineN[i] = clamp(next, -limit[i], limit[i])
        }
        const tail = last - (last % stride)
        lineN[0] = clamp(lineN[stride], -limit[0], limit[0])
        for (let i = tail + 1; i <= last; i++) lineN[i] = lineN[tail]
      }
      // Fill points between the stride samples for the next, finer pass.
      if (stride > 1) {
        for (let i = 0; i < last; i += stride) {
          const b = Math.min(i + stride, last)
          for (let j = i + 1; j < b; j++) lineN[j] = lineN[i] + ((lineN[b] - lineN[i]) * (j - i)) / (b - i)
        }
      }
    }

    // Heading and curvature of the planned path in plan view.
    const px = new Float64Array(count)
    const py = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      px[i] = cx[i] + nx[i] * lineN[i]
      py[i] = cy[i] + ny[i] * lineN[i]
    }
    const heading = this.lineHeading
    for (let i = 0; i < count; i++) {
      const a = Math.max(0, i - 1)
      const b = Math.min(last, i + 1)
      const raw = Math.atan2(py[b] - py[a], px[b] - px[a])
      heading[i] = i === 0 ? raw : heading[i - 1] + wrapAngle(raw - heading[i - 1])
    }
    const curvature = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      const a = Math.max(0, i - 2)
      const b = Math.min(last, i + 2)
      const length = Math.hypot(px[b] - px[a], py[b] - py[a]) || 1
      curvature[i] = (heading[b] - heading[a]) / length
    }
    // Light smoothing so the feed-forward does not jitter on the plan grid.
    for (let i = 0; i < count; i++) {
      let sum = 0
      let n = 0
      for (let j = Math.max(0, i - 3); j <= Math.min(last, i + 3); j++) {
        sum += curvature[j]
        n++
      }
      this.lineCurvature[i] = sum / n
    }
  }

  private planSpeed(): void {
    const { speed, lineCurvature, count, track, profile } = this
    const last = count - 1
    const cap = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      const k = lineCurvature[i]
      const road = track.sample(clamp(i * GRID, 0, track.length))
      // Bank toward the inside of the turn helps; an adverse camber costs grip.
      const lateral = Math.max(2, profile.cornerGrip - GRAVITY * road.bank * Math.sign(k))
      cap[i] = Math.min(profile.topSpeed, Math.sqrt(lateral / Math.max(Math.abs(k), 1e-5)))
    }
    for (let i = 0; i < count; i++) {
      // Use the tightest point within a car length so the plan never jumps over a kink.
      let lo = cap[i]
      for (let j = Math.max(0, i - 2); j <= Math.min(last, i + 2); j++) lo = Math.min(lo, cap[j])
      speed[i] = lo
    }
    // Backward pass: brake in time for every corner, trading braking for cornering grip.
    for (let i = last - 1; i >= 0; i--) {
      const next = speed[i + 1]
      const road = track.sample(clamp(i * GRID, 0, track.length))
      const used = Math.min(0.95, (next * next * Math.abs(lineCurvature[i])) / profile.cornerGrip)
      const decel = Math.max(1, profile.brakeDecel * Math.sqrt(1 - used * used) + GRAVITY * road.grade)
      speed[i] = Math.min(speed[i], Math.sqrt(next * next + 2 * decel * GRID))
    }
  }

  /** Largest constant deceleration needed from speed v at s to meet the plan ahead. */
  private decelNeeded(s: number, v: number): number {
    const horizon = Math.min(MAX_BRAKE_LOOK, (v * v) / (2 * BRAKE_LOOK_DECEL) + 4)
    const first = clamp(Math.ceil(s / GRID), 0, this.count - 1)
    const last = clamp(Math.floor((s + horizon) / GRID), 0, this.count - 1)
    const v2 = v * v
    let need = 0
    for (let i = first; i <= last; i += 2) {
      const vi = this.speed[i]
      if (vi >= v) continue
      const d = Math.max(1, i * GRID - s)
      need = Math.max(need, (v2 - vi * vi) / (2 * d))
    }
    return need
  }

  private minSpeedAhead(from: number, to: number): number {
    const a = clamp(Math.floor(from / GRID), 0, this.count - 1)
    const b = clamp(Math.ceil(to / GRID), 0, this.count - 1)
    let lo = Infinity
    for (let i = a; i <= Math.min(b, a + 40); i++) lo = Math.min(lo, this.speed[i])
    return lo
  }

  private lerpAt(values: Float64Array, s: number): number {
    const x = clamp(s / GRID, 0, this.count - 1)
    const i = Math.min(Math.floor(x), this.count - 2)
    const t = x - i
    return values[i] + (values[i + 1] - values[i]) * t
  }
}

// ---------------------------------------------------------------------------------------------
// Helpers

function command(throttle: number, brake: number, steer: number): Controls {
  return { throttle, brake, steer: clamp(steer, -1, 1), handbrake: false }
}

/** Heading change the fading start offset adds to the line (radians, small angle). */
function offsetHeading(offset: number, travelled: number): number {
  if (travelled <= 0 || travelled >= START_BLEND) return 0
  const t = travelled / START_BLEND
  return -offset * (6 * t * (1 - t)) / START_BLEND
}

/**
 * Steering input that asks the rack for `wheel` radians at forward speed `u`: inverts the
 * speed-dependent lock and the centre expo of the vehicle's steering model.
 */
function steerInputFor(wheel: number, u: number): number {
  const shaped = clamp(wheel / steeringLock(u), -1, 1)
  const expo = 0.4 * clamp((Math.abs(u) - 6) / 28, 0, 1)
  if (expo < 1e-6) return shaped
  const y = Math.abs(shaped)
  const x = (-(1 - expo) + Math.sqrt((1 - expo) * (1 - expo) + 4 * expo * y)) / (2 * expo)
  return Math.sign(shaped) * clamp(x, 0, 1)
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x
}
function smoothstep(lo: number, hi: number, x: number): number {
  const t = clamp((x - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}
function approach(x: number, target: number, step: number): number {
  return x < target ? Math.min(target, x + step) : Math.max(target, x - step)
}
function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI)
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI
}
