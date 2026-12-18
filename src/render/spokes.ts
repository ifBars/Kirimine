import {Vector4} from 'three'

/** The transforms come from each actual, steered hub. Keep these packed so
 * the 1080p postprocess only needs one indexed pair per wheel pixel. */
export class WheelExposure{
  readonly origin=Array.from({length:8},()=>new Vector4())
  readonly axis=Array.from({length:8},()=>new Vector4())
  readonly uniforms={hubOrigin:{value:this.origin},hubAxis:{value:this.axis}}
  sample(index:number,world:number[]|ArrayLike<number>,omega:number,seconds:number){
    this.origin[index].set(world[12],world[13],world[14],1)
    const n=Math.hypot(world[0],world[1],world[2])||1
    this.axis[index].set(world[0]/n,world[1]/n,world[2]/n,Math.min(1.8,Math.abs(omega*seconds)))
  }
}

export const rotatingWheels=/* glsl */ `
  uniform vec4 hubOrigin[8],hubAxis[8];
  uniform mat4 lensMatrix;
  uniform vec3 eye;

  void exposeRim(inout vec3 light,vec3 world,vec3 loc,int car,float seed){
    if(abs(loc.x)<.59||abs(abs(loc.z)-1.292)>.357||abs(loc.y-.316)>.322)return;
    int ix=car+(loc.z>0.?0:2)+(loc.x>0.?1:0);
    vec4 hub=hubOrigin[ix],shaft=hubAxis[ix];
    if(shaft.w<.026)return;
    vec3 p=world-hub.xyz;
    float h=dot(p,shaft.xyz);
    if(h<.013||h>.128)return;
    vec3 axial=h*shaft.xyz;
    vec3 radial=p-axial;
    float rr=dot(radial,radial);
    if(rr>.0989||rr<.000016)return;
    float angle=dot(shaft.xyz,normalize(eye-world));
    if(angle<.105)return;
    // Project the rotation in three dimensions. Linear screen-space blur
    // would drag the outer lip through the wheel arch on oblique shots.
    vec4 center=lensMatrix*vec4(hub.xyz+axial,1.);
    vec4 a=lensMatrix*vec4(radial,0.);
    vec4 b=lensMatrix*vec4(cross(shaft.xyz,radial),0.);
    vec4 pt=center+a;
    float arc=length(((b.xy-(tex*2.-1.)*b.w)/pt.w)*.5/pixel)*shaft.w;
    if(arc<.93)return;
    float qualityCap=quality>1.5?21.:11.;
    float count=clamp(ceil(.93*arc),3.,qualityCap);
    float inc=shaft.w/count;
    float theta=inc*(.5+.42*(seed-.5))-.5*shaft.w;
    vec2 rotor=vec2(cos(theta),sin(theta)),advance=vec2(cos(inc),sin(inc));
    vec3 integrated=vec3(0.);
    float weight=0.;
    for(int i=0;i<21;i++){
      if(float(i)>=count)break;
      vec4 v=center+a*rotor.x+b*rotor.y;
      vec2 uv=v.xy/v.w*.5+.5;
      float substep=fract(seed+float(i)*.618034)-.5;
      uv+=((b.xy*rotor.x-a.xy*rotor.y)-(uv*2.-1.)*(b.w*rotor.x-a.w*rotor.y))*
          (.41*inc*substep/v.w);
      // Gaps between spokes reveal a stationary disc carrier. Reject
      // foreground bodywork and the road beyond the far side of the rim.
      float diff=metres(textureLod(zBuffer,uv,0.).r)-v.w;
      float accept=(1.-smoothstep(.103,.256,abs(diff)*angle))*
                   (1.-step(.5,max(abs(uv.x-.5),abs(uv.y-.5))));
      vec3 hit=textureLod(screenImage,uv,0.).rgb;
      // An open spoke reveals the same point on the stationary calliper,
      // not a rotated copy of it.
      float fixedPart=(1.-smoothstep(.054,.069,h))*(1.-smoothstep(.053,.069,h-diff*angle));
      integrated+=mix(hit,light,fixedPart)*accept;
      weight+=accept;
      rotor=mat2(advance.x,advance.y,-advance.y,advance.x)*rotor;
    }
    float amount=smoothstep(.95,3.,arc)*smoothstep(.105,.255,angle);
    amount*=.989*smoothstep(.000016,.00015,rr);
    light=mix(light,integrated/max(.001,weight),amount*min(1.,weight*.5));
  }
`
