import {Vector3,Vector4,type PerspectiveCamera} from 'three'
import {smooth} from '../sim/course'
import type {Vehicle} from '../sim/types'
import type {CarView} from './car/model'

// Meter the incident view in linear HDR before the bloom chain clips the
// highlights. Only the previous 1×1 sample is retained. No CPU pixel readback.
export const lightMeter=/* glsl */ `
  uniform sampler2D screenImage,previousReading;
  uniform vec3 solarDisc;
  uniform vec2 pixel;
  uniform float uNight,uOvercast,uRain,dt,resetReading;
  float y(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
  void main(){
    float light=0.,count=0.;
    for(int j=0;j<6;j++)for(int i=0;i<10;i++){
      vec2 offset=(vec2(float(i),float(j))+.5)/vec2(10.,6.)-.5;
      vec2 uv=vec2(.5,.515)+offset*vec2(.895,.67);
      float d=metres(textureLod(zBuffer,uv,0.).r);
      // Don't let the dashboard, bonnet, white roof or open sky set the iris.
      float weight=smoothstep(3.2,7.5,d)*(1.-smoothstep(70.,380.,d));
      weight*=1.-smoothstep(.13,.69,length(offset));
      float lum=y(textureLod(screenImage,uv,0.).rgb);
      light+=log2(clamp(lum,.001,2.))*weight;
      count+=weight;
    }
    float target=mix(.096-.027*uRain,.019,uNight);
    float ev=clamp(.19*(log2(target)-light/max(.1,count)),-.32,.36)*smoothstep(0.,3.,count);
    float sun=0.;
    if(solarDisc.z>0.&&uNight<.5&&uOvercast<.94){
      for(int i=0;i<16;i++){
        float f=float(i)+.5;
        vec2 ray=vec2(cos(2.39996*f),sin(2.39996*f))*sqrt(f/16.);
        vec2 uv=solarDisc.xy+ray*vec2(pixel.x/pixel.y,1.)*solarDisc.z;
        if(max(abs(uv.x-.5),abs(uv.y-.5))>=.5)continue;
        // The sky writes no depth. Even a narrow pole or wiper passing
        // across the disc occludes the corresponding fraction of the light.
        if(textureLod(zBuffer,uv,0.).r>.999998)
          sun+=smoothstep(1.15,6.,y(textureLod(screenImage,uv,0.).rgb))*.0625;
      }
      sun*=(1.-uOvercast);
    }
    vec2 next=vec2(.5+ev,sun);
    if(resetReading<.5){
      vec2 last=textureLod(previousReading,vec2(.5),0.).rg;
      vec2 speed=vec2(last.x<next.x?1.47:3.33,41.);
      next=mix(last,next,1.-exp(-dt*speed));
    }
    gl_FragColor=vec4(next,min(count/30.,1.),1.);
  }
`

export const cameraGlass=/* glsl */ `
  uniform sampler2D reading;
  uniform vec3 solarDisc;
  uniform vec4 exhaustMouth,exhaustEnd;
  // Warm stray light and weak glass-to-glass returns around the optical
  // centre. Drive their brightness with the visible fraction of the sun.
  vec3 strayLight(vec2 at,float transmission){
    if(transmission<.002||solarDisc.z<=0.)return vec3(0.);
    vec2 aspect=vec2(pixel.y/pixel.x,1.);
    vec2 p=at*aspect,light=(solarDisc.xy-.5)*aspect;
    vec2 q=p-light;
    float d=dot(q,q);
    float veil=.013/(1.+d*8.)+.061/(1.+d*172.);
    vec2 image=p+.53*light;
    float aperture=length(image)+.003*cos(atan(image.y,image.x)*7.);
    float ring=exp(-abs(aperture-.089)*184.);
    float glow=1.-smoothstep(.027,.097,aperture);
    vec2 small=p+.93*light;
    float ghost=1.-smoothstep(.002,.0032,dot(small,small));
    return transmission*(vec3(1.,.733,.423)*veil+vec3(.0028,.0075,.0061)*(glow+.68*ring)+
                         vec3(.0042,.0018,.0013)*ghost);
  }
  vec3 hotAir(vec3 scene,float depth){
    if(exhaustMouth.w<=0.)return scene;
    vec2 aspect=vec2(pixel.y/pixel.x,1.);
    vec2 a=(tex-exhaustMouth.xy)*aspect;
    vec2 ray=(exhaustEnd.xy-exhaustMouth.xy)*aspect;
    float t=clamp(dot(a,ray)/max(.00001,dot(ray,ray)),0.,1.);
    vec2 q=(a-ray*t)/mix(exhaustMouth.w,exhaustEnd.w,t);
    float d=dot(q,q);
    if(d>=1.||depth<mix(exhaustMouth.z,exhaustEnd.z,t)-.027)return scene;
    vec2 cell=a/exhaustMouth.w;
    float phase=cell.y*13.-uClock*18.;
    float curl=sin(phase+cell.x*6.3+sin(cell.y*6.1-uClock*5.4));
    vec2 ripple=vec2(curl+.46*sin(phase*1.75),.63*sin(cell.x*9.1+curl-uClock*14.));
    float air=.26+.74*smoothstep(0.,.18,t);
    float amount=(1.-d)*(1.-d)*air*(1.-.85*t*t);
    vec2 uv=tex+amount*ripple*clamp(.052*exhaustMouth.w,.0003,.0025)/aspect;
    return mix(scene,textureLod(screenImage,uv,0.).rgb,.73);
  }
`

export class OpticalAxes{
  private readonly a=new Vector3()
  private readonly b=new Vector3()
  private power=0
  readonly solarDisc=new Vector3()
  readonly mouth=new Vector4()
  readonly plume=new Vector4()
  engine(car:CarView,c:Vehicle){
    const speed=Math.hypot(c.forward,c.side)
    const twin=car.model==='kaido'
    this.power=(1-smooth(5,23,speed))*(c.rpm>0?.73+.47*smooth(930,7000,c.rpm):0)
    if(!this.power)return
    const x=twin?-.452:-.496,y=twin?.184:.195,z=twin?2.322:2.236
    const shell=car.shell.matrixWorld
    this.a.set(x,y,z).applyMatrix4(shell)
    this.b.set(x,y+.13,z+.56).applyMatrix4(shell)
  }
  project(cam:PerspectiveCamera,sun:Vector3,quality:number){
    const focal=cam.projectionMatrix.elements[5]*.5
    const disc=this.solarDisc.copy(sun).multiplyScalar(3200).add(cam.position).project(cam)
    disc.x=disc.x*.5+.5
    disc.y=disc.y*.5+.5
    disc.z=disc.z<1&&disc.z>0?.011*focal:0
    this.mouth.w=0
    if(!this.power||quality<1)return
    for(const slot of [this.mouth,this.plume]){
      const v=slot===this.mouth?this.a:this.b
      slot.set(v.x,v.y,v.z,1).applyMatrix4(cam.matrixWorldInverse)
      if(slot.z>-.24||slot.z< -10){
        this.mouth.w=0
        return
      }
      const depth=-slot.z
      const radius=(slot===this.mouth?.107:.216)*focal*this.power/depth
      slot.applyMatrix4(cam.projectionMatrix)
      slot.set(.5+.5*slot.x/slot.w,.5+.5*slot.y/slot.w,depth,radius)
    }
  }
}
