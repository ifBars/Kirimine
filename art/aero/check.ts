/** Run from the repository root with bun art/aero/check.ts.
 * Checks the actual runtime GLBs, including every fitted tray triangle. */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {
  Box3, BufferGeometry, DataTexture, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  Ray, RepeatWrapping, Triangle, Vector3,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AeroKit} from '../../src/render/car/aero'
import type {LightRig} from '../../src/render/light'
import type {PanelLighting} from '../../src/render/probe'
import {checkTravel} from './travel'

type Solid = Mesh<BufferGeometry,MeshStandardMaterial>
type Model = 'kaido'|'tsuru'
const loader=new GLTFLoader()
const identity=new Matrix4()
async function load(name:string) {
  const src=await readFile(new URL('../../public/models/'+name+'.glb',import.meta.url))
  return (await loader.parseAsync(new Uint8Array(src).buffer,'')).scene
}
function part(root:Object3D,name:string) {
  const child=root.getObjectByName(name)
  assert.ok(child,'Missing '+name)
  return child
}
function solids(root:Object3D) {
  const items:Solid[]=[]
  root.traverse(o=>{ if (o instanceof Mesh) items.push(o) })
  return items
}
function protect(root:Object3D) {
  const original=solids(root).map(mesh=>({
    mesh, geometry:mesh.geometry, mat:mesh.material, hex:mesh.material.color.getHex(), visible:mesh.visible,
  }))
  let disposed=0
  for (const {geometry,mat} of original) {
    geometry.addEventListener('dispose',()=>disposed++)
    mat.addEventListener('dispose',()=>disposed++)
  }
  return ()=>{
    for (const {mesh,geometry,mat,hex,visible} of original) {
      assert.equal(mesh.geometry,geometry)
      assert.equal(mesh.material,mat)
      assert.equal(mat.color.getHex(),hex)
      assert.equal(mesh.visible,visible)
    }
    assert.equal(disposed,0)
  }
}

// The caliper, tyre, factory spokes and all selectable alloys stay inside a
// sphere about their hub, for every Ackermann angle, wheel spin and camber.
function sphere(root:Object3D) {
  let r=0
  root.traverse(o=>{
    if (o===root) return
    o.updateMatrix()
    assert.ok(o.matrix.equals(identity),o.name+' not concentric')
    if (!(o instanceof Mesh)) return
    const p=o.geometry.attributes.position
    for(let i=0;i<p.count;i++) r=Math.max(r,Math.hypot(p.getX(i),p.getY(i),p.getZ(i)))
  })
  return r
}
const designs=await load('wheels')
const upgrades=Math.max(...designs.children.map(sphere))
function axles(root:Object3D) {
  return ['FL','FR','RL','RR'].map(id=>{
    const hub=part(root,'Hub_'+id)
    const radius=Math.max(upgrades,sphere(hub))
    assert.ok(radius>.32 && radius<.33)
    return {z:hub.position.z,radius}
  })
}

// Preserve the existing cutouts all the way to the outside, including angled
// corner intakes. These dimensions are taken from our stock Blender pressings.
function openings(id:Model) {
  const fast=id==='tsuru'
  const zones:{name:string,box:Box3,sign:number,slope:number}[]=[]
  function zone(name:string,x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,
                sign=1,slope=0) {
    zones.push({name,box:new Box3(new Vector3(x0,y0,z0),new Vector3(x1,y1,z1)),sign,slope})
  }
  zone('plate',-.235,.306,1.98,.235,.98,2.55)
  zone('rear lights',-1,.51,1.94,1,1,2.55)
  zone('headlamps',-1,.34,-2.55,1,1,-1.93)
  if (fast) {
    zone('exhaust',-.581,.089,1.665,-.361,.284,2.55)
    zone('tow eye',.43,.119,1.996,.508,.198,2.55)
    zone('intercooler',-.464,.154,-2.55,.464,.33,-2.1)
  } else {
    zone('exhaust',-.586,.088,1.86,-.318,.248,2.55)
    zone('tow eye',.448,.111,2.125,.542,.205,2.55)
    zone('intercooler',-.495,.171,-2.55,.495,.351,-2.1)
  }
  for(const side of [-1,1]) {
    if(fast) zone('reflector',.557,.311,1.9,.706,.353,2.55,side)
    else zone('reflector',.633,.235,2,.792,.284,2.55,side)
    const slope=fast?.052/.135:.06/.143, y=fast?.169:.176
    const skew=y*slope
    // Measured duct width plus the projection of the fastback's 21 mm
    // corner radii and the 8 mm rise across its outer edge.
    zone('side duct',(fast?.543:.591)+skew,y,-2.55,(fast?.764:.820)+skew,
         fast?.312:.319,-1.95,side,slope)
  }
  const local=new Triangle()
  return (t:Triangle)=>{
    for(const z of zones) {
      local.copy(t)
      if (z.slope || z.sign<0) {
        for (const p of [local.a,local.b,local.c]) p.x=p.x*z.sign+p.y*z.slope
      }
      if (z.box.intersectsTriangle(local)) {
        assert.fail(id+' obstructs '+z.name+' at '+t.getMidpoint(new Vector3()).toArray())
      }
    }
  }
}

