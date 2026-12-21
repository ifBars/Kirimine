// Exercise the production controls, then compare the same 144 km/h camera
// path at the same pixel count. This measures rendering work on the host GPU.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const url=new URL(process.argv[2]||'http://127.0.0.1:5187/')
assert(['127.0.0.1','localhost'].includes(url.hostname))
url.search='?test'
await mkdir('.qa/lite',{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--mute-audio']})
try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,deviceScaleFactor:3,viewport:{width:844,height:390}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,900))}})
  await page.routeWebSocket('**/*',()=>{})
  await page.goto(url.href)
  await page.waitForFunction(()=>window.game?.active&&document.querySelector('#load').hidden,null,{timeout:90000})
  const tap=action=>page.locator('.page:visible [data-do="'+action+'"]').first().tap()
  await tap('settings')
  await tap('graphics')
  const preset=page.locator('#preset')
  assert.equal(await preset.textContent(),'Mobile')
  assert.equal(await page.locator('#scale').textContent(),'Auto')
  await tap('lite')
  assert.equal(await preset.textContent(),'Lite')
  await tap('quality+')
  assert.equal(await preset.textContent(),'Performance')
  await tap('quality-')
  assert.equal(await preset.textContent(),'Lite')
  await tap('shadows')
  assert.equal(await page.locator('#graphics [data-do=shadows]').getAttribute('aria-checked'),'true')
  await tap('lite')
  await tap('cap30')
  await page.screenshot({path:'.qa/lite/controls.jpg',scale:'css'})
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('kirimine:options:v1')))
  assert.equal(saved.graphics.shadows,false)
  assert.equal(saved.blur,false)
  assert.equal(saved.cap30,true)
  await tap('back')
  await tap('drive')
  await page.waitForFunction(()=>game.page==='race')
  await page.evaluate(()=>{game.lost=true})
  const results={}
  for(const mode of ['low','lite','rain','restored']){
    const stats=await page.evaluate(async mode=>{
      const {presets,lite}=await import('/src/render/quality.ts')
      const {createVehicle,readVehicleTelemetry}=await import('/src/sim/vehicle.ts')
      const pass=game.pass,r=pass.renderer,gl=r.getContext()
      const simple=mode==='lite'||mode==='rain'
      const wet=mode==='rain'||mode==='restored'
      pass.configure('low',simple?lite:{...presets.low,scale:lite.scale})
      pass.environment(wet?'rain':'clear',wet)
      const draw=i=>{
        const c=createVehicle(312+i*40/30,-1.6,40)
        pass.position(c,1/30,wet?'driver':'chase',i===0,0,readVehicleTelemetry(c))
        pass.draw(1/30,0)
      }
      const flush=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
      for(let i=0;i<12;i++)draw(i)
      flush()
      const start=performance.now()
      let calls=0,tris=0,maxCalls=0
      for(let i=12;i<108;i++){
        draw(i)
        calls+=r.info.render.calls
        tris+=r.info.render.triangles
        maxCalls=Math.max(maxCalls,r.info.render.calls)
      }
      flush()
      return {ms:+((performance.now()-start)/96).toFixed(2),calls:Math.round(calls/96),maxCalls,
        triangles:Math.round(tris/96),width:r.domElement.width,height:r.domElement.height,gl:gl.getError()}
    },mode)
    results[mode]=stats
    console.log(mode,stats)
    assert.equal(stats.gl,0)
    assert.equal(stats.width,1266)
    assert.equal(stats.height,585)
    await page.screenshot({path:'.qa/lite/'+mode+'.jpg',scale:'css'})
  }
  assert(results.lite.calls<results.low.calls)
  assert(results.lite.maxCalls<results.low.maxCalls)
  assert(results.lite.triangles<results.low.triangles)
  assert(results.rain.calls<results.restored.calls)
  const laps=await page.evaluate(async()=>{
    const {lite}=await import('/src/render/quality.ts')
    const {createVehicle}=await import('/src/sim/vehicle.ts')
    const pass=game.pass,r=pass.renderer,gl=r.getContext()
    pass.configure('low',lite)
    pass.environment('clear',false)
    const runs=[]
    for(let lap=0;lap<3;lap++){
      let peak=0
      for(let i=0;i<=pass.course.length;i+=5){
        pass.position(createVehicle(i,-1.5,40),.125,'chase',i===0)
        pass.draw(.125)
        peak=Math.max(peak,r.info.memory.geometries)
      }
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
      runs.push({peak,...r.info.memory,error:gl.getError()})
    }
    return runs
  })
  console.log('Repeat passes',laps)
  for(const lap of laps)assert.equal(lap.error,0)
  assert.equal(laps[2].geometries,laps[1].geometries)
  assert.equal(laps[2].textures,laps[1].textures)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
