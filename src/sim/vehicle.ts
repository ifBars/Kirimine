/**
 * Rear-drive 1990s turbo coupe on a road-relative (Frenet) frame.
 *
 * Model: single-track chassis with longitudinal and lateral load transfer, a combined-slip
 * rear axle driven through a clutch and a five-speed automatic with a turbocharged engine,
 * ABS service brakes, a locking handbrake, rigid-body barrier impulses and a sprung body for
 * roll and pitch.
 *
 * By default it drives as a gripping sports car: wider rear tyres keep a grip margin over the
 * front, so the car pushes progressively at the limit instead of swapping ends. Pulling the
 * handbrake at speed latches drift mode, which lets the tail be held out on the throttle and
 * linked from one direction to the other; it releases once the car has gripped up again.
 *
 * In drift mode the driver picks the angle and the car follows it smoothly: steering into the
 * turn holds the slide and throttle sets its depth (~17 to ~46 degrees), centring or
 * countersteering unwinds it in about a second, and holding opposite lock through straight
 * swings it into the next drift. The handbrake drops to a gear with torque, the rear tyres keep
 * more force past their peak, and on the power the slide scrubs less speed, so throttle pulls
 * the car round the bend instead of only bleeding speed.
 *
 * Driver aids, all tuned for a keyboard:
 * - steering input is rate limited, progressive at speed and its lock shrinks with speed;
 * - grip mode only: traction control holds the rear tyres at their peak and a stability aid
 *   stops sideslip the driver did not ask for (throttle, lift or braking mid-corner);
 * - caster-style countersteer turns the front wheels toward the direction of travel in a slide;
 * - a slide guard damps sideslip growth past ~37 degrees, pushes back past ~57 and trims power;
 * - a recovery aid straightens the car once the driver stops steering into the slide;
 * - drift mode only: an angle-tracking yaw aid on a rate-limited, eased target (no snap), and
 *   traction control that catches the rear tyres while a drift is being unwound.
 *
 * Conventions follow types.ts. `slip` is atan2(side, forward): negative in a right-hand drift
 * (the car travels to the left of its nose); in reverse gear it is measured from the tail.
 * Brake held at a standstill selects reverse, where brake drives and throttle brakes.
 *
 * Garage parts and setup (tuning.ts) apply per car through setVehicleTune; a car without a tune,
 * or with stockTune, runs the stock constants unchanged.
 *
 * Everything runs in fixed internal substeps of 1/240 s, so results are deterministic for a
 * given sequence of inputs and frame times. Extra per-car state lives in a WeakMap, rebuilt
 * from the visible fields if a car object arrives without it (for example a copied car).
 */
import type { Controls, RoadSample, Track, Vehicle } from './types'
import { isStockTune, stockTune, tuneModel, validateTune, type Tune } from './tuning'

// ---------------------------------------------------------------------------------------------
// Constants

const GRAVITY = 9.81
const SUBSTEP = 1 / 240
const MAX_FRAME = 0.1
const RAD_TO_RPM = 60 / (2 * Math.PI)
const RPM_TO_RAD = 1 / RAD_TO_RPM

// Chassis
const MASS = 1280
const YAW_INERTIA = 2150
const CG_TO_FRONT = 1.17
const CG_TO_REAR = 1.33
const WHEELBASE = CG_TO_FRONT + CG_TO_REAR
const CG_HEIGHT = 0.5
const TRACK_WIDTH = 1.48
const BODY_HALF_LENGTH = 2.2
const BODY_HALF_WIDTH = 0.87
const FRONT_ROLL_SHARE = 0.56
const AERO_DRAG = 0.36 // 0.5 * air density * Cd * frontal area
const ROLLING_RESISTANCE = 0.013
/** Lateral impulse mass seen at each axle; couples translation with yaw. */
const AXLE_MASS_FRONT = 1 / (1 / MASS + (CG_TO_FRONT * CG_TO_FRONT) / YAW_INERTIA)
const AXLE_MASS_REAR = 1 / (1 / MASS + (CG_TO_REAR * CG_TO_REAR) / YAW_INERTIA)
const MAX_YAW_RATE = 4.5

// Tyres on a dry-to-damp mountain road
const ROAD_GRIP = 1.0
const TAN_PEAK_FRONT = Math.tan(0.12)
const TAN_PEAK_REAR = Math.tan(0.105)
const SLIP_RATIO_PEAK = 0.1
const FRONT_FALLOFF = 0.18
const REAR_FALLOFF = 0.24
/** Past the peak in drift mode the rear tyres keep more of their force, so a slide still corners. */
const REAR_FALLOFF_DRIFT = 0.1
/** Wider rear tyres: the rear axle keeps a grip margin so the car pushes at the limit. */
const REAR_GRIP = 1.08
/** Rear grip relative to the front once drift mode is latched: the tail can be held out. */
const REAR_GRIP_DRIFT = 1.04
const FALLOFF_WIDTH = 1.4
const LOAD_SENSITIVITY = 0.12
const SLIP_REF_SPEED = 3

// Steering
const ROAD_LOCK = 0.75
const MAX_LOCK = 0.825
const MIN_LOCK = 0.14
const RACK_RATE = 3.6
const COUNTERSTEER_GAIN = 0.9
const COUNTERSTEER_DEADZONE = 0.07

// Slide guard and recovery aid (sideslip in radians, outputs in rad/s^2)
const SLIDE_SOFT = 0.65
const SLIDE_HARD = 1.0
const GUARD_GAIN = 10
const PUSH_GAIN = 22
const RECOVER_GAIN = 2.2
const DAMP_GAIN = 2.5

// Driving intent. A handbrake pull at speed latches drift mode; it stays latched while the
// car keeps sliding (so slides can be linked) and fades once the car has gripped up again.
// Outside drift mode the car drives as a gripping sports car: traction control holds the
// rear tyres at their peak and a stability aid stops unintended slides from growing.
const DRIFT_ARM_SPEED = 6
const DRIFT_HOLD_SLIP = 0.14
const DRIFT_GRACE = 0.7
const DRIFT_FADE = 0.5
const TC_SLIP = 0.95
const TC_CUT_RATE = 30
const TC_RESTORE_RATE = 3
const TC_MIN = 0.12
const ESC_START = 0.06
const ESC_FULL = 0.16
const ESC_RATE_GAIN = 8
const ESC_ANGLE_GAIN = 10

// Drift mode handling. The driver chooses the angle: steering into the turn holds the slide,
// throttle sets how deep it runs, and centring or countersteering straightens the car. An
// active yaw aid (like a skilled driver's hands and feet) tracks that angle within a limited
// authority, so a short handbrake tap is enough to start a slide and letting go ends it.
const DRIFT_ANGLE_BASE = 0.28
const DRIFT_ANGLE_THROTTLE = 0.41
const DRIFT_ANGLE_HANDBRAKE = 0.6
const DRIFT_HOLD_FROM = 0.05
const DRIFT_HOLD_FULL = 0.35
const DRIFT_ANGLE_GAIN = 10
const DRIFT_RATE_GAIN = 5
const DRIFT_YAW_LIMIT = 4
/** How fast the requested angle may grow and shrink (rad/s): rotation builds and unwinds smoothly. */
const DRIFT_TARGET_RISE = 0.86
const DRIFT_TARGET_FALL = 1.09
const DRIFT_TARGET_FALL_COUNTER = 1.37
const DRIFT_TARGET_ACCEL = 3.15
const DRIFT_TARGET_EASE = 4
const DRIFT_LINK_ANGLE = 0.14
const DRIFT_LINK_STEER = 0.5
const DRIFT_LINK_TIME = 0.1
const DRIFT_PULL = 0.9
/** Engine speed the gearbox aims for when the handbrake starts a drift: a gear with torque. */
const DRIFT_GEAR_RPM = 4400

// Brakes
const BRAKE_FORCE = 1.3 * MASS * GRAVITY
const BRAKE_BIAS_FRONT = 0.68
const HANDBRAKE_TORQUE = 4500
const HOLD_BRAKE = 0.35

