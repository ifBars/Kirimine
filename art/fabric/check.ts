/** Run with bun art/fabric/check.ts. Uses the packed geometry, no renderer. */
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {Box3,BufferAttribute,Group,Mesh,Scene,Triangle,Vector3} from 'three'
import {Course} from '../../src/sim/course'
import {Ground} from '../../src/render/ground'
import {loadLandmarks} from '../../src/render/landmarks'
import {LightRig} from '../../src/render/light'
import {weathers} from '../../src/render/weather'

const path='models/landmarks.glb'
const bytes=await Bun.file(new URL('../../public/'+path,import.meta.url)).bytes()
const url='data:model/gltf-binary;base64,'+Buffer.from(bytes).toString('base64')
Object.assign(globalThis,{
  window:{__passFiles:{[path]:url}},self:globalThis,
  ProgressEvent:class {constructor(name:string,props:object){Object.assign(this,props,{name})}},
  createImageBitmap:async(blob:Blob)=>{
    assert.equal(blob.type,'image/jpeg')
    return {width:2048,height:1536}
  },
})

const light=new LightRig(new Scene(),32)
const templates=await loadLandmarks(light)
const ground=new Ground(new Course())
const millimetres=(x:number)=>(x*1000).toFixed(2)+' mm'
const local=(m:Mesh,i:number,target=new Vector3())=>
  target.fromBufferAttribute(m.geometry.attributes.position,i).multiply(m.scale).add(m.position)


// No triangle outside the noren should enter a dyed tile, even along an
// edge. A UV crossing would give part of a lantern or a rigid sign a hem.
for(const site of Object.values(templates)){
  const m=site.getObjectByName(site.name+'_Print') as Mesh
  const {uv}=m.geometry.attributes,index=m.geometry.index!
  let count=0
  for(let i=0;i<index.count;i+=3){
    const u:number[]=[],v:number[]=[]
    for(let k=0;k<3;k++){
      u.push(2048*uv.getX(index.getX(i+k)))
      v.push(1536*uv.getY(index.getX(i+k)))
    }
    if(Math.max(...v)<=270||Math.min(...v)>=540)continue
    for(const [left,right] of [[12,272],[288,544]]){
      if(Math.max(...u)<=left||Math.min(...u)>=right)continue
      assert.ok(u.every(x=>x>left&&x<right)&&v.every(y=>y>270&&y<540))
      count++
    }
  }
  assert.equal(count,site===templates.kiosk?672:0)
}

function textile(site:Group){
  const mesh=site.getObjectByName(site.name==='Kiosk'?'Kiosk_Print':'Shrine_Wash')
  assert.ok(mesh instanceof Mesh)
  return mesh
}

type Item={at:number[],rest:Vector3,p:Vector3,initial:Vector3}
function identify(base:Mesh,cloth:boolean){
  // Recover the original vertex order from the printed glyph coordinates
  // and the authored crease heights, independently of the wind solver.
  const points:Item[]=[],uv=base.geometry.attributes.uv
  const levels=[.016,.012,-.086,-.084,-.082,-.079,-.203,-.209,-.202,-.198,-.323,-.32]
  for(let i=0;i<uv.count;i++){
    const p=local(base,i)
    let cell:number
    if(cloth){
      if(p.x< -2.03||p.x>.13||p.y<1.8||p.y>2.36||p.z<-.75||p.z>-.66)continue
      const tea=uv.getX(i)<.135
      const col=(uv.getX(i)*2048-(tea?12.5:288.5))*14/(tea?259:255)
      const row=(uv.getY(i)*1536-270.5)*6/269
      const sheet=Math.round((p.x+1.763-.519*(col/14-.5))/.535)
      assert.ok(Math.abs(Math.round(row)-row)<.001&&Math.abs(Math.round(col)-col)<.001)
      cell=sheet*105+Math.round(row)*15+Math.round(col)
    }else{
      const n=Math.round(p.x/(1.415*.342)),t=.342*n
      if(Math.abs(n)>2||Math.abs(p.x-1.415*t)>.178)continue
      const level=levels.findIndex(y=>Math.abs(p.y-(2.387+.244*t*t+y))<.0001)
      if(level<0)continue
      const z=[0,.029,.026,.064,.058,.106][level>>1]-1.32-.092*t*t
      if(Math.abs(p.z-z)>.0001)continue
      cell=(n+2)*12+level
    }
    const old=points[cell]
    if(old){
      assert.ok(old.rest.equals(p))
      old.at.push(i)
    }else points[cell]={at:[i],rest:p,p:p.clone(),initial:p.clone()}
  }
  assert.equal(points.filter(Boolean).length,cloth?420:60)
  return points
}

