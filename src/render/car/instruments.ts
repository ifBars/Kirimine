import {
  BufferAttribute, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D,ShaderMaterial,
} from 'three'
import type {Vehicle} from '../../sim/types'
import {VEHICLE_SPEC} from '../../sim/vehicle'
import {indicatedSpeed,dialMax,type SpeedUnit} from '../../sim/speed'
import {Batch, painted, vec} from '../geometry'
import type {LightRig} from '../light'
import {localEnv} from '../probe'

type Model = 'kaido' | 'tsuru'
type Rect = readonly [x: number, y: number, width: number, height: number]
type Gauge = readonly [centerX: number, centerY: number, radius: number, stockRadius: number]
type Pen = CanvasRenderingContext2D

// Panel coordinates are millimetres in body space. Lower the Kaido instruments
// into the opening inside its wheel. The Tsuru has a much taller steering column.
const mount = {
  kaido: {
    z: -271, panel: [370, 713, 438, 228],
    dials: [[278, 674, 64, 69], [427, 674, 64, 69], [544, 759, 34, 32]],
  },
  tsuru: {
    z: -332, panel: [370, 758, 450, 158],
    dials: [[289, 760, 68, 68], [441, 760, 64, 62], [551, 784, 33, 33]],
  },
} as const

// Atlas coordinates, all with a gutter for the mip chain.
const size = 1024
const faces: Rect[] = [[4, 4, 376, 376], [388, 4, 376, 376], [772, 4, 248, 248]]
const strip: Rect = [4, 388, 764, 116]
const stereo: Rect = [4, 512, 648, 120]
const climate: Rect = [660, 512, 352, 120]
const emblem: Rect = [774, 260, 242, 76]
const presets: Rect = [4, 640, 600, 76]
const knob: Rect = [612, 640, 92, 92]
const tuner: Rect = [920, 756, 92, 92]
const outlet: Rect = [716, 640, 300, 104]
const slot: Rect = [4, 728, 600, 52]
const symbols = '0123456789RN '
const cell = (index: number): Rect => [4 + index * 64, 796, 56, 84]
const lamp = (index: number): Rect => [4 + index * 64, 892, 56, 40]
const tripOffset = .64

function area(g: Pen, rect: Rect, draw: (w: number, h: number) => void) {
  const [x, y, w, h] = rect
  g.save()
  g.translate(x, y)
  g.beginPath()
  g.rect(0, 0, w, h)
  g.clip()
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  draw(w, h)
  g.restore()
}

function text(g: Pen, value: string, x: number, y: number, height: number, color: string, width: number, italic = false) {
  g.fillStyle = color
  g.font = (italic ? 'italic ' : '') + 'bold ' + height + 'px Arial, sans-serif'
  g.fillText(value, x, y, width)
}

function fill(g: Pen, x: number, y: number, w: number, h: number, color: string | CanvasGradient, radius = 0) {
  g.fillStyle = color
  if (!radius) g.fillRect(x, y, w, h)
  else {
    g.beginPath()
    g.roundRect(x, y, w, h, radius)
    g.fill()
  }
}

function arc(g: Pen, r: number, width: number, color: string, from = 0, to = 2 * Math.PI) {
  g.beginPath()
  g.arc(0, 0, r, from - Math.PI / 2, to - Math.PI / 2)
  g.lineWidth = width
  g.strokeStyle = color
  g.stroke()
}