// Engine and driveline
const IDLE_RPM = 900
const LIMIT_RPM = 7600
const LIMIT_RESUME_RPM = 7450
const REVERSE_LIMIT_RPM = 4300
const IDLE_W = IDLE_RPM * RPM_TO_RAD
const ENGINE_INERTIA = 0.2
const WHEEL_INERTIA = 2.6 // driven pair plus half shafts
const WHEEL_RADIUS = 0.315
const GEARS = [3.25, 1.95, 1.38, 1.04, 0.82] as const
const REVERSE_RATIO = 3.3
const FINAL_DRIVE = 4.1
const DRIVELINE_EFFICIENCY = 0.88
const CLUTCH_TORQUE = 520
const SYNC_COUPLING = 8
const BOOST_TORQUE = 185
const REVERSE_THROTTLE = 0.85

// Automatic gearbox
const STOP_SPEED = 0.7
const REVERSE_DELAY = 0.3
const FORWARD_DELAY = 0.12
const UPSHIFT_TIME = 0.11
const DOWNSHIFT_TIME = 0.08
const SHIFT_COOLDOWN = 0.45
const BRAKE_HOLD_TIME = 1.2

// Body motion (roll and pitch relative to the road surface)
const ROLL_GAIN = 0.0055
const PITCH_GAIN = 0.0032
const ROLL_FREQ = 11
const PITCH_FREQ = 12
const ROLL_DAMPING = 0.5
const PITCH_DAMPING = 0.55
const MAX_ROLL = 0.14
const MAX_PITCH = 0.09

// Barriers
const WALL_FRICTION = 0.32
const IMPACT_DECAY = 0.12

/** Public numbers for HUD, audio and AI drivers. */
export const VEHICLE_SPEC = {
  mass: MASS,
  length: BODY_HALF_LENGTH * 2,
  width: BODY_HALF_WIDTH * 2,
  wheelbase: WHEELBASE,
  frontAxle: CG_TO_FRONT,
  track: TRACK_WIDTH,
  wheelRadius: WHEEL_RADIUS,
  idleRpm: IDLE_RPM,
  redlineRpm: LIMIT_RPM,
  gearCount: GEARS.length,
  ratios: GEARS,
  finalDrive: FINAL_DRIVE,
  maxSteer: MAX_LOCK,
} as const

/** Extra signals that are not in the Vehicle contract: useful for audio and HUD. */
export interface VehicleTelemetry {
  boost: number // 0 .. 1 turbo boost
  throttle: number // 0 .. 1 applied after aids
  braking: number // 0 .. 1 service brake applied
  wheelSpin: number // rear contact patch slip speed, m/s
  wheelSpeed: number // signed rear wheel peripheral speed, m/s
  clutchLocked: boolean
  shifting: boolean
  shiftDirection: number // +1 during an upshift, -1 on a downshift
  limiter: boolean // fuel cut active
  wallContact: boolean
  assist: number // 0 .. 1 how hard the slide aids are working
  driftMode: number // 0 grip driving .. 1 drift mode latched by the handbrake
}

// ---------------------------------------------------------------------------------------------
// Per-car parameters (garage tune)

/**
 * Physical values a tune can change. STOCK_PARAMS holds the stock constants themselves and a
 * tuned set is built from them with multipliers that are exactly 1 at stock, so a car with
 * stockTune applied (or no tune at all) runs bit for bit like the original model.
 */
interface Params {
  tune: Readonly<Tune>
  mass: number
  yawInertia: number
  axleMassFront: number
  axleMassRear: number
  gripFront: number
  gripRear: number
  tanPeakFront: number
  tanPeakRear: number
  frontFalloff: number
  rearFalloff: number
  rolling: number
  naTorque: number
  boostTorque: number
  boostFrom: number
  boostFull: number
  boostFade: number
  spoolFrom: number
  spoolFull: number
  spoolRise: number
  brakeForce: number
  brakeBias: number
  absShare: number
  finalDrive: number
  rollGain: number
  pitchGain: number
  rollFreq: number
  pitchFreq: number
  loadTau: number
}

const STOCK_PARAMS: Params = Object.freeze({
  tune: stockTune,
  mass: MASS,
  yawInertia: YAW_INERTIA,
  axleMassFront: AXLE_MASS_FRONT,
  axleMassRear: AXLE_MASS_REAR,
  gripFront: ROAD_GRIP,
  gripRear: ROAD_GRIP,
  tanPeakFront: TAN_PEAK_FRONT,
  tanPeakRear: TAN_PEAK_REAR,
  frontFalloff: FRONT_FALLOFF,
  rearFalloff: REAR_FALLOFF,
  rolling: ROLLING_RESISTANCE,
  naTorque: 1,
  boostTorque: BOOST_TORQUE,
  boostFrom: 2000,
  boostFull: 3900,
  boostFade: 0.45,
  spoolFrom: 1800,
  spoolFull: 3600,
  spoolRise: 0.32,
  brakeForce: BRAKE_FORCE,
  brakeBias: BRAKE_BIAS_FRONT,
  absShare: 0.8,
  finalDrive: FINAL_DRIVE,
  rollGain: ROLL_GAIN,
  pitchGain: PITCH_GAIN,
  rollFreq: ROLL_FREQ,
  pitchFreq: PITCH_FREQ,
  loadTau: 0.06,
})

function buildParams(input: Tune): Params {
  const tune = Object.freeze(validateTune(input))
  if (isStockTune(tune)) return STOCK_PARAMS
  const m = tuneModel(tune)
  const mass = m.mass
  const yawInertia = YAW_INERTIA * m.inertia
  const s = STOCK_PARAMS
  return Object.freeze({
    tune,
    mass,
    yawInertia,
    axleMassFront: 1 / (1 / mass + (CG_TO_FRONT * CG_TO_FRONT) / yawInertia),
    axleMassRear: 1 / (1 / mass + (CG_TO_REAR * CG_TO_REAR) / yawInertia),
    gripFront: ROAD_GRIP * m.gripFront,
    gripRear: ROAD_GRIP * m.gripRear,
    tanPeakFront: Math.tan(Math.atan(TAN_PEAK_FRONT) * m.stiffFront),
    tanPeakRear: Math.tan(Math.atan(TAN_PEAK_REAR) * m.stiffRear),
    frontFalloff: FRONT_FALLOFF + m.breakaway,
    rearFalloff: REAR_FALLOFF + m.breakaway,
    rolling: ROLLING_RESISTANCE * m.rolling,
    naTorque: m.naTorque,
    boostTorque: BOOST_TORQUE * m.boostTorque,
    boostFrom: s.boostFrom + m.spoolDelay,
    boostFull: s.boostFull + m.spoolDelay,
    boostFade: m.boostFade,
    spoolFrom: s.spoolFrom + m.spoolDelay,
    spoolFull: s.spoolFull + m.spoolDelay,
    spoolRise: m.spoolRise,
    brakeForce: BRAKE_FORCE * m.brakeForce,
    brakeBias: m.brakeBias,
    absShare: m.absShare,
    finalDrive: FINAL_DRIVE * m.finalDrive,
    // Stiffer springs and dampers: less roll and pitch per g, a quicker body and tyre load response.
    rollGain: ROLL_GAIN / m.spring,
    pitchGain: PITCH_GAIN / m.spring,
    rollFreq: ROLL_FREQ * Math.sqrt(m.spring),
    pitchFreq: PITCH_FREQ * Math.sqrt(m.spring),
    loadTau: 0.06 / Math.sqrt(m.spring),
  })
}

const tunes = new WeakMap<Vehicle, Params>()
/** Parameters of the car being simulated right now; set only for the span of a public call. */
let P: Params = STOCK_PARAMS

function paramsOf(car: Vehicle): Params {
  return tunes.get(car) ?? STOCK_PARAMS
}

function withParams<T>(car: Vehicle, run: () => T): T {
  const outer = P
  P = paramsOf(car)
  try {
    return run()
  } finally {
    P = outer
  }
}

// ---------------------------------------------------------------------------------------------
// Per-car state

