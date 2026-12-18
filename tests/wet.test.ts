import {test,expect} from 'bun:test'
import {WetTreads, treadLength,treadWidth} from '../src/render/wet-treads'
import {createVehicle} from '../src/sim/vehicle'
import type {Track} from '../src/sim/types'
import {standingWater,deposition} from '../src/render/puddles'
import {WheelSpray} from '../src/render/wheelspray'
import {LightRig} from '../src/render/light'
import {Course,pointAt} from '../src/sim/course'
import {Scene,Vector3,Mesh,InstancedBufferGeometry} from 'three'

const road:Track={length:2800,sample:()=>({grade:0,bank:0,curvature:0,halfWidth:4.45})}
function water(f:WetTreads,x:number,s:number){
  const p=f.map.image
  const i=Math.floor((x/treadWidth+.5)*p.width)
  const j=Math.floor((s/treadLength-Math.floor(s/treadLength))*p.height)
  const offset=2*(j*p.width+i)
  return [p.data![offset],p.data![offset+1]]
}
function trace(s:number,x=0,rain=0){
  const player=createVehicle(s,x,20),treads=new WetTreads()
  treads.update(road,player,undefined,0,1,rain)
  for(let j=0;j<36;j++){
    player.s+=1/3
    treads.update(road,player,undefined,1/60,1,rain)
  }
  player.forward=0
  return {player,treads}
}

test('contact pressure removes water over both axles and piles it up at the shoulder of the tyre',()=>{
  const {treads:f}=trace(58)
  for(let s=60;s<68;s+=.032){
    for(const d of [-1,1]){
      expect(water(f,d*.807,s)[0]).toBeGreaterThan(215)
      expect(water(f,d*.942,s)[1]).toBeGreaterThan(54)
    }
    expect(water(f,0,s)).toEqual([0,0])
    expect(water(f,1.03,s)).toEqual([0,0])
  }
  // The front has cleared the film where the rear hasn't yet reached.
  expect(water(f,.802,71)[0]).toBe(255)
  expect(water(f,.802,72)).toEqual([0,0])
})
test('water returns quicker in rain, freezes in a photo, and leaves no upload behind once settled',()=>{
  for(const rain of [0,1]){
    const {player,treads:f}=trace(220,-1.55,rain)
    const a=water(f,-1.55-.815,230)
    for(let i=0;i<30;i++)f.update(road,player,undefined,0,1,rain)
    expect(water(f,-1.55-.815,230)).toEqual(a)
    for(let i=0;i<90;i++)f.update(road,player,undefined,1/60,1,rain)
    expect(water(f,-1.55-.815,230)[0]>0).toBe(!rain)
    for(let i=0;i<130;i++)f.update(road,player,undefined,1/60,1,rain)
    const uploads=f.map.version
    f.update(road,player,undefined,1/60,1,rain)
    expect(f.map.version).toBe(uploads)
    expect(f.map.image.data!.some(n=>n!==0)).toBe(false)
  }
})
test('a rival leaves a separate track, absent cars cannot connect two strokes',()=>{
  const f=new WetTreads(),a=createVehicle(101,-1.6,17),b=createVehicle(108,1.6,23)
  f.update(road,a,b,0,1,0)
  for(let i=0;i<23;i++){
    a.s+=.28
    b.s+=.38
    f.update(road,a,b,1/60,1,0)
  }
  expect(water(f,2.4,112)[0]).toBeGreaterThan(220)
  expect(water(f,-2.4,104)[0]).toBeGreaterThan(220)
  f.update(road,a,undefined,1/60,1,0)
  b.s+=5
  f.update(road,a,b,1/60,1,0)
  expect(water(f,2.4,119)).toEqual([0,0])
})
test('tyre positions rotate in a slide and spray stops under the gallery',()=>{
  const f=new WetTreads(),a=createVehicle(232,0,15)
  a.yaw=Math.PI/2
  f.update(road,a,undefined,0,1,0)
  a.lateral=.46
  f.update(road,a,undefined,1/30,1,0)
  for(const x of [-1.07,1.47])for(const s of [231.2,232.8])expect(water(f,x,s)[0]).toBe(255)
  const {treads}=trace(2075)
  expect(treads.map.image.data!.some(n=>n!==0)).toBe(false)
})
test('wet hollows grow in a shower and the roof protects both wheel paths',()=>{
  let deepest=0,shallow=0
  for(let s=285;s<446;s+=.053){
    const x=-2.4
    const rain=standingWater(x,s,1),damp=standingWater(x,s,.72)
    expect(rain).toBeGreaterThanOrEqual(damp)
    expect(standingWater(x,s,0)).toBe(0)
    if(rain>.99)deepest++
    if(damp>.99)shallow++
  }
  expect(deepest).toBeGreaterThan(shallow)
  expect(shallow).toBeGreaterThan(10)
  for(let s=2063;s<2101;s+=.25)for(const x of [-2.48,-.83,.83,2.48])expect(standingWater(x,s,1)).toBe(0)
  expect(deposition(.14,.5,.82,1.4)).toBeGreaterThan(.6)
  expect(deposition(0,2,.82,1.4)).toBe(0)
  expect(deposition(2,.3,.82,1.4)).toBe(0)
})
test('coarse water is finite, stops for photos and hits the banked road again',()=>{
  const scene=new Scene(),rig=new LightRig(scene,64),spray=new WheelSpray(rig)
  const p=new Course().sample(521)
  const geometry=(scene.getObjectByName('Displaced surface water') as Mesh<InstancedBufferGeometry>).geometry
  const start=new Vector3().copy(pointAt(p,1,.083))
  spray.release(3,start,p,.09,.98,p.sin,p.cos,27,3)
  spray.advance(1/60)
  const count=geometry.instanceCount
  expect(count).toBeGreaterThan(8)
  const origin=geometry.getAttribute('center')
  const y=origin.getY(0)
  spray.advance(0)
  expect(geometry.instanceCount).toBe(count)
  expect(origin.getY(0)).toBe(y)
  for(let i=0;i<100;i++)spray.advance(1/60)
  expect(geometry.instanceCount).toBe(0)
})
test('the ring cannot project a previous wake ahead in either direction or after a seek',()=>{
  for(const sign of [-1,1]){
    const f=new WetTreads(),a=createVehicle(100,-1.6,55*sign)
    for(let i=0;i<78;i++){
      a.s+=sign*3.7
      f.update(road,a,undefined,1/15,1,0)
      for(let j=3;j<31;j+=.7)expect(water(f,-2.4,a.s+j*sign)).toEqual([0,0])
    }
    a.s+=treadLength
    f.update(road,a,undefined,1/30,1,0)
    expect(f.map.image.data!.some(n=>n!==0)).toBe(false)
  }
  const {treads,player}=trace(60)
  treads.update(road,player,undefined,0,0,0)
  expect(treads.map.image.data!.some(n=>n!==0)).toBe(false)
})
