import {
  Color, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  Object3D, Quaternion, Vector3,
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset} from '../../assets'
import {dialMax,indicatedSpeed,type SpeedUnit} from '../../sim/speed'
import {Course, clamp, pointAt} from '../../sim/course'
import type {Station} from '../../sim/course'
import type {Vehicle} from '../../sim/types'
import {readVehicleTelemetry,VEHICLE_SPEC,type VehicleTelemetry} from '../../sim/vehicle'
import type {LightRig} from '../light'
import {vec} from '../geometry'
import {Driver} from './driver'
import {Instruments} from './instruments'
import {Windscreen} from './windscreen'
import {optics} from './optics'
import {applyLivery} from './livery'
import {RollingSurfaces} from './contact'

import {calipers,finishes,type Setup} from '../../garage'
import {WheelSet} from './wheels'
import {AeroKit,bodyTravelScale} from './aero'
import {Popups} from './popup'
import {CarDepth} from './depth'
import {CarLod} from './lod'
import {Suspension} from '../ride'
import {PanelLighting} from '../probe'
import {automaticLamps,exposed} from '../weather'
import type {WheelExposure} from '../spokes'
export {finishes} from '../../garage'
export type ModelId='kaido'|'tsuru'
export const models={kaido:'Kaido RZ',tsuru:'Tsuru ZX'}
const loader = new GLTFLoader()
const sources = new Map<ModelId,Promise<Group>>()
export async function loadCar(id:ModelId) {
  if(!sources.has(id)){
    const promise=loader.loadAsync(asset('models/'+id+'.glb')).then(g=>g.scene)
    sources.set(id,promise)
    promise.catch(()=>sources.delete(id))
  }
  return sources.get(id)!
}
const basis=new Matrix4(), qYaw=new Quaternion(), yAxis=vec(0,1,0)
const right=vec(),up=vec(),back=vec()
export function orient(p:Station,yaw:number,q:Quaternion){
  right.set(p.cos,p.bank,p.sin).normalize()
  back.set(-p.sin,-p.grade,p.cos).normalize()
  up.crossVectors(back,right).normalize()
  right.crossVectors(up,back)
  q.setFromRotationMatrix(basis.makeBasis(right,up,back))
  q.multiply(qYaw.setFromAxisAngle(yAxis,-yaw))
}

type Wheel={hub:Object3D;spin:Object3D;sign:number;front:boolean;angle:number;omega:number}
export type Pose=Pick<Vehicle,'s'|'lateral'|'yaw'|'steer'>

