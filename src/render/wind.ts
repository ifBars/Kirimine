import {Vector2} from 'three'

/** World-space air velocity in metres per second. Long waves follow the
 * valley and a smaller eddy crosses them. Keep this field continuous for a
 * parked camera, and use the simulation clock so photos freeze the breeze. */
export function windAt(x:number,z:number,t:number,rain:number,out=new Vector2()){
  const gust=.64*Math.sin(.153*x+.092*z+1.17*t)+.36*Math.sin(.074*x-.103*z+.647*t)
  const swirl=Math.sin(.27*z-.156*x-1.7*t)
  const strength=(1.26+.87*gust)*(1+.67*rain)
  return out.set(-strength+.32*swirl,-.33*strength-.38*swirl+.61*Math.sin(.48*t))
}

export const windField=/* glsl */ `
  uniform float uClock,uRain;
  vec2 valleyWind(vec2 p){
    float gust=.64*sin(dot(p,vec2(.153,.092))+1.17*uClock)+.36*sin(dot(p,vec2(.074,-.103))+.647*uClock);
    float swirl=sin(dot(p,vec2(-.156,.27))-1.7*uClock);
    float strength=(1.26+.87*gust)*(1.+.67*uRain);
    return vec2(-strength+.32*swirl,-.33*strength-.38*swirl+.61*sin(.48*uClock));
  }
  vec2 crownBend(vec3 p, float height){
    vec2 wind=valleyWind(p.xz);
    float arc=smoothstep(.34,15.,height);
    float spring=sin(1.95*uClock+dot(p.xz,vec2(.29,.15))-.26*p.y);
    return (wind+vec2(.82,.27)-.47*spring*vec2(.95,.42))*(.101*arc);
  }
`

// The trunk and all attached branch sections use the same bend function.
// Secondary motion is weighted by each spray's stem-to-tip coordinate.
export const treeBend=/* glsl */ `
  #ifdef USE_INSTANCING
    world.xz+=crownBend(world.xyz,position.y*instanceMatrix[1].y);
  #endif
`
// The car first pushes air out towards the verge, then pulls it along its
// path. The plant springs back behind it. Use ground velocity so a sideways
// slide, reverse manoeuvre and passing rival also move the grass correctly.
export const vergeWind=/* glsl */ `
  #ifndef USE_INSTANCING
    uniform vec3 uCar,uRival,uCarFlow,uRivalFlow;
    vec2 draft(vec3 p, vec3 velocity) {
      float speed2=dot(velocity.xz,velocity.xz);
      if(speed2<9.||abs(p.y)>2.45||dot(p.xz,p.xz)>225.)return vec2(0.);
      vec2 path=velocity.xz*inversesqrt(speed2);
      vec2 right=vec2(-path.y,path.x);
      float along=dot(p.xz,path);
      float side=dot(p.xz,right);
      float influence=(1.-smoothstep(.69,2.45,abs(p.y)))*
                      (1.-smoothstep(1.35,4.55,abs(side)))*smoothstep(3.,29.,sqrt(speed2));
      float front=1.-smoothstep(.18,3.68,abs(along-1.64));
      float tail=1.-smoothstep(.13,4.65,abs(along+2.87));
      float returnWave=1.-smoothstep(.19,4.1,abs(along+8.));
      return influence*(right*sign(side)*(.115*front-.061*tail+.023*returnWave)
             +path*(.084*tail-.026*returnWave));
    }
  #endif
`
export const tipBend=/* glsl */ `
  float h=fract(vUv.y*4.);
  float bend=h*h;
  // The last atlas cell belongs to fallen leaves. The dynamic ones have
  // their own rigid transforms, while the bed of wet litter stays put.
  bool attached=vUv.x<.75||vUv.y>.25;
  #ifdef USE_INSTANCING
    attached=attached||position.y>.5;
  #endif
  if(attached){
    float phase=dot(world.xyz,vec3(.617,.432,.539));
    float flutter=sin(phase*2.9-uClock*5.81)+.49*sin(phase*6.3+uClock*8.14);
    vec2 air=valleyWind(world.xz);
    float roll=sin(uClock*2.63+phase+flutter*.14);
    #ifdef USE_INSTANCING
      float flexibility=.043+.015*smoothstep(4.,12.,position.y);
    #else
      float flexibility=.025;
      if(vUv.y>.25&&vUv.y<.5&&vUv.x<.5){
        vec2 flow=draft(world.xyz-uCar,uCarFlow)+draft(world.xyz-uRival,uRivalFlow);
        world.xz+=bend*flow;
        world.y-=bend*dot(flow,flow)*.92;
        n.xz+=flow*1.7;
      }
    #endif
    float move=flexibility*bend;
    world.xz+=move*(air*.58+vec2(.62,.11)+vec2(roll,.43*flutter));
    world.y+=move*(.31*roll+.29*flutter);
    n.xz+=.09*vec2(roll,flutter)*bend;
  }
`