interface DriveState {
  steerIn: number
  engW: number
  wheelV: number
  locked: boolean
  launching: boolean
  boost: number
  cut: boolean
  shiftTimer: number
  shiftTarget: number
  shiftCooldown: number
  brakeHold: number
  dirTimer: number
  axF: number
  ayF: number
  rollVel: number
  pitchVel: number
  prevBeta: number
  betaRate: number
  fyRear: number
  skid: number
  contact: boolean
  throttle: number
  braking: number
  assist: number
  wheelSpin: number
  drift: number // 0 grip mode .. 1 drift mode
  driftGrace: number
  tc: number // traction control throttle factor
  rearSlip: number // last normalised rear combined slip
  driftDir: number // +1 drifting round a right-hander, -1 a left-hander, 0 not chosen yet
  driftTarget: number // slide angle the drift aid is tracking, rate limited
  driftTargetRate: number
  driftHold: number // 0 .. 1 how firmly the driver is holding the slide
  linkTimer: number
}

const states = new WeakMap<Vehicle, DriveState>()

function freshState(car: Vehicle): DriveState {
  const roadEng = (car.forward / WHEEL_RADIUS) * overallRatio(car.gear)
  const locked = roadEng > IDLE_W * 1.1
  return {
    steerIn: clamp(car.steer / MAX_LOCK, -1, 1),
    engW: locked ? roadEng : IDLE_W,
    wheelV: car.forward,
    locked,
    launching: false,
    boost: 0,
    cut: false,
    shiftTimer: 0,
    shiftTarget: car.gear,
    shiftCooldown: 0,
    brakeHold: 0,
    dirTimer: 0,
    axF: 0,
    ayF: 0,
    rollVel: 0,
    pitchVel: 0,
    prevBeta: NaN,
    betaRate: 0,
    fyRear: 0,
    skid: 0,
    contact: false,
    throttle: 0,
    braking: 0,
    assist: 0,
    wheelSpin: 0,
    drift: 0,
    driftGrace: 0,
    tc: 1,
    rearSlip: 0,
    driftDir: 0,
    driftTarget: 0,
    driftTargetRate: 0,
    driftHold: 0,
    linkTimer: 0,
  }
}

function stateOf(car: Vehicle): DriveState {
  let st = states.get(car)
  if (!st) {
    st = freshState(car)
    states.set(car, st)
  }
  return st
}

// ---------------------------------------------------------------------------------------------
// Public API

/** A car at rest on the road, or rolling straight at `speed` m/s in a suitable gear. */
export function createVehicle(s = 0, lateral = -1.6, speed = 0): Vehicle {
  const forward = Math.max(0, finiteOr(speed, 0))
  const gear = gearForSpeed(forward)
  const car: Vehicle = {
    s,
    lateral,
    yaw: 0,
    yawRate: 0,
    forward,
    side: 0,
    steer: 0,
    rpm: Math.max(IDLE_RPM, (forward / WHEEL_RADIUS) * overallRatio(gear) * RAD_TO_RPM),
    gear,
    slip: 0,
    skid: 0,
    impact: 0,
    roll: 0,
    pitch: 0,
  }
  states.set(car, freshState(car))
  return car
}

/** Advances the car by dt seconds (normally 1/120) using fixed 1/240 s substeps. */
export function stepVehicle(car: Vehicle, controls: Controls, track: Track, dt: number): void {
  if (!(dt > 0)) return
  const st = withParams(car, () => stateOf(car))
  const frame = Math.min(dt, MAX_FRAME)
  const count = Math.max(1, Math.ceil(frame / SUBSTEP - 1e-9))
  const h = frame / count
  const input: Controls = {
    response: controls.response,
    throttle: unit(controls.throttle),
    brake: unit(controls.brake),
    steer: clamp(finiteOr(controls.steer, 0), -1, 1),
    handbrake: controls.handbrake === true,
  }
  const outer = P
  P = paramsOf(car)
  try {
    for (let i = 0; i < count; i++) substep(car, st, input, track, h)
    if (!isSane(car, st)) recover(car, track)
  } finally {
    P = outer
  }
}

/**
 * Fits garage parts and setup to one car. The tune is validated (see validateTune) and kept per
 * car object, so cars without a tune, such as AI rivals, stay stock and nothing global changes.
 * It survives the internal NaN recovery; a car made anew by createVehicle starts stock again.
 * Apply it before stepping the car. Applied to a rolling car, the engine is re-synced to the
 * new final drive (and a gear that would over-rev is swapped for a safe one).
 */
export function setVehicleTune(car: Vehicle, tune: Tune): void {
  const before = paramsOf(car)
  const params = buildParams(tune)
  if (params === before) return
  if (params === STOCK_PARAMS) tunes.delete(car)
  else tunes.set(car, params)
  withParams(car, () => {
    const st = stateOf(car)
    if (car.gear > 0 && st.shiftTimer <= 0) {
      const roadRpm = (Math.abs(st.wheelV) / WHEEL_RADIUS) * overallRatio(car.gear) * RAD_TO_RPM
      if (roadRpm > 6500) {
        car.gear = gearForSpeed(st.wheelV)
        st.shiftTarget = car.gear
      }
    }
    if (st.locked) st.engW = Math.max((st.wheelV / WHEEL_RADIUS) * overallRatio(car.gear), IDLE_W * 0.85)
    car.rpm = st.engW * RAD_TO_RPM
  })
}

/** The validated tune this car runs (stockTune values for a car that was never tuned). */
export function readVehicleTune(car: Vehicle): Tune {
  return { ...paramsOf(car).tune }
}

/** Full front wheel angle that full steering input asks for at this speed. */
export function steeringLock(speed: number): number {
  const v = Math.max(Math.abs(speed), 1)
  const lock = lerp(MAX_LOCK, ROAD_LOCK, smoothstep(3.65, 5.7, v))
  return clamp((WHEELBASE * ROAD_GRIP * GRAVITY) / (v * v) + 1.3 * Math.atan(TAN_PEAK_FRONT), MIN_LOCK, lock)
}

export function readVehicleTelemetry(car: Vehicle): VehicleTelemetry {
  const st = withParams(car, () => stateOf(car))
  return {
    boost: st.boost,
    throttle: st.throttle,
    braking: st.braking,
    wheelSpin: st.wheelSpin,
    wheelSpeed: st.wheelV,
    clutchLocked: st.locked,
    shifting: st.shiftTimer > 0,
    shiftDirection: st.shiftTimer > 0 ? Math.sign(st.shiftTarget-car.gear) : 0,
    limiter: st.cut,
    wallContact: st.contact,
    assist: st.assist,
    driftMode: st.drift,
  }
}

// ---------------------------------------------------------------------------------------------
// Simulation step

interface AxleForces {
  fx: number
  fy: number
  slip: number // normalised combined slip, 1 = peak grip
  slipSpeed: number // contact patch sliding speed, m/s
}

const front: AxleForces = { fx: 0, fy: 0, slip: 0, slipSpeed: 0 }
const rear: AxleForces = { fx: 0, fy: 0, slip: 0, slipSpeed: 0 }

