import {smooth} from '../sim/course'
export const galleryLo=2058,galleryHi=2106

/** Cloud cover, surface water and airborne mist are independent.
 * The sun can break through while the tarmac is still wet. */
export const skies={
  clear: {name:'Clear',      wet:0,   rain:0, cloud:0,   mist:0},
  shower:{name:'After rain', wet:.72, rain:0, cloud:.26, mist:.07},
  fog:   {name:'Valley mist',wet:.42, rain:0, cloud:.63, mist:1},
  rain:  {name:'Rain',       wet:1,   rain:1, cloud:.97, mist:.29},
}
export type Weather=keyof typeof skies
export const weathers=Object.keys(skies) as Weather[]

/** A little windblown spray makes it just inside both gallery portals. */
export const exposed=(s:number)=>1-smooth(-.9,3.6,Math.min(s-galleryLo,galleryHi-s))

// At 130 km/h the two motors have a full second to raise the covers
// before the portal. Keep the beams on until the car clears the last bay.
export function automaticLamps(s:number,night:boolean,weather:Weather){
  return night||weather==='rain'||weather==='fog'||(s>=galleryLo-36&&s<=galleryHi+45)
}

export function projectedLight(s:number,night:boolean,weather:Weather){
  if(!automaticLamps(s,night,weather))return 0
  if(night)return 1
  const passage=smooth(galleryLo-36,galleryLo-18,s)*(1-smooth(galleryHi+27,galleryHi+45,s))
  return Math.max(.68*passage,weather==='fog'?.52:weather==='rain'?.41:0)
}
