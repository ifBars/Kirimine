import {AdditiveBlending,BoxGeometry,Mesh,ShaderMaterial,Vector4,type Scene} from 'three'
import {clamp,smooth} from '../sim/course'
import type {CarView} from './car/model'

// The firing model can produce an audible overrun without a visible flame.
// A tuned car only lights up on the hotter, higher-RPM reports.
export function flameEnergy(gain:number,rpm:number,upgrade:number){
  if(upgrade<1||!Number.isFinite(gain)||!Number.isFinite(rpm))return 0
  return smooth(.132,.194,gain)*smooth(4100,5600,rpm)*(upgrade===2?1:.52)
}

const vertex=/* glsl */ `
  varying vec3 start,eye;
  void main(){
    eye=inverse(modelViewMatrix)[3].xyz;
    start=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const fragment=/* glsl */ `
  varying vec3 start,eye;
  uniform float energy,phase,twin,seed;
  void main(){
    vec3 ray=normalize(start-eye);
    vec3 wall=sign(ray)*vec3(.225,.193,.332)+vec3(0.,0.,.292);
    vec3 travel=(wall-start)/mix(vec3(1.e-7),ray,greaterThan(abs(ray),vec3(1.e-7)));
    float stride=max(0.,min(travel.x,min(travel.y,travel.z)))/19.;
    float reach=(.128+.323*energy)*(.42+.58*smoothstep(0.,.29,phase))*(1.-.7*smoothstep(.42,1.,phase));
    float tick=seed+phase*10.;
    vec3 emission=vec3(0.);
    // Integrate a short turbulent jet in the physical space of the tips.
    // Each bore has a blue inner cone and an irregular amber outer plume.
    for(int j=0;j<19;j++){
      vec3 q=start+(float(j)+.5)*stride*ray;
      float z=q.z/reach;
      if(z<-.06||z>1.)continue;
      float side=sign(q.x);
      vec2 a=q.xy-vec2(twin*side*.06-(1.-twin)*q.z*.07,(.078+.044*twin)*q.z);
      a+=vec2(sin(14.*z-tick+side*1.34),cos(21.*z-1.27*tick+side))*q.z*.045;
      float curl=sin(137.*a.y+17.*z-tick)*cos(151.*a.x+32.*z-1.85*tick);
      float w=(.055-.012*twin)*(1.-.78*z+.24*sin(6.*z));
      float r=length(a)/max(.002,w)+.31*curl*z;
      float core=exp(-r*r*2.1);
      float blue=1.-smoothstep(.11,.65,z+.1*curl);
      float flame=(1.-smoothstep(.36,1.,z))*(1.-smoothstep(.66,1.17,r));
      vec3 edge=mix(vec3(2.7,.61,.09),vec3(.27,.37,1.64),blue);
      vec3 white=mix(vec3(3.8,1.5,.38),vec3(.66,1.14,2.52),blue);
      emission+=mix(edge,white,core)*flame*(.86+.25*curl);
    }
    gl_FragColor=vec4(emission*(stride*9.8*energy),1.);
  }`

export class Afterfire{
  readonly spill={value:new Vector4(0,0,0,0)}
  private readonly uniforms={energy:{value:0},phase:{value:0},twin:{value:0},seed:{value:0}}
  private readonly plume=new Mesh(new BoxGeometry(.45,.386,.664).translate(0,0,.292),
    new ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:this.uniforms,
      transparent:true,depthWrite:false,blending:AdditiveBlending}))
  private remaining=0
  private length=0
  private heat=0
  constructor(scene:Scene){
    this.plume.visible=false
    this.plume.name='Exhaust pulse'
    this.plume.renderOrder=3
    scene.add(this.plume)
  }
  clear(){
    this.remaining=this.heat=this.spill.value.w=0
    this.plume.visible=false
  }
  advance(car:CarView,dt:number,pulse:number){
    this.remaining-=dt
    if(pulse>.07){
      this.heat=clamp(pulse)
      this.remaining=this.length=.046+.058*this.heat
      this.uniforms.seed.value+=3.967
      const twin=car.model==='kaido'
      this.uniforms.twin.value=twin?1:0
      this.plume.position.set(twin?-.452:-.496,twin?.184:.195,twin?2.306:2.221)
      if(this.plume.parent!==car.shell)car.shell.add(this.plume)
    }
    if(this.remaining<=0||car.shell!==this.plume.parent){this.clear();return}
    const phase=this.uniforms.phase.value=clamp(1-this.remaining/this.length)
    this.uniforms.energy.value=this.heat*(1-smooth(.34,1,phase))
    this.plume.visible=true
  }
  illuminate(){
    if(!this.plume.visible)return
    const spot=this.spill.value
    spot.set(0,0,.107,1).applyMatrix4(this.plume.matrixWorld)
    spot.w=this.uniforms.energy.value
  }
}
