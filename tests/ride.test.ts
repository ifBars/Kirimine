import {expect,test} from 'bun:test'
import {HeadMotion,Suspension,axleTravel,onStrips,stripeFrequency} from '../src/render/ride'
import {Course} from '../src/sim/course'
import {createVehicle,VEHICLE_SPEC} from '../src/sim/vehicle'

const course=new Course()
test('the rear axle follows the same displacement after one wheelbase',()=>{
  const car=createVehicle(82,-1.35,25),ride=new Suspension()
  const {wheelbase,frontAxle}=VEHICLE_SPEC
  for(let s=0;s<course.length;s+=.7){
    car.s=s
    ride.sample(course,car)
    const front=ride.heave+frontAxle*ride.pitch
    expect(Math.abs(ride.heave)).toBeLessThan(.008)
    expect(Math.abs(ride.pitch)).toBeLessThan(.0045)
    car.s+=wheelbase
    ride.sample(course,car)
    expect(ride.heave-(wheelbase-frontAxle)*ride.pitch).toBeCloseTo(front,7)
  }
})
test('the higher frequency surface coincides with the visible bands and stops at the shoulder',()=>{
  for(const b of course.bends.filter(b=>b.radius<37)){
    const s=(Math.floor((b.start-14)*stripeFrequency)+.5)/stripeFrequency
    expect(onStrips(course,s)).toBe(true)
    expect(onStrips(course,b.start)).toBe(false)
    expect(axleTravel(course,s,0,21)-axleTravel(course,s,0,20)).toBe(0)
    expect(axleTravel(course,s,0,0)).toBe(0)
    expect(Math.abs(axleTravel(course,s,3.8,21))).toBeLessThan(.005)
  }
})
test('head motion is speed gated, bounded and frame-rate independent',()=>{
  const car=createVehicle(415,0,23)
  const a=new HeadMotion(),b=new HeadMotion()
  for(const head of [a,b])head.update(car,course,80,0,true)
  car.slip=-.72;car.roll=-.085;car.pitch=-.079
  for(let i=0;i<12;i++)a.update(car,course,80,1/60,false)
  for(let i=0;i<24;i++)b.update(car,course,80,1/120,false)
  expect(a.x).toBeCloseTo(b.x,9)
  expect(a.z).toBeCloseTo(b.z,9)
  expect(a.yawOffset).toBeCloseTo(b.yawOffset,9)
  expect(a.x).toBeLessThan(0)
  expect(a.z).toBeLessThan(0)
  expect(a.yawOffset).toBeLessThan(-.09)
  expect(Math.abs(a.yawOffset)).toBeLessThan(.36)
  const paused=a.yawOffset
  car.slip=.94
  a.update(car,course,80,0,false)
  expect(a.yawOffset).toBe(paused)
  a.update(car,course,0,1/60,false)
  expect(Math.abs(a.yawOffset)+Math.abs(a.x)+Math.abs(a.z)+Math.abs(a.roll)).toBe(0)
  car.forward=0
  a.update(car,course,80,0,true)
  expect(Math.abs(a.yawOffset)).toBe(0)
})
