import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, LinearFilter, Mesh,
  MeshStandardMaterial, Object3D, Sphere, Vector3, Vector4,
} from 'three'
import {Batch, vec} from '../geometry'
import type {LightRig} from '../light'

type Model = 'kaido' | 'tsuru'
const width = 176, height = 108
export const span = 1.68
export const foot = -.03
export const rise = 1.02
export const rest = .052, limit = 1.459
// Drivers and onlookers see the same swept sectors on the curved glass.
export const sweepShader = /* glsl */ `
  uniform vec4 uRake, uBlade, uStroke;
  vec2 bladeFilm(vec2 p,float water) {
    // Invert the cosine linkage to determine the previous contact time at
    // every point on the sweep fan. The return stroke leaves a second,
    // separate clearing front and the unswept corners stay wet.
    vec2 polar=vec2(uBlade.x-abs(p.x),p.y-uBlade.y);
    float radius=length(polar);
    float angle=atan(polar.y,polar.x);
    float zone=smoothstep(uBlade.z-.003,uBlade.z+.003,radius)
      *(1.-smoothstep(uBlade.w-.004,uBlade.w+.004,radius))
      *smoothstep(${rest}-.011,${rest}+.011,angle)
      *(1.-smoothstep(${limit}-.009,${limit}+.009,angle));
    float a=clamp((angle-${rest})/(${limit}-${rest}),0.,1.);
    float crossing=acos(1.-2.*a)*.159154943;
    float phase=uStroke.x;
    float age=phase>=1.-crossing?(phase-1.+crossing)*uStroke.y:
      phase>=crossing?(phase-crossing)*uStroke.y:(phase+crossing)*uStroke.y+uStroke.z;
    float dried=zone*exp(-max(0.,age-.035)*(.93+1.37*water));
    // A thin film remains along the rubber's path, broken by tiny changes
    // in edge pressure. The leading meniscus follows the moving steel.
    float radial=radius*1970.;
    float film=dried*(.5+.5*sin(radial+1.7*sin(radial*.33)))*water;
    float ridge=exp(-abs((angle-uStroke.w)*radius)*195.)*zone*water;
    float edge=exp(-abs(radius-uBlade.w)*230.)*water*zone;
    float residue=.014*film+.09*ridge+.043*edge;
    return vec2(dried,residue);
  }
`


// Reference point on the lower seal and tangent in the local YZ plane.
// The second vector holds opposed spindle locations and the rubber blade's
// inside and outside radii, in metres measured on the inclined screen.
const spec = {
  kaido: {base: [.8217, -.93, .512], blades: [.643, .046, .066, .62]},
  tsuru: {base: [.7581, -.963, .473], blades: [.677, .044, .075, .655]},
} as const

/** Flatten the actual GLB glazing along its rake. R and G encode the crown
 * in two bytes, alpha is the glass outline. The same heights guide the rubber
 * edges in body space and the optical pass in the driver's view. */
export class Pane {
  readonly axis: Vector4
  readonly sweep: Vector4
  readonly texture: DataTexture
  readonly side: DataTexture
  private readonly crown = new Float32Array(width * height)

