import {eventName, isDuel, type Stage} from '../sim/stage'
import {clamp,courses, type Course} from '../sim/course'
import {RUN_RULES} from '../sim/run'
import {finishes,models} from '../render/car/model'
import {qualityNames,viewNames,responseNames,type Preferences} from '../preferences'
import {get,layout,settingTabs,type Page,type SettingTab} from './layout'
import {svg} from './icons'
import {screenMode} from './fullscreen'
import {channelKeys} from '../audio/levels'
import {skies,type Weather} from '../render/weather'
import {Gauges,clock,score} from './gauges'
import {formatSpeed} from '../sim/speed'
import {Workshop} from './workshop'
import {isStockTune} from '../sim/tuning'
import {drivingCue,hairpins,practiceTurn,type Practice} from '../sim/practice'
import {aaName,customised,effects,features,isLite,lite,mobile,probeRes,shadowSizes,type Graphics} from '../render/quality'

const write=(id:string,value:string)=>{
  const el=get(id)
  if(el.textContent!==value)el.textContent=value
}
const all=(action:string)=>document.querySelectorAll<HTMLButtonElement>('button[data-do="'+action+'"]')
const delta=(v:number)=>(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(3)
export class Hud {
  readonly gauges:Gauges
  readonly workshop:Workshop
  selectedTab:SettingTab='driving'
  private guideIndex=0
  private toastTime=0
  private slideEnd=-10
  private lastGrid=''
  private drops=0
  private lastChain=0
  private lastCountdown=-1
  private visible:Page='home'
  constructor(readonly course:Course,readonly pref:Preferences) {
    layout(course)
    document.title='Tōge · '+courses[course.id]
    get('world').setAttribute('aria-label',courses[course.id]+' driving game')
    this.workshop=new Workshop(pref)
    this.workshop.open('paintwork',false)
    this.gauges=new Gauges(course)
    write('length',(course.length/1000).toFixed(2)+' km')
    write('drop',Math.round(course.drop)+' m')
    write('raceEvent',eventName[pref.event])
    this.guide(pref.touch?2:0)
    this.sync()
  }
  page(page:Page){
    this.visible=page
    for(const panel of document.querySelectorAll<HTMLElement>('.page'))panel.hidden=panel.id!==page
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
    get('screen').classList.remove('clean')
    get('toast').classList.remove('show')
    if(page==='settings')this.settings(this.selectedTab,false)
    if(page==='race'){
      this.lastGrid=''
      this.lastCountdown=-1
      this.slideEnd=-10
      this.drops=0
      this.lastChain=0
    }
    this.sync()
  }
  settings(tab:SettingTab,focus=true){
    this.selectedTab=tab
    for(const name of settingTabs){
      const button=get('tab-'+name),panel=get(name),selected=tab===name
      button.tabIndex=selected?0:-1
      button.setAttribute('aria-selected',String(selected))
      panel.hidden=!selected
      if(selected)panel.scrollTop=0
    }
    if(focus)get('tab-'+tab).focus({preventScroll:true})
  }
  nextTab(dir:number){
    return settingTabs[(settingTabs.indexOf(this.selectedTab)+dir+settingTabs.length)%settingTabs.length]
  }
  guide(i:number){
    this.guideIndex=i
    get('guide').dataset.guide=String(i)
    for(let k=0;k<3;k++)for(const b of all('guide'+k))b.setAttribute('aria-pressed',String(k===i))
  }
  nextGuide(dir:number){this.guide((this.guideIndex+dir+3)%3)}
  toast(msg:string,duration=1.75){
    write('toast',msg)
    this.toastTime=performance.now()+duration*1000
    get('toast').classList.add('show')
  }
  tick(now:number){
    if(this.toastTime&&now>this.toastTime){
      get('toast').classList.remove('show')
      this.toastTime=0
    }
  }
  weather(weather:Weather){
    const name=skies[weather].name
    write('conditions',name)
    for(const b of all('weather')){
      b.innerHTML=svg(weather==='rain'?'shower':weather==='fog'?'fog':'cloud')+(b.closest('#home')?'<span>'+name+'</span>':'')
      b.title=b.ariaLabel=name+' · Change weather (V)'
    }
  }
  sync(){
    const p=this.pref
    get('screen').classList.toggle('mobile',p.touch)
    const muted=p.muted||p.volume===0
    for(const b of all('audio')){
      b.innerHTML=svg(muted?'mute':'sound')
      b.title=b.ariaLabel=muted?'Unmute sound (M)':'Mute sound (M)'
    }
    for(const b of all('sun')){
      b.innerHTML=svg(p.night?'moon':'sun')+(b.closest('#home')?'<span>'+(p.night?'Night':'Late afternoon')+'</span>':'')
      b.title=b.ariaLabel=p.night?'Switch to afternoon':'Switch to night'
    }
    const mode=screenMode()
    const label=mode.active?'Exit fullscreen':mode.help?'Fullscreen setup':'Fullscreen'
    for(const b of all('fullscreen')){
      b.hidden=!mode.visible
      const row=b.classList.contains('row')
      b.innerHTML=svg(mode.active?'window':'screen')+(row?'<b>'+label+'</b><kbd class="enter">F</kbd>':'')
      b.title=b.ariaLabel=label+(p.touch?'':' (F)')
    }
    const finish=finishes[p.paint[p.model]]
    this.weather(p.weather)
    write('daytime',p.night?'Night':'Late afternoon')
    write('level',muted?'Muted':Math.round(p.volume*100)+'%')
    get<HTMLInputElement>('volume').value=String(Math.round(p.volume*100))
    for(const key of channelKeys){
      const level=String(Math.round(p.levels[key]*100))
      get<HTMLInputElement>('mix-'+key).value=level
      write('gain-'+key,level+'%')
    }
    const g=p.graphics
    const simple=isLite(g)
    const custom=p.adaptive?(Object.keys(g) as (keyof Graphics)[]).some(k=>g[k]!==mobile[k]):
      simple?g.scale!==lite.scale:customised(p.quality,g)
    write('preset',(p.adaptive?'Mobile':simple?'Lite':qualityNames[p.quality])+(custom?'  •  Custom':''))
    for(const k of features)for(const b of all(k))b.setAttribute('aria-checked',String(g[k]))
    write('scale',p.adaptive?'Auto':Math.round(g.scale*100)+'%')
    write('aa',aaName[g.aa])
    for(const k of ['light','reflections','vegetation','ambient','relief','clouds'] as const)
      write(k,g[k]==='low'?(k==='ambient'||k==='relief'?'Off':k==='clouds'?'Layered':effects.low):effects[g[k]])
    const canvas=get<HTMLCanvasElement>('world')
    write('pixels',[canvas.width+' × '+canvas.height,g.shadows?shadowSizes[g.light]+' px shadows':'Baked forest shadows',
      g.liveReflections?probeRes[g.reflections]+' px reflections':'Static reflections'].join('   ·   '))
    write('view',viewNames[p.view])
    const inside=p.view==='driver'
    const fov=p.view==='driver'?65:p.view==='chase'?50:p.view==='wide'?58:60
    for(const key of ['lensOffset','speedZoom','seatHeight','seatForward','headMotion'] as const){
      const input=get<HTMLInputElement>(key),value=p.framing[key]
      const seat=key==='seatHeight'||key==='seatForward'||key==='headMotion'
      input.value=String(value)
      input.disabled=seat&&!inside
      const label=key==='lensOffset'?(fov+value)+'°':key==='speedZoom'||key==='headMotion'?value+'%':
        (value>0&&key==='seatHeight'?'+':'')+value+' cm'
      input.setAttribute('aria-valuetext',label)
      write('label-'+key,label)
    }
    write('cameraNote',inside?'Head motion leans into braking and turns your view toward the exit.':'Select Driver to adjust the seat and head motion in both cars.')
    write('response',responseNames[p.response])
    write('speedUnit',p.speedUnit)
    const training=p.event==='practice'
    get('descent').hidden=training
    get('practiceSelect').hidden=!training
    for(const b of all('nextTurn'))b.hidden=!training
    const valley=this.course.id==='aoba'
    for(const b of all('recover'))b.title=b.ariaLabel=training?'Restart bend (R)':'Return to road (+3 s)'
    const turn=practiceTurn(this.course,p.hairpin)
    write('turnName',this.turnName(turn))
    for(const opt of ['ghost','blur','cap30','hud','touch','rumble'] as const)
      for(const b of all(opt))b.setAttribute('aria-checked',String(p[opt]))
    this.workshop.sync()
    write('model',models[p.model]+(isStockTune(p.garage[p.model].tune)?'':'　·　Modified'))
    write('garageCar',models[p.model])
    get('modelSwatch').style.backgroundColor='#'+finish.value.toString(16).padStart(6,'0')
    write('carIndex',p.model==='kaido'?'01 / 02':'02 / 02')
    write('paintName',finish.name)
    finishes.forEach((_,i)=>all('paint'+i).forEach(b=>b.setAttribute('aria-pressed',String(i===p.paint[p.model]))))
    write('raceEvent',get('screen').classList.contains('duel')?'Private duel':training?(valley?'Bend ':'Hairpin ')+(p.hairpin+1)+' / '+hairpins:eventName[p.event])
    get('event').innerHTML=svg(p.event==='attack'?'watch':p.event==='drift'||training?'drift':'flag')+(valley&&training?'Bend practice':eventName[p.event])
    get('telemetry').hidden=!p.hud
  }
  private turnName(turn:Practice){
    return (turn.number+1)+' / '+hairpins+'　'+turn.angle+'° '+(turn.direction>0?'right':'left')
  }
  private coach(turn:Practice,stage:Stage,pad:boolean){
    const c=stage.car,touch=this.pref.touch
    const cue=drivingCue(turn,c)
    const direction=turn.direction>0?'right':'left'
    const hand=touch?'Drift':pad?'A':'Space'
    const key=touch||pad?direction:turn.direction>0?'D':'A'
    const gas=touch?'gas':pad?'RT':'W'
    const caption=this.course.id==='aoba'?{
      approach:'Ease into the '+direction+'　·　'+Math.max(1,Math.round(turn.entry-c.s))+' m',
      turn:'Turn '+direction+' gently',
      hold:'Feather '+gas+'　·　small corrections',
      release:'Straighten up',
      exit:'Power out',
    }[cue]:{
      approach:'Hold '+gas+'　·　'+direction+' in '+Math.max(1,Math.round(turn.entry-c.s))+' m',
      turn:(touch||pad?'Steer '+key:'Hold '+key)+' + tap '+hand,
      hold:'Hold '+gas+' + '+key,
      release:'Release steering',
      exit:'Power out',
    }[cue]
    write('instruction',caption)
    const panel=get('coach')
    if(panel.dataset.cue!==cue)panel.dataset.cue=cue
    const range=cue==='approach'?[turn.grid,turn.entry]:cue==='hold'?[turn.entry,turn.release]:null
    const distance=Math.max(0,c.forward*Math.cos(c.yaw)-c.side*Math.sin(c.yaw))*.18
    const amount=range?clamp((range[1]-c.s-distance)/(range[1]-range[0])):1
    get('turnMeter').style.transform='scaleX('+amount+')'
  }
  race(stage:Stage,usingPad:boolean){
    const car=stage.car,run=stage.run,p=this.pref
    const grid=stage.phase==='grid'
    const key=stage.phase+String(usingPad)+String(p.touch)+stage.event
    if(key!==this.lastGrid) {
      get('grid').hidden=!grid
      if(grid){
        const input=p.touch?'Gas':usingPad?'RT':'W'
        let help=p.touch?'Tap Drift while turning to slide':usingPad?'LT brake　 A drift　 Y camera　 LB recover':'A/D steer　 S brake　 Space drift　 C camera　 R recover'
        if(stage.other)help='Three-second countdown　·　Non-contact race'
        if(stage.event==='drift')help='Link slides for a multiplier　·　Bank on the straights'
        if(stage.practice)help=this.turnName(stage.practice)+(p.touch?'　·　Follow the cues':usingPad?'　·　LB to retry':'　·　R to retry　 N next')
        if(stage.practice&&stage.modified)help=this.turnName(stage.practice)+'　·　Cues set for stock cars'
        else if(stage.modified&&!stage.other)help='Modified class　·　Stock records are separate'
        get('grid').innerHTML=`<b>Hold <kbd>${input}</kbd> to ${stage.other?'start':'launch'}</b><small>${help}</small>`
      }
      this.lastGrid=key
    }
    const countdown=stage.phase==='countdown'?Math.ceil(stage.countdown):stage.other&&stage.phase==='drive'&&stage.elapsed<.72?0:-1
    if(countdown!==this.lastCountdown){
      get('lights').innerHTML=countdown<0?'':countdown===0?'GO':'<small>Hold throttle</small>'+countdown
      this.lastCountdown=countdown
    }
    if(!p.hud)return
    let rival=stage.other?.s
    if(!stage.other&&p.ghost&&stage.event==='attack')rival=run.ghostAt(run.seconds)?.s
    get('coach').hidden=grid||!stage.practice
    if(stage.practice&&!grid)this.coach(stage.practice,stage,usingPad)
    this.gauges.draw(car,rival,p.speedUnit,stage.practice?.finish)
    const time=clock(run.seconds)
    if(get('timer').textContent!==time)get('timer').innerHTML=time.slice(0,-4)+'<span>'+time.slice(-4)+'</span>'
    write('progress',Math.floor(clamp(run.progress/run.length)*100)+'%')
    let split='',tone=''
    if(stage.practice){
      split=stage.practice.touches?'Wall contact':this.turnName(stage.practice)
      tone=stage.practice.touches?'behind':''
    }else if(stage.other){
      const gap=car.s-stage.other.s
      split=stage.otherTime?'Rival  '+clock(stage.otherTime):
        Math.abs(gap)<.6?'Side by side':(gap<0?'Behind　':'Ahead　')+Math.abs(gap).toFixed(Math.abs(gap)<10?1:0)+' m'
      tone=gap>1?'ahead':gap< -1?'behind':''
    } else if(stage.event==='attack'&&run.bestTime){
      split=run.delta!=null&&car.s>2?delta(run.delta)+' s':'Best　'+clock(run.bestTime)
      if(run.delta!=null&&car.s>2)tone=run.delta<0?'ahead':'behind'
    } else if(stage.event==='drift'&&run.bestScore)split='Best　'+score(run.bestScore)+' pts'
    write('split',split)
    get('split').className=tone
    const points=run.score>0||stage.event==='drift'?score(run.score)+' pts':''
    write('raceScore',points)
    if(run.drifting)this.slideEnd=stage.elapsed
    if(this.drops!==run.drops && this.lastChain>25)this.toast('Chain lost',1)
    else if(this.lastChain>25&&run.chain===0&&run.drops===this.drops)this.toast('+'+score(this.lastChain)+' banked',1.1)
    this.drops=run.drops
    this.lastChain=run.chain*run.multiplier
    get('flow').classList.toggle('active',run.chain>0)
    if(run.chain>0){
      get('chain').innerHTML=score(run.chain)+'<span>×'+run.multiplier.toFixed(2).replace(/0$/,'')+'</span>'
      write('slide',(run.links?run.links+' linked　·　':'')+Math.round(Math.abs(car.slip)*180/Math.PI)+'°')
      get('grace').style.transform='scaleX('+clamp(1-(stage.elapsed-this.slideEnd)/RUN_RULES.chainGrace)+')'
    }
  }
  results(stage:Stage){
    const r=stage.run,duel=isDuel(stage.event)
    const badge=stage.modified?'　/　Modified':''
    write('resultEvent',eventName[stage.event]+'　/　'+courses[this.course.id]+badge)
    write('verdict',duel?(stage.ahead?'Victory':'Second place'):stage.event==='drift'&&r.newBestScore?'New high score':r.newBestTime?'Personal best':'Run complete')
    write('finalTime',clock(r.seconds))
    write('finalPoints',score(r.score))
    get('finalTime').classList.toggle('best',r.newBestTime)
    get('finalPoints').classList.toggle('best',r.newBestScore)
    const stat=(name:string,val:string)=>'<p>'+name+'<b>'+val+'</b></p>'
    if(stage.online){
      const gap=r.seconds-stage.otherTime
      write('resultEvent','Private duel　/　'+courses[this.course.id])
      write('verdict',stage.otherTime?(Math.abs(gap)<.0005?'Tie':gap<0?'Victory':'Second place'):'Finished')
      get('finalTime').classList.remove('best')
      get('finalPoints').classList.remove('best')
      get('summary').innerHTML=stat('Rival',stage.otherTime?clock(stage.otherTime):'Still racing')+
        (stage.otherTime?stat('Gap',delta(gap)+' s'):'')+stat('Top speed',formatSpeed(stage.peakSpeed,this.pref.speedUnit))+
        stat('Recovery penalties','+'+(r.penalties*3)+' s')
      return
    }
    if(stage.practice){
      const turn=stage.practice,unit=this.pref.speedUnit
      write('resultEvent','Practice　/　'+this.turnName(turn)+badge)
      write('verdict',turn.touches?'Wall contact':turn.driftTime>1?'Clean drift':'Clean turn')
      get('summary').innerHTML=stat('Entry speed',formatSpeed(turn.entrySpeed,unit))+
        stat('Exit speed',formatSpeed(turn.exitSpeed,unit))+
        stat('Time sliding',turn.driftTime.toFixed(2)+' s')+
        stat('Peak angle',Math.round(stage.maxAngle)+'°')+
        stat('Wall contacts',String(turn.touches))
      return
    }
    get('summary').innerHTML=
      (duel?stat('Rival',stage.otherTime?clock(stage.otherTime):Math.round(stage.car.s-stage.other!.s)+' m behind'):'')+
      stat('Best time',r.newBestTime?'<em>New　</em>'+clock(r.bestTime):clock(r.bestTime))+
      stat('Best drift score',(r.newBestScore?'<em>New　</em>':'')+score(r.bestScore))+
      stat('Top speed',formatSpeed(stage.peakSpeed,this.pref.speedUnit))+
      stat('Best chain',score(stage.maxChain)+' pts')+
      (r.penalties?stat('Recovery penalties','+'+(r.penalties*3)+' s'):'')
  }
}
