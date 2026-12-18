import {expect,spyOn,test} from 'bun:test'
import {Group,Scene,Vector3} from 'three'
import {Afterfire,flameEnergy} from '../src/render/afterfire'
import type {CarView} from '../src/render/car/model'
import {SoundEngine} from '../src/audio/sound'
import {createVehicle} from '../src/sim/vehicle'

test('the same Earshot event triggers the tuned exhaust even when muted',()=>{
  // SoundEngine normally seeds the overrun sequence from the clock. Keep
  // the same lift events on every run without changing the playback API.
  const clock=spyOn(Date,'now').mockReturnValue(0x5f12)
  let voice:SoundEngine
  try{voice=new SoundEngine()}finally{clock.mockRestore()}
  voice.setVolume(0)
  const car=createVehicle(0,0,26)
  car.rpm=6300
  const pedal={throttle:1,steer:0,brake:0,handbrake:false}
  let events=0
  for(let i=0;i<360;i++){
    pedal.throttle=i%120<42?1:0
    const gain=voice.update(car,pedal,1/60,'drive')
    expect(flameEnergy(gain,car.rpm,0)).toBe(0)
    if(gain>0){
      expect(pedal.throttle).toBe(0)
      expect(flameEnergy(gain,2800,2)).toBe(0)
      if(flameEnergy(gain,car.rpm,2)>.07)events++
    }
  }
  expect(events).toBeGreaterThan(0)
  expect(voice.update(car,pedal,1/60,'pause')).toBe(0)
})

test('the pulse uses the body transform, freezes for a photo and leaves no spill on a swap or reset',()=>{
  const scene=new Scene(),flash=new Afterfire(scene)
  const car={shell:new Group(),model:'kaido'} as CarView
  scene.add(car.shell)
  car.shell.position.set(13,1.6,-56)
  car.shell.rotation.set(.035,1.8,.03)
  flash.advance(car,1/60,1)
  scene.updateMatrixWorld()
  flash.illuminate()
  const expected=new Vector3(-.452,.184,2.413).applyMatrix4(car.shell.matrixWorld)
  const output=flash.spill.value
  expect(expected.distanceTo(new Vector3(output.x,output.y,output.z))).toBeLessThan(1e-6)
  expect(output.w).toBe(1)
  flash.advance(car,.041,0)
  flash.illuminate()
  const paused=output.clone()
  flash.advance(car,0,0)
  flash.illuminate()
  expect(output.equals(paused)).toBe(true)
  flash.advance(car,.079,0)
  expect(output.w).toBe(0)
  flash.advance(car,1/60,1)
  flash.illuminate()
  flash.advance({shell:new Group(),model:'tsuru'} as CarView,1/60,0)
  expect(output.w).toBe(0)
  flash.advance(car,1/60,.71)
  flash.clear()
  flash.illuminate()
  expect(output.w).toBe(0)
})