  constructor(shell: Object3D, model: Model) {
    const {base: [y0, z0, dy], blades} = spec[model]
    const dz = Math.sqrt(1 - dy * dy)
    this.axis = new Vector4(y0, z0, dy, dz)
    this.sweep = new Vector4(...blades)
    const glass = shell.getObjectByName('Body_Glass') as Mesh
    const {index, attributes: {position}} = glass.geometry
    if (!index) throw new Error('The windscreen needs indexed glazing')
    // The glazing is batched by material. Label the connected sheets so the
    // side glass cannot project onto a front pillar in the driver's view.
    const group = Array.from({length: position.count}, (_, i) => i)
    const root = (v: number): number => group[v] === v ? v : (group[v] = root(group[v]))
    const indices = index.array
    for (let j = 0; j < indices.length; j += 3) {
      const parent = root(indices[j])
      group[root(indices[j + 1])] = parent
      group[root(indices[j + 2])] = parent
    }
    let front = 0, side = 0
    const points = Array.from({length: position.count}, (_, i) => {
      if (position.getZ(i) < position.getZ(front)) front = i
      if (position.getX(i) > position.getX(side)) side = i
      return vec().fromBufferAttribute(position, i)
    })
    const sheet = (seed: number, project: (p: Vector3) => Vector3, samples?: Float32Array) => {
      const id = root(seed)
      const faces: number[] = []
      for (let j = 0; j < indices.length; j += 3) {
        if (root(indices[j]) === id) faces.push(indices[j], indices[j + 1], indices[j + 2])
      }
      return this.raster(points.map(project), faces, samples)
    }
    this.texture = sheet(front, p => {
      const y = p.y - y0, z = p.z - z0
      return vec((p.x / span + .5) * width - .5,
        ((y * dy + z * dz - foot) / rise) * height - .5, y * dz - z * dy)
    }, this.crown)
    this.side = sheet(side, p => vec(((p.z + .8) / 2.35) * width - .5,
      ((p.y - .74) / .52) * height - .5, p.x + .43 * (p.y - .8) - .807))
    this.side.name = 'Door glass'
  }

  private raster(xy: Vector3[], indices: number[], samples: Float32Array = new Float32Array(width * height)) {
    const data = new Uint8Array(samples.length * 4)
    const valid = new Uint8Array(samples.length)
    for (let j = 0; j < indices.length; j += 3) {
      const a = xy[indices[j]], b = xy[indices[j + 1]], c = xy[indices[j + 2]]
      const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)))
      const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)))
      const x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)))
      const y1 = Math.min(height - 1, Math.floor(Math.max(a.y, b.y, c.y)))
      const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y
      const determinant = bx * cy - cx * by
      if (Math.abs(determinant) < 1e-8) continue
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * cy - (y - a.y) * cx) / determinant
        const v = ((y - a.y) * bx - (x - a.x) * by) / determinant
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue
        const p = y * width + x
        samples[p] = a.z + u * (b.z - a.z) + v * (c.z - a.z)
        valid[p] = 1
        data[4 * p + 3] = 255
      }
    }
    // Extend the crown beyond the masked edge so a grazing ray can converge
    // from just outside the A pillar. Never expand the visible glass mask.
    for (let pass = 1; pass <= 10; pass++) {
      for (let p = 0; p < valid.length; p++) {
        if (valid[p]) continue
        const left = p % width
        const q = left && valid[p - 1] <= pass && valid[p - 1] ? p - 1
          : left < width - 1 && valid[p + 1] <= pass && valid[p + 1] ? p + 1
          : valid[p - width] <= pass && valid[p - width] ? p - width
          : valid[p + width] <= pass && valid[p + width] ? p + width : -1
        if (q >= 0) {
          samples[p] = samples[q]
          valid[p] = pass + 1
        }
      }
    }
    for (let p = 0; p < samples.length; p++) {
      const s = Math.round(Math.max(0, Math.min(.2, samples[p] + .1)) * (255 * 255 / .2))
      data[4 * p] = Math.floor(s / 255)
      data[4 * p + 1] = s % 255
    }
    const texture = new DataTexture(data, width, height)
    texture.name = 'Windscreen crown and outline'
    texture.minFilter = texture.magFilter = LinearFilter
    texture.needsUpdate = true
    return texture
  }

  heightAt(x: number, y: number) {
    const u = (x / span + .5) * width - .5, v = ((y - foot) / rise) * height - .5
    const i = Math.floor(u), j = Math.floor(v)
    const a = u - i, b = v - j, p = j * width + i, q = p + width
    const field = this.crown
    return (field[p] + a * (field[p + 1] - field[p])) * (1 - b)
      + (field[q] + a * (field[q + 1] - field[q])) * b
  }
}

