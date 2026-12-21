// Run against the local dev build and bun tools/multiplayer.ts. Two browser
// contexts give the drivers separate controls, storage and WebGL contexts.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
const url=new URL(process.argv[2]||'http://127.0.0.1:5187/')
assert(['127.0.0.1','localhost'].includes(url.hostname))
url.search='?test'
await mkdir('.qa/duel',{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--mute-audio']})
const errors=[]
const open=async route=>{
  const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:850,height:390}})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,500))}})
  await p.goto(url.href+'#'+route)
  await p.waitForFunction(()=>window.game?.active&&document.querySelector('#load').hidden,null,{timeout:90000})
  return p
}
const tap=(p,action)=>p.locator('.page:visible [data-do="'+action+'"]').first().tap({timeout:8000})
const snap=(p,name)=>p.screenshot({path:'.qa/duel/'+name+'.jpg',animations:'disabled',quality:94})
try{
  const host=await open('aoba')
  await snap(host,'aoba')
  await tap(host,'maps')
  await snap(host,'maps')
  await tap(host,'aoba')
  await tap(host,'online')
  await snap(host,'lobby')
  const guest=await open('kirimine')
  await tap(guest,'online')
  const pair=async()=>{
    await tap(host,'create')
    await host.waitForFunction(()=>!document.querySelector('#roomWaiting').hidden,null,{timeout:8000})
    const code=await host.locator('#invite').textContent()
    assert.match(code,/^A[A-Z2-9]{5}$/)
    await guest.fill('#roomCode',code)
    await tap(guest,'join')
    for(const p of [guest,host]){
      await p.waitForFunction(()=>window.game?.stage.online&&game.stage.phase!=='grid',null,{timeout:90000})
      assert.equal(await p.evaluate(()=>game.stage.track.id),'aoba')
      await p.keyboard.down('w')
    }
  }
  await pair()
  await snap(guest,'grid')
  const progress=p=>p.waitForFunction(()=>game.stage.car.s>4&&game.stage.other?.s>3,null,{timeout:13000})
  await Promise.all([host,guest].map(progress))
  await snap(host,'racing')
  for(const p of [host,guest]){
    console.log(await p.evaluate(()=>[game.pass.player.model,game.stage.car.s,game.stage.other.s]))
    await p.keyboard.up('w')
  }
  // Move both active simulations up to the timing beam and let their
  // normal updates handle the crossing, exchange and result screens.
  for(const p of [host,guest]){
    await p.evaluate(()=>Object.assign(game.stage.car,{s:game.stage.track.length-.4,forward:15}))
    await p.waitForFunction(()=>game.page==='result',null,{timeout:5000})
  }
  await host.waitForFunction(()=>game.stage.otherTime>0,null,{timeout:5000})
  await snap(host,'result')
  assert.equal(await host.locator('#verdict').textContent(),'Victory')
  assert.equal(await guest.locator('#verdict').textContent(),'Second place')
  for(const p of [host,guest]){
    await tap(p,'home')
    assert.equal(await p.evaluate(()=>game.stage.online),false)
    await tap(p,'online')
  }
  await pair()
  await guest.close()
  await host.waitForFunction(()=>game.page==='online'&&document.querySelector('#roomStatus').textContent.includes('left'),null,{timeout:8000})
  assert.deepEqual(errors,[])
  console.log('Two drivers paired, switched routes, exchanged positions, finished and recovered from disconnect.')
}finally{await browser.close()}
