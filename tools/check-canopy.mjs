/** Run with a local development server and an idle GPU.
 * node tools/check-canopy.mjs http://127.0.0.1:5187/ [--compact | --mobile]
 * Measures coverage across 6 rotations and 5 elevations per species, and
 * frame-to-frame discontinuities in the real shaders.
 * The lighting and post-processing still need a separate full-scene check.
 */
import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const url=new URL(process.argv.find(arg=>arg.startsWith('http://'))||'http://127.0.0.1:5173/')
assert(['127.0.0.1','localhost'].includes(url.hostname))
url.search='?test'
const mobile=process.argv.includes('--mobile')
const compact=mobile||process.argv.includes('--compact')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,
  args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:960,height:540},hasTouch:compact})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message.slice(0,500)))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
  await page.routeWebSocket('**/*',()=>{})
  await page.goto(url.href)
  await page.waitForFunction(()=>window.game?.active&&document.querySelector('#load')?.hidden,null,{timeout:70000})
  const report=await page.evaluate(async mobile=>{
    const g=window.game
    g.lost=true
    const {renderer:r,trees,camera,scene,light,lens}=g.pass
    const {canopy}=trees
    const {MapGrid}=await import('/src/render/spatial.ts')
    // Frame the seven species against black. Saturated white haze makes
    // every surviving sample a unit of coverage without replacing shaders.
    const field=trees.trees.splice(0)
    for(let kind=0;kind<7;kind++){
      const source=field.find(t=>t.kind===kind)
      const x=14*(kind-3),y=250,z=0
      const matrix=source.matrix.clone().makeRotationY(.17+kind*.64).setPosition(x,y,z)
      trees.trees.push({...source,x,y,z,matrix})
    }
    for(const {bark,leaf} of trees.groups.flat()){
      bark.layers.enable(30)
      leaf.layers.enable(30)
    }
    canopy.batch.layers.enable(30)
    camera.layers.set(30)
    camera.up.set(0,1,0)
    light.uniforms.uHaze.value.setScalar(32)
    light.uniforms.uClock.value=4
    r.setClearColor(0,0)

    // Keep both representations resident, including for the distant
    // reference meshes that the game would normally have culled.
    trees.grid=new MapGrid(trees.trees,t=>t)
    trees.update(camera.position.set(0,260,89),'ultra')
    trees.auxiliary(false)
    const run=(distance,height,samples,rotation)=>{
      const width=height*4
      const target=new lens.main.constructor(width,height,{samples})
      const a=new Uint8Array(width*height*4),b=a.slice()
      const capture=(d,angle,start,end,out)=>{
        const radians=angle*Math.PI/180
        camera.aspect=width/height
        camera.fov=2*Math.atan(13/d)*180/Math.PI
        camera.position.set(0,260+d*Math.sin(radians),d*Math.cos(radians))
        camera.lookAt(0,260,0)
        camera.updateProjectionMatrix()
        canopy.eye.value.copy(camera.position)
        canopy.transition.value.set(start,end,485)
        trees.focus(camera)
        r.setRenderTarget(target)
        r.render(scene,camera)
        r.setRenderTarget(null)
        r.readRenderTargetPixels(target,0,0,width,height,out)
      }
      const compare=(left,right)=>{
        let mesh=0,card=0,error=0
        for(let y=0;y<height;y++)for(let x=left;x<right;x++){
          const i=(y*width+x)*4
          mesh+=a[i];card+=b[i];error+=Math.abs(a[i]-b[i])
        }
        return {area:+(card/mesh).toFixed(3),mismatch:+(error/mesh).toFixed(3)}
      }
      const split=Math.round(width*(.5-7/104))
      const views=[0,-14,14,-32,38].map(angle=>{
        capture(distance,angle,420,455,a)
        capture(distance,angle,30,40,b)
        return {angle,cedar:compare(0,split),maple:compare(split,width)}
      })
      // Dolly across the complete blend, or across the former 176 m
      // parallax cutoff. Track the row with a zoom to isolate shape changes.
      let worst=0
      for(let i=0;rotation===0&&i<=84;i++){
        const d=(distance===89?110:197)-i*.5
        capture(d,-6,70,101,i%2?a:b)
        if(i)worst=Math.max(worst,compare(0,width).mismatch)
      }
      target.dispose()
      return {distance,samples:target.samples,rotation,views,worst}
    }
    const results=[]
    for(let rotation=0;rotation<6;rotation++){
      if(rotation){
        // Stands cache immutable tree identities. Replace the object along
        // with its matrix so the reference mesh and imposter both rotate.
        for(const [i,t] of trees.trees.entries()){
          const matrix=t.matrix.clone().makeRotationY(.17+i*.64+rotation*(1.812+.421*i))
          trees.trees[i]={...t,matrix:matrix.setPosition(t.x,t.y,t.z)}
        }
        trees.grid=new MapGrid(trees.trees,t=>t)
        trees.update(camera.position.set(0,260,89+3*(rotation%2)),'ultra')
        trees.auxiliary(false)
      }
      // Keep the reference stands at full range while testing the mobile strips.
      canopy.simplify(mobile)
      for(const [distance,height,samples] of [[89,330,4],[89,280,0],[135,183,4],[220,120,4],[310,78,4]])
        results.push(run(distance,height,samples,rotation))
    }
    return {results,size:[canopy.atlas.width,canopy.atlas.height],gl:r.getContext().getError()}
  },mobile)
  console.log(JSON.stringify(report))
  assert.deepEqual(errors,[])
  assert.equal(report.gl,0)
  assert(Math.max(...report.size)<=(compact?2048:4096))
  for(const {distance,views,worst,rotation} of report.results){
    for(const {angle,cedar,maple} of views){
      const label=distance+' m at '+angle+' degrees, rotation '+rotation
      const distant=distance>100
      for(const family of [cedar,maple]){
        assert(Math.abs(family.area-1)<(distant?.22:.18),'Area mismatch at '+label)
      }
      assert(cedar.mismatch<(distant?.68:compact?.61:.52),'Cedar silhouette at '+label)
      assert(maple.mismatch<(distant?.38:compact?.33:.29),'Maple silhouette at '+label)
    }
    assert(worst<.09,'Discontinuous coverage during approach at '+distance+' m')
  }
}finally{
  await browser.close()
}
