/** Film the game's actual fixed-step vehicle, light, camera, HUD and sound
 * code in headless Chromium. Frames are advanced manually for lossless timing.
 * Performance is measured separately by playtest.mjs (no capture overhead).
 * node tools/drive-capture.mjs http://127.0.0.1:5187 [--draft] [--only=drift,wet]
 */
import {chromium} from 'playwright'
import {mkdir, writeFile, copyFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const args=process.argv.slice(2), draft=args.includes('--draft')
const only=args.find(a=>a.startsWith('--only='))?.slice(7).split(',')
const url=new URL(args.find(s=>s.startsWith('http://'))||'http://127.0.0.1:5173/')
assert(['localhost','127.0.0.1'].includes(url.hostname))
url.search='?test'
const dir='.qa/'+(draft?'draft':'footage'),dest='art/showcase'
const width=draft?960:1920,height=draft?540:1080
const clips=[
  {name:'launch',style:'duel',count:319,hud:true},
  {name:'cedars',s:308,style:'pace',view:'driver',count:285},
  {name:'rolling',s:460,style:'pace',view:'tracking',livery:3,kit:2,wheel:3,count:278},
  {name:'overlook',s:783,style:'pace',view:'hood',weather:'shower',model:'tsuru',count:285},
  {name:'drift',style:'practice',weather:'shower',livery:3,kit:2,wheel:3,skip:71,count:630,hud:true},
  {name:'popups',s:1973,style:'pace',view:'tracking',model:'tsuru',paint:4,kit:1,wheel:4,count:224},
  {name:'low-cloud',s:319,style:'pace',weather:'fog',paint:10,wheel:4,kit:1,count:225},
  {name:'wet',s:299,style:'follow',weather:'rain',model:'tsuru',paint:1,livery:2,kit:1,wheel:2,count:315,hud:true},
  {name:'midnight',s:474,style:'follow',view:'driver',model:'tsuru',weather:'rain',night:true,count:352},
  {name:'lanterns',s:1530,style:'pace',view:'tracking',model:'tsuru',night:true,weather:'shower',paint:0,kit:2,livery:1,wheel:1,count:220},
  {name:'gallery',s:2025,style:'pace',night:true,weather:'rain',count:294},
  {name:'sunset',s:2729,style:'pace',livery:1,kit:1,paint:8,wheel:1,count:310,hud:true},
  {name:'turnaround',s:2800,style:'threePoint',count:451,hud:true},
]
await mkdir(dir,{recursive:true})
await mkdir(dest,{recursive:true})
function ffmpeg(opts){
  const p=spawn('ffmpeg',['-y','-loglevel','error',...opts],{stdio:['pipe','ignore','inherit'],windowsHide:true})
  p.done=once(p,'exit').then(([code])=>assert.equal(code,0,'ffmpeg'))
  return p
}

async function prepare(){
  const g=window.game
  g.lost=true
  const [{Stage,step},{Rival},{createVehicle,readVehicleTelemetry},{roadShutter},{drivingCue},{Gauges},{listen},{readSetup}]=await Promise.all([
    import('/src/sim/stage.ts'),import('/src/sim/rival.ts'),import('/src/sim/vehicle.ts'),
    import('/src/render/chase.ts'),import('/src/sim/practice.ts'),import('/src/ui/gauges.ts'),import('/src/audio/space.ts'),import('/src/garage.ts')])
  const pass=g.pass,course=pass.course,dt=1/60
  pass.quality='high'
  pass.speedUnit='mph'
  const canvas=document.createElement('canvas')
  canvas.width=window.innerWidth;canvas.height=window.innerHeight
  const output=canvas.getContext('2d',{alpha:false})
  const gauges=new Gauges(course)
  const layers=['navigator','tach'].map(id=>document.getElementById(id))
  const seed=(initial)=>{let state=initial;return ()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)}
  window.renderClip=async ({name,style,model='kaido',view='chase',weather='clear',night=false,hud=false,s=0,paint=0,livery=0,kit=0,wheel=0,skip=0,count})=>{
    const pace=new Rival(course,'pro'),stage=new Stage(course)
    stage.start(style==='practice'?'practice':style==='duel'?'club':style==='follow'?'pro':'attack')
    stage.phase='drive'
    if(style==='threePoint')stage.car=createVehicle(s,1.6)
    if(['follow','pace'].includes(style)){
      // Run the actual driver in from before the cut, letting the car settle
      // onto the line. No authored path, camera or speed changes in a shot.
      const lead=style==='follow'?.64:0
      if(lead)stage.other=createVehicle(0,1.6)
      while(stage.car.s<s){
        stage.update(step,stage.other&&stage.other.s<lead?{steer:0,throttle:0,brake:0,handbrake:true}:pace.controls(stage.car,step))
        if(stage.elapsed>200)throw Error('Could not stage '+name)
      }
    }
    pass.fx.clear()
    pass.select(model,paint,readSetup({livery,kit,wheel}))
    pass.environment(weather,night)
    const car=stage.car
    let entry=0,exit=0,leg=0,stop=Infinity,peak=0,speed=0,frame=0,maxSlide=0
    const telemetry=window.trackAudio=[]
    const stats={name,begin:car.s}
    let shot=view
    const draw=()=>{
      const power=readVehicleTelemetry(car)
      const rival=stage.other,load=rival?readVehicleTelemetry(rival).throttle:0
      const next=style==='practice'&&frame>=221&&frame<433?'tracking':view
      const cut=shot!==next
      if(cut)pass.lens.cut()
      shot=next
      pass.position(car,dt,shot==='tracking'?'chase':shot,cut,power.braking,power)
      if(shot==='tracking')pass.tracking(car.s)
      if(rival)pass.rival(car,dt,rival,false,stage.otherBrake)
      else pass.hideRival()
      pass.draw(dt,cut?0:roadShutter(car,dt),stage.elapsed)
      telemetry.push({car:{...car},power:{...power},listen:listen(course,car,model==='kaido',shot,rival?{...rival}:null,load,1,pass.light.uniforms.uRain.value)})
    }
    for(let j=0;j<10;j++){
      pass.position(car,j?.016:0,view==='tracking'?'chase':view,j===0)
      if(view==='tracking')pass.tracking(car.s)
      if(stage.other)pass.rival(car,0,stage.other,false)
      pass.draw(dt,0,stage.elapsed)
    }
    window.nextFrame=()=>{
      if(stage.phase==='finish'||frame>stop||frame>=count)return null
      let input
      if(style==='practice'){
        const turn=stage.practice,cue=drivingCue(turn,car)
        if(!entry&&cue==='turn')entry=frame+11
        if(!exit&&cue==='release')exit=frame+11
        const steer=entry&&frame>=entry&&(!exit||frame<exit)?turn.direction:0
        input={throttle:1,brake:0,steer,handbrake:!!steer&&frame<entry+10,response:'road'}
      }else if(style==='threePoint'){
        const angle=(360-car.yaw*180/Math.PI)%360
        if(leg===0&&angle>45&&angle<90)leg=1
        if(leg===1&&angle>99&&car.gear<0)leg=2
        if(leg===2&&angle>=173&&car.gear>0){leg=3;stop=frame+15}
        input={throttle:+(leg!==1),brake:+(leg===1),steer:leg===3?0:leg===1?1:-1,handbrake:false}
      }
      for(let q=0;q<2;q++){
        const cmd=input??pace.controls(car,step)
        stage.update(step,cmd,()=>pass.fx.sample(car,step))
      }
      peak=Math.max(peak,car.impact)
      maxSlide=Math.max(maxSlide,Math.abs(car.slip)*180/Math.PI)
      speed=Math.max(speed,Math.hypot(car.forward,car.side)/.44704)
      draw()
      frame++
      if(frame<=skip)return ''
      output.drawImage(pass.canvas,0,0)
      if(hud&&shot!=='tracking'){
        gauges.draw(car,stage.other?.s,'mph',stage.practice?.finish)
        output.save()
        output.shadowColor='#0008'
        output.shadowOffsetY=2
        output.shadowBlur=3
        for(const [i,img] of layers.entries()){
          const w=canvas.height*(i?.333:.241),h=w*img.height/img.width
          output.drawImage(img,i?canvas.width*.982-w:canvas.width*.016,canvas.height*.961-h,w,h)
        }
        output.restore()
      }
      return canvas.toDataURL('image/jpeg',.975).split(',')[1]
    }
    window.report=()=>({...stats,end:car.s,yaw:car.yaw,skip,frames:frame-skip,peak,maxSlide,speed,score:stage.run.score,gl:pass.renderer.getContext().getError()})
  }
  // Render the very same Web Audio graph off line. The firing DSP writes 800
  // stereo samples per video frame, replacing the browser's realtime callback.
  window.renderAudio=async skip=>{
    const [{SoundEngine},{Combustion,readKit}]=await Promise.all([
      import('/src/audio/sound.ts'),import('/src/audio/combustion.js')])
    const data=window.trackAudio,N=data.length,rate=48000,block=rate/60
    const offline=new OfflineAudioContext(2,N*block,rate)
    let index=0
    const clock=new Proxy(offline,{get(target,key){
      if(key==='currentTime')return index/60
      if(key==='createBufferSource')return ()=>{
        const node=target.createBufferSource(),start=node.start.bind(node)
        node.start=(when=index/60,...rest)=>start(when,...rest)
        return node
      }
      const v=Reflect.get(target,key,target)
      return typeof v==='function'?v.bind(target):v
    }})
    const random=Math.random
    const engine=new SoundEngine()
    try{
      Math.random=seed(57041)
      const bank=async(ctx,file)=>{
        const kit=readKit(await(await fetch('/audio/'+file)).arrayBuffer(),rate)
        return {attach(bus,key){
          const voice=new Combustion(kit,rate,key),buffer=offline.createBuffer(2,N*block,rate)
          const l=buffer.getChannelData(0),r=buffer.getChannelData(1),src=offline.createBufferSource()
          return {update(control){
            const i=index*block
            voice.setControl(control)
            voice.render(l.subarray(i,i+block),r.subarray(i,i+block))
            if(index===N-1){src.buffer=buffer;src.connect(bus);src.start()}
          }}
        }}
      }
      engine.ctx=clock
      engine.buildGraph(clock)
      await engine.load(clock,bank)
      for(const dataFrame of data){
        const {car,power,listen}=dataFrame
        const controls={throttle:power.throttle,brake:power.braking,steer:0,handbrake:power.handbrake}
        engine.apply(engine.model.step(car,controls,dt,'drive',listen.rain,power),listen)
        index++
      }
      const mix=await offline.startRendering(),n=(N-skip)*block
      const pcm=new Int16Array(2*n)
      for(let ch=0;ch<2;ch++){
        const x=mix.getChannelData(ch)
        for(let j=0;j<n;j++){
          const fade=Math.min(1,j/(rate*.045),(n-j-1)/(rate*.068))
          pcm[j*2+ch]=Math.round(32767*Math.max(-1,Math.min(1,x[skip*block+j]*fade)))
        }
      }
      const b=new Uint8Array(pcm.buffer)
      let raw=''
      for(let i=0;i<b.length;i+=8192)raw+=String.fromCharCode(...b.subarray(i,i+8192))
      return btoa(raw)
    }finally{Math.random=random}
  }
}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width,height}})
  page.on('pageerror',err=>console.error('Page',err))
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.error(m.text().slice(0,500))})
  await page.routeWebSocket('**/*',()=>{})
  await page.goto(url.toString())
  await page.waitForFunction(()=>document.querySelector('#load')?.hidden,null,{timeout:45000})
  await page.evaluate(prepare)
  for(const clip of clips){
    if(only&&!only.includes(clip.name))continue
    const key=dir+'/'+clip.name
    await page.evaluate(spec=>window.renderClip(spec),clip)
    const video=ffmpeg(['-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','pipe:0','-vf','scale=out_color_matrix=bt709:out_range=tv','-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-threads','6','-crf',draft?'18':'17','-preset','fast','-an',key+'.mp4'])
    try{
      let n=0
      for(;;){
        const image=await page.evaluate(()=>window.nextFrame())
        if(image===null)break
        if(!image)continue
        const data=Buffer.from(image,'base64')
        if(!video.stdin.write(data))await once(video.stdin,'drain')
        if(++n%90===20)await writeFile(key+'-'+n+'.jpg',data)
      }
    }finally{video.stdin.end();await video.done}
    const report=await page.evaluate(()=>window.report())
    console.log(JSON.stringify(report))
    await writeFile(key+'.json',JSON.stringify(report,null,2))
    assert.equal(report.gl,0);assert.equal(report.peak,0)
    const pcm=await page.evaluate(skip=>window.renderAudio(skip),clip.skip??0)
    await writeFile(key+'.pcm',Buffer.from(pcm,'base64'))
  }
}finally{await browser.close()}
async function mux(group,title){
  const fs=await import('node:fs/promises')
  await writeFile(dir+'/shots.txt',group.map(c=>"file '"+c.name+".mp4'").join('\n')+'\n')
  const audio=Buffer.concat(await Promise.all(group.map(c=>fs.readFile(dir+'/'+c.name+'.pcm'))))
  const file=dir+'/'+title+'.mp4'
  const encode=ffmpeg(['-f','concat','-safe','0','-i',dir+'/shots.txt','-f','s16le','-ar','48000','-ac','2','-i','pipe:0',
    '-c:v','copy','-c:a','aac','-b:a','256k','-metadata','title=Touge / '+title,'-movflags','+faststart',file])
  encode.stdin.end(audio);await encode.done
  if(!draft)await copyFile(file,dest+'/'+title+'.mp4')
}
if(!only||args.includes('--assemble')){
  await mux(clips.slice(0,-1),'Kirimine')
  await mux(clips.slice(-1),'Three-point-turn')
}
