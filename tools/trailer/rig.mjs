// Offline cinema rig, loaded by the local development build only. A shot is
// integrated over both the entrance pupil and time, in scene-linear light.
import {Vector3 as V,Matrix4} from 'three'
import {pointAt,clamp} from '../../src/sim/course.ts'
import {readSetup} from '../../src/garage.ts'
import {presets} from '../../src/render/quality.ts'
import {performanceOf,course} from './performance.mjs'
import {listen} from '../../src/audio/space.ts'

const lerp=(a,b,x)=>a+(b-a)*x
const smooth=x=>x*x*(3-2*x)
const rad=Math.PI/180
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t))
const vec=v=>new V(v.x,v.y,v.z)
const road=(s,d=0,h=0)=>vec(pointAt(course.sample(s),d,h))
export const frameRate=24
export function timeOf(spec,f){
  const u=clamp(f/spec.n)
  if(!spec.speedMap)return f/frameRate*(spec.speed??1)
  const m=spec.speedMap
  let dt=0
  for(let j=1;j<m.length;j++){
    const [a,v]=m[j-1],[b,w]=m[j],p=clamp((u-a)/(b-a))
    dt+=(b-a)*(v*p+(w-v)*p*p*p*(1-.5*p))
  }
  return dt*spec.n/frameRate
}
function rig(q,snap,scene,t){
  const {camera:cam,player}=scene,{root,side,normal,forward}=player
  const u=clamp(t/q.n),k=q.ease?smooth(u):u
  const pick=(key,def)=>q[key+'2']!=null?lerp(q[key]??def,q[key+'2'],k):q[key]??def
  const moving=(key,def)=>q[key+'2']?mix(q[key]??def,q[key+'2'],k):q[key]??def
  const {car:c,rival:r}=snap
  function point([x,y,z],space) {
    if(space==='world')return new V(x,y,z)
    if(space==='horizon')return cam.position.clone().add(new V(x,y,z))
    if(space==='fixed')return road(z,x,y)
    if(space==='road')return road(c.s+z,x,y)
    if(space==='line')return road(c.s+z,c.lateral+x,y)
    if(space==='pair')return road((c.s+r.s)*.5+z,(c.lateral+r.lateral)*.5+x,y)
    if(space==='other')return road(r.s+z,r.lateral+x,y)
    return root.position.clone().addScaledVector(normal,y).addScaledVector(side,x).addScaledVector(forward,z)
  }
  const e=moving('eye'),a=moving('aim')
  if(e)cam.position.copy(point(e,q.space))
  if(a){
    const a1=point(a,q.target??'car')
    cam.up.set(0,1,0).lerp(normal,q.bank??.11).normalize()
    if(q.up)cam.up.set(...q.up).normalize()
    cam.lookAt(a1)
    if(q.focus==null)scene.lens.film.focus=cam.position.distanceTo(a1)
  }
  cam.fov=pick('fov',cam.fov)
  const shake=q.shake??.35,sec=t/frameRate
  const j=(rate,p=0)=>Math.sin(sec*rate+p)*.45+Math.sin(sec*rate*2.31+1.39*p)*.23+Math.sin(sec*rate*.418+4.2*p)*.71
  cam.rotateY(rad*(pick('pan',0)+j(23,3)*.048*shake))
  cam.rotateX(rad*(pick('tilt',0)+j(39,1)*.086*shake))
  cam.rotateZ(rad*(pick('roll',0)+j(12,5)*.14*shake))
  cam.updateProjectionMatrix()
  if(!a||q.focus!=null)scene.lens.film.focus=pick('focus',12)
  scene.lens.film.stop=q.stop??2
  scene.lens.exposure=pick('light',1)
}
const rng=n=>()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)

