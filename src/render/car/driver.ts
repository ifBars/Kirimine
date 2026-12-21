import {
  DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4,
  Mesh, MeshStandardMaterial, Object3D, RedFormat, RepeatWrapping, SkinnedMesh, Sphere, Vector3,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js'
import {asset} from '../../assets'
import type {LightRig} from '../light'
import type {PanelLighting} from '../probe'
import type {Vehicle} from '../../sim/types'

let source: Promise<Group> | undefined

/** Each instance needs its own pose and materials, but can share all mesh buffers. */
export async function loadDriver(): Promise<Group> {
  if (!source) {
    source = new GLTFLoader().loadAsync(asset('models/driver.glb')).then(g => g.scene)
    source.catch(() => { source = undefined })
  }
  return source
}

type Car = 'kaido' | 'tsuru'
const stations = [0, .18, .33, .411, .475, .54, .606, .67, .795, .912, 1]
const back = new Vector3(0, 0, 1)
const upper = .269, lower = .238
const wheelRatio = 9.7
const rest = .22, stroke = 1.31, firstRelease = .296, reach = .582
const fingers = ['Little', 'Ring', 'Middle', 'Index']
const fittings = {
  // Leather saddle sector, sweep and finger extension come from the respective
  // steering wheel models. Angles are in the neutral wheel's local frame.
  tsuru: {radius: .153, lift: 0, back: 0, spoke: -.081, depth: .41, width: .242},
  kaido: {radius: .162, lift: .018, back: -.018, spoke: .153, depth: .825, width: .317},
}

// A single original twill height tile. Two over, one under, with a slight
// difference in yarn width, uneven dye and fuzz. Mipmaps soften the weave
// at cabin distances without sparkle or any extra driver draw calls.
let twill: DataTexture | undefined
function clothHeight() {
  if (twill) return twill
  const size = 144, texels = new Uint8Array(size * size)
  let seed = 731
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / 8, v = (y + .5) / 8
    const warp = (Math.floor(u) + 2 * Math.floor(v)) % 3
    const along = (warp ? v : u) + .025 * Math.sin((warp ? u : v) * Math.PI)
    const yarn = Math.abs(Math.sin(Math.PI * along))
    const pile = Math.sin((4 * u + 2 * v) * Math.PI)
    const dye = Math.sin((u - v) * Math.PI / 9) * Math.cos((u + 2 * v) * Math.PI / 3)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    texels[y * size + x] = Math.max(0, Math.min(255,
      29 + yarn * (warp === 1 ? 166 : 143) + 9 * pile + 14 * dye + (seed / 4294967296 - .5) * 62))
  }
  twill = new DataTexture(texels, size, size, RedFormat)
  twill.name = 'Driver twill'
  twill.wrapS = twill.wrapT = RepeatWrapping
  twill.magFilter = LinearFilter
  twill.minFilter = LinearMipmapLinearFilter
  twill.generateMipmaps = twill.needsUpdate = true
  return twill
}

