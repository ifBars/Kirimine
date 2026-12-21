import {
  DepthTexture, LessEqualCompare, LinearFilter, Matrix4, OrthographicCamera,
  UnsignedIntType, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import {vec} from './geometry'
import type {LightRig} from './light'
import {localEnv} from './probe'
import {sweepShader} from './car/wipers'

/** Reserve one square of a single depth atlas per car. A parked car can
 * keep its texels while another moves through its sunlight. The same map
 * gives the road the exact silhouettes of spokes, wings and mirrors. */
export class CarShadow {
  private readonly camera=new OrthographicCamera(-3.12,3.12,3.12,-3.12,1,17)
  private readonly map:WebGLRenderTarget
  private readonly last=[vec(Infinity,0,0),vec(Infinity,0,0)]
  private readonly previous=[vec(),vec()]
  private readonly lift=[-1,-1]
  private readonly center=vec()
  readonly uniforms
  constructor(private readonly renderer:WebGLRenderer){
    const texture=new DepthTexture(2048,1024,UnsignedIntType)
    texture.magFilter=texture.minFilter=LinearFilter
    texture.compareFunction=LessEqualCompare
    this.map=new WebGLRenderTarget(2048,1024,{depthTexture:texture})
    this.map.scissorTest=true
    this.uniforms={uBodyShadow:{value:texture},uBodyMatrix:{value:new Matrix4()},
      uSecondMatrix:{value:new Matrix4()},uSecondShadow:{value:0}}
    this.restore()
  }
  restore(){
    this.renderer.initRenderTarget(this.map)
    for(const p of this.last)p.setScalar(Infinity)
    this.uniforms.uSecondShadow.value=0
  }
  render(rig:LightRig){
    const u=rig.uniforms,cam=this.camera,rdr=this.renderer,scene=rig.scene
    const strength=rig.night?0:u.uRivalStrength.value
    const active=strength>0&&u.uCar.value.distanceToSquared(u.uRival.value)<78**2
    this.uniforms.uSecondShadow.value=active?strength:0
    if(!active)this.last[1].setScalar(Infinity)
    if(rig.night)return
    for(let i=0;i<=(active?1:0);i++){
      const p=i?u.uRival.value:u.uCar.value
      const front=i?u.uRivalDir.value:u.uDir.value
      const height=(i?u.uRivalLampPose:u.uLampPose).value.y
      if(p.distanceToSquared(this.last[i])<.002**2&&front.distanceToSquared(this.previous[i])<.0008**2&&
         Math.abs(this.lift[i]-height)<.0006)continue
      this.lift[i]=height
      this.previous[i].copy(front)
      this.last[i].copy(p)
      this.center.copy(p).y+=.48
      cam.position.copy(this.center).addScaledVector(u.uSun.value,9)
      cam.layers.set(4+i)
      cam.lookAt(this.center)
      cam.updateMatrixWorld()
      const matrix=i?this.uniforms.uSecondMatrix.value:this.uniforms.uBodyMatrix.value
      matrix.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
        .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
      const target=rdr.getRenderTarget(),material=scene.overrideMaterial
      this.map.viewport.set(i*1024,0,1024,1024)
      this.map.scissor.copy(this.map.viewport)
      try{
        scene.overrideMaterial=rig.solid
        rdr.setRenderTarget(this.map)
        rdr.render(scene,cam)
      }finally{
        rdr.setRenderTarget(target)
        scene.overrideMaterial=material
      }
    }
  }
}

export const bodyShadow=/* glsl */ `
  uniform highp sampler2DShadow uBodyShadow;
  uniform mat4 uBodyMatrix,uSecondMatrix;
  uniform float uSecondShadow;
  float carVisibility(vec3 v,float side){
    if(any(greaterThan(abs(v-.5),vec3(.498))))return 1.;
    v.x=(v.x+side)*.5;
    vec2 o=vec2(.000335,.00032);
    vec2 b=vec2(.00016,-.00067);
    float a=texture(uBodyShadow,v+vec3(o,0.));
    a+=texture(uBodyShadow,v-vec3(o,0.));
    a+=texture(uBodyShadow,v-vec3(b,0.));
    a+=texture(uBodyShadow,v+vec3(b,0.));
    return .25*a;
  }
  float bodyVisibility(vec3 p,vec3 n){
    if(!uCastShadows)return 1.;
    vec4 origin=vec4(p+n*.0058+uSun*.006,1.);
    float primary=carVisibility((uBodyMatrix*origin).xyz,0.);
    if(uSecondShadow<.001)return primary;
    return primary*mix(1.,carVisibility((uSecondMatrix*origin).xyz,1.),uSecondShadow);
  }
`

// A light on a roadside arm subtends a wide solid angle close to the car.
// Give it a broad specular lobe as well as the reflection of the source.
export const nightFinish=/* glsl */ `
  uniform vec3 uLamps[4];
  uniform vec3 uInspection;
  uniform vec3 uSide,uDir,uCar;
  uniform float uBrake;
  uniform vec3 uHaze,uSunlight;
  vec3 passingLights(vec3 P,vec3 N,vec3 V,vec3 tint,float rough,float metal) {
    if(uNight<.5&&uInspection.y< -800.)return vec3(0.);
    vec3 lit=vec3(0.);
    // A soft work lamp rakes across the embossed sidewall in the garage.
    vec3 fill=uInspection-P;
    float d2=dot(fill,fill);
    if(d2<6.25){
      vec3 L=fill*inversesqrt(max(.01,d2));
      float angular=max(0.,dot(L,N));
      float spec=pow(max(0.,dot(normalize(L+V),N)),mix(62.,5.,rough));
      float penumbra=(1.-smoothstep(1.36,6.25,d2))/(d2+.36);
      lit+=vec3(.84,.92,1.)*penumbra*mix(1.34,1.,uNight)*(tint*(.053+.68*angular)+
            mix(vec3(.086),tint*.73,metal)*spec*(1.-.77*rough));
    }
    if(uNight<.5)return lit;
    vec3 v=P-uCar;
    vec3 other=opponentSpace(P);
    vec3 g=vec3(dot(v,uSide),dot(v,cross(uSide,uDir)),dot(v,uDir));
    float occlusion=g.z>2.26&&g.z<72.?beamVisibility(P,N):0.;
    float interior=float(abs(g.x)<.80&&abs(g.z)<1.38&&g.y>.32&&g.y<1.20);
    for(int k=0;k<2;k++){
      if(k==1&&uRivalStrength<.001)continue;
      vec3 z=k==0?g:other;
      if(z.z<2.26||z.z>72.)continue;
      vec3 lamp=k==0?uCar:uRival;
      vec3 dir=k==0?uDir:uRivalDir;
      vec4 mount=k==0?uLampPose:uRivalLampPose;
      vec3 L=normalize(lamp+vec3(0.,mount.y,0.)+1.93*dir-P);
      float dif=max(0.,dot(N,L));
      float beam=headlights(z,mount)*(k==0?occlusion:uRivalStrength*(1.-.944*interior));
      float glint=pow(max(0.,dot(N,normalize(L+V))),mix(144.,7.,rough));
      lit+=vec3(1.,.954,.81)*beam*(tint*(.07+.55*dif)+mix(vec3(.22),tint,metal)*glint);
    }
    for(int j=0;j<4;j++){
      vec3 L=uLamps[j]-P;
      float r2=dot(L,L);
      if(r2>515.)continue;
      L*=inversesqrt(max(.01,r2));
      float angle=smoothstep(-.31,.97,L.y);
      vec3 H=normalize(L+V);
      float sun=max(0.,dot(N,L));
      float edge=1.-max(0.,dot(N,V));
      float f=.044+pow(edge,5.)*.86;
      float size=mix(13.,155.,pow(1.-rough,1.65));
      float shine=pow(max(0.,dot(H,N)),size)*(.44+size*.069);
      vec3 lobe=mix(vec3(f),tint,metal)*shine;
      float scale=(.075+angle*(.26+.74*angle))*(1.-smoothstep(160.,515.,r2));
      lit+=vec3(1.,.58,.284)*(43.*scale/(r2+11.))*
        (tint*(.078+sun*.82)*(1.-metal*.55)+lobe*(.13+sun));
    }
    return lit*uNight;
  }
`
// Use the base BRDF lookup for both layers at chase distance. Keep the
// direct sun glint and the local panel reflection, but share the rough
// environment sample and omit indirect multiple scattering.
export const compactIndirect=/* glsl */ `
  if(uCompactCar){
    #ifdef USE_ENVMAP
      iblIrradiance=getIBLIrradiance(geometryNormal);
      radiance=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
    #endif
    vec2 dfg=material.dfg;
    vec3 dielectric=material.specularColor*dfg.x+dfg.y;
    reflectedLight.indirectDiffuse=(irradiance+iblIrradiance)*RECIPROCAL_PI*
      material.diffuseContribution*(1.-dielectric);
    reflectedLight.indirectSpecular=radiance*(material.specularColorBlended*dfg.x+dfg.y);
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect=radiance*(material.clearcoatF0*dfg.x+dfg.y);
    #endif
  }else{
    #include <lights_fragment_maps>
    #include <lights_fragment_end>
  }
`

export const surfaceFinish=/* glsl */ `
  vec3 worldNormal=inverseTransformDirection(normal,viewMatrix);
  vec3 towardViewer=normalize(cameraPosition-vLightWorld);
  outgoingLight+=passingLights(vLightWorld,worldNormal,towardViewer,diffuseColor.rgb,roughnessFactor,metalnessFactor);
`

export const enamelUniforms=/* glsl */ `
  uniform float uFinish, uClock;
  uniform vec3 uPanelCenter,uPanelUp,uPanelSide;
  uniform float uPanelOutside;
  uniform mat4 modelMatrix;
  ${localEnv}
  ${sweepShader}
  vec3 coachDrop(vec2 point,float pitch,float footprint){
    vec2 tile=point/pitch;
    vec3 seed=fract(floor(tile).xyx*vec3(.1031,.11369,.13787));
    seed+=dot(seed,seed.yzx+17.31);
    seed=fract((seed.xxy+seed.yzz)*seed.zyx);
    vec2 d=(fract(tile)-.21-.58*seed.xy)*pitch;
    float radius=(.053+.157*seed.z*seed.z)*pitch;
    float dist=length(d);
    float aa=.57*footprint+.00014;
    float weight=(1.-smoothstep(radius-aa,radius+aa,dist))*smoothstep(.0,footprint+.0001,radius*1.5);
    weight*=.36+.64*smoothstep(.05,.66,seed.x);
    return vec3(d/max(radius,dist+.00001),weight);
  }

  // Evaluate beading in the rigid panel's own coordinates. It must travel
  // with the body when that body pitches or appears as the opponent.
  vec4 coatWater(vec3 worldN, float wet) {
    mat3 axes=mat3(modelMatrix);
    vec3 p=(vLightWorld-modelMatrix[3].xyz)*axes;
    vec3 n=abs(worldN*axes);
    float footprint=max(length(dFdx(p)),length(dFdy(p)));
    float detail=1.-smoothstep(.0047,.012,footprint);
    if(detail<.001)return vec4(0.);
    vec3 u=n.x>max(n.y,n.z)?vec3(0.,0.,1.):vec3(1.,0.,0.);
    vec3 v=n.y>max(n.x,n.z)?vec3(0.,0.,1.):vec3(0.,1.,0.);
    vec2 q=vec2(dot(p,u),dot(p,v));
    if(uFinish==2.) {
      if(p.z<-.12&&n.z>.21&&n.y>.5) {
        q=vec2(p.x,dot(p.yz-uRake.xy,uRake.zw));
        vec2 wipe=bladeFilm(q,uRain);
        detail*=1.-.95*wipe.x*uRain;
        v=vec3(0.,uRake.zw);
      } else if(n.x>.66) {
        q.y+=uRain*uClock*.012;
        q.y*=.69;
      }
    }
    // Skew the scatter independently of the panel seams. Break up rows of
    // droplets without moving the field as the car pitches or turns.
    mat2 scatter=mat2(.909,.4168,-.4168,.909);
    vec2 uv=scatter*q;
    uv+=.0029*sin(q.yx*47.+q.xy*18.);
    vec3 bead=coachDrop(uv,.022,footprint);
    if(!uCompactCar&&footprint<.004){
      vec3 mist=coachDrop(uv.yx+.26,.009,footprint);
      mist.z*=1.-smoothstep(.002,.004,footprint);
      if(mist.z>bead.z)bead=mist.yxz;
    }
    bead.xy=bead.xy*scatter;
    float weight=bead.z*wet*detail*(uFinish==2.?.71:.29+.25*n.y);
    vec3 slope=axes*(u*bead.x+v*bead.y);
    return vec4(slope-worldN*dot(worldN,slope),weight);
  }
`
export const enamelFinish=/* glsl */ `
  float sillHeight=dot(vLightWorld-uPanelCenter,uPanelUp);
  float film=uWet*(.77+.23*uPanelOutside);
  vec4 bead=vec4(0.);
  if(film>.001&&uFinish<=2.)bead=coatWater(worldNormal,film);
  vec3 coatN=normalize(worldNormal+bead.xyz*(.65*bead.w));
  vec3 R=reflect(-towardViewer,coatN);
  float nv=clamp(dot(worldNormal,towardViewer),0.,1.);
  float fresnel=pow(1.-nv,4.6);
  float level=uFinish==2.?.68:(uFinish==3.?1.65:1.17);
  float satin=uFinish==1.?smoothstep(.32,.55,roughness)*(1.-.73*film):0.;
  level+=satin*2.85;
  if(uFinish<=2.)level=max(.24,level-.49*film+.66*bead.w);
  // A stationary Mobile probe has already finished its crossfade.
  vec3 ref;
  if(uCompactCar&&uLocalMix>=1.)
    ref=textureLod(uLocalB,lookupRay(R,vLightWorld,uSourceB,uPanelCenter,uPanelSide,uPanelUp),level).rgb;
  else ref=panelReflection(R,vLightWorld,level,uPanelCenter,uPanelSide,uPanelUp);
  vec3 roadTint=mix(vec3(.93,.97,1.03),vec3(1.14,1.07,1.),uNight);
  ref=min(vec3(8.),ref)*roadTint;
  if(uFinish==1.) {
    // Flake base under a clear dielectric layer, with ground return on the sill.
    float solid=(.074+fresnel*.58+film*(.066+.063*fresnel))*(1.-satin*.71);
    vec3 pigment=diffuseColor.rgb;
    vec3 sheen=ref*(vec3(.085+.042*film)+pigment*.139)*(1.-satin*.76);
    outgoingLight=outgoingLight*(1.-solid)+ref*solid+sheen;
    outgoingLight*=.66+.34*smoothstep(.065,.47,sillHeight);
  } else if(uFinish==2.){
    float glassF=.115+.59*fresnel+.075*film;
    outgoingLight=outgoingLight*(.43-.06*film)+min(ref,vec3(4.5))*glassF;
    diffuseColor.a=clamp(.67+.27*fresnel+.10*uNight+.024*film+.075*bead.w,.4,.98);
  } else if(uFinish==3.) {
    outgoingLight=outgoingLight*.86+ref*mix(vec3(.095),diffuseColor.rgb*.51,metalnessFactor);
  } else if(uFinish==4.) {
    outgoingLight=ref*.69+outgoingLight*.12;
  } else if(uFinish==5.) {
    // The iridium visor sees the moving valley only through the narrow
    // daylight opening between roof and dashboard, and through side glass.
    float rayY=dot(R,uPanelUp);
    float front=dot(R,cross(uPanelUp,uPanelSide));
    float horizon=smoothstep(-.26,-.06,rayY)*(1.-smoothstep(.1,.28,rayY));
    float aperture=horizon*max(smoothstep(.58,.85,front),.54*smoothstep(.67,.95,abs(dot(R,uPanelSide))));
    vec3 smoke=mix(vec3(.49,.76,1.),vec3(.77,.47,.26),smoothstep(.46,.94,nv));
    outgoingLight=outgoingLight*.52+ref*smoke*aperture*(.24+.18*fresnel);
  }
  if(bead.w>.001){
    float crest=smoothstep(-.22,.56,bead.y-.37*bead.x);
    vec3 skyGlint=mix(vec3(.20,.25,.31),vec3(.024,.033,.048),uNight);
    outgoingLight+=bead.w*(crest*(skyGlint+ref*.25)-outgoingLight*.19);
  }
  float ao=.76+.24*smoothstep(.08,.63,sillHeight);
  outgoingLight*=ao;
`