function paintDial(g: Pen, i: number, coupe: boolean, night: boolean, unit:SpeedUnit) {
  const tach = i === 0, boost = i === 2
  const pale = !coupe && !night
  const marks = pale ? '#101417' : night ? (coupe ? '#ffbb62' : '#ff9a49') : '#edf1e5'
  const sub = pale ? '#21272b' : night ? '#db863a' : '#b4bfbd'
  const danger = pale ? '#a61f0a' : '#ff4317'
  // Exactly the angular travel of the three stock animated needle pivots.
  const angle = (fraction: number) => 4.64 * fraction - 2.32
  const cut = angle(VEHICLE_SPEC.redlineRpm / 8500)
  area(g, faces[i], (w, h) => {
    g.translate(w / 2, h / 2)
    g.scale(w / 400, h / 400)
    const base = g.createRadialGradient(-12, -46, 16, 0, 0, 198)
    base.addColorStop(0, pale ? '#8e9495' : night ? '#0b0a0a' : '#191b20')
    base.addColorStop(.78, pale ? '#a9abaa' : night ? '#13100f' : '#10131b')
    base.addColorStop(1, pale ? '#5e6264' : '#08090b')
    fill(g, -200, -200, 400, 400, base)
    arc(g, 193, 6, pale ? '#373e42' : '#252a2f')
    arc(g, 184, 2, sub, -2.32, 2.32)
    if (tach) {
      arc(g, 178, 16, pale ? '#661f15' : '#782414', cut, 2.32)
      arc(g, 187, 5, danger, cut, 2.32)
      for (let a = cut; a < 2.32; a += .052) {
        g.save()
        g.rotate(a)
        g.transform(1, 0, -.31, 1, 0, 0)
        fill(g, -57, -185, 4, 17, danger)
        g.restore()
      }
    }
    const intervals = tach ? 34 : boost ? 16 : dialMax(unit)/5
    for (let n = 0; n <= intervals; n++) {
      const a = angle(n / intervals)
      const major = n % (tach || boost || unit==='mph' ? 4 : 6) === 0
      const hot = tach && a >= cut
      const color = hot ? danger : marks
      const length = major ? 29 : n % 2 ? 10 : 17
      g.save()
      g.rotate(a)
      const b = (major ? 6.4 : 3.5) * (boost ? 1.52 : 1)
      fill(g, -b / 2, -185, b, length, color)
      g.restore()
      if (!major || (boost && n % 8 !== 0)) continue
      const label = tach ? String(n / 4) : boost ? String(n * 100 / intervals) : String(n * 5)
      const r = boost ? 120 : tach ? 127 : 129
      const height = boost ? 44 : tach ? 47 : 35
      text(g, label, Math.sin(a) * r, -Math.cos(a) * r + 2, height, color, tach ? 42 : boost ? 73 : 55, !coupe)
    }
    if (boost) {
      text(g, 'BOOST %', 0, 138, 32, marks, 161, true)
    } else {
      text(g, tach ? '×1000 r/min' : unit, 0, -61, tach ? 19 : 24, marks, 139)
      if (tach) {
        text(g, coupe ? 'RZ' : 'ZX', 0, 86, 40, danger, 70, true)
        text(g, 'TURBO', 0, 119, 16, sub, 90)
      } else {
        const y = tripOffset * 200
        fill(g, -77, y - 23, 154, 46, pale ? '#3b4245' : '#34353b', 7)
        fill(g, -74, y - 21, 148, 42, '#0e1113', 5)
        text(g, 'TRIP   km', 0, y + 37, 17, sub, 104)
      }
    }
    // The shaded top rim and lower reflected sky line give depth to the printed face.
    const lens = g.createLinearGradient(0, -196, 24, 185)
    lens.addColorStop(0, '#00000085')
    lens.addColorStop(.36, '#00000000')
    lens.addColorStop(.84, night ? '#fa814105' : '#cbdcff0e')
    lens.addColorStop(1, '#0b0c1152')
    fill(g, -200, -200, 400, 400, lens)
    arc(g, 191, 3.5, night ? '#ffc27936' : '#bcdaf765', 2.45, 3.67)
  })
}

// All digit variants are painted once. Moving numbers only change UVs.
function seven(g: Pen, digit: string, x: number, y: number, height: number, ink: string) {
  g.save()
  g.translate(x, y)
  g.scale(height / 76, height / 76)
  if (digit === 'R' || digit === 'N') {
    text(g, digit, 0, 3, 97, ink, 48)
  } else {
    const lit = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'][Number(digit)]
    const segment = (id: string, cx: number, cy: number, vertical = false) => {
      g.save()
      g.translate(cx, cy)
      if (vertical) g.rotate(Math.PI / 2)
      g.fillStyle = digit !== ' ' && lit?.includes(id) ? ink : '#28231b'
      g.beginPath()
      g.moveTo(-16, 0)
      g.lineTo(-12, -4)
      g.lineTo(12, -4)
      g.lineTo(16, 0)
      g.lineTo(12, 4)
      g.lineTo(-12, 4)
      g.fill()
      g.restore()
    }
    segment('a', 0, -34)
    segment('b', 17, -17, true)
    segment('c', 17, 17, true)
    segment('d', 0, 34)
    segment('e', -17, 17, true)
    segment('f', -17, -17, true)
    segment('g', 0, 0)
  }
  g.restore()
}

