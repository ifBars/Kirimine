import {expect,test} from 'bun:test'
import {Box3,Vector3} from 'three'
import {MapGrid,behindRidge} from '../src/render/spatial'
import {features,isLite,lite,presets,validGraphics,imageSize} from '../src/render/quality'

test('Lite is the touch default, with independent persisted overrides',()=>{
  expect(validGraphics('low',undefined,true)).toEqual(lite)
  expect(validGraphics('low')).toEqual(presets.low)
  expect(validGraphics('high',undefined,true)).toEqual(presets.high)
  const saved=validGraphics('low',{scale:.65},true)
  expect(saved.scale).toBe(.65)
  expect(isLite(saved)).toBe(true)
  for(const k of features){
    expect(saved[k]).toBe(false)
    const custom=validGraphics('low',{...lite,[k]:true},true)
    expect(custom[k]).toBe(true)
    expect(isLite(custom)).toBe(false)
  }
  expect(validGraphics('low',{scale:0,shadows:1 as any},true)).toEqual(lite)
  expect(imageSize(844,390,3,.5,4096,true)).toEqual({width:1266,height:585})
})
test('grid candidates include every in-range object across cell boundaries and resets',()=>{
  const items=Array.from({length:500},(_,i)=>({x:(i*197)%901-450,z:(i*59)%1200-1000}))
  const grid=new MapGrid(items,p=>p)
  for(const radius of [148,485,80,0,148])for(const eye of [{x:-48,z:-96},{x:0,z:0},{x:304,z:-901},items[0]]){
    const found=grid.nearby(eye,radius)
    const set=new Set(found)
    expect(set.size).toBe(found.length)
    for(const p of items)if(Math.hypot(p.x-eye.x,p.z-eye.z)<=radius)expect(set.has(p)).toBe(true)
  }
})
test('terrain occlusion requires an unbroken ridge above the full box in either direction',()=>{
  for(const swap of [true,false])for(const reverse of [true,false]){
    const h=new Float32Array(101*101)
    const point=(x:number,y:number,z:number)=>swap?new Vector3(z,y,x):new Vector3(x,y,z)
    const eye=point(reverse?90:10,2,50)
    const x=reverse?10:90
    const box=new Box3().setFromPoints([point(x-2,1,41),point(x+2,6,59)])
    const hidden=()=>behindRidge(eye,box,h,100,100,0,0,1)
    expect(hidden()).toBe(false)
    for(let i=43;i<=57;i++)for(let j=0;j<=100;j++)h[swap?i*101+j:j*101+i]=10
    expect(hidden()).toBe(true)
    box.max.y=30
    expect(hidden()).toBe(false)
    box.max.y=6
    for(let i=43;i<=57;i++)h[swap?i*101+53:53*101+i]=0
    expect(hidden()).toBe(false)
  }
})
