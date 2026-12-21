import {
  Camera, Color, DataTexture, DepthTexture, DirectionalLight, DoubleSide, EquirectangularReflectionMapping,
  HemisphereLight, LessEqualCompare, LinearFilter, Matrix4, MeshStandardMaterial, Object3D,
  OrthographicCamera, RedFormat, RepeatWrapping, Scene, ShaderChunk, ShaderMaterial, SRGBColorSpace,
  Texture, TextureLoader, UnsignedIntType, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import {vec} from './geometry'
import {asset} from '../assets'
import {RoadProbe,type PanelLighting} from './probe'
import {skies,type Weather} from './weather'
import {Beam,projectors} from './lamps'
import {CarShadow,bodyShadow,compactIndirect,enamelFinish,enamelUniforms,nightFinish,surfaceFinish} from './coach-light'
import {grainType,physicalDetail} from './car/surfaces'

export const surfaceNames = ['road','grain','seams','verge','litter','rock','concrete','wall','cedar','sky',
  'masonry','cast','bark','floor','crag'] as const
export type Surfaces = Record<typeof surfaceNames[number],Texture>
export async function loadSurfaces(scene:Scene, step:()=>void) {
  const textures = {} as Surfaces
  const loader = new TextureLoader()
  await Promise.all([
    ...surfaceNames.map(async name=>{
      const t = await loader.loadAsync(asset('textures/'+name+'.webp'))
      if(!['grain','sky','masonry','cast','bark','floor','crag'].includes(name))t.colorSpace=SRGBColorSpace
      t.anisotropy=name==='road'||name==='grain'?12:6
      t.wrapS=RepeatWrapping
      if(name!=='sky')t.wrapT=RepeatWrapping
      textures[name]=t
      step()
    }),
    new HDRLoader().loadAsync(asset('textures/forest.hdr')).then(env=>{
      env.mapping=EquirectangularReflectionMapping
      scene.environment=env
      step()
    }),
  ])
  return textures
}

export const worldVertex = /* glsl */ `
  varying vec3 vP, vN, vC;
  varying vec2 vUv;
  void main(){
    vUv = uv;
    vC = color;
    vec4 local = vec4(position,1.);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      n = mat3(instanceMatrix)*n;
      #ifdef USE_INSTANCING_COLOR
        vC *= instanceColor;
      #endif
    #endif
    vec4 world = modelMatrix * local;
    vP = world.xyz;
    vN = normalize(mat3(modelMatrix)*n);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

// Keep hardware comparison samples out of dynamic loops. Some WebGL drivers
// implement shadow LOD as an implicit-derivative instruction.
const filterTaps=(start:number,end:number)=>Array.from({length:end-start},(_,i)=>`
        light+=textureLod(uShadow,vec3(q.xy+spin*(radius/112.)*sqrt(${start+i+.5}/samples),q.z),0.);
        spin=golden*spin;`).join('\n')
export const shadowCode = /* glsl */ `
  uniform highp sampler2DShadow uShadow;
  uniform highp sampler2DShadow uForestDepth;
  uniform mat4 uForestMatrix;
  uniform vec3 uShadowEye;
  uniform float uShadowReach;
  uniform highp sampler2D uSunDepth;
  uniform int uPenumbra;
  uniform bool uCastShadows;
  uniform float uScatterAngle;
  uniform float uBreezeTime;
  uniform mat4 uSunMatrix;
  uniform vec3 uSun;
  uniform float uNight;
  uniform float uWet,uRain,uOvercast,uFog,uOutside,uSolar;
  float sunVisibility(vec3 p,vec3 n) {
    if (uNight>.5) return 0.;
    // The moving atlas jumps ten metres at a time. Crossfade in eye space
    // while both maps still have coverage, including on the sunward side.
    float range=distance(p,uShadowEye);
    float fade=uCastShadows?smoothstep(.48*uShadowReach,uShadowReach,range):1.;
    float distant=.42;
    if(fade>0.){
      vec3 farUV=(uForestMatrix*vec4(p+uSun*.67,1.)).xyz;
      if(max(abs(farUV.x-.5),abs(farUV.y-.5))<.499){
        float lit=textureLod(uForestDepth,farUV,0.);
        distant=mix(.135,.835,lit);
      }
      if(fade>=1.)return distant;
    }
    vec4 q = uSunMatrix*vec4(p+n*.026+uSun*.028,1.);
    vec2 unit=1./vec2(textureSize(uShadow,0));
    if(uPenumbra>0&&distance(p,cameraPosition)<57.){
      // Blue tags transparent canopy blockers. Advect only that part of
      // the cached shadow with the passing gust. Buildings and utility
      // lines keep their exact location and don't pay for a new atlas.
      vec3 blocker=textureLod(uSunDepth,q.xy,0.).rgb;
      if(blocker.b>.08||blocker.r<.002){
        vec2 crown=p.xz+uSun.xz*14.;
        float wave=.64*sin(dot(crown,vec2(.153,.092))+1.17*uBreezeTime)
                  +.36*sin(dot(crown,vec2(.074,-.103))+.647*uBreezeTime);
        float curl=sin(dot(crown,vec2(-.156,.27))-1.7*uBreezeTime);
        vec2 offset=(vec2(-.082,-.029)*wave+vec2(.026,-.034)*curl)*(1.+.55*uRain);
        vec2 moved=q.xy-(uSunMatrix*vec4(offset.x,0.,offset.y,0.)).xy;
        vec3 shifted=textureLod(uSunDepth,moved,0.).rgb;
        if(shifted.b>.08||shifted.r<.002)q.xy=moved;
      }
      // Search for occluders in the linear orthographic depth in RG8.
      // A contact shadow remains crisp. A tree crown can be metres above
      // its shadow and the cone subtended by the sun widens accordingly.
      float turn=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uScatterAngle);
      vec2 spin=vec2(cos(turn),sin(turn));
      const mat2 golden=mat2(-.7373689,.6754903,-.6754903,-.7373689);
      float separation=0.,count=0.;
      vec2 offset=spin;
      for(int i=0;i<5;i++){
        vec2 uv=q.xy+offset*(.000279*float(i));
        vec2 packedDepth=textureLod(uSunDepth,uv,0.).rg;
        float depth=1.-dot(packedDepth,vec2(1.,1./255.));
        float h=(q.z-depth)*245.;
        float present=step(.142,h);
        separation+=max(0.,h)*present;
        count+=present;
        offset=golden*offset;
      }
      float radius=clamp(.0067*separation/max(1.,count),unit.x*94.,.143);
      float samples=uPenumbra>1?13.:8.;
      float light=0.;
      ${filterTaps(0,8)}
      if(uPenumbra>1){${filterTaps(8,13)}}
      return mix(light/samples,distant,fade);
    }
    vec2 pixel=1.32*unit;
    float v=0.;
    v+=texture(uShadow,q.xyz+vec3(pixel*vec2(-.91,.29),0.));
    v+=texture(uShadow,q.xyz+vec3(pixel*vec2(.3,.8),0.));
    v+=texture(uShadow,q.xyz+vec3(pixel*vec2(.81,-.36),0.));
    v+=texture(uShadow,q.xyz+vec3(pixel*vec2(-.3,-.8),0.));
    v+=texture(uShadow,q.xyz);
    return mix(v*.2,distant,fade);
  }
