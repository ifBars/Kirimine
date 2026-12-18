// Browser-only control for tools/playtest.mjs. Record requestAnimationFrame
// in the same Chrome window size and GPU configuration with only one WebGL
// clear per frame. Do not run in parallel with a game or video benchmark.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,args:[
  '--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--disable-renderer-backgrounding',
  '--disable-background-timer-throttling','--mute-audio',
]})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  const report=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=1920
    canvas.height=1080
    document.body.appendChild(canvas)
    const gl=canvas.getContext('webgl2')
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    const renderer=gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
    const stamps=[]
    for(let i=0;i<355;i++){
      const time=await new Promise(requestAnimationFrame)
      gl.clearColor(i/355,.1,.05,1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if(i>=50)stamps.push(time)
    }
    const delays=stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b)
    const frames=delays.length
    return {renderer,frames,fps:1000*frames/(stamps.at(-1)-stamps[0]),
      intervals:[.5,.95,.99,1].map(f=>delays[Math.floor((frames-1)*f)]),error:gl.getError()}
  })
  assert.equal(report.error,0)
  await mkdir('.qa',{recursive:true})
  await writeFile('.qa/cadence.json',JSON.stringify(report,null,2))
  console.log(report)
}finally{await browser.close()}