function clearance(site:Group,base:Mesh,moving:Set<number>,sweeps:Box3[],cloth:boolean){
  const tri=new Triangle(),mid=new Vector3(),whole=new Box3()
  const anchors=new Set<number>()
  // Pad the sampled sweeps by 3 mm. The cloth moves more slowly along
  // the lintel, so allow 0.6 mm there to avoid closing the slits.
  const pad=new Vector3(cloth?.0006:.003,.003,.003)
  for(const box of sweeps)whole.union(box.expandByVector(pad))
  for(const mesh of site.children){
    assert.ok(mesh instanceof Mesh)
    const idx=mesh.geometry.index!
    for(let i=0;i<idx.count;i+=3){
      const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
      if(mesh===base&&moving.has(a)){
        assert.ok(moving.has(b)&&moving.has(c))
        continue
      }
      local(mesh,a,tri.a)
      local(mesh,b,tri.b)
      local(mesh,c,tri.c)
      if(!whole.intersectsTriangle(tri))continue
      tri.getMidpoint(mid)
      const rope=mesh.name==='Shrine_Wash'&&Math.abs(mid.y-2.387-.244*(mid.x/1.415)**2)<.049
      const tab=mesh.name==='Kiosk_Wash'&&Math.abs(mid.y-2.377)<.047&&Math.abs(mid.z+.705)<.007
      for(const [j,box] of sweeps.entries()){
        if(!box.intersectsTriangle(tri))continue
        if(cloth&&tab&&j%6===0){
          anchors.add(2*Math.floor(j/6)+Number(mid.x> -1.763+.535*Math.floor(j/6)))
        }else if(!cloth&&rope&&j%5===0)anchors.add(Math.floor(j/5))
        else assert.fail('Unexpected contact on '+mesh.name+' sweep '+j+' near '+mid.toArray().join(','))
      }
    }
  }
  assert.equal(anchors.size,cloth?8:5)
  if(!cloth)return
  // The cut edges of adjacent panels can be at different heights. Test
  // any pair of vertical bands that overlap in Y, across all recorded poses.
  for(let s=0;s<3;s++)for(let a=0;a<6;a++)for(let b=0;b<6;b++){
    const left=sweeps[6*s+a],right=sweeps[6*(s+1)+b]
    assert.ok(!left.intersectsBox(right),'Adjacent hems can cross at '+s+','+a+','+b)
  }
}