function paintControls(g: Pen, coupe: boolean, night: boolean, unit:SpeedUnit) {
  const ink = night ? '#ffae45' : '#ffba5b'
  const mild = night ? '#d97b32' : '#9fa8a7'
  const led = night ? '#eb8d35' : '#c6cfcc'
  const black = '#0d0e10'
  const ring = night ? '#282322' : '#333840'
  const shadow = night ? '#101012' : '#161920'
  const face = night ? '#1c1918' : '#282d35'
  for (let i = 0; i < symbols.length; i++) {
    area(g, cell(i), (w, h) => {
      fill(g, 0, 0, w, h, '#101113')
      seven(g, symbols[i], w / 2, h / 2, 75, ink)
    })
  }
  for (const [i, color] of ['#272424', '#ffac32', '#ff6d16', '#ff2314'].entries()) {
    area(g, lamp(i), (w, h) => {
      fill(g, 0, 0, w, h, black)
      fill(g, 3, 4, w - 6, h - 8, color, 6)
      fill(g, 6, 6, w - 12, 6, i ? '#ffeeaa65' : '#62432757', 3)
    })
  }
  area(g, strip, (w, h) => {
    fill(g, 0, 0, w, h, ring, 22)
    fill(g, 4, 4, w - 8, h - 8, black, 18)
    fill(g, 9, 9, w - 18, h - 18, '#171818', 15)
    if (!coupe) return
    fill(g, 168, 20, 3, 76, ring)
    fill(g, 498, 20, 3, 76, ring)
    text(g, 'GEAR', 58, 61, 27, led, 72)
    text(g, unit, 700, 65, 27, led, 80)
  })
  area(g, stereo, (w, h) => {
    // Amber backlit tuner and a short signal-strength scale inside a smoked lens.
    fill(g, 0, 0, w, h, '#090a0c', 8)
    fill(g, 7, 5, w - 14, h - 10, '#513015', 5)
    const band = g.createLinearGradient(0, 0, 0, h)
    band.addColorStop(0, '#0b0c0f')
    band.addColorStop(.5, '#261b13')
    band.addColorStop(1, '#17110e')
    fill(g, 9, 8, w - 18, h - 16, band, 5)
    text(g, 'FM', 64, 51, 48, ink, 78)
    text(g, 'STEREO', 66, 86, 19, ink, 84)
    for (let i = 0; i < 5; i++) fill(g, 126 + 14 * i, 84 - i * 12, 9, 11 + i * 12, i === 4 ? '#57371a' : ink)
    seven(g, '8', 261, 60, 78, ink)
    seven(g, '0', 327, 60, 78, ink)
    fill(g, 358, 86, 11, 11, ink)
    seven(g, '2', 402, 60, 78, ink)
    text(g, 'MHz', 481, 82, 31, ink, 75)
    text(g, 'CH', 555, 45, 25, ink, 43)
    seven(g, '2', 596, 61, 47, ink)
    fill(g, 12, 14, w - 24, 9, '#ffc57712')
  })
  area(g, presets, (w, h) => {
    for (let i = 0; i < 6; i++) {
      fill(g, i * 100, 0, 86, h, face, 7)
      fill(g, i * 100 + 4, 3, 78, 5, ring)
      text(g, String(i + 1), i * 100 + 43, 42, 49, i === 1 ? ink : mild, 48)
    }
  })
  for (const rect of [knob, tuner]) area(g, rect, (w, h) => {
    g.translate(w / 2, h / 2)
    arc(g, 22, 44, ring)
    arc(g, 19, 38, shadow)
    arc(g, 37, 2, '#55555c', -1.25, 1.25)
    fill(g, -3, -37, 6, 15, mild, 1)
    text(g, rect === knob ? 'VOL' : 'TUNE', 0, 8, 19, mild, 59)
  })
  area(g, outlet, (w, h) => {
    fill(g, 0, 0, w, h, black, 14)
    fill(g, 6, 5, w - 12, h - 13, face, 10)
    for (let x = 28; x < w - 27; x += 25) {
      fill(g, x, 12, 12, h - 30, black, 3)
      fill(g, x + 1, 14, 3, h - 36, '#5a5b61')
    }
    fill(g, w / 2 - 35, 15, 70, 12, mild, 5)
  })
  area(g, slot, (w, h) => {
    fill(g, 0, 0, w, h, shadow, 8)
    fill(g, 18, 18, 483, 15, '#040507', 7)
    fill(g, 24, 34, 470, 3, ring)
    fill(g, 512, 6, 80, 40, face, 4)
    g.fillStyle = mild
    g.beginPath()
    g.moveTo(536, 29)
    g.lineTo(552, 13)
    g.lineTo(568, 29)
    g.fill()
    fill(g, 536, 32, 32, 4, mild)
  })
  area(g, emblem, (w, h) => {
    fill(g, 0, 0, w, h, ring, 8)
    fill(g, 3, 3, w - 6, h - 6, shadow, 5)
    text(g, coupe ? 'RZ' : 'ZX', w * .23, h * .55, 59, '#af3326', 80, true)
    text(g, 'TURBO', w * .68, h * .55, 31, mild, 127, true)
  })
  area(g, climate, () => {
    for (let i = 0; i < 3; i++) {
      g.save()
      g.translate(58 + i * 118, 60)
      if(coupe){
        // Leave the centres transparent. These dials have protruding
        // knurled knobs and physical index markings on the dashboard.
        if(i===0){
          arc(g,47,4,'#488ebe',-2.43,-.045)
          arc(g,47,4,'#d7432b',.045,2.43)
        }else{
          for(let j=0;j<=4;j++){
            const a=-2.24+j*1.12
            if(i===1)text(g,String(j),47*Math.sin(a),-47*Math.cos(a),12,mild,13)
            else arc(g,46,5,mild,a-.075,a+.075)
          }
        }
        text(g,['TEMP','FAN','MODE'][i],0,46,11,mild,39)
        g.restore()
        continue
      }
      arc(g, 27, 53, shadow)
      arc(g, 49, 3, ring)
      if (i === 0) {
        arc(g, 39, 6, '#3a86b8', -2.35, 0)
        arc(g, 39, 6, '#be352a', 0, 2.35)
      }
      text(g, ['A/C', 'FAN', 'AIR'][i], 0, 5, 26, mild, 63)
      fill(g, -3, -49, 6, 24, ink)
      g.restore()
    }
  })
}