function substep(car: Vehicle, st: DriveState, input: Controls, track: Track, h: number): void {
  const road = track.sample(clamp(car.s, 0, track.length))
  const u = car.forward
  const v = car.side
  const speed = Math.hypot(u, v)

  updateGearbox(car, st, input, h, u, v)
  const reverse = car.gear < 0
  let drive = reverse ? input.brake * REVERSE_THROTTLE : input.throttle
  let brake = reverse ? input.throttle : input.brake
  const holding = drive < 0.05 && speed < 0.5 && !input.handbrake
  if (holding) brake = Math.max(brake, HOLD_BRAKE)

  updateSteering(car, st, input, h)
  updateIntent(car, st, input, h)

  const aid = slideAid(car, st, h, drive)
  aid.yaw += driftAssist(car, st, h, drive, input.handbrake)
  drive *= aid.power
  drive *= tractionTrim(st, car)
  drive *= tractionControl(car, st, h)
  // At walking pace the digital accelerator needs enough travel for a
  // tight manoeuvre. Reserve torque for the front tyres at large lock.
  // Rolling out of the turn restores full power without a mode switch.
  const parking = (1 - st.drift) * (1 - smoothstep(3.7, 5.9, speed))
  const tight = parking * smoothstep(.36, .74, Math.abs(car.steer))
  drive *= 1 - tight * smoothstep(1.2, 3.75, speed) * (reverse ? .74 : .80)

  // Axle loads from the filtered body accelerations (the suspension takes time to load up).
  const weight = P.mass * GRAVITY
  const pitchShift = (P.mass * st.axF * CG_HEIGHT) / WHEELBASE
  const fzFront = Math.max((weight * CG_TO_REAR) / WHEELBASE - pitchShift, 0.12 * weight)
  const fzRear = Math.max((weight * CG_TO_FRONT) / WHEELBASE + pitchShift, 0.12 * weight)
  const rollShift = (P.mass * Math.abs(st.ayF) * CG_HEIGHT) / TRACK_WIDTH
  const gripFront = P.gripFront * fzFront * loadPenalty(FRONT_ROLL_SHARE * rollShift, fzFront)
  const gripRear = lerp(REAR_GRIP, REAR_GRIP_DRIFT, st.drift) * P.gripRear * fzRear * loadPenalty((1 - FRONT_ROLL_SHARE) * rollShift, fzRear)

  const brakeFront = brake * P.brakeForce * P.brakeBias
  const absCap = gripRear * (0.1 + P.absShare * Math.sqrt(Math.max(0, 1 - (st.fyRear / gripRear) ** 2)))
  const brakeRear = Math.min(brake * P.brakeForce * (1 - P.brakeBias), absCap)
  st.braking = brake

  frontAxle(car, gripFront, brakeFront, h)
  driveline(car, st, h, drive, input.handbrake, brakeRear, gripRear)
  st.fyRear = rear.fy
  st.rearSlip = rear.slip

  // Body forces in the car frame.
  const cy = Math.cos(car.yaw)
  const sy = Math.sin(car.yaw)
  const grade = road.grade
  const bank = road.bank
  let tyreX = front.fx + rear.fx
  let tyreY = front.fy + rear.fy
  // Drift mode, on the power: the slide scrubs less speed, so throttle pulls the car round the
  // bend. Only the drag along the path is eased; the cornering force across it is untouched.
  const pull = driftPull(car, st, drive, speed)
  if (pull > 0) {
    const along = (tyreX * u + tyreY * v) / speed
    if (along < 0) {
      tyreX -= (pull * along * u) / speed
      tyreY -= (pull * along * v) / speed
    }
  }
  let fx = tyreX + weight * (-grade * cy - bank * sy)
  let fy = tyreY + weight * (grade * sy - bank * cy)
  if (speed > 1e-6) {
    // Aero drag plus rolling resistance, both opposing the direction of travel.
    const rolling = P.rolling * weight * Math.min(1, speed / 0.5)
    const resist = AERO_DRAG * speed + rolling / speed
    fx -= resist * u
    fy -= resist * v
  }
  const moment = CG_TO_FRONT * front.fy - CG_TO_REAR * rear.fy

  let nu = u + (h * fx) / P.mass
  let nv = v + (h * fy) / P.mass
  // While the handbrake releases, caster, rear load and the slide aid
  // briefly act together. Let the tyre forces steer the line, but blend
  // the sharpest yaw impulses into a progressive rotation of the body.
  let rotation = moment / P.yawInertia + aid.yaw
  if (st.drift > 0 && speed > 4) {
    const limit = input.response === 'sport' ? 5.25 : input.response === 'smooth' ? 3.9 : 4.45
    const above = Math.max(0, Math.abs(rotation) - limit * .57)
    const span = limit * .43
    const softened = span * Math.tanh(above / span)
    rotation -= Math.sign(rotation) * (above - softened) * st.drift * smoothstep(4, 9, speed)
  }
  let r = car.yawRate + h * rotation
  r = clamp(r, -MAX_YAW_RATE, MAX_YAW_RATE)
  // The car frame turns under the velocity vector.
  const turn = r * h
  const ct = Math.cos(turn)
  const stn = Math.sin(turn)
  const ru = nu * ct + nv * stn
  nv = -nu * stn + nv * ct
  nu = ru

  // At low speed the dynamic tyre approximation loses its velocity
  // reference. Blend into the rolling constraints of both axles. Project
  // in the mass/inertia metric so even a rapid lock reversal can't inject
  // kinetic energy. Signed longitudinal speed gives the correct reverse arc.
  if (parking > 0 && !input.handbrake) {
    const curvature = Math.tan(car.steer) / WHEELBASE
    const lateral = CG_TO_REAR * curvature
    const inertia = P.yawInertia / P.mass
    const roll = (nu + lateral * nv + inertia * curvature * r) /
      (1 + lateral * lateral + inertia * curvature * curvature)
    const coupling = parking * (1 - smoothstep(.12, .55, brake)) * (1 - Math.exp(-h * 32))
    nu = lerp(nu, roll, coupling)
    nv = lerp(nv, roll * lateral, coupling)
    r = lerp(r, roll * curvature, coupling)
  }

  if (holding && Math.hypot(nu, nv) < 0.08 && Math.abs(r) < 0.08) {
    nu = 0
    nv = 0
    r = 0
    st.wheelV = 0
  }
  car.forward = nu
  car.side = nv
  car.yawRate = r

  advanceOnRoad(car, road, h)
  st.contact = false
  collideWalls(car, st, road, h, drive)
  clampEnds(car, track)

  updateBody(car, st, h)
  updateOutputs(car, st, h)
}

// ---------------------------------------------------------------------------------------------
// Gearbox

function overallRatio(gear: number): number {
  if (gear < 0) return -REVERSE_RATIO * P.finalDrive
  const index = clamp(Math.round(gear), 1, GEARS.length) - 1
  return GEARS[index] * P.finalDrive
}

/** Lowest forward gear that keeps the engine under `rpm` at this road speed. */
function gearForSpeed(speed: number, rpm = 6500): number {
  for (let gear = 1; gear < GEARS.length; gear++) {
    if ((Math.abs(speed) / WHEEL_RADIUS) * overallRatio(gear) * RAD_TO_RPM <= rpm) return gear
  }
  return GEARS.length
}

function engageDirection(car: Vehicle, st: DriveState, gear: number): void {
  car.gear = gear
  st.shiftTimer = 0
  st.shiftTarget = gear
  st.shiftCooldown = SHIFT_COOLDOWN
  st.locked = false
  st.launching = true
  st.dirTimer = 0
}

function startShift(car: Vehicle, st: DriveState, direction: number): void {
  st.shiftTarget = clamp(car.gear + direction, 1, GEARS.length)
  st.shiftTimer = direction > 0 ? UPSHIFT_TIME : DOWNSHIFT_TIME
  st.shiftCooldown = SHIFT_COOLDOWN
  st.locked = false
  st.launching = false
}

