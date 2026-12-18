/** Chassis pose checks on the actual lower surfaces of both cars and four kits. */
import assert from 'node:assert/strict'
import {Matrix4, Mesh, Object3D, Vector3} from 'three'
import {bodyTravelScale} from '../../src/render/car/aero'
import {createVehicle, setVehicleTune, stepVehicle} from '../../src/sim/vehicle'
import {stockTune} from '../../src/sim/tuning'
import type {Controls, Track} from '../../src/sim/types'

type Floor = {x:number,y:number,z:number}[]
const identity=new Matrix4()

// Longitudinal sign selects the end which dips. A point closer to the road,
// farther out and farther toward that end is always the first to touch.
function envelope(assemblies:Object3D[],sign:number) {
  const floor:Floor=[]
  for(const assembly of assemblies) for(const m of assembly.children) {
    if (!(m instanceof Mesh)) continue
    m.updateMatrix()
    assert.ok(m.matrix.equals(identity))
    const pos=m.geometry.attributes.position
    for(let i=0;i<pos.count;i++) {
      const x=Math.abs(pos.getX(i)),y=pos.getY(i),z=pos.getZ(i)*sign
      if (floor.some(p=>p.x>=x && p.y<=y && p.z>=z)) continue
      for(let j=floor.length-1;j>=0;j--) {
        const p=floor[j]
        if (p.x<=x && p.y>=y && p.z<=z) {
          floor[j]=floor[floor.length-1]
          floor.pop()
        }
      }
      floor.push({x,y,z})
    }
  }
  return floor
}

function height(floor:Floor,roll:number,pitch:number,heave:number) {
  const sy=Math.cos(roll)*Math.cos(pitch)
  const sx=Math.abs(Math.sin(roll)),sz=Math.cos(roll)*Math.abs(Math.sin(pitch))
  let low=Infinity
  for(const q of floor) low=Math.min(low,q.y*sy-q.z*sz-q.x*sx)
  return low+.005+heave
}

const flat:Track={
  length:10000,
  sample:()=>({curvature:0,bank:0,grade:0,halfWidth:300}),
}
const drive=(throttle:number,brake:number,steer:number,handbrake=false):Controls=>
  ({throttle,brake,steer,handbrake})
const cases=[
  ()=>drive(0,1,0),
  (t:number)=>drive(.62,0,.7*Math.sin(2*t)),
  (t:number)=>drive(.25,0,t>.55?.73:0),
  (t:number)=>drive(0,.7,t>.3?.54:0),
  ()=>drive(0,1,.49),
  (t:number)=>t<.48?drive(1,0,.38):drive(0,1,.78),
  (t:number)=>drive(.65,0,.75,t>.3&&t<.95),
]

export function checkTravel(assemblies:Object3D[]) {
  const front=envelope(assemblies,-1), rear=envelope(assemblies,1)
  const lean=new Vector3()
  let sweep=Infinity
  for(const heave of [-.011,0,.011]) for(let i=-20;i<=20;i++) for(let j=-20;j<=20;j++) {
    const roll=i*.0075,pitch=j*.005
    const f=bodyTravelScale(roll,pitch,heave)
    assert.ok(f>0 && f<=1)
    // The actual ZXY transform, including the local root's 5 mm lift.
    const floor=pitch<0?front:rear
    const rotation=new Matrix4().makeRotationZ(-roll*f).multiply(new Matrix4().makeRotationX(pitch*f))
    for(const p of floor) {
      lean.set(p.x*(roll>0?1:-1),p.y,p.z*(pitch<0?-1:1)).applyMatrix4(rotation)
      sweep=Math.min(sweep,lean.y+.005+heave)
    }
  }
  assert.ok(sweep>.00199,'Suspension stop missed the local road plane')
  let stock=Infinity,raw=Infinity,loaded=Infinity
  for(const soft of [false,true]) for(const controls of cases) {
    const car=createVehicle(300,0,25)
    if(soft) setVehicleTune(car,{...stockTune,suspension:75,engine:2,weight:2,brakes:2,tyres:2})
    for(let i=0;i<240;i++) {
      stepVehicle(car,controls(i/120),flat,1/120)
      const {roll,pitch}=car
      const f=bodyTravelScale(roll,pitch,0)
      const floor=pitch<0?front:rear
      const low=height(floor,roll,pitch,0)
      if (soft) {
        raw=Math.min(raw,low)
        loaded=Math.min(loaded,height(floor,roll*f,pitch*f,0))
      } else {
        assert.equal(f,1,'Unnecessary change to stock suspension motion')
        stock=Math.min(stock,low)
      }
    }
  }
  assert.ok(loaded>=raw && stock>.002 && loaded>.002)
  const mm=(v:number)=>(v*1000).toFixed(1)
  console.log('Flat-road clearance in mm, stock',mm(stock),'soft',mm(raw),'with stop',mm(loaded),
              'full attitude sweep',mm(sweep))
}
