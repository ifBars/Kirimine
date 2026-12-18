import {expect,test} from 'bun:test'
import {Matrix4,PerspectiveCamera,Quaternion,Vector3} from 'three'
import {Course,pointAt} from '../src/sim/course'
import {orient} from '../src/render/car/model'
import {TrackingCamera,trackingPoint} from '../src/render/tracking'
import {WheelExposure} from '../src/render/spokes'
import {Ground} from '../src/render/ground'

const road=new Course()
const rig=new TrackingCamera()

test('side and front tracking shots keep both kits in frame, including at full drift angle',()=>{
  const cam=new PerspectiveCamera(40,16/9,.072,4700)
  const subject={root:{position:new Vector3()},side:new Vector3(),normal:new Vector3(),forward:new Vector3()}
  const q=new Quaternion(),v=new Vector3()
  for(const aspect of [16/9,21/9,4/3,9/19]){
    cam.aspect=aspect
    let excursion=0,nearest=100
    for(let s=0;s<road.length;s+=4.5){
      const p=road.sample(s)
      for(const side of [-3.31,-.3,2.85]){
        const at=pointAt(p,side)
        subject.root.position.set(at.x,at.y,at.z)
        for(const yaw of [-.79,0,.82]){
          orient(p,yaw,q)
          subject.side.set(1,0,0).applyQuaternion(q)
          subject.normal.set(0,1,0).applyQuaternion(q)
          subject.forward.set(0,0,-1).applyQuaternion(q)
          rig.place(cam,subject,road,s)
          cam.updateMatrixWorld(true)
          nearest=Math.min(nearest,cam.position.distanceTo(subject.root.position))
          for(let i=0;i<8;i++){
            v.set(i&1?1:-1,i&2?1.364:.046,i&4?2.36:-2.36)
              .applyQuaternion(q).add(subject.root.position).project(cam)
            excursion=Math.max(excursion,Math.abs(v.x),Math.abs(v.y))
          }
        }
      }
    }
    expect(excursion).toBeLessThan(.935)
    expect(nearest).toBeGreaterThan(4.16)
  }
})

test('sight lines follow the road inside both barriers, including across the gallery',()=>{
  const ground=new Ground(road)
  const point=new Vector3()
  let xMax=0,minHeight=99,maxHeight=0
  for(let s=0;s<=road.length;s+=1.2){
    const a=trackingPoint(road,s)
    const b=trackingPoint(road,s+.1)
    if(a.cut===b.cut){
      expect(Math.abs(b.lateral-a.lateral)).toBeLessThan(.013)
      expect(Math.abs(b.height-a.height)).toBeLessThan(.005)
    }
    for(const side of [-3.35,3.35]){
      const on=pointAt(road.sample(s),side,.68)
      for(let i=0;i<=10;i++){
        const v=point.copy(on).lerp(a.position,i*.1)
        const {across,p}=ground.project(v.x,v.z)!
        xMax=Math.max(xMax,Math.abs(across))
        const height=v.y-p.y-across*p.bank
        minHeight=Math.min(height,minHeight)
        maxHeight=Math.max(height,maxHeight)
      }
    }
  }
  expect(xMax).toBeLessThan(4)
  expect(minHeight).toBeGreaterThan(.26)
  expect(maxHeight).toBeLessThan(3.15)
})

test('wheel exposure tracks each actual spindle angle and returns to zero on pause',()=>{
  const exposure=new WheelExposure()
  const h=new Matrix4().makeRotationY(Math.PI/4).setPosition(7,4,8)
  exposure.sample(3,h.elements,-47,1/120)
  expect(exposure.origin[3].toArray()).toEqual([7,4,8,1])
  expect(exposure.axis[3].x).toBeCloseTo(Math.SQRT1_2)
  expect(exposure.axis[3].z).toBeCloseTo(-Math.SQRT1_2)
  expect(exposure.axis[3].w).toBeCloseTo(47/120)
  exposure.sample(3,h.elements,47,0)
  expect(exposure.axis[3].w).toBe(0)
})
