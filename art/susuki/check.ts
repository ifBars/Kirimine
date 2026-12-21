/** bun art/susuki/check.ts — CPU-only, using the game geometry and planting seed. */
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {
  InstancedMesh, Matrix4, Mesh, Ray, Scene, Texture, Triangle, Vector3,
  type BufferGeometry, type ShaderMaterial, type Sphere,
} from 'three'
import {Course} from '../../src/sim/course'
import {Ground,excluded,wallHeight} from '../../src/render/ground'
import {Clearance} from '../../src/render/clearance'
import {LightRig,type Surfaces} from '../../src/render/light'
import {Planting} from '../../src/render/trees'
import {Understory} from '../../src/render/understory'
import {Road} from '../../src/render/road'
import {portalHeight} from '../../src/render/portal'
import {qualityLevels} from '../../src/render/quality'
import {buildSusuki} from '../../src/render/susuki'

const course=new Course(),ground=new Ground(course),clearance=new Clearance(course)
const scene=new Scene(),light=new LightRig(scene,256)
const surfaces={} as Surfaces
new Road(light,ground,surfaces)

// Ray test the exact road construction, including the shoulder's diagonal.
// The hillside can be above the shoulder even close to the outer fold.
const stations=new Map<number,Triangle[]>()
for(const mesh of scene.children){
  if(!(mesh instanceof Mesh)||!mesh.material?.uniforms?.soilRelief)continue
  const {position,uv}=mesh.geometry.attributes,indices=mesh.geometry.index!
  for(let i=0;i<indices.count;i+=3){
    const a=indices.getX(i),b=indices.getX(i+1),c=indices.getX(i+2)
    const s=Math.floor(Math.min(uv.getY(a),uv.getY(b),uv.getY(c)))
    const bucket=stations.get(s)??[]
    bucket.push(new Triangle().setFromAttributeAndIndices(position,a,b,c))
    stations.set(s,bucket)
  }
}
assert.ok(stations.size>course.length)
const ray=new Ray(new Vector3(),new Vector3(0,-1,0)),hit=new Vector3()
function surface(p:Vector3,s:number){
  ray.origin.copy(p)
  ray.origin.y+=2
  let height=ground.height(p.x,p.z),found=false
  for(let j=Math.floor(s)-1;j<=Math.floor(s)+1;j++){
    for(const tri of stations.get(j)??[]){
      if(ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit)){
        height=Math.max(height,hit.y)
        found=true
      }
    }
  }
  assert.ok(found,'Missing shoulder under root near '+s)
  return height
}

const woodland=new Planting(ground,clearance,portalHeight)
const understory=new Understory(light,ground,surfaces,new Texture(),clearance)
const stones=scene.children.filter(m=>m instanceof InstancedMesh) as InstancedMesh[]
// Five matching rock shapes in each of the close and distant batches.
assert.equal(stones.length,10)
for(let i=0;i<5;i++){
  assert.ok(stones[i].geometry.attributes.position.count>stones[i+5].geometry.attributes.position.count)
  assert.equal(stones[i].material,stones[i+5].material)
}
function getRocks(bound:Sphere){
  // Ask the production vegetation updater for the actual nearby rocks,
  // including scuffs, scale and the same per-boulder object transforms.
  understory.update(bound.center,false)
  const matrix=new Matrix4(),near:Sphere[]=[]
  for(const m of stones){
    for(let i=0;i<m.count;i++){
      m.getMatrixAt(i,matrix)
      const sphere=m.geometry.boundingSphere!.clone().applyMatrix4(matrix)
      if(sphere.center.distanceTo(bound.center)<sphere.radius+bound.radius+1)near.push(sphere)
    }
  }
  return near
}

const start=scene.children.length
const animate=buildSusuki(light,ground,clearance)
const stands=scene.children.slice(start) as Mesh<BufferGeometry,ShaderMaterial>[]
assert.equal(stands.length,8)
const material=stands[0].material
const texture=material.uniforms.silk.value
const silk=texture.image.data as Uint8Array
let coverage=0
for(let i=0;i<silk.length;i+=2){
  assert.ok(silk[i+1]<=silk[i],'Uncovered strand pigment')
  coverage+=silk[i]
}
coverage/=silk.length*127.5
assert.ok(coverage>.055&&coverage<.42&&texture.generateMipmaps)