function updateGearbox(car: Vehicle, st: DriveState, input: Controls, h: number, u: number, v: number): void {
  st.shiftCooldown = Math.max(0, st.shiftCooldown - h)
  st.brakeHold = input.brake > 0.25 ? BRAKE_HOLD_TIME : Math.max(0, st.brakeHold - h)
  const stopped = Math.abs(u) < STOP_SPEED

  // Hold the brake at a standstill to select reverse; hold throttle to drive off again.
  if (car.gear > 0) {
    const wantsReverse = stopped && input.brake > 0.3 && input.throttle < 0.1
    st.dirTimer = wantsReverse ? st.dirTimer + h : 0
    if (st.dirTimer >= REVERSE_DELAY) engageDirection(car, st, -1)
  } else {
    const wantsForward = stopped && input.throttle > 0.3 && input.brake < 0.1
    st.dirTimer = wantsForward ? st.dirTimer + h : 0
    if (st.dirTimer >= FORWARD_DELAY) engageDirection(car, st, 1)
  }
  if (car.gear < 0) return

  if (st.shiftTimer > 0) {
    st.shiftTimer -= h
    if (st.shiftTimer <= 0) {
      st.shiftTimer = 0
      car.gear = st.shiftTarget
    }
    return
  }
  if (car.gear > 1 && Math.abs(u) < 3) {
    car.gear = 1
    st.locked = false
    return
  }
  // A handbrake pull at speed drops straight to a gear with torque for the slide.
  if (input.handbrake && u > DRIFT_ARM_SPEED) {
    const target = gearForSpeed(Math.hypot(u, v), DRIFT_GEAR_RPM)
    if (target !== car.gear) {
      startShift(car, st, target - car.gear)
      return
    }
  }
  const gear = car.gear
  // Judge by ground speed rather than the forward component so a drift does not read as slow.
  const roadRpm = (Math.hypot(u, v) / WHEEL_RADIUS) * overallRatio(gear) * RAD_TO_RPM
  // Far past the limiter (a teleport or a rolling restart): pick a sensible gear outright.
  if (roadRpm > 7900 && gear < GEARS.length) {
    car.gear = gearForSpeed(u)
    st.locked = false
    st.launching = false
    return
  }
  if (st.shiftCooldown > 0) return

  const throttle = input.throttle
  const sliding = u > 1 && Math.abs(Math.atan2(v, u)) > 0.3
  // Hold the gear through braking zones, handbrake turns, slides and fast corners.
  const held = st.brakeHold > 0 || input.handbrake || sliding || Math.abs(st.ayF) > 4.5
  const upAt = throttle > 0.85 ? 7250 : lerp(3000, 6900, throttle / 0.85)
  // In a drift the rear tyres spin well above road speed: leave them rev room to drive the car.
  // Keep the short launch gear out of a second-gear handbrake entry.
  // Without this, kickdown snatches first and shifts straight back up
  // as soon as the rear comes around.
  const enteringInSecond = gear === 2 && st.driftHold > .1
  const drifting = st.drift > 0.5 && (sliding || enteringInSecond)
  const upLimit = drifting ? DRIFT_GEAR_RPM + 900 : held ? 7350 : upAt
  if (gear < GEARS.length && roadRpm > upLimit && input.brake < 0.2) {
    startShift(car, st, 1)
    return
  }
  if (gear > 1) {
    const lowerRpm = (roadRpm * GEARS[gear - 2]) / GEARS[gear - 1]
    let downAt = lerp(1600, 3500, throttle)
    let ceiling = 6300
    if (input.brake > 0.25) {
      downAt = 4200
      ceiling = 6600
    } else if (drifting) {
      // Keep the engine on boost through a drift so the throttle can rotate and drive the car.
      downAt = DRIFT_GEAR_RPM - 1300
      ceiling = DRIFT_GEAR_RPM + 600
    } else if (sliding || input.handbrake) {
      downAt = 2000
    } else if (throttle > 0.9) {
      downAt = Math.max(downAt, 3300)
    }
    if (roadRpm < downAt && lowerRpm < ceiling) startShift(car, st, -1)
  }
}

// ---------------------------------------------------------------------------------------------
// Steering and driver aids

function updateSteering(car: Vehicle, st: DriveState, input: Controls, h: number): void {
  const u = car.forward
  const v = car.side
  const pace = clamp((Math.abs(u) - 6) / 28, 0, 1)
  const target = input.steer
  const towardCentre = target * st.steerIn < 0 || Math.abs(target) < Math.abs(st.steerIn)
  // A thumb or key can jump across its whole range in one simulation
  // step. Give small corrections a slower initial stroke. A sustained
  // input opens up the rack speed for a hairpin or a drift transition.
  const comfort = input.response === 'smooth'
  const direct = input.response === 'sport'
  const opening = direct ? 1 : comfort ? .49 : .61
  const pressing = lerp(opening, direct ? 1.18 : 1.11, smoothstep(.1, .69, Math.abs(st.steerIn)))
  const unwind = lerp(7.2, 4.8, pace)
  const rate = towardCentre ? unwind : lerp(5.25, 3.05, pace) * lerp(pressing, 1, st.drift)
  st.steerIn = approach(st.steerIn, target, rate * h)

  // Finer control around centre at speed while still reaching full lock.
  const expo = 0.4 * pace
  const shaped = st.steerIn * (1 - expo + expo * Math.abs(st.steerIn))
  let angle = shaped * steeringLock(u)

  // Caster-style countersteer: in a slide the front wheels follow the direction of travel.
  if (u > 0.5) {
    const beta = Math.atan2(v, u)
    const oversteer = smoothstep(-0.25, 0.05, -Math.sign(beta) * car.yawRate)
    const excess = Math.min(Math.max(0, Math.abs(beta) - COUNTERSTEER_DEADZONE), MAX_LOCK)
    angle += Math.sign(beta) * excess * COUNTERSTEER_GAIN * oversteer * smoothstep(2, 7, Math.hypot(u, v))
  }
  // Compliance between the driver's hands and the contact patch softens
  // the reversal, including the instant when the caster aid catches up.
  const manoeuvring = (1 - st.drift) * (1 - smoothstep(2, 6, Math.hypot(u, v)))
  const lag = lerp(lerp(direct ? .013 : comfort ? .048 : .034, .016, st.drift), .021, manoeuvring)
  const wheel = lerp(car.steer, clamp(angle, -MAX_LOCK, MAX_LOCK), 1 - Math.exp(-h / lag))
  car.steer = approach(car.steer, wheel, (RACK_RATE + 1.2 * manoeuvring) * h)
}

interface Aid {
  yaw: number
  power: number
}
const aidResult: Aid = { yaw: 0, power: 1 }

function slideAid(car: Vehicle, st: DriveState, h: number, drive: number): Aid {
  aidResult.yaw = 0
  aidResult.power = 1
  const speed = Math.hypot(car.forward, car.side)
  if (speed < 2.5 || car.gear < 0) {
    st.prevBeta = NaN
    st.betaRate = 0
    st.assist = 0
    return aidResult
  }
  const beta = Math.atan2(car.side, car.forward)
  const rawRate = Number.isNaN(st.prevBeta) ? 0 : wrapAngle(beta - st.prevBeta) / h
  st.prevBeta = beta
  st.betaRate += (rawRate - st.betaRate) * (1 - Math.exp(-h / 0.04))

  const size = Math.abs(beta)
  // Full strength from walking pace up; let a car that is already travelling backwards just slide.
  const fade = smoothstep(2.5, 7, speed) * (1 - smoothstep(2.1, 2.7, size))
  const dir = Math.sign(beta)
  const growing = st.betaRate * dir > 0
  let yaw = 0
  let effort = 0
  if (growing && size > SLIDE_SOFT) {
    const k = Math.min(1.5, (size - SLIDE_SOFT) / (SLIDE_HARD - SLIDE_SOFT))
    yaw += GUARD_GAIN * k * st.betaRate
    effort = Math.max(effort, k * 0.6)
  }
  if (size > SLIDE_HARD) {
    yaw += PUSH_GAIN * dir * (size - SLIDE_HARD)
    effort = 1
  }
  // Steering into the slide (right input while sliding right) means the driver is holding it.
  const holding = clamp(-dir * st.steerIn * 2.5, 0, 1)
  if (size > 0.1) {
    const k = (1 - holding) * (1 - 0.7 * drive) * (1 - st.drift)
    yaw += RECOVER_GAIN * k * (beta - dir * 0.1)
    effort = Math.max(effort, k * smoothstep(0.1, 0.5, size) * 0.5)
  }
  if (!growing) yaw += DAMP_GAIN * st.betaRate * (1 - smoothstep(0.2, 0.5, size))

  // Grip mode: stop sideslip the driver did not ask for before it becomes a slide.
  const grip = gripAuthority(car, st)
  if (grip > 0) {
    const k = smoothstep(ESC_START, ESC_FULL, size)
    if (growing) yaw += grip * ESC_RATE_GAIN * k * st.betaRate
    yaw += grip * ESC_ANGLE_GAIN * k * (beta - dir * ESC_START)
    effort = Math.max(effort, grip * k * 0.5)
  }

  aidResult.yaw = yaw * fade
  aidResult.power = 1 - 0.85 * smoothstep(SLIDE_SOFT + 0.15, SLIDE_HARD + 0.25, size) * fade
  st.assist = effort * fade
  return aidResult
}

/** Latches drift mode on a handbrake pull at speed and releases it once the car grips again. */
function updateIntent(car: Vehicle, st: DriveState, input: Controls, h: number): void {
  const speed = Math.hypot(car.forward, car.side)
  if (car.gear < 0 || speed < 3) {
    st.drift = Math.max(0, st.drift - h / DRIFT_FADE)
    st.driftGrace = 0
    if (st.drift === 0) st.driftDir = 0
    return
  }
  if (input.handbrake && speed > DRIFT_ARM_SPEED) {
    st.drift = 1
    st.driftGrace = DRIFT_GRACE
    return
  }
  const sliding = car.forward > 0.5 && Math.abs(Math.atan2(car.side, car.forward)) > DRIFT_HOLD_SLIP
  if (st.drift > 0 && sliding) {
    st.driftGrace = DRIFT_GRACE
    st.drift = Math.min(1, st.drift + h / DRIFT_FADE)
  } else if (st.driftGrace > 0) {
    st.driftGrace -= h
  } else {
    st.drift = Math.max(0, st.drift - h / DRIFT_FADE)
  }
  if (st.drift === 0) st.driftDir = 0
}

