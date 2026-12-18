import {describe,expect,test} from 'bun:test'
import {option,finishes,readSetup} from '../src/garage'
import {Course} from '../src/sim/course'
import {recordKey,Stage,step} from '../src/sim/stage'
import {readVehicleTune} from '../src/sim/vehicle'
import {stockTune,type Tune} from '../src/sim/tuning'

const track=new Course(),gas={steer:0,throttle:1,brake:0,handbrake:false}
const build:Tune={...stockTune,weight:2,engine:1,tyres:1,finalDrive:112,frontPsi:30,brakeBias:66}

describe('workshop to stage',()=>{
  test('legacy saves, invalid parts and out-of-bounds cosmetics recover independently',()=>{
    const baseline=readSetup()
    expect(baseline.tune).toEqual(stockTune)
    expect(option(5,finishes)).toBe(5)
    expect(option(11,finishes)).toBe(11)
    for(const corrupt of [99,-1,2.1,'0',true,null,{},NaN]){
      expect(option(corrupt,finishes,1)).toBe(1)
      const invalid=corrupt as number
      expect(readSetup({wheel:invalid,rim:invalid,livery:invalid,kit:invalid})).toEqual(baseline)
    }
    const west=readSetup({wheel:4,coat:2,rim:2,caliper:3,tune:{...build,rearPsi:70}})
    expect(west).toEqual({wheel:4,coat:2,rim:2,caliper:3,livery:0,kit:0,tune:{...build,rearPsi:38}})
    expect(readSetup({...west,kit:2,livery:3})).toMatchObject({kit:2,livery:3})
    west.tune.engine=2
    expect(readSetup().tune.engine).toBe(0)
  })

  test('modified setup applies to each event, stock rival and records stay separate',()=>{
    const s=new Stage(track)
    const tune={...build}
    s.start('club',0,tune)
    const tunedClock=s.run
    expect(s.modified).toBe(true)
    expect(s.run.recordKey).toBe(recordKey+':modified')
    expect(readVehicleTune(s.car)).toEqual(build)
    expect(readVehicleTune(s.other!)).toEqual(stockTune)
    tune.engine=0
    for(let i=0;i<720;i++)s.update(step,gas)
    expect(s.car.s).toBeGreaterThan(4)
    expect(s.recover()).toBe(true)
    expect(readVehicleTune(s.car)).toEqual(build)
    expect(readVehicleTune(s.other!)).toEqual(stockTune)
    expect(s.run.penalties).toBe(1)
    s.start('attack')
    expect(s.run.recordKey).toBe(recordKey)
    expect(readVehicleTune(s.car)).toEqual(stockTune)
    expect(s.modified).toBe(false)
    expect(s.run).not.toBe(tunedClock)
    s.start('drift',0,build)
    expect(s.run).toBe(tunedClock)
    expect(s.run.penalties).toBe(0)
    expect(readVehicleTune(s.car)).toEqual(build)
    s.start('practice',2,build)
    expect(s.run.recordKey).toBe(recordKey+':practice:2:modified')
    expect(readVehicleTune(s.car)).toEqual(build)
    s.start('practice',2)
    expect(s.run.recordKey).toBe(recordKey+':practice:2')
    expect(readVehicleTune(s.car)).toEqual(stockTune)
  })

  test('changing cosmetics alone stays in the stock class',()=>{
    const s=new Stage(track)
    const setup=readSetup({wheel:2,coat:1,rim:4,caliper:1})
    s.start('attack',0,setup.tune)
    expect(s.run.recordKey).toBe(recordKey)
    expect(s.modified).toBe(false)
  })
})
