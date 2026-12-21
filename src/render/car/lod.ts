import {BufferAttribute,BufferGeometry,Mesh,type Object3D} from 'three'
import {MeshoptSimplifier} from 'meshoptimizer/simplifier'

// Throttled iPhone runs cost about 27 ms per million triangles, independent of
// resolution, and the player car was 214k of the ~750k drawn in chase view.
// In the compact (Mobile/Lite chase) view the car covers a small part of the
// screen, so a simplified index buffer over the same vertices is visually
// equivalent. Attributes stay shared, so lamp, livery and wiper updates still
// apply, and seams between material meshes stay locked to avoid cracks.
const MIN_TRIANGLES=1500
const RATIO=.3
// Relative to each mesh's extent: about 1 cm on the 4.3 m body shell.
const ERROR=.0015
// Painted panels show creases if normals drift, so normals weigh in heavily.
const NORMAL_WEIGHT=1.5

type Entry={mesh:Mesh;full:BufferGeometry;lod?:BufferGeometry}

export class CarLod{
  private readonly entries:Entry[]=[]
  private state:'idle'|'building'|'ready'='idle'
  private active=false
  constructor(root:Object3D){
    root.traverse(o=>{
      if(!(o instanceof Mesh))return
      const index=o.geometry.index
      if(index&&index.count/3>=MIN_TRIANGLES)this.entries.push({mesh:o,full:o.geometry})
    })
  }
  /** Build the simplified set ahead of time, e.g. during loading on touch devices. */
  prepare(){
    if(this.state!=='idle')return
    this.state='building'
    void this.build().then(()=>{this.state='ready'},()=>{this.state='idle';this.entries.length=0})
  }
  /** Switch between full and simplified meshes; builds the simplified set on first use. */
  use(compact:boolean){
    if(compact)this.prepare()
    const want=compact&&this.state==='ready'
    if(want===this.active)return
    this.active=want
    for(const e of this.entries)if(e.lod)e.mesh.geometry=want?e.lod:e.full
  }
  private async build(){
    const simplifier=MeshoptSimplifier
    await simplifier.ready
    for(const e of this.entries){
      e.lod=simplify(simplifier,e.full)
      // Yield between parts so loading or the first chase frames don't hitch.
      await new Promise(r=>setTimeout(r,0))
    }
  }
}

type Simplifier=typeof MeshoptSimplifier
function simplify(simplifier:Simplifier,full:BufferGeometry):BufferGeometry|undefined{
  const index=full.index!,position=full.getAttribute('position')
  const positions=new Float32Array(position.count*3)
  for(let i=0;i<position.count;i++){
    positions[i*3]=position.getX(i)
    positions[i*3+1]=position.getY(i)
    positions[i*3+2]=position.getZ(i)
  }
  const source=new Uint32Array(index.count)
  for(let i=0;i<index.count;i++)source[i]=index.getX(i)
  const target=Math.max(3,Math.floor(index.count*RATIO/3)*3)
  const normal=full.getAttribute('normal')
  let result:Uint32Array
  if(normal){
    const normals=new Float32Array(normal.count*3)
    for(let i=0;i<normal.count;i++){
      normals[i*3]=normal.getX(i)
      normals[i*3+1]=normal.getY(i)
      normals[i*3+2]=normal.getZ(i)
    }
    const w=NORMAL_WEIGHT
    ;[result]=simplifier.simplifyWithAttributes(source,positions,3,normals,3,[w,w,w],null,target,ERROR,['LockBorder'])
  }else [result]=simplifier.simplify(source,positions,3,target,ERROR,['LockBorder'])
  // Skip parts the simplifier cannot meaningfully reduce.
  if(result.length>index.count*.85)return undefined
  const lod=new BufferGeometry()
  for(const [name,attribute] of Object.entries(full.attributes))lod.setAttribute(name,attribute)
  Object.assign(lod.morphAttributes,full.morphAttributes)
  lod.morphTargetsRelative=full.morphTargetsRelative
  const array=position.count<65536?Uint16Array.from(result):result
  lod.setIndex(new BufferAttribute(array,1))
  lod.boundingBox=full.boundingBox
  lod.boundingSphere=full.boundingSphere
  lod.userData=full.userData
  return lod
}
