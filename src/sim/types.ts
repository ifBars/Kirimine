/** Road coordinates in metres, seconds, radians. Forward is downhill.
 * s follows the centre line. Positive lateral, steer, curvature and yaw turn right. */
export interface RoadSample {
  curvature: number
  grade: number // rise / run, negative on descent
  bank: number // right edge rise / run
  halfWidth: number // hard barrier offset from the road centre
}
export interface Track {
  length: number
  sample(s: number): RoadSample
}
export type Response = 'smooth' | 'road' | 'sport'
export interface Controls {
  response?: Response
  throttle: number // 0 .. 1
  brake: number // 0 .. 1, hold when stopped to reverse
  steer: number // -1 .. 1
  handbrake: boolean
}
export interface Vehicle {
  s: number
  lateral: number
  yaw: number // heading relative to road
  yawRate: number // absolute yaw rate in radians/s
  forward: number // velocity along car, m/s
  side: number // velocity toward car's right, m/s
  steer: number // actual front wheel angle in radians
  rpm: number
  gear: number // -1 for reverse
  slip: number // signed sideslip angle, radians
  skid: number // 0 .. 1 tyre scrub, smoke and sound
  impact: number // begins at 0, pulses to 0 .. 1 on a wall hit, quickly decays
  roll: number // radians, positive right side dips
  pitch: number // radians, positive nose up
}
