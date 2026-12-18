// Isolated production build smoke test. No access to a player's profile.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const uri=process.argv[2]||pathToFileURL(resolve('play/Touge.html')).href
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-gpu','--disable-gpu-blocklist','--use-angle=d3d11','--disable-renderer-backgrounding',
]})
try{
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message.slice(0,220)))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))})
  const loaded=()=>page.waitForFunction(()=>document.querySelector('#load')?.hidden,undefined,{timeout:70000})
  const click=id=>page.locator('.page:visible [data-do="'+id+'"]').first().click({timeout:4000})
  const key=k=>page.keyboard.press(k)
  const label=id=>page.locator('#'+id).textContent()
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kirimine:options:v1')))
  const checkLayout=async()=>{
    const issues=await page.evaluate(()=>{
      const where=document.querySelector('#garage').dataset.section
      const bounds=document.querySelector('.work')
      const missing=[]
      if(bounds.scrollHeight>bounds.clientHeight+3)missing.push(where+' scrolls by '+(bounds.scrollHeight-bounds.clientHeight))
      const targets=document.querySelectorAll('#garage button,#garage input')
      for(const e of targets){
        if(!e.getClientRects().length)continue
        const b=e.getBoundingClientRect()
        if(b.left<0||b.right>innerWidth+1||b.bottom>innerHeight+1||b.top<0||
           !e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))missing.push(e.id||e.dataset.do)
      }
      return missing
    })
    return issues
  }
  await page.goto(uri)
  await loaded()
  await key('g')
  await click('paint10')
  await click('coat-')
  await click('livery-')
  await click('kit-')
  await click('wheels')
  await click('wheel-')
  await click('rim3')
  await click('caliper2')
  await click('detail1')
  await click('upgrades')
  await click('engine-')
  await click('tyres-')
  await click('brakes-')
  await click('weight-')
  assert.equal(await label('spec0'),'373 hp')
  assert.equal(await label('spec1'),'1170 kg')
  await key('e')
  const ratio=page.locator('#set-finalDrive')
  await ratio.focus()
  await key('End')
  assert.equal(await label('fit-finalDrive'),'4.71')
  await click('car+')
  assert.equal(await label('classification'),'Stock')
  await click('paintwork')
  await click('paint5')
  const prefs=await read()
  assert.equal(prefs.model,'tsuru')
  assert.deepEqual(prefs.paint,{kaido:10,tsuru:5})
  assert.equal(prefs.garage.kaido.coat,2)
  assert.equal(prefs.garage.kaido.livery,3)
  assert.equal(prefs.garage.kaido.kit,2)
  assert.equal(prefs.garage.tsuru.kit,0)
  assert.equal(prefs.garage.tsuru.livery,0)
  assert.equal(prefs.garage.kaido.wheel,4)
  assert.equal(prefs.garage.kaido.tune.finalDrive,115)
  assert.equal(prefs.garage.tsuru.tune.finalDrive,100)
  assert.equal(prefs.garage.tsuru.wheel,0)
  console.log('Stored two independent builds')
  await page.reload()
  await loaded()
  await key('g')
  await click('car-')
  assert.equal(await label('classification'),'Modified')
  assert.equal(await label('paintName'),'Copper')
  assert.equal(await label('fit-coat'),'Satin')
  assert.equal(await label('fit-livery'),'Hillclimb')
  assert.equal(await label('fit-kit'),'Circuit')
  await click('wheels')
  assert.equal(await label('fit-wheel'),'Raika Y')
  assert.equal(await label('rimName'),'Bronze')
  assert.equal(await label('caliperName'),'Cerulean')
  await key('p')
  await page.locator('#photo:visible').waitFor({timeout:3000})
  await key('Escape')
  const layout=[]
  for(const [width,height] of [[1440,810],[1280,720],[1920,1080],[1024,768],[844,390],[390,844],[360,740],[375,667]]){
    await page.setViewportSize({width,height})
    for(const panel of ['paintwork','wheels','upgrades','tune']){
      await click(panel)
      const issues=await checkLayout()
      if(issues.length)layout.push([width,height,panel,issues])
    }
  }
  console.log('Layout exceptions',JSON.stringify(layout))
  await page.setViewportSize({width:1440,height:810})
  await click('resetBuild')
  assert.equal(await label('classification'),'Modified')
  assert.equal((await read()).garage.kaido.tune.finalDrive,100)
  await click('upgrades')
  await click('resetBuild')
  assert.equal(await label('classification'),'Stock')
  await click('engine+')
  await key('Escape')
  await page.keyboard.down('w')
  await page.waitForTimeout(2200)
  await page.keyboard.up('w')
  assert.match(await label('timer'),/\d\d:\d\d/)
  console.log('Saved build reloaded and driven for',await label('timer'))
  assert.deepEqual(errors,[])
  assert.deepEqual(layout,[])
}finally{await browser.close()}
