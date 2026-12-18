import {Data3DTexture,LinearFilter,RepeatWrapping,type Vector3} from 'three'
import {mix,random,smooth} from '../sim/course'

/** Four periodic octaves of smooth density. Packing them lets the sky sample
 * a complete octave stack with a single trilinear fetch. All channels and
 * borders wrap in three dimensions, including the vertical shear. */
export function cloudNoise(){
  const n=64,rand=random(5824921)
  const data=new Uint8Array(n*n*n*4)
  for(let octave=0;octave<4;octave++){
    const period=4<<octave,mask=period-1
    const corners=Float32Array.from({length:period**3},()=>rand())
    const idx=(x:number,y:number,z:number)=>corners[(x&mask)+period*((y&mask)+period*(z&mask))]
    const fade=Float32Array.from({length:n},(_,i)=>{
      const a=(i*period/n)%1
      return a*a*(3-2*a)
    })
    const pos=Uint8Array.from({length:n},(_,i)=>i*period/n)
    for(let z=0;z<n;z++)for(let y=0;y<n;y++){
      const k=pos[z],j=pos[y]
      for(let x=0;x<n;x++){
        const i=pos[x],f=fade[x]
        const a=mix(idx(i,j,k),idx(i+1,j,k),f),b=mix(idx(i,j+1,k),idx(i+1,j+1,k),f)
        const c=mix(idx(i,j,k+1),idx(i+1,j,k+1),f),d=mix(idx(i,j+1,k+1),idx(i+1,j+1,k+1),f)
        data[4*(x+n*(y+n*z))+octave]=Math.round(255*mix(mix(a,b,fade[y]),mix(c,d,fade[y]),fade[z]))
      }
    }
  }
  const volume=new Data3DTexture(data,n,n,n)
  volume.name='Windward cloud density'
  volume.magFilter=volume.minFilter=LinearFilter
  volume.wrapS=volume.wrapT=volume.wrapR=RepeatWrapping
  volume.needsUpdate=true
  return volume
}

// Match the normalized, linearly filtered and repeating GPU volume. The
// road receives one broad penumbra over the local shadow atlas. Sampling
// it here avoids an extra 3D texture on every world and paint material.
function density(data:Uint8Array,x:number,y:number,z:number){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z)
  const fx=x-ix,fy=y-iy,fz=z-iz
  let sum=0
  for(let i=0;i<8;i++){
    const a=i&1,b=(i>>1)&1,c=i>>2
    const k=4*(((ix+a)&63)+64*(((iy+b)&63)+64*((iz+c)&63)))
    sum+=(a?fx:1-fx)*(b?fy:1-fy)*(c?fz:1-fz)*
      (.536*data[k]+.249*data[k+1]+.147*data[k+2]+.068*data[k+3])
  }
  return sum/255
}
export function solarTransmittance(field:Data3DTexture,eye:Vector3,sun:Vector3,cover:number,time:number){
  const bottom=820-270*cover,depth=480+238*cover
  const inv=1/(sun.y+.049)
  const data=field.image.data as Uint8Array
  let extinction=0
  for(let i=0;i<18;i++){
    const h=(i+.5)/18,t=(bottom-eye.y+h*depth)*inv
    const x=eye.x+9.3*time+sun.x*t+61*h
    const y=eye.y+sun.y*t+1.46*time
    const z=eye.z-4.2*time+sun.z*t
    const p=density(data,x*.00032*64-.5,y*.00039*64-.5,z*.000296*64-.5)
    const base=1-smooth(-.016,.187,h),cap=smooth(.42,.987,h)
    extinction+=smooth(-.017,.198,p-(.576-.268*cover)-base*.23-cap*.285)
  }
  return Math.exp(-extinction*inv*depth*.0102/18)
}

export const cloudShader=/* glsl */ `
  uniform highp sampler3D field;
  uniform float primarySky;
  vec4 cells(vec3 p) {
    return textureLod(field,p*vec3(.00032,.00039,.000296),0.);
  }
  float cloudAt(vec3 p,float h,float cover,bool detail){
    vec4 n=cells(p);
    float billow=dot(n,vec4(.536,.249,.147,.068));
    if(detail){
      vec4 erosion=cells(p*3.67-vec3(uClock*.006,.0,uClock*.003));
      billow+=.118*(dot(erosion,vec4(.3,.4,.21,.09))-.5);
    }
    float base=1.-smoothstep(-.016,.187,h);
    float cap=smoothstep(.42,.987,h);
    float d=billow-(.576-cover*.268)-base*.23-cap*.285;
    return smoothstep(.002,.185,d);
  }
  // Optical depth along a view ray through a finite cloud layer. Sample a
  // second ray towards the sun for self-shadow, bright rims and thin spots.
  vec3 loft(vec3 clear,vec3 ray,float mu){
    if(ray.y<.014)return clear;
    float cover=uOvercast;
    float sun=1.-cover;
    float low=820.-270.*cover,thickness=480.+238.*cover;
    float stepCount=uCloudTier==3?29.:(uCloudTier==2?18.:10.);
    if(primarySky<.5)stepCount=min(stepCount,8.);
    vec2 wind=vec2(-9.3,4.2)*uClock;
    vec3 eye=cameraPosition;
    eye.xz-=wind;
    float inv=1./(ray.y+.049);
    float dh=1./stepCount;
    float stride=inv*thickness*dh;
    float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uScatterAngle);
    float shift=mix(.5,dither,primarySky>.5?.92:.42);
    float bright=pow(mu,12.);
    vec3 scatter=vec3(0.);
    float pass=1.;
    bool full=uCloudTier>1&&primarySky>.5;
    vec3 direct=mix(vec3(1.15,.866,.61),vec3(.036,.052,.078),uNight);
    vec3 skylight=mix(vec3(.39,.47,.604),vec3(.014,.019,.031),uNight);
    for(int j=0;j<29;j++){
      if(float(j)>=stepCount||pass<.013)break;
      float h=(float(j)+shift)*dh;
      vec3 p=eye+ray*((low-eye.y+h*thickness)*inv);
      p.x+=h*61.;
      p.y+=uClock*1.46;
      float mass=cloudAt(p,h,cover,full);
      if(mass<.004)continue;
      float extinction=1.-exp(-mass*stride*.0102);
      float block=cloudAt(p+uSun*81.,h+.068,cover,false)*.86;
      block+=cloudAt(p+uSun*211.,h+.18,cover,false)*.61;
      if(full)block+=cloudAt(p+uSun*486.,h+.394,cover,false)*.43;
      float sunlight=exp(-1.39*block);
      float silver=.96+1.71*bright+mix(7.6,3.7,uNight)*pow(mu,160.);
      float powder=.74+.35*(1.-exp(-mass*3.));
      vec3 color=skylight*(.65+.77*h)+direct*sun*(.075+sunlight*silver)*powder;
      color*=1.-.184*cover;
      scatter+=color*extinction*pass;
      pass*=1.-extinction;
    }
    vec3 outColor=clear*pass+scatter;
    float horizon=smoothstep(.014,.179,ray.y);
    return mix(clear,outColor,horizon*(1.-.35*uFog));
  }
`
