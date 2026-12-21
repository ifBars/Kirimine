import type {Game} from '../src/main'
import {Rival} from '../src/sim/rival'
import {createVehicle} from '../src/sim/vehicle'
import {mobile} from '../src/render/quality'

declare global {
  interface Window {phoneBuild:string; reportPhone:(data:object)=>Promise<unknown>}
}

const spread=(v:number[])=>{
  if(!v.length)return null
  const s=[...v].sort((a,b)=>a-b),at=(p:number)=>+s[Math.floor((s.length-1)*p)].toFixed(1)
  return [at(.5),at(.95),at(1)]
}
// Object counts expose anything that accumulates during a run.
function countScene(pass:{scene?:{traverse:(f:(o:{visible:boolean})=>void)=>void}}){
  let objects=0,visible=0
  pass.scene?.traverse(o=>{objects++;if(o.visible)visible++})
  return {objects,visible}
}

// Only imported by the dedicated phone build. Time actual draws, including
// skips, without screen readbacks. Render one bounded pass per build.
export function testPhone(game:Game){
  const {pass,stage,prefs}=game
  const banner=document.createElement('button')
  banner.style.cssText='position:fixed;bottom:3%;left:50%;transform:translateX(-50%);z-index:30;font:bold 14px system-ui;color:white;background:#0b0e12e8;padding:10px 14px;border-bottom:3px solid #ff4925;text-align:center'
  document.body.append(banner)
  const report=window.reportPhone
  const pilot=new Rival(stage.track,'pro')
  const params=new URLSearchParams(location.search)
  const rain=params.has('rain'),cap30=params.has('cap30')
  // ?scale=0.7 pins the resolution so a run can separate resizes from other slowdowns.
  const fixed=Number(params.get('scale'))||0
  // ?rest skips rendering for 20 s after segment 3 without reloading: a quick
  // recovery points at GPU throttling, no recovery at state built up in the page.
  const rest=params.has('rest')
  let restUntil=0
  // Default: once throttled, toggle one effect per segment between baseline segments.
  // Every segment replays the same stretch, so scene load stays constant. ?drive runs
  // the ordinary six-segment descent instead.
  const ablate=!params.has('drive')&&!params.has('quick')
  // Round 1 (throttled, 70%): TAA ~3 ms, bloom ~2.5 ms, grass ~3.7 ms, particles ~1.6 ms,
  // and only ~13 ms from halving pixels. This round asks whether draw calls dominate:
  // the player car is 81 calls and 214k triangles.
  // Round 4: each mobile surface path against its full desktop path, all at the
  // throttled floor. 'all full' vs 'all mobile' first, then one surface at a time
  // switched back to full against the all-mobile baseline.
  type Step=Partial<typeof mobile>&{hideCar?:boolean,fullCar?:boolean,fullShade?:boolean,fullSurfaces?:boolean,fullFoliage?:boolean}
  const allFull:Step={fullShade:true,fullSurfaces:true,fullFoliage:true}
  const steps:[string,Step][]=[['warm',{}],['warm',{}],['warm',{}],
    ['all full',allFull],['all mobile',{}],['all full',allFull],['all mobile',{}],
    ['full car shading',{fullShade:true}],['all mobile',{}],
    ['full world',{fullSurfaces:true}],['all mobile',{}],
    ['full foliage',{fullFoliage:true}],['all mobile',{}]]
  let hideCar=false,fullCar=false,fullShade=false
  // Round 2: hiding the car saved 57 -> 51 ms (calls cost no more than triangles).
  // Round 3 compares the compact-view car LOD against the full car.
  const lod=(pass.player as unknown as {lod?:{use:(c:boolean)=>void}}).lod
  if(lod){const use=lod.use.bind(lod);lod.use=c=>use(c&&!fullCar)}
  const ablateScale=fixed||.7
  const apply=(i:number)=>{
    const {hideCar:hide,fullCar:full,fullShade:shade,fullSurfaces,fullFoliage,...patch}=steps[i][1]
    pass.fullFoliage=!!fullFoliage
    fullShade=!!shade
    hideCar=!!hide
    fullCar=!!full
    prefs.graphics={...mobile,scale:ablateScale,...patch}
    pass.configure(prefs.quality,prefs.graphics,fullSurfaces)
    stage.car=createVehicle(310,-1.5,18)
  }
  const segments=params.has('quick')?1:ablate?steps.length:6
  const job=(rain?'Rainy cockpit':'Chase')+(cap30?' · 30 FPS':' · Mobile')+(fixed?' · fixed '+fixed:'')+(rest?' · rest':'')+(ablate?' · ablation':'')
  const draw=pass.draw.bind(pass)
  const timings:number[]=[]
  let last=0,start=0,calls=0,tris=0,active=false,segment=0,finished=false,stopped=false
  let lock:WakeLockSentinel|undefined
  async function keepAwake(){
    if(!navigator.wakeLock||document.hidden)return
    try{
      lock=await navigator.wakeLock.request('screen')
      if(!active)void lock.release()
    }catch{/* Power saving or an insecure context can deny this. */}
  }
  const stop=(reason:string,complete=false)=>{
    active=false
    finished=true
    if(!complete){stopped=true;clearInterval(poll)}
    void lock?.release()
    if(game.page==='race')game.act('pause')
    banner.textContent=reason
    banner.disabled=stopped
  }
  const run=()=>{
    if(finished||active||document.hidden)return
    if(innerWidth<innerHeight){
      banner.textContent='Turn the phone sideways to test'
      return
    }
    active=true
    void keepAwake()
    Object.assign(prefs,{event:'attack',muted:true,touch:true,cap30,adaptive:!fixed&&!ablate,blur:false,ghost:false,
      graphics:fixed?{...mobile,scale:fixed}:{...mobile},quality:'low',view:rain?'driver':'chase'})
    if(ablate)prefs.graphics={...mobile,scale:ablateScale}
    pass.configure(prefs.quality,prefs.graphics)
    pass.environment(rain?'rain':'clear',rain)
    game.act('drive')
    stage.car=createVehicle(310,-1.5,18)
    start=performance.now()
    banner.textContent=job+' · warming up · Stop'
    void report({event:'start',job,route:stage.track.id})
  }
  banner.onclick=()=>stop('Stopped · Reload to test again')
  window.addEventListener('resize',()=>{
    if(!active)run()
    else if(innerWidth<innerHeight)stop('Orientation changed · Reload to test again')
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&active)stop('Interrupted · Reload to test again')
    else run()
  })
  pass.canvas.addEventListener('webglcontextlost',()=>{
    stop('Graphics interrupted')
    void report({event:'context-lost'})
  })
  game.input.poll=()=>pilot.controls(stage.car,1/60)
  // CPU time spent submitting each frame. Rising intervals with flat CPU time
  // point at the GPU (or the compositor); rising CPU time points at script work.
  const cpu:number[]=[],submit:number[]=[]
  let frameStart=0
  const raf=window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame=cb=>raf(t=>{frameStart=performance.now();cb(t)})
  pass.draw=(...args)=>{
    const now=performance.now()
    if(restUntil){
      if(now<restUntil)return
      restUntil=0;last=0;start=now
      cpu.length=submit.length=0
    }
    const hidden:{visible:boolean}[]=[]
    if(fullShade)pass.player.panels.compact.value=false
    if(hideCar)pass.player.root.traverse(o=>{if(o.visible){o.visible=false;hidden.push(o)}})
    draw(...args)
    for(const o of hidden)o.visible=true
    const end=performance.now()
    if(active&&last&&frameStart){cpu.push(end-frameStart);submit.push(end-now)}
    if(!active)return
    if(game.page!=='race'){stop('Interrupted · Reload to test again');return}
    if(now-start<2800)return
    if(!last){last=now;start=now-2800;return}
    timings.push(now-last)
    last=now
    const stats=pass.renderer.info.render
    calls+=stats.calls;tris+=stats.triangles
    const elapsed=now-start-2800
    const n=timings.length,fps=Math.round(10000*n/elapsed)/10
    if(n%12===1)banner.textContent=(segment+1)+'/'+segments+' · '+fps+' FPS · Stop'
    if(elapsed<15000)return
    segment++
    timings.sort((a,b)=>a-b)
    const pct=(p:number)=>+timings[Math.floor((n-1)*p)].toFixed(1)
    void report({event:'result',job,segment,step:ablate?steps[segment-1][0]:undefined,fps,frames:n,elapsed,ms:[pct(.5),pct(.95),pct(.99),pct(1)],
      over25:timings.filter(x=>x>25).length,over40:timings.filter(x=>x>40).length,
      calls:Math.round(calls/n),triangles:Math.round(tris/n),width:pass.canvas.width,height:pass.canvas.height,
      scale:pass.scale,metres:Math.round(stage.car.s),
      cpu:spread(cpu),submit:spread(submit),
      memory:{...pass.renderer.info.memory,programs:pass.renderer.info.programs?.length??0},
      scene:countScene(pass)})
    cpu.length=submit.length=0
    if(segment===segments||!ablate&&stage.car.s>stage.track.length-450){
      stop('Complete · Waiting for the next build · Stop',true)
      return
    }
    calls=tris=0
    timings.length=0
    start=now-2800
    if(ablate){apply(segment);last=0;start=now}
    if(rest&&!ablate&&segment===3){
      restUntil=now+20000
      banner.textContent='Resting 20 s · Stop'
      void report({event:'rest',seconds:20})
    }
  }
  let failures=0
  const poll=setInterval(async()=>{
    if(stopped||document.hidden)return
    try{
      const response=await fetch('./revision',{cache:'no-store',signal:AbortSignal.timeout(3500)})
      if(!response.ok)throw Error()
      failures=0
      if(finished&&await response.text()!==window.phoneBuild&&!stopped)location.reload()
    }catch{if(!stopped&&++failures>=2)stop('Host offline · Test stopped')}
  },4000)
  requestAnimationFrame(run)
}
