import {appearance,calipers,coats,finishes,kits,liveries,parts,rimColours,rims,type PaintKey} from '../garage'
import {stockTune,TUNE_LIMITS,tuneSpecs,isStockTune} from '../sim/tuning'
import {VEHICLE_SPEC} from '../sim/vehicle'
import {speedIn} from '../sim/speed'
import type {Preferences} from '../preferences'

export const sections=['paintwork','wheels','upgrades','tune'] as const
export type Section=typeof sections[number]
export type Detail='front'|'rear'|null
const names=['Body','Wheels','Parts','Tune']
type Slider=keyof typeof TUNE_LIMITS
type Part=keyof typeof parts
export const sliders=Object.keys(TUNE_LIMITS) as Slider[]
const items=Object.keys(parts) as Part[]
const labels:Record<Slider|Part,string>={
  engine:'Engine',tyres:'Tyres',brakes:'Brakes',weight:'Weight',
  finalDrive:'Final drive',frontPsi:'Front tyres',rearPsi:'Rear tyres',brakeBias:'Front bias',suspension:'Springs',
}
const advice:Record<Slider,string>={
  finalDrive:'Shorter gears pull harder and reach redline sooner.',
  frontPsi:'32 psi gives the most grip. More pressure sharpens turn-in.',
  rearPsi:'32 psi gives the most grip. A softer rear can help the car rotate.',
  brakeBias:'More front bias settles the car under braking. Less helps it rotate.',
  suspension:'Firm springs reduce body roll. Softer springs improve grip.',
}
const descriptions:Record<Part,string[]>={
  engine:['Factory boost and throttle response.','More boost from the stock turbo.','More top-end power, with a longer wait for boost.'],
  tyres:['Progressive breakaway on road tyres.','More grip with a stiffer sidewall.','Maximum grip and a sharper breakaway.'],
  brakes:['Standard callipers and ABS.','More braking force with less pedal travel.','Firmer pedal response and finer ABS control.'],
  weight:['Standard kerb weight.','Shed 50 kg for quicker direction changes.','Shed 110 kg to reduce inertia in tight bends.'],
}
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T
const value=(id:string,v:string)=>{
  const e=byId(id)
  if(e.textContent!==v)e.textContent=v
}
const colours=(key:string,options:{name:string,value:number}[])=>
  `<div class="swatches" id="${key}s">${options.map((f,i)=>`<button data-do="${key}${i}" data-index="${i}"
    aria-label="${f.name}" title="${f.name}" style="--finish:#${f.value.toString(16).padStart(6,'0')}"></button>`).join('')}</div>`
const cycle=(label:string,key:string,pair:(id:string,label:string)=>string,attr='')=>
  `<div class="fit" ${attr}><span>${label}</span><strong id="fit-${key}"></strong>${pair(key,label.toLowerCase())}</div>`
export function workshopLayout(pair:(id:string,label:string)=>string,submit:(id:string,label:string,shortcut:boolean)=>string){
  return `<div class="shop-fade"></div>
    <div class="shop">
      <div class="chooser"><div><small>Garage <b id="carIndex"></b></small><h2 id="garageCar"></h2></div>${pair('car','car')}</div>
      <div class="build"><small id="classification"></small><span id="layoutName"></span></div>
      <nav class="categories" role="tablist" aria-label="Customise car">
        ${sections.map((key,i)=>`<button role="tab" id="shop-${key}" aria-controls="${key}" data-do="${key}">${names[i]}</button>`).join('')}
      </nav>
      <div class="work">
        <div id="paintwork" role="tabpanel" aria-labelledby="shop-paintwork">
          <small>Colour <b id="paintName"></b></small>
          ${colours('paint',finishes)}
          ${cycle('Finish','coat',pair)}
          ${cycle('Livery','livery',pair)}
          ${cycle('Aero kit','kit',pair)}
        </div>
        <div id="wheels" role="tabpanel" aria-labelledby="shop-wheels" hidden>
          ${cycle('Design','wheel',pair)}
          <div><small>Wheel finish <b id="rimName"></b></small>${colours('rim',rimColours)}</div>
          <div><small>Callipers <b id="caliperName"></b></small>${colours('caliper',calipers)}</div>
        </div>
        <div id="upgrades" role="tabpanel" aria-labelledby="shop-upgrades" hidden>
          ${items.map(k=>cycle(labels[k],k,pair,`data-info="${k}"`)).join('')}
          <p id="partAdvice" class="shop-note"></p>
        </div>
        <div id="tune" role="tabpanel" aria-labelledby="shop-tune" hidden>
          ${sliders.map(k=>{
            const {min,max,stock}=TUNE_LIMITS[k]
            return `<div class="fit" data-info="${k}"><label for="set-${k}">${labels[k]}</label>
              <strong id="fit-${k}"></strong><span class="tune-range" style="--stock:${100*(stock-min)/(max-min)}%">
              <input type="range" min="${min}" max="${max}" id="set-${k}" step="1"></span></div>`
          }).join('')}
          <p id="tuneAdvice" class="shop-note"></p>
        </div>
      </div>
      <div class="build-bottom">
        <div class="shop-line"><small>Specs</small><button id="resetBuild" data-do="resetBuild">Restore stock</button></div>
        <div class="specs">${['Power','Mass','Grip','Braking'].map((n,i)=>`<div><small>${n}</small><strong id="spec${i}"></strong></div>`).join('')}</div>
        ${submit('back','Select car',false)}
      </div>
    </div>
    <div class="shop-view"><small>Drag to rotate</small><div>${['Car','Front wheel','Rear wheel'].map((s,i)=>
      `<button data-do="detail${i}">${s}</button>`).join('')}</div></div>`
}

