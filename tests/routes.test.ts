import {expect,test} from 'bun:test'
import {Course} from '../src/sim/course'
import {Stage,recordKey,step} from '../src/sim/stage'
import {Rival} from '../src/sim/rival'
import {createVehicle} from '../src/sim/vehicle'
import {AutoScale} from '../src/render/quality'
import {distantPavement} from '../src/render/road'
import {decode,encode,RemoteCar,validPose} from '../src/net/state'

test('Aoba keeps scores isolated and both rivals complete the gentler course',()=>{
  const valley=new Course('aoba'),expert=new Course()
  expect(valley.drop).toBeLessThan(expert.drop)
  expect(valley.bends.length).toBeLessThan(expert.bends.length)
  expect(Math.min(...valley.bends.map(b=>b.radius))).toBeGreaterThan(100)
  expect(new Stage(expert).run.recordKey).toBe(recordKey)
  const stage=new Stage(valley)
  const keys=new Set([recordKey,stage.run.recordKey])
  for(let i=0;i<4;i++){
    stage.start('practice',i)
    const t=stage.practice!
    expect(t.grid).toBeGreaterThan(0)
    expect(t.entry).toBeLessThan(t.release)
    expect(t.finish).toBeLessThan(valley.length)
    keys.add(stage.run.recordKey)
  }
  expect(keys.size).toBe(6)
  for(const skill of ['club','pro'] as const){
    const rival=new Rival(valley,skill)
    stage.start('attack')
    for(let i=0;i<180/step&&!stage.run.finished;i++)stage.update(step,rival.controls(stage.car,step))
    expect(stage.run.finished).toBe(true)
    expect(stage.collisions).toBe(0)
  }
})

test('distant road keeps both seams, the centreline and the full width without holes',()=>{
  for(const rows of [2,3,36,93]){
    const indices=distantPavement(rows)
    const used=new Set(indices)
    for(let i=0;i<15;i++){
      expect(used.has(i)).toBe(true)
      expect(used.has((rows-1)*15+i)).toBe(true)
    }
    for(let j=0;j<rows;j++)for(const i of [0,7,14])expect(used.has(j*15+i)).toBe(true)
    let area=0
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3)
      const y=(n:number)=>Math.floor(n/15)
      const twice=(b%15-a%15)*(y(c)-y(a))-(c%15-a%15)*(y(b)-y(a))
      if(twice<=0)throw Error('Inverted pavement triangle')
      area+=twice/2
    }
    expect(area).toBe(14*(rows-1))
    if(rows===93)expect(indices.length).toBeLessThan((rows-1)*14*3)
  }
})

test('automatic scale rewards sustained speed, ignores one hitch and responds to overload',()=>{
  const control=new AutoScale()
  let scale=.5,now=0
  const feed=(frames:number,ms:number)=>{
    for(let i=0;i<frames;i++)scale=control.sample(now+=ms,scale,false)
  }
  feed(400,16.7)
  expect(scale).toBe(.5)
  feed(100,16.7)
  expect(scale).toBe(.55)
  feed(1,100)
  expect(scale).toBe(.55)
  feed(18,55)
  expect(scale).toBe(.5)
  feed(80,55)
  expect(scale).toBe(.5)
  feed(600,16.7)
  expect(scale).toBe(.5)
  feed(3600,16.7)
  expect(scale).toBe(.75)
  feed(1,22000)
  expect(scale).toBe(.75)
})

test('a steady capped display does not push the GPU to the highest scales',()=>{
  const control=new AutoScale()
  let scale=control.sample(1,.65,true)
  expect(scale).toBe(.55)
  for(let i=1;i<2400;i++)scale=control.sample(1+i*1000/30,scale,true)
  expect(scale).toBe(.6)
})

test('duels use opposite lanes and never replace solo records',()=>{
  const stage=new Stage(new Course())
  const solo=stage.run
  stage.startOnline(true,3)
  expect(stage.car.lateral).toBeGreaterThan(stage.other!.lateral)
  expect(stage.run).not.toBe(solo)
  const inputs={steer:0,throttle:0,brake:0,handbrake:false}
  for(let i=0;i<360;i++)stage.update(step,inputs)
  expect(stage.phase).toBe('drive')
  expect(stage.elapsed).toBe(0)
  stage.menu()
  expect(stage.online).toBe(false)
  expect(stage.run).toBe(solo)
  expect(stage.other).toBeNull()
})

test('remote poses stay finite and take the shortest yaw path',()=>{
  const car=createVehicle(12,1.6,25)
  car.yaw=3.1
  const a=encode(car,.25,.75)
  expect(validPose(a)).toBe(true)
  expect(validPose(a.slice(1))).toBe(false)
  expect(validPose(a.map((v,i)=>i===0?NaN:v))).toBe(false)
  expect(validPose(a.map((v,i)=>i===0?99999:v))).toBe(false)
  const remote=new RemoteCar()
  remote.push(decode(a,0))
  remote.push(decode(encode({...car,s:14,yaw:-3.1},0,1),50))
  expect(remote.sample(115).car.s).toBe(13)
  expect(remote.sample(115).car.yaw).toBeCloseTo(Math.PI)
  remote.push(decode(encode({...car,s:45},0,0),100))
  expect(remote.sample(165).car.s).toBe(14)
  expect(remote.sample(195).car.s).toBe(45)
})

test('a same-speed rival stays alongside through the interpolation delay',()=>{
  const remote=new RemoteCar(),track=new Course('aoba')
  for(const ms of [0,50,100,150])
    remote.push(decode(encode(createVehicle(ms*.025,1.6,25),0,1),ms))
  expect(remote.display(150,0,track)!.car.s).toBeCloseTo(3.75)
  expect(remote.sample(150).car.s).toBeCloseTo(1.5)
  expect(remote.display(950,0,track)!.car.s).toBeCloseTo(7.5)
  expect(remote.display(2000,0,track)!.car.s).toBeCloseTo(7.5)
})
