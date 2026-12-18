/** bun art/delivery/check.ts
 * CPU-only regression against the shipped geometry and the real summit survey.
 */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {
  Box3, InstancedMesh, LOD, Matrix4, Mesh, PerspectiveCamera, Scene, ShaderLib, Texture, Triangle, Vector3, WebGLCoordinateSystem,
  type MeshStandardMaterial, type WebGLRenderer,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Course} from '../../src/sim/course'
import {Clearance} from '../../src/render/clearance'
import {parkDelivery} from '../../src/render/delivery'
import {Ground,places} from '../../src/render/ground'
import {LightRig,type Surfaces} from '../../src/render/light'
import {portalHeight} from '../../src/render/portal'
import {RoadProbe} from '../../src/render/probe'
import {Planting} from '../../src/render/trees'
import {Understory} from '../../src/render/understory'
import {buildSusuki} from '../../src/render/susuki'

const bytes=async (name:string)=>readFile(new URL('../../public/models/'+name+'.glb',import.meta.url))
const loader=new GLTFLoader()
const truckBytes=await bytes('delivery')
const {scene:source}=await loader.parseAsync(new Uint8Array(truckBytes).buffer,'')
const course=new Course(),ground=new Ground(course),rig=new LightRig(new Scene(),8)
const site=ground.sites.find(a=>a.id==='kiosk'&&a.s===12)!
// Exercise the probe-aware material path in CPU tests. These are real Three
// shader sources, scene objects and render-target descriptors, with no GL
// context or draw. Runtime compilation is checked separately in the game.
let capturing=false
const renderer={
  coordinateSystem:WebGLCoordinateSystem,
  extensions:{has:()=>false},
  getRenderTarget:()=>capturing?{isWebGLCubeRenderTarget:true}:null,
} as unknown as WebGLRenderer
Object.assign(rig,{probe:new RoadProbe(renderer)})
const truck=parkDelivery(rig,ground,source)
assert.equal(truck.parent,rig.scene)
truck.updateMatrixWorld(true)

const right=new Vector3(1,0,0).applyQuaternion(truck.quaternion)
const front=new Vector3(0,0,1).applyQuaternion(truck.quaternion)
assert.ok(front.x>.3&&front.z>.5,'Truck must face both the road and the ascent')
const along=course.sample(site.s)
const clearance=new Clearance(course)
const pad=places.find(a=>a.id===site.id&&a.s===site.s)!
const frame=new Matrix4().makeRotationY(site.angle).setPosition(site.position)
const toSite=frame.clone().invert()
const toBody=truck.matrixWorld.clone().invert()
const box=new Box3(),body=new Box3(),local=new Box3()
const wheel=[0,0,0,0]
const p=new Vector3(),q=new Vector3(),r=new Vector3()
let vertices=0,triangles=0,draws=0,casters=0
const metrics:Record<string,number>={}
function gap(label:string,d:number){
  assert.ok(Number.isFinite(d))
  metrics[label]=Math.min(metrics[label]??Infinity,d)
}

const kinds=new Set<number>()
function checkFinish(m:MeshStandardMaterial) {
  const shader={
    vertexShader:ShaderLib.physical.vertexShader,fragmentShader:ShaderLib.physical.fragmentShader,
    uniforms:{},
  } as Parameters<MeshStandardMaterial['onBeforeCompile']>[0]
  m.onBeforeCompile(shader,renderer)
  assert.ok(shader.vertexShader.includes('vTruck=position*2.'))
  assert.ok(shader.fragmentShader.includes('float truckNoise('))
  assert.ok(shader.fragmentShader.includes('passingLights(vLightWorld'))
  assert.ok(shader.fragmentShader.includes('uDeliveryCapture'))
  assert.equal(shader.uniforms.uWet,rig.uniforms.uWet)
  assert.equal(shader.uniforms.uLocalA,rig.probe.uniforms.uLocalA)
  assert.equal(shader.uniforms.uLocalB,rig.probe.uniforms.uLocalB)
  kinds.add(shader.uniforms.uDeliveryKind.value)
  for(const state of [true,false]){
    capturing=state
    ;(m.onBeforeRender as (r:WebGLRenderer)=>void)(renderer)
    assert.equal(shader.uniforms.uDeliveryCapture.value,+state)
  }
}

