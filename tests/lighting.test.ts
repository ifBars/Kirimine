import {expect,test} from 'bun:test'
import {Vector4} from 'three'
import {lampPose} from '../src/render/lamps'
import {automaticLamps,galleryLo,galleryHi,projectedLight} from '../src/render/weather'
import {listen} from '../src/audio/space'
import {Course} from '../src/sim/course'
import {createVehicle} from '../src/sim/vehicle'

test('the headlight pods have time to rise in clear weather at the covered section',()=>{
  expect(automaticLamps(0,false,'clear')).toBe(false)
  expect(automaticLamps(0,false,'shower')).toBe(false)
  expect(automaticLamps(0,true,'shower')).toBe(true)
  expect(automaticLamps(0,false,'rain')).toBe(true)
  expect(automaticLamps(0,false,'fog')).toBe(true)
  const rise=.61
  for(const speed of [4,21,36,48]){
    expect(automaticLamps(galleryLo-speed*rise,false,'clear')).toBe(true)
    expect(automaticLamps(galleryHi+speed*rise,false,'clear')).toBe(true)
  }
  for(const weather of ['clear','shower','fog','rain'] as const){
    let previous=projectedLight(1990,false,weather)
    for(let s=1990;s<2180;s+=.5){
      const value=projectedLight(s,false,weather)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
      expect(Math.abs(previous-value)).toBeLessThan(.03)
      if(!automaticLamps(s,false,weather))expect(value).toBe(0)
      if(s>galleryLo&&s<galleryHi)expect(value).toBeGreaterThan(.6)
      expect(projectedLight(s,true,weather)).toBe(1)
      previous=value
    }
  }
})

test('projectors follow the springs, the two cars have different lamp heights, and a shut lid blocks the beam',()=>{
  const mount=new Vector4()
  expect(lampPose(mount,true,0,0,0).w).toBe(0)
  expect(lampPose(mount,true,0,0,.5).w).toBe(0)
  let last=0
  for(let i=0;i<=100;i++){
    lampPose(mount,true,0,0,i/100)
    expect(mount.w).toBeGreaterThanOrEqual(last)
    expect(mount.z).toBeLessThanOrEqual(0)
    last=mount.w
  }
  expect(last).toBe(1)
  expect(mount.y).toBeCloseTo(.691)
  expect(lampPose(mount,false,0,0,0).y).toBeCloseTo(.472)
  expect(mount.w).toBe(1)
  expect(lampPose(mount,false,-.003,-.031).y).toBeLessThan(.42)
  expect(mount.z).toBeLessThan(0)
  expect(lampPose(mount,false,.003,.026).y).toBeGreaterThan(.515)
})

test('a rolling microphone stays at driving speed and places the opponent on the correct side of the picture',()=>{
  const road=new Course(),car=createVehicle(15,0,24)
  const right=createVehicle(15,2.3,24)
  const exterior=listen(road,car,true,'chase',right,.8)
  const front=listen(road,car,true,'tracking',right,.8)
  expect(exterior.rivalPan).toBeGreaterThan(0)
  expect(front.rivalPan).toBeLessThan(0)
  expect(front.doppler).toBe(1)
  expect(front.engineHeight).toBeGreaterThan(0)
  car.s=right.s=134
  const rear=listen(road,car,true,'tracking',right,.8)
  expect(rear.rivalPan).toBeGreaterThan(0)
  expect(rear.engineHeight).toBeLessThan(0)
  expect(rear.distance).toBeGreaterThan(.5)
  expect(rear.rivalDoppler).toBeCloseTo(1)
})
