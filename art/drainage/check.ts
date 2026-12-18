/** Run with bun art/drainage/check.ts after changing the road cross section.
 * Test the game's banked triangles directly, without rendering or textures. */
import assert from 'node:assert/strict'
import { Box3, Mesh, Ray, Scene, Triangle, Vector3 } from 'three'
import { Course } from '../../src/sim/course'
import { byGallery, excluded, Ground } from '../../src/render/ground'
import { LightRig, type Surfaces } from '../../src/render/light'
import { Road } from '../../src/render/road'
import { buildDrainage } from '../../src/render/drainage'

const course=new Course(), scene=new Scene(), rig=new LightRig(scene,256)
const road=new Road(rig,new Ground(course),{} as Surfaces)
const update=await buildDrainage(rig,course)
type Patch={bed:Triangle, lateral:Vector3, s:number}
const bins=new Map<string,Patch[]>(), box=new Box3()
const key=(x:number,z:number)=>Math.floor(x)+','+Math.floor(z)
for(const m of scene.children){
  if(!(m instanceof Mesh)||m.material.uniforms!==road.uniform)continue
  const {position,uv}=m.geometry.attributes, index=m.geometry.index!
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
    const lateral=new Vector3(uv.getX(a),uv.getX(b),uv.getX(c))
    if(Math.abs(lateral.x)<3.5)continue
    const s=Math.min(uv.getY(a),uv.getY(b),uv.getY(c))+.5
    const bed=new Triangle().setFromAttributeAndIndices(position,a,b,c)
    box.makeEmpty().expandByPoint(bed.a).expandByPoint(bed.b).expandByPoint(bed.c)
    for(let x=Math.floor(box.min.x);x<=box.max.x;x++)for(let z=Math.floor(box.min.z);z<=box.max.z;z++){
      const id=key(x,z), bin=bins.get(id)??[]
      bin.push({bed,lateral,s})
      bins.set(id,bin)
    }
  }
}

const ray=new Ray(new Vector3(),new Vector3(0,-1,0)), bottom=new Vector3(), weights=new Vector3()
const triangle=new Triangle(), seen=[new Set(),new Set(),new Set()]
const fittings=scene.children.filter(m=>m instanceof Mesh&&m.name.startsWith('Drainage')) as Mesh[]
let minimum=Infinity
for(const m of fittings){
  const {position,uv}=m.geometry.attributes, index=m.geometry.index!
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
    const finish=Math.round(uv.getX(a))
    assert([b,c].every(v=>Math.round(uv.getX(v))===finish),'Mixed finishes')
    triangle.setFromAttributeAndIndices(position,a,b,c)
    assert(triangle.getArea()>1e-8,'Degenerate fitting')
    // Check the working faces of the grates, expansion plates and stud lenses.
    if(finish<2)continue
    for(let u=0;u<=8;u++)for(let v=0;v<=8-u;v++){
      const p=ray.origin.copy(triangle.a).multiplyScalar((8-u-v)/8)
        .addScaledVector(triangle.b,u/8).addScaledVector(triangle.c,v/8)
      p.y+=.2
      const patch=bins.get(key(p.x,p.z))?.find(({bed:q})=>ray.intersectTriangle(q.a,q.b,q.c,false,bottom))
      assert(patch,'Missing road surface')
      patch.bed.getBarycoord(bottom,weights)
      const d=patch.lateral.dot(weights), w=Math.abs(d), side=Math.sign(d)
      const gap=p.y-.2-bottom.y, s=patch.s
      assert(gap>.002&&gap<.024,'Incorrect fitting height at '+s)
      assert(finish===4?w>3.75&&w<4.06:w>4.118&&w<4.365,'Outside shoulder at '+s)
      assert(!byGallery(s)&&!excluded(s,side),'Inside a pullout or portal at '+s)
      seen[finish-2].add(s*4+side)
      minimum=Math.min(minimum,gap)
    }
  }
}
assert(seen.every(group=>group.size>0),'Missing finish')
update(new Vector3(1e5,0,0))
assert(fittings.every(m=>!m.visible),'Distant hardware still active')
const [grates,plates,studs]=seen.map(group=>group.size)
console.log(`${grates} grates, ${plates} joints, ${studs} studs. Minimum face clearance ${(1000*minimum).toFixed(2)} mm`)
