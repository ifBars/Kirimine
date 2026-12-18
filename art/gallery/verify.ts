/**
 * Run with bun art/gallery/verify.ts. Uses real GLTFLoader geometry and
 * the real course. Only image decompression is stubbed in the headless host.
 */
import assert from 'node:assert/strict'
import {Mesh, Raycaster, Scene, Texture, Vector3} from 'three'
import {buildGallery} from '../../src/render/gallery'
import {LightRig, type Surfaces} from '../../src/render/light'
import {Course,pointAt} from '../../src/sim/course'
import {asVec} from '../../src/render/geometry'

const glb=await Bun.file(new URL('../../public/models/gallery.glb',import.meta.url)).bytes()
const url='data:model/gltf-binary;base64,'+Buffer.from(glb).toString('base64')
let images=0
Object.assign(globalThis,{
  self:globalThis,
  window:{__passFiles:{'models/gallery.glb':url}},
  createImageBitmap:async (image:Blob)=>{
    assert.equal(image.type,'image/jpeg')
    assert.ok(image.size>8000)
    images++
    return {}
  },
})
if(!globalThis.ProgressEvent) Object.assign(globalThis,{ProgressEvent: class extends Event {}})
const scene=new Scene()
const course=new Course()
const rig=new LightRig(scene,512)
const update=await buildGallery(rig,course,{concrete:new Texture(),verge:new Texture()} as Surfaces)
const model=scene.getObjectByName('Kirimine rockfall gallery')!
assert.equal(images,2)
assert.equal(rig.lamps.length,6)
assert.ok(model)
scene.updateMatrixWorld()
const meshes:Mesh[]=[]
let lowest=Infinity,nearest=Infinity,longestError=0
let triangles=0,vertices=0
const bounds=[Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity]
model.traverse(node=>{
  if(!(node instanceof Mesh))return
  meshes.push(node)
  assert.ok(node.layers.isEnabled(1))
  const {position,normal,clearance}=node.geometry.attributes
  triangles+=node.geometry.index!.count/3
  vertices+=position.count
  const v=new Vector3()
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i)
    const d=v.x, s=2058-v.z, h=clearance.getX(i)
    const p=course.sample(s)
    assert.ok(Math.abs(p.curvature)<1e-7)
    const expected=asVec(pointAt(p,d,h))
    longestError=Math.max(longestError,v.applyMatrix4(node.matrixWorld).distanceTo(expected))
    assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<.0001)
    if(Math.abs(d)<4.62)lowest=Math.min(lowest,h)
    if(h<4.6)nearest=Math.min(nearest,Math.abs(d))
    bounds[0]=Math.min(bounds[0],d)
    bounds[1]=Math.max(bounds[1],d)
    bounds[2]=Math.min(bounds[2],s)
    bounds[3]=Math.max(bounds[3],s)
    bounds[4]=Math.min(bounds[4],h)
    bounds[5]=Math.max(bounds[5],h)
  }
  // Reject all triangles that could enter the occupied roadway, even ones
  // whose individual vertices sit on opposite sides of the clearance box.
  const idx=node.geometry.index!
  for(let i=0;i<idx.count;i+=3){
    let top=Infinity,x0=Infinity,x1=-Infinity
    for(let j=i;j<i+3;j++){
      const k=idx.getX(j),d=position.getX(k)
      x0=Math.min(x0,d)
      x1=Math.max(x1,d)
      top=Math.min(top,clearance.getX(k))
    }
    assert.ok(top>4.64||x0>4.62||x1< -4.62,JSON.stringify({name:node.name,top,x0,x1,i}))
  }
})
assert.equal(meshes.length,5)
assert.ok(longestError<.0005)
assert.ok(lowest>4.6&&nearest>4.62)
assert.ok(bounds[0]>-6.6&&bounds[1]<6.6)
assert.ok(bounds[2]>2057.6&&bounds[3]<2106.4,JSON.stringify(bounds))
assert.ok(bounds[5]<7.7)
const levels=[-3.64,-.51,3.68]
const ray=new Raycaster()
ray.far=8
let minimumHeadroom=Infinity
let bays=0,open=false
for(let i=0;i<96;i++){
  const s=2058+.5*i+.21
  const p=course.sample(s)
  for(const d of levels){
    ray.set(asVec(pointAt(p,d)),new Vector3(0,1,0))
    const roof=ray.intersectObjects(meshes,false)
    assert.ok(roof.length>0,'uncovered at '+s)
    minimumHeadroom=Math.min(minimumHeadroom,roof[0].distance)
  }
  const eye=asVec(pointAt(p,0,2.65))
  const across=new Vector3(p.cos,0,p.sin)
  ray.set(eye,across)
  assert.ok(ray.intersectObjects(meshes,false).length>0,'hill wall at '+s)
  ray.set(eye,across.negate())
  const nowOpen=ray.intersectObjects(meshes,false).length===0
  if(nowOpen&&!open)bays++
  open=nowOpen
}
assert.equal(bays,12)
assert.ok(minimumHeadroom>4.6)
for(let i=0;i<6;i++){
  const p=course.sample(2062+8*i)
  assert.ok(rig.lamps[i].distanceTo(asVec(pointAt(p,-.51,4.8)))<.001)
  ray.set(rig.lamps[i],new Vector3(0,1,0))
  assert.ok(ray.intersectObjects(meshes,false)[0].distance<.05)
}
update(new Vector3(0,0,0))
assert.equal(model.visible,false)
update(asVec(course.sample(2083)))
assert.equal(model.visible,true)
console.log({vertices,triangles,batches:meshes.length,lamps:rig.lamps.length,bays,
    nearest,lowest,minimumHeadroom,longestError,bounds})
rig.map.dispose()