/**
 * Drift mode yaw aid: tracks the slide angle the driver asks for. Steering into the turn holds
 * the slide (throttle sets its depth), centring the wheel or countersteering straightens the
 * car, and holding the opposite lock through straight swings it into the next drift.
 */
function driftAssist(car: Vehicle, st: DriveState, h: number, drive: number, handbrake: boolean): number {
  const speed = Math.hypot(car.forward, car.side)
  if (st.drift <= 0 || car.gear < 0 || car.forward < 0.5) {
    st.linkTimer = 0
    st.driftHold = 0
    return 0
  }
  const beta = Math.atan2(car.side, car.forward)
  if (st.driftDir === 0) {
    // The direction of the drift: the way the driver steers when the handbrake comes on.
    if (Math.abs(st.steerIn) > 0.1) st.driftDir = Math.sign(st.steerIn)
    else if (Math.abs(beta) > 0.08) st.driftDir = -Math.sign(beta)
    else {
      st.driftHold = handbrake ? 1 : 0
      return 0
    }
    st.driftTarget = Math.max(0, -st.driftDir * beta)
    st.driftTargetRate = 0
  }
  let dir = st.driftDir
  let angle = -dir * beta
  let into = dir * st.steerIn
  // Linking: holding opposite lock while the car passes straight flips the drift direction.
  if (into < -DRIFT_LINK_STEER && angle < DRIFT_LINK_ANGLE) {
    st.linkTimer += h
    if (st.linkTimer >= DRIFT_LINK_TIME) {
      dir = -dir
      st.driftDir = dir
      angle = -angle
      into = -into
      st.linkTimer = 0
      st.driftTarget = Math.max(0, angle)
      st.driftTargetRate = 0
    }
  } else {
    st.linkTimer = 0
  }
  const hold = .92*smoothstep(DRIFT_HOLD_FROM, DRIFT_HOLD_FULL, into) + .08*smoothstep(.24,.87,into)
  st.driftHold = handbrake ? 1 : hold
  // The handbrake throws the car in deeper; throttle holds the depth afterwards.
  const depth = handbrake ? DRIFT_ANGLE_HANDBRAKE : DRIFT_ANGLE_BASE + DRIFT_ANGLE_THROTTLE * drive
  const wanted = hold * depth
  // The target angle moves on a smooth profile: its rate is capped and eases in and out.
  const fall = into < -0.2 ? DRIFT_TARGET_FALL_COUNTER : DRIFT_TARGET_FALL
  const goalRate = clamp((wanted - st.driftTarget) * DRIFT_TARGET_EASE, -fall, DRIFT_TARGET_RISE)
  st.driftTargetRate = approach(st.driftTargetRate, goalRate, DRIFT_TARGET_ACCEL * h)
  st.driftTarget = Math.max(0, st.driftTarget + st.driftTargetRate * h)
  // Track the target's own motion (feed-forward) and damp only the difference, so the car
  // follows the ramped angle without lag and without overshoot.
  const angleRate = -dir * st.betaRate
  const yaw = DRIFT_ANGLE_GAIN * (st.driftTarget - angle) + DRIFT_RATE_GAIN * (st.driftTargetRate - angleRate)
  const fade = st.drift * smoothstep(4, 9, speed) * (1 - smoothstep(1.3, 1.8, Math.abs(beta)))
  return dir * clampMagnitude(yaw, DRIFT_YAW_LIMIT) * fade
}

/** Share of the tyre scrub along the path that throttle cancels in a drift. */
function driftPull(car: Vehicle, st: DriveState, drive: number, speed: number): number {
  if (st.drift <= 0 || car.gear < 0 || car.forward < 0.5 || speed < 2) return 0
  const size = Math.abs(Math.atan2(car.side, car.forward))
  return DRIFT_PULL * drive * st.drift * smoothstep(0.12, 0.4, size) * (1 - smoothstep(1.2, 1.6, size))
}

/** Grip-mode traction control: trims power so the driven tyres stay at their peak. */
function tractionControl(car: Vehicle, st: DriveState, h: number): number {
  if (st.rearSlip > TC_SLIP) st.tc -= (st.rearSlip - TC_SLIP) * TC_CUT_RATE * h
  else st.tc += TC_RESTORE_RATE * h
  st.tc = clamp(st.tc, TC_MIN, 1)
  // Unwinding a drift (wheel centred or countersteered), traction control catches the
  // spinning rear tyres too, so the car straightens even with the throttle still pinned.
  const unwind = st.drift * (1 - st.driftHold) * (car.gear > 0 ? 1 : 0)
  return lerp(1, st.tc, Math.max(gripAuthority(car, st), unwind))
}

/**
 * How much the grip-mode aids act: fully in normal driving, not at all in drift mode, at
 * walking pace or once the car is far beyond saving (backwards, or pinned on a barrier),
 * where the driver needs raw power to turn round.
 */
function gripAuthority(car: Vehicle, st: DriveState): number {
  if (car.gear < 0) return 0
  const speed = Math.hypot(car.forward, car.side)
  const size = Math.abs(Math.atan2(car.side, car.forward))
  return (1 - st.drift) * smoothstep(4, 8, speed) * (1 - smoothstep(0.8, 1.2, size))
}

/** Light traction control for straight-line launches; stays out of the way once sliding or turning. */
function tractionTrim(st: DriveState, car: Vehicle): number {
  const ref = Math.max(Math.abs(car.forward), SLIP_REF_SPEED)
  const ratio = (st.wheelV - car.forward) / ref
  const straight =
    (1 - smoothstep(0.08, 0.25, Math.abs(car.slip))) * (1 - smoothstep(0.2, 0.55, Math.abs(st.steerIn)))
  return 1 - 0.8 * smoothstep(0.1, 0.3, ratio) * straight
}

// ---------------------------------------------------------------------------------------------
// Tyres and driveline

function loadPenalty(transfer: number, axleLoad: number): number {
  const k = clamp(transfer / (0.5 * axleLoad), 0, 1)
  return 1 - LOAD_SENSITIVITY * k * k
}

/** Normalised tyre force for normalised slip s (peak 1 at s = 1), falling off past the peak. */
function tyreCurve(s: number, falloff: number): number {
  if (s <= 1) return s * (2 - s)
  const d = s - 1
  return 1 - (falloff * d * d) / (d * d + FALLOFF_WIDTH * FALLOFF_WIDTH)
}

/** tyreCurve(s) / s, finite at zero slip. */
function curvePerSlip(s: number, falloff: number): number {
  return s <= 1 ? 2 - s : tyreCurve(s, falloff) / s
}

function frontAxle(car: Vehicle, grip: number, brakeForce: number, h: number): void {
  const delta = car.steer
  const cd = Math.cos(delta)
  const sd = Math.sin(delta)
  const lateral = car.side + CG_TO_FRONT * car.yawRate
  const uw = car.forward * cd + lateral * sd
  const vw = -car.forward * sd + lateral * cd
  const ny = vw / (Math.max(Math.abs(uw), SLIP_REF_SPEED) * P.tanPeakFront)
  const s = Math.abs(ny)
  let fyw = -Math.sign(ny) * grip * tyreCurve(s, P.frontFalloff)
  fyw = clampMagnitude(fyw, (0.5 * P.axleMassFront * Math.abs(vw)) / h)
  let fxw = -brakeForce * clamp(uw / 0.4, -1, 1)
  fxw = clampMagnitude(fxw, (0.5 * P.mass * Math.abs(uw)) / h)
  const total = Math.hypot(fxw, fyw)
  if (total > grip) {
    const k = grip / total
    fxw *= k
    fyw *= k
  }
  front.fx = fxw * cd - fyw * sd
  front.fy = fxw * sd + fyw * cd
  front.slip = s
  front.slipSpeed = Math.abs(vw)
}

