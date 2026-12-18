// The game capture mixer at full float precision, with handles for editorial cuts.
export async function record(data){
    const dt=1/60,skip=0
    const [{SoundEngine},{Combustion,readKit}]=await Promise.all([
      import('/src/audio/sound.ts'),import('/src/audio/combustion.js')])
    const N=data.length,rate=48000,block=rate/60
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
      let state=57041; Math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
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
      const pcm=new Float32Array(2*n)
      for(let ch=0;ch<2;ch++){
        const x=mix.getChannelData(ch)
        for(let j=0;j<n;j++){
          const fade=Math.min(1,j/(rate*.045),(n-j-1)/(rate*.068))
          pcm[j*2+ch]=x[skip*block+j]*fade
        }
      }
      const b=new Uint8Array(pcm.buffer)
      let raw=''
      for(let i=0;i<b.length;i+=8192)raw+=String.fromCharCode(...b.subarray(i,i+8192))
      return btoa(raw)
    }finally{Math.random=random}
}

