import {
  BufferGeometry, DoubleSide, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset} from '../../assets'
import {rimColours} from '../../garage'
import type {LightRig} from '../light'
import type {PanelLighting} from '../probe'

export {rims as wheelNames} from '../../garage'
const models = ['Spin_Kiri', 'Spin_Kumo', 'Spin_Shiro', 'Spin_Raika'] as const

let pending:Promise<Group> | undefined

export async function loadWheels():Promise<Group> {
  if (!pending) {
    pending = new GLTFLoader().loadAsync(asset('models/wheels.glb')).then(g => {
      for (const name of models) find(g.scene, name)
      return g.scene
    })
    pending.catch(() => { pending = undefined })
  }
  return pending
}

function find(root:Object3D, name:string) {
  const part = root.getObjectByName(name)
  if (!part) throw new Error('Missing wheel part ' + name)
  return part
}

type Finish = {color:number, metal:number, rough:number, coat:number}
const finishes:Finish[] = [
  {metal:.79, rough:.255, coat:.39},
  {metal:.67, rough:.32, coat:.27},
  {metal:.74, rough:.29, coat:.33},
  {metal:.19, rough:.32, coat:.45},
].map((f,i) => ({...f, color:rimColours[i+1].value}))

type Painted = {mat:MeshStandardMaterial, original:Finish}
type Stock = {
  mesh:Mesh<BufferGeometry,MeshStandardMaterial>
  full:BufferGeometry
  visible:boolean
  material:MeshStandardMaterial
  tinted?:MeshStandardMaterial
}
type Axle = {spin:Object3D, tyre:Mesh}
const brakeParts = new Set(['Steel', 'Aluminium', 'Titanium', 'Shutline'])

// The factory GLBs batch by pivot and material. The Kaido's cut tracks share
// aluminium with its barrel, and the Tsuru's brushed disc shares steel with
// its barrel. Select entire triangles in local spindle space so their original
// normals, cavity bake, front faces and rolling texture stay exactly aligned.
function retainFactory(full:BufferGeometry, material:string) {
  if (material === 'Tyre') return full
  const index = full.index?.array
  const p = full.getAttribute('position')
  const count = index?.length ?? p.count
  const brake = brakeParts.has(material)
  const keep:number[] = []
  for (let i=0; i<count; i+=3) {
    let disc = brake, tread = true
    for (let n=i; n<i+3; n++) {
      const v = index ? index[n] : n
      const r2 = p.getY(v)**2 + p.getZ(v)**2
      if (p.getX(v) > .0455 || r2 > .171**2) disc = false
      if (r2 < .231**2) tread = false
    }
    if (disc || tread) {
      if (index) keep.push(index[i],index[i+1],index[i+2])
      else keep.push(i,i+1,i+2)
    }
  }
  if (keep.length === count) return full
  if (!keep.length) return null
  // Only two or three mixed batches per corner need a private copy. Disposing
  // an indexed view with shared attributes would invalidate the GPU buffers
  // still used by another car or by a later swap back to its factory rims.
  return full.clone().setIndex(keep)
}

/** Replacement rims use the existing local +X axle, steering, camber and wheel speed. */
export class WheelSet {
  private readonly axles:Axle[] = []
  private readonly stock:Stock[] = []
  private readonly filtered = new Map<BufferGeometry,BufferGeometry|null>()
  private readonly styles = new Map<number,Object3D[]>()
  private readonly shaded = new Map<MeshStandardMaterial,MeshStandardMaterial>()
  private readonly painted:Painted[] = []
  private current = 0
  private finish = 0

