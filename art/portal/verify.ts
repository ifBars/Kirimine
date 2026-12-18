/** Run with bun art/portal/verify.ts. Ray-test the actual exported model and
 * terrain against the loaded course. Only JPEG decoding needs a test double. */
import assert from 'node:assert/strict'
import {Mesh, Raycaster, Scene, Texture, Vector3} from 'three'
import {Course,pointAt} from '../../src/sim/course'
import {buildPortal,portalHeight} from '../../src/render/portal'
import {LightRig,type Surfaces} from '../../src/render/light'
import {asVec} from '../../src/render/geometry'
const raw=await Bun.file(new URL('../../public/models/portal.glb',import.meta.url)).bytes()
const model='data:model/gltf-binary;base64,'+Buffer.from(raw).toString('base64')
let images=0
Object.assign(globalThis,{
  self:globalThis,window:{__passFiles:{'models/portal.glb':model}},
  createImageBitmap:async (blob:Blob)=>{
    assert.equal(blob.type,'image/jpeg')
    assert.ok(blob.size>6000)
    images++
    return {}
  },
})
if(!globalThis.ProgressEvent)Object.assign(globalThis,{ProgressEvent:class extends Event{}})
const scene=new Scene()
const rig=new LightRig(scene,512)
rig.mask.uniforms.atlas.value=new Texture()
const maps={road:new Texture(),concrete:new Texture(),litter:new Texture(),rock:new Texture(),verge:new Texture()}
const course=new Course(),station=course.length+42,origin=course.sample(station)
const update=await buildPortal(rig,course,maps as Surfaces)
const group=scene.getObjectByName('Yamaba • tunnel approach')!
assert.ok(group)
assert.equal(images,3)
scene.updateMatrixWorld()
const colliders:Mesh[]=[]
const rock:Mesh[]=[]
let fitError=0,vertices=0,triangles=0,newTriangles=0
group.traverse(object=>{
  if(!(object instanceof Mesh))return
  const mesh=object as Mesh
  const {position,normal,level}=mesh.geometry.attributes
  if(!level){
    if(!object.layers.isEnabled(2))rock.push(mesh)
    newTriangles+=mesh.geometry.index!.count/3
  }else{
    colliders.push(mesh)
    triangles+=mesh.geometry.index!.count/3
    vertices+=position.count
  }
  const p=new Vector3()
  for(let i=0;i<position.count;i++){
    assert.ok([position.getX(i),position.getY(i),position.getZ(i)].every(Number.isFinite))
    const normalLength=p.fromBufferAttribute(normal,i).length()
    assert.ok(Math.abs(normalLength-1)<.001,'invalid normal at '+mesh.name+' '+i)
    if(!level)continue
    p.fromBufferAttribute(position,i)
    const expected=asVec(pointAt(course.sample(station-p.z),p.x,level.getX(i)))
    fitError=Math.max(fitError,p.applyMatrix4(mesh.matrixWorld).distanceTo(expected))
  }
})
assert.ok(fitError<.0001)
assert.equal(colliders.length,7)
assert.equal(rock.length,1)
const ray=new Raycaster()
const up=new Vector3(0,1,0)
const axis=new Vector3(origin.sin,0,-origin.cos)
const pt=(x:number,q:number,y:number)=>asVec(pointAt(course.sample(station+q),x,y))
let lowest=Infinity,cover=0
for(let i=0;i<89;i++){
  const q=.27+.5*i
  for (const x of [-4.34,-3.11,-1.86,0,1.86,3.11,4.34]){
    ray.set(pt(x,q,.053),up)
    const roof=ray.intersectObjects(colliders,false)
    const ridge=ray.intersectObjects(rock,false)
    assert.ok(roof.length, 'open lining at '+x+', '+q)
    if(q>1.24){
      assert.ok(ridge.length,'missing soil at '+x+', '+q)
      assert.ok(ridge[0].distance>roof[0].distance,'terrain intrudes at '+x+', '+q)
      cover++
    }
    lowest=Math.min(lowest,roof[0].distance+.053)
    assert.ok(lowest>4.65)
    ray.set(pt(x,q,.351),up.clone().negate())
    assert.ok(ray.intersectObjects(colliders,false)[0]?.object.name==='Tunnel_Asphalt')
  }
}
for(const d of [-2.31,-1.88,0,1.88,2.31]){
  for(const delta of [.83,1.46,2.82,3.97]){
    ray.set(pt(d,-42,delta),pt(d,44.864,delta).sub(pt(d,-42,delta)).normalize())
    const end=ray.intersectObjects([...colliders,...rock],false)[0]
    assert.equal(end?.object.name,'Tunnel_Terminus','visible runout edge')
  }
}
for(const x of [-8,-5.3,-1.78,0,4.2,8]){
  for(const depth of [7,19,31]){
    const h=portalHeight(x,depth)
    ray.set(pt(x,depth,h+3),up.clone().negate())
    const ground=ray.intersectObjects(rock,false)
    assert.ok(ground[0]?.distance<3.59,'unsupported planting point')
  }
}
update(new Vector3(0,0,0))
assert.ok(!group.visible)
update(pt(-1.8,-42,1.59))
assert.ok(group.visible)
console.log({vertices,triangles,newTriangles,fitError,lowest,cover})
rig.map.dispose()
