import {describe,expect,test} from 'bun:test'
import {PerspectiveCamera,Vector3} from 'three'
import {Course,pointAt} from '../src/sim/course'
import {createVehicle,stepVehicle,readVehicleTelemetry} from '../src/sim/vehicle'
import {Stage,recordKey,step} from '../src/sim/stage'
import {drivingCue,hairpins} from '../src/sim/practice'
import {formatSpeed,indicatedSpeed,speedIn} from '../src/sim/speed'
import {Chase,defaultFraming,framing,roadShutter,speedPerspective} from '../src/render/chase'
import {headroom} from '../src/render/camera'
import type {Track} from '../src/sim/types'

const pass=new Course()
const flat:Track={length:500,sample:()=>({halfWidth:50,curvature:0,bank:0,grade:0})}
const deg=180/Math.PI

describe('slow manoeuvres',()=>{
  test.each([1,-1])('a full-lock rolling circle in gear %i fits the road',sign=>{
    const c=createVehicle(200,0)
    c.gear=sign
    let length=0,rotation=0
    for(let i=0;i<720;i++){
      const pedal=Math.min(1,Math.max(0,.05+(3-sign*c.forward)*.8))
      const stop=Math.min(1,Math.max(0,(sign*c.forward-3)*.27))
      stepVehicle(c,{steer:1,throttle:sign>0?pedal:stop,brake:sign>0?stop:pedal,handbrake:false},flat,step)
      if(i<480)continue
      length+=step*Math.hypot(c.forward,c.side)
      rotation+=step*c.yawRate*sign
    }
    expect(sign*readVehicleTelemetry(c).wheelSpeed).toBeGreaterThan(2)
    expect(c.steer*deg).toBeGreaterThan(45)
    expect(length/rotation).toBeGreaterThan(2.45)
    expect(length/rotation).toBeLessThan(2.85)
  })
  // Swap BOTH keys on each leg. No pre-positioning the front wheels,
  // respawns, wall assists or hard-coded changes to gears or velocities.
  for(const s of [2800,2076,305,2517])for(const direction of [-1,1]){
    test('forward, reverse, forward at '+s+' m turning '+(direction<0?'left':'right'),()=>{
      const c=createVehicle(s,-1.6*direction),gears=[c.gear]
      const cam=new PerspectiveCamera(60,16/9,.03,4500),follow=new Chase()
      const target=new Vector3(),pivot=new Vector3(),pt=new Vector3()
      let leg=0,stop=0,maxExtent=0,maxScreen=0,peakHit=0,peakHeight=0
      for(let i=0;i<480;i++){
        const angle=(360+direction*c.yaw*deg)%360
        if(leg===0&&angle>45&&angle<90)leg=1
        if(leg===1&&angle>99&&c.gear<0)leg=2
        if(leg===2&&angle>=173&&c.gear>0){leg=3;stop=i+15}
        const input={throttle:Number(leg!==1),brake:Number(leg===1),
          steer:leg===3?0:leg===1?-direction:direction,handbrake:false}
        stepVehicle(c,input,pass,1/60)
        if(gears.at(-1)!==c.gear)gears.push(c.gear)
        peakHit=Math.max(peakHit,c.impact)
        const p=pass.sample(c.s),v=pointAt(p,c.lateral)
        pivot.set(v.x,v.y,v.z)
        cam.fov=follow.place(cam.position,target,pivot,c,pass,p,false,1/60,!i)
        cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld()
        const ds=(cam.position.x-p.x)*p.sin-(cam.position.z-p.z)*p.cos
        const across=(cam.position.x-p.x)*p.cos+(cam.position.z-p.z)*p.sin
        peakHeight=Math.max(peakHeight,cam.position.y-p.y-p.grade*ds-p.bank*across-headroom(p.s+ds))
        const h=p.heading+c.yaw
        for(const x of [-.87,.87])for(const z of [-2.2,2.2])for(const y of [.12,1.02]){
          const dx=x*Math.cos(h)-z*Math.sin(h),dz=x*Math.sin(h)+z*Math.cos(h)
          const w=dx*p.cos+dz*p.sin
          maxExtent=Math.max(maxExtent,Math.abs(c.lateral+w))
          pt.set(dx,y+(dx*p.sin-dz*p.cos)*p.grade+w*p.bank,dz).add(pivot).project(cam)
          maxScreen=Math.max(maxScreen,Math.abs(pt.x),Math.abs(pt.y))
        }
        if(stop&&i===stop)break
      }
      expect(stop).toBeGreaterThan(0)
      expect(stop/60).toBeLessThan(7)
      expect(gears).toEqual([1,-1,1])
      expect(peakHit).toBe(0)
      expect(maxExtent).toBeLessThan(pass.sample(s).halfWidth)
      expect(Math.abs(Math.abs(c.yaw*deg)-180)).toBeLessThan(4)
      expect(maxScreen).toBeLessThan(.97)
      expect(peakHeight).toBeLessThan(.06)
    })
  }
})

