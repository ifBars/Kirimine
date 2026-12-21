import './ui/style.css'
import './ui/workshop.css'
import {screenMode} from './ui/fullscreen'
import {Pass,type View} from './render/pass'
import {models} from './render/car/model'
import {sections,sliders,type Detail,type Section} from './ui/workshop'
import {Course,clamp,courses} from './sim/course'
import {Stage,events,step} from './sim/stage'
import type {Controls,Vehicle} from './sim/types'
import {Replay} from './sim/replay'
import {Input,neutral} from './input'
import {SoundEngine} from './audio/sound'
import {channelKeys,mixLevels} from './audio/levels'
import {skies,weathers} from './render/weather'
import {flameEnergy} from './render/afterfire'
import {listen} from './audio/space'
import {preferences,remember,next,cameras,qualityLevels,viewNames,responses} from './preferences'
import {get,type Page} from './ui/layout'
import {clock} from './ui/gauges'
import {Hud} from './ui/hud'
import {svg} from './ui/icons'
import {readVehicleTelemetry} from './sim/vehicle'
import {aaList,AutoScale,features,isLite,lite,mobile,presetOrder,presets,resolutions,type Feature} from './render/quality'
import {photoSide} from './render/camera'
import {framing,roadShutter} from './render/chase'
import {speedUnits} from './sim/speed'
import {hairpins} from './sim/practice'
import {Duel} from './net/duel'
import {codePattern} from './net/state'

type Shot=View|'trackside'|'tracking'
const angles:Shot[]=['trackside','chase','tracking','wide','driver','hood','nose']
const slider=(id:string)=>get<HTMLInputElement>(id)
const pauseScreens:Page[]=['pause','settings','controls','result']
const cameraPages:Page[]=['garage','photo']
const empty=neutral()
const visibleButtons=()=>Array.from(document.querySelectorAll<HTMLElement>('.page:not([hidden]) :is(button,input,a)')).filter(b=>
  b.tabIndex>=0&&!b.matches(':disabled')&&b.getClientRects().length>0&&!b.closest('[hidden]'))

export class Game {
  readonly prefs=preferences()
  readonly pass=new Pass(get<HTMLCanvasElement>('world'),new Course(this.prefs.course))
  readonly stage=new Stage(this.pass.course)
  readonly ui=new Hud(this.pass.course,this.prefs)
  readonly sound=new SoundEngine()
  readonly input=new Input((code,pad)=>this.key(code,pad),()=>this.wake())
  readonly replay=new Replay()
  page:Page='home'
  shot:Shot='trackside'
  private from:Page='home'
  private photoSource:Page='home'
  private scenePage:Page='home'
  private photoLighting=false
  private last=0
  private first=true
  private snap=true
  private active=false
  private soundReady=false
  private clean=false
  private drag: {id:number;x:number;y:number;distance:number}|null=null
  private lastBrake=0
  private savedOrbit={...this.pass.orbit}
  private previousImpact=0
  private lastReplayTime=0
  private dirty=true
  private requestSave=false
  private lost=false
  private duel?:Duel
  private readonly autoScale=new AutoScale()
  private get model(){return this.stage.online?(this.duel?.guest?'tsuru':'kaido'):this.prefs.model}

