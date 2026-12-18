import {test,expect,describe} from 'bun:test'
import {Course,random} from '../src/sim/course'
import {createVehicle} from '../src/sim/vehicle'
import {advect,createLeaf,floorUnder,stir,wakeOf} from '../src/render/leaf-motion'
import {windAt} from '../src/render/wind'
import {Ground} from '../src/render/ground'

const course=new Course()
const ground=new Ground(course)
const seed=(s:number,d:number,i=25)=>createLeaf({s,d,size:.12,color:0xd48131,angle:1},
  floorUnder(ground,course.sample(s),d),random(i))
const gust=(speed:number,wet:number)=>{
  const wake=wakeOf(createVehicle(385,0,speed),wet)
  let moved=0,energy=0
  for(let i=0;i<81;i++){
    const leaf=seed(383.4,(i-40)*.08,i*11771)
    if(!wake||!stir(leaf,wake))continue
    moved++
    energy+=leaf.vertical*leaf.vertical+leaf.along*leaf.along+leaf.across*leaf.across
  }
  return {moved,energy}
}

describe('Kirimine breeze',()=>{
  test('coherent between branches, persistent across freezes',()=>{
    const a=windAt(5,0,2,0)
    expect(a.distanceTo(windAt(5,0,2,0))).toBe(0)
    expect(a.distanceTo(windAt(5.1,0,2,0))).toBeLessThan(.06)
    expect(a.distanceTo(windAt(5,0,2.016,0))).toBeLessThan(.06)
    expect(a.distanceTo(windAt(5,0,5,0))).toBeGreaterThan(.2)
  })
  test('speed widens and lifts the wake, wet leaves have more inertia',()=>{
    const slow=gust(5,0),medium=gust(14,0),fast=gust(26,0),wet=gust(26,1)
    expect(gust(0,0).moved).toBe(0)
    expect(slow.moved).toBeLessThan(medium.moved)
    expect(medium.moved).toBeLessThan(fast.moved)
    expect(fast.moved).toBeGreaterThan(30)
    expect(fast.energy).toBeGreaterThan(medium.energy*1.8)
    expect(wet.moved).toBeLessThan(fast.moved)
    expect(wet.energy).toBeLessThan(fast.energy*.32)
  })
  test('the bow wave moves only loose leaves outside the front wing',()=>{
    const car=createVehicle(380,0,28),wake=wakeOf(car,0)!
    const left=seed(381,-1.61),right=seed(381,1.61)
    expect(stir(seed(381,0),wake)).toBe(false)
    expect(stir(left,wake)).toBe(true)
    expect(stir(right,wake)).toBe(true)
    expect(left.across).toBeLessThan(0)
    expect(right.across).toBeGreaterThan(0)
    expect(stir(left,wake)).toBe(false)
    expect(stir(seed(378.3,3.92),wake)).toBe(false)
  })
  test('the tail swings out during a slide while the wake follows the path',()=>{
    const car=createVehicle(120,0,20)
    car.yaw=.63
    car.slip=-.63
    car.forward=24*Math.cos(.63)
    car.side=-24*Math.sin(.63)
    const wake=wakeOf(car,0)!
    expect(wake.d).toBeLessThan(-.8)
    expect(wake.along).toBeCloseTo(1,6)
    expect(wake.across).toBeCloseTo(0,6)
    expect(stir(seed(118.5,-1.6),wake)).toBe(true)
  })
  test('leaf settles on the banked surface and can be picked up again',()=>{
    const c=createVehicle(180,0,27)
    const l=seed(178,-.83)
    expect(stir(l,wakeOf(c,0)!)).toBe(true)
    let height=0
    for(let i=0;i<660;i++){
      advect(l,ground,i/60,1/60,0,0)
      height=Math.max(height,l.y-l.terrain)
      expect(l.y).toBeGreaterThanOrEqual(l.terrain)
    }
    expect(l.air).toBe(false)
    expect(height).toBeGreaterThan(.06)
    expect(height).toBeLessThan(1.8)
    expect(l.y).toBeCloseTo(floorUnder(ground,course.sample(l.s),l.d),6)
    expect(l.pitch*l.pitch+l.roll*l.roll).toBe(0)
    c.s=l.s+1.6;c.lateral=l.d-.88
    expect(stir(l,wakeOf(c,0)!)).toBe(true)
    expect(l.count).toBe(2)
  })
  test('a roof intercepts a falling leaf outside the playable gallery',()=>{
    const l=seed(2081,1.2)
    l.air=true;l.y+=9
    advect(l,ground,1,1/60,0,0)
    expect(l.air).toBe(false)
    expect(l.rest).toBeGreaterThan(900)
  })
})