// The original parked wipers are part of the batched GLB trim. Replace only
// complete triangles in their tight bounds and leave the shared asset intact.
function clearParked(shell: Object3D, model: Model) {
  const changed: {mesh: Mesh, original: BufferGeometry}[] = []
  for (const part of model === 'kaido' ? ['Satin'] : ['Satin', 'Rubber']) {
    const mesh = shell.getObjectByName('Body_' + part) as Mesh
    const original = mesh.geometry
    const p = original.attributes.position, index = original.index!.array
    const [w, bottom, top, rear, front] = model === 'kaido' ? [.6, .889, .92, -.763, -.862]
      : part === 'Rubber' ? [.70, .783, .836, -.867, -.953] : [.685, .802, .842, -.87, -.943]
    const inside = (n: number) => Math.abs(p.getX(n)) < w && p.getY(n) > bottom && p.getY(n) < top
      && p.getZ(n) > front && p.getZ(n) < rear
    const keep = []
    for (let i = 0; i < index.length; i += 3) {
      if (!inside(index[i]) || !inside(index[i + 1]) || !inside(index[i + 2])) {
        keep.push(index[i], index[i + 1], index[i + 2])
      }
    }
    const replacement = new BufferGeometry()
    for (const name of Object.keys(original.attributes)) replacement.setAttribute(name, original.attributes[name])
    replacement.setIndex(keep)
    mesh.geometry = replacement
    changed.push({mesh, original})
  }
  return () => {
    for (const {mesh, original} of changed) {
      mesh.geometry.dispose()
      mesh.geometry = original
    }
  }
}

/** A pair of opposed, articulated steel carriers. X on the template is
 * distance along the blade, Y is lateral offset and Z is lift off the pane.
 * Each contact strip is flexible, with shorter nested yokes under the arm. */
function bladeTemplate(sweep: Vector4) {
  const g = new Batch()
  const rubber = new Color(0x0e1012), frame = new Color(0x222428)
  const edge = new Color(0x36393a), pin = new Color(0x494b4b)
  const start = sweep.z, end = sweep.w, half = (start + end) / 2
  function rail(color: Color, stations: number[][]) {
    const base = g.length
    for (let j = 0; j < stations.length; j++) {
      const [r, y, z, w, h] = stations[j]
      const a = g.length
      for (const [u, v] of [[-1, 0], [1, 0], [1, .69], [.68, 1], [-.68, 1], [-1, .69]]) {
        g.point(vec(r, y + u * w, z + v * h), 0, 0, color)
      }
      if (j) for (let i = 0; i < 6; i++) g.quad(a + i - 6, a + (i + 1) % 6 - 6, a + (i + 1) % 6, a + i)
    }
    const last = g.length - 6
    for (let i = 1; i < 5; i++) g.indices.push(base, base + i + 1, base + i, last, last + i, last + i + 1)
  }
  const samples = Array.from({length: 23}, (_, i) => start + (end - start) * i / 22)
  rail(rubber, samples.map(r => [r, 0, .00055, .00145, .0044]))
  rail(frame, samples.map(r => [r, 0, .00465, .0042, .0048]))
  for (const r of [start, end]) rail(rubber, [[r - .005, 0, .0017, .005, .009], [r + .005, 0, .0017, .005, .009]])
  for (const side of [-1, 1]) {
    const hub = half + .134 * side
    for (const end of [-1, 1]) {
      const d = hub + .067 * end
      rail(frame, [[d - .06, 0, .008, .0033, .003], [d - .023, 0, .0118, .0035, .003],
        [d + .023, 0, .0118, .0035, .003], [d + .06, 0, .008, .0033, .003]])
    }
    rail(edge, [[hub - .07, 0, .0125, .004, .003], [hub, 0, .017, .0042, .0032],
      [hub + .07, 0, .0125, .004, .003]])
    g.tube(vec(hub, -.005, .019), vec(hub, .005, .019), .0026, .0026, 7, pin)
  }
  rail(frame, [[half - .136, 0, .0166, .0042, .004], [half - .047, 0, .022, .005, .005],
    [half + .047, 0, .022, .005, .005], [half + .136, 0, .0166, .0042, .004]])
  rail(frame, [[-.009, 0, .006, .011, .01], [.025, -.005, .007, .011, .009],
    [.089, -.016, .009, .008, .0075], [.15, -.022, .011, .006, .007],
    [.23, -.022, .014, .0047, .006], [half - .049, -.015, .019, .0046, .0058],
    [half - .021, -.005, .022, .0048, .0059], [half + .012, 0, .024, .005, .0055]])
  rail(rubber, [[half - .022, 0, .018, .007, .009], [half - .016, 0, .017, .008, .016],
    [half + .014, 0, .017, .008, .016], [half + .022, 0, .018, .007, .009]])
  g.tube(vec(half, -.009, .025), vec(half, .009, .025), .0038, .0038, 8, pin)
  g.tube(vec(0, 0, -.003), vec(0, 0, .014), .018, .013, 14, rubber)
  g.tube(vec(0, 0, .014), vec(0, 0, .0185), .013, .011, 14, frame)
  g.tube(vec(0, 0, .0185), vec(0, 0, .022), .011, .0005, 14, frame)
  return g
}

