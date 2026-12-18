import {
  BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, LOD, Matrix4,
  Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Texture, Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { asset } from '../../assets'
import type { Course } from '../../sim/course'
import type { LightRig } from '../light'
import { finishes, finishMaterial, lampGlow } from './finishes'
import { type Excluded, type Fixture, type Site, survey, mastExtension } from './survey'
import { buildWires } from './wires'
import { buildNetting } from './netting'
import { RoadMirrors, type ReflectRoadside } from './mirrors'

/** Convert each Blender fixture to a single indexed geometry with per-surface
 * response. The authored sign face and the reverse stay physically distinct. */
function template(source: Object3D, kind: Fixture, reversed: boolean, retain?: string[]) {
  const parent=source.getObjectByName(kind==='Crossing'?'Line':kind)
  if(!parent)throw new Error('Missing roadside model '+kind)
  const parts: BufferGeometry[]=[]
  const local=parent.matrixWorld.clone().invert()
  parent.traverse(child=>{
    if(!(child instanceof Mesh))return
    const mat=child.material as MeshStandardMaterial
    if(retain && !retain.includes(mat.name))return
    const part=child.geometry.clone() as BufferGeometry
    const world=new Matrix4().multiplyMatrices(local,child.matrixWorld)
    if(reversed && (kind==='Kirimine'||kind==='Yamaba')){
      world.premultiply(new Matrix4().makeScale(-1,1,1))
      // The mirrored cantilever changes handedness. Retain outward winding.
      const ix=part.index!
      for(let i=0;i<ix.count;i+=3){
        const a=ix.getX(i)
        ix.setX(i,ix.getX(i+1))
        ix.setX(i+1,a)
      }
    }
    part.applyMatrix4(world)
    const n=part.attributes.position.count
    // Extend the unobstructed shaft at gallery crossings, keeping the
    // hazard sleeve, plaque and the complete insulator rack at native size.
    if(kind==='Crossing'){
      const pos=part.attributes.position
      for(let i=0;i<n;i++){
        const y=pos.getY(i)
        pos.setY(i,y+mastExtension*Math.min(1,Math.max(0,(y-2.31)/3.82)))
      }
    }
    const type=finishes[mat.name]??0
    const paint=mat.color
    const colors=new Float32Array(3*n)
    for(let i=0;i<n;i++)paint.toArray(colors,3*i)
    part.setAttribute('color',new Float32BufferAttribute(colors,3))
    part.setAttribute('surface',new Float32BufferAttribute(new Float32Array(n).fill(type),1))
    if(!part.attributes.uv)part.setAttribute('uv',new Float32BufferAttribute(new Float32Array(n*2),2))
    // Reversing the ink turns warning arrows and keeps lettering readable
    // on the mirrored overhead assemblies. Stay within this atlas slot.
    if(reversed && type===1){
      const uv=part.attributes.uv
      let left=1,right=0
      for(let i=0;i<n;i++){
        left=Math.min(left,uv.getX(i))
        right=Math.max(right,uv.getX(i))
      }
      for(let i=0;i<n;i++)uv.setX(i,left+right-uv.getX(i))
    }
    parts.push(part)
  })
  const data=mergeGeometries(parts)
  if(!data)throw new Error('Invalid roadside batch '+kind)
  for(const part of parts)part.dispose()
  return data
}

function findPrint(root: Object3D): Texture {
  const sample=root.getObjectByName('Route_Graphic') as Mesh<BufferGeometry,MeshStandardMaterial>
  const atlas=sample?.material.map
  if(!atlas)throw new Error('Missing road sign artwork')
  atlas.anisotropy=8
  return atlas
}

export async function buildRoadside(rig: LightRig, course: Course, excluded: Excluded): Promise<ReflectRoadside> {
  const {scene}=await new GLTFLoader().loadAsync(asset('models/roadside.glb'))
  scene.updateMatrixWorld(true)
  const mirrors=new RoadMirrors(rig)
  const material=finishMaterial(rig,findPrint(scene),mirrors)
  const {fixtures,poles,fences}=survey(course,excluded)
  const root=new Group()
  root.name='Route 38 • fittings'
  const models=new Map<string,BufferGeometry>()
  const spacing=104
  const groups=new Map<number,Map<string,Site[]>>()
  const lights: Vector3[]=[]
  for(const spot of fixtures){
    const index=Math.floor(spot.s/spacing)
    let group=groups.get(index)
    if(!group){group=new Map();groups.set(index,group)}
    const id=spot.kind+(spot.reversed?'-reverse':'')
    if(!models.has(id))models.set(id,template(scene,spot.kind,spot.reversed))
    let row=group.get(id)
    if(!row){row=[];group.set(id,row)}
    row.push(spot)
    if(spot.kind==='Lantern'){
      lights.push(new Vector3(-2.128,6.191,0).applyMatrix4(spot.transform))
    }
  }

  const wires=buildWires(rig,course,poles,spacing)
  const nets=buildNetting(rig,fences,spacing)
  const postFrame=template(scene,'NetPost',false,['Weathered','Cast'])
  for(const [index,group] of groups){
    const p=course.sample((index+.5)*spacing)
    const sector=new LOD()
    sector.name='Route 38 • '+index
    sector.position.set(p.x,p.y+4,p.z)
    sector.layers.enable(1)
    const pack=new Group()
    pack.position.copy(sector.position).negate()
    for(const [id,sites] of group){
      const instances=new InstancedMesh(models.get(id)!,material,sites.length)
      instances.name=id
      for(const [i,spot] of sites.entries()){
        instances.setMatrixAt(i,spot.transform)
        if(spot.kind==='Mirror')mirrors.add(spot,instances)
        const s=course.sample(spot.s)
        // The glass reconstructs the road plane. XY points toward the
        // shoulder and its length carries the signed crossfall.
        const width=spot.side+s.bank
        instances.setColorAt(i,new Color(s.cos*width,s.sin*width,s.grade*spot.side))
      }
      instances.computeBoundingSphere()
      instances.layers.enable(1)
      if(id==='NetPost'){
        // Once the nearest clamp is over 35 m away, keep just the rolled
        // section and its gussets. Both levels use one instanced draw.
        const detail=new LOD()
        detail.layers.enable(1)
        const sphere=instances.boundingSphere!
        detail.position.copy(sphere.center)
        instances.position.copy(sphere.center).negate()
        const far=instances.clone()
        far.name='NetPostFar'
        far.geometry=postFrame
        far.visible=false
        detail.addLevel(instances,0)
        detail.addLevel(far,sphere.radius+35,.07)
        pack.add(detail)
      } else pack.add(instances)
    }
    const span=wires.get(index)
    if(span)pack.add(span)
    const fence=nets.get(index)
    if(fence)pack.add(fence)
    sector.addLevel(pack,0)
    sector.addLevel(new Group(),258,.08)
    root.add(sector)
  }
  const aura=new InstancedMesh(new PlaneGeometry(1,1),lampGlow(rig),lights.length)
  aura.name='Sodium scatter'
  for(const [i,l] of lights.entries()){
    aura.setMatrixAt(i,new Matrix4().makeTranslation(l.x,l.y,l.z))
  }
  aura.computeBoundingSphere()
  aura.renderOrder=5
  root.add(aura)
  rig.lamps.push(...lights)
  rig.scene.add(root)
  rig.invalidate()
  return mirrors.update
}
