export type Quality='low'|'auto'|'high'|'ultra'
export type AA='off'|'msaa'|'taa'|'hybrid'
export const featureNames={
  shadows:'Dynamic shadows',liveReflections:'Live reflections',liveMirrors:'Live mirrors',
  distantDetail:'Distant trees and peaks',groundCover:'Grass and undergrowth',particles:'Smoke, spray and leaves',
  bloom:'Bloom and lens flare',
}
export type Feature=keyof typeof featureNames
export const features=Object.keys(featureNames) as Feature[]
type Switches=Record<Feature,boolean>
const enabled:Switches={shadows:true,liveReflections:true,liveMirrors:true,distantDetail:true,groundCover:true,particles:true,bloom:true}
export interface Graphics extends Switches {
  scale:number
  aa:AA
  light:Quality
  reflections:Quality
  vegetation:Quality
  ambient:Quality
  clouds:Quality
  relief:Quality
}
export const qualityLevels:Quality[]=['low','auto','high','ultra']
export const presetOrder:('lite'|Quality)[]=['lite',...qualityLevels]
export const qualityNames={low:'Performance',auto:'Balanced',high:'Ultra',ultra:'Cinematic'}
export const aaList:AA[]=['off','msaa','taa','hybrid']
export const aaName={off:'Off',msaa:'4× MSAA',taa:'Temporal AA',hybrid:'Temporal + 4× MSAA'}
export const resolutions=[.35,.4,.5,.55,.65,.75,.85,1,1.15,1.25,1.5,1.75,2]
export const effects={low:'Low',auto:'High',high:'Ultra',ultra:'Cinematic'}
export const presets:Record<Quality,Graphics>={
  low:{...enabled,scale:.75,aa:'off',light:'low',reflections:'low',vegetation:'low',ambient:'low',clouds:'low',relief:'low'},
  auto:{...enabled,scale:1,aa:'taa',light:'auto',reflections:'auto',vegetation:'auto',ambient:'auto',clouds:'auto',relief:'auto'},
  high:{...enabled,scale:1,aa:'hybrid',light:'high',reflections:'high',vegetation:'high',ambient:'high',clouds:'high',relief:'high'},
  ultra:{...enabled,scale:1.5,aa:'hybrid',light:'ultra',reflections:'ultra',vegetation:'ultra',ambient:'ultra',clouds:'ultra',relief:'ultra'},
}
export const lite:Graphics={...presets.low,scale:.5,shadows:false,liveReflections:false,liveMirrors:false,
  distantDetail:false,groundCover:false,particles:false,bloom:false}
export const isLite=(g:Graphics)=>features.every(k=>!g[k])&&g.aa==='off'&&g.light==='low'&&
  g.reflections==='low'&&g.vegetation==='low'&&g.ambient==='low'&&g.clouds==='low'&&g.relief==='low'
export const shadowSizes={low:1536,auto:3072,high:4096,ultra:5120}
export const probeRes={low:128,auto:256,high:384,ultra:512}
export const reflectionRate={low:1,auto:1,high:2,ultra:6}
export const visibility={low:[23,55,226],auto:[38,87,380],high:[49,101,432],ultra:[62,127,485]}
export const opticalSamples={low:0,auto:5,high:8,ultra:12}
export const temporal=(mode:AA)=>mode==='taa'||mode==='hybrid'
export const multisample=(mode:AA)=>mode==='msaa'||mode==='hybrid'
export function validGraphics(base:Quality,custom?:Partial<Graphics>,mobile=false):Graphics{
  const defaults=mobile&&base==='low'?lite:presets[base]
  if(!custom)return {...defaults}
  const tier=(k:keyof Omit<Graphics,'scale'|'aa'|Feature>)=>
    qualityLevels.includes(custom[k]!)?custom[k]!:defaults[k]
  const switches={...enabled}
  for(const k of features)switches[k]=typeof custom[k]==='boolean'?custom[k]:defaults[k]
  return {
    ...switches,
    scale:resolutions.includes(custom.scale!)?custom.scale!:defaults.scale,
    aa:aaList.includes(custom.aa!)?custom.aa!:defaults.aa,
    light:tier('light'),
    reflections:tier('reflections'),
    vegetation:tier('vegetation'),
    ambient:tier('ambient'),
    clouds:tier('clouds'),
    relief:tier('relief'),
  }
}
export const customised=(base:Quality,graphics:Graphics)=>
  (Object.keys(graphics) as (keyof Graphics)[]).some(k=>presets[base][k]!==graphics[k])
export function imageSize(width:number,height:number,dpr:number,scale:number,maxSize:number,mobile:boolean) {
  // Include browser scaling once and keep large HDR MSAA targets within a
  // predictable memory budget. The settings panel reports the actual buffer.
  const limit=mobile?3.75e6:10.5e6
  const factor=Math.min(scale*dpr,maxSize/Math.max(width,height),Math.sqrt(limit/(width*height)))
  return {width:Math.max(2,Math.round(width*factor)),height:Math.max(2,Math.round(height*factor))}
}
