import {
  Color, DepthTexture, HalfFloatType, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera,
  PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector4, UnsignedByteType, UnsignedIntType,
  WebGLRenderer, WebGLRenderTarget, type Data3DTexture,
} from 'three'
import { LightRig, shadowCode } from './light'
import {airlight,bankedMist} from './airlight'
import { windscreenShader, windscreenUniforms, prepareWindscreen } from './car/windscreen'
import { jitter,resolveTemporal } from './temporal'
import { Film,meter } from './photography'
import {lightMeter,cameraGlass,OpticalAxes} from './photometry'
import {WheelExposure,rotatingWheels} from './spokes'
import { temporal,multisample,qualityLevels,opticalSamples,type Graphics } from './quality'
import { vec } from './geometry'
import {galleryHi,galleryLo} from './weather'
import type {Course} from '../sim/course'

const fullScreen=/* glsl */ `
varying vec2 tex;
void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`
const downSample=/* glsl */ `
  uniform sampler2D inputMap;
  uniform float first;
  varying vec2 tex;
  void main(){
    vec2 off=.72/vec2(textureSize(inputMap,0));
    vec3 v=texture2D(inputMap,tex-off).rgb+texture2D(inputMap,tex+off).rgb;
    v+=texture2D(inputMap,tex+off*vec2(1.,-1.)).rgb+texture2D(inputMap,tex-off*vec2(1.,-1.)).rgb;
    v*=.25;
    float peak=max(v.r,max(v.g,v.b));
    gl_FragColor=vec4(min(v,vec3(15.))*mix(1.,smoothstep(.47,1.95,peak),first),1.);
  }
`
// Integrate the horizontal spread of compact HDR sources at quarter size.
// Subtract broad illumination so an overcast sky can't wash out the road.
const anamorphic=/* glsl */ `
  varying vec2 tex;
  uniform sampler2D bloom1,bloom3;
  void main(){
    float stepX=1./float(textureSize(bloom1,0).x);
    vec3 streak=vec3(0.);
    for(int i=-16;i<=16;i++){
      float f=float(i)/17.;
      vec2 uv=tex+vec2(float(i)*stepX,0.);
      vec3 source=max(texture2D(bloom1,uv).rgb-texture2D(bloom3,uv).rgb-vec3(.72),0.);
      float weight=1.-abs(f);
      streak+=source*weight*weight;
    }
    gl_FragColor=vec4(streak*vec3(.063,.084,.107),1.);
  }
`
const reconstruction=/* glsl */ `
  varying vec2 tex;
  uniform mat4 invVP;
  uniform sampler2D zBuffer;
  uniform vec2 clipPlanes;
  float metres(float z) {
    return clipPlanes.x*clipPlanes.y/(clipPlanes.y-z*(clipPlanes.y-clipPlanes.x));
  }
  vec3 posAt(vec2 uv,float z){
    vec4 p=invVP*vec4(uv*2.-1.,z*2.-1.,1.);
    return p.xyz/p.w;
  }
  float jitter(vec2 p) {
    return fract(52.982*.99994*fract(dot(vec2(.06711056,.00583715),p)));
  }
`
const shafts=/* glsl */ `
  ${reconstruction}
  ${shadowCode}
  ${airlight}
  uniform vec3 eye;
  uniform int steps;
  ${bankedMist}
  void main(){
    float z=texture2D(zBuffer,tex).r;
    vec3 delta=posAt(tex,z)-eye;
    vec3 ray=normalize(delta);
    float dist=min(length(delta),65.);
    float forward=max(0.,dot(ray,uSun));
    float scatter=0.;
    vec3 a=(uSunMatrix*vec4(eye,1.)).xyz;
    vec3 b=(uSunMatrix*vec4(ray*dist,0.)).xyz;
    float rng=jitter(gl_FragCoord.xy);
    // In wet air retain optical depth in alpha. The composite can fetch
    // the matching geometry depth at each low-resolution texel centre.
    float vapor=uFog>.15?mistDepth(eye,ray,dist,rng):0.;
    float layer=uFog>.15?vapor:dist;
    if(uNight>.5){
      gl_FragColor=vec4(headlightAir(eye,ray,dist,rng,steps)*(1.+.68*vapor),layer);
      return;
    }
    if(uCastShadows)for(int i=0;i<steps;i++){
      float f=(float(i)+rng)/float(steps);
      vec3 sp=a+f*b;
      float edge=max(abs(sp.x-.5),abs(sp.y-.5));
      scatter+=textureLod(uShadow,sp,0.)*(1.-smoothstep(.4,.5,edge))*(1.-.35*f);
    }
    scatter*=dist/float(steps)*(.00065+.005*pow(forward,5.)+.017*pow(forward,40.))*
      (1.-uOvercast)*(1.-.48*uFog)*uSolar;
    vec3 air=vec3(1.,.824,.594)*scatter;
    if(uLampPose.w>.001||uRivalLampPose.w*uRivalStrength>.001)air+=headlightAir(eye,ray,dist,rng,steps);
    gl_FragColor=vec4(air*(1.+1.1*vapor),layer);
  }
`
const develop=/* glsl */ `
  vec3 film(vec3 c){
    // Soft shoulder and a modest reduction of saturation in specular peaks.
    c=max(vec3(0.),c);
    vec3 fitted=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
    float luma=dot(fitted,vec3(.22,.7,.08));
    fitted=mix(vec3(luma),fitted,1.03-.16*smoothstep(.65,1.,luma));
    return clamp(fitted,0.,1.);
  }
  vec3 develop(vec3 scene,float seed){
    vec3 c=pow(film(scene),vec3(1./2.2));
    float grain=fract(sin(dot(gl_FragCoord.xy,vec2(21.3351,14.002))+seed)*7654.321)-.5;
    return c+vec3(.009,.015,.024)*(1.-c)*.84+grain*.011;
  }`
