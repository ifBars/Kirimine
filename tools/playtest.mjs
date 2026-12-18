/** Automated in-game run. Uses only an isolated headless browser context and
 * the Vite dev-only test hook. Run with a local "bun run dev" URL.
 * node tools/playtest.mjs http://127.0.0.1:5187 --realtime --night --quality=high --width=1920 --height=1080 --weather=rain
 * Live runs skip screenshot readbacks during the descent unless --shots is given. */
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
const args=process.argv.slice(2)
const url=new URL(args.find(v=>v.startsWith('http://'))||'http://127.0.0.1:5173')
assert(['127.0.0.1','localhost'].includes(url.hostname))
url.search='?test'
const realtime=args.includes('--realtime')
const uncapped=args.includes('--uncapped')
const follow=args.includes('--follow')
const quality=args.find(v=>v.startsWith('--quality='))?.slice(10)||'auto'
const night=args.includes('--night')
const option=(name,fallback)=>args.find(v=>v.startsWith('--'+name+'='))?.split('=')[1]||fallback
const weather=option('weather','clear'),view=option('view','chase')
const width=Number(option('width',1280)),height=Number(option('height',720))
const shots=!realtime||args.includes('--shots')
const out='.qa/'+[realtime?'full':'check',quality,night?'night':'day',weather,view,width].join('-')+(follow?'-follow':'')+(uncapped?'-uncapped':'')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,args:[
  ...(uncapped?['--disable-frame-rate-limit','--disable-gpu-vsync']:[]),
  '--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--disable-renderer-backgrounding','--disable-background-timer-throttling','--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width,height}})
  await page.routeWebSocket('**/*',()=>{})
  const errors=[]
  page.on('console',m=>{
    if(m.text().startsWith('[pace]'))console.log(m.text())
    if(m.type()==='error'||m.type()==='warning'){
      console.log(m.type(),m.text().slice(0,480))
      if(m.type()==='error'||m.text().includes('could not load'))errors.push(m.text().slice(0,420))
    }
  })
  page.on('pageerror',e=>{if(!errors.length)console.error(e.stack);errors.push(String(e))})
  page.on('response',r=>{if(r.status()>=400)errors.push(String(r.status())+' '+r.url())})
  await page.addInitScript(settings=>{
    localStorage.setItem('kirimine:options:v1',JSON.stringify(settings))
  },{quality,night,weather,view})
  await page.goto(url.toString())
  const ready=()=>page.waitForFunction(()=>document.querySelector('#load').hidden,null,{timeout:60000})
  await ready()
  const shot=async name=>page.screenshot({path:out+'/'+name+'.jpg',quality:95})
  const key=code=>page.keyboard.press(code)
  await key('ArrowRight')
  await key('ArrowRight')
  if(follow)await key('ArrowRight')
  await key('Enter')
  await page.waitForTimeout(400)
  const kickoff=await page.evaluate(async({realtime,follow})=>{
    const {Rival}=await import('/src/sim/rival.ts')
    const {step}=await import('/src/sim/stage.ts')
    const g=window.game,s=g.stage
    const pilot=new Rival(s.track,'pro')
    const gl=g.pass.renderer.getContext()
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    const renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
    const observation=window.observation={first:performance.now(),frames:[],hitches:[],programs:[],ticks:[],peakSlip:0,impact:0,visits:[],errors:[]}
    const update=s.update.bind(s)
    let debt=0,last=0,lastTick=0,lastSection=-1
    const arms=performance.now()
    s.update=(dt,commands,observe)=>{
      const now=performance.now()
      const count=g.pass.renderer.info.programs.length
      if(observation.programs.at(-1)?.[1]!==count)observation.programs.push([+s.car.s.toFixed(1),count])
      if(last&&s.phase==='drive'){
        observation.frames.push(now-last)
        observation.ticks.push(g.last-lastTick)
        if(now-last>25)observation.hitches.push([+s.car.s.toFixed(1),+(now-last).toFixed(1)])
      }
      last=now;lastTick=g.last
      if(s.phase==='grid'&&!commands.throttle)return
      debt+=realtime?dt:Math.max(dt,.7)
      while(debt+1e-10>=step&&s.phase!=='finish'){
        if(s.phase==='drive')Object.assign(commands,follow&&s.other.s<.64?
          {throttle:0,brake:0,steer:0,handbrake:true}:pilot.controls(s.car,step))
        update(step,commands,observe)
        observation.peakSlip=Math.max(observation.peakSlip,Math.abs(s.car.slip)*180/Math.PI)
        observation.impact=Math.max(observation.impact,s.car.impact)
        debt-=step
      }
      const k=Math.floor(s.car.s/100)
      if(k!==lastSection){
        observation.visits.push([k,s.car.s,s.car.lateral,s.car.rpm,s.car.gear,s.other?.s])
        if(realtime&&k%6===0)console.log('[pace]',k*100+' m',s.phase,Math.round((now-arms)/1000)+' s',observation.frames.length+' frames')
        // getError is a synchronous round trip to the GPU process. Only
        // sample mid-run during the separate correctness test. In a timed
        // run, read the sticky flags after the finish to avoid forcing a
        // queue drain exactly once per 100 m.
        if(!realtime){
          const error=g.pass.renderer.getContext().getError()
          if(error)observation.errors.push(error)
        }
        lastSection=k
      }
    }
    return {renderer,px:[gl.drawingBufferWidth,gl.drawingBufferHeight],view:g.prefs.view,weather:g.pass.light.weather,
      event:s.event,phase:s.phase,night:g.pass.light.night,preset:g.pass.quality,readyMs:Math.round(arms)}
  },{realtime,follow})
  assert.equal(kickoff.event,follow?'pro':'club')
  assert.equal(kickoff.weather,weather)
  assert.equal(kickoff.view,view)
  assert.equal(kickoff.preset,quality)
  console.log('Starting',kickoff)
  await page.keyboard.down('w')
  await page.waitForFunction(()=>window.game.stage.car.s>0,null,{timeout:12000})
  if(shots)for(const s of (realtime?[20,390,547,820,1180,1530,1870,2067,2390,2750]:[20,390,2067])){
    await page.waitForFunction(n=>window.game.stage.car.s>=n,s,{timeout:50000})
    await shot('road-'+s)
  }
  await page.waitForFunction(()=>window.game.page==='result',null,{timeout:215000,polling:200})
  await page.keyboard.up('w')
  await page.waitForTimeout(700)
  await shot('result')
  const report=await page.evaluate(()=>{
    const g=window.game,s=g.stage,o=window.observation
    const error=g.pass.renderer.getContext().getError()
    if(error)o.errors.push(error)
    const arr=o.frames.sort((a,b)=>a-b)
    const ticks=o.ticks.sort((a,b)=>a-b)
    const f=(p,list=arr)=>Number(list[Math.floor(list.length*p)].toFixed(2))
    return {event:s.event,quality:g.pass.quality,night:g.pass.light.night,verdict:document.getElementById('verdict').textContent,
      runtime:(performance.now()-o.first)/1000,run:s.run.seconds,elapsed:s.elapsed,peakSpeed:s.peakSpeed,
      collisions:s.collisions,peakImpact:o.impact,peakSlip:o.peakSlip,rivalS:s.other.s,
      replay:g.replay.duration,storage:localStorage.getItem(s.run.recordKey+':ghost')?.length,
      errors:o.errors,frames:arr.length,fps:1000*arr.length/arr.reduce((a,b)=>a+b,0),
      intervals:[f(.5),f(.95),f(.99),f(.999),arr.at(-1)],
      rafIntervals:[f(.5,ticks),f(.95,ticks),f(.99,ticks),f(.999,ticks),ticks.at(-1)],
      hitches:o.hitches.sort((a,b)=>b[1]-a[1]),programs:o.programs,visits:o.visits}
  })
  Object.assign(report,{kickoff,shots,realtime,uncapped})
  await writeFile(out+'/run.json',JSON.stringify(report,null,2))
  console.log(JSON.stringify({...report,visits:report.visits.length,hitches:[report.hitches.length,...report.hitches.slice(0,5)]}))
  assert.equal(report.verdict,follow?'Second place':'Victory')
  if(follow)assert(report.visits.slice(1,-1).every(v=>Math.abs(v[1]-v[5])<33))
  assert.equal(report.collisions,0)
  assert.equal(report.peakImpact,0)
  assert(report.peakSlip<10)
  assert(report.storage>5000&&Math.abs(report.run-report.replay)<.01)
  assert.equal(report.errors.length,0)
  await page.locator('#result [data-do="replay"]').click()
  await page.waitForTimeout(1000)
  await key('Space')
  await page.locator('#playhead').evaluate(el=>{el.value='340';el.dispatchEvent(new Event('input'))})
  await page.waitForTimeout(500)
  await shot('trackside')
  await key('c')
  await page.waitForTimeout(450)
  await shot('replay')
  const before=await page.evaluate(()=>[window.game.replay.time,window.game.replay.playing,window.game.shot])
  assert(before[0]>42&&!before[1]&&before[2]==='chase')
  await key('c')
  await page.waitForFunction(()=>window.game.shot==='tracking'&&window.game.pass.rolling)
  await shot('tracking')
  await key('Space')
  await page.waitForFunction(t=>window.game.replay.time>t+.4,before[0])
  await key('Space')
  assert(await page.evaluate(()=>!window.game.replay.playing&&window.game.shot==='tracking'))
  await key('p')
  await page.waitForFunction(()=>!window.game.pass.lens.settling,null,{timeout:25000})
  await shot('photo')
  await key('Escape')
  await key('Escape')
  await key('Escape')
  const ghost=await page.evaluate(()=>{
    const g=window.game
    return [g.page,g.stage.run.bestTime,g.stage.run.ghostAt(65)?.s,g.pass.renderer.getContext().getError()]
  })
  console.log('Back to menu, PB, ghost at 65 s, GL error',ghost)
  assert(ghost[0]==='home'&&ghost[1]===report.run&&ghost[2]>700&&ghost[3]===0)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
