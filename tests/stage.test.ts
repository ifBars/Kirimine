import {describe,expect,test} from 'bun:test'
import {Course} from '../src/sim/course'
import {Replay} from '../src/sim/replay'
import {RUN_RULES} from '../src/sim/run'
import {Stage,step} from '../src/sim/stage'
import {createVehicle} from '../src/sim/vehicle'

const course=new Course()
const go={throttle:1,brake:0,steer:0,handbrake:false}
const coast={...go,throttle:0}
const tick=(s:Stage,n:number)=>{for(let i=0;i<n;i++)s.update(step,go)}

describe('the stage clock and replay',()=>{
  test('the duel countdown moves neither car and an idle grid never starts',()=>{
    const stage=new Stage(course)
    stage.start('club')
    for(let i=0;i<50;i++)stage.update(.1,coast)
    expect(stage.phase).toBe('grid')
    expect(stage.recover()).toBe(false)
    tick(stage,359)
    expect(stage.phase).toBe('countdown')
    tick(stage,1)
    expect(stage.phase).toBe('drive')
    expect(stage.elapsed).toBe(0)
    expect(stage.run.seconds).toBe(0)
    expect(stage.car.s).toBe(0)
    expect(stage.other?.s).toBe(0)
    tick(stage,120)
    expect(stage.car.s).toBeGreaterThan(0)
    expect(stage.other!.s).toBeGreaterThan(0)
    expect(stage.run.seconds).toBeCloseTo(1,7)
  })

  test('a recovery advances the rival and race time while cutting out the penalty in the replay',()=>{
    const stage=new Stage(course)
    const replay=new Replay()
    stage.start('pro')
    tick(stage,360)
    const record=(s:Stage)=>replay.record(s,0)
    record(stage)
    const advance=(n:number)=>{for(let i=0;i<n;i++)stage.update(step,go,record)}
    advance(120)
    stage.car.lateral=1.1
    const station=stage.car.s,rival=stage.other!.s
    expect(stage.recover()).toBe(true)
    replay.record(stage,0,true)
    expect(stage.car.s).toBe(station)
    expect(stage.other!.s).toBeGreaterThan(rival+22)
    expect(stage.run.seconds).toBeCloseTo(1+RUN_RULES.recoverPenalty,6)
    expect(stage.elapsed).toBeCloseTo(1,6)
    advance(120)
    expect(replay.duration).toBeCloseTo(2,6)
    expect(replay.at(.999).car.forward).toBeGreaterThan(2)
    expect(replay.at(1.001).car.forward).toBeLessThan(.1)
    expect(replay.at(1.001).other!.s-replay.at(.999).other!.s).toBeGreaterThan(22)
    replay.start()
    replay.rate=2
    replay.time=.98
    expect(replay.advance(.05).cut).toBe(true)
    expect(replay.advance(.01).cut).toBe(false)
    replay.advance(3)
    expect(replay.playing).toBe(false)
    expect(stage.run.seconds).toBeCloseTo(2+RUN_RULES.recoverPenalty,6)
  })

  test('crossing the beam retains speed in the final frame and interpolates the finish time',()=>{
    const stage=new Stage(course),replay=new Replay()
    stage.start('attack')
    stage.car=createVehicle(course.length-.3,-1.6,25)
    replay.record(stage,0)
    stage.update(.1,go,s=>replay.record(s,0))
    expect(stage.phase).toBe('finish')
    expect(stage.car.s).toBe(course.length)
    expect(stage.run.seconds).toBeGreaterThan(step)
    expect(stage.run.seconds).toBeLessThan(step*2)
    expect(replay.at(replay.duration).car.forward).toBeGreaterThan(24)
    expect(Math.abs(stage.car.slip)).toBeLessThan(.02)
    expect(stage.recover()).toBe(false)
    stage.menu()
    expect(stage.elapsed).toBe(0)
    expect(stage.run.seconds).toBe(0)
    expect(stage.other).toBeNull()
  })
})