const print=/* glsl */ `
  ${develop}
  uniform sampler2D plate;
  uniform float uClock;
  varying vec2 tex;
  void main(){ gl_FragColor=vec4(develop(texture2D(plate,tex).rgb,uClock),1.); }`
const finish=/* glsl */ `
  ${reconstruction}
  ${develop}
  uniform sampler2D previousPlate;
  uniform float still,keep;
  uniform sampler2D screenImage, bloom0, bloom1, bloom2, bloom3, fog, streaks;
  uniform bool useBloom;
  uniform mat4 previousVP;
  uniform vec2 pixel;
  uniform float speedBlur, uNight, uClock, quality, exposure, sharpen;
  uniform float uFog;
  uniform vec3 uHaze;
  uniform vec3 uCar,uDir,uSide,uRival,uRivalDir,uRivalSide;
  uniform float uRivalStrength;
  uniform int aoSamples;
  ${cameraGlass}
  ${windscreenShader}
  ${rotatingWheels}
  vec3 blur(sampler2D src) {
    vec2 o=1./vec2(textureSize(src,0));
    return .25*(texture2D(src,tex+o*vec2(-.85,.38)).rgb+texture2D(src,tex+o*vec2(.4,.85)).rgb
      +texture2D(src,tex+o*vec2(.85,-.38)).rgb+texture2D(src,tex+o*vec2(-.4,-.85)).rgb);
  }
  float ambient(float distanceZ, float randomSeed) {
    // A pair of samples measures a concavity. Subtracting the slope keeps
    // sloping asphalt free of the broad dark rings of a depth-only blur.
    if (distanceZ>50.) return 1.;
    float strength=0.;
    vec2 dir = vec2(cos(6.28*randomSeed),sin(6.28*randomSeed));
    vec2 rad=vec2(pixel.x/pixel.y,1.)*min(.045,.39/distanceZ);
    for(int i=0;i<aoSamples;i++){
      float t=(float(i)+.8)/float(aoSamples);
      vec2 stepUV=rad*t*t*dir;
      float lo=distanceZ-metres(textureLod(zBuffer,tex-stepUV,0.).x);
      float hi=distanceZ-metres(textureLod(zBuffer,tex+stepUV,0.).x);
      float epsilon=.013+.005*t;
      float occ=smoothstep(epsilon,epsilon+.2*t*t,lo+hi);
      float fade=1.-smoothstep(.12,.7,max(abs(lo),abs(hi)));
      strength+=occ*fade;
      dir=mat2(.3624,.9320,-.9320,.3624)*dir;
    }
    return 1.-strength*.59/float(aoSamples)*(1.-smoothstep(21.,49.,distanceZ));
  }
  void main(){
    float z=texture2D(zBuffer,tex).r;
    float distanceZ=metres(z);
    vec2 v=tex-.5;
    vec3 scene=texture2D(screenImage,tex).rgb;
    float rng=jitter(gl_FragCoord.xy);
    if(sharpen>.001){
      vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
      vec3 mean=.25*(texture2D(screenImage,tex+dx).rgb+texture2D(screenImage,tex-dx).rgb+
                     texture2D(screenImage,tex+dy).rgb+texture2D(screenImage,tex-dy).rgb);
      vec3 detail=clamp(scene-mean,-.28*scene,.46*scene);
      scene+=detail*sharpen;
    }
    if(speedBlur>.01 && distanceZ>.24){
      vec3 world=posAt(tex,z);
      vec3 dp=world-uCar;
      vec3 local=vec3(dot(dp,uSide),dot(dp,cross(uSide,uDir)),dot(dp,uDir));
      bool body=abs(local.x)<1.145&&abs(local.z)<2.33&&local.y>.022&&local.y<1.48;
      if(body&&quality>.5)exposeRim(scene,world,local,0,rng);
      if(uRivalStrength>.01){
        dp=world-uRival;
        vec3 q=vec3(dot(dp,uRivalSide),dot(dp,cross(uRivalSide,uRivalDir)),dot(dp,uRivalDir));
        bool rival=abs(q.x)<1.125&&abs(q.z)<2.33&&q.y>.03&&q.y<1.48;
        if(!body&&rival&&quality>.5)exposeRim(scene,world,q,4,rng);
        body=body||rival;
      }
      vec4 p=previousVP*vec4(world,1.);
      // Reproject the verge, guardrails and tarmac at their own depths.
      // The cabin and chase car stay sharp even in the far camera.
      vec2 d=(p.xy/max(.01,p.w)*.5+.5-tex)*speedBlur;
      float outer=smoothstep(.08,.53,length(v*vec2(1.21,1.)));
      d*=mix(.23,1.,outer)*min(1.,.041/max(.0001,length(d)));
      float pixels=length(d/pixel);
      if(!body&&pixels>1.15&&p.w>.01){
        float count=min(quality>1.?11.:7.,ceil(.48*pixels)+1.);
        float weight=1.;
        for(int i=0;i<11;i++){
          if(float(i)>=count)break;
          vec2 tc=tex+d*((float(i)+rng)/count-.5);
          float nearby=metres(textureLod(zBuffer,tc,0.).x);
          float valid=smoothstep(.6,.93,nearby/distanceZ);
          scene+=textureLod(screenImage,tc,0.).rgb*valid;
          weight+=valid;
        }
        scene/=weight;
      }
    }
    scene=hotAir(scene,distanceZ);
    if(aoSamples>0)scene*=ambient(distanceZ,rng);
    if(quality>.5&&uFog>.15){
      // Depth-aware upsampling leaves thin foreground objects, the front
      // seats and the bonnet clear of a distant bank lit by the headlamps.
      vec2 size=vec2(textureSize(fog,0));
      vec2 b=tex*size-.5,part=fract(b);
      vec4 sum=vec4(0.);
      float total=0.;
      for(int i=0;i<2;i++)for(int j=0;j<2;j++){
        vec2 corner=vec2(float(i),float(j));
        vec2 uv=(floor(b)+corner+.5)/size;
        vec2 weight=1.-abs(part-corner);
        float d=metres(textureLod(zBuffer,uv,0.).r);
        float separation=abs(min(d,65.)-min(distanceZ,65.));
        float w=weight.x*weight.y/(1.+.22*separation);
        sum+=textureLod(fog,uv,0.)*w;
        total+=w;
      }
      // A subpixel wire may be in front of all four neighbouring depths.
      // Preserve the sum of weights even when all four differ from it.
      vec4 mist=sum/max(.00001,total);
      scene=mix(scene,uHaze,mist.w*smoothstep(3.,7.,distanceZ))+mist.rgb;
    }else if(quality>.5){
      vec2 o=1./vec2(textureSize(fog,0));
      vec3 sum=vec3(0.);
      float total=0.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec4 mist=textureLod(fog,tex+vec2(float(i),float(j))*o*.76,0.);
        float w=1./(1.+abs(mist.a-min(distanceZ,65.))*.15);
        sum+=mist.rgb*w;
        total+=w;
      }
      scene+=sum/max(.001,total);
    }
    if(useBloom){
      vec3 fine=blur(bloom0);
      vec3 glow=fine*.042+blur(bloom1)*.046+blur(bloom2)*.055+blur(bloom3)*.071;
      if(quality>1.5){
        vec3 halation=max(fine-scene,0.)*vec3(.028,.009,.003);
        glow+=halation+texture2D(streaks,tex).rgb*(quality>2.5?.091:.062);
      }
      scene+=glow*(1.+uNight*.63);
    }
    scene=throughWindscreen(scene,z);
    vec2 iris=texture2D(reading,vec2(.5)).rg;
    if(useBloom)scene+=strayLight(v,iris.y);
    float vig=dot(v*vec2(1.02,.95),v*vec2(1.02,.95));
    scene*=exposure*exp2(iris.x-.5)*(1.-.83*vig);
    if(quality>1.5){
      float key=smoothstep(.025,.67,dot(scene,vec3(.2126,.7152,.0722)));
      scene*=mix(vec3(.923,.996,1.092),vec3(1.034,1.002,.965),key);
    }
    if(still>.5){
      if(keep>0.)scene=mix(scene,textureLod(previousPlate,tex,0.).rgb,keep);
      gl_FragColor=vec4(scene,1.);
    }else gl_FragColor=vec4(develop(scene,uClock),1.);
  }`