source.traverse(o=>{
  if(!(o instanceof Mesh)||o.name==='Underbody contact')return
  assert.ok(o.frustumCulled)
  assert.equal(o.layers.isEnabled(1),!o.material.transparent)
  if(o.layers.isEnabled(1))casters++
  assert.ok(o.material.vertexColors)
  checkFinish(o.material)
  const g=o.geometry,t=g.index!,v=g.attributes.position,n=g.attributes.normal
  assert.ok(v&&n&&g.attributes.color&&t)
  for(let i=0;i<v.count;i++){
    p.fromBufferAttribute(v,i).applyMatrix4(o.matrixWorld)
    box.expandByPoint(p)
    q.copy(p).applyMatrix4(toSite)
    local.expandByPoint(q)
    const d=pad.offset-q.z
    // The sloping ramp ends at 6.16 m and the level pad spans +/- half - 1.
    gap('pad',Math.min(pad.half-1-Math.abs(q.x),d-6.16,pad.depth-.7-d))
    gap('road',d-4.38)
    assert.ok(ground.nearSite(p.x,p.z,0))
    q.copy(p).applyMatrix4(toBody)
    body.expandByPoint(q)
    assert.ok(Math.abs(q.fromBufferAttribute(n,i).length()-1)<.012)
    if(p.y<site.position.y+.0005){
      assert.equal(o.material.name,'Delivery Rubber')
      const x=q.copy(p).sub(truck.position).dot(right)
      const z=q.dot(front)
      assert.ok(Math.abs(Math.abs(x)-.602)<.076)
      assert.ok(Math.abs(z-(z>0?.955:-.977))<.079)
      wheel[(x>0?1:0)+(z>0?2:0)]++
    }
  }
  for(let i=0;i<t.count;i+=3){
    p.fromBufferAttribute(v,t.getX(i))
    q.fromBufferAttribute(v,t.getX(i+1))
    r.fromBufferAttribute(v,t.getX(i+2))
    assert.ok(q.sub(p).cross(r.sub(p)).lengthSq()>1e-20,'Collapsed triangle in '+o.name)
  }
  vertices+=v.count
  triangles+=t.count/3
  draws++
})
assert.deepEqual([...kinds].sort(),[1,2,3,4,5,6])
assert.ok(draws===6&&casters===draws-1)
assert.ok(triangles<50000&&vertices<65536&&truckBytes.byteLength<1_500_000)
assert.equal(wheel.filter(h=>h>0).length,4,'Four independent tyre footprints')
assert.ok(Math.abs(box.min.y-site.position.y)<.0001,'Tyres must sit on the flat apron')
assert.ok(body.max.y<2&&body.min.z< -1.59&&body.max.z>1.59)
for(let x=box.min.x;x<=box.max.x;x+=.08)for(let z=box.min.z;z<=box.max.z;z+=.08)
  gap('terrain below pad',site.position.y-ground.height(x,z))

// Load the actual tea house. Drop only image bindings from an in-memory copy
// so Three can decode all meshes and transforms without any DOM image APIs.
const shops=await bytes('landmarks')
const jsonLength=shops.readUInt32LE(12)
const doc=JSON.parse(shops.toString('utf8',20,20+jsonLength))
doc.materials=doc.materials.map(({name}:{name:string})=>({name}))
delete doc.images
delete doc.textures
const header=Buffer.from(JSON.stringify(doc))
assert.ok(header.length<=jsonLength)
shops.fill(32,20,20+jsonLength)
header.copy(shops,20)
const model=await loader.parseAsync(new Uint8Array(shops).buffer,'')
const shop=model.scene.getObjectByName('Kiosk')!
shop.position.set(0,0,0)
const walls=new Box3().setFromObject(shop,true)
gap('shop',local.min.x-walls.max.x)
for(const v of clearance.nearby(truck.position.x,truck.position.z)){
  if(v.kind==='building'||v.kind==='road')continue
  const dx=Math.max(0,box.min.x-v.x,v.x-box.max.x)
  const dz=Math.max(0,box.min.z-v.z,v.z-box.max.z)
  const dh=Math.max(0,box.min.y-v.top,v.bottom-box.max.y)
  gap(v.kind,Math.hypot(Math.max(0,Math.hypot(dx,dz)-v.radius),dh))
}

