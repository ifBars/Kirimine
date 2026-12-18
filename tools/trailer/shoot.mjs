// node tools/trailer/shoot.mjs [scout|preview|master|sound] [shot,shot] [--force]
// --cover uses the open-matte camera in keyart.json.
import {chromium} from 'playwright'
import {mkdir,writeFile,readFile,rename} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {edit} from './timeline.mjs'
import assert from 'node:assert/strict'

const args=process.argv.slice(2),mode=args[0]||'scout'
const [width,scopeHeight]=({scout:[960,402],preview:[1536,644],master:[3840,1608],sound:[768,322],proof:[1920,804]})[mode]
const height=args.includes('--landscape')||args.includes('--cover')?width*9/16:scopeHeight
const select=args[1]&&!args[1].startsWith('--')?args[1].split(','):null
const root=resolve('.qa/trailer'),cache=root+'/'+mode
const trial=args.includes('--cover')?'tools/trailer/keyart.json':args.find(x=>x.startsWith('--trial='))?.slice(8)
const roster=trial?JSON.parse(await readFile(trial,'utf8')):edit
const version=createHash('sha256')
for(const name of ['rig.mjs','performance.mjs',...(mode==='sound'?['recorder.mjs']:[])]){
  version.update(await readFile('tools/trailer/'+name))
}
const rev=version.digest('hex')
const numbered=n=>('0000'+n).slice(-4)
const url=new URL(process.env.LOCAL_GAME||'http://127.0.0.1:5187/')
assert(['localhost','127.0.0.1'].includes(url.hostname))
url.search='?test'
await mkdir(cache,{recursive:true})
await writeFile(root+'/edit.json',JSON.stringify(edit,null,2))
const shots=[]
for(const q of roster){
  if(!q.id||q.type!=='plate'||(select&&!select.includes(q.id)))continue
  assert(q.stop===undefined||Number.isInteger(q.stop)&&q.stop>=0&&q.stop<10,q.id+' needs an index into the camera stop table')
  const path=cache+'/'+q.id
  const key=createHash('sha256').update(JSON.stringify({...q,at:0,rev,mode,width,height})).digest('hex')
  try{
    const last=JSON.parse(await readFile(path+'/shot.json','utf8'))
    if(!args.includes('--force')&&last.key===key&&existsSync(path+(mode==='sound'?'/car.f32':'/'+numbered(q.n-1)+'.jpg')))continue
  }catch{}
  shots.push({q,path,key})
}
if(!shots.length){console.log('Nothing changed');process.exit(0)}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--disable-background-timer-throttling','--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[]
  page.on('pageerror',err=>{errors.push(err.stack);console.error(String(err).slice(0,400))})
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('WebGL: CONTEXT'))console.error(m.text().slice(0,350))})
  await page.routeWebSocket('**/*',()=>{})
  await page.goto(url.toString())
  await page.waitForFunction(()=>document.querySelector('#load')?.hidden,null,{timeout:90000})
  const dims=await page.evaluate(async options=>{
    const {init}=await import('/tools/trailer/rig.mjs')
    if(options.mode==='sound')window.record=(await import('/tools/trailer/recorder.mjs')).record
    return init(options)
  },{width,height,mode})
  console.log(mode,dims,shots.length,'setups',new Date().toISOString())
  for(const {q,path,key} of shots){
    const started=Date.now()
    await mkdir(path,{recursive:true})
    let result
    if(mode==='sound'){
      const raw=await page.evaluate(async q=>{
        window.audioTrace(q,45)
        return window.record(window.trackAudio)
      },q)
      await writeFile(path+'/car.f32',Buffer.from(raw,'base64'))
      result={pad:45/60,rate:48000,channels:2}
    }else{
      const [source,duration]=await page.evaluate(q=>window.setupTake(q),q)
      const frames=mode==='scout'||mode==='proof'?[...new Set([0,...[.25,.5,.75].map(k=>Math.floor(k*q.n)),q.n-1])]:Array.from({length:q.n},(_,i)=>i)
      for(const frame of frames){
        const jpeg=await page.evaluate(([i,m])=>window.filmFrame(i,m==='proof'?6:undefined),[frame,mode])
        const b=Buffer.from(jpeg,'base64')
        assert(b.length>1400,q.id+' empty frame '+frame)
        await writeFile(path+'/'+numbered(frame)+'.jpg',b)
        if(mode==='master'&&frame%12===11)console.log(q.id,frame+1,'/',q.n,((Date.now()-started)/1000).toFixed(1)+'s')
      }
      result={...await page.evaluate(()=>window.endTake()),source,duration}
      assert.equal(result.gl,0,'GL error '+q.id)
      assert.equal(result.peak,0,'Contact '+q.id)
      if(result.gap<1.03)console.warn(q.id,'Check vehicle clearance',result.gap)
    }
    assert.equal(errors.length,0,errors[0])
    result={...result,key,width,height,settings:q,seconds:(Date.now()-started)/1000}
    await writeFile(path+'/shot.partial',JSON.stringify(result,null,2))
    await rename(path+'/shot.partial',path+'/shot.json')
    const track=result.records?.map(a=>a.center.slice(0,2).map(x=>x.toFixed(2)).join('/'))
    console.log('OK',q.id,q.n,result.seconds.toFixed(1)+'s',mode==='scout'?track.join(' '):'')
  }
}finally{await browser.close()}