function paint(g: Pen, coupe: boolean, night: boolean,unit:SpeedUnit) {
  g.clearRect(0, 0, size, size)
  for (let i = 0; i < 3; i++) paintDial(g, i, coupe, night,unit)
  paintControls(g, coupe, night,unit)
}

const mm = (x: number, y: number, z: number) => vec(x * .001, y * .001, z * .001)

// Stepped contours for the stamped fascia, instrument rings and vent switches.
function contour(batch: Batch, x: number, y: number, z: number,
                 w: number, h: number, r: number, edges: readonly number[][]) {
  const rounded = w > r * 2 || h > r * 2
  const steps = rounded ? 5 : 15
  const count = (steps + 1) * 4
  for (const [j, [offset, depth, tint]] of edges.entries()) {
    const color = new Color(tint)
    const first = batch.length
    for (let k = 0; k < 4; k++) {
      const cx = x + (k === 0 || k === 3 ? 1 : -1) * (w / 2 - r)
      const cy = y + (k < 2 ? 1 : -1) * (h / 2 - r)
      for (let m = 0; m <= steps; m++) {
        const a = (k + m / (steps + (rounded ? 0 : 1))) * Math.PI / 2
        batch.point(mm(cx + (r + offset) * Math.cos(a), cy + (r + offset) * Math.sin(a), z + depth), 0, 0, color)
      }
    }
    for (let n = first; n < first + count; n++) {
      const next = n - first + 1 === count ? first : n + 1
      if (j) batch.quad(n - count, next - count, next, n)
    }
  }
  if (rounded) {
    const first = batch.length - count
    const center = batch.point(mm(x, y, z + edges.at(-1)![1]), 0, 0, new Color(edges.at(-1)![2]))
    for (let i = 0; i < count; i++) batch.indices.push(center, first + i, first + (i + 1) % count)
  }
}

