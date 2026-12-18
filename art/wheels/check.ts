/** Standalone CPU check of both GLB spindles, all upgrades and paint switching.
 * Run from the game root with bun art/wheels/check.ts. */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {
  BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Raycaster, Vector3,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {rims, rimColours} from '../../src/garage'
import {WheelSet, wheelNames} from '../../src/render/car/wheels'
import type {LightRig} from '../../src/render/light'

const loader = new GLTFLoader()
const corners = ['FL','FR','RL','RR']
const identity = new Matrix4()
const names = ['Spin_Kiri','Spin_Kumo','Spin_Shiro','Spin_Raika']
type Solid = Mesh<BufferGeometry, MeshStandardMaterial>

async function load(name:string) {
  const bytes = await readFile(new URL('../../public/models/' + name + '.glb',import.meta.url))
  return (await loader.parseAsync(new Uint8Array(bytes).buffer,'')).scene
}
function part(parent:Object3D, name:string) {
  const result = parent.getObjectByName(name)
  assert.ok(result, 'Missing object ' + name)
  return result
}
function solids(root:Object3D) {
  return root.children.filter((m): m is Solid => m instanceof Mesh && m.visible)
}
function count(mesh:Solid) {
  return mesh.geometry.index!.count/3
}
function snapshot(root:Object3D) {
  const record = new Map<Solid,{shape:BufferGeometry,mat:MeshStandardMaterial,colour:number}>()
  root.traverse(m => {
    if (m instanceof Mesh) record.set(m, {shape:m.geometry, mat:m.material, colour:m.material.color.getHex()})
  })
  return () => {
    for (const [mesh,old] of record) {
      assert.equal(mesh.geometry,old.shape,mesh.name)
      assert.equal(mesh.material,old.mat,mesh.name)
      assert.equal(mesh.material.color.getHex(),old.colour,mesh.name)
      assert.ok(mesh.visible)
    }
  }
}

// A triangle's projection on the YZ plane sweeps a closed annulus. Bound the
// tight inner radius using all three edge projections, including cases where
// the nearest point lies in an edge interior or at the axle itself.
function radius(p:Vector3) { return Math.hypot(p.y,p.z) }
function cross(a:Vector3,b:Vector3) { return a.y*b.z-a.z*b.y }
function edge(a:Vector3,b:Vector3) {
  const y=b.y-a.y, z=b.z-a.z
  const t = Math.min(1,Math.max(0, -(a.y*y + a.z*z)/(y*y+z*z || 1)))
  return Math.hypot(a.y+t*y, a.z+t*z)
}
function inner(a:Vector3,b:Vector3,c:Vector3) {
  const u=cross(a,b), v=cross(b,c), w=cross(c,a)
  if ((u>0 && v>0 && w>0) || (u<0 && v<0 && w<0)) return 0
  return Math.min(edge(a,b),edge(b,c),edge(c,a))
}
function sweep(mesh:Solid) {
  mesh.updateMatrix()
  assert.ok(mesh.matrix.equals(identity), 'Unexpected local offset on '+mesh.name)
  const {index,attributes:{position}}=mesh.geometry
  assert.ok(index && index.count%3 === 0)
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  const rings=[]
  for(let n=0;n<index.count;n+=3) {
    a.fromBufferAttribute(position,index.getX(n))
    b.fromBufferAttribute(position,index.getX(n+1))
    c.fromBufferAttribute(position,index.getX(n+2))
    rings.push({
      start:Math.min(a.x,b.x,c.x), end:Math.max(a.x,b.x,c.x),
      low:inner(a,b,c), high:Math.max(radius(a),radius(b),radius(c)),
    })
  }
  return rings
}

const bank = await load('wheels')
const originalBank = snapshot(bank)
assert.equal(wheelNames,rims)
assert.equal(names.length,rims.length-1)
assert.equal(bank.children.length,names.length)
const designs = names.map(name=>{
  const spin = part(bank,name)
  const items = solids(spin)
  assert.ok(items.length<=7)
  const triangles=items.reduce((n,m)=>n+count(m),0)
  const rings=items.flatMap(sweep)
  const maxRadius=Math.max(...rings.map(r=>r.high))
  const width=Math.max(...rings.map(r=>r.end))-Math.min(...rings.map(r=>r.start))
  assert.ok(Math.abs(maxRadius-.227)<.0001)
  assert.ok(width<.229)
  assert.ok(triangles<=9000)
  // The pad touches the bell at +43 mm. Nothing outside the pad radius
  // can enter the disc or its turned tracks and drillings.
  for (const t of rings) {
    if (t.low>.171) continue
    assert.ok(t.start>=(t.high<.075 ? .04299 : .0455),name+' intersects brake rotor')
  }
  for(const m of items) {
    const {position,normal,_cavity}=m.geometry.attributes
    assert.ok(_cavity.normalized && _cavity.itemSize===4 && _cavity.count===position.count,m.name)
    assert.ok(normal.count===position.count)
    for(const attr of [normal,position]) assert.ok(attr.array.every(Number.isFinite))
  }
  const face=items.find(m=>m.material.name.endsWith('Face'))!
  console.log(name,triangles,'triangles,',items.length,'batches,', (width*1000).toFixed(1),'mm overall')
  return {spin,items,face,rings}
})

// Exact authored counts of the stock triangles that should still be visible.
// Test by material so a missing tyre stencil or disc track cannot be masked
// by a residual fragment of the factory wheel.
const expected = {
  kaido:{Tyre:5376, Steel:188, Aluminium:672, Shutline:880},
  tsuru:{Tyre:4496, Aluminium:672, Steel:156, Titanium:124, Shutline:1004, Satin:324, Rubber:36},
}

function inspect(car:Group,id:keyof typeof expected) {
  const coverage = {value:.7}
  const shaded = new Set<MeshStandardMaterial>()
  let disposed = 0
  const light = {shadeCar:(m:MeshStandardMaterial, vehicle:boolean, fade:object, ao:boolean) => {
    assert.equal(vehicle,true)
    assert.equal(fade,coverage)
    assert.equal(ao,true)
    assert.ok(!shaded.has(m))
    shaded.add(m)
    m.addEventListener('dispose',()=>disposed++)
    return m
  }} as unknown as LightRig
  const stock = snapshot(car)
  const hubs = corners.map(c => {
    const spin=part(car,'Spin_'+c)
    const hub=part(car,'Hub_'+c)
    const tyre=part(car,'Spin_'+c+'_Tyre') as Solid
    const forged=part(car,'Spin_'+c+'_Forged') as Solid
    const shape=tyre.geometry
    const colour=forged.material.color.getHex()
    const hardware=solids(hub).map(mesh=>{
      const rings=sweep(mesh)
      return {
        mesh,shape:mesh.geometry,mat:mesh.material, end:Math.max(...rings.map(q=>q.end)),
        high:Math.max(...rings.map(q=>q.high)),low:Math.min(...rings.map(q=>q.low)),
      }
    })
    assert.ok(hardware.some(h=>h.mat.name==='Caliper'))
    assert.equal(spin.parent,hub)
    assert.ok(spin.position.length()<1e-7)
    const tread=Math.max(...sweep(tyre).map(t=>t.high))
    assert.ok(Math.abs(tread-.316)<.0001)
    return {spin,hub,tyre,shape,forged,colour,hardware}
  })
  const wheels = new WheelSet(car,bank,light,coverage)
  const gaps = Array(designs.length).fill(Infinity) as number[]
  for(let style=0;style<=designs.length;style++) {
    const design=designs[style-1]
    for (const finish of [0,1,2,3,4,0]) {
      wheels.set(style,finish)
      const n=shaded.size
      wheels.set(style,finish)
      assert.equal(n,shaded.size)
      for (const {spin,hub,tyre,shape,forged,colour,hardware} of hubs) {
        assert.equal(tyre.geometry,shape)
        assert.ok(tyre.visible)
        for (const {mesh,shape,mat} of hardware) {
          assert.equal(mesh.parent,hub)
          assert.ok(mesh.visible)
          assert.equal(mesh.geometry,shape)
          assert.equal(mesh.material,mat)
        }
        assert.equal(spin.children.filter(c=>names.includes(c.name)).length, Number(!!style))
        if (!style) {
          assert.equal(forged.material.color.getHex(),finish?rimColours[finish].value:colour)
          continue
        }
        const wheel = part(spin,design.spin.name)
        wheel.updateMatrix()
        assert.ok(wheel.matrix.equals(identity))
        assert.equal(wheel.parent,spin)
        assert.deepEqual(Object.fromEntries(solids(spin).map(m=>[m.material.name,count(m)])),expected[id])
        assert.equal(solids(wheel).length,design.items.length)
        for (const m of solids(wheel)) {
          const source=design.items.find(orig=>orig.name===m.name)!
          assert.equal(m.geometry,source.geometry)
          assert.notEqual(m.material,source.material)
          assert.ok(shaded.has(m.material))
          assert.ok(m.layers.isEnabled(4))
          assert.equal(m.material.color.getHex(),
            finish && source===design.face ? rimColours[finish].value : source.material.color.getHex())
        }
        if (finish!==1) continue
        // A positive gap in either the axial or radial interval for every
        // triangle guarantees separation through all steer and spin angles.
        for (const fixed of hardware) {
          for (const t of design.rings) {
            const gap=Math.max(t.start-fixed.end,t.low-fixed.high,fixed.low-t.high)
            gaps[style-1]=Math.min(gaps[style-1],gap)
            assert.ok(gap>.004,design.spin.name+' intersects '+fixed.mesh.name+' at '+(gap*1000)+' mm')
          }
        }
        // Transform a non-axisymmetric spoke with the hub and spindle.
        hub.rotation.set(0,(hub.position.x<0?Math.PI:0)-.328,.019,'YXZ')
        spin.rotation.x=2.73
        car.updateMatrixWorld(true)
        assert.ok(wheel.matrixWorld.equals(spin.matrixWorld))
      }
    }
  }
  console.log(id, 'minimum brake clearance in mm',gaps.map(g=>(g*1000).toFixed(2)).join(' / '))
  wheels.set(2,3)
  wheels.set(99,Number.NaN)
  stock()
  for(const {tyre} of hubs) tyre.layers.enable(5)
  wheels.set(3,4)
  for(const {spin} of hubs) for(const m of solids(part(spin,'Spin_Shiro'))) {
    assert.ok(m.layers.isEnabled(5) && !m.layers.isEnabled(4))
  }
  wheels.dispose()
  wheels.dispose()
  assert.equal(disposed,shaded.size)
  stock()
  originalBank()
}

for(const id of ['kaido','tsuru'] as const) {
  const source=await load(id)
  const original=snapshot(source)
  inspect(source.clone(true),id)
  original()
}
// Probe the continuous seat at both tyre interfaces and the physical open
// windows at rotor radius on the finished asset.
const ray = new Raycaster(new Vector3(),new Vector3(-1,0,0))
for(const {spin} of designs) {
  const wheel=spin.clone(true)
  wheel.position.set(0,0,0)
  wheel.updateMatrixWorld(true)
  // Small letters sit on curved surfaces. Cast at every corner and triangle
  // centre to detect clipping or a detached inscription after retessellation.
  const face=solids(wheel).find(m=>m.material.name.endsWith('Face'))!
  for(const m of solids(wheel)) {
    if (!['Aluminium','Caliper','Titanium'].includes(m.material.name)) continue
    const {index,attributes:{position}}=m.geometry
    for(let i=0;i<index!.count;i+=3) {
      const pts=[0,1,2].map(j=>new Vector3().fromBufferAttribute(position,index!.getX(i+j)))
      if(pts.some(p=>radius(p)<.083 || radius(p)>.168)) continue
      pts.push(pts[0].clone().add(pts[1]).add(pts[2]).divideScalar(3))
      for(const p of pts) {
        ray.ray.origin.set(.25,p.y,p.z)
        const hit=ray.intersectObject(face)[0]
        assert.ok(hit,m.name+' detached inlay')
        const gap=p.x-hit.point.x
        assert.ok(gap>.0001 && gap<.0011,m.name+' inlay clearance '+gap)
      }
    }
  }
  let vents = 0
  for(let i=0;i<96;i++) {
    const theta=(i+.351)*Math.PI/48
    for(const r of [.145,.209,.216]) {
      ray.ray.origin.set(.25,r*Math.cos(theta),r*Math.sin(theta))
      const hits=ray.intersectObject(wheel)
      if(r===.145) vents+=Number(!hits.length)
      else assert.ok(hits.some(hit=>hit.point.x>.08),spin.name+' open tyre bead')
    }
  }
  assert.ok(vents>15 && vents<94,spin.name+' unexpected spoke coverage '+vents)
}
console.log('Wheel mounting, colour isolation, shadow layers, ambient occlusion and swept volumes OK')
