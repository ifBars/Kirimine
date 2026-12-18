/** CPU regression for the authored Tsuru shaft and the CarView pose path.
 * Run with "bun art/popup/check.ts". Add --proof to export the fitted
 * reveal and hinge placement for Blender rig.py. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {Group,Matrix4,Mesh,MeshStandardMaterial,Object3D,Scene,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {CarDepth} from '../../src/render/car/depth'
import {CarView} from '../../src/render/car/model'
import {Popups} from '../../src/render/car/popup'
import {Course} from '../../src/sim/course'
import type {LightRig} from '../../src/render/light'
import type {Weather} from '../../src/render/weather'

const loader=new GLTFLoader()
const track=new Course()
const pose={s:100,lateral:-1.6,yaw:0,steer:0}
async function load(id:string) {
  const data=await readFile(new URL('../../public/models/'+id+'.glb',import.meta.url))
  return (await loader.parseAsync(new Uint8Array(data).buffer,'')).scene
}
function mesh(root:Object3D,name:string):Mesh {
  const ob=root.getObjectByName(name)
  assert.ok(ob instanceof Mesh,'Missing '+name)
  return ob
}
function near(x:number,y:number) { assert.ok(Math.abs(x-y)<1e-7,x+' versus '+y) }
const source=await load('tsuru')
const body=source.getObjectByName('Body')!
const sample=body.clone(true)
const shaft=new Popups(sample)
const arm=sample.getObjectByName('HeadlampShaft')!,carrier=sample.getObjectByName('HeadlampCarrier')!
const rim=mesh(sample,'PodReveal')
assert.equal(carrier.children.length,10)
assert.equal(carrier.parent,arm)
assert.equal(arm.parent,sample)
for(const trim of [rim,mesh(sample,'PodReturn')]){
  const {index,attributes:{position,normal}}=trim.geometry
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  assert.ok(index && normal.array.every(Number.isFinite))
  for(let i=0;i<index.count;i+=3){
    a.fromBufferAttribute(position,index.getX(i))
    b.fromBufferAttribute(position,index.getX(i+1))
    c.fromBufferAttribute(position,index.getX(i+2))
    assert.ok(b.sub(a).cross(c.sub(a)).y>1e-9,'Reversed or collapsed bonnet return')
  }
}

// After a split the triangle stream must be identical, including the
// projectors' model coordinates, normals and original AO at full lift.
shaft.update(0,true)
sample.updateMatrixWorld(true)
assert.equal(shaft.lift,1)
assert.ok(carrier.matrixWorld.equals(new Matrix4()))
let total=0
for(const m of carrier.children) {
  assert.ok(m instanceof Mesh)
  const tag=m.name.replace('Popups_','Body_')
  const original=mesh(body,tag)
  const rest=mesh(sample,tag)
  const {geometry:g}=original, a=rest.geometry, b=m.geometry
  assert.ok(g.index && a.index && b.index)
  assert.equal(a.index.count+b.index.count,g.index.count)
  assert.equal(m.material,original.material)
  assert.equal(rest.material,original.material)
  assert.notEqual(g,a)
  total+=b.index.count/3
  const center=new Vector3()
  for(let i=0;i<b.attributes.position.count;i++) {
    center.fromBufferAttribute(b.attributes.position,i)
    assert.ok(center.z< -1.5 && center.y>.52 && Math.abs(center.x)>.33 && Math.abs(center.x)<.727)
  }
  // Matching the full index order catches stray stationary faces or
  // changes to the Blender primitive order without depending on mesh names.
  let start=-1
  for(let k=0;k<g.index.count;k+=3) {
    const v=g.index.getX(k),w=b.index.getX(0)
    if(['getX','getY','getZ'].every(fn=>{
      const get=fn as 'getX'|'getY'|'getZ'
      return g.attributes.position[get](v)===b.attributes.position[get](w)
    })) { start=k; break }
  }
  assert.ok(start>=0,m.name)
  for(const [name,attr] of Object.entries(g.attributes)) for(let k=0;k<g.index.count;k++) {
    const mid=k>=start && k<start+b.index.count
    const piece=mid?b:a
    const point=piece.index!.getX(k-(mid?start:k>=start?b.index.count:0))
    for(let j=0;j<attr.itemSize;j++) {
      const newValue=piece.attributes[name].array[point*attr.itemSize+j]
      const oldValue=attr.array[g.index.getX(k)*attr.itemSize+j]
      if(newValue!==oldValue)assert.fail(tag+' altered '+name+' at '+k)
    }
  }
}
assert.equal(total,5212)
const bonnet=mesh(sample,'Body_Pearl').geometry
const ao=bonnet.getAttribute('_cavity')
const openAO=ao.array.slice()
const originalAO=mesh(body,'Body_Pearl').geometry.getAttribute('_cavity')
const baseline=originalAO.array.slice()
shaft.update(1,false)
assert.equal(shaft.lift,0)
assert.ok(!arm.visible && rim.visible)
assert.notDeepEqual(openAO,ao.array)
assert.deepEqual(originalAO.array,baseline)
const closed=arm.rotation.x
const closedAO=ao.array.slice()
for(const dt of [0,NaN,Infinity,-.4]) shaft.update(dt,true)
assert.equal(shaft.lift,0)
const depth=new CarDepth(),solid=new MeshStandardMaterial()
depth.set(sample,solid,0,0)
depth.assign(sample,true)
const shadow=mesh(sample,'Shadow of HeadlampCarrier')
assert.ok(shadow.layers.isEnabled(4) && shadow.parent===carrier && !arm.visible)
if(process.argv.includes('--proof')) {
  // Sample the real motor, including the short final pull on the rear seal.
  const frames=[]
  for(let i=0;i<=60;i++) {
    if(i) shaft.update(.61/60,true)
    frames.push({angle:arm.rotation.x,height:arm.position.y,shaft:arm.visible,rim:rim.visible})
  }
  shaft.update(1,false)
  const bead=mesh(sample,'PodReturn').geometry
  const directory=new URL('../../.qa/popup/',import.meta.url)
  await mkdir(directory,{recursive:true})
  await writeFile(new URL('motion.json',directory),JSON.stringify({
    axis:carrier.position.clone().negate().toArray(),frames,seconds:.61,
    lipXYZ:[...bead.getAttribute('position').array],lipIndex:[...bead.index!.array],
    xyz:[...rim.geometry.getAttribute('position').array],index:[...rim.geometry.index!.array],
  }))
}
let last=0
for(let i=0;i<61;i++) {
  shaft.update(.01,true)
  assert.ok(shaft.lift>=last)
  last=shaft.lift
}
near(shaft.lift,1)
assert.ok(arm.visible && !rim.visible)
assert.deepEqual(openAO,ao.array)
shaft.update(.27,false)
near(shaft.lift,.5)
near(arm.rotation.x,closed/2)
sample.updateMatrixWorld(true)
assert.ok(shadow.matrixWorld.equals(carrier.matrixWorld))
assert.ok(!shadow.matrixWorld.equals(new Matrix4()))
shaft.update(.305,true)
near(shaft.lift,1)
for(let i=0;i<54;i++)shaft.update(.01,false)
assert.equal(shaft.lift,0)
assert.ok(!arm.visible && rim.visible)
assert.deepEqual(closedAO,ao.array)
assert.deepEqual(originalAO.array,baseline)
depth.clear()
solid.dispose()
shaft.dispose()
assert.ok(!sample.getObjectByName('HeadlampShaft') && !sample.getObjectByName('PodReveal'))

// Ghost CarView avoids any DOM, web renderer or audio setup. Substitute
// material probes to check the same head, tail and brake path as the player.
function vehicle(model:'tsuru'|'kaido',stock:Group,weather:Weather='clear') {
  const light={scene:new Scene(),night:false,weather,probe:{uniforms:{
    uLocalA:{},uLocalB:{},uSourceA:{},uSourceB:{},
  }}}
  const car=new CarView(stock,light as unknown as LightRig,true,undefined,model)
  const head=new MeshStandardMaterial(),tail=new MeshStandardMaterial()
  car.mats.set('Head',head)
  car.mats.set('Tail',tail)
  return {car,light,head,tail}
}
const {car,light,head,tail}=vehicle('tsuru',source,'rain')
car.pose(track,pose,0)
assert.equal(car.lampLift,1)
assert.equal(head.emissiveIntensity,10)
near(tail.emissiveIntensity,2.6)
assert.ok(mesh(car.shell,'Popups_Pearl').visible)
assert.ok(!mesh(car.shell,'Popups_Head').visible)
assert.ok(!mesh(car.shell,'PodReveal').visible)
light.weather='clear'
car.pose(track,pose,.27)
near(car.lampLift,.5)
car.pose(track,pose,0)
near(car.lampLift,.5)
car.settleLamps(100)
assert.equal(car.lampLift,0)
assert.ok(!mesh(car.shell,'PodReveal').visible)
near(head.emissiveIntensity,.43)
near(tail.emissiveIntensity,1.3)
for(const [weather,on] of [['fog',true],['rain',true],['shower',false],['clear',false]] as const) {
  light.weather=weather
  car.settleLamps(100)
  assert.equal(car.lampLift,Number(on))
  near(head.emissiveIntensity,on?10:.43)
}
for(const [s,on] of [[2021.99,false],[2022,true],[2058,true],[2151,true],[2151.01,false]] as const) {
  car.pose(track,{...pose,s},1,undefined,.5)
  assert.equal(car.lampLift,Number(on))
  near(tail.emissiveIntensity,(on?2.6:1.3)+2.8)
}
light.night=true
car.settleLamps(100)
near(tail.emissiveIntensity,5.4)
assert.equal(car.lampLift,1)
const second=vehicle('tsuru',source)
second.car.pose(track,pose,0)
assert.equal(second.car.lampLift,0)
assert.equal(car.lampLift,1)
second.light.night=true
second.car.pose(track,pose,.305)
near(second.car.lampLift,.5)
car.dispose()
second.car.pose(track,pose,.31)
near(second.car.lampLift,1)
second.car.dispose()
const fixed=vehicle('kaido',await load('kaido'))
fixed.car.pose(track,pose,0)
assert.equal(fixed.car.lampLift,1)
near(fixed.head.emissiveIntensity,.43)
fixed.car.settleLamps(2058)
near(fixed.head.emissiveIntensity,10)
fixed.car.dispose()
assert.deepEqual(originalAO.array,baseline)
console.log('Tsuru split preserved all 5,212 triangles. Motor, weather, gallery, brake, ghost and frozen refresh OK')
