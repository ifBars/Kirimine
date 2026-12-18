/**
 * Garage contract: upgrade levels, setup values, validation and a spec summary.
 *
 * A Tune is plain data. `tuneModel` turns it into dimensionless part effects that the vehicle
 * applies to its own stock constants (see setVehicleTune in vehicle.ts). Every effect is exactly
 * neutral at `stockTune`, so a stock-tuned car drives bit for bit like an untuned one.
 *
 * Parts (0 stock, 1 first step, 2 second step):
 * - engine: ECU remap (more boost), then a larger turbo (much more boost, more lag);
 * - tyres: road, sport, semi-slick (more grip, stiffer carcass, sharper breakaway);
 * - brakes: sport, race (stronger calipers, finer ABS that lets the rear axle work harder);
 * - weight: lightening steps (less mass and yaw inertia, slightly better tyre load use).
 *
 * Setup:
 * - finalDrive: percent of the stock 4.10 final drive. Above 100 is shorter (quicker pull, lower
 *   top speed in each gear), below 100 is taller.
 * - frontPsi / rearPsi: cold pressures. 32 is the grip optimum; either side of it loses grip,
 *   higher pressure stiffens the tyre (sharper response), lower pressure softens it and adds
 *   rolling drag. A lower rear than front loosens the rear on turn-in, and the reverse.
 * - brakeBias: percent of brake force on the front axle. Stock 68. Rearward bias lets the rear
 *   ABS use more of its grip (shorter stops, more rotation on the brakes); forward is calmer.
 * - suspension: spring/damper stiffness percent. Stiffer cuts roll and pitch and loads the
 *   tyres faster (crisper turn-in) at a little mechanical grip; softer is the reverse.
 */

export type UpgradeLevel = 0 | 1 | 2

export interface Tune {
  engine: UpgradeLevel
  tyres: UpgradeLevel
  brakes: UpgradeLevel
  weight: UpgradeLevel
  finalDrive: number // percent of stock ratio, 85 .. 115
  frontPsi: number // 26 .. 38
  rearPsi: number // 26 .. 38
  brakeBias: number // percent front, 60 .. 76
  suspension: number // percent stiffness, 75 .. 130
}

export interface TuneSpecs {
  mass: number // kg
  power: number // approximate peak engine horsepower at full boost
  grip: number // cornering grip, percent of stock
  braking: number // straight-line full-pedal deceleration, percent of stock
}

type NumericKey = 'finalDrive' | 'frontPsi' | 'rearPsi' | 'brakeBias' | 'suspension'

/** Inclusive bounds and stock value of every numeric setup field. */
export const TUNE_LIMITS: Readonly<Record<NumericKey, { readonly min: number; readonly max: number; readonly stock: number }>> = {
  finalDrive: { min: 85, max: 115, stock: 100 },
  frontPsi: { min: 26, max: 38, stock: 32 },
  rearPsi: { min: 26, max: 38, stock: 32 },
  brakeBias: { min: 60, max: 76, stock: 68 },
  suspension: { min: 75, max: 130, stock: 100 },
}

export const stockTune: Readonly<Tune> = Object.freeze({
  engine: 0,
  tyres: 0,
  brakes: 0,
  weight: 0,
  finalDrive: 100,
  frontPsi: 32,
  rearPsi: 32,
  brakeBias: 68,
  suspension: 100,
})

const LEVEL_KEYS = ['engine', 'tyres', 'brakes', 'weight'] as const
const NUMERIC_KEYS = ['finalDrive', 'frontPsi', 'rearPsi', 'brakeBias', 'suspension'] as const

/**
 * Returns a complete, safe Tune. Missing fields take their stock value. Upgrade levels must be
 * exactly 0, 1 or 2, otherwise the stock level is used. Numbers must be finite, otherwise the
 * stock value is used; finite numbers are clamped into their bounds. Never throws.
 */