// The lenses share a single transparent draw. The curved acrylic catches
// a broad reflection through the rear and side windows. The instrument
// hood screens out the upper part of the sky.
function acrylic(light:LightRig){
  return new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...light.uniforms,...light.probe.uniforms},
    vertexShader:`varying vec3 P,N;
      varying vec2 dial;
      void main(){
        dial=uv;
        P=(modelMatrix*vec4(position,1.)).xyz;
        N=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`uniform vec3 uSide,uDir,uCar;
      uniform float uNight;
      varying vec3 P,N;
      varying vec2 dial;
      ${localEnv}
      void main(){
        vec3 view=normalize(cameraPosition-P);
        vec3 n=normalize(N);
        vec3 ray=reflect(-view,n);
        float y=dot(ray,cross(uSide,uDir));
        float lateral=abs(dot(ray,uSide));
        float side=smoothstep(.26,.57,lateral);
        float inside=smoothstep(-.21,.031,y)*(1.-smoothstep(.24,.40,y));
        float edge=smoothstep(.74,.98,length(dial));
        float dielectric=.035+.74*pow(clamp(1.-dot(n,view),0.,1.),4.);
        vec3 bounce=min(roadReflection(ray,P,2.85),vec3(2.25));
        float aperture=inside*mix(.38,.95,side);
        vec3 reflection=bounce*(.023+.54*aperture+.15*edge);
        reflection+=mix(vec3(.009,.014,.023),vec3(.085,.025,.004),uNight)*(.22+.77*edge);
        gl_FragColor=vec4(reflection,dielectric+.038*edge+.013);
      }`,
  })
}

class Cluster {
  readonly group = new Group()
  private readonly print = new Batch()
  private readonly trim = new Batch()
  private readonly covers = new Batch()
  private readonly atlas: CanvasTexture
  private readonly uv: BufferAttribute
  private readonly gear: number
  private readonly speed: number[] = []
  private readonly trip: number[] = []
  private readonly lamps: number[] = []
  private prevGear = NaN
  private prevSpeed = NaN
  private prevTrip = NaN
  private prevLamps = NaN

  constructor(private readonly coupe: boolean, light: LightRig, private unit:SpeedUnit,private night = light.night) {
    this.group.name = 'Instruments'
    const {z, panel, dials} = coupe ? mount.kaido : mount.tsuru
    contour(this.trim, panel[0], panel[1], z, panel[2], panel[3], coupe?27:39, [
      [0, -56, 0x17181b], [0, -8, 0x222327], [-2, -3, 0x25272c], [-5, -.4, 0x28292f],
      [-8, .5, 0x222228], [-10, 0, 0x13161a], [-11, -1.8, 0x111216],
    ])
    dials.forEach((gauge, i) => this.gauge(gauge, z, i))
    this.covers.add(this.group,acrylic(light)).name='Convex instrument glass'
    const [x, y, r] = dials[1]
    for (let i = 0; i < 4; i++) {
      const dx = [-.257, -.106, .045, .235][i]
      this.trip.push(this.card(x + r * dx, y - tripOffset * r, z + 1.65, .132 * r, .194 * r, cell(0)))
    }
    this.card(x + .135 * r, y - (tripOffset + .065) * r, z + 1.67, .034 * r, .034 * r, lamp(1))
    if (coupe) {
      this.card(352, 805, z + 1, 239, 32, strip)
      this.gear = this.card(270, 805, z + 1.3, 14, 22, cell(0))
      for (let i = 0; i < 3; i++) this.speed.push(this.card(396 + i * 15, 805, z + 1.3, 14, 21, cell(0)))
    } else {
      this.card(366, 803, z + 1, 23, 30, strip)
      this.gear = this.card(366, 803, z + 1.3, 15, 23, cell(0))
    }
    for (let i = 0; i < 9; i++) this.lamps.push(this.card(
      (coupe ? 337 : 366) + (i - 4) * (coupe ? 9.1 : 5.8),
      coupe ? 805 : 823, z + 1.75, coupe ? 8.4 : 5.6, coupe ? 15 : 6, lamp(0),
    ))
    this.card(coupe ? 542 : 551, coupe ? 694 : 717, z + 1, 57, 18, emblem)
    this.console()
    this.atlas = painted(size, size, g => paint(g, coupe, night,unit))
    this.atlas.name = 'Instrument silk screen'
    const print = this.print.add(this.group, new MeshBasicMaterial({map: this.atlas, alphaTest: .3}), 0, false)
    print.name = 'Dials, LCD and controls'
    this.uv = print.geometry.getAttribute('uv') as BufferAttribute
    const metal = new MeshStandardMaterial({vertexColors: true, metalness: .24, roughness: .48, side: DoubleSide})
    this.trim.add(this.group, light.shadeCar(metal)).name = 'Instrument housing'
  }

  private card(x: number, y: number, z: number, w: number, h: number, rect: Rect) {
    const [u, v, width, height] = rect
    const start = this.print.length
    for (const [a, b] of [[0, 1], [1, 1], [1, 0], [0, 0]]) {
      this.print.point(mm(x + w * (a - .5), y + h * (.5 - b), z), (u + a * width) / size, 1 - (v + b * height) / size)
    }
    this.print.quad(start, start + 1, start + 2, start + 3)
    return start
  }

  private gauge([x, y, r]: Gauge, z: number, i: number) {
    const [u, v, w, h] = faces[i]
    const center = this.print.point(mm(x, y, z + 1.4), (u + .5 * w) / size, 1 - (v + .5 * h) / size)
    for (let n = 0; n < 64; n++) {
      const a = n * Math.PI / 32, c = Math.cos(a), s = Math.sin(a)
      this.print.point(mm(x + c * r, y + s * r, z + 1.4), (u + (.5 + c * .5) * w) / size, 1 - (v + (.5 - s * .5) * h) / size)
      this.print.indices.push(center, center + 1 + n, center + 1 + (n + 1) % 64)
    }
    contour(this.trim, x, y, z, r * 2, r * 2, r, [
      [4, -3, 0x1d2128], [3.6, 2, 0x333436], [2.2, 4.8, 0x85888b],
      [1.1, 5.6, 0xb1b2ae], [.1, 5.25, 0x414244], [-1.1, 1.1, 0x111217],
    ])
    const centerGlass=this.covers.point(mm(x,y,z+10.35),0,0)
    for(let j=1;j<=6;j++)for(let i=0;i<64;i++){
      const f=j/6,theta=i*Math.PI/32,u=f*Math.cos(theta),v=f*Math.sin(theta)
      const a=this.covers.point(mm(x+r*u,y+r*v,z+10.35-4.68*f*f),u,v)
      const b=i===63?a-63:a+1
      if(j===1)this.covers.indices.push(centerGlass,a,b)
      else this.covers.quad(a-64,a,b,b-64)
    }
  }

  private console() {
    const k = this.coupe
    this.card(k ? 2 : -8, k ? 633 : 557, k ? -325.6 : -294.5, k ? 147 : 122, k ? 32 : 23, stereo)
    this.card(0, k ? 660 : 536, k ? -330 : -297.5, k ? 171 : 136, k ? 15 : 11, slot)
    for (let i = 0; i < 6; i++) {
      const [u, v, , h] = presets
      this.card((i - 2.5) * (k ? 26 : 23), k ? 586 : 514, k ? -319.7 : -290.7, 16, 13, [u + 100 * i, v, 86, h])
    }
    for (const s of [-1, 1]) {
      const d = k ? 37 : 28
      this.card(s * (k ? 104 : 85), k ? 624 : 547, k ? -313.7 : -280.6, d, d, s < 0 ? knob : tuner)
    }
    if(k){
      for(const i of [0,1,2])this.card((i-1)*76,513,-317.25,71,71,[661+118*i,515,114,114])
    }else {
      for (const i of [0, 1, 2]) this.card((i - 1) * 74, 617, -298.7, 50, 50, [661 + 118 * i, 515, 114, 114])
    }
    const ventX = k ? [-634, -76, 76, 653] : [-647, -67, 60, 659]
    for (const x of ventX) {
      const y = k ? 731 : 690, z = k ? -357 : -350
      for (const i of [-2, -1, 0, 1, 2]) {
        const dx = x + i * (k ? 20 : 16)
        this.trim.tube(mm(dx, y - 32, z - 6), mm(dx, y + 32, z - 6), .0017, .0017, 5, new Color(0x1c1d22))
      }
      contour(this.trim, x, y, z, 31, 12, 3, [[0, -8, 0x111317], [0, 3, 0x2d3036], [-1, 5, 0x353941]])
      this.card(x, y, z + 5.2, 28, 10, outlet)
    }
  }

  private select(start: number, region: Rect) {
    const [x, y, w, h] = region
    this.uv.setXY(start, x / size, 1 - (y + h) / size)
    this.uv.setXY(start + 1, (x + w) / size, 1 - (y + h) / size)
    this.uv.setXY(start + 2, (x + w) / size, 1 - y / size)
    this.uv.setXY(start + 3, x / size, 1 - y / size)
  }

  private number(places: number[], value: number) {
    for (let i = places.length - 1; i >= 0; i--) {
      const blank = !value && i < places.length - 1 && places === this.speed
      this.select(places[i], cell(blank ? 12 : value % 10))
      value = Math.floor(value / 10)
    }
  }

  update(car: Vehicle, night: boolean,unit:SpeedUnit) {
    if (night !== this.night||this.unit!==unit) {
      this.night = night
      this.unit=unit
      paint((this.atlas.image as HTMLCanvasElement).getContext('2d')!, this.coupe, night,unit)
      this.atlas.needsUpdate = true
    }
    const gear = car.gear < 0 ? 10 : car.gear || 11
    const trip = Math.max(0, Math.floor(car.s / 100)) % 10000
    const speed = this.coupe ? Math.round(indicatedSpeed(car,unit)) : 0
    const count = Math.max(0, Math.min(9, Math.floor((car.rpm - VEHICLE_SPEC.redlineRpm + 2800) / 300)))
    if (gear === this.prevGear && trip === this.prevTrip && speed === this.prevSpeed && count === this.prevLamps) return
    if (gear !== this.prevGear) this.select(this.gear, cell(gear))
    if (trip !== this.prevTrip) this.number(this.trip, trip)
    if (speed !== this.prevSpeed) this.number(this.speed, speed)
    if (count !== this.prevLamps) {
      for (let i = 0; i < this.lamps.length; i++) this.select(this.lamps[i], lamp(i >= count ? 0 : i < 4 ? 1 : i < 7 ? 2 : 3))
    }
    this.prevGear = gear
    this.prevTrip = trip
    this.prevSpeed = speed
    this.prevLamps = count
    this.uv.needsUpdate = true
  }

  dispose() {
    this.group.removeFromParent()
    this.group.traverse(mesh => {
      if (mesh instanceof Mesh) {
        mesh.material.dispose()
        mesh.geometry.dispose()
      }
    })
    this.atlas.dispose()
  }
}

export class Instruments {
  private readonly pivots
  private cluster?: Cluster
  private badge?:Mesh
  private inside = false

  constructor(private readonly shell: Object3D, private readonly model: Model, private readonly light: LightRig) {
    if(model==='kaido'){
      const inlay=new Batch()
      for(const i of [-1,0,1]){
        const x=i*10.3
        const tone=new Color([0xc4c6c3,0x8b8e91,0xe3361c][i+1])
        inlay.plane(mm(x-8.5,-7.8,27.61),mm(x-.4,-7.8,27.61),mm(x+8.5,7.8,27.61),mm(x+.4,7.8,27.61),tone)
      }
      const mat=light.shadeCar(new MeshStandardMaterial({vertexColors:true,metalness:.52,roughness:.31}))
      this.badge=inlay.add(shell.getObjectByName('Steering')!,mat)
      this.badge.name='Horn inlay'
    }
    this.pivots = ['Tach', 'Speed', 'Boost'].map(name => {
      const node = shell.getObjectByName(name)
      if (!node) throw new Error('Missing instrument pivot ' + name)
      return {node, position: node.position.clone(), scale: node.scale.clone()}
    })
  }

  private fit(inside: boolean) {
    if (inside === this.inside) return
    this.inside = inside
    const {dials, z} = mount[this.model]
    for (const [i, {node, position, scale}] of this.pivots.entries()) {
      const [x, y, radius, stock] = dials[i]
      if (inside) {
        node.position.copy(mm(x, y, z + 4.7))
        node.scale.set(radius / stock, radius / stock, 1)
      } else {
        node.position.copy(position)
        node.scale.copy(scale)
      }
    }
    if (this.cluster) this.cluster.group.visible = inside
  }

  update(car: Vehicle | undefined, interior: boolean,unit:SpeedUnit) {
    if (!interior || !car) {
      this.fit(false)
      return
    }
    if (!this.cluster) {
      this.cluster = new Cluster(this.model === 'kaido', this.light, unit)
      this.shell.add(this.cluster.group)
    }
    this.fit(true)
    this.cluster.update(car, this.light.night,unit)
  }

  dispose() {
    this.fit(false)
    if(this.badge){
      this.badge.removeFromParent()
      this.badge.geometry.dispose()
      ;(this.badge.material as MeshStandardMaterial).dispose()
    }
    this.cluster?.dispose()
    this.cluster = undefined
  }
}