const shops:Mesh[]=[]
for(const place of ground.sites){
  const template=templates[place.id],site=template.clone(true)
  site.position.copy(place.position)
  site.rotation.y=place.angle
  site.updateMatrixWorld(true)
  assert.equal(site.children.length,template.children.length)
  for(const [i,child] of site.children.entries()){
    const original=template.children[i] as Mesh
    assert.ok(child instanceof Mesh&&child.material===original.material)
    assert.equal(child.layers.mask,original.layers.mask)
    assert.equal(child.geometry.index,original.geometry.index)
    if(child.name!=='Kiosk_Print'&&child.name!=='Shrine_Wash')assert.equal(child.geometry,original.geometry)
  }
  if(place.id==='shelter')continue
  const cloth=place.id==='kiosk'
  const base=textile(template),mesh=textile(site)
  if(cloth)shops.push(mesh)
  const position=mesh.geometry.attributes.position as BufferAttribute
  const normal=mesh.geometry.attributes.normal as BufferAttribute
  const points=identify(base,cloth),moving=new Set(points.flatMap(p=>p.at))
  const span=cloth?105:12
  assert.equal(moving.size,cloth?1113:100)
  assert.ok(position.updateRanges.length===1&&normal.updateRanges.length===1)
  assert.equal(position.updateRanges[0].count,moving.size*3)
  for(const [i,a] of points.entries()){
    local(mesh,a.at[0],a.initial)
    if(cloth&&[2,12].includes(i%span))assert.ok(Math.abs(a.initial.z+.705)<.0001)
    if(!cloth&&i%span<2)assert.ok(a.initial.distanceTo(a.rest)<.000001)
  }

  const motion=Array.from({length:cloth?24:25},()=>new Box3())
  const v=new Vector3()
  let peak=0,error=0,stretch=0,sum=0,poses=0
  const energy:number[]=[]
  for(const weather of weathers){
    light.setWeather(weather)
    let squared=0
    for(let step=0;step<80*20;step++){
      light.uniforms.uClock.value=step/20
      site.updateMatrixWorld(true)
      poses++
      for(let i=0;i<points.length;i++){
        const {p,rest,at,initial}=points[i]
        local(mesh,at[0],p)
        for(const j of at){
          assert.ok(local(mesh,j,v).equals(p),'Split seam')
          assert.ok(Math.abs(v.fromBufferAttribute(normal,j).length()-1)<.0001)
        }
        const panel=Math.floor(i/span),k=i%span,row=Math.floor(k/(cloth?15:2))
        if(!row)assert.ok(initial.equals(p),'Free attachment')
        if(cloth){
          if(row){
            const u=points[i-15]
            error=Math.max(error,Math.abs(p.distanceTo(u.p)-initial.distanceTo(u.initial)))
          }
          if(k%15){
            const u=points[i-1]
            stretch=Math.max(stretch,Math.abs(p.distanceTo(u.p)/initial.distanceTo(u.initial)-1))
          }
        }else if(row){
          for(let j=i-(k%2)-2;j<i-(k%2);j++){
            error=Math.max(error,Math.abs(p.distanceTo(points[j].p)-rest.distanceTo(points[j].rest)))
          }
        }
        const bands=cloth?6:5
        if(row)motion[panel*bands+row-1].expandByPoint(p)
        if(row<bands)motion[panel*bands+row].expandByPoint(p)
        if(row===bands){
          const dz=p.z-rest.z
          peak=Math.max(peak,p.distanceTo(rest))
          squared+=dz*dz
          sum+=dz
        }
      }
    }
    energy.push(squared)
  }
  assert.ok(error<.000002,'Vertical stretch or lifted paper fold')
  assert.ok(stretch<.035,'Panel width change '+stretch)
  assert.ok(peak>.02&&peak<.064)
  assert.ok(place.s>2000?sum>0:sum<0,'Wind projected to the wrong side')
  assert.ok(energy[0]>Math.max(...energy.slice(1)),'Damp cloth should move less')
  clearance(template,base,moving,motion,cloth)

  // The renderer may call updateMatrixWorld repeatedly for probes and lights.
  const before=position.version
  site.updateMatrixWorld(true)
  assert.equal(position.version,before)
  const state=position.array.slice()
  site.visible=false
  light.uniforms.uClock.value=0
  site.updateMatrixWorld(true)
  assert.equal(position.version,before)
  site.visible=true
  site.updateMatrixWorld(true)
  assert.ok(!isDeepStrictEqual(position.array,state))
  light.uniforms.uClock.value=79.95
  site.updateMatrixWorld(true)
  assert.ok(isDeepStrictEqual(position.array,state))
  for(let i=0;i<position.count;i++)if(!moving.has(i)){
    assert.ok(local(mesh,i).distanceTo(local(base,i))<.000001,'Unexpected motion outside selected fabric')
  }
  console.log(`${place.id} ${place.s} — ${poses} poses, ${moving.size} fabric corners, `+
    `peak excursion ${millimetres(peak)}, wet RMS ${(Math.sqrt(energy[3]/energy[0])*100).toFixed(1)}%, `+
    `maximum seam error ${(error*1e6).toFixed(2)} µm, width variation ${(stretch*100).toFixed(1)}%.`)
}
assert.notEqual(shops[0].geometry,shops[1].geometry)
