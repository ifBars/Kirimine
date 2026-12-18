/** CPU-only anatomy, placement, replay and animation check. Run with Bun. */
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {Mesh, Ray, Scene, Triangle, Vector3, type ShaderMaterial, type BufferGeometry, type Matrix4} from 'three'
import {Course} from '../../src/sim/course'
import {buildBirds} from '../../src/render/birds'
import {Ground} from '../../src/render/ground'
import {Clearance} from '../../src/render/clearance'
import {Planting} from '../../src/render/trees'
import {portalHeight} from '../../src/render/portal'
import {LightRig,type Surfaces} from '../../src/render/light'
import {makeRails} from '../../src/render/guard'

const course=new Course(),ground=new Ground(course)
const clearance=new Clearance(course),wood=new Planting(ground,clearance,portalHeight)
const scene=new Scene(),light=new LightRig(scene,256)
const first=scene.children.length
const pose=buildBirds(light,course)
const birds=scene.children.slice(first) as Mesh<BufferGeometry,ShaderMaterial>[]
const [one,two,crow,crow2]=birds
assert.equal(birds.length,4)
for(const b of [one,crow]){
  const n=b.geometry.attributes.normal
  const normal=new Vector3()
  for(let i=0;i<n.count;i++)assert.ok(normal.fromBufferAttribute(n,i).length()>.99,'degenerate normal')
}
const points=(bird:typeof crow,world=true)=>{
  const joints=bird.material.uniforms.plumage.value as Matrix4[]
  const {position,part}=bird.geometry.attributes
  // Adjacent spars must share an endpoint at every point in the wingbeat.
  const length=bird.geometry===one.geometry?1.438:1
  for(const s of [-1,1]){
    const start=s<0?4:7
    for(const [j,x,z] of [[start,.172,-.03],[start+1,.312,-.084]]){
      const p=new Vector3(s*x*length,.027,z)
      const q=p.clone().applyMatrix4(joints[j])
      assert.ok(p.applyMatrix4(joints[j+1]).distanceTo(q)<1e-6,'separated wing sections')
    }
  }
  const list:Vector3[]=[]
  for(let i=0;i<position.count;i++){
    const p=new Vector3().fromBufferAttribute(position,i).applyMatrix4(joints[part.getX(i)])
    p.applyQuaternion(bird.quaternion)
    if(world)p.add(bird.position)
    assert.ok(Number.isFinite(p.x+p.y+p.z))
    assert.ok(!world||p.distanceTo(bird.position)<=bird.geometry.boundingSphere!.radius)
    list.push(p)
  }
  return list
}
const proof=process.argv.includes('--proof')
async function dump(bird:typeof crow,name:string){
  if(!proof)return
  const out=new URL('./.qa/',import.meta.url)
  await mkdir(out,{recursive:true})
  const geometry=bird.geometry
  const pos=points(bird,false).map(p=>p.applyAxisAngle(new Vector3(0,1,0),-bird.rotation.y).toArray())
  await writeFile(new URL(name+'.json',out),JSON.stringify({
    pos,indices:Array.from(geometry.index!.array),colors:Array.from(geometry.attributes.color.array),
  }))
}

const bounds=wood.trees.map(t=>{
  const m=t.matrix.elements
  const sx=Math.hypot(m[0],m[1],m[2])
  const crown=wood.crowns[t.kind]
  let hi=crown.slices.length-1
  while(hi>0&&!crown.slices[hi])hi--
  return {x:t.x,z:t.z,r:crown.radius*sx+.55,top:t.y+(hi*.5-1.5)*m[5]+.43}
})
const verify=(bird:typeof crow,buffer:number,y=bird.position.y)=>{
  const {x,z}=bird.position
  assert.ok(y>ground.height(x,z)+buffer,'ground '+bird.name)
  for(const tree of bounds){
    if(y>tree.top+buffer)continue
    assert.ok((x-tree.x)**2+(z-tree.z)**2>(tree.r+buffer)**2,'canopy '+bird.name)
  }
  for(const box of clearance.nearby(x,z)){
    if(box.kind==='road'||y>box.top+buffer||bird.position.y<box.bottom-buffer)continue
    assert.ok((x-box.x)**2+(z-box.z)**2>(box.radius+buffer)**2,box.kind+' '+bird.name)
  }
}