function rearForces(wheelV: number, u: number, vy: number, grip: number, falloff: number, out: AxleForces): void {
  const ref = Math.max(Math.abs(u), SLIP_REF_SPEED)
  const nx = (wheelV - u) / (ref * SLIP_RATIO_PEAK)
  const ny = vy / (ref * P.tanPeakRear)
  const s = Math.hypot(nx, ny)
  const k = grip * curvePerSlip(s, falloff)
  out.fx = k * nx
  out.fy = -k * ny
  out.slip = s
  out.slipSpeed = Math.hypot(wheelV - u, vy)
}

const probe: AxleForces = { fx: 0, fy: 0, slip: 0, slipSpeed: 0 }

function engineTorque(w: number, throttle: number, boost: number): number {
  const rpm = w * RAD_TO_RPM
  const na = interpolate(TORQUE_CURVE, rpm) * P.naTorque
  const turbo = P.boostTorque * smoothstep(P.boostFrom, P.boostFull, rpm) * (1 - P.boostFade * smoothstep(5000, LIMIT_RPM, rpm))
  const drag = 16 + 0.0055 * rpm
  return throttle * (na + boost * turbo) - (1 - throttle) * drag
}

/** Extra torque that holds the free engine at idle instead of letting it stall. */
function idleGovernor(w: number, throttle: number): number {
  if (w >= IDLE_W * 1.06) return 0
  return clamp((IDLE_W - w) * 4 - engineTorque(IDLE_W, 0, 0), 0, 90) * (1 - throttle)
}

const TORQUE_CURVE: readonly (readonly [number, number])[] = [
  [900, 115],
  [2000, 160],
  [3000, 185],
  [4500, 205],
  [6000, 195],
  [7600, 160],
]

function driveline(
  car: Vehicle,
  st: DriveState,
  h: number,
  drive: number,
  handbrake: boolean,
  brakeRear: number,
  grip: number,
): void {
  const u = car.forward
  const vy = car.side - CG_TO_REAR * car.yawRate
  const ratio = overallRatio(car.gear)
  const shifting = st.shiftTimer > 0
  const engaged = !shifting && !handbrake
  const limitW = (car.gear < 0 ? REVERSE_LIMIT_RPM : LIMIT_RPM) * RPM_TO_RAD
  const resumeW = limitW - (LIMIT_RPM - LIMIT_RESUME_RPM) * RPM_TO_RAD
  if (st.engW >= limitW) st.cut = true
  else if (st.engW < resumeW) st.cut = false
  const upshifting = shifting && st.shiftTarget > car.gear
  // Modulate the accelerator near the top of the power band like a
  // driver feathering the pedal. A sustained slide should have room to
  // build revs when the road opens up instead of bouncing off fuel cut.
  const spin = st.drift * st.driftHold * smoothstep(3,9,st.wheelSpin)
  const onset = 6730 + 380 * Math.min(1, Math.abs(u) / 22)
  const trim = spin * smoothstep(onset, 7570, st.engW * RAD_TO_RPM) * .34
  const throttle = st.cut || upshifting ? 0 : drive * (1 - trim)
  st.throttle = drive * (1 - trim)

  const spool = smoothstep(P.spoolFrom, P.spoolFull, st.engW * RAD_TO_RPM)
  const boostTarget = throttle * spool
  st.boost += (boostTarget - st.boost) * (1 - Math.exp(-h / (boostTarget > st.boost ? P.spoolRise : 0.12)))

  const roadEng = (u / WHEEL_RADIUS) * ratio
  if (Math.abs(roadEng) < IDLE_W * 1.2) st.launching = true
  let wheelEng = (st.wheelV / WHEEL_RADIUS) * ratio
  if (st.locked && (!engaged || wheelEng < IDLE_W * 0.95)) st.locked = false

  let te = engineTorque(st.engW, throttle, st.boost)
  let wheelTorque: number
  let inertia: number
  if (st.locked) {
    inertia = WHEEL_INERTIA + ENGINE_INERTIA * ratio * ratio
    wheelTorque = te * ratio * DRIVELINE_EFFICIENCY
  } else {
    te += idleGovernor(st.engW, throttle)
    let tc = 0
    if (engaged) {
      const stiffest = 0.5 / (h * (1 / ENGINE_INERTIA + (ratio * ratio * DRIVELINE_EFFICIENCY) / WHEEL_INERTIA))
      // Pulling away, the clutch bites progressively with engine speed, so the engine
      // settles near a throttle-dependent launch speed instead of bogging or flaring.
      const capacity = st.launching
        ? CLUTCH_TORQUE * smoothstep(IDLE_W * 1.15, lerp(1800, 4200, drive) * RPM_TO_RAD, st.engW)
        : CLUTCH_TORQUE
      tc = clamp(Math.min(SYNC_COUPLING, stiffest) * (st.engW - wheelEng), -capacity, capacity)
    } else if (shifting) {
      const wheelTarget = Math.abs(st.wheelV) / WHEEL_RADIUS * overallRatio(st.shiftTarget)
      const target = Math.max(handbrake ? 1.6 * IDLE_W : IDLE_W, wheelTarget)
      st.engW += (target - st.engW) * (1 - Math.exp(-h / 0.03))
    }
    st.engW = clamp(st.engW + (h * (te - tc)) / ENGINE_INERTIA, IDLE_W * 0.85, limitW * 1.03)
    inertia = WHEEL_INERTIA
    wheelTorque = tc * ratio * DRIVELINE_EFFICIENCY
  }

  // Rear wheel speed, implicit in the tyre force so stiff slip curves stay stable.
  const mass = inertia / (WHEEL_RADIUS * WHEEL_RADIUS)
  const pushForce = wheelTorque / WHEEL_RADIUS
  const lockRatio = (Math.abs(u) - Math.abs(st.wheelV)) / Math.max(Math.abs(u), SLIP_REF_SPEED)
  const abs = 1 - smoothstep(SLIP_RATIO_PEAK, SLIP_RATIO_PEAK * 2.5, lockRatio)
  const brakeForce = brakeRear * abs + (handbrake ? HANDBRAKE_TORQUE / WHEEL_RADIUS : 0)
  const w0 = st.wheelV
  const falloff = lerp(P.rearFalloff, REAR_FALLOFF_DRIFT, st.drift)
  rearForces(w0, u, vy, grip, falloff, rear)
  rearForces(w0 + 0.02, u, vy, grip, falloff, probe)
  const stiffness = Math.max(0, (probe.fx - rear.fx) / 0.02)
  const net = pushForce - rear.fx
  const denom = mass + h * stiffness
  let w1: number
  if (w0 === 0) {
    w1 = Math.abs(net) <= brakeForce ? 0 : (h * (net - brakeForce * Math.sign(net))) / denom
  } else {
    w1 = w0 + (h * (net - brakeForce * Math.sign(w0))) / denom
    if (brakeForce > 0 && w1 * w0 < 0) w1 = 0
  }
  st.wheelV = w1

  wheelEng = (w1 / WHEEL_RADIUS) * ratio
  if (st.locked) {
    st.engW = Math.max(wheelEng, IDLE_W * 0.85)
  } else if (engaged && wheelEng > IDLE_W * 1.05) {
    const window = st.launching ? Math.max(12, 0.06 * st.engW) : 12
    if (Math.abs(st.engW - wheelEng) < window) {
      st.locked = true
      st.launching = false
      st.engW = wheelEng
    }
  }

  rearForces(w1, u, vy, grip, falloff, rear)
  rear.fy = clampMagnitude(rear.fy, (0.5 * P.axleMassRear * Math.abs(vy)) / h)
  st.wheelSpin = rear.slipSpeed
}

// ---------------------------------------------------------------------------------------------
// Road frame, barriers and ends

export function advanceOnRoad(car: Vehicle, road: RoadSample, h: number): void {
  const cy = Math.cos(car.yaw)
  const sy = Math.sin(car.yaw)
  const vt = car.forward * cy - car.side * sy
  const vn = car.forward * sy + car.side * cy
  const sRate = vt / Math.max(0.3, 1 - road.curvature * car.lateral)
  car.s += sRate * h
  car.lateral += vn * h
  car.yaw = wrapAngle(car.yaw + (car.yawRate - road.curvature * sRate) * h)
}