const pt=new Vector3(),normal=new Vector3(),centre=new Vector3()
let verts=0,basal=0,flowers=0,margin=Infinity,lowest=Infinity,highest=-Infinity
for(const g of stands){
  assert.ok(g instanceof Mesh&&g.material===material)
  const sphere=g.geometry.boundingSphere!
  const rocks=getRocks(sphere)
  const trees=woodland.trees.filter(t=>
    (t.x-sphere.center.x)**2+(t.z-sphere.center.z)**2<(sphere.radius+21)**2)
  const {position,spring,uv,normal:n}=g.geometry.attributes
  assert.ok(position.count>4000&&spring.count===position.count)
  verts+=position.count
  for(let i=0;i<position.count;i++){
    pt.fromBufferAttribute(position,i)
    const q=ground.project(pt.x,pt.z)!
    const s=q.p.s,weight=spring.getX(i),u=uv.getX(i)
    const stem=u>1.5&&u<3.5
    assert.ok(normal.fromBufferAttribute(n,i).length()>.995)
    assert.ok(weight>=0&&weight<=1&&Number.isFinite(pt.y))
    const bend=.241*weight
    const travel=bend+(stem?.005:0)
    const drop=.64*bend*bend+.022*weight
    assert.ok(sphere.center.distanceTo(pt)+Math.hypot(travel,drop)<=sphere.radius)
    // This encloses every direction of the valley wind and both car wakes.
    margin=Math.min(margin,Math.abs(q.across)-travel-4.66)
    assert.ok(margin>0,'Entered guardrail or road at '+s)
    assert.ok(!excluded(s,q.side)&&wallHeight(q.p,q.side)<.01)
    assert.ok(!ground.nearSite(pt.x,pt.z,.28)&&!ground.underGallery(pt.x,pt.z,.28)&&!ground.underPortal(pt.x,pt.z,.28))
    for(const volume of clearance.nearby(pt.x,pt.z)){
      if(pt.y<volume.bottom||pt.y-drop>volume.top)continue
      const dx=pt.x-volume.x,dz=pt.z-volume.z
      assert.ok(dx*dx+dz*dz>(travel+volume.radius)**2,volume.kind+' at '+s)
    }
    for(const rock of rocks){
      assert.ok(pt.distanceToSquared(rock.center)>(rock.radius+Math.hypot(travel,drop))**2,'Rock at '+s)
    }
    for(const t of trees){
      const e=t.matrix.elements,z=pt.z-t.z,x=pt.x-t.x,dx2=x*x+z*z
      if(dx2>100)continue
      const h=pt.y-t.y,r=woodland.crowns[t.kind].inBand((h-drop-.1)/e[5],(h+.1)/e[5])
      if(!r)continue
      const drift=.17+.38*Math.min(1,Math.max(0,h/12))
      assert.ok(dx2>(r*Math.hypot(e[0],e[2])+drift+travel)**2,'Tree at '+s)
    }
    if(weight===0){
      const h=surface(pt,s)-pt.y
      assert.ok(h>.001&&h<.04,'Root exposure at '+s)
      // Average the two edges of a blade or all four sides of a stalk.
      const width=stem?4:2
      centre.add(pt)
      if(i+1===position.count||spring.getX(i+1)>0){
        centre.divideScalar(width)
        const burial=surface(centre,s)-centre.y
        assert.ok(Math.abs(burial-.019)<.0002,'Bent or detached root at '+s)
        if(stem)flowers++
        else basal++
        centre.setScalar(0)
      }
    }else if(u>3.5){
      const h=pt.y-q.p.y-q.p.bank*q.across
      lowest=Math.min(lowest,h)
      highest=Math.max(highest,h)
    }
  }
}
assert.ok(basal>1800&&flowers>320&&flowers<850,'Unexpected flowering density')
assert.ok(lowest>.33&&highest<2.3)