export class Wipers {
  readonly pane: Pane
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>
  private readonly original: () => void
  private readonly vertices: number[]
  private angle = -1

  constructor(shell: Object3D, model: Model, light: LightRig, fade: {value: number}) {
    this.original = clearParked(shell, model)
    this.pane = new Pane(shell, model)
    const g = bladeTemplate(this.pane.sweep)
    const n = g.length
    this.vertices = g.positions.slice()
    g.positions.push(...this.vertices)
    g.colors.push(...g.colors)
    g.uv.push(...g.uv)
    const m = g.indices.length
    for (let i = 0; i < m; i += 3) g.indices.push(g.indices[i] + n, g.indices[i + 2] + n, g.indices[i + 1] + n)
    const geom = g.geometry()
    for (const attr of [geom.attributes.position, geom.attributes.normal]) {
      if (attr instanceof BufferAttribute) attr.setUsage(DynamicDrawUsage)
    }
    geom.boundingSphere = new Sphere(vec(0, 1, -.665), .95)
    const finish = new MeshStandardMaterial({vertexColors: true, metalness: .29, roughness: .47, side: DoubleSide})
    light.shadeCar(finish, false, fade)
    this.mesh = new Mesh(geom, finish)
    this.mesh.name = 'Wiper linkage'
    shell.add(this.mesh)
    this.setAngle(rest)
  }

  setAngle(angle: number) {
    if (Math.abs(this.angle - angle) < 1e-6) return
    this.angle = angle
    const {axis: {x: y0, y: z0, z: dy, w: dz}, sweep} = this.pane
    const c = Math.cos(angle), s = Math.sin(angle)
    const v = this.vertices, geom = this.mesh.geometry, p = geom.attributes.position
    const offset = v.length / 3
    for (let i = 0; i < v.length; i += 3) {
      const x = sweep.x - v[i] * c + v[i + 1] * s
      const h = sweep.y + v[i] * s + v[i + 1] * c
      const lift = this.pane.heightAt(x, h) + v[i + 2]
      const y = y0 + dy * h + dz * lift, z = z0 + dz * h - dy * lift
      p.setXYZ(i / 3, -x, y, z)
      p.setXYZ(i / 3 + offset, x, y, z)
    }
    p.needsUpdate = true
    geom.computeVertexNormals()
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.pane.texture.dispose()
    this.pane.side.dispose()
    this.original()
  }
}
