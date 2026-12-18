import {describe,expect,test} from 'bun:test'
import {Vector3} from 'three'
import {Course,pointAt} from '../src/sim/course'
import {createVehicle,stepVehicle} from '../src/sim/vehicle'
import {Chase,roadLimit} from '../src/render/chase'
import {step} from '../src/sim/stage'

const pass=new Course()
const rad=Math.PI/180

// These are digital inputs on the playable track, without a line follower,
// an instant yaw change or corrections from a driver after the tap.
const entries=[
  // turn, speed (km/h), entry past start (m), release before end (m), handbrake (s), lane
  [0,105,5,22,.125,0],[1,86,3,22,.125,0],[4,74,1,7,.2,0],
  [5,57,8,22,.2,0],[7,79,6,22,.125,0],[12,57,7,22,.125,0],
  [13,77,6,22,.125,0],[18,59,8,22,.2,0],[23,57,4,22,.125,-1.6],
]
describe('Kirimine pass with progressive steering',()=>{
  test.each(entries)('bend %i at %i km/h stays clear through entry, power and release',(index,speed,entry,release,tap,lane)=>{
    const bend=pass.bends[index]
    const direction=Math.sign(bend.angle)
    const car=createVehicle(bend.start+entry,lane*direction,speed/3.6)
    let peak=0,duration=0,contact=0
    for(let i=0;i<1200 && car.s<bend.end+8;i++){
      const pull=i*step<tap
      stepVehicle(car,{steer:car.s<bend.end-release?direction:0,throttle:pull?0:1,
        brake:0,handbrake:pull,response:'road'},pass,step)
      contact=Math.max(contact,car.impact)
      const drift=-direction*car.slip
      if(drift>.22)duration+=step
      peak=Math.max(peak,drift)
    }
    expect(contact).toBe(0)
    expect(car.s).toBeGreaterThanOrEqual(bend.end+8)
    expect(peak/rad).toBeGreaterThan(27)
    expect(peak/rad).toBeLessThan(46)
    expect(Math.abs(car.slip/rad)).toBeLessThan(12)
    expect(Math.abs((car.yaw+car.slip)/rad)).toBeLessThan(14)
    expect(duration).toBeGreaterThan(bend.radius<35?3:1)
    expect(Math.hypot(car.side,car.forward)*3.6).toBeGreaterThan(bend.radius<35?speed:speed*.86)
  })
})

describe('chase camera',()=>{
  test('the road-edge transition stays smooth and symmetric',()=>{
    for(let i=0;i<720;i++){
      const x=i/100
      const diff=roadLimit(x+.01)-roadLimit(x)
      expect(roadLimit(-x)).toBeCloseTo(-roadLimit(x),9)
      expect(diff>=0&&diff<=.010000001&&roadLimit(x)<3.76).toBe(true)
    }
  })
  test('a change in slip alone does not kick the framing or pump the zoom',()=>{
    const c=createVehicle(21,0,20)
    const p=pass.sample(c.s),v=pointAt(p)
    const pivot=new Vector3(v.x,v.y,v.z),eye=new Vector3(),look=new Vector3()
    const follow=new Chase()
    const place=(reset:boolean)=>follow.place(eye,look,pivot,c,pass,p,false,1/60,reset)
    const fov=place(true)
    const before=eye.clone()
    c.yaw=.68
    c.slip=-c.yaw
    c.forward=20*Math.cos(c.slip)
    c.side=20*Math.sin(c.slip)
    expect(place(false)).toBeCloseTo(fov,6)
    expect(before.distanceTo(eye)).toBeLessThan(.03)
    for(let i=0;i<120;i++)place(false)
    expect(before.distanceTo(eye)).toBeLessThan(1)
    expect(before.distanceTo(eye)).toBeGreaterThan(.3)
    c.yaw=c.slip=0
    place(true)
    expect(before.distanceTo(eye)).toBeLessThan(.0001)
  })
})
