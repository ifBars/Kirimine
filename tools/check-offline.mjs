// Exercise the portable artifact without runtime hooks, a development server,
// network resources, audio input, or access to a player's browser profile.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--mute-audio',
]})
const dir='.qa/portable'
const capture=process.argv.includes('--capture')
try{
  await mkdir(dir,{recursive:true})
  const page=await browser.newPage({viewport:{width:1440,height:810},offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message.slice(0,250)))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,270))})
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())})
  if(capture)await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest,...args){
      if(this instanceof DynamicsCompressorNode&&dest===this.context.destination){
        // Tap only the game's final output bus. The original connections
        // stay intact, and the two-channel track never uses a microphone.
        const stream=this.context.createMediaStreamDestination()
        connect.call(this,stream)
        const recorder=new MediaRecorder(stream.stream,{mimeType:'audio/webm'})
        const chunks=[]
        recorder.ondataavailable=e=>chunks.push(e.data)
        window.finishRecording=()=>new Promise(done=>{
          recorder.onstop=()=>{
            const reader=new FileReader()
            reader.onload=()=>done(reader.result.split(',')[1])
            reader.readAsDataURL(new Blob(chunks))
          }
          recorder.stop()
        })
        recorder.start()
      }
      return connect.call(this,dest,...args)
    }
  })
  await page.goto(pathToFileURL(resolve('play/Touge.html')).href)
  await page.waitForFunction(()=>document.querySelector('#load')?.hidden,null,{timeout:75000})
  assert.equal(await page.evaluate(()=>typeof window.game),'undefined')
  const pad=page.keyboard
  const cue=name=>page.waitForFunction(id=>{
    const coach=document.querySelector('#coach')
    return coach.dataset.cue===id&&coach.offsetWidth>0
  },name,{timeout:13500})
  const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:93})
  await shot('menu')
  const runs=[]
  for(let i=0;i<4;i++){
    await pad.press(i?'n':'t')
    await page.locator('#race:visible').waitFor({timeout:4000})
    await pad.down('w')
    await cue('turn')
    // Follow the driver's displayed prompt with a human-scale response
    // delay. Never read or correct the simulation position or heading.
    const label=await page.locator('#instruction').textContent()
    const key=/Hold ([AD])/.exec(label)?.[1].toLowerCase()
    assert(key,'Missing direction in '+label)
    await page.waitForTimeout(158)
    await pad.down(key)
    await pad.down('Space')
    await page.waitForTimeout(155)
    await pad.up('Space')
    await cue('release')
    await page.waitForTimeout(158)
    await pad.up(key)
    await page.locator('#result:visible').waitFor({timeout:9000})
    await pad.up('w')
    const result=await page.evaluate(()=>({
      name:document.querySelector('#resultEvent').textContent,
      verdict:document.querySelector('#verdict').textContent,
      points:document.querySelector('#finalPoints').textContent,
      metrics:Array.from(document.querySelectorAll('#summary b'),n=>n.textContent),
    }))
    await shot('practice-'+(i+1))
    console.log(result)
    runs.push(result)
    if(capture&&!i){
      const audio=await page.evaluate(()=>window.finishRecording())
      await writeFile(dir+'/run.webm',Buffer.from(audio,'base64'))
    }
  }
  await writeFile(dir+'/results.json',JSON.stringify(runs,null,2))
  await page.locator('#result [data-do="replay"]').click()
  await page.locator('#replay:visible').waitFor()
  await pad.press('c')
  await pad.press('c')
  await pad.press('v')
  await pad.press('v')
  await pad.press('l')
  await page.waitForTimeout(1100)
  await shot('lamps')
  await pad.press('Escape')
  await pad.press('Escape')
  await page.locator('#home:visible').waitFor()
  assert.deepEqual(errors,[])
  assert.equal(new Set(runs.map(r=>r.name)).size,4)
  for(const run of runs){
    assert.equal(run.verdict,'Clean drift',run.name)
    assert(parseInt(run.points,10)>0)
    assert.equal(run.metrics.at(-1),'0')
  }
  console.log('Four stock hairpins, replay and weather change passed offline.')
}finally{await browser.close()}
