import {test,expect} from 'bun:test'
import {Course} from '../src/sim/course'
import {VEHICLE_SPEC,createVehicle} from '../src/sim/vehicle'
import {Suspension,onStrips} from '../src/render/ride'
import {lids,repairedTravel,roadworks,workRow,workId} from '../src/render/roadworks'
import {galleryLo,galleryHi} from '../src/render/weather'

const road=new Course()
const works=roadworks(road)

test('repairs have a consistent recipe over every intersecting road triangle',()=>{
  expect(roadworks(road)).toEqual(works)
  for(const [i,a] of works.entries()){
    expect(Math.abs(a.x)+a.w).toBeLessThan(3.52)
    if(i)expect(a.s-works[i-1].s-a.h-works[i-1].h).toBeGreaterThan(3.6)
    for(let s=Math.floor(a.s-a.h);s<=Math.ceil(a.s+a.h);s++){
      const row=workRow(works,s)
      expect(row[4]).toBe(workId[a.kind])
      expect(row.slice(0,4)).toEqual([a.x,a.s,a.w,a.h])
      expect(onStrips(road,s)).toBe(false)
    }
  }
})

test('all five markings fit the descending lane and end outside the gallery',()=>{
  const signs=works.filter(a=>a.kind==='limit')
  expect(signs.length).toBe(5)
  for(const a of signs){
    expect(a.x+a.w).toBeLessThan(-.15)
    expect(a.x-a.w).toBeGreaterThan(-3.51)
    expect(a.s+a.h<galleryLo||a.s-a.h>galleryHi).toBe(true)
    expect(repairedTravel(road,a.s,a.x)).toBe(0)
  }
})

test('the wheel over each lid loads first, then the rear, with no kick in the other lane',()=>{
  const {track,wheelbase,frontAxle}=VEHICLE_SPEC
  const motion=new Suspension()
  for(const [s,x] of lids){
    const sign=Math.sign(x)
    const car=createVehicle(s-frontAxle,x-sign*track*.5,16)
    motion.sample(road,car)
    expect(motion.roll*sign).toBeGreaterThan(.0008)
    const front=motion.roll
    car.s+=wheelbase
    motion.sample(road,car)
    expect(motion.roll).toBeCloseTo(front,9)
    car.lateral*=-1
    motion.sample(road,car)
    expect(motion.roll).toBe(0)
    expect(repairedTravel(road,s,x)).toBeCloseTo(-.0037,7)
  }
})
