import {BackSide, Mesh, SphereGeometry} from 'three'
import {LightRig} from './light'
import {cloudNoise,cloudShader} from './clouds'

/** The high cirrus and solar disc sit behind a local, wind-driven cloud
 * deck. At the lowest setting two moving layers replace volume marching. */
export function addSky(light:LightRig) {
  const sky=light.world(/* glsl */ `
    uniform sampler2D skyTex;
    ${cloudShader}
    float layer(vec2 p){
      vec4 a=textureLod(field,vec3(p,.32),0.);
      vec4 b=textureLod(field,vec3(p*2.7,.63),0.);
      return dot(a,vec4(.45,.26,.106,.075))+dot(b,vec4(.03,.04,.02,.019));
    }
    // Stereographic star atlas. Size each point by its angular footprint
    // and spread its flux when it would cover less than one sample.
    vec3 starlight(vec3 ray,float altitude){
      vec2 p=ray.xz*(176./(1.+altitude));
      vec2 cell=floor(p);
      float width=max(length(dFdx(p)),length(dFdy(p)));
      float rank=hash21(cell);
      if(rank<.973||altitude<.045||uOvercast>.75||width>.67)return vec3(0.);
      vec2 jitter=vec2(hash21(cell+91.1),hash21(cell-13.7));
      vec2 delta=fract(p)-.5-(jitter-.5)*.51;
      float flux=.013+.33*pow((rank-.973)/.027,8.);
      float variance=.00086+width*width*.234;
      float spot=exp(-.5*dot(delta,delta)/variance)*min(1.,.006/variance);
      vec3 tint=mix(vec3(1.,.76,.56),vec3(.63,.818,1.),hash21(cell-3.54));
      return spot*tint*flux*smoothstep(.055,.38,altitude)*sq(1.-uOvercast);
    }
    // A waning, slightly gibbous moon. The same wind field attenuates the
    // disc and its aureole as the clouds pass between it and the road.
    vec3 moonlight(vec3 ray,float mu){
      float air=sq(1.-uOvercast)*(1.-.79*uFog);
      float footprint=max(length(dFdx(ray)),length(dFdy(ray)));
      if(mu<.915||air<.001)return vec3(0.);
      vec3 x=normalize(cross(uSun,vec3(0.,1.,0.)));
      vec3 y=cross(x,uSun);
      float radius=.00635;
      vec2 pt=vec2(dot(ray,x),dot(ray,y))/radius;
      float r=length(pt);
      vec3 halo=vec3(.42,.62,1.)*(.034*exp(-.058*r)+.162*exp(-.46*r));
      float aa=max(.001,footprint*.67/radius);
      float edge=1.-smoothstep(1.-aa,1.+aa,r);
      if(edge<=0.)return halo*air;
      vec3 n=vec3(pt,sqrt(max(0.,1.-dot(pt,pt))));
      float sun=smoothstep(-.08,.16,dot(n,vec3(-.71,.316,.628)));
      vec2 uv=n.xy/(1.+.35*n.z);
      float mare=noise2(uv*4.31+7.166)*.7+noise2(uv*12.3)*.22+noise2(uv*37.)*.08;
      float reflectance=mix(.476,1.,smoothstep(.263,.611,mare));
      vec3 surface=vec3(1.,.952,.855)*reflectance*(.054+sun*(1.14+.88*n.z));
      return mix(halo,surface,edge*min(1.,1./(aa*aa)))*air;
    }
    void main(){
      vec3 d=normalize(vP-cameraPosition);
      float angle=max(0.,dot(d,uSun));
      float altitude=clamp(d.y,0.,1.);
      vec2 uv=d.xz/(altitude+.079);
      vec3 col;
      if(uNight>.5){
        col=mix(vec3(.048,.068,.109),vec3(.002,.005,.016),sqrt(altitude));
        col+=starlight(d,altitude)+moonlight(d,angle);
        col=mix(col,uHaze*.99,uOvercast*.7);
      } else {
        float u=.564+(atan(d.x,-d.z)-atan(uSun.x,-uSun.z))*.15915494;
        float v=.012+.986*asin(altitude)*.63661977;
        vec3 hdr=texture2D(skyTex,vec2(u+.0036*sin(.021*uClock),v)).rgb;
        hdr=.25*(exp2(hdr*6.)-1.);
        vec3 clear=mix(vec3(.696,.797,.942),vec3(.087,.279,.641),pow(altitude,.57));
        col=mix(clear,hdr*vec3(.614,.601,.564),.59);
        col=mix(col,mix(uHaze*1.62,uHaze*.91,sqrt(altitude)),uOvercast);
        vec3 halo=vec3(1.,.75,.46)*(pow(angle,18.)*.71+pow(angle,380.)*4.2+pow(angle,3900.)*8.);
        halo+=vec3(17.,15.,12.)*smoothstep(.99991,.99998,angle);
        col+=halo*(1.-uOvercast)*(1.-uOvercast);
      }
      if(uCloudTier>0)col=loft(col,d,angle);
      else{
        float a=layer(uv*.285+uClock*vec2(.0027,-.0014));
        float b=layer(uv*.52+uClock*vec2(.0031,-.0018));
        float density=smoothstep(.51,.68,a*.72+b*.28+uOvercast*.27)*smoothstep(.012,.135,altitude);
        vec3 cloud=mix(vec3(.76,.772,.81),vec3(.17,.214,.285),uOvercast)*(.82+.45*b);
        col=mix(col,mix(cloud,vec3(.017,.024,.038),uNight),density*.92);
      }
      float low=1.-smoothstep(-.044,.195,altitude);
      col=mix(col,uHaze,clamp(low*uOvercast+.66*uFog,0.,1.));
      gl_FragColor=vec4(col,1.);
    }`)
  sky.uniforms.field={value:cloudNoise()}
  sky.uniforms.primarySky={value:0}
  sky.side=BackSide
  sky.depthWrite=false
  const mesh=new Mesh(new SphereGeometry(4100,32,20),sky)
  mesh.frustumCulled=false
  mesh.renderOrder=3
  light.scene.add(mesh)
  return mesh
}
