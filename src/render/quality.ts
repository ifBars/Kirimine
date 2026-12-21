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
export const mobile:Graphics={...lite,scale:.65,aa:'taa',groundCover:true,bloom:true,particles:true}
// Sample presented draw intervals, including skipped refreshes. Keep a
// short response to persistent misses but make upgrades earn headroom.
// Do not save a temporary scale as a preference.
const scales=[.5,.55,.6,.65,.7,.75]
export class AutoScale {
  private last=0
  private elapsed=0
  private frames=0
  private late=0
  private stable=0
  private hold=0
  reset(){
    this.last=this.frames=this.late=this.elapsed=this.stable=this.hold=0
  }
  sample(now:number,scale:number,capped:boolean){
    // A capped refresh interval gives no evidence of additional GPU
    // headroom. Start conservatively and stay below the costly high tiers.
    if(capped&&scale>.6){this.reset();return .55}
    const dt=now-this.last
    if(!this.last||dt>500||dt<=0){
      this.reset()
      this.last=now
      return scale
    }
    this.last=now
    this.elapsed+=dt
    this.frames++
    if(dt>41)this.late++
    const overload=this.elapsed>=375&&this.late>=5&&this.late>this.frames*.6
    if(this.elapsed<1500&&!overload)return scale
    const fps=1000*this.frames/this.elapsed
    const missed=this.late/this.frames
    const index=scales.indexOf(scale)
    let target=index
    this.hold=Math.max(0,this.hold-this.elapsed)
    if(fps<28.8||missed>.14&&fps<34){
      // Estimate a safe pixel count directly after a large GPU slowdown
      // rather than reallocating a framebuffer on each intermediate step.
      const safe=scale*Math.sqrt(fps/(overload?40:34))
      do{target--}while(target>0&&scales[target]>safe+.01)
      this.stable=0
      this.hold=18000
    }else if(!this.hold&&fps>=(capped?29.7:index<2?45:53)&&missed<.025){
      this.stable+=this.elapsed
      if(this.stable>=(capped?15000:7500)){target++;this.stable=0}
    }else this.stable=0
    this.frames=this.late=this.elapsed=0
    return scales[Math.max(0,Math.min(capped?scales.indexOf(.6):scales.length-1,target))]
  }
}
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