// Integrate the small gaps between shutter samples in screen space. Resolve
// both moving bodies in their own previous transform. A roadside camera then
// sees the car streak past it, and a door-mounted lens keeps that door crisp.
function shutter(p){
  const m=p.lens.composite,u=m.uniforms
  u.filmInterval={value:0}
  for(const key of ['toPlayer','toOther'])u[key]={value:new Matrix4()}
  m.fragmentShader=m.fragmentShader
    .replace('uniform float speedBlur,','uniform mat4 toPlayer,toOther; uniform float filmInterval; uniform float speedBlur,')
    .replace('if(speedBlur>.01','if(filmInterval>.001')
    .replace('if(body&&quality>.5)','vec3 oldWorld=body?(toPlayer*vec4(world,1.)).xyz:world; if(body&&quality>.5)')
    .replace('body=body||rival;', 'if(rival&&!body)oldWorld=(toOther*vec4(world,1.)).xyz; body=body||rival;')
    .replace('previousVP*vec4(world,1.)','previousVP*vec4(oldWorld,1.)')
    .replace('tex)*speedBlur;', 'tex)*filmInterval;')
    .replace('mix(.23,1.,outer)*min(1.,.041','min(1.,.026')
    .replace('if(!body&&pixels>1.15','if(pixels>1.45')
    .replace('min(quality>1.?11.:7.,ceil(.48*pixels)+1.)','min(17.,ceil(.65*pixels)+1.)')
    .replace('for(int i=0;i<11;i++)','for(int i=0;i<17;i++)')
    .replace('float valid=smoothstep(.6,.93,nearby/distanceZ);','float valid=smoothstep(.7,.95,min(nearby/distanceZ,distanceZ/nearby));')
  m.needsUpdate=true
  const now=new Matrix4(),old=[new Matrix4(),new Matrix4()]
  return scale=>{
    u.filmInterval.value=scale
    for(const [i,obj] of [p.player,p.opponent].entries()){
      if(!obj)continue
      obj.root.updateMatrix()
      now.copy(obj.root.matrix)
      u[i?'toOther':'toPlayer'].value.copy(old[i]).multiply(now.clone().invert())
      old[i].copy(now)
    }
  }
}
export function init({mode,width,height}){
  const g=window.game
  g.lost=true
  const p=g.pass,full=mode==='master',pre=mode==='preview'
  const tier=full?'ultra':pre?'high':'auto'
  p.configure(tier,{...presets[tier],scale:1,aa:full?'msaa':pre?'msaa':'off',reflections:full?'ultra':'high',vegetation:full?'ultra':'high'})
  p.speedUnit='km/h'
  p.lens.photo=true
  const sampleShutter=shutter(p)
  const size=[p.canvas.width,p.canvas.height]
  if(size.join('x')!==width+'x'+height)throw Error('Capture dimensions changed '+size)
  const original=Math.random
  let shot,perf,previous,peak,gap,gl=0,records=[],fxAt,model
  const snapAt=f=>perf.sample(timeOf(shot,f))
  function place(f,dt=0,snap=false){
    const q=shot,s=snapAt(f),{car:c,power:v,rival:r,rpower:w}=s
    if(!snap){
      peak=Math.max(c.impact,r?.impact??0,peak)
      if(r)gap=Math.min(gap,Math.max(Math.abs(r.s-c.s)/4.55,Math.abs(r.lateral-c.lateral)/1.97))
    }
    // Separate the fixed-rate emission of rubber/smoke and shutter integration.
    const tick=Math.floor((perf.zero+timeOf(q,f))*120)
    for(let j=fxAt+1;j<=tick;j++){
      const frame=perf.frames[j]
      if(frame)p.fx.sample(frame.car,1/120)
    }
    fxAt=tick
    p.position(c,dt,q.view||'wide',snap,q.brake??v.braking,v)
    rig(q,s,p,f)
    if(r){
      // Gameplay clears a trailing rival from the player's chase camera.
      // The film has its own mounts and must see the entire pursuing car.
      const gameMode=p.lastMode
      p.lastMode='film'
      try{p.rival(c,dt,r,false,w.braking)}finally{p.lastMode=gameMode}
      if(!p.opponent.root.visible)throw Error('Obscured rival in '+q.id+' at '+f)
      // At grazing distance the non-contact game starts to dither one
      // car. These two paths have already passed the swept hull test.
      if(p.light.uniforms.uRivalStrength.value<1){
        p.opponent.fade(1)
        p.light.uniforms.uRivalStrength.value=1
      }
    }else p.hideRival()
    if(q.unseen)p.player.root.visible=false
    return s
  }
  function render(f,dt,snap,interval=0){
    place(f,dt,snap)
    const pulse=shot.flame!=null&&f>=shot.flame&&previous<shot.flame?1:0
    sampleShutter(interval)
    p.draw(dt,interval,perf.zero+timeOf(shot,f),pulse)
    previous=f
  }
  const prepare=q=>{
    shot=q;model=q.model||'kaido'
    Math.random=rng(31059+(q.seed||0))
    perf=performanceOf(q)
    if(perf.zero+timeOf(q,q.n) > perf.duration+.001)throw Error(q.id+' overrun by '+(perf.zero+timeOf(q,q.n)-perf.duration))
    if(perf.zero<0)throw Error(q.id+' before first tick')
    p.fx.clear();p.hideRival()
    p.select(model,q.paint??(model==='tsuru'?1:0),readSetup({kit:model==='tsuru'?0:1,wheel:model==='tsuru'?0:3,rim:1,...q.finish}))
    p.environment(q.sky??'clear',!!q.night)
    p.t=(q.clock??8)+perf.zero
    p.lens.cut()
    p.lastMode=''
    p.player.settleLamps(snapAt(0).car.s)
    previous=-1
    fxAt=Math.max(-1,Math.floor(perf.zero*120)-80)
    records=[];peak=0;gap=10000
  }
  // Warm up lenses, lights, particles and mirrors before the first frame.
  window.setupTake=q=>{
    prepare(q)
    const settle=full?12:pre?7:4
    const start=-Math.min(settle,perf.zero*24/(q.speed||1))
    fxAt=Math.max(-1,Math.floor((perf.zero+timeOf(q,start))*120)-1)
    for(let j=0;j<settle;j++){
      const f=start*(1-j/settle)
      const dt=j?timeOf(q,f)-timeOf(q,previous):0
      p.lens.samples=0
      render(f,dt,!j)
    }
    return [perf.zero,perf.duration]
  }
  window.filmFrame=(frame,testSamples)=>{
    const q=shot,M=testSamples??(full?(q.samples||12):pre?4:1)
    const shutter=(q.shutter??172)/360
    // Retain the light meter between frames, clear only the plate accumulator.
    p.lens.samples=0
    for(let j=0;j<M;j++){
      const f=frame+.5+((j+.5)/M-.5)*shutter
      const dt=Math.max(0,timeOf(q,f)-timeOf(q,previous))
      const exposure=timeOf(q,f+shutter/M)-timeOf(q,f)
      render(f,dt,false,M===1||dt===0?0:Math.min(1.18,1.045*exposure/dt))
    }
    const s=snapAt(frame+.5),c=s.car,r=s.rival
    const pos=p.camera.position.clone(),axis=p.camera.getWorldDirection(new V())
    const v=p.player.root.position.clone().sub(pos)
    const eye=pos.toArray().map(x=>+x.toFixed(4)),dist=v.length()
    const x=p.player.root.position.clone().addScaledVector(p.player.normal,.65).project(p.camera)
    const rec={frame,source:perf.zero+timeOf(q,frame+.5),s:c.s,s2:r?.s,v:Math.hypot(c.side,c.forward),rpm:c.rpm,
      slip:c.slip,gear:c.gear,brake:s.power.braking,eye,axis:axis.toArray(),dist,center:x.toArray(),lift:p.player.lampLift}
    records.push(rec)
    if(frame===0||frame%8===7||frame===q.n-1)gl||=p.renderer.getContext().getError()
    return p.canvas.toDataURL('image/jpeg',full?.993:pre?.969:.943).split(',')[1]
  }
  window.endTake=()=>{
    const error=gl||p.renderer.getContext().getError()
    Math.random=original
    return {records,peak,gap,gl:error}
  }
  // Source the two engines, gearbox, rubber and weather from the in-game
  // Earshot mix. Map each recording to the exact retime curve of its picture.
  window.audioTrace=(q,pad)=>{
    prepare(q)
    const fs=60,N=Math.ceil(q.n*fs/frameRate)+pad*2
    const trace=[]
    const cam=p.camera
    for(let i=0;i<N;i++){
      const f=(i-pad)*frameRate/fs,u=clamp(f,0,q.n)
      const src=timeOf(q,u)+(f-u)/frameRate*(q.speed??1)
      const {car:c,power:v,rival:r,rpower:w}=perf.sample(src)
      p.position(c,1/fs,q.view||'wide',!i,v.braking,v)
      rig(q,{car:c,power:v,rival:r},p,u)
      const ear=listen(course,c,model==='kaido',q.view||'chase',r||null,w?.throttle||0,1,p.light.uniforms.uRain.value)
      const delta=p.player.root.position.clone().sub(cam.position)
      const dist=delta.length()
      // Position the microphone in the road for an actual passing Doppler.
      if(q.space==='fixed'||q.mic==='road'){
        const s=course.sample(c.s)
        const axial=(delta.x*s.sin-delta.z*s.cos)/Math.max(1,dist)
        ear.distance=clamp(5.45/Math.hypot(dist,1),.078,1.09)
        ear.doppler=clamp(343/(343+axial*Math.hypot(c.forward,c.side)),.82,1.22)
        ear.pan=clamp(delta.dot(new V(1,0,0).applyQuaternion(cam.quaternion))/dist,-1,1)*.74
        ear.engineHeight=clamp(-axial,-.55,.71)
        if(r){
          const dir=road(r.s,r.lateral,.45).sub(cam.position),d=dir.length()
          ear.rivalGain=.76*clamp(5.5/Math.hypot(d,1),.07,1.06)
          ear.rivalPan=.74*clamp(dir.dot(new V(1,0,0).applyQuaternion(cam.quaternion))/d,-1,1)
          ear.rivalDoppler=343/(343+(dir.x*s.sin-dir.z*s.cos)/Math.max(1,d)*r.forward)
        }
      }
      if(q.mic==='nose')ear.engineHeight=.85
      trace.push({car:c,power:v,listen:ear})
    }
    window.trackAudio=trace
    Math.random=original
  }
  return size
}