export function validateTune(value?: Partial<Tune> | null): Tune {
  const src = (value !== null && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const tune: Tune = { ...stockTune }
  for (const key of LEVEL_KEYS) {
    const level = src[key]
    if (level === 0 || level === 1 || level === 2) tune[key] = level
  }
  for (const key of NUMERIC_KEYS) {
    const x = src[key]
    if (typeof x === 'number' && Number.isFinite(x)) {
      const { min, max } = TUNE_LIMITS[key]
      tune[key] = x < min ? min : x > max ? max : x
    }
  }
  return tune
}

/** True when every field equals stock. */
export function isStockTune(tune: Tune): boolean {
  return (
    LEVEL_KEYS.every((key) => tune[key] === stockTune[key]) &&
    NUMERIC_KEYS.every((key) => tune[key] === stockTune[key])
  )
}

// ---------------------------------------------------------------------------------------------
// Part effects

/** Stock reference numbers shared with vehicle.ts so the summary matches the simulation. */
export const STOCK_CAR = {
  mass: 1280,
  cgToFront: 1.17,
  cgToRear: 1.33,
  cgHeight: 0.5,
  rearGrip: 1.08,
  brakeG: 1.3,
  brakeBias: 0.68,
  absShare: 0.8,
  /** Naturally aspirated torque (rpm, N m). */
  torque: [
    [900, 115],
    [2000, 160],
    [3000, 185],
    [4500, 205],
    [6000, 195],
    [7600, 160],
  ] as readonly (readonly [number, number])[],
  boostTorque: 185,
  boostFrom: 2000,
  boostFull: 3900,
  boostFadeFrom: 5000,
  boostFade: 0.45,
  spoolFrom: 1800,
  spoolFull: 3600,
  spoolRise: 0.32,
  limitRpm: 7600,
} as const

const LIGHTENING = [0, 50, 110] as const // kg removed
const NA_GAIN = [1, 1.03, 1.05] as const
const BOOST_GAIN = [1, 1.14, 1.4] as const
const SPOOL_DELAY = [0, 0, 350] as const // rpm the bigger turbo needs on top
const SPOOL_RISE = [0.32, 0.32, 0.42] as const // seconds, boost build time constant
const BOOST_FADE = [0.45, 0.42, 0.3] as const // share of boost lost toward the limiter
const TYRE_GRIP = [1, 1.06, 1.12] as const
const TYRE_STIFFNESS = [1, 0.95, 0.9] as const // multiplies the slip angle at peak grip
const TYRE_BREAKAWAY = [0, 0.02, 0.05] as const // extra grip lost past the peak (grip mode)
const BRAKE_STRENGTH = [1, 1.12, 1.25] as const
const ABS_SHARE = [0.8, 0.85, 0.9] as const

const PSI_OPTIMUM = 32
const PSI_GRIP_LOSS = 0.0016 // per psi squared
const BIAS_ABS_GAIN = 0.0125 // rear ABS share per percent of rearward bias
const MASS_GRIP_EXPONENT = 0.08 // tyre load sensitivity: lighter axles use their grip better

/** Dimensionless part effects. All multipliers are exactly 1 (offsets 0) for stockTune. */
export interface TuneModel {
  mass: number // kg
  inertia: number // yaw inertia multiplier
  gripFront: number // friction multiplier, front axle
  gripRear: number // friction multiplier, rear axle
  stiffFront: number // peak slip angle multiplier, front (smaller = stiffer)
  stiffRear: number
  breakaway: number // added to the grip-mode falloff past peak
  rolling: number // rolling resistance multiplier
  naTorque: number
  boostTorque: number
  boostFade: number // replaces the stock 0.45
  spoolDelay: number // rpm added to the turbo windows
  spoolRise: number // seconds
  brakeForce: number // multiplier
  brakeBias: number // front share 0 .. 1
  absShare: number // share of rear grip the ABS lets the brakes use
  finalDrive: number // multiplier
  spring: number // suspension stiffness multiplier
}

export function tuneModel(input: Tune): TuneModel {
  const tune = validateTune(input)
  const mass = STOCK_CAR.mass - LIGHTENING[tune.weight]
  const massGrip = Math.pow(STOCK_CAR.mass / mass, MASS_GRIP_EXPONENT)
  const spring = tune.suspension / 100
  // Stiff springs trade a little mechanical grip for response; soft ones gain a little.
  const springGrip = spring >= 1 ? 1 - 0.05 * (spring - 1) : 1 + 0.03 * (1 - spring)
  const common = TYRE_GRIP[tune.tyres] * massGrip * springGrip
  const pressureGrip = (psi: number) => 1 - PSI_GRIP_LOSS * (psi - PSI_OPTIMUM) * (psi - PSI_OPTIMUM)
  const pressureStiff = (psi: number) => Math.sqrt(PSI_OPTIMUM / psi)
  const bias = tune.brakeBias / 100
  const absShare = Math.min(0.95, ABS_SHARE[tune.brakes] + BIAS_ABS_GAIN * (TUNE_LIMITS.brakeBias.stock - tune.brakeBias))
  return {
    mass,
    inertia: mass / STOCK_CAR.mass,
    gripFront: common * pressureGrip(tune.frontPsi),
    gripRear: common * pressureGrip(tune.rearPsi),
    stiffFront: TYRE_STIFFNESS[tune.tyres] * pressureStiff(tune.frontPsi),
    stiffRear: TYRE_STIFFNESS[tune.tyres] * pressureStiff(tune.rearPsi),
    breakaway: TYRE_BREAKAWAY[tune.tyres],
    rolling: Math.sqrt((2 * PSI_OPTIMUM) / (tune.frontPsi + tune.rearPsi)),
    naTorque: NA_GAIN[tune.engine],
    boostTorque: BOOST_GAIN[tune.engine],
    boostFade: BOOST_FADE[tune.engine],
    spoolDelay: SPOOL_DELAY[tune.engine],
    spoolRise: SPOOL_RISE[tune.engine],
    brakeForce: BRAKE_STRENGTH[tune.brakes],
    brakeBias: bias,
    absShare,
    finalDrive: tune.finalDrive / 100,
    spring,
  }
}

// ---------------------------------------------------------------------------------------------
// Summary

/** Peak engine power in horsepower at full throttle and full boost, scanned every 25 rpm. */
function peakHorsepower(m: TuneModel): number {
  const c = STOCK_CAR
  let best = 0
  for (let rpm = 1000; rpm <= c.limitRpm; rpm += 25) {
    const na = interpolate(c.torque, rpm) * m.naTorque
    const turbo =
      c.boostTorque * m.boostTorque *
      smoothstep(c.boostFrom + m.spoolDelay, c.boostFull + m.spoolDelay, rpm) *
      (1 - m.boostFade * smoothstep(c.boostFadeFrom, c.limitRpm, rpm))
    best = Math.max(best, ((na + turbo) * rpm * Math.PI) / 30)
  }
  return best / 745.7
}

/** Steady full-pedal deceleration (in g) on a level road, with load transfer and the rear ABS. */
function brakingG(m: TuneModel): number {
  const c = STOCK_CAR
  const wheelbase = c.cgToFront + c.cgToRear
  let a = 1
  for (let i = 0; i < 40; i++) {
    const shift = (a * c.cgHeight) / wheelbase
    const front = Math.min(m.gripFront * (c.cgToRear / wheelbase + shift), c.brakeG * m.brakeForce * m.brakeBias)
    const rearGrip = c.rearGrip * m.gripRear * Math.max(0.12, c.cgToFront / wheelbase - shift)
    const rear = Math.min(rearGrip * (0.1 + m.absShare), c.brakeG * m.brakeForce * (1 - m.brakeBias))
    a = 0.5 * a + 0.5 * (front + rear)
  }
  return a
}

/** Steady cornering grip: the axle that saturates first limits the car. */
function corneringG(m: TuneModel): number {
  // Each axle carries its share of the load, so its limit in g is its own friction.
  return Math.min(m.gripFront, STOCK_CAR.rearGrip * m.gripRear)
}

const STOCK_MODEL = tuneModel(stockTune)
const STOCK_BRAKING = brakingG(STOCK_MODEL)
const STOCK_CORNERING = corneringG(STOCK_MODEL)

/** Garage summary: mass in kg, peak horsepower, grip and braking as percent of stock. */
export function tuneSpecs(input: Tune): TuneSpecs {
  const m = tuneModel(input)
  return {
    mass: Math.round(m.mass),
    power: Math.round(peakHorsepower(m)),
    grip: round1((100 * corneringG(m)) / STOCK_CORNERING),
    braking: round1((100 * brakingG(m)) / STOCK_BRAKING),
  }
}

function round1(x: number): number {
  return Math.round(x * 10) / 10
}
function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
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