`
// The same path through air must attenuate a painted sign, a mesh imported
// from Blender and the hill behind them. Apply this after surface reflections.
const atmosphere=/* glsl */ `
  vec3 atmos(vec3 rgb,vec3 p){
    vec3 delta=p-cameraPosition;
    float dist=length(delta);
    if(dist<=4.)return rgb;
    float facing=max(0.,dot(delta/dist,uSun));
    float extinction=.00272+.0046*uNight+.0035*uRain+uFog*(.0117+.006*exp(-.052*max(-6.,delta.y)));
    float air=1.-exp(-max(0.,dist-4.)*extinction);
    vec3 hue=uHaze+uSunlight*(.054*pow(facing,6.)+.142*pow(facing,31.));
    return mix(rgb,hue,air);
  }
`
export const common = /* glsl */ `
  #ifndef COMPACT_SURFACE
  #define COMPACT_SURFACE 0
  #endif
  varying vec3 vP, vN, vC;
  varying vec2 vUv;
  uniform vec3 uSky, uSunlight, uHaze, uCar, uDir, uSide;
  uniform vec3 uLamps[4];
  uniform float uBrake, uClock;
  uniform int uRelief,uCloudTier;
  ${shadowCode}
  float sat(float x){return clamp(x,0.,1.);}
  float sq(float a){return a*a;}
  float hash21(vec2 v){
    vec3 a=fract(vec3(v.xyx)*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  // Reconstruct the tangent basis of a swept surface, keeping handedness
  // through mirrored UVs on the two opposing faces of the road cut.
  mat3 basisAt(vec3 n,vec3 p,vec2 uv){
    vec3 du=dFdx(p),dv=dFdy(p);
    vec2 ax=dFdx(uv),ay=dFdy(uv);
    vec3 t=cross(dv,n),b=cross(n,du);
    vec3 x=t*ax.x+b*ay.x;
    vec3 y=t*ax.y+b*ay.y;
    float norm=inversesqrt(max(1.e-20,max(dot(x,x),dot(y,y))));
    return mat3(x*norm,y*norm,n);
  }
  vec3 relieve(mat3 basis,vec2 encoded,float amount) {
    vec2 xy=(encoded*2.-1.)*amount;
    return normalize(basis*vec3(xy,1.));
  }
  // Intersect the eye ray with a linear height field. Preserve the base
  // derivatives across steps, then interpolate the last two intersections.
  vec2 parallaxUV(sampler2D detail,vec2 uv,vec3 view,float amplitude,float dist){
    #if COMPACT_SURFACE
    return uv;
    #endif
    vec2 gx=dFdx(uv),gy=dFdy(uv);
    if(uRelief==0||dist>26.||view.z<.03)return uv;
    float reach=float(uRelief)*5.7+3.;
    float blend=(1.-smoothstep(reach*.58,reach,dist))*smoothstep(.03,.16,view.z);
    if(blend<=0.)return uv;
    vec2 ray=view.xy*(amplitude*blend/max(.194,view.z));
    float steps=uRelief==1?4.:(uRelief==2?8.:14.);
    float dh=1./steps;
    vec2 stepv=ray*dh;
    vec2 pos=uv+.48*ray;
    float last=1.;
    for(int i=0;i<15;i++){
      float delta=1.-float(i)*dh-textureGrad(detail,pos,gx,gy).b;
      if(delta<=0.)return pos+stepv*clamp(-delta/max(.00001,last-delta),0.,1.);
      last=delta;
      pos-=stepv;
    }
    return uv;
  }
  // One ray in the local tangent plane intersects the blended height.
  // Marching the three faces separately tears the texture at rock edges.
  vec3 stoneUV(sampler2D detail,vec3 p,vec3 n,vec3 w,vec3 view,float scale){
    #if COMPACT_SURFACE
    return p;
    #endif
    vec3 dx=dFdx(p),dy=dFdy(p);
    float d=length(view),range=3.6+float(uRelief)*4.;
    if(uRelief==0||d>range||scale<.0001)return p;
    vec3 v=view/max(d,.0001);
    float normal=dot(v,n);
    if(normal<=.045)return p;
    vec3 tangent=v-n*normal;
    float fade=(1.-smoothstep(range*.5,range,d))*smoothstep(.045,.215,normal);
    vec3 ray=tangent*(scale*fade/max(.235,normal));
    float steps=uRelief==1?3.:(uRelief==2?6.:10.);
    vec3 q=p+ray*.49,stepv=ray/steps;
    float last=1.;
    for(int i=0;i<11;i++){
      float h=w.x*textureGrad(detail,q.zy,dx.zy,dy.zy).b
             +w.y*textureGrad(detail,q.xz,dx.xz,dy.xz).b
             +w.z*textureGrad(detail,q.xy,dx.xy,dy.xy).b;
      float delta=1.-float(i)/steps-h;
      if(delta<=0.)return q+stepv*clamp(-delta/max(.00001,last-delta),0.,1.);
      last=delta;
      q-=stepv;
    }
    return p;
  }
  vec3 stoneDiffuse(vec3 p,vec3 base,vec3 w,sampler2D albedo){
    vec3 dx=dFdx(base),dy=dFdy(base);
    #if COMPACT_SURFACE
    vec3 c=vec3(0.);
    if(w.x>.005)c+=w.x*textureGrad(albedo,p.zy,dx.zy,dy.zy).rgb;
    if(w.y>.005)c+=w.y*textureGrad(albedo,p.xz,dx.xz,dy.xz).rgb;
    if(w.z>.005)c+=w.z*textureGrad(albedo,p.xy,dx.xy,dy.xy).rgb;
    return c;
    #else
    return w.x*textureGrad(albedo,p.zy,dx.zy,dy.zy).rgb
          +w.y*textureGrad(albedo,p.xz,dx.xz,dy.xz).rgb
          +w.z*textureGrad(albedo,p.xy,dx.xy,dy.xy).rgb;
    #endif
  }
  vec3 stoneNormal(vec3 n,vec3 p,vec3 base,vec3 w,sampler2D relief,float amount){
    vec3 dx=dFdx(base),dy=dFdy(base);
    #if COMPACT_SURFACE
    vec2 x=vec2(0.),y=vec2(0.),z=vec2(0.);
    if(w.x>.005)x=textureGrad(relief,p.zy,dx.zy,dy.zy).rg*2.-1.;
    if(w.y>.005)y=textureGrad(relief,p.xz,dx.xz,dy.xz).rg*2.-1.;
    if(w.z>.005)z=textureGrad(relief,p.xy,dx.xy,dy.xy).rg*2.-1.;
    #else
    vec2 x=textureGrad(relief,p.zy,dx.zy,dy.zy).rg*2.-1.;
    vec2 y=textureGrad(relief,p.xz,dx.xz,dy.xz).rg*2.-1.;
    vec2 z=textureGrad(relief,p.xy,dx.xy,dy.xy).rg*2.-1.;
    #endif
    vec3 slope=w.x*vec3(0.,x.y,x.x)+w.y*vec3(y.x,0.,y.y)+w.z*vec3(z.x,z.y,0.);
    return normalize(n+(slope-n*dot(slope,n))*amount);
  }
  float noise2(vec2 p){
    vec2 f=fract(p); f=f*f*(3.-2.*f);
    vec2 i=floor(p);
    return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),
        mix(hash21(i+vec2(0.,1.)),hash21(i+1.),f.x),f.y);
  }
  #if COMPACT_SURFACE
  uniform sampler2D uSurfaceNoise;
  float surfaceNoise(vec2 p){
    vec2 f=fract(p);
    vec2 uv=(floor(p)+f*f*(3.-2.*f)+.5)/vec2(textureSize(uSurfaceNoise,0));
    return textureLod(uSurfaceNoise,uv,0.).r;
  }
  #else
  #define surfaceNoise noise2
  #endif
  ${atmosphere}
  // Elliptical twin reflector beams with an asymmetric high-beam cutoff.
  vec3 carSpace(vec3 p){
    vec3 d=p-uCar;
    return vec3(dot(d,uSide),dot(d,cross(uSide,uDir)),dot(d,uDir));
  }
  ${projectors}
  vec3 localLights(vec3 p,vec3 n,float retro) {
    vec3 lc=carSpace(p);
    float beam=headlights(lc,uLampPose);
    if(beam>.005)beam*=beamVisibility(p,n);
    vec3 head=vec3(1.08,1.02,.86)*beam*
        (max(.0,dot(normalize(uCar+vec3(0.,.52,0.)-p),n))*.52+.43+retro*.69);
    head+=rearLamp(lc,uBrake);
    if(uRivalStrength>.001){
      vec3 other=opponentSpace(p);
      head+=uRivalStrength*rearLamp(other,uRivalBrake);
      if(uRivalLampPose.w>.001&&other.z>1.86){
        float beam=headlights(other,uRivalLampPose)*(1.-smoothstep(34.,65.,other.z));
        head+=vec3(1.,.97,.86)*uRivalStrength*beam*
          (.37+.45*max(0.,dot(normalize(uRival+vec3(0.,.6,0.)-p),n))+retro*.51);
      }
    }
    if(uNight>.5){
      for(int i=0;i<4;i++){
        vec3 l=uLamps[i]-p;
        float d=dot(l,l);
        if(d<480.) {
          float diff=dot(n,normalize(l));
          float cone=smoothstep(-.06,.94,l.y*inversesqrt(max(.001,d)));
          head+=vec3(1.,.51,.21)*(.062+.43*cone+.46*cone*cone)*(.13+max(0.,diff))*
            (76./(d+8.))*(1.-smoothstep(144.,480.,d));
        }
      }
    }
    return head;
  }
  vec3 skyLight(vec3 n) {
    return mix(uSky*vec3(.47,.365,.257),uSky,n.y*.5+.5);
  }
  vec3 directSun(vec3 p,vec3 n) {
    float ndl=dot(n,uSun);
    return ndl>0. ? uSunlight*ndl*sunVisibility(p,n) : vec3(0.);
  }
  vec3 lit(vec3 rgb,vec3 p,vec3 n,float ao,float retro){
    return atmos(rgb*(skyLight(n)*ao+directSun(p,n)+localLights(p,n,retro)),p);
  }
