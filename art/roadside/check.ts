/** Run "bun art/roadside/check.ts" after changing geometry, survey or atlas.
 * Exercise the same GLB, batching and transforms as the game in a fresh process.
 * Bun does not decode the JPEG here. Its artwork needs a separate visual review. */
import assert from 'node:assert/strict'
import { Box3, type BufferGeometry, InstancedMesh, Matrix4, Mesh, Ray, Scene, Triangle, Vector3 } from 'three'
import { Course, clamp } from '../../src/sim/course'
import { byGallery, excluded, wallHeight } from '../../src/render/ground'
import { LightRig } from '../../src/render/light'
import { buildRoadside } from '../../src/render/roadside'
import { conductors, lineSpan, type Site, survey } from '../../src/render/roadside/survey'

const path='models/roadside.glb'
const data=await Bun.file(new URL('../../public/'+path,import.meta.url)).arrayBuffer()
const url='data:model/gltf-binary;base64,'+Buffer.from(data).toString('base64')
Object.assign(globalThis,{
  window:{__passFiles:{[path]:url}},
  ProgressEvent:class { constructor(name:string, props:object){ Object.assign(this,props,{name}) } },
  createImageBitmap:async(image:Blob)=>{
    assert.deepEqual(Array.from(await image.slice(0,2).bytes()),[255,216],'Expected JPEG atlas')
    return {height:1536,width:2048}
  },
})

const course=new Course(), scene=new Scene()
const {fixtures,poles}=survey(course,excluded)
const rig=new LightRig(scene,256)
await buildRoadside(rig,course,excluded)
scene.updateMatrixWorld(true)
assert.equal(rig.lamps.length,fixtures.filter(f=>f.kind==='Lantern').length)
const placed=new Set()
const matrix=new Matrix4(), at=new Vector3()
type Obstacle={
  site?:Site
  name:string
  box:Box3
  geometry:BufferGeometry
  transform:Matrix4
  positions?:ReturnType<BufferGeometry['getAttribute']>
}
const obstacles:Obstacle[]=[]
function obstacle(mesh:Mesh,transform:Matrix4,site?:Site){
  const geometry=mesh.geometry
  if(!geometry.boundingBox)geometry.computeBoundingBox()
  const box=geometry.boundingBox!.clone().applyMatrix4(transform)
  obstacles.push({site,name:mesh.name,box,geometry,transform:transform.clone()})
}
scene.traverse(mesh=>{
  if(mesh instanceof Mesh && ['Rockfall net','Tension cables'].includes(mesh.name)){
    obstacle(mesh,mesh.matrixWorld)
  }
  if(!(mesh instanceof InstancedMesh) || mesh.name==='Sodium scatter')return
  if(mesh.name==='NetPostFar'){
    assert(mesh.geometry.index && mesh.geometry.index.count/3<200,'Distant fence hardware')
    return
  }
  // A negative horizontal texture gradient mirrors the artwork. Test the
  // final geometry because cantilevers can be mounted on either shoulder.
  const {surface,position,uv}=mesh.geometry.attributes
  let n=0,sx=0,su=0,sxu=0
  for(let i=0;i<position.count;i++)if(surface.getX(i)===1){
    const x=position.getX(i),u=uv.getX(i)
    n++; sx+=x; su+=u; sxu+=x*u
  }
  const orientation=Math.sign(n*sxu-sx*su)
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    at.setFromMatrixPosition(matrix.premultiply(mesh.matrixWorld))
    const site=fixtures.find(f=>f.origin.distanceTo(at)<.0002)
    assert(site,'Unknown fixture '+mesh.name)
    const {kind,s,side}=site
    const where=kind+' at '+s.toFixed(2)+' m'
    assert(!placed.has(site) && !excluded(s,side) && !byGallery(s,2.5),where)
    placed.add(site)
    obstacle(mesh,matrix,site)
    if(kind==='NetPost'){
      const p=course.sample(s), h=wallHeight(p,side)
      const d=(at.x-p.x)*p.cos+(at.z-p.z)*p.sin
      assert(h>3 && Math.abs(at.y-p.y-p.bank*d-h-.126)<.001,where)
      assert(Math.abs(side*d-4.8355-.31*h)<.001,where)
      continue
    }
    if(['Power','Line','Crossing','Lantern'].includes(kind))continue
    if(['Arrow','Winding','Bend','Hairpin'].includes(kind)){
      const bend=course.bends.find(b=>kind==='Arrow'?s>=b.start && s<=b.end:s<b.start)
      assert(bend,where)
      const ink=kind==='Arrow'||kind==='Winding'?1:-1
      assert.equal(ink*orientation,Math.sign(bend.angle),'Wrong turn on '+where)
    }else assert.equal(orientation,1,'Reversed lettering on '+where)
  }
})
assert.equal(placed.size,fixtures.length)