  async start(){
    const p=this.prefs,r=this.pass
    const bar=get('load').querySelector('b')!
    const loading=(n:number)=>bar.style.transform='scaleX('+n+')'
    r.configure(p.quality,p.graphics)
    r.speedUnit=p.speedUnit
    r.framing=p.framing
    r.environment(p.weather,p.night)
    this.sound.setLevels(p.levels)
    this.volume()
    loading(.055)
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    await r.init(loading)
    r.select(p.model,p.paint[p.model],p.garage[p.model])
    r.resize()
    this.bind()
    this.open('home')
    loading(.9)
    r.position(this.stage.car,0,'menu',true)
    r.draw(0)
    loading(1)
    requestAnimationFrame(()=>{
      this.active=true
      try{
        const invite=sessionStorage.getItem('touge:join')
        sessionStorage.removeItem('touge:join')
        if(invite){
          const [address,code]=JSON.parse(invite)
          this.act('online')
          slider('roomCode').value=code
          slider('serverURL').value=address
          this.act('join')
        }
      }catch{}
      this.draw(performance.now())
      get('load').classList.add('done')
      setTimeout(()=>get('load').hidden=true,550)
    })
  }
  private bind(){
    const world=this.pass.canvas
    slider('serverURL').value=import.meta.env.VITE_RACE_SERVER||
      (location.host&&!location.hostname.endsWith('.github.io')?location.origin.replace(/^http/,'ws')+'/race':'')
    slider('roomCode').addEventListener('keydown',e=>{if(e.key==='Enter')this.act('join')})
    window.addEventListener('pagehide',()=>this.duel?.close())
    get('screen').addEventListener('click',e=>{
      const el=(e.target as Element).closest<HTMLButtonElement>('button[data-do]')
      if(!el)return
      e.preventDefault()
      this.wake()
      if(this.page!=='settings'&&this.page!=='garage')el.blur()
      this.act(el.dataset.do!)
    })
    document.addEventListener('pointerdown',()=>this.wake(),{passive:true})
    const resize=()=>{this.pass.resize();this.ui.sync();this.dirty=this.snap=true}
    document.addEventListener('fullscreenchange',resize)
    document.addEventListener('webkitfullscreenchange',resize)
    window.addEventListener('resize',resize)
    const autoPause=()=>{
      if(this.page==='race'&&!this.stage.online)this.act('pause')
      if(this.page==='replay')this.replay.playing=false
      this.input.reset()
      this.last=0
    }
    window.addEventListener('blur',autoPause)
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)autoPause()
      this.last=0
    })
    world.addEventListener('webglcontextlost',e=>{
      e.preventDefault()
      this.lost=true
      autoPause()
      this.ui.toast('Graphics interrupted. Restoring…',45)
    })
    world.addEventListener('webglcontextrestored',()=>{
      this.pass.light.invalidate()
      this.pass.light.body.restore()
      this.pass.invalidateReflections()
      this.pass.light.beam.invalidate()
      this.pass.trees.canopy.bake()
      this.pass.renderer.initRenderTarget(this.pass.light.map)
      this.lost=false
      this.dirty=this.snap=true
      this.ui.toast('Graphics restored')
    })
    world.addEventListener('pointerdown',e=>{
      if(!cameraPages.includes(this.page)&&this.page!=='race'&&this.page!=='replay')return
      world.setPointerCapture(e.pointerId)
      this.drag={x:e.clientX,y:e.clientY,id:e.pointerId,distance:0}
    })
    world.addEventListener('pointermove',e=>{
      const d=this.drag
      if(!d||e.pointerId!==d.id)return
      const dx=e.clientX-d.x,dy=e.clientY-d.y
      d.x=e.clientX;d.y=e.clientY
      d.distance+=Math.abs(dx)+Math.abs(dy)
      if(cameraPages.includes(this.page))this.orbit(-dx*.008,dy*.006)
      else if(this.page==='race'&&!this.prefs.touch){
        this.pass.pointers.yaw=clamp(this.pass.pointers.yaw-dx*.006,-2.78,2.78)
        this.pass.pointers.pitch=clamp(this.pass.pointers.pitch+dy*.004,-.52,.48)
      }
    })
    world.addEventListener('pointerup',e=>{
      if(!this.drag||this.drag.id!==e.pointerId||this.drag.distance>=7)return
      if(this.clean)this.act('hide')
      else if(this.page==='photo'){
        const area=world.getBoundingClientRect()
        const d=this.pass.lens.focusAt((e.clientX-area.left)/area.width,1-(e.clientY-area.top)/area.height)
        if(!d)return
        const mark=get('focusMark')
        mark.style.left=e.clientX+'px'
        mark.style.top=e.clientY+'px'
        mark.animate([{opacity:1,scale:1.32},{opacity:1,scale:1,offset:.28},{opacity:0,scale:.97}],{duration:900})
        get('photoHint').textContent=(d>240?'∞':d.toFixed(d<10?2:1)+' m')+'　·　Tap to refocus'
        this.dirty=true
      }
    })
    world.addEventListener('lostpointercapture',()=>{this.drag=null})
    world.addEventListener('wheel',e=>{
      if(!cameraPages.includes(this.page))return
      e.preventDefault()
      const wheel=this.atWheel()
      this.pass.orbit.range=clamp(this.pass.orbit.range+e.deltaY*(wheel?.0014:.005),wheel?.97:3.3,wheel?3.5:9.4)
      this.compose()
    },{passive:false})
    for(const key of sliders){
      const input=slider('set-'+key)
      input.addEventListener('input',()=>{
        const p=this.prefs
        p.garage[p.model].tune[key]=input.valueAsNumber
        this.commit()
      })
    }
    for(const key of ['lensOffset','speedZoom','seatHeight','seatForward','headMotion'] as const){
      slider(key).addEventListener('input',()=>{
        this.prefs.framing[key]=Number(slider(key).value)
        this.snap=true
        this.commit()
      })
    }
    slider('volume').addEventListener('input',()=>{
      this.prefs.volume=Number(slider('volume').value)/100
      this.prefs.muted=false
      this.volume()
      this.commit()
    })
    for(const k of channelKeys)slider('mix-'+k).addEventListener('input',()=>{
      this.prefs.levels[k]=Number(slider('mix-'+k).value)/100
      this.sound.setLevels(this.prefs.levels)
      this.commit()
    })
    slider('exposure').addEventListener('input',()=>{
      this.pass.lens.exposure=2**(Number(slider('exposure').value)/10)
      this.compose(false)
    })
    slider('zoom').addEventListener('input',()=>{
      this.pass.orbit.fov=64-Number(slider('zoom').value)*.48
      this.compose(false)
    })
    slider('aperture').addEventListener('input',()=>{
      this.aperture(Number(slider('aperture').value))
      this.compose(false)
    })
    slider('playhead').addEventListener('input',()=>{
      this.replay.time=Number(slider('playhead').value)*this.replay.duration/1000
      this.replay.playing=false
      this.snap=this.dirty=true
    })
  }
  private atWheel(){
    return (this.page==='garage'||this.page==='photo'&&this.photoSource==='garage')&&this.ui.workshop.detail
  }
  private garageView(detail:Detail){
    this.ui.workshop.detail=detail
    Object.assign(this.pass.orbit,detail?
      {theta:detail==='front'?-1.94:-1.24,phi:.116,range:1.73,fov:30}:
      {theta:-.96,phi:.168,range:6.38,fov:34})
    this.ui.workshop.sync()
    this.snap=this.dirty=true
  }
  private orbit(dx:number,dy:number){
    const o=this.pass.orbit
    o.theta=this.atWheel()?clamp(o.theta+dx,-2.83,-.31):o.theta+dx
    o.phi=clamp(o.phi+dy,-.025,this.page==='garage'?.56:1.36)
    this.compose()
  }
  private aperture(stop:number){
    const film=this.pass.lens.film
    film.stop=stop
    slider('aperture').value=String(stop)
    const label=stop?'ƒ/'+film.aperture:'Sharp'
    get('fStop').textContent=label
    slider('aperture').setAttribute('aria-valuetext',label)
  }
  private compose(autofocus=true){
    this.dirty=true
    if(this.page!=='photo')return
    this.pass.lens.cut()
    if(autofocus&&this.pass.lens.film.focus){
      this.pass.lens.film.focus=0
      get('photoHint').textContent='Drag to orbit　·　Tap to focus'
    }
  }
  private wake(){
    if(!this.active||this.soundReady)return
    this.soundReady=true
    void this.sound.unlock().catch(()=>{this.soundReady=false})
  }
  private volume(){this.sound.setVolume(this.prefs.muted?0:this.prefs.volume)}
  private commit(){
    remember(this.prefs)
    this.ui.sync()
    this.dirty=true
  }
  private open(page:Page){
    this.drag=null
    this.clean=false
    this.requestSave=false
    this.page=page
    if(this.pass.lens.photo!==(page==='photo')){
      this.pass.lens.photo=page==='photo'
      this.pass.resize()
    }
    if(!pauseScreens.includes(page))this.scenePage=page==='maps'||page==='online'?'home':page
    if(page==='result')this.scenePage='result'
    this.pass.pointers.yaw=this.pass.pointers.pitch=0
    this.ui.page(page)
    this.pass.canvas.classList.toggle('turntable',cameraPages.includes(page))
    this.snap=this.dirty=true
    this.last=0
  }
  private lobby(message=''){
    get('roomStatus').textContent=message
    get('roomWaiting').hidden=true
    get('roomSetup').hidden=false
    get<HTMLDetailsElement>('serverDetails').open=!slider('serverURL').value
    this.open('online')
  }
  private join(create:boolean){
    if(this.duel||this.page!=='online')return
    const address=slider('serverURL').value.trim()
    const code=create?'':slider('roomCode').value.trim().toUpperCase()
    if(!address){this.lobby('Enter the race server address to play.');return}
    if(!create&&!codePattern.test(code)){this.lobby('Enter the six characters from your host.');return}
    const route=code.startsWith('A')?'aoba':'kirimine'
    if(code&&route!==this.pass.course.id){
      try{sessionStorage.setItem('touge:join',JSON.stringify([address,code]))}
      catch{this.lobby('Choose '+courses[route]+' in Maps, then join again.');return}
      location.hash=route
      location.reload()
      return
    }
    const p=this.prefs
    get('roomStatus').textContent='Connecting…'
    get('roomSetup').hidden=true
    try{
      this.duel=new Duel(address,code,{route:this.pass.course.id,weather:p.weather,night:p.night},this.stage,{
        created:invite=>{
          get('invite').textContent=invite
          get('roomWaiting').hidden=false
          get('roomStatus').textContent='Share this code with the other driver.'
        },
        pair:(weather,night)=>{
          this.stage.startOnline(!!code,3)
          this.stage.phase='grid'
          this.input.reset()
          this.pass.select(this.model,code?1:0)
          this.pass.environment(weather,night)
          get('screen').classList.add('duel')
          this.startRun()
        },
        start:delay=>{
          this.stage.startOnline(!!code,delay)
          this.last=performance.now()
        },
        result:()=>this.ui.results(this.stage),
        left:reason=>{
          if(this.stage.run.finished&&this.stage.online){
            this.ui.toast(reason,5)
            get('summary').querySelector('b')!.textContent='Disconnected'
            return
          }
          this.home()
          this.lobby(reason)
        },
      })
    }catch{this.lobby('Check the server address and use ws:// or wss://.')}
  }
  private startRun(){
    if(this.prefs.adaptive&&this.prefs.cap30&&this.pass.scale>.55)this.pass.rescale(.55)
    if(!this.stage.online)this.stage.start(this.prefs.event,this.prefs.hairpin,this.prefs.garage[this.prefs.model].tune)
    this.pass.fx.clear()
    this.replay.reset()
    this.replay.record(this.stage,0)
    this.pass.hideRival()
    this.lastBrake=this.previousImpact=0
    this.open('race')
  }
  private home(){
    this.duel?.close()
    this.duel=undefined
    get('screen').classList.remove('duel')
    if(this.stage.online){
      const p=this.prefs
      this.pass.select(p.model,p.paint[p.model],p.garage[p.model])
      this.pass.environment(p.weather,p.night)
    }
    this.input.reset()
    this.pass.fx.clear()
    this.pass.hideRival()
    this.stage.menu()
    this.lastBrake=0
    this.replay.reset()
    this.open('home')
  }
  private photo() {
    this.photoSource=this.page
    this.savedOrbit={...this.pass.orbit}
    this.photoLighting=this.pass.light.night
    this.input.reset()
    this.open('photo')
    if(this.photoSource!=='garage')this.reframe()
    else this.syncPhoto()
  }
  private syncPhoto(){
    slider('exposure').value='0'
    slider('zoom').value=String((64-this.pass.orbit.fov)/.48)
    this.pass.lens.exposure=1
    this.aperture(7)
    this.compose()
  }
  private reframe(){
    if(this.atWheel()){
      this.garageView(this.ui.workshop.detail)
      this.syncPhoto()
      return
    }
    const {ground,player,orbit}=this.pass
    const side=photoSide(ground,player.root.position,player.side,player.forward)
    Object.assign(orbit,{theta:side*.78,phi:.175,range:6.4,fov:35})
    this.syncPhoto()
    this.dirty=true
  }
  private back(){
    switch(this.page){
      case 'photo':
        this.pass.environment(this.prefs.weather,this.photoLighting,true)
        this.pass.lens.exposure=1
        Object.assign(this.pass.orbit,this.savedOrbit)
        this.open(this.photoSource)
        if(this.photoSource==='pause')this.scenePage='race'
        break
      case 'online':this.home();break
      case 'maps':case 'garage': this.open('home');break
      case 'settings':case 'controls': this.open(this.from);break
      case 'pause':this.open('race');break
      case 'race':this.act('pause');break
      case 'replay':
        this.replay.playing=false
        this.pass.fx.clear(true)
        this.open('result')
        break
      case 'result':this.home();break
    }
  }

  act(action:string){
    if(!this.active)return
    if(this.stage.online&&['photo','nextTurn','weather','sun','settings','controls'].includes(action))return
    const p=this.prefs,r=this.pass,dir=action.endsWith('-')?-1:1
    if(!['recover','snap','resume','restart','playback','pause','drive'].includes(action))this.sound.cue('select')
    if(this.page==='garage'){
      const shop=this.ui.workshop
      if(sections.includes(action as Section)){
        const wheels=shop.section==='wheels'
        shop.open(action as Section)
        if(action==='wheels'&&!wheels)this.garageView('rear')
        else if(action!=='wheels'&&shop.detail)this.garageView(null)
        shop.sync()
        return
      }
      if(/^detail[012]$/.test(action)){
        this.garageView(action==='detail1'?'front':action==='detail2'?'rear':null)
        return
      }
      if(shop.change(action,dir)){
        r.player.paint(p.paint[p.model],p.garage[p.model])
        r.lens.cut()
        this.commit()
        return
      }
    }
    if(features.includes(action as Feature)){
      const k=action as Feature
      p.graphics[k]=!p.graphics[k]
      r.configure(p.quality,p.graphics)
      this.commit()
      return
    }
    switch(action){
      case 'online':this.lobby();return
      case 'create':case 'join':this.join(action==='create');return
      case 'maps':this.open('maps');return
      case 'aoba':case 'kirimine':
        if(action===r.course.id){this.open('home');return}
        // The terrain, baked tree atlas and static light volumes belong to
        // one pass. Unload them before building another on low-memory GPUs.
        p.course=action
        remember(p)
        location.hash=action
        location.reload()
        return
      case 'home':this.home();return
      case 'back':case 'resume':this.back();return
      case 'drive':case 'restart':
        if(this.stage.online){this.home();this.lobby();return}
        this.startRun();return
      case 'nextTurn':
        p.hairpin=(p.hairpin+1)%hairpins
        this.commit()
        this.startRun()
        return
      case 'turn+':case 'turn-':
        p.hairpin=(p.hairpin+dir+hairpins)%hairpins
        break
      case 'pause':
        if(this.page==='race'){
          this.input.reset()
          get('pauseTitle').textContent=this.stage.online?'Race continues':'Paused'
          this.open('pause')
        }
        return
      case 'controls':case 'settings':
        this.from=this.page
        if(action==='controls')this.ui.guide(p.touch?2:this.input.usingPad?1:0)
        this.open(action)
        return
      case 'driving':case 'graphics':case 'sound':case 'cameraView':
        this.ui.settings(action)
        this.dirty=this.snap=true
        return
      case 'resetCamera':
        p.framing=r.framing=framing()
        p.view='chase'
        p.blur=p.hud=true
        this.snap=true
        break
      case 'resetMix':
        p.levels=mixLevels()
        this.sound.setLevels(p.levels)
        break
      case 'garage':
        this.open('garage')
        this.ui.workshop.open('paintwork',false)
        this.garageView(null)
        return
      case 'photo':this.photo();return
      case 'snap':
        this.requestSave=this.dirty=true
        if(r.lens.settling)this.ui.toast('Finishing photo…',4)
        return
      case 'reframe':this.reframe();return
      case 'hide':
        this.clean=!this.clean
        get('screen').classList.toggle('clean',this.clean)
        return
      case 'replay':
        this.replay.start()
        this.lastReplayTime=-1
        this.shot='trackside'
        this.pass.fx.clear()
        this.open('replay')
        return
      case 'playback':
        if(this.replay.time===this.replay.duration)this.replay.start()
        else this.replay.playing=!this.replay.playing
        this.dirty=true
        return
      case 'rate':
        this.replay.rate=next([1,.5,.25,2],this.replay.rate)
        this.dirty=true
        return
      case 'shot':
        this.shot=next(angles,this.shot)
        this.snap=this.dirty=true
        return
      case 'recover':
        if(this.stage.practice){
          this.startRun()
          this.sound.cue('reset')
          return
        }
        if(this.stage.recover()){
          this.replay.record(this.stage,0,true)
          r.fx.clear(true)
          this.snap=true
          this.ui.toast('Recovered　+3 s')
          this.sound.cue('reset')
        }
        return
      case 'event-':case 'event+':p.event=next(events,p.event,dir);break
      case 'car-':case 'car+':
        p.model=p.model==='kaido'?'tsuru':'kaido'
        r.select(p.model,p.paint[p.model],p.garage[p.model])
        break
      case 'weather':case 'weather-':case 'weather+':{
        const choice=next(weathers,r.light.weather,dir)
        r.environment(choice,r.light.night,this.page==='photo'||this.page==='settings'||(this.page==='replay'&&!this.replay.playing))
        this.dirty=true
        if(this.page!=='settings')this.ui.toast(skies[choice].name,1.1)
        if(this.page==='photo'){
          this.ui.weather(choice)
          return
        }
        p.weather=choice
        break
      }
      case 'sun':case 'sun-':case 'sun+':
        r.environment(r.light.weather,!r.light.night,this.page==='photo'||this.page==='settings'||(this.page==='replay'&&!this.replay.playing))
        if(this.page==='photo'){
          this.dirty=true
          const b=document.querySelector<HTMLButtonElement>('#photo .sun-tool')!
          b.innerHTML=svg(r.light.night?'moon':'sun')
          b.ariaLabel=b.title=r.light.night?'Switch to afternoon':'Switch to night'
          return
        }
        p.night=r.light.night
        break
      case 'audio':
        if(!p.volume){p.muted=false;p.volume=.78}
        else p.muted=!p.muted
        this.volume()
        break
      case 'fullscreen':{
        const mode=screenMode()
        if(mode.help){
          if(this.page==='race')this.act('pause')
          this.ui.toast('In Safari, tap Share → Add to Home Screen. Open the game from that icon to play fullscreen.',10)
        }else void mode.toggle().catch(()=>this.ui.toast('Fullscreen is unavailable in this browser.',4))
        return
      }
      case 'mobile':
        p.quality='low'
        p.adaptive=true
        p.graphics={...mobile}
        p.blur=false
        r.configure(p.quality,p.graphics)
        break
      case 'lite':case 'quality+':case 'quality-':{
        const choice=action==='lite'?'lite':next(presetOrder,p.adaptive||isLite(p.graphics)?'lite':p.quality,dir)
        p.adaptive=false
        p.quality=choice==='lite'?'low':choice
        p.graphics={...(choice==='lite'?lite:presets[p.quality])}
        if(choice==='lite')p.blur=false
        r.configure(p.quality,p.graphics)
        break
      }
      case 'scale+':case 'scale-':
        p.adaptive=false
        p.graphics.scale=next(resolutions,p.graphics.scale,dir)
        r.configure(p.quality,p.graphics)
        break
      case 'aa+':case 'aa-':
        p.graphics.aa=next(aaList,p.graphics.aa,dir)
        r.configure(p.quality,p.graphics)
        break
      case 'reflections+':case 'reflections-':case 'light+':case 'light-':
      case 'clouds+':case 'clouds-':case 'relief+':case 'relief-':
      case 'vegetation+':case 'vegetation-':case 'ambient+':case 'ambient-':{
        const k=action.slice(0,-1) as 'light'|'vegetation'|'reflections'|'ambient'|'clouds'|'relief'
        p.graphics[k]=next(qualityLevels,p.graphics[k],dir)
        r.configure(p.quality,p.graphics)
        break
      }
      case 'response+':case 'response-':
        p.response=next(responses,p.response,dir)
        break
      case 'unit+':case 'unit-':
        p.speedUnit=r.speedUnit=p.speedUnit===speedUnits[0]?speedUnits[1]:speedUnits[0]
        if(this.page==='race')this.ui.toast('Speed in '+p.speedUnit,1)
        break
      case 'view+':case 'view-':case 'camera':
        p.view=next(cameras,p.view,dir)
        this.snap=true
        if(this.page==='race')this.ui.toast(viewNames[p.view],1.05)
        break
      case 'hud':case 'blur':case 'cap30':case 'ghost':case 'rumble':case 'touch':p[action]=!p[action];break
      default:
        if(/^guide[012]$/.test(action)){
          this.ui.guide(Number(action[5]))
          return
        }
    }
    this.commit()
  }
  private key(code:string,pad=false){
    if(!this.active)return
    const page=this.page
    const horiz=code==='ArrowLeft'?-1:code==='ArrowRight'?1:0
    const vertical=code==='ArrowUp'?-1:code==='ArrowDown'?1:0
    const prev=()=>horiz<0?'-':'+'
    if(code==='Escape'){this.act('back');return}
    if(code==='KeyF'){this.act('fullscreen');return}
    if(code==='KeyM'){this.act('audio');return}
    if(code==='KeyU'&&['race','settings','home','replay'].includes(page)){this.act('unit+');return}
    if(code==='KeyN'&&this.prefs.event==='practice'){
      if(page==='home')this.act('turn+')
      if(page==='result'||page==='pause'||page==='race')this.act('nextTurn')
      return
    }
    if(page==='settings'||page==='garage'){
      const focused=document.activeElement
      const nav=focused?.closest('[role="tablist"]')
      const change=code==='KeyQ'||pad&&code==='KeyR'?-1:code==='KeyE'||pad&&code==='KeyP'?1:0
      if(change||horiz&&(nav||page==='settings'&&focused===document.body)){
        this.act(page==='garage'?this.ui.workshop.next(change||horiz):this.ui.nextTab(change||horiz))
        return
      }
      if(nav&&(code==='Home'||code==='End')){
        this.act(page==='garage'?(code==='Home'?'paintwork':'tune'):(code==='Home'?'driving':'sound'))
        return
      }
      if(horiz&&focused?.closest('.pair')){
        const pair=focused.closest('.pair')!.querySelectorAll('button')
        pair[horiz>0?1:0].click()
        return
      }
    }
    if(code==='KeyP'&&!['settings','controls','maps','online'].includes(page)){
      this.act(page==='photo'?'back':'photo')
      return
    }
    if(code==='KeyH'&&(page==='photo'||page==='replay')){this.act('hide');return}
    if(code==='KeyV'&&['home','garage','race','replay','photo'].includes(page)){this.act('weather');return}
    if(code==='KeyL'&&['home','garage','race','replay','photo'].includes(page)){this.act('sun');return}
    if(page==='race'){
      if(code==='KeyC')this.act('camera')
      if(code==='KeyR')this.act('recover')
      if(code==='KeyH')this.act('hud')
      return
    }
    const focused=document.activeElement
    if(pad&&code==='Enter'&&focused instanceof HTMLButtonElement){focused.click();return}
    if(page==='home'){
      if(code==='KeyB')this.act('maps')
      else if(code==='KeyO')this.act('online')
      else if(code==='KeyT'){
        this.prefs.event='practice'
        this.commit()
        this.startRun()
      }else if(!pad&&(code==='KeyW'||code==='ArrowUp'))this.act('drive')
      else if(horiz)this.act('event'+prev())
      else if(code==='KeyG')this.act('garage')
      else if(code==='KeyC')this.act('controls')
      else if(code==='Enter'||code==='Space')this.act('drive')
      else if(vertical)this.focus(vertical)
      return
    }
    if(page==='online'){
      if(vertical)this.focus(vertical)
      if(code==='Enter')this.act(slider('roomCode').value?'join':'create')
      return
    }
    if(page==='maps'){
      if(code==='Enter'||code==='Space')this.act(this.prefs.course==='aoba'?'kirimine':'aoba')
      if(vertical||horiz)this.focus(vertical||horiz)
      return
    }
    if(page==='photo'){
      if(code==='Enter')this.act('snap')
      else if(code==='KeyR')this.act('reframe')
      else this.orbit(horiz*.18,vertical*.09)
      return
    }
    if(page==='replay'){
      if(code==='Space'||code==='Enter')this.act('playback')
      if(code==='KeyC')this.act('shot')
      if(horiz){
        this.replay.time=clamp(this.replay.time+5*horiz,0,this.replay.duration)
        this.snap=this.dirty=true
      }
      return
    }
    if(page==='garage'){
      if(horiz&&focused instanceof HTMLInputElement){
        focused.value=String(focused.valueAsNumber+horiz)
        focused.dispatchEvent(new Event('input'))
      }else if(horiz&&focused?.closest('.swatches')){
        const nodes=focused.closest('.swatches')!.querySelectorAll('button')
        const node=nodes[(Number((focused as HTMLElement).dataset.index)+horiz+nodes.length)%nodes.length]
        node.focus()
        node.click()
      }else if(horiz)this.act('car'+prev())
      if(vertical)this.focus(vertical)
      if(code==='Enter'||code==='Space')this.act('back')
      return
    }
    if(vertical)this.focus(vertical)
    if(page==='controls'&&horiz)this.ui.nextGuide(horiz)
    if(pad&&focused instanceof HTMLInputElement&&horiz){
      focused.value=String(Number(focused.value)+horiz*5)
      focused.dispatchEvent(new Event('input'))
    }
    if(code==='Enter'||code==='Space'){
      if(page==='result')this.act('restart')
      if(page==='pause')this.act('resume')
      if(page==='controls'||page==='settings')this.act('back')
    }
  }
  private focus(dir:number){
    const items=visibleButtons(),start=items.indexOf(document.activeElement as HTMLElement)
    if(items.length)items[start<0?0:(start+dir+items.length)%items.length].focus()
  }
  private save(){
    this.requestSave=false
    this.pass.canvas.toBlob(blob=>{
      if(!blob){this.ui.toast('Photo unavailable');return}
      const link=document.createElement('a')
      link.download='Touge-'+models[this.prefs.model].replace(' ','-')+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.png'
      link.href=URL.createObjectURL(blob)
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),10000)
      this.ui.toast('Photo saved')
    },'image/png')
  }


  private drive(dt:number,v:Controls) {
    const stage=this.stage
    if(stage.online&&stage.phase==='grid')return
    if(stage.online)this.duel?.step(this.last)
    const original=stage.phase,lights=Math.ceil(stage.countdown)
    stage.update(dt,{...v,response:this.prefs.response},s=>{
      if(this.prefs.graphics.particles)this.pass.fx.sample(s.car,step)
      this.replay.record(s,readVehicleTelemetry(s.car).braking)
    })
    if(original!==stage.phase&&stage.phase==='drive')this.sound.cue('go')
    if(stage.phase==='countdown'&&lights!==Math.ceil(stage.countdown))this.sound.cue('select')
    this.lastBrake=stage.phase==='drive'?readVehicleTelemetry(stage.car).braking:0
    if(stage.online)this.duel?.publish(this.last,this.lastBrake,readVehicleTelemetry(stage.car).throttle)
    if(stage.car.impact>this.previousImpact+.1&&this.prefs.rumble)this.input.rumble(stage.car.impact)
    this.previousImpact=stage.car.impact
    if(stage.phase==='finish'){
      this.input.reset()
      this.ui.results(stage)
      this.open('result')
      this.sound.cue('finish')
    }
  }
  private nextFrame=0
  private skippedTime=0
  private draw=(now:number)=>{
    const dt=this.last?clamp((now-this.last)/1000,0,.136):0
    this.last=now
    requestAnimationFrame(this.draw)
    if(this.lost||document.hidden)return
    const stage=this.stage,r=this.pass,p=this.prefs
    const input=this.input.poll(this.page==='race')
    if(this.page==='race')this.drive(dt,input)
    else if(stage.online&&this.page==='pause')this.drive(dt,empty)
    const page=this.page
    const moving=page==='race'
    const view=page==='photo'?this.photoSource:this.scenePage
    const play=view==='replay'
    const menu=view==='home'||view==='garage'
    const streaming=page==='home'||page==='garage'||moving||page==='replay'&&this.replay.playing
    if(cameraPages.includes(page)&&(this.input.lookX||this.input.lookY))
      this.orbit(this.input.lookX*dt*1.95,this.input.lookY*dt*1.36)
    const rep=play?this.replay.advance(page==='replay'?dt:0):undefined
    const car=rep?.car??stage.car
    const brake=rep?.brake??this.lastBrake
    const sound=page==='result'?'finish':page==='home'||page==='garage'?'menu':
      moving&&stage.phase==='drive'||page==='replay'&&this.replay.playing?'drive':'pause'
    const other=rep?.other??stage.other
    const power=rep?.power??readVehicleTelemetry(car)
    const controls=rep?{...empty,brake,throttle:rep.throttle}:moving?
      {...input,brake,throttle:power.throttle}:empty
    const audioView=play?this.shot:menu?'menu':p.view
    const pop=this.sound.update(car,controls,dt,sound,listen(r.course,car,this.model==='kaido',audioView,other,
      rep?.otherThrottle??stage.otherThrottle,play?clamp(Math.sqrt(this.replay.rate),.61,1.21):1,
      r.light.uniforms.uRain.value),power)
    this.ui.tick(now)
    // Pace only the renderer. Continue reading touch controls and advancing
    // the simulation, replay clock and sound on every display tick.
    if((p.cap30||p.adaptive)&&streaming&&!this.dirty&&!this.snap&&!this.first){
      if(now+1<this.nextFrame){
        this.skippedTime+=dt
        return
      }
      const period=1000/(p.cap30||menu?30:60)
      this.nextFrame=(now-this.nextFrame>=period?now:this.nextFrame)+period
    }else this.nextFrame=0
    if(moving)this.ui.race(stage,this.input.usingPad)
    if(p.adaptive&&moving&&!this.snap&&stage.phase==='drive')
      r.rescale(this.autoScale.sample(now,r.scale,p.cap30))
    else this.autoScale.reset()
    const running=(!this.first&&!this.snap&&streaming)?Math.min(.136,dt+this.skippedTime):0
    this.skippedTime=0
    if(!this.dirty&&!streaming&&!this.first&&!r.lens.settling&&!this.requestSave)return
    if(!this.drag){
      const damp=1-Math.exp(-Math.max(dt,running)*13)
      r.pointers.yaw+=(this.input.lookX*1.96-r.pointers.yaw)*damp
      r.pointers.pitch+=(-this.input.lookY*.45-r.pointers.pitch)*damp
    }
    if(!moving||cameraPages.includes(page))r.pointers.pitch=r.pointers.yaw=0
    const outside=cameraPages.includes(page)||view==='result'
    const framePreview=page==='settings'&&this.ui.selectedTab==='cameraView'
    const viewType=framePreview?p.view:outside?'chase':menu?'menu':
      play?(this.shot==='trackside'||this.shot==='tracking'?'chase':this.shot):p.view
    const replayDt=play?Math.max(0,this.replay.time-this.lastReplayTime):0
    const visualDt=play?Math.min(.1,replayDt):running
    const replayCut=play&&(this.lastReplayTime>this.replay.time||replayDt>.32||rep?.cut===true)
    r.position(car,visualDt,viewType,this.snap||replayCut,brake,power)
    if(page==='photo'||view==='garage')r.orbitCamera(page!=='photo',this.atWheel()||null)
    else if(play&&this.shot==='trackside')r.trackside(car.s)
    else if(play&&this.shot==='tracking')r.tracking(car.s)
    else if(page==='result'){
      Object.assign(r.orbit,{theta:.72,phi:.19,range:6.65,fov:41})
      r.orbitCamera()
    }
    const ghost=!other&&p.ghost&&stage.event==='attack'&&view==='race'&&stage.phase==='drive'
      ?stage.run.ghostAt(stage.run.seconds):null
    if(other||ghost)r.rival(car,visualDt,other??ghost,!!ghost,rep?.otherBrake??stage.otherBrake)
    else r.hideRival()
    if(play&&page==='replay'){
      if(replayCut)r.fx.clear()
      if(replayDt>0&&p.graphics.particles)r.fx.sample(car,visualDt,power.wheelSpin)
      this.lastReplayTime=this.replay.time
      slider('playhead').value=String(this.replay.time/this.replay.duration*1000)
      get('replayClock').textContent=clock(this.replay.time).slice(0,-2)
      get('angle').textContent=this.shot==='trackside'?'Trackside':this.shot==='tracking'?'Tracking':viewNames[this.shot]
      get('rate').textContent=this.replay.rate+'×'
      const toggle=document.querySelector<HTMLButtonElement>('[data-do="playback"]')!
      if(toggle.dataset.play!==String(this.replay.playing)) {
        toggle.innerHTML=svg(this.replay.playing?'pause':'play')
        toggle.dataset.play=String(this.replay.playing)
      }
    }
    const blur=(moving||play)&&!this.snap&&!replayCut&&p.blur&&visualDt>0?roadShutter(car,play?dt:visualDt):0
    const flash=visualDt>0&&!replayCut?flameEnergy(pop,car.rpm,stage.online?0:p.garage[p.model].tune.engine):0
    r.draw(visualDt,blur,play?this.replay.time:menu?undefined:stage.elapsed,flash)
    if(page==='photo'){
      const pct=r.lens.settling?r.lens.sampleCount/r.lens.sampleLimit:0
      get('developing').style.transform='scaleX('+pct+')'
    }
    if(this.requestSave&&!r.lens.settling)this.save()
    this.dirty=this.snap=this.first=false
  }
}

async function boot(){
  try{
    const game=new Game()
    if(import.meta.env.DEV&&new URLSearchParams(location.search).has('test'))
      Object.assign(window,{game})
    await game.start()
    if(import.meta.env.MODE==='phone'){
      const {testPhone}=await import('../tools/phone-drive')
      testPhone(game)
    }
  }catch(error){
    console.error(error)
    const load=get('load')
    load.classList.remove('done')
    load.hidden=false
    load.querySelector('p')!.textContent=String(error).includes('WebGL')?
      'WebGL 2 could not start. Enable hardware acceleration in your browser and reload.':
      'The pass could not load. Check the game files and reload. '+String(error).slice(0,138)
  }
}
void boot()

