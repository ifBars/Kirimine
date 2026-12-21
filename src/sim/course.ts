import type { RoadSample, Track } from './types'

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (lo: number, hi: number, x: number) => {
  const t = clamp((x - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export interface Station extends RoadSample {
  s: number
  x: number
  y: number
  z: number
  heading: number
  sin: number
  cos: number
}

export interface Bend { start: number; end: number; angle: number; radius: number }

// A survey in metres. Each line gives the tangent length before a turn,
// the sweep in degrees and the minimum radius. Angles turn clockwise.
const survey = [
  [42,-34,90], [14,67,58], [30,-49,52], [35,43,82], [18,-39,42],
  [46,176,27], [27,38,62], [20,-59,48], [6,31,66], [49,-55,40],
  [34,62,53], [16,-26,75], [26,-144,26],
  [37,-54,46], [18,52,60], [20,-33,95], [10,41,40], [43,-47,49],
  [16,159,31], [24,36,54], [14,-67,51], [12,67,42],
  [25,-35,62], [63,-132,26], [41,-49,48], [12,68,57],
  [45,-51,73], [52,86,66], [35,-58,79],
] as const

// The valley road crosses two long spurs. Leave a straight through the
// rockfall gallery (2058–2106 m) and a tangent into the finish tunnel.
const valley = [
  [115,19,175], [52,-37,160], [36,26,148], [64,-8,170],
  [72,180,118], [87,-22,167], [77,45,152], [69,-23,185],
  [71,-180,115], [132,21,160], [48,-43,158], [57,35,140],
  [50,-29,155], [38,16,177],
] as const
export const courses={kirimine:'Kirimine Pass',aoba:'Aoba Valley'}
export type CourseId=keyof typeof courses

export const pointAt = (p: Station, d = 0, h = 0) =>
  ({x:p.x + p.cos*d, y:p.y + p.bank*d + h, z:p.z + p.sin*d})

export const CUT_IN = 52
export const RUNOUT = 90
const scale = 2
const step = 1 / scale
const rad = Math.PI / 180
export class Course implements Track {
  readonly stations: Station[] = []
  readonly bends: Bend[] = []
  readonly length: number
  readonly drop: number
  constructor(readonly id:CourseId='kirimine') {
    let end = 0
    for (const [straight, degrees, radius] of id==='aoba'?valley:survey) {
      const start = end + straight
      const angle = rad * degrees
      const curve = Math.abs(angle * radius)
      // Ease in and out over the first and last 14 m. Their half areas
      // make up one extra transition length per turn.
      end = start + curve + Math.min(14,curve*.48)
      this.bends.push({ start, end, angle, radius })
    }
    this.length = Math.ceil((end + 76) / 5) * 5
    let x = 0, y = 0, z = CUT_IN, heading = 0
    const curvatureAt = (s: number) => {
      const corner = this.bends.find(b => s >= b.start && s <= b.end)
      if (!corner) return 0
      const ramp = Math.min(14, Math.abs(corner.angle)*corner.radius*.48)
      return Math.sign(corner.angle) / corner.radius
        * smooth(0, ramp, Math.min(s-corner.start,corner.end-s))
    }
    const gradeAt = (s: number) => id==='aoba'?
      -.032+.009*Math.cos(s*.012)+.006*Math.sin(s*.021):
      -.055 + .019*Math.cos(s*.017)
      + .014*Math.sin(s*.035) + .009*Math.sin(s*.0081)
    for (let s = -CUT_IN; s <= this.length + RUNOUT; s += step) {
      const curvature = curvatureAt(s)
      const grade = gradeAt(s)
      const bias = (curvatureAt(s-8) + curvature*2 + curvatureAt(s+8)) * .25
      const bank = clamp(-bias*1.8, -.058, .058) + .004*Math.sin(s*.025)
      this.stations.push({
        x, y, z, s, heading, sin: Math.sin(heading), cos: Math.cos(heading),
        bank, grade, curvature, halfWidth:4.35
      })
      const turn = curvatureAt(s + step*.5)*step
      x += Math.sin(heading+turn*.5)*step
      z -= Math.cos(heading+turn*.5)*step
      y += gradeAt(s + step*.5)*step
      heading += turn
    }
    this.drop = this.sample(0).y - this.sample(this.length).y
  }

  sample(s: number): Station {
    const index = clamp((s+CUT_IN)*scale, 0, this.stations.length-1)
    const i = Math.floor(index), a = this.stations[i], t = index-i
    if (!t) return a
    const b = this.stations[i+1]
    return {
      s, x:mix(a.x,b.x,t), y:mix(a.y,b.y,t), z:mix(a.z,b.z,t),
      heading:mix(a.heading,b.heading,t), sin:mix(a.sin,b.sin,t), cos:mix(a.cos,b.cos,t),
      grade:mix(a.grade,b.grade,t), bank:mix(a.bank,b.bank,t),
      curvature:mix(a.curvature,b.curvature,t), halfWidth:a.halfWidth
    }
  }
}