// Measure a capsule around each actual chord in the rendered polyline. A
// segment can pass through a lamp between catenary samples, or catch the
// side of a transformer brace while its centreline misses the metalwork.
const ray=new Ray(), triangle=new Triangle(), bounds=new Box3(), faceBox=new Box3()
const hit=new Vector3(), lo=new Vector3(), hi=new Vector3()
function edgeDistanceSq(a:Vector3,b:Vector3,lengthSq:number){
  const d=ray.distanceSqToSegment(a,b,hit)
  return hit.distanceToSquared(ray.origin)<=lengthSq?d:Infinity
}
function distanceToMesh(a:Vector3,b:Vector3,o:Obstacle){
  const xyz=o.positions??=o.geometry.getAttribute('position').clone().applyMatrix4(o.transform)
  const indices=o.geometry.index!
  const lengthSq=a.distanceToSquared(b)
  ray.origin.copy(a)
  ray.direction.subVectors(b,a).normalize()
  let distanceSq=Infinity
  for(let j=0;j<indices.count;j+=3){
    triangle.setFromAttributeAndIndices(xyz,indices.getX(j),indices.getX(j+1),indices.getX(j+2))
    const {a:x,b:y,c:z}=triangle
    faceBox.makeEmpty().expandByPoint(x).expandByPoint(y).expandByPoint(z)
    if(!faceBox.intersectsBox(bounds))continue
    if(ray.intersectTriangle(x,y,z,false,hit)&&hit.distanceToSquared(a)<=lengthSq)return 0
    distanceSq=Math.min(distanceSq,
      triangle.closestPointToPoint(a,hit).distanceToSquared(a),
      triangle.closestPointToPoint(b,hit).distanceToSquared(b),
      edgeDistanceSq(x,y,lengthSq),edgeDistanceSq(y,z,lengthSq),edgeDistanceSq(z,x,lengthSq))
  }
  return Math.sqrt(distanceSq)
}

const from=new Vector3(), to=new Vector3()
let nearest=Infinity, segments=0
let clearance=Infinity, gallery=Infinity
for(let i=1;i<poles.length;i++){
  const a=poles[i-1], b=poles[i]
  assert(b.s>a.s,'Pole order')
  for(const wire of conductors){
    const {start,end,sag,radius,steps}=lineSpan(course,a,b,wire)
    from.copy(start)
    for(let j=1;j<=steps;j++){
      const t=j/steps
      to.lerpVectors(start,end,t)
      to.y-=4*t*(1-t)*sag
      bounds.makeEmpty().expandByPoint(from).expandByPoint(to).expandByScalar(radius+.30)
      for(const o of obstacles){
        if(!bounds.intersectsBox(o.box))continue
        lo.copy(from)
        hi.copy(to)
        // Exempt only the ferrule on the connected mast. Its radius about
        // the origin is hypot(.108,.054) plus up to .026 m of wire jacket.
        const own=o.site===a||o.site===b
        if(j===1&&o.site===a)lo.lerp(to,.15/from.distanceTo(to))
        if(j===steps&&o.site===b)hi.lerp(from,.15/from.distanceTo(to))
        const gap=distanceToMesh(lo,hi,o)-radius
        // At distance, the shader can widen each thin cable by 49 mm.
        assert(gap>(own?0:.10),`Cable at ${a.s}–${b.s} m, ${gap} m clear of ${o.name}`)
        if(!own)nearest=Math.min(nearest,gap)
      }
      from.copy(to)
      segments++
    }
    const count=Math.ceil(start.distanceTo(end)/.25)
    for(let j=0;j<=count;j++){
      const t=j/count
      at.lerpVectors(start,end,t)
      at.y-=4*t*(1-t)*sag
      // Project the chord back onto the banked centreline at hairpins.
      let s=a.s+(b.s-a.s)*t
      for(let step=0;step<4;step++){
        const p=course.sample(s)
        s=clamp(s+(at.x-p.x)*p.sin-(at.z-p.z)*p.cos,a.s-5,b.s+5)
      }
      const p=course.sample(s), d=(at.x-p.x)*p.cos+(at.z-p.z)*p.sin
      if(byGallery(s,1))gallery=Math.min(gallery,at.y-p.y-d*p.bank-radius)
      if(Math.abs(d)<=p.halfWidth+radius){
        clearance=Math.min(clearance,at.y-p.y-d*p.bank-radius)
      }
    }
  }
}
assert(Number.isFinite(clearance) && clearance>6,'Cable clearance '+clearance)
assert(Number.isFinite(gallery) && gallery>8,'Gallery clearance '+gallery)
console.log(`${placed.size} fixtures checked, cable clearance ${clearance.toFixed(2)} m road, ${gallery.toFixed(2)} m gallery`)
console.log(`${segments} cable segments checked, ${Number.isFinite(nearest)?nearest.toFixed(3):'>0.30'} m to other fixtures`)