export class Lens {
  readonly main:WebGLRenderTarget
  readonly bloom:WebGLRenderTarget[]=[]
  readonly fog:WebGLRenderTarget
  private readonly streaks:WebGLRenderTarget
  private readonly flare:ShaderMaterial
  private readonly scene=new Scene()
  private readonly cam=new OrthographicCamera(-1,1,1,-1,0,2)
  private readonly quad=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial())
  private readonly down=new ShaderMaterial({
    vertexShader:fullScreen,fragmentShader:downSample,
    uniforms:{inputMap:{value:null},first:{value:1}},depthTest:false,depthWrite:false,
  })
  private readonly volume:ShaderMaterial
  private readonly composite:ShaderMaterial
  private readonly print:ShaderMaterial
  private readonly meter:ShaderMaterial
  private readonly meterLight:ShaderMaterial
  private readonly readings:WebGLRenderTarget[]
  private readingIndex=0
  readonly axes=new OpticalAxes()
  readonly wheels=new WheelExposure()
  private readonly reading=new WebGLRenderTarget(1,1,{depthBuffer:false})
  readonly film=new Film()
  private still=false
  private readonly temporalResolve:ShaderMaterial
  private readonly history:WebGLRenderTarget[]
  private readonly lastBody=new Matrix4()
  private readonly bodyNow=new Matrix4()
  private readonly localUp=vec()
  private readonly back=vec()
  private index=0
  private samples=0
  private temporal=false
  private sharpen=.06
  private readonly vp=new Matrix4()
  private readonly prev=new Matrix4()
  private first=true
  quality=1
  exposure=1
  constructor(readonly renderer:WebGLRenderer, readonly light:LightRig,field:Data3DTexture,course:Course) {
    const hdr=renderer.extensions.has('EXT_color_buffer_float')
    const type=hdr? HalfFloatType:UnsignedByteType
    const depthTexture=new DepthTexture(1,1,UnsignedIntType)
    this.main=new WebGLRenderTarget(1,1,{type,depthTexture,samples:4})
    this.readings=[0,1].map(()=>new WebGLRenderTarget(1,1,{type,depthBuffer:false}))
    this.history=[0,1].map(()=>new WebGLRenderTarget(1,1,{type,depthBuffer:false}))
    for(let i=0;i<4;i++)this.bloom.push(new WebGLRenderTarget(1,1,{type,depthBuffer:false}))
    this.fog=new WebGLRenderTarget(1,1,{type,depthBuffer:false})
    this.streaks=new WebGLRenderTarget(1,1,{type,depthBuffer:false})
    const span=course.sample((galleryLo+galleryHi)/2)
    const uniforms={
      galleryAir:{value:new Vector4(span.x,span.z,span.sin,-span.cos)},
      galleryShape:{value:vec(span.y,span.grade,(galleryHi-galleryLo)/2)},
      ...light.uniforms,
      ...windscreenUniforms(light),
      ...this.wheels.uniforms,lensMatrix:{value:this.vp},
      solarDisc:{value:this.axes.solarDisc},exhaustMouth:{value:this.axes.mouth},exhaustEnd:{value:this.axes.plume},
      reading:{value:this.readings[0].texture},previousReading:{value:this.readings[1].texture},
      dt:{value:0},resetReading:{value:1},
      zBuffer:{value:depthTexture},screenImage:{value:this.main.texture},lowCloud:{value:field},
      fog:{value:this.fog.texture},
      streaks:{value:this.streaks.texture},
      bloom0:{value:this.bloom[0].texture},bloom1:{value:this.bloom[1].texture},
      bloom2:{value:this.bloom[2].texture},bloom3:{value:this.bloom[3].texture},
      invVP:{value:new Matrix4()},previousVP:{value:this.prev},pixel:{value:new Vector2()},
      clipPlanes:{value:new Vector2()},eye:{value:light.sun.position},
      speedBlur:{value:0},quality:{value:1},exposure:{value:1},useBloom:{value:true},
      aoSamples:{value:6},steps:{value:32},sharpen:{value:0},
      previousPlate:{value:this.main.texture},still:{value:0},keep:{value:0},
    }
    this.temporalResolve=new ShaderMaterial({vertexShader:fullScreen,fragmentShader:resolveTemporal,
      uniforms:{...uniforms,screenImage:{value:this.main.texture},
        previousColor:{value:this.history[0].texture},initialized:{value:0},retain:{value:0},
        carHistory:{value:new Matrix4()},jitterDelta:{value:new Vector2()}},depthTest:false,depthWrite:false})
    this.volume=new ShaderMaterial({uniforms,vertexShader:fullScreen,fragmentShader:shafts,depthTest:false,depthWrite:false})
    this.flare=new ShaderMaterial({uniforms:{bloom1:uniforms.bloom1,bloom3:uniforms.bloom3},
      vertexShader:fullScreen,fragmentShader:anamorphic,depthTest:false,depthWrite:false})
    this.meterLight=new ShaderMaterial({uniforms,vertexShader:fullScreen,fragmentShader:reconstruction+lightMeter,depthTest:false,depthWrite:false})
    this.composite=new ShaderMaterial({uniforms,vertexShader:fullScreen,fragmentShader:finish,depthTest:false,depthWrite:false})
    this.print=new ShaderMaterial({uniforms:{plate:{value:null},uClock:uniforms.uClock},
      vertexShader:fullScreen,fragmentShader:print,depthTest:false,depthWrite:false})
    this.meter=new ShaderMaterial({uniforms:{at:{value:new Vector2()},zBuffer:uniforms.zBuffer,clipPlanes:uniforms.clipPlanes},
      vertexShader:fullScreen,fragmentShader:meter,depthTest:false,depthWrite:false})
    this.quad.frustumCulled=false
    this.scene.add(this.quad)
  }
  resize(w:number,h:number,profile:Graphics) {
    this.quality=qualityLevels.indexOf(profile.light)
    this.light.uniforms.uWirePixel.value=profile.aa==='off'||(this.quality===0&&profile.aa==='taa')?1/h:0
    const undersampled=1-Math.min(1,w/Math.max(1,window.innerWidth*1.75))
    this.sharpen=this.quality===0?.06+.36*undersampled:.06
    this.temporal=temporal(profile.aa)
    this.renderer.setSize(w,h,false)
    const samples=multisample(profile.aa)?Math.min(4,this.renderer.capabilities.maxSamples):0
    if(this.main.samples!==samples){this.main.samples=samples;this.main.dispose()}
    this.main.setSize(w,h)
    this.sizeHistory()
    this.composite.uniforms.useBloom.value=profile.bloom
    this.bloom.forEach((b,i)=>b.setSize(profile.bloom?Math.max(1,w>>(i+1)):1,profile.bloom?Math.max(1,h>>(i+1)):1))
    const divider=this.quality<2?3:2
    const streaks=profile.bloom&&this.quality>=2
    this.streaks.setSize(streaks?this.bloom[1].width:1,streaks?this.bloom[1].height:1)
    this.fog.setSize(Math.max(1,Math.ceil(w/divider)),Math.max(1,Math.ceil(h/divider)))
    this.composite.uniforms.pixel.value.set(1/w,1/h)
    this.composite.uniforms.aoSamples.value=opticalSamples[profile.ambient]
    this.composite.uniforms.steps.value=[1,24,40,64][this.quality]
    this.cut()
  }
  private sizeHistory(){
    const keep=this.still||this.temporal
    for(const target of this.history)target.setSize(keep?this.main.width:1,keep?this.main.height:1)
  }
  set photo(enabled:boolean){
    if(enabled===this.still)return
    this.still=enabled
    this.sizeHistory()
    this.cut()
  }
  get photo(){return this.still}
  get sampleCount(){return this.samples}
  get sampleLimit(){return this.still?[24,32,48,64][this.quality]:this.temporal?16:0}
  focusAt(x:number,y:number){
    if(!this.still||this.first)return 0
    this.meter.uniforms.at.value.set(x,y)
    this.pass(this.meter,this.reading)
    const bytes=new Uint8Array(4)
    this.renderer.readRenderTargetPixels(this.reading,0,0,1,1,bytes)
    this.renderer.setRenderTarget(null)
    this.film.focus=Math.max(.25,2**((bytes[0]*256+bytes[1])*13/65535)-1)
    this.cut()
    return this.film.focus
  }
  cut(){this.first=true;this.samples=0}
  get settling(){return this.samples<this.sampleLimit}
  render(cam:PerspectiveCamera,blurAmount:number,dt=0) {
    const r=this.renderer
    const shared=this.light.uniforms
    shared.uPenumbra.value=Math.max(0,this.quality-1)
    const accumulate=this.temporal||this.still
    const index=this.still?this.samples:this.index
    shared.uScatterAngle.value=accumulate?(index*.61803398875)%1:0
    if(this.still)this.film.sample(cam,this.samples)
    if(accumulate){
      const offsets=jitter[index%jitter.length]
      const before=jitter[(this.index+jitter.length-1)%jitter.length]
      this.temporalResolve.uniforms.jitterDelta.value.set(before[0]-offsets[0],before[1]-offsets[1])
      cam.projectionMatrix.elements[8]+=2*offsets[0]/this.main.width
      cam.projectionMatrix.elements[9]+=2*offsets[1]/this.main.height
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    }
    prepareWindscreen(this.light,cam,r,this.quality)
    r.setRenderTarget(this.main)
    r.render(this.light.scene,cam)
    shared.uPenumbra.value=0
    this.vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    const u=this.composite.uniforms
    u.clipPlanes.value.set(cam.near,cam.far)
    u.eye.value=cam.position
    u.invVP.value.copy(this.vp).invert()
    u.speedBlur.value=this.first||this.still?0:blurAmount
    u.sharpen.value=this.still?.21:this.temporal?(this.quality===0?.54:.415):this.sharpen
    u.still.value=this.still?1:0
    u.quality.value=this.quality
    u.exposure.value=this.exposure*(this.light.night?1.4:.92)
    let resolved=this.main.texture
    if(this.temporal&&!this.still){
      const a=this.light.uniforms
      const h=this.temporalResolve.uniforms
      this.localUp.crossVectors(a.uSide.value,a.uDir.value)
      this.back.copy(a.uDir.value).negate()
      this.bodyNow.makeBasis(a.uSide.value,this.localUp,this.back).setPosition(a.uCar.value)
      h.carHistory.value.copy(this.lastBody).multiply(this.bodyNow.clone().invert())
      this.lastBody.copy(this.bodyNow)
      h.initialized.value=this.first?0:1
      h.retain.value=Math.min(this.quality===0?.8:.913,this.samples/(1+this.samples))
      const dest=this.history[this.index%2]
      h.previousColor.value=this.history[(this.index+1)%2].texture
      this.pass(this.temporalResolve,dest)
      resolved=dest.texture
      this.index=(this.index+1)%jitter.length
      this.samples=Math.min(16,this.samples+1)
      cam.updateProjectionMatrix()
    }
    u.screenImage.value=resolved
    this.axes.project(cam,shared.uSun.value,this.quality)
    u.dt.value=dt
    u.resetReading.value=this.first?1:0
    u.previousReading.value=this.readings[this.readingIndex].texture
    this.readingIndex=1-this.readingIndex
    this.pass(this.meterLight,this.readings[this.readingIndex])
    u.reading.value=this.readings[this.readingIndex].texture
    if(this.quality>0)this.pass(this.volume,this.fog)
    if(u.useBloom.value)for(let i=0;i<4;i++){
      this.down.uniforms.inputMap.value=i?this.bloom[i-1].texture:resolved
      this.down.uniforms.first.value=i?0:1
      this.pass(this.down,this.bloom[i])
    }
    if(u.useBloom.value&&this.quality>=2)this.pass(this.flare,this.streaks)
    if(this.still){
      // Accumulate the fully lit, untonemapped exposure. Even narrow objects
      // occlude light at the correct depth, including the atmospheric pass.
      u.keep.value=this.settling?this.samples/(this.samples+1):1
      u.previousPlate.value=this.history[(this.index+1)%2].texture
      const dest=this.history[this.index%2]
      this.pass(this.composite,dest)
      this.print.uniforms.plate.value=dest.texture
      this.pass(this.print,null)
      this.film.restore(cam)
      this.index=(this.index+1)%jitter.length
      this.samples=Math.min(this.sampleLimit,this.samples+1)
    }else this.pass(this.composite,null)
    this.prev.copy(this.vp)
    this.first=false
  }
  private pass(material:ShaderMaterial,target:WebGLRenderTarget|null){
    this.quad.material=material
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.scene,this.cam)
  }
}