// glTF vertices split at normal and UV seams. Every edge after an exact
// positional weld must be used by precisely two oppositely wound faces.
function sealed(mesh:Solid) {
  const {index,attributes:{position}}=mesh.geometry
  assert.ok(index)
  const vertices=new Map<string,number>()
  const remap=new Uint32Array(position.count)
  for(let i=0;i<position.count;i++) {
    const p=[position.getX(i),position.getY(i),position.getZ(i)].join('/')
    if (!vertices.has(p)) vertices.set(p,vertices.size)
    remap[i]=vertices.get(p)!
  }
  const pairs=new Map<number,number>()
  for(let i=0;i<index.count;i+=3) for(let j=0;j<3;j++) {
    const a:number=remap[index.getX(i+j)], b:number=remap[index.getX(i+(j+1)%3)]
    const key=Math.min(a,b)*vertices.size+Math.max(a,b)
    const edge=pairs.get(key)
    const sign:number=a<b?1:-1
    if (edge!==undefined) assert.equal(edge,-sign,mesh.name+' duplicate edge')
    pairs.set(key,(edge??0)+sign)
  }
  for(const n of pairs.values()) assert.equal(n,0,mesh.name+' open edge')
}

// ZXY shell order makes the axial offset independent of body roll.
// z' = z cos(pitch) + y sin(pitch) - .44 pitch. Bound the entire
// continuous pitch range including axle travel, at every triangle vertex.
function endTravel(p:Vector3) {
  const a=.10
  return Math.abs(p.z)*(1-Math.cos(a)) + Math.abs(p.y-.44)*a + Math.abs(p.y)*(a-Math.sin(a))
}

// A broad, low cabin floor used to extend into the front wheel tubs. Check
// both footwells from above and the full wheel sweep below the kick panels.
function carpet(body:Object3D,hubs:ReturnType<typeof axles>) {
  const floor=part(body,'Cabin_Rubber') as Solid
  const {index,attributes:{position}}=floor.geometry
  assert.ok(index)
  const t=new Triangle(),hit=new Vector3()
  const down=new Vector3(0,-1,0)
  const samples=[-.6,-.36,.36,.6].flatMap(x=>
    [-.645,-.405,-.08,.133].map(z=>new Ray(new Vector3(x,.303,z),down)))
  const seen=new Set<Ray>()
  for(let i=0;i<index.count;i+=3) {
    t.a.fromBufferAttribute(position,index.getX(i))
    t.b.fromBufferAttribute(position,index.getX(i+1))
    t.c.fromBufferAttribute(position,index.getX(i+2))
    if (t.getArea()<.55 || t.a.y>.3 || t.a.y<.2) continue
    for(const p of [t.a,t.b,t.c]) for(const hub of hubs) {
      assert.ok(Math.abs(p.z-hub.z)-hub.radius-endTravel(p)>.04,'Carpet crosses the wheel sweep')
    }
    for(const ray of samples) {
      if(ray.intersectTriangle(t.a,t.b,t.c,false,hit) && hit.y>.26) seen.add(ray)
    }
  }
  assert.equal(seen.size,samples.length,'Incomplete footwell carpet')
}

function inspect(kit:Object3D,id:Model,hubs:ReturnType<typeof axles>) {
  const check=openings(id)
  const t=new Triangle()
  const normal=new Vector3()
  let gap=Infinity, fixed=Infinity, ground=Infinity, rest=Infinity, count=0
  for(const m of solids(kit)) {
    sealed(m)
    if (m.material.name==='Titanium') {
      const uv=m.geometry.attributes.uv
      assert.ok(uv && uv.itemSize===2 && uv.count===m.geometry.attributes.position.count)
      assert.ok(uv.array.every(Number.isFinite))
      assert.ok(m.material.map instanceof DataTexture)
      assert.equal(m.material.map,m.material.roughnessMap)
      assert.equal(m.material.map.wrapS,RepeatWrapping)
      assert.ok(m.material.map.generateMipmaps)
    }
    m.updateMatrix()
    assert.ok(m.matrix.equals(identity))
    const {index,attributes:{position,normal:n,_cavity:ao}}=m.geometry
    assert.ok(ao.normalized && ao.itemSize===4 && ao.count===position.count,m.name)
    assert.ok(index && !(index.count%3))
    assert.equal(n.count,position.count)
    assert.ok(position.array.every(Number.isFinite))
    for(let i=0;i<position.count;i++) {
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
      assert.ok(Math.abs(normal.fromBufferAttribute(n,i).length()-1)<.0005)
      assert.ok(Math.abs(x)<1.001 && Math.abs(z)<2.47 && y<.303)
      rest=Math.min(rest,y)
      // Ordinary combined motion on a flat road. Shell heave of -5 mm
      // cancels the model's +5 mm mounting height.
      ground=Math.min(ground,y*Math.cos(.025)*Math.cos(.021)-Math.abs(x)*.025-Math.abs(z)*.021)
    }
    count+=index.count/3
    for(let i=0;i<index.count;i+=3) {
      t.a.fromBufferAttribute(position,index.getX(i))
      t.b.fromBufferAttribute(position,index.getX(i+1))
      t.c.fromBufferAttribute(position,index.getX(i+2))
      assert.ok(t.getArea()>1e-12)
      check(t)
      const begin=Math.min(t.a.z,t.b.z,t.c.z), end=Math.max(t.a.z,t.b.z,t.c.z)
      const swing=Math.max(endTravel(t.a),endTravel(t.b),endTravel(t.c))
      for(const hub of hubs) {
        const free=Math.max(begin-hub.z,hub.z-end)-hub.radius
        fixed=Math.min(fixed,free)
        gap=Math.min(gap,free-swing)
      }
    }
  }
  const mm=(v:number)=>(v*1000).toFixed(1)
  console.log(kit.name,count,'triangles, wheel bound at rest / pitched',mm(fixed),'/',mm(gap),
              'mm, ride height at rest / loaded',mm(rest),'/',mm(ground),'mm')
  assert.ok(count<21000 && gap>.015 && rest>.074 && ground>.01)
}