export class Workshop{
  section:Section='paintwork'
  detail:Detail=null
  private part:Part='engine'
  private slider:Slider='finalDrive'
  constructor(private readonly p:Preferences){
    const hint=(e:Event)=>{
      if(!(e.target instanceof Element))return
      const k=e.target.closest<HTMLElement>('[data-info]')?.dataset.info
      if(!k)return
      if(Object.hasOwn(parts,k))this.part=k as Part
      else if(Object.hasOwn(TUNE_LIMITS,k))this.slider=k as Slider
      else return
      this.help()
    }
    byId('garage').addEventListener('pointerover',hint)
    byId('garage').addEventListener('focusin',hint)
  }
  private help(){
    const {model,garage,speedUnit}=this.p,t=garage[model].tune
    const k=this.slider
    const {ratios,redlineRpm,wheelRadius,finalDrive}=VEHICLE_SPEC
    const roll=speedIn(redlineRpm*(Math.PI*2/60)*wheelRadius/(finalDrive*t.finalDrive/100),speedUnit)
    const gears=ratios.map(r=>Math.round(roll/r)).join('  /  ')
    const hint=k==='finalDrive'?`Redline　${gears} ${speedUnit}`:advice[k]
    value('tuneAdvice',hint)
    value('partAdvice',descriptions[this.part][t[this.part]])
    byId('tuneAdvice').title=advice[k]
  }
  open(section:Section,focus=true){
    this.section=section
    for(const k of sections){
      const selected=k===section,b=byId('shop-'+k)
      b.tabIndex=selected?0:-1
      b.setAttribute('aria-selected',String(selected))
      byId(k).hidden=!selected
    }
    byId('garage').dataset.section=section
    if(focus)byId('shop-'+section).focus({preventScroll:true})
  }
  next(dir:number){return sections[(sections.indexOf(this.section)+dir+sections.length)%sections.length]}
  change(action:string,dir:number){
    const p=this.p,id=p.model,setup=p.garage[id],t=setup.tune
    const cycle=action.slice(0,-1)
    const chip=/^(paint|rim|caliper)(\d+)$/.exec(action)
    if(chip){
      const k=chip[1] as 'paint'|'rim'|'caliper',i=Number(chip[2])
      if(k==='paint'){if(i<finishes.length)p.paint[id]=i}
      else if(i<appearance[k].length)setup[k]=i
    }else if(Object.hasOwn(appearance,cycle)){
      const k=cycle as PaintKey,n=appearance[k].length
      setup[k]=(setup[k]+dir+n)%n
    }else if(Object.hasOwn(parts,cycle)){
      const k=this.part=cycle as Part
      t[k]=((t[k]+dir+3)%3) as 0|1|2
    }else if(action==='resetBuild'){
      switch(this.section){
        case 'paintwork':p.paint[id]=id==='kaido'?0:1;setup.coat=setup.kit=setup.livery=0;break
        case 'wheels':setup.wheel=setup.rim=setup.caliper=0;break
        case 'upgrades':for(const k of items)t[k]=0;break
        case 'tune':for(const k of sliders)t[k]=stockTune[k];break
      }
    }else return false
    return true
  }
  sync(){
    const p=this.p,id=p.model,setup=p.garage[id],t=setup.tune
    const stock=isStockTune(t)
    value('classification',stock?'Stock':'Modified')
    value('layoutName',(id==='kaido'?'Turbo I6':'Turbo I4')+'　/　RWD　/　5-speed')
    value('fit-wheel',rims[setup.wheel])
    value('fit-coat',coats[setup.coat])
    value('fit-livery',liveries[setup.livery])
    value('fit-kit',kits[setup.kit])
    value('rimName',rimColours[setup.rim].name)
    value('caliperName',calipers[setup.caliper].name)
    for(const k of ['rim','caliper'] as const){
      byId(k+'s').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===setup[k])))
    }
    const view=this.detail==='front'?1:this.detail==='rear'?2:0
    document.querySelectorAll('.shop-view button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===view)))
    for(const k of items)value('fit-'+k,parts[k][t[k]])
    for(const k of sliders){
      const x=byId<HTMLInputElement>('set-'+k)
      const str=k==='finalDrive'?(t[k]*VEHICLE_SPEC.finalDrive/100).toFixed(2):t[k]+(k.endsWith('Psi')?' psi':'%')
      value('fit-'+k,str)
      x.value=String(t[k])
      x.setAttribute('aria-valuetext',str)
    }
    const def=tuneSpecs(stockTune),current=tuneSpecs(t)
    const keys=['power','mass','grip','braking'] as const
    for(const [i,key] of keys.entries()){
      const val=current[key],line=byId('spec'+i)
      value(line.id,val+[' hp',' kg','%','%'][i])
      const delta=(val-def[key])*(i===1?-1:1)
      line.dataset.better=delta>0?'yes':delta<0?'no':''
      line.title=`Stock　${def[key]}${[' hp',' kg','%','%'][i]}`
    }
    value('resetBuild',['Reset body','Reset wheels','Reset parts','Reset tune'][sections.indexOf(this.section)])
    this.help()
  }
}