function clothSurface(material: MeshStandardMaterial) {
  const base = material.onBeforeCompile, key = material.customProgramCacheKey()
  const texture = clothHeight()
  material.customProgramCacheKey = () => key + '-twill'
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer)
    shader.uniforms.uTwill = {value: texture}
    // Use rest coordinates for both the sampling position and the blend
    // weights so the fibres travel with the sleeve joints and fingers.
    const varyings = 'varying vec3 vLoom, vLoomNormal;\n'
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vLoom=position*28.;
      vLoomNormal=normal;
    `)
    shader.fragmentShader = varyings + 'uniform sampler2D uTwill;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 seamWeights=vLoomNormal*vLoomNormal;
        seamWeights*=seamWeights;
        seamWeights/=max(.0001,dot(seamWeights,vec3(1.)));
        float yarn=dot(seamWeights,vec3(
          texture2D(uTwill,vLoom.zy).r,
          texture2D(uTwill,vLoom.xz).r,
          texture2D(uTwill,vLoom.xy).r));
        float nap=1.-.48*smoothstep(.36,.87,diffuseColor.g);
        diffuseColor.rgb*=max(.56,1.+(yarn-.494)*nap*.79);
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 warpDx=-dFdx(vViewPosition), warpDy=-dFdy(vViewPosition);
        vec3 fibreU=cross(warpDy,normal), fibreV=cross(normal,warpDx);
        float area=dot(warpDx,fibreU);
        vec3 ridge=(dFdx(yarn)*fibreU+dFdy(yarn)*fibreV)*(.00032*nap);
        normal=normalize(normal-sign(area)*ridge/max(abs(area),.00000002));
        float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
        diffuseColor.rgb*=1.+.21*grazing*grazing;
        roughnessFactor=clamp(roughnessFactor+.16*(.5-yarn),.62,.95);
      `)
      .replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        material.specularColor*=.64;
        material.specularColorBlended*=.64;
      `)
      .replace('#include <opaque_fragment>', `
        // Dyed fibres scatter the amber lamp highlights back into the weave.
        outgoingLight*=mix(vec3(1.),vec3(.68)+.32*sqrt(max(diffuseColor.rgb,vec3(0.))),uNight);
        #include <opaque_fragment>
      `)
  }
}

function ease(t: number) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

function part(parent: Object3D, name: string) {
  const item = parent.getObjectByName(name)
  if (!item) throw new Error('Missing driver part ' + name)
  return item
}

/**
 * Two-link reach with a rounded cloth bend. At each station the normal of
 * the sleeve cross-section follows the tangent of the arm. This keeps the
 * outside of the elbow round without twisting the upper arm as the rim turns.
 * Stations and bind frames match art/driver/sleeve.py.
 */
class Sleeve {
  private readonly rings: Object3D[]
  readonly glove: Object3D
  private readonly shoulder: Vector3
  private readonly wrist = new Vector3()
  private readonly elbow = new Vector3()
  private readonly pole = new Vector3()
  private readonly line = new Vector3()
  private readonly a = new Vector3()
  private readonly b = new Vector3()
  private readonly start = new Vector3()
  private readonly end = new Vector3()
  private readonly x = new Vector3()
  private readonly y = new Vector3()
  private readonly z = new Vector3()
  private readonly basis = new Matrix4()
  private readonly fit: typeof fittings[Car]
  private readonly morphs: number[]
  private readonly release: number
  private readonly digits: {slot: number, offset: number}[]

  constructor(root: Group, private readonly wheel: Object3D, private readonly side: number, car: Car) {
    const suffix = side < 0 ? 'L' : 'R'
    this.rings = stations.map((_, i) => part(root, 'Bend_' + suffix + '_' + i))
    this.glove = part(root, 'Grip_' + suffix)
    const fit = this.fit = fittings[car]
    this.shoulder = this.rings[0].position.clone().add(new Vector3(0, fit.lift, fit.back))
    const hand = part(this.glove, 'Grip_' + suffix + '_GloveLeather') as Mesh
    const names = hand.morphTargetDictionary!
    this.morphs = hand.morphTargetInfluences!
    this.release = names.Release
    this.digits = fingers.map((name, i) => ({
      slot: names[name], offset: side * Math.asin((i - 1.5) * .0226 / (fit.radius - .017)),
    }))
  }

  move(angle: number, travel: number, motion: number) {
    const s = this.side, {radius, spoke, depth, width} = this.fit
    const raised = -s * travel >= 0, distance = Math.abs(travel)
    // Pull first, then push. Each transfer ends before the next hand opens.
    // Between transfers the driving hand advances by the actual wheel angle.
    const onset = firstRelease + (raised ? stroke / 2 : 0)
    const phase = Math.max(0, distance - onset)
    const t = Math.min(1, (phase % stroke) / reach)
    const cycle = Math.floor(phase / stroke) + ease(t)
    const shift = distance - stroke * cycle
    const grip = rest - .105 * ease((distance - .29) / .636) + (raised ? shift : -shift)
    const loose = motion * Math.sin(Math.PI * t) ** 2
    this.morphs[this.release] = loose
    // A fingertip has to extend when the glove passes a spoke, even when
    // the hand stays near nine and three during a fast rack reversal.
    const relative = angle + (s > 0 ? grip : Math.PI - grip)
    const edge = Math.cos(width + .12), flat = Math.cos(width)
    for (const {slot, offset} of this.digits) {
      const q = relative + offset
      const proximity = Math.max(Math.cos(q - spoke), -Math.cos(q + spoke), -Math.sin(q))
      this.morphs[slot] = depth * ease((proximity - edge) / (flat - edge)) * (1 - .215 * loose)
    }
    const r = radius + .00215 * loose
    const cos = Math.cos(grip), sin = Math.sin(grip)
    this.glove.position.set(s * cos * r, sin * r, .00265 * loose).add(this.wheel.position)
    this.glove.rotation.z = s * grip
    this.wrist.set(s * (.027 * cos + .013 * sin), .027 * sin - .013 * cos, .076)
      .add(this.glove.position)

    const {shoulder, wrist, elbow, pole, line, a, b, start, end, x, y, z} = this
    line.subVectors(wrist, shoulder)
    const length = line.length()
    line.multiplyScalar(1 / length)
    const along = (length * length + upper * upper - lower * lower) / (2 * length)
    pole.set(.31 * s, -1, -.115)
    pole.addScaledVector(line, -pole.dot(line)).normalize()
    elbow.copy(shoulder).addScaledVector(line, along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)))
    a.lerpVectors(shoulder, elbow, .66)
    b.lerpVectors(wrist, elbow, .66)
    for (let i = 0; i < stations.length; i++) {
      const u = stations[i], bone = this.rings[i]
      if (u < .33) {
        bone.position.lerpVectors(shoulder, elbow, u * 2)
        z.subVectors(shoulder, elbow)
      } else if (u > .67) {
        bone.position.lerpVectors(elbow, wrist, u * 2 - 1)
        z.subVectors(elbow, wrist)
      } else {
        const bend = (u - .33) / .34
        start.lerpVectors(a, elbow, bend)
        end.lerpVectors(elbow, b, bend)
        bone.position.lerpVectors(start, end, bend)
        z.subVectors(start, end)
      }
      z.normalize()
      // The distal forearm rolls into the glove. Spread that motion over
      // the cuff and keep the elbow crease on the inside of the arm.
      if (u > .81) z.lerp(back, .72 * ease((u - .81) / .19)).normalize()
      x.set(1, 0, 0).addScaledVector(z, -z.x).normalize()
      y.crossVectors(z, x)
      if (u > .63) {
        const twist = s * grip * ease((u - .63) / .37)
        x.multiplyScalar(Math.cos(twist)).addScaledVector(y, Math.sin(twist))
        y.crossVectors(z, x)
      }
      bone.quaternion.setFromRotationMatrix(this.basis.makeBasis(x, y, z))
    }
  }
}

export class Driver {
  private readonly root: Group
  private readonly helmet: Object3D
  private readonly suit: Object3D
  private readonly arms: Sleeve[]
  private readonly materials = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  private readonly sleeves: SkinnedMesh
  private readonly coverage = {value:1}
  private previousAngle = 0
  private travel = 0
  private motion = 0

  constructor(source: Group, shell: Object3D, steering: Object3D, model: Car, light: LightRig, panels?:PanelLighting) {
    const root = this.root = cloneSkinned(source) as Group
    this.helmet = part(root, 'Helmet')
    this.suit = part(root, 'Uniform')
    this.sleeves = part(root, 'Arms_Textile') as SkinnedMesh
    this.sleeves.boundingSphere = new Sphere(new Vector3(.36, .75, .04), .64)
    const fit = fittings[model]
    this.suit.position.set(0, fit.lift, fit.back)
    const harness = part(this.suit, 'Uniform_Textile') as Mesh
    const route = harness.morphTargetDictionary?.Kaido
    if (route !== undefined) harness.morphTargetInfluences![route] = Number(model === 'kaido')
    this.helmet.position.add(this.suit.position)
    this.arms = [-1, 1].map(sign => new Sleeve(root, steering, sign, model))
    root.traverse(obj => {
      if (!(obj instanceof Mesh)) return
      const material = obj.material as MeshStandardMaterial
      if (!this.materials.has(material)) {
        const m = material.clone()
        m.side = DoubleSide
        m.forceSinglePass = true
        light.shadeCar(m,m.name==='SmokeMirror',this.coverage,false,panels)
        if (m.name === 'Textile' || m.name === 'GloveLeather') clothSurface(m)
        this.materials.set(material, m)
      }
      obj.material = this.materials.get(material)!
    })
    shell.add(root)
    this.pose(0, false, 0)
  }

  pose(steerRadians:number,interior:boolean,dt=1/60,drive?:Vehicle,preview=0,brake=0,compact=false) {
    this.helmet.visible = this.suit.visible = !interior
    // Eye line goes through the exit, even when catching a slide on
    // opposite lock. Shoulder belts arrest the forward dip under braking.
    const speed=drive?ease((drive.forward-1)/9):0
    const path=.45*preview+.51*(drive?.slip??0)
    const gaze=(.23-.16*speed)*steerRadians+speed*path
    const pitch=-.025-.034*speed*brake-.41*(drive?.pitch??0)
    const roll=.048*steerRadians+.42*(drive?.roll??0)
    this.helmet.rotation.set(pitch,-Math.max(-.44,Math.min(.44,gaze)),roll,'YXZ')
    // Fingers and the deforming sleeves sit below the window line from
    // behind. Always restore them for the driving seat and inspection.
    this.sleeves.visible=!compact
    for(const arm of this.arms)arm.glove.visible=!compact
    if(compact)return
    const angle = steerRadians * wheelRatio
    if (dt <= 0) {
      this.travel = angle
      this.motion = 1
    } else {
      // Full lock can arrive in under a quarter second. Integrate only as
      // much of the spin as a hand can follow. The rest slides through
      // the palm, with no queued arm movement once the wheel has stopped.
      const delta = angle - this.previousAngle
      const returning = delta * this.previousAngle < 0
      // When unwinding a fast spin, discard only whole completed strokes
      // (identical hand poses). Return the remaining travel in proportion
      // to the angle still on the rack, so neither hand bounces at centre.
      if (returning && Math.abs(delta) > 5.25 * dt && Math.abs(this.travel) >= stroke + 1)
        this.travel -= Math.sign(this.travel) * stroke * Math.floor((Math.abs(this.travel) - 1) / stroke)
      const centring = angle * this.travel < 0 || (Math.abs(angle) < .3 &&
        (!returning || Math.abs(this.travel) > Math.abs(angle)))
      const step = centring ? angle - this.travel :
        returning ? delta * Math.abs(this.travel / this.previousAngle) : delta
      const limit = dt * (centring ? 7.3 : 5.25)
      this.travel += Math.max(-limit, Math.min(limit, step))
      const moving = Math.min(1, Math.abs(step) / (dt * .64))
      this.motion = Math.max(moving, this.motion * Math.exp(-dt / .085))
    }
    this.previousAngle = angle
    for (const sleeve of this.arms) sleeve.move(angle, this.travel, this.motion)
  }

  fade(v: number) {
    this.coverage.value = v
    this.root.visible = v > 0
  }

  dispose() {
    this.root.removeFromParent()
    this.sleeves.skeleton.dispose()
    this.materials.forEach(m => m.dispose())
  }
}
