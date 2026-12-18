import {clamp,mix,smooth} from '../sim/course'
import {exposed} from './weather'

// Match hash21 and noise2 in light.ts. Keep single precision through the hash,
// especially at the far end of the 2.87 km course. Small floor variations in
// the aggregate itself are resolved by the road shader at the water's edge.
const f=Math.fround,fract=(v:number)=>v-Math.floor(v)
const a=f(.1031),b=f(.103),c=f(.0973),bias=f(33.33)
function hash(x:number,y:number){
  const i=fract(f(x*a)),j=fract(f(y*b)),k=fract(f(x*c))
  const d=f(f(f(i*f(j+bias))+f(j*f(k+bias)))+f(k*f(i+bias)))
  return fract(f(f(f(i+d)+f(j+d))*f(k+d)))
}
function value(x:number,y:number){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(0,1,x-i),v=smooth(0,1,y-j)
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)
}

/** Average water under the footprint, with a softer transition than the
 * millimetre-scale water line used for specular reflections (water.ts). */
export function standingWater(x:number,s:number,wet:number){
  const water=wet*exposed(s)
  if(water<.09||Math.abs(x)>4.1)return 0
  const d=Math.abs(x)
  const rough=.64*value(.98*x,.132*s)+.36*value(.395*x,.395*s)
  const warp=value(1.26*x+.2,.58*s+.2)
  const u=x+(warp-.5)*.73,v=s+(rough-.5)*.73
  const trough=value(.912*u+13.2,.51*v+7.13),chip=value(3.14*u,2.78*v)
  const rut=Math.exp(-((3.2*(Math.abs(d-1.86)-.79))**2))
  const height=.63*trough+.17*chip+.16*warp+.02+
    .07*rut+.112*smooth(2.81,3.7,d)-.17*smooth(3.92,4.12,d)
  const line=mix(.945,.67,water)
  return smooth(line-.025,line+.118,height)*smooth(.08,.53,water)
}

/** The mist head follows the front of the following car. A slip angle or a
 * lane change carries the screen through the side of the preceding plume. */
export function deposition(along:number,side:number,height:number,size:number){
  const span=.63+.31*size
  return clamp(1-(along/.93)**2)*clamp(1-(side/span)**2)*smooth(-.1,.73,height+.43*size)
}
