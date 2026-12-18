import type { MeshStandardMaterial, WebGLCubeRenderTarget } from 'three'
import type { LightRig } from './light'

// A cabinet, the two window screens, and the doorway all share a site frame.
// Their ground plane stays put as the car (and the reflection probe) drifts.
const vertex=/* glsl */ `
  varying vec3 vSite,vFront;
`
const unpack=/* glsl */ `
  // Inverse of the common quantization transform in art/landmarks/pack.py.
  vSite=position*length(modelMatrix[0].xyz)+vec3(0.,2.,-4.);
  vFront=normalize(modelMatrix[2].xyz);
`
const surface=/* glsl */ `
  varying vec3 vSite,vFront;
  uniform samplerCube uLocalA,uLocalB;
  uniform vec3 uSourceA,uSourceB;
  uniform float uLocalMix,uSiteCapture,uSiteKind,uSiteWet,uSiteRain,uSiteClock;
  float siteHash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1137,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float siteNoise(vec2 p){
    vec2 f=fract(p);f=f*f*(3.-2.*f);
    vec2 i=floor(p);
    return mix(mix(siteHash(i),siteHash(i+vec2(1.,0.)),f.x),
      mix(siteHash(i+vec2(0.,1.)),siteHash(i+1.),f.x),f.y);
  }
  // Project the outgoing ray onto the opposite cut, the road or the sky.
  // Reproject the *hit* to each completed cube before temporal blending.
  vec3 acrossRoad(vec3 R,float lod){
    vec3 right=vec3(vFront.z,0.,-vFront.x);
    float along=dot(R,right);
    float t=(24.-sign(along)*vSite.x)/max(.12,abs(along));
    float wall=(18.-vSite.z)/max(.12,dot(R,vFront));
    float reach=min(t,wall)+35.*smoothstep(.18,.76,R.y);
    if(R.y<-.035){
      float ground=max(.16,vSite.y)/(-R.y);
      reach=mix(reach,min(ground,reach),smoothstep(.035,.16,-R.y));
    }
    vec3 p=vLightWorld+R*reach;
    vec3 a=textureLod(uLocalA,p-uSourceA,lod).rgb;
    vec3 b=textureLod(uLocalB,p-uSourceB,lod).rgb;
    return min(mix(a,b,uLocalMix),vec3(5.8))*vec3(.94,.985,1.02);
  }
  // A few beads hold on to the vertical panes, with slower runners between
  // them. Fade details below pixel size before disturbing the reflection.
  vec2 waterBeads(vec2 uv,float footprint){
    vec2 p=uv*vec2(30.,18.);
    float column=siteHash(vec2(floor(p.x),13.));
    p.y+=uSiteClock*uSiteRain*smoothstep(.69,1.,column)*.79;
    vec2 tile=floor(p);
    float h=siteHash(tile);
    vec2 center=.2+.6*vec2(siteHash(tile+1.61),siteHash(tile+9.8));
    vec2 delta=(fract(p)-center)*vec2(1.,1.38-.73*column);
    float drop=1.-smoothstep(.029,.104+.12*h,length(delta));
    return delta*(drop*step(.49,h)*(1.-smoothstep(.006,.046,footprint)));
  }
`
const weather=/* glsl */ `
  // The dark sliding panes are batched with the handles and zinc hardware.
  bool door=abs(vSite.z+1.063)<.012&&abs(vSite.x+.96)<1.04&&abs(vSite.y-1.53)<.766;
  bool sidePane=abs(abs(vSite.x)-4.9105)<.009&&abs(vSite.y-1.91)<.497&&
    abs(abs(vSite.z+3.596)-1.103)<.79;
  bool windowPane=uSiteKind==2.&&(door||sidePane);
  bool clearPane=uSiteKind==1.;
  float heightExposure=smoothstep(1.36,2.92,vSite.y);
  float exposureToRain=max(.36+.57*heightExposure,1.-smoothstep(.12,.92,-vSite.z));
  float wetness=uSiteWet*exposureToRain;
  if(wetness>.01){
    vec2 grain=vec2(vSite.x+.361*vSite.z,vSite.y+.28*vSite.z);
    float flow=.56*siteNoise(grain*vec2(9.372,1.29))+.44*siteNoise(grain*vec2(32.5,3.74));
    wetness=clamp(wetness*(.62+.79*flow),0.,1.);
  }
  roughnessFactor=mix(roughnessFactor,max(.099,roughnessFactor*.354),wetness);
  if(windowPane) {
    roughnessFactor=.164-.05*wetness;
    metalnessFactor=.08;
  }
  if(uSiteKind>=5.)diffuseColor.rgb*=1.-.29*wetness;
`
const finish=/* glsl */ `
  float rSite=length(vLightWorld-cameraPosition);
  float probeRange=length(vLightWorld-uSourceB);
  float confidence=(1.-smoothstep(15.,39.,probeRange))*(1.-uSiteCapture);
  if(clearPane||windowPane||uSiteKind<4.5||wetness>.125){
    float rim=pow(1.-clamp(dot(worldNormal,towardViewer),.0,1.),3.85);
    vec3 ray=reflect(-towardViewer,worldNormal);
    if(clearPane||windowPane){
      vec2 uv=abs(dot(worldNormal,vFront))>.5?vSite.xy:vSite.zy;
      float footprint=length(fwidth(uv));
      if(wetness>.01&&rSite<22.){
        vec2 roll=waterBeads(uv,footprint)*(.35+.65*uSiteRain)*wetness;
        vec3 tangent=vec3(worldNormal.z,0.,-worldNormal.x);
        ray=normalize(ray+1.8*tangent*roll.x+vec3(0.,roll.y*1.6,0.));
      }
      if(clearPane) {
        // Keep the illuminated products visible through the case.
        bool vending=abs(dot(worldNormal,vFront))>.55;
        diffuseColor.a=(vending?.224:.32)+.497*rim+.114*wetness;
      }
    }
    if(confidence>.001){
      float lod=(windowPane||clearPane)?.66:clamp(roughnessFactor*6.42,.95,4.7);
      vec3 reflection=acrossRoad(ray,lod);
      vec3 fused=outgoingLight;
      if(clearPane){
        fused=outgoingLight*.24+reflection*1.074;
      }else if(windowPane){
        fused=outgoingLight*.42+reflection*(.32+.41*rim+.18*wetness);
      }else{
        float varnish=uSiteKind==2.?.162:(uSiteKind==3.?.096:(uSiteKind==4.?.058:0.));
        float film=(.083+.36*rim)*wetness;
        float alpha=min(.69,(varnish*(1.+rim*2.6)+film)*(.77+.23*max(0.,worldNormal.y)));
        fused=mix(outgoingLight,reflection,alpha);
      }
      outgoingLight=mix(outgoingLight,fused,confidence);
    }
  }
`

