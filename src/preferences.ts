import type {ModelId} from './render/car/model'
import type {Quality,View} from './render/pass'
import type {Response} from './sim/types'
import {validGraphics,qualityLevels,mobile as mobileGraphics,type Graphics} from './render/quality'
export {qualityNames,qualityLevels} from './render/quality'
import {events,type EventType} from './sim/stage'
import {clamp,type CourseId} from './sim/course'
import {mixLevels,type Levels} from './audio/levels'
import {weathers,type Weather} from './render/weather'
import type {SpeedUnit} from './sim/speed'
import {hairpins} from './sim/practice'
import {framing,type Framing} from './render/chase'
import {finishes,option,readSetup,type Setup} from './garage'
export const cameras:View[]=['chase','wide','hood','driver','nose']
export const responses:Response[]=['smooth','road','sport']
export const responseNames={smooth:'Relaxed',road:'Progressive',sport:'Direct'}
export const viewNames={chase:'Chase',wide:'Far chase',hood:'Hood',driver:'Driver',nose:'Bumper'}
export interface Preferences{
  course:CourseId
  model:ModelId
  paint: Record<ModelId,number>
  garage: Record<ModelId,Setup>
  night:boolean
  weather:Weather
  levels:Levels
  volume:number
  muted:boolean
  quality:Quality
  graphics:Graphics
  event:EventType
  view:View
  framing:Framing
  response:Response
  speedUnit:SpeedUnit
  hairpin:number
  ghost:boolean
  blur:boolean
  cap30:boolean
  adaptive:boolean
  rumble:boolean
  touch:boolean
  hud:boolean
}
const key='kirimine:options:v1'
export function next<T>(options:T[],value:T,dir=1){
  return options[(options.indexOf(value)+dir+options.length)%options.length]
}
export function preferences():Preferences{
  let stored:Partial<Preferences>={}
  try {stored=JSON.parse(localStorage.getItem(key)??'null')||{}}catch{}
  const paint=(id:ModelId,fallback:number)=>{
    const i=stored.paint?.[id]
    return option(i,finishes,fallback)
  }
  const mobile=typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches
  const quality:Quality=qualityLevels.includes(stored.quality!)?stored.quality!:mobile?'low':'high'
  const route=typeof location==='undefined'?'':location.hash.slice(1)
  const adaptive=quality==='low'&&(stored.adaptive===true||(mobile&&!stored.graphics&&!stored.quality))
  const graphics=validGraphics(quality,stored.graphics??(adaptive?mobileGraphics:undefined),mobile)
  // The previous auto preset saved its 50% starting scale, never the live scale.
  if(adaptive&&graphics.scale===.5){
    graphics.scale=mobileGraphics.scale
    if(graphics.aa==='off')graphics.aa=mobileGraphics.aa
  }
  return {
    course:route==='aoba'||route==='kirimine'?route:stored.course==='aoba'?'aoba':'kirimine',
    model:stored.model==='tsuru'?'tsuru':'kaido',
    paint:{kaido:paint('kaido',0),tsuru:paint('tsuru',1)},
    garage:{kaido:readSetup(stored.garage?.kaido),tsuru:readSetup(stored.garage?.tsuru)},
    night:stored.night===true,
    weather:weathers.includes(stored.weather!)?stored.weather!:'clear',
    levels:mixLevels(stored.levels),
    volume:Number.isFinite(stored.volume)?clamp(stored.volume!):.78,
    muted:stored.muted===true,
    quality,
    adaptive,
    graphics,
    event:events.includes(stored.event!)?stored.event!:'attack',
    view:cameras.includes(stored.view!)?stored.view!:'chase',
    framing:framing(stored.framing),
    response:responses.includes(stored.response!)?stored.response!:'road',
    speedUnit:stored.speedUnit==='km/h'?'km/h':'mph',
    hairpin:Number.isInteger(stored.hairpin)&&stored.hairpin!>=0&&stored.hairpin!<hairpins?stored.hairpin!:0,
    ghost:stored.ghost!==false,
    blur:typeof stored.blur==='boolean'?stored.blur:!(mobile&&quality==='low'),
    cap30:stored.cap30===true,
    rumble:stored.rumble!==false,
    touch:typeof stored.touch==='boolean'?stored.touch:typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches,
    hud:stored.hud!==false,
  }
}
export function remember(pref:Preferences){
  try{localStorage.setItem(key,JSON.stringify(pref))}catch{}
}