const bank=await load('aero')
assert.equal(bank.children.length,4)
const bankIntact=protect(bank)
function mount(car:Group,id:Model) {
  const body=part(car,'Body')
  const original=[...body.children]
  const ref=original.find(o=>o instanceof Mesh && o.material.name==='Pearl') as Solid
  const paint=ref.material=ref.material.clone()
  const keep=protect(car)
  const coverage={value:.73}, panels={} as PanelLighting
  const materials=new Set<MeshStandardMaterial>()
  let disposed=0,clothDisposed=0
  const light={shadeCar(m:MeshStandardMaterial,vehicle:boolean,fade:object,ao:boolean,panel:PanelLighting) {
    assert.ok(vehicle && ao && !materials.has(m))
    assert.equal(fade,coverage)
    assert.equal(panel,panels)
    materials.add(m)
    m.map?.addEventListener('dispose',()=>clothDisposed++)
    m.addEventListener('dispose',()=>disposed++)
    return m
  }} as unknown as LightRig
  const kits=new AeroKit(body,bank,id,light,coverage,panels,paint)
  const mounted=new Map<number,Object3D>()
  const hubs=axles(car)
  carpet(body,hubs)
  const carName=id==='kaido'?'Kaido':'Tsuru'
  for(const [style,layer] of [[0,4],[1,4],[1,4],[2,4],[0,5],[2,5],[99,5],[1,5]]) {
    ref.layers.set(0)
    ref.layers.enable(layer)
    kits.set(style)
    const add=body.children.filter(child=>!original.includes(child))
    if (style!==1 && style!==2) {
      assert.equal(add.length,0)
      continue
    }
    assert.equal(add.length,1)
    const kit=add[0]
    const name=carName+(style===1?'Street':'Circuit')
    const source=part(bank,name)
    assert.equal(kit.name,name)
    assert.notEqual(kit,source)
    body.rotation.set(.052,0,-.11,'ZXY')
    body.position.set(-.11*.44,-.003,-.052*.44)
    car.updateMatrixWorld(true)
    assert.ok(kit.matrixWorld.equals(body.matrixWorld))
    const batches=solids(kit)
    assert.equal(batches.length,style===1?3:4)
    assert.ok(batches.some(m=>m.material===paint))
    for(const m of batches) {
      const original=part(source,m.name) as Solid
      assert.equal(m.geometry,original.geometry)
      assert.notEqual(m.material,original.material)
      assert.equal(m.layers.mask,ref.layers.mask)
      assert.equal(m.renderOrder,-2)
      assert.ok(m.material===paint || materials.has(m.material))
    }
    if (mounted.has(style)) assert.equal(kit,mounted.get(style))
    else {
      inspect(kit,id,hubs)
      mounted.set(style,kit)
    }
  }
  kits.dispose()
  kits.dispose()
  assert.equal(materials.size,3)
  assert.equal(disposed,materials.size)
  assert.equal(clothDisposed,1)
  assert.ok(body.children.length===original.length && body.children.every((c,i)=>original[i]===c))
  keep()
  bankIntact()
}
const assemblies=[...bank.children]
for (const id of ['kaido','tsuru'] as const) {
  const stock=await load(id)
  assemblies.push(part(stock,'Body'))
  const intact=protect(stock)
  mount(stock.clone(true),id)
  intact()
}
checkTravel(assemblies)
console.log('Aero mounting, sealed geometry, materials, footwells, outlet and steering clearances OK')
