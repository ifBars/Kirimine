import {
  DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshStandardMaterial, Object3D, RepeatWrapping,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset} from '../../assets'
import type {LightRig} from '../light'
import type {PanelLighting} from '../probe'

const variants = {
  kaido:['KaidoStreet','KaidoCircuit'],
  tsuru:['TsuruStreet','TsuruCircuit'],
} as const

/** Visual suspension stop. The limiting points are the outer sill, swept
 * splitter and rear strakes, measured across both shells and all kits.
 * For a point [x,y,z] its height loss from rotation is bounded by
 * |x roll| + |z pitch| + y (roll² + pitch²)/2. Reserve 2 mm of the
 * 5 mm root lift and ease into the stop over the last 1.5% of travel. */
export function bodyTravelScale(roll:number,pitch:number,heave:number) {
  const r=Math.abs(roll),p=Math.abs(pitch)
  const tilt=1-.5*(r*r+p*p), room=.003+heave
  const sill=(.987*r+.893*p)/(.087*tilt+room)
  const load=pitch<0 ? Math.max(sill,
    (.623*r+2.356*p)/(.0874*tilt+room),
    (.798*r+2.307*p)/(.0874*tilt+room),
    (.893*r+2.248*p)/(.0887*tilt+room),
  ) : Math.max(sill,
    (.26*r+2.15*p)/(.072*tilt+room),
    (.584*r+2.19*p)/(.0768*tilt+room),
    (.945*r+2.155*p)/(.0863*tilt+room),
  )
  if (load<=.985) return 1
  const over=load-.985
  return 1-over*over/(load*(.015+over))
}

function assembly(source:Group,name:string) {
  const node=source.getObjectByName(name)
  if (!node) throw new Error('Missing aero assembly '+name)
  return node
}

// The developed strips in the GLB repeat every 15 mm. In this 2/2 twill
// each tow runs above two cross strands and goes under the next two.
// A single small linear map modulates both colour and resin roughness.
function carbonCloth() {
  const size=64, data=new Uint8Array(size*size*4)
  let sum=0
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=(x+.5)/16, v=(y+.5)/16, a=Math.floor(u), b=Math.floor(v)
    const phase=(a-b+4)%4, warp=phase<2
    const across=warp?u-a:v-b, along=warp?1-phase+v-b:phase-2+u-a
    const crown=Math.pow(Math.sin(Math.PI*across),.34)*Math.sin(Math.PI*.5*along)
    const strand=.94+.06*Math.cos(across*Math.PI*12)
    const shade=Math.round(255*(.43+(warp?.55:.34)*crown*strand))
    const i=(y*size+x)*4
    data[i]=data[i+1]=data[i+2]=shade
    data[i+3]=255
    sum+=shade
  }
  const map=new DataTexture(data,size,size)
  map.wrapS=map.wrapT=RepeatWrapping
  map.magFilter=LinearFilter
  map.minFilter=LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.needsUpdate=true
  // Keep the same overall material values as the distant mip levels blend.
  return {map,gain:255*size*size/sum}
}

let pending:Promise<Group>|undefined
export async function loadAero():Promise<Group> {
  if (!pending) {
    pending=new GLTFLoader().loadAsync(asset('models/aero.glb')).then(({scene})=>{
      for (const family of Object.values(variants)) for(const name of family) assembly(scene,name)
      return scene
    })
    pending.catch(()=>{ pending=undefined })
  }
  return pending
}

/** One rigid lower-body assembly follows the sprung shell. The paint stays
 * shared with its parent car, including its finish, reflections and coverage. */
export class AeroKit {
  private readonly fitted=new Map<number,Object3D>()
  private readonly shaded=new Map<MeshStandardMaterial,MeshStandardMaterial>()
  private readonly reference?:Object3D
  private active?:Object3D
  private cloth?:ReturnType<typeof carbonCloth>

  constructor(private readonly shell:Object3D, private readonly source:Group,
              private readonly model:'kaido'|'tsuru', private readonly light:LightRig,
              private readonly coverage:{value:number}, private readonly panels:PanelLighting,
              private readonly paint:MeshStandardMaterial) {
    this.reference=shell.children.find(o=>o instanceof Mesh && o.material===paint)
  }

  private surface(original:MeshStandardMaterial, cavity:boolean) {
    if (original.name==='Pearl') return this.paint
    let mat=this.shaded.get(original)
    if (!mat) {
      mat=original.clone()
      mat.side=DoubleSide
      mat.forceSinglePass=true
      if (mat.name==='Titanium') {
        const cloth=this.cloth??=carbonCloth()
        mat.map=mat.roughnessMap=cloth.map
        mat.color.multiplyScalar(cloth.gain)
        mat.roughness*=cloth.gain
      }
      this.light.shadeCar(mat,true,this.coverage,cavity,this.panels)
      this.shaded.set(original,mat)
    }
    return mat
  }

  set(kit:number):void {
    let next:Object3D|undefined
    if (kit===1 || kit===2) {
      next=this.fitted.get(kit)
      if (!next) {
        next=assembly(this.source,variants[this.model][kit-1]).clone(true)
        // The editable file lays out the four kits separately for inspection.
        next.position.set(0,0,0)
        next.traverse(o=>{
          if (!(o instanceof Mesh)) return
          o.material=this.surface(o.material,!!o.geometry.getAttribute('_cavity'))
          o.renderOrder=-2
        })
        this.fitted.set(kit,next)
      }
    }
    if (this.active===next) return
    this.active?.removeFromParent()
    this.active=next
    if (next) {
      next.traverse(o=>{
        if (!(o instanceof Mesh)) return
        o.layers.mask=this.reference?.layers.mask ?? this.shell.layers.mask
        if (!o.layers.isEnabled(5)) o.layers.enable(4)
      })
      this.shell.add(next)
    }
  }

  dispose():void {
    this.set(0)
    for (const mat of this.shaded.values()) mat.dispose()
    this.cloth?.map.dispose()
    this.cloth=undefined
    this.shaded.clear()
    this.fitted.clear()
  }
}