const kinds:Record<string,number>={Glass:1,Metal:2,Enamel:3,Sheet:4,Stone:5,Timber:6,Wash:7}

export function landmarkFinish(rig:LightRig,mat:MeshStandardMaterial){
  rig.shadeCar(mat)
  const kind=kinds[mat.name.slice('Pass '.length)]
  if (!kind||!rig.probe)return
  if(kind===1){
    mat.depthWrite=false
    mat.forceSinglePass=true
  }
  const capture={value:0}
  // Never reflect a reflection while building a cube. The bound samplers are
  // the two completed maps. The producer always writes to the third map.
  mat.onBeforeRender=renderer=>{
    const target=renderer.getRenderTarget() as WebGLCubeRenderTarget|null
    capture.value=target?.isWebGLCubeRenderTarget?1:0
  }
  const compile=mat.onBeforeCompile
  const key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-landmark'
  mat.onBeforeCompile=(shader,renderer)=>{
    compile.call(mat,shader,renderer)
    Object.assign(shader.uniforms,rig.probe.uniforms,{
      uSiteCapture:capture,uSiteKind:{value:kind},
      uSiteWet:shader.uniforms.uWet,uSiteRain:shader.uniforms.uRain,uSiteClock:rig.uniforms.uClock,
    })
    shader.vertexShader=vertex+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n'+unpack)
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',surface+'\nvoid main() {')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+weather)
      .replace('#include <opaque_fragment>',finish+'\n#include <opaque_fragment>')
  }
}