  constructor(carCopy:Group, private readonly sources:Group, private readonly light:LightRig,
              private readonly coverage:{value:number},private readonly panels?:PanelLighting) {
    for (const corner of ['FL','FR','RL','RR']) {
      const spin = find(carCopy, 'Spin_'+corner)
      const tyre = find(spin, spin.name+'_Tyre')
      if (!(tyre instanceof Mesh)) throw new Error('Missing tyre mesh ' + corner)
      this.axles.push({spin, tyre})
      for (const mesh of spin.children) {
        if (!(mesh instanceof Mesh) || mesh === tyre) continue
        this.stock.push({mesh, full:mesh.geometry, material:mesh.material, visible:mesh.visible})
      }
    }
  }

  private material(original:MeshStandardMaterial, geometry:BufferGeometry) {
    let mat = this.shaded.get(original)
    if (mat) return mat
    mat = original.clone()
    // The native file has a distinct base lacquer for each design. Give the
    // clone the reflective-metal shader while preserving polished lips and nuts.
    if (mat.name === 'Forged' || mat.name.endsWith('Face')) {
      mat.name = 'Forged'
      this.painted.push({mat, original:{
        color:mat.color.getHex(), metal:mat.metalness, rough:mat.roughness,
        coat:mat instanceof MeshPhysicalMaterial ? mat.clearcoat : 0,
      }})
    }
    mat.side = DoubleSide
    mat.forceSinglePass = true
    this.light.shadeCar(mat, true, this.coverage, !!geometry.getAttribute('_cavity'),this.panels)
    this.shaded.set(original,mat)
    return mat
  }

  private install(style:number) {
    let group = this.styles.get(style)
    if (!group) {
      const model = find(this.sources,models[style-1])
      group = this.axles.map(() => {
        const instance = model.clone(true)
        // Native editing layout separates the four rims on the bench.
        instance.position.set(0,0,0)
        instance.traverse(m => {
          if (m instanceof Mesh) m.material = this.material(m.material,m.geometry)
        })
        return instance
      })
      this.styles.set(style,group)
    }
    for (const [i, {spin,tyre}] of this.axles.entries()) {
      const wheel = group[i]
      wheel.traverse(mesh => {
        if (!(mesh instanceof Mesh)) return
        mesh.layers.mask = tyre.layers.mask
        if (!mesh.layers.isEnabled(5)) mesh.layers.enable(4)
      })
      spin.add(wheel)
    }
  }

  private useFactory(factory:boolean) {
    for (const {mesh,full,material,visible} of this.stock) {
      if (!factory && !this.filtered.has(full)) this.filtered.set(full,retainFactory(full,material.name))
      const selected = factory ? full : this.filtered.get(full)
      mesh.visible = visible && !!selected
      mesh.geometry = selected ?? full
      mesh.material = material
    }
  }

  set(index:number, finish:number):void {
    const choice = Number.isInteger(index) && index>0 && index<=models.length ? index : 0
    const tint = Number.isInteger(finish) && finish>0 && finish<=finishes.length ? finish : 0
    if (choice === this.current && tint === this.finish) return
    if (this.current !== choice) {
      for (const rim of this.styles.get(this.current) ?? []) rim.removeFromParent()
      if (!choice || !this.current) this.useFactory(!choice)
      if (choice) this.install(choice)
    }
    if (!choice) {
      for (const part of this.stock) {
        if (part.material.name !== 'Forged') continue
        if (tint) part.tinted ??= this.material(part.material,part.full)
        part.mesh.material = tint ? part.tinted! : part.material
      }
    }
    for (const {mat,original} of this.painted) {
      const f = finishes[tint-1] ?? original
      mat.color.setHex(f.color)
      mat.metalness = f.metal
      mat.roughness = f.rough
      if (mat instanceof MeshPhysicalMaterial) mat.clearcoat = f.coat
    }
    this.current = choice
    this.finish = tint
  }

  dispose():void {
    this.set(0,0)
    for (const [full,part] of this.filtered) if (part && part !== full) part.dispose()
    for (const mat of this.shaded.values()) mat.dispose()
    this.filtered.clear()
    this.shaded.clear()
    this.painted.length=0
    this.styles.clear()
    this.stock.length=0
    this.axles.length=0
  }
}