export class CarView{
  readonly root=new Group()
  readonly shell:Object3D
  readonly cabin:Object3D
  private readonly steering:Object3D
  private readonly interiorTrim:Object3D[]=[]
  private readonly tach:Object3D
  private readonly speed:Object3D
  private readonly boost:Object3D
  private readonly wheels:Wheel[]=[]
  readonly mats=new Map<string,MeshStandardMaterial>()
  private readonly shade=new MeshBasicMaterial({color:0xa4e9ff,transparent:true,opacity:.245,depthWrite:false})
  readonly forward=vec()
  readonly side=vec()
  readonly normal=vec()
  private readonly driver?:Driver
  private readonly instruments?:Instruments
  private readonly windscreen?:Windscreen
  private readonly coverage={value:1}
  private readonly livery={value:0}
  private readonly rolling=new RollingSurfaces()
  readonly panels:PanelLighting
  private readonly alloys?:WheelSet
  private readonly aero?:AeroKit
  private readonly depth=new CarDepth()
  private lod?:CarLod
  private readonly popups?:Popups
  private readonly lampsOn={value:0}
  private lampBrake=0
  get lampLift():number { return this.popups?.lift??1 }
  private updateLamps(s:number,dt:number) {
    const on=automaticLamps(s,this.light.night,this.light.weather)
    this.lampsOn.value=on?1:0
    this.popups?.update(dt,on)
    const head=this.mats.get('Head'), tail=this.mats.get('Tail')
    if(head)head.emissiveIntensity=on?10:.43
    if(tail)tail.emissiveIntensity=(on?2.6:1.3)+this.lampBrake*5.6
  }
  settleLamps(s:number) { this.updateLamps(s,1) }
  private readonly suspension=new Suspension()
  constructor(source:Group,readonly light:LightRig,readonly isGhost=false,driverSource?:Group,readonly model:ModelId='kaido',
              wheelSource?:Group,aeroSource?:Group) {
    this.panels=new PanelLighting(light.probe,this.root.position,this.side,this.normal)
    const copy=source.clone(true)
    const get=(name:string)=>{
      const part=copy.getObjectByName(name)
      if(!part)throw new Error('Missing vehicle part '+name)
      return part
    }
    this.root.add(copy)
    this.shell=get('Body')
    if(model==='tsuru')this.popups=new Popups(this.shell,isGhost)
    this.cabin=get('Cabin')
    this.steering=get('Steering')
    // Piping, seams and switchgear are hidden behind the seats and glass
    // in the chase view. Keep upholstery, dash, windows and driver visible.
    this.interiorTrim.push(this.steering)
    for(const part of this.cabin.children)
      if(/^Cabin_(Welt|Shutline|Steel|Rubber)$/.test(part.name))this.interiorTrim.push(part)
    this.tach=get('Tach')
    this.speed=get('Speed')
    this.boost=get('Boost')
    for(const i of ['FL','FR','RL','RR']){
      this.wheels.push({hub:get('Hub_'+i),spin:get('Spin_'+i),sign:i[1]==='L'?-1:1,front:i[0]==='F',angle:0,omega:0})
    }
    copy.traverse(obj=>{
      if (!(obj instanceof Mesh))return
      const m = obj.material as MeshStandardMaterial
      if (isGhost) {
        if (!['Pearl','Glass','Tyre','Tail','Forged'].includes(m.name)) obj.visible=false
        obj.material=this.shade
        return
      }
      const key=m.name==='Caliper'&&obj.name.startsWith('Hub_')?'BrakePaint':
        m.name==='Steel'&&obj.name.startsWith('Spin_')?'Rotor':m.name
      if(!this.mats.has(key)){
        const clone=m.clone()
        clone.side=DoubleSide
        if(clone.name==='Glass'){
          clone.opacity=.82
          clone.roughness=.102
          clone.metalness=.44
          clone.depthWrite=false
        }
        if(clone.name==='Pearl'&&clone instanceof MeshPhysicalMaterial){
          clone.clearcoat=.94
          clone.clearcoatRoughness=.119
        }
        clone.forceSinglePass=true
        if(clone.name==='Leather'){
          clone.roughness=.715
          clone.metalness=.018
        }
        light.shadeCar(clone,true,this.coverage,!!obj.geometry.getAttribute('_cavity'),this.panels)
        optics(clone,model,this.lampsOn)
        if(clone.name==='Pearl')applyLivery(clone,this.livery)
        if(key==='Rotor'||key==='Tyre')this.rolling.apply(clone,model==='tsuru')
        this.mats.set(key,clone)
      }
      obj.material=this.mats.get(key)!
    })
    if(driverSource)this.driver=new Driver(driverSource,this.shell,this.steering,model,light,this.panels)
    if(!isGhost){
      if(wheelSource)this.alloys=new WheelSet(copy,wheelSource,light,this.coverage,this.panels)
      if(aeroSource)this.aero=new AeroKit(this.shell,aeroSource,model,light,this.coverage,this.panels,this.mats.get('Pearl')!)
      this.instruments=new Instruments(this.shell,model,light)
      const screen=this.windscreen=new Windscreen(this.shell,model,light,this.coverage)
      const glass=this.mats.get('Glass')!
      const compile=glass.onBeforeCompile
      glass.onBeforeCompile=(shader,renderer)=>{
        compile.call(glass,shader,renderer)
        const {axis,sweep}=screen.wipers.pane
        Object.assign(shader.uniforms,{
          uRake:{value:axis},uBlade:{value:sweep},uStroke:{value:screen.stroke},
        })
      }
    }
    if(!isGhost){
      this.lod=new CarLod(this.root)
      // Touch devices default to the compact Mobile view: simplify while loading,
      // not during the first seconds of a run.
      if(matchMedia('(pointer:coarse)').matches)this.lod.prepare()
    }
    // Establish the near opaque silhouette first. In the cockpit much of
    // the hillside is behind the dash, roof, pillars and the driver's arms.
    // Let depth testing reject those pixels before the expensive world pass.
    this.root.traverse(o=>{
      if(o instanceof Mesh&&!(o.material as MeshStandardMaterial).transparent)o.renderOrder=-2
    })
    light.scene.add(this.root)
  }
  paint(i:number,setup?:Setup) {
    this.livery.value=setup?.livery??0
    this.rolling.set(setup?.tune?.tyres,setup?.tune?.brakes)
    this.fade(1)
    const paint=this.mats.get('Pearl')
    if (paint)paint.color.setHex(finishes[i]?.value??finishes[0].value)
    if(paint instanceof MeshPhysicalMaterial){
      const satin=setup?.coat===2,metal=setup?.coat===1
      paint.roughness=satin?.57:metal?.29:this.model==='kaido'?.235:.185
      paint.metalness=metal?.69:satin?.18:this.model==='kaido'?.34:.37
      paint.clearcoat=satin?.34:metal?1:.94
      paint.clearcoatRoughness=satin?.45:metal?.078:.119
    }
    this.mats.get('BrakePaint')?.color.setHex(calipers[setup?.caliper??0].value)
    this.alloys?.set(setup?.wheel??0,setup?.rim??0)
    this.aero?.set(setup?.kit??0)
    if(!this.isGhost)this.depth.set(this.root,this.light.solid,setup?.wheel??0,setup?.kit??0)
  }
  wheelTarget(front:boolean,out:Vector3){
    const wheel=this.wheels[front?0:2]
    out.copy(wheel.hub.position)
    out.x-=.095
    return out.applyQuaternion(this.root.quaternion).add(this.root.position)
  }
  castShadow(visible:boolean){
    if(!this.isGhost)this.depth.assign(this.root,visible)
  }
  fade(v:number){
    if(this.coverage.value===v)return
    this.coverage.value=v
    this.driver?.fade(v)
  }
  ghost(opacity:number){this.shade.opacity=opacity}
  expose(target:WheelExposure,seconds:number,base:number){
    for(let i=0;i<4;i++){
      const w=this.wheels[i]
      target.sample(i+base,w.hub.matrixWorld.elements,w.omega,seconds)
    }
  }
  pose(track:Course,car:Pose,dt:number,drive?:Vehicle,brake=0,interior=false,unit:SpeedUnit='km/h',power?:VehicleTelemetry,spray=0,compact=false) {
    const p=track.sample(car.s)
    const at=pointAt(p,car.lateral)
    this.root.position.set(at.x,at.y+.005,at.z)
    orient(p,car.yaw,this.root.quaternion)
    this.forward.set(0,0,-1).applyQuaternion(this.root.quaternion)
    this.side.set(1,0,0).applyQuaternion(this.root.quaternion)
    this.normal.set(0,1,0).applyQuaternion(this.root.quaternion)
    this.panels.uniforms.uPanelOutside.value=exposed(car.s)
    const travel=this.suspension
    if(drive)travel.sample(track,drive)
    const heave=drive?travel.heave:0
    const lean=drive?drive.roll+travel.roll:0, dive=drive?drive.pitch+travel.pitch:0
    const scale=drive?bodyTravelScale(lean,dive,heave):1
    const roll=lean*scale, pitch=dive*scale
    this.shell.rotation.set(pitch,0,-roll,'ZXY')
    this.shell.position.set(-roll*.44,heave,-pitch*.44)
    const telemetry=power??(drive?readVehicleTelemetry(drive):null)
    const {wheelbase,frontAxle,wheelRadius,track:width}=VEHICLE_SPEC
    const tangent=Math.tan(car.steer)
    for(const w of this.wheels) {
      // Split the bicycle rack into two Ackermann angles. Correct the
      // distance rolled by the inner wheel on a tight forward or reverse arc.
      const lateral=w.sign*width*.5
      const steer=w.front?Math.atan2(tangent,1-lateral*tangent/wheelbase):0
      w.hub.rotation.set(0,(w.sign<0?Math.PI:0)-steer,.019,'YXZ')
      if(drive&&telemetry){
        const delta=drive.yawRate*lateral
        const rolling=w.front?(drive.forward-delta)*Math.cos(steer)+(drive.side+drive.yawRate*frontAxle)*Math.sin(steer):
          telemetry.wheelSpeed-delta*clamp(Math.abs(telemetry.wheelSpeed)/2)
        w.omega=rolling/wheelRadius
        w.angle=(w.angle-w.omega*dt)%(Math.PI*2)
        w.spin.rotation.x=w.angle*w.sign
      }
    }
    this.lampBrake=brake
    this.updateLamps(car.s,dt)
    if(this.isGhost)return
    const night=this.light.night
    const lit=(key:string,k:number)=>{
      const m=this.mats.get(key)
      if(m)m.emissiveIntensity=k
    }
    lit('BrakeBar',.04+brake*6)
    lit('Ruby',.12+.39*brake)
    lit('Amber',night?1.32:.32)
    lit('Reversing',drive?.gear===-1?3.6:0)
    lit('Instruments',night?1.42:.54)
    const glazing=this.mats.get('Glass')
    if(glazing)glazing.visible=!interior
    for(const part of this.interiorTrim)part.visible=!compact||interior
    this.lod?.use(compact&&!interior)
    this.steering.rotation.z=-car.steer*9.7
    const preview=drive&&!interior?track.sample(car.s+4+clamp(drive.forward,0,34)*.41).heading-p.heading:0
    this.driver?.pose(car.steer,interior,dt,drive,preview,brake,compact&&!interior)
    this.tach.rotation.z=2.32-4.64*clamp((drive?.rpm??900)/8500)
    this.speed.rotation.z=2.32-4.64*clamp(drive?indicatedSpeed(drive,unit)/dialMax(unit):0)
    this.boost.rotation.z=2.32-4.64*(telemetry?.boost??0)
    this.instruments?.update(drive,interior,unit)
    this.windscreen?.update(dt,drive?.forward??0,interior,this.panels.uniforms.uPanelOutside.value,spray)
  }
  dispose() {
    this.depth.clear()
    this.popups?.dispose()
    this.aero?.dispose()
    this.alloys?.dispose()
    this.root.removeFromParent()
    this.mats.forEach(m=>m.dispose())
    this.shade.dispose()
    this.driver?.dispose()
    this.instruments?.dispose()
    this.windscreen?.dispose()
  }
}