// Sample the rendered W-beam's folded top, so profile and survey changes
// cannot leave the birds floating over a rail that no longer exists.
const railStart=scene.children.length
makeRails(light,course,{} as Surfaces)
const crest:Triangle[]=[]
for(const mesh of scene.children.slice(railStart) as Mesh<BufferGeometry>[]){
  const {position,uv}=mesh.geometry.attributes,index=mesh.geometry.index!
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
    if(uv.getX(a)<864||uv.getX(a)>872||[a,b,c].some(v=>uv.getY(v)<.83))continue
    crest.push(new Triangle().setFromAttributeAndIndices(position,a,b,c))
  }
}
assert.ok(crest.length>0)
const ray=new Ray(new Vector3(),new Vector3(0,-1,0)),hit=new Vector3()
function railContact(b:typeof crow,list:Vector3[]){
  const {part,position}=b.geometry.attributes
  const contacts=[0,0]
  for(let i=0;i<list.length;i++){
    if(part.getX(i)!==3||position.getY(i)>-.165)continue
    ray.origin.copy(list[i])
    ray.origin.y+=.08
    if(!crest.some(t=>ray.intersectTriangle(t.a,t.b,t.c,false,hit)))continue
    const h=list[i].y-hit.y
    assert.ok(h>-.009,'deep claw penetration')
    if(Math.abs(h)<.0025)contacts[Number(position.getX(i)>0)]++
  }
  assert.ok(contacts.every(n=>n>1),'missing contact under a foot')
}
let circles=0,flights=0
for(const [i,b] of [one,two].entries()){
  for(let frame=0;frame<960;frame++){
    pose([1174,2143][i],frame/8)
    assert.ok(b.visible)
    // Sweep the entire height band at every point on the ellipse. The
    // vertical oscillations and the orbit have different periods.
    const floor=[-56,-116][i]
    assert.ok(b.position.y>=floor)
    verify(b,1.9,floor)
    if(frame%12===0)points(b)
    circles++
  }
}
pose(1174,0)
await dump(one,'glide')
pose(850,0)
await dump(crow,'perch')
for(let frame=0;frame<=360;frame++){
  const t=frame/30
  pose(830+22*Math.sin(t*.37)**2,t)
  for(const b of [crow,crow2]){
    assert.ok(b.visible)
    const list=points(b)
    if(frame%15===0)railContact(b,list)
  }
}
for(let frame=0;frame<=1020;frame++){
  const age=frame/120
  const s=Math.min(879,850+age*22)
  pose(s,age)
  if(frame===24)await dump(crow,'launch')
  if(frame===39)await dump(crow,'downstroke')
  if(frame===89)await dump(crow,'flight')
  for(const b of [crow,crow2]){
    if(!b.visible)continue
    verify(b,.78)
    const rail=course.sample(b===crow?866:870)
    const list=points(b)
    for(let i=0;i<list.length;i++){
      const pt=list[i],dx=pt.x-rail.x,dz=pt.z-rail.z
      const d=dx*rail.cos+dz*rail.sin
      const h=pt.y-rail.y-rail.bank*d-rail.grade*(dx*rail.sin-dz*rail.cos)
      if(d< -4.34&&d> -4.49&&b.geometry.attributes.part.getX(i)!==3)
        assert.ok(h>.842,'wing or tail touched the beam at '+age+' s')
      if(d> -4.24&&h<2)throw new Error('wing entered vehicle space at '+age+' s')
    }
    flights++
  }
  if(crow.visible&&crow2.visible)assert.ok(crow.position.distanceTo(crow2.position)>2)
}
assert.ok(flights>1500&&!crow.visible&&!crow2.visible)
pose(850,16)
const before=points(crow)
pose(850,16)
assert.deepEqual(points(crow),before)
pose(924,26)
pose(850,16)
assert.deepEqual(points(crow),before)
// The same constant-speed crossing must produce the same animated poses
// when driving, after a seek, and at different display frame rates.
const compare=(a:Vector3[],b:Vector3[])=>assert.ok(a.every((p,i)=>p.distanceTo(b[i])<1e-6))
let baseline:Vector3[]=[]
for(const hz of [30,60,120]){
  for(let frame=0;frame<=hz;frame++)pose(839+22.22*frame/hz,27+frame/hz)
  assert.ok(crow.visible&&crow2.visible)
  assert.ok(crow.position.y>course.sample(866).y+2)
  assert.ok(crow2.position.y>course.sample(870).y+1.8)
  const state=[...points(crow),...points(crow2)]
  if(baseline.length)compare(baseline,state)
  else baseline=state
}
pose(0,28)
pose(861.22,28)
compare(baseline,[...points(crow),...points(crow2)])
pose(861.22,28)
compare(baseline,[...points(crow),...points(crow2)])
light.setNight(true)
for(const s of [850,1174,2143]){
  pose(s,17)
  assert.ok(birds.every(b=>!b.visible))
}
light.setNight(false)
light.uniforms.uRain.value=1
pose(850,17)
assert.ok(birds.every(b=>!b.visible))
light.uniforms.uRain.value=0
const samples=12000
let high=0,peak=0,mean=0
const start=performance.now()
for(let i=0;i<samples;i++){
  pose(i/samples*course.length,i/70)
  let active=0,count=0
  for(const bird of birds)if(bird.visible){
    active++
    count+=bird.geometry.index!.count/3
  }
  high=Math.max(count,high)
  peak=Math.max(active,peak)
  mean+=active
}
const cost=(performance.now()-start)*1000/samples
assert.ok(peak<=3&&high<=3500,'unexpected geometry budget')
console.log(`${circles} kite and ${flights} crow poses, ${bounds.length} tree bounds. `+
  `Peak ${peak} birds / ${high} triangles, average ${(mean/samples).toFixed(2)} active. `+
  `CPU pose and count ${cost.toFixed(2)} µs/sample.`)