`

const depthVertex = /* glsl */ `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    vec4 v=vec4(position,1.);
    #ifdef USE_INSTANCING
      v=instanceMatrix*v;
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*v;
  }`

// Store the blocker distance alongside the hardware depth comparisons. A
// cleared texel contains zero, which decodes to the far plane.
const encodeBlocker=`float d=(1.-gl_FragCoord.z)*255.;gl_FragColor=vec4(floor(d)/255.,fract(d),0.,1.);`

// Bake hash21 at integer lattice points. Linear filtering with the same
// smooth coordinates replaces four hashes per noise octave. Keep the long
// axis along the road so the large stains span the entire descent.
function surfaceNoise(width:number,height:number,maxX:number,maxY:number){
  const data=new Uint8Array(width*height)
  // Match highp rounding through the hash, before quantizing to R8.
  const f=Math.fround,fract=(x:number)=>f(x-Math.floor(x))
  const product=(a:number,b:number)=>f(a*f(b+f(33.33)))
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=i<maxX?i:i-width,y=j<maxY?j:j-height
    const a=fract(f(x*f(.1031))),b=fract(f(y*f(.103))),c=fract(f(x*f(.0973)))
    const d=f(f(product(a,b)+product(b,c))+product(c,a))
    data[j*width+i]=Math.round(255*fract(f(f(f(a+d)+f(b+d))*f(c+d))))
  }
  const map=new DataTexture(data,width,height,RedFormat)
  map.wrapS=map.wrapT=RepeatWrapping
  map.minFilter=map.magFilter=LinearFilter
  map.needsUpdate=true
  return map
}

export class LightRig {
  readonly probe!:RoadProbe
  readonly beam!:Beam
  readonly body!:CarShadow
  readonly sun = new DirectionalLight()
  readonly ambient = new HemisphereLight()
  readonly ortho=new OrthographicCamera(-56,56,56,-56,1,246)
  readonly map: WebGLRenderTarget
  readonly last=vec(Infinity,Infinity,Infinity)
  readonly lamps: Vector3[]=[]
  readonly solid=new ShaderMaterial({
    vertexShader:depthVertex,side:DoubleSide,
    fragmentShader:`void main(){${encodeBlocker}}`,
  })
  readonly mask=new ShaderMaterial({
    vertexShader:depthVertex,side:DoubleSide,
    uniforms:{ atlas:{value:null} },
    fragmentShader:`uniform sampler2D atlas; varying vec2 vUv;
      void main(){if(texture2D(atlas,vUv).a<.39)discard; ${encodeBlocker} gl_FragColor.b=1.;}`,
  })
  readonly uniforms={
    uWirePixel:{value:0},
    uSunMatrix:{value:new Matrix4()},uShadow:{value:null as DepthTexture|null},uCastShadows:{value:true},
    uForestMatrix:{value:new Matrix4()},uForestDepth:{value:null as DepthTexture|null},
    uShadowEye:{value:vec()},uShadowReach:{value:44},
    uSunDepth:{value:null as Texture|null},uPenumbra:{value:0},uScatterAngle:{value:0},uBreezeTime:{value:0},
    uSun:{value:vec(.59,.44,-.79).normalize()}, uSunlight:{value:vec()},uSolar:{value:1},
    uSky:{value:vec()}, uHaze:{value:vec()}, uNight:{value:0}, uClock:{value:0},
    uWet:{value:0},uRain:{value:0},uOvercast:{value:0},uFog:{value:0},uOutside:{value:1},
    uRelief:{value:1},uCloudTier:{value:1},
    uCar:{value:vec()},uDir:{value:vec(0,0,-1)},uSide:{value:vec(1,0,0)},uBrake:{value:0},
    uCarFlow:{value:vec()},uRivalFlow:{value:vec()},
    uInspection:{value:vec(0,-999,0)},
    uRival:{value:vec()},uRivalDir:{value:vec(0,0,-1)},uRivalSide:{value:vec(1,0,0)},
    uRivalBrake:{value:0},uRivalStrength:{value:0},
    uLampPose:{value:new Vector4(.542,.472,0,1)},uRivalLampPose:{value:new Vector4(.524,.691,0,1)},
    uLamps:{value:Array.from({length:4},()=>vec(0,-999,0))},
  }
  night=false
  weather:Weather='clear'
  constructor(readonly scene:Scene, size:number, renderer?:WebGLRenderer) {
    if(renderer) {
      this.probe=new RoadProbe(renderer)
      this.body=new CarShadow(renderer)
      this.beam=new Beam(renderer)
      Object.assign(this.uniforms,this.beam.uniforms)
    }
    const depth = new DepthTexture(size,size,UnsignedIntType)
    depth.compareFunction=LessEqualCompare
    depth.magFilter=depth.minFilter=LinearFilter
    this.map = new WebGLRenderTarget(size,size,{ depthTexture:depth })
    this.uniforms.uShadow.value=depth
    this.uniforms.uSunDepth.value=this.map.texture
    scene.add(this.sun,this.sun.target,this.ambient)
    this.setNight(false)
  }

  setWeather(weather:Weather) {
    if(this.weather===weather)return
    this.weather=weather
    this.setNight(this.night)
  }

  setNight(night:boolean) {
    this.night=night
    const u=this.uniforms
    u.uNight.value=night?1:0
    if(night)u.uSun.value.set(.404,.278,-.915).normalize()
    else u.uSun.value.set(.59,.44,-.79).normalize()
    u.uSolar.value=1
    const {wet,rain,cloud,mist}=skies[this.weather]
    u.uWet.value=wet
    u.uRain.value=rain
    u.uOvercast.value=cloud
    u.uFog.value=mist
    if(night){
      u.uSunlight.value.set(0,0,0)
      u.uSky.value.set(.051,.077,.135)
      u.uHaze.value.set(.007,.013,.026)
      this.scene.environmentIntensity=.092
      this.ambient.color.setRGB(.24,.34,.58)
      this.ambient.groundColor.setRGB(.125,.091,.072)
      this.ambient.intensity=.55
      this.sun.color.setRGB(.4,.54,.9)
      this.sun.intensity=.22
    } else {
      u.uSunlight.value.set(3.13,2.39,1.48)
      u.uSky.value.set(.475,.574,.706)
      u.uHaze.value.set(.24,.321,.446)
      this.scene.environmentIntensity=.63
      this.ambient.color.setRGB(.69,.83,1.)
      this.ambient.groundColor.setRGB(.32,.28,.23)
      this.ambient.intensity=1.06
      this.sun.color.setRGB(1,.80,.52)
      this.sun.intensity=7.6
    }
    if(night){
      u.uHaze.value.lerp(vec(.035,.051,.081),mist*.82+rain*.22)
      this.sun.intensity*=1-.77*cloud
      this.scene.environmentIntensity*=1-.24*cloud
    }else{
      const direct=(1-cloud)*(1-.58*mist)
      u.uSunlight.value.multiplyScalar(direct)
      u.uSky.value.lerp(vec(.69,.754,.865),cloud).multiplyScalar(1-.24*rain)
      u.uHaze.value.lerp(vec(.401,.474,.542),cloud).multiplyScalar(1-.38*rain)
      u.uHaze.value.lerp(vec(.54,.606,.632),mist*.74)
      this.sun.intensity*=direct
      this.ambient.intensity*=1+.32*cloud-.24*rain
      this.ambient.color.lerp(new Color(.81,.897,1.),cloud)
      this.scene.environmentIntensity*=1-.27*rain
    }
    this.probe?.invalidate()
    this.sun.position.copy(u.uSun.value).multiplyScalar(100)
    this.invalidate()
  }
  invalidate(){this.last.setScalar(Infinity)}
  setSunTransmission(transmission:number){
    const u=this.uniforms
    if(this.night)return
    const solar=.58+.54*Math.sqrt(transmission)
    if(Math.abs(solar-u.uSolar.value)<.0001)return
    const ratio=solar/u.uSolar.value
    this.sun.intensity*=ratio
    u.uSunlight.value.multiplyScalar(ratio)
    u.uSolar.value=solar
  }
  /** Inject the same sun atlas into the clear coat and the base car paint. */
  shadeCar(material:MeshStandardMaterial,vehicle=false,fade?:{value:number},cavity=false,panels?:PanelLighting){
    const finish=vehicle?({Pearl:1,Glass:2,Mirror:4,SmokeMirror:5,
      BlackLight:3,Chrome:3,Optic:3,Forged:3,Aluminium:3,
      Ruby:3,Titanium:3,Steel:3} as Record<string,number>)[material.name]??0:0
    const grain=vehicle?grainType(material):0
    material.customProgramCacheKey=()=>['mountain',+vehicle,+!!finish,+!!fade,+!!grain,+cavity].join('-')
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.uniforms,this.body?.uniforms)
      if(finish)Object.assign(shader.uniforms,panels?.uniforms??this.probe.uniforms,{uFinish:{value:finish}})
      shader.vertexShader = 'varying vec3 vLightWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nvLightWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
      shader.fragmentShader='varying vec3 vLightWorld;\n'+shadowCode+projectors+bodyShadow+nightFinish+
        atmosphere+(finish?enamelUniforms:'')+shader.fragmentShader
        .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(
          'getDirectionalLightInfo( directionalLight, directLight );',
          `getDirectionalLightInfo( directionalLight, directLight );
           vec3 sunNormal=transformNormalByInverseViewMatrix(normal,viewMatrix);
           directLight.color *= mix(sunVisibility(vLightWorld,sunNormal)*bodyVisibility(vLightWorld,sunNormal),1.,uNight);`))
        .replace('#include <opaque_fragment>', surfaceFinish+(finish?enamelFinish:'')+'\n#include <opaque_fragment>')
        .replace('#include <tonemapping_fragment>','gl_FragColor.rgb=atmos(gl_FragColor.rgb,vLightWorld);\n#include <tonemapping_fragment>')
      if(fade){
        shader.uniforms.uCoverage=fade
        shader.fragmentShader='uniform float uCoverage;\n'+shader.fragmentShader.replace('#include <alphahash_fragment>',
          `if(uCoverage<.9999){
            float stipple=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
            if(stipple>=uCoverage)discard;
          }`)
      }
      if(finish)shader.fragmentShader=shader.fragmentShader
        .replace('vec3 totalSpecular =','reflectedLight.indirectSpecular*=.28;\nvec3 totalSpecular =')
        .replace('clearcoatSpecularDirect + clearcoatSpecularIndirect','clearcoatSpecularDirect + .3*clearcoatSpecularIndirect')
      if(cavity||grain)physicalDetail(shader,grain,cavity,!!finish)
      if(!vehicle)return
      // A uniform branch keeps camera changes on the already linked program.
      shader.uniforms.uCompactCar=panels?.compact??{value:false}
      shader.fragmentShader='uniform bool uCompactCar;\n'+shader.fragmentShader
        .replace(/#include <lights_fragment_maps>\s*#include <lights_fragment_end>/,compactIndirect)
    }
    return material
  }
  setCar(body:Object3D,brake:number) {
    const u=this.uniforms
    u.uCar.value.copy(body.position)
    u.uDir.value.set(0,0,-1).applyQuaternion(body.quaternion)
    u.uSide.value.set(1,0,0).applyQuaternion(body.quaternion)
    u.uBrake.value=brake
    if(this.night){
      const p=body.position
      this.lamps.sort((a,b)=>a.distanceToSquared(p)-b.distanceToSquared(p))
      this.lamps.slice(0,4).forEach((l,i)=>u.uLamps.value[i].copy(l))
    }
  }
  /** Static shadow atlas. Snap the light camera to texels so leaves never swim
   * across the road. No re-render is needed between changes of sector. */
  shadow(renderer:WebGLRenderer, camera:Camera){
    const focus=camera.position
    if (this.night||focus.distanceToSquared(this.last)<100) return
    this.last.copy(focus)
    const cam=this.ortho
    const dir=this.uniforms.uSun.value
    const size=this.map.width/112
    const side=vec().crossVectors(vec(0,1,0),dir).normalize()
    const up=vec().crossVectors(dir,side)
    const anchor=vec().copy(focus)
    for (const axis of [side,up]){
      const d=axis.dot(focus)
      anchor.addScaledVector(axis,Math.round(d*size)/size-d)
    }
    cam.position.copy(anchor).addScaledVector(dir,118)
    cam.lookAt(anchor)
    cam.updateMatrixWorld()
    this.uniforms.uSunMatrix.value.set(
      .5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1
    ).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    const {scene}=this
    const auto=renderer.autoClear
    const previous=renderer.getRenderTarget()
    renderer.autoClear=false
    renderer.setRenderTarget(this.map)
    renderer.clear()
    scene.overrideMaterial=this.solid
    cam.layers.set(1)
    renderer.render(scene,cam)
    scene.overrideMaterial=this.mask
    cam.layers.set(2)
    renderer.render(scene,cam)
    scene.overrideMaterial=null
    renderer.setRenderTarget(previous)
    renderer.autoClear=auto
  }
  private compactSurfaces=false
  private surfaces:ShaderMaterial[]=[]
  private noise={value:null as Texture|null}
  private wallNoise={value:null as Texture|null}
  setCompactSurfaces(enabled:boolean){
    if(enabled===this.compactSurfaces)return false
    this.compactSurfaces=enabled
    if(enabled){
      // Asphalt uses (lateral, station), masonry uses (station, height).
      this.noise.value??=surfaceNoise(128,2048,64,1984)
      this.wallNoise.value??=surfaceNoise(4096,128,3000,64)
    }
    for(const material of this.surfaces){
      material.defines.COMPACT_SURFACE=+enabled
      material.needsUpdate=true
    }
    return true
  }
  surface(fragment:string,maps:Record<string,Texture>={},vertex=worldVertex,wall=false){
    const material=this.world(fragment,maps,vertex)
    material.defines.COMPACT_SURFACE=+this.compactSurfaces
    material.uniforms.uSurfaceNoise=wall?this.wallNoise:this.noise
    this.surfaces.push(material)
    return material
  }
  world(fragment:string,maps:Record<string,Texture>={},vertex=worldVertex){
    const textures=Object.fromEntries(Object.entries(maps).map(([key,value])=>[key,{value}]))
    return new ShaderMaterial({
      vertexShader:vertex,fragmentShader:common+fragment,side:DoubleSide,
      uniforms:{...this.uniforms,...textures},vertexColors:true,
    })
  }
}