// Crown radii include leaves and branch ends in the height band of the cab.
const nursery=new Planting(ground,clearance,portalHeight)
for(const t of nursery.trees){
  const d=Math.hypot(t.x-truck.position.x,t.z-truck.position.z)
  if(d>20)continue
  const size=p.setFromMatrixScale(t.matrix)
  const reach=nursery.crowns[t.kind].inBand((box.min.y-.18-t.y)/size.y,(box.max.y+.18-t.y)/size.y)
  if(reach===0)continue
  const dx=Math.max(0,box.min.x-t.x,t.x-box.max.x)
  const dz=Math.max(0,box.min.z-t.z,t.z-box.max.z)
  gap('trees',Math.hypot(dx,dz)-size.x*reach-.41)
}

// Generate the same branch, grass and rock batches used in the game. Check
// whole triangles against a wind-expanded truck volume, not just their bases.
const scene=new Scene(),field=new LightRig(scene,8),tex=new Texture()
const cover=new Understory(field,ground,{rock:tex,verge:tex,crag:tex} as Surfaces,tex,clearance)
cover.update(truck.position,false)
buildSusuki(field,ground,clearance)(truck.position,'ultra')
const guard=box.clone().expandByScalar(.32)
const tri=new Triangle(),instance=new Matrix4()
let tested=0
for(const o of scene.children){
  if(!(o instanceof Mesh)||!o.visible)continue
  const geom=o.geometry,v=geom.attributes.position,t=geom.index
  geom.computeBoundingSphere()
  for(let j=0;j<(o instanceof InstancedMesh?o.count:1);j++){
    if(o instanceof InstancedMesh)o.getMatrixAt(j,instance)
    else instance.identity()
    const center=geom.boundingSphere!.clone().applyMatrix4(instance)
    if(!center.intersectsBox(guard))continue
    for(let k=0;k<(t?.count??v.count);k+=3){
      tri.a.fromBufferAttribute(v,t?t.getX(k):k).applyMatrix4(instance)
      tri.b.fromBufferAttribute(v,t?t.getX(k+1):k+1).applyMatrix4(instance)
      tri.c.fromBufferAttribute(v,t?t.getX(k+2):k+2).applyMatrix4(instance)
      assert.ok(!guard.intersectsTriangle(tri),'Truck intersects a bush, grass or boulder')
      tested++
    }
  }
}
assert.ok(tested>0)
const distance=truck.children[0]
assert.ok(distance instanceof LOD)
const camera=new PerspectiveCamera()
for(const [range,visible] of [[10,true],[225,false],[118,true]] as const){
  camera.position.copy(truck.position).addScaledVector(front,range)
  camera.updateMatrixWorld()
  distance.update(camera)
  assert.equal(source.visible,visible)
}
const projected=ground.project(truck.position.x,truck.position.z)!
assert.ok(projected.p.s>along.s&&projected.across<0)
const rounded=(v:number)=>+v.toFixed(3)
console.log({vertices,triangles,draws,casters,kilobytes:Math.round(truckBytes.length/1000),wheel,
  station:rounded(projected.p.s),offset:rounded(projected.across),bounds:body.getSize(p).toArray().map(rounded),
  clearance:Object.fromEntries(Object.entries(metrics).map(([k,d])=>[k,rounded(d)])),understoryTriangles:tested})
for(const name of ['pad','road','terrain below pad','shop','fixture','wire','trees']){
  assert.ok(metrics[name]>.10,name+' clearance '+metrics[name])
}