function collideWalls(car: Vehicle, st: DriveState, road: RoadSample, h: number, drive: number): void {
  for (const side of [1, -1]) {
    if (side * car.lateral - wallLimit(road, car.yaw) <= -0.08) continue
    st.contact = true

    // Driving into the barrier slides the nose round instead of pinning the car.
    const heading = Math.sin(car.yaw) * (car.gear < 0 ? -1 : 1)
    if (drive > 0.1 && side * heading > 0.05) {
      // When manoeuvring against a rail, respect the requested direction
      // of rotation. Keep the downhill recovery for a hands-off impact.
      const turning = Math.abs(st.steerIn)>.48 && Math.abs(car.forward)<4
      const uphill = turning ? heading*st.steerIn>0 : Math.cos(car.yaw)<=-.5
      const target = uphill ? Math.PI : 0
      car.yaw = approachAngle(car.yaw, target, (0.4 + 0.8 * drive) * h)
    }
    const depth = side * car.lateral - wallLimit(road, car.yaw)
    if (depth <= 0) continue
    car.lateral -= side * depth
    const cy = Math.cos(car.yaw)
    const sy = Math.sin(car.yaw)

    // Corner touching the barrier, in road axes (t along the road, n to the right).
    const x = BODY_HALF_LENGTH * clamp((side * sy) / 0.05, -1, 1)
    const y = BODY_HALF_WIDTH * (side * cy >= 0 ? 1 : -1)
    const dt = x * cy - y * sy
    const dn = x * sy + y * cy
    let vt = car.forward * cy - car.side * sy
    let vn = car.forward * sy + car.side * cy
    let r = car.yawRate
    const closing = side * (vn + r * dt)
    if (closing > 0) {
      const restitution = 0.08 + 0.2 * smoothstep(1, 8, closing)
      const jn = ((1 + restitution) * closing) / (1 / P.mass + (dt * dt) / P.yawInertia)
      const slide = vt - r * dn
      const jt = clamp(-slide / (1 / P.mass + (dn * dn) / P.yawInertia), -WALL_FRICTION * jn, WALL_FRICTION * jn)
      vt += jt / P.mass
      vn -= (side * jn) / P.mass
      r += (-side * jn * dt - dn * jt) / P.yawInertia
      car.forward = vt * cy + vn * sy
      car.side = -vt * sy + vn * cy
      car.yawRate = clamp(r, -MAX_YAW_RATE, MAX_YAW_RATE)
      const hit = clamp((closing - 0.5) / 10, 0, 1)
      car.impact = Math.max(car.impact, hit)
      st.rollVel += side * closing * 0.06
      st.pitchVel -= Math.abs(jn / P.mass) * Math.abs(cy) * 0.04
    }
    // Scraping along the barrier.
    if (Math.abs(vt) > 1) car.impact = Math.max(car.impact, Math.min(0.22, 0.06 + Math.abs(vt) / 160))
  }
}

/** Furthest the centre of mass can sit from the centre line before the body touches a barrier. */
function wallLimit(road: RoadSample, yaw: number): number {
  const extent = BODY_HALF_LENGTH * Math.abs(Math.sin(yaw)) + BODY_HALF_WIDTH * Math.abs(Math.cos(yaw))
  return Math.max(0, road.halfWidth - extent)
}

function clampEnds(car: Vehicle, track: Track): void {
  const atStart = car.s < 0
  const atEnd = car.s > track.length
  if (!atStart && !atEnd) return
  car.s = atStart ? 0 : track.length
  const cy = Math.cos(car.yaw)
  const sy = Math.sin(car.yaw)
  const vt = car.forward * cy - car.side * sy
  if ((atStart && vt < 0) || (atEnd && vt > 0)) {
    const vn = car.forward * sy + car.side * cy
    car.forward = vn * sy
    car.side = vn * cy
  }
}

// ---------------------------------------------------------------------------------------------
// Outputs

function updateBody(car: Vehicle, st: DriveState, h: number): void {
  const ax = (front.fx + rear.fx) / P.mass
  const ay = (front.fy + rear.fy) / P.mass
  const load = 1 - Math.exp(-h / P.loadTau)
  st.axF += (ax - st.axF) * load
  st.ayF += (ay - st.ayF) * load

  const rollAcc =
    P.rollFreq * P.rollFreq * (-P.rollGain * st.ayF - car.roll) - 2 * ROLL_DAMPING * P.rollFreq * st.rollVel
  st.rollVel += rollAcc * h
  car.roll = clamp(car.roll + st.rollVel * h, -MAX_ROLL, MAX_ROLL)
  const pitchAcc =
    P.pitchFreq * P.pitchFreq * (P.pitchGain * st.axF - car.pitch) - 2 * PITCH_DAMPING * P.pitchFreq * st.pitchVel
  st.pitchVel += pitchAcc * h
  car.pitch = clamp(car.pitch + st.pitchVel * h, -MAX_PITCH, MAX_PITCH)
}

function updateOutputs(car: Vehicle, st: DriveState, h: number): void {
  const u = car.forward
  const v = car.side
  const speed = Math.hypot(u, v)
  // Sideslip: direction of travel relative to the nose, positive when moving toward the right.
  // In reverse it is measured from the tail so backing up straight reads zero.
  const raw = car.gear < 0 && u < 0 ? Math.atan2(v, -u) : Math.atan2(v, u)
  car.slip = speed > 0.05 ? raw * smoothstep(0.3, 1.5, speed) : 0

  const skidRear = smoothstep(0.9, 2.2, rear.slip) * smoothstep(0.8, 4, rear.slipSpeed)
  const skidFront = smoothstep(1, 2.5, front.slip) * smoothstep(0.8, 4, front.slipSpeed)
  const skid = Math.max(skidRear, 0.85 * skidFront)
  st.skid += (skid - st.skid) * (1 - Math.exp(-h / 0.04))
  car.skid = clamp(st.skid, 0, 1)

  car.impact *= Math.exp(-h / IMPACT_DECAY)
  if (car.impact < 1e-4) car.impact = 0
  car.rpm = st.engW * RAD_TO_RPM
}

// ---------------------------------------------------------------------------------------------
// Safety net

function isSane(car: Vehicle, st: DriveState): boolean {
  return (
    Number.isFinite(car.s) &&
    Number.isFinite(car.lateral) &&
    Number.isFinite(car.yaw) &&
    Number.isFinite(car.yawRate) &&
    Number.isFinite(car.forward) &&
    Number.isFinite(car.side) &&
    Number.isFinite(car.steer) &&
    Number.isFinite(car.roll) &&
    Number.isFinite(car.pitch) &&
    Number.isFinite(st.engW) &&
    Number.isFinite(st.wheelV)
  )
}

/** Never leave a car with NaN state: park it where it was last valid. */
function recover(car: Vehicle, track: Track): void {
  car.s = clamp(finiteOr(car.s, 0), 0, track.length)
  car.lateral = finiteOr(car.lateral, 0)
  car.yaw = wrapAngle(finiteOr(car.yaw, 0))
  car.yawRate = 0
  car.forward = 0
  car.side = 0
  car.steer = 0
  car.roll = 0
  car.pitch = 0
  car.slip = 0
  car.skid = 0
  car.gear = 1
  car.rpm = IDLE_RPM
  states.set(car, freshState(car))
}

// ---------------------------------------------------------------------------------------------
// Math

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x
}
function unit(x: number): number {
  return clamp(finiteOr(x, 0), 0, 1)
}
function finiteOr(x: number, fallback: number): number {
  return Number.isFinite(x) ? x : fallback
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1)
}
function smoothstep(lo: number, hi: number, x: number): number {
  const t = clamp((x - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}
function approach(x: number, target: number, step: number): number {
  return x < target ? Math.min(target, x + step) : Math.max(target, x - step)
}
function clampMagnitude(x: number, max: number): number {
  return clamp(x, -max, max)
}
function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI)
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI
}
function approachAngle(a: number, target: number, step: number): number {
  const d = wrapAngle(target - a)
  return wrapAngle(a + clamp(d, -step, step))
}
function interpolate(table: readonly (readonly [number, number])[], x: number): number {
  if (x <= table[0][0]) return table[0][1]
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i]
    if (x <= x1) {
      const [x0, y0] = table[i - 1]
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
  }
  return table[table.length - 1][1]
}