describe('speed cues',()=>{
  test('indicated speed measures actual velocity even when sideways or reversing',()=>{
    expect(speedIn(24.5872,'mph')).toBeCloseTo(55,8)
    expect(indicatedSpeed({forward:0,side:24.5872},'mph')).toBeCloseTo(55,8)
    expect(indicatedSpeed({forward:-4,side:3},'km/h')).toBe(18)
    expect(formatSpeed(88.51,'mph')).toBe('55 mph')
    expect(formatSpeed(88.51,'km/h')).toBe('89 km/h')
  })
  test('the lens opens and drops at speed, with time-based exposure',()=>{
    const view=(mph:number,zoom=100)=>{
      const c=createVehicle(388,0,mph*.44704),p=pass.sample(c.s)
      const pivot=new Vector3(p.x,p.y,p.z),eye=new Vector3(),aim=new Vector3()
      const fov=new Chase().place(eye,aim,pivot,c,pass,p,false,1/60,true,framing({speedZoom:zoom}))
      const ds=(eye.x-p.x)*p.sin-(eye.z-p.z)*p.cos
      return {fov,y:eye.y-p.y-p.grade*ds,t:roadShutter(c,1/60)/60,fast:roadShutter(c,1/144)/144}
    }
    const a=view(20),b=view(55)
    expect(b.fov-a.fov).toBeGreaterThan(10)
    expect(a.y-b.y).toBeGreaterThan(.31)
    expect(b.t).toBeGreaterThan(a.t)
    expect(b.fast).toBeCloseTo(b.t,9)
    expect(view(0).t).toBe(0)
    expect(view(55,0).fov).toBe(view(0).fov)
    expect(speedPerspective(99)).toBeCloseTo(1,8)
  })
  test('seat and lens adjustments are bounded for old or invalid saves',()=>{
    expect(framing()).toEqual(defaultFraming)
    expect(framing({seatHeight:99,seatForward:-44,speedZoom:Infinity,lensOffset:NaN})).toEqual({...defaultFraming,seatHeight:3})
    expect(framing({seatHeight:-2,seatForward:8,speedZoom:107,lensOffset:10})).toEqual({seatHeight:-2,seatForward:8,speedZoom:105,lensOffset:10,headMotion:80})
    expect(framing({headMotion:-60}).headMotion).toBe(0)
    expect(framing({headMotion:125}).headMotion).toBe(100)
  })
})

describe('guided practice on the real pass',()=>{
  for(const response of ['smooth','road','sport'] as const){
    test.each(Array.from({length:hairpins},(_,i)=>i))('turn %i on '+response+' with a ten-frame handbrake tap',index=>{
      const stage=new Stage(pass)
      stage.start('practice',index)
      const turn=stage.practice!,cues=new Set<string>()
      let entry=0,release=0
      for(let tick=0;tick<780&&!stage.run.finished;tick++){
        const cue=drivingCue(turn,stage.car)
        cues.add(cue)
        // 11 frames of reaction at 60 Hz. No lateral feedback or throttle corrections.
        if(!entry&&cue==='turn')entry=tick+11
        if(!release&&cue==='release')release=tick+11
        const steer=entry&&tick>=entry&&(!release||tick<release)?turn.direction:0
        stage.update(1/60,{throttle:1,brake:0,steer,handbrake:!!steer&&tick<entry+10,response})
      }
      expect([...cues]).toEqual(['approach','turn','hold','release','exit'])
      expect(stage.phase).toBe('finish')
      expect(stage.run.recordKey).toBe(recordKey+':practice:'+index)
      expect(stage.car.s).toBe(turn.finish)
      expect(stage.run.score).toBeGreaterThan(200)
      expect(turn.touches).toBe(0)
      expect(turn.driftTime).toBeGreaterThan(3)
      expect(turn.exitSpeed).toBeGreaterThan(turn.entrySpeed)
      expect(Math.abs(stage.car.slip)).toBeLessThan(.1)
      expect(stage.recover()).toBe(false)
      stage.start('attack')
      expect(stage.practice).toBeNull()
      expect(stage.car.s).toBe(0)
      expect(stage.run.recordKey).toBe(recordKey)
      expect(stage.run.seconds).toBe(0)
    })
  }
})