// Exercise a near/far round trip on every stand. Both levels share the
// original buffers, including the same rooted and terminal vertices.
const close=stands.map(g=>g.geometry)
const reduced=stands.map((g,i)=>{
  const near=close[i],sphere=near.boundingSphere!
  animate(sphere.center.clone().add(new Vector3(42,0,0)),'high')
  const far=g.geometry
  assert.ok(g.visible&&near!==far&&near.boundingSphere===far.boundingSphere)
  assert.ok(far.index!.count<near.index!.count*.54&&far.index!.count>near.index!.count*.5)
  for(const key of Object.keys(near.attributes))assert.equal(near.attributes[key],far.attributes[key])
  const {position,uv,spring}=far.attributes,kept=new Set<number>()
  for(const level of [near,far]){
    const index=level.index!
    for(let j=0;j<index.count;j+=3){
      const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2)
      assert.ok(Math.max(a,b,c)<position.count&&a!==b&&a!==c&&b!==c)
      assert.ok(Math.min(a,b,c)>=0&&Math.max(a,b,c)-Math.min(a,b,c)<=11)
      assert.ok(uv.getX(a)<1.5?Math.max(uv.getX(b),uv.getX(c))<=1:
        uv.getX(a)>3.5?Math.min(uv.getX(b),uv.getX(c))>=4:
        uv.getX(a)===uv.getX(b)&&uv.getX(a)===uv.getX(c))
      if(level===far)kept.add(a).add(b).add(c)
    }
  }
  for(let v=0;v<position.count;v++){
    if(spring.getX(v)===0||uv.getY(v)===0||uv.getY(v)===1)assert.ok(kept.has(v))
  }
  animate(sphere.center,'high')
  assert.equal(g.geometry,near)
  return far
})

// All four tiers, including a teleport back up the pass. The pairwise
// sphere bound below covers off-road photo and mirror camera positions too.
const eye=new Vector3()
let maxTriangles=0,maxActive=0,total=0,samples=0
const startTime=performance.now()
for(const quality of qualityLevels){
  for(const station of course.stations){
    eye.copy(station)
    eye.y+=1.05
    animate(eye,quality)
    let triangles=0,active=0
    for(const g of stands)if(g.visible){
      triangles+=g.geometry.index!.count/3
      active++
    }
    maxTriangles=Math.max(maxTriangles,triangles)
    maxActive=Math.max(maxActive,active)
    total+=triangles
    samples++
  }
  animate(eye.set(10000,0,0),quality)
  assert.ok(stands.every(g=>!g.visible))
}
const cost=(performance.now()-startTime)*1000/samples
const far=Math.sqrt(material.uniforms.grassRange.value.y)
for(const a of close){
  const sa=a.boundingSphere!
  let bound=0
  for(const b of close){
    const sb=b.boundingSphere!
    if(sa.center.distanceTo(sb.center)<2*far+sa.radius+sb.radius)bound+=b.index!.count/3
  }
  assert.ok(bound<=35000,'A free camera could exceed the triangle budget')
}
assert.ok(maxActive<=2&&maxTriangles<=35000)
assert.ok(light.uniforms.uCarFlow===material.uniforms.uCarFlow&&light.uniforms.uRivalFlow===material.uniforms.uRivalFlow)

// A fresh scene must reproduce every point, colour and procedural strand.
const again=new LightRig(new Scene(),256)
const first=again.scene.children.length
const reproduce=buildSusuki(again,ground,clearance)
const second=again.scene.children.slice(first) as typeof stands
assert.equal(second.length,stands.length)
assert.ok(isDeepStrictEqual(second[0].material.uniforms.silk.value.image.data,silk),'Unstable strand texture')
for(const [i,a] of close.entries()){
  reproduce(a.boundingSphere!.center,'high')
  const b=second[i].geometry
  for(const key of Object.keys(a.attributes)){
    assert.ok(isDeepStrictEqual(a.attributes[key].array,b.attributes[key].array),'Unstable '+key+' on '+second[i].name)
  }
  assert.ok(isDeepStrictEqual(a.index!.array,b.index!.array),'Unstable near topology on '+second[i].name)
  reproduce(a.boundingSphere!.center.clone().add(new Vector3(42,0,0)),'high')
  assert.ok(isDeepStrictEqual(reduced[i].index!.array,second[i].geometry.index!.array),'Unstable far topology on '+second[i].name)
}
console.log(`${stands.length} silver grass patches, ${basal} basal leaves and ${flowers} flowering stems. `+
  `${verts} swept vertices clear, ${(margin*100).toFixed(1)} cm minimum reserve beyond the guardrail envelope. `+
  `Peak ${maxActive} draws / ${maxTriangles} triangles, average ${Math.round(total/samples)} triangles. `+
  `CPU visibility and counts ${cost.toFixed(2)} µs/sample.`)
