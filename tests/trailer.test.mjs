import { describe, expect, test } from 'bun:test'
import { edit, total } from '../tools/trailer/timeline.mjs'
import { timeOf } from '../tools/trailer/rig.mjs'
import { course, performanceOf } from '../tools/trailer/performance.mjs'
import { makeGauge, measure } from '../tools/trailer/clearance.mjs'

const duel=edit.filter(q=>q.run==='duel')
const fps=24
describe('One More picture and sound clocks',()=>{
  test('the race stays on screen from the first vista through the last flyby',()=>{
    expect(total).toBe(65*fps)
    expect(new Set(edit.map(q=>q.id)).size).toBe(edit.length)
    let frame=0
    for(const shot of edit){
      expect(shot.at).toBe(frame)
      frame+=shot.n
      if(frame>14*fps && shot.at<58.5*fps)expect(shot.type).toBe('plate')
      if(shot.type!=='plate')continue
      const take=performanceOf(shot)
      expect(take.zero).toBeGreaterThanOrEqual(0)
      expect(take.zero+timeOf(shot,shot.n)).toBeLessThanOrEqual(take.duration+.001)
      for(let k=0;k<shot.n;k++)expect(timeOf(shot,k+1)).toBeGreaterThan(timeOf(shot,k))
    }
    expect(frame).toBe(total)
  })
  test('both cars keep the same clock through every camera angle of the hairpin',()=>{
    expect(duel[0].at).toBe(34*fps)
    let source=0,frame=duel[0].at,min=Infinity,angle=0,brake=false
    for(const q of duel){
      const shot=performanceOf(q)
      expect(q.at).toBe(frame)
      expect(shot.zero).toBeCloseTo(source,7)
      for(let j=0;j<q.n*5;j++){
        const {car,power,rival}=shot.sample(timeOf(q,j/5))
        min=Math.min(min,Math.hypot(car.forward,car.side)*3.6)
        angle=Math.max(angle,Math.abs(car.slip)*180/Math.PI)
        expect(car.impact+rival.impact).toBe(0)
        if(q.id==='bands' && power.braking>.5)brake=true
      }
      frame+=q.n
      source=shot.zero+timeOf(q,q.n)
    }
    const entry=performanceOf(duel[0]).sample(0).car
    expect(entry.forward*3.6).toBeGreaterThan(80)
    expect(min).toBeGreaterThan(50)
    expect(angle).toBeGreaterThan(38)
    expect(brake).toBe(true)
    expect(frame).toBe(46*fps)
  })
  test('the pass happens on the inside under drift, leaving room for both fitted bodies',async()=>{
    const gauge=await makeGauge()
    const take=performanceOf(duel[0])
    const {pass,smallest,when}=await measure(take,gauge)
    const alongside=duel.find(q=>q.id==='hold'),close=duel.find(q=>q.id==='skim')
    expect(take.sample(0).rival.s-take.sample(0).car.s).toBeGreaterThan(10)
    expect(pass.time).toBeGreaterThan(alongside.time)
    expect(pass.time).toBeLessThan(close.time)
    expect(pass.angle).toBeGreaterThan(38)
    expect(course.sample(pass.station).curvature).toBeLessThan(-.03)
    const pair=take.sample(pass.time)
    expect(pair.car.lateral).toBeLessThan(pair.rival.lateral-3)
    expect(when).toBeGreaterThan(close.time)
    expect(when).toBeLessThan(close.time+timeOf(close,close.n))
    expect(smallest).toBeGreaterThan(.105)
    expect(smallest).toBeLessThan(.225)
    const runout=await measure(performanceOf({run:'sprint'}),gauge)
    expect(runout.smallest).toBeGreaterThan(1)
  },15000)
  test('white is already ahead on every camera cut after the hairpin and stays there',()=>{
    const finish=edit.find(q=>q.id==='idle')
    for(const q of edit.filter(q=>q.at>=46*fps&&q.at<finish.at)){
      const take=performanceOf(q)
      for(let k=0;k<=q.n*5;k++){
        const {car,rival}=take.sample(timeOf(q,k/5))
        expect(car.s).toBeGreaterThan(rival.s+1.75)
      }
    }
  })
  test('the camera follows the same run past the beam and both drivers brake before the tunnel',()=>{
    const [overhead,follow,still,pass]=edit.slice(edit.findIndex(q=>q.id==='win'),-1)
    expect(follow.run).toBe(overhead.run)
    expect(overhead.time+timeOf(overhead,overhead.n)).toBeCloseTo(follow.time,8)
    const race=performanceOf(follow)
    const start=race.sample(0)
    expect(start.rival.s).toBeGreaterThan(course.length)
    const underpass=race.sample(timeOf(follow,follow.n))
    expect(underpass.rival.s).toBeGreaterThan(course.length+42)
    expect(underpass.car.forward).toBeLessThan(start.car.forward)
    expect(underpass.power.braking).toBeGreaterThan(.3)
    expect(underpass.rpower.braking).toBeGreaterThan(.3)
    expect(follow.eye2).toEqual(still.eye)
    expect(follow.fov2).toBe(still.fov)
    expect(follow.focus2).toBe(still.focus)
    expect(still.sky).toBe('rain')
    expect(still.night).toBe(true)
    expect(still.at).toBeLessThan(54.58*fps)
    const parked=performanceOf(still)
    expect(parked.sample(0).car.s).toBeCloseTo(0,2)
    expect(parked.sample(56.5-still.at/fps).power.braking).toBeGreaterThan(.25)
    const release=parked.sample(timeOf(still,still.n))
    expect(release.power.braking).toBe(0)
    expect(release.car.rpm).toBeGreaterThan(1100)
    expect(pass.at).toBe(57.5*fps)
    expect(pass.n).toBe(fps)
  })
  test('the eight hundredths in the dialogue agree with the margin on both runs',()=>{
    for(const [id,margin] of [['defeat',.08],['win',-.08]]){
      const shot=edit.find(q=>q.id===id)
      const run=performanceOf(shot)
      function beam(key){
        let low=0,high=shot.n
        expect(run.sample(0)[key].s).toBeLessThan(course.length)
        expect(run.sample(timeOf(shot,high))[key].s).toBeGreaterThan(course.length)
        for(let i=0;i<24;i++){
          const mid=(low+high)/2
          if(run.sample(timeOf(shot,mid))[key].s<course.length)low=mid
          else high=mid
        }
        return timeOf(shot,high)
      }
      expect(beam('car')-beam('rival')).toBeCloseTo(margin,2)
    }
  })
})
