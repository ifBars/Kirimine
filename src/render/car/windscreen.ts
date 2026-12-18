import {
  DataTexture, HalfFloatType, Matrix4, Object3D, PerspectiveCamera, Plane, Texture,
  UnsignedByteType, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import type {LightRig} from '../light'
import {reflectView} from '../water'
import {foot, limit, rest, rise, span, sweepShader, Wipers} from './wipers'

class GlassState {
  active?: Windscreen
  dashboard?: Dashboard
  readonly uniforms = {
    uPaneRay: {value: new Matrix4()},
    uPaneEye: {value: new Vector3()},
    uPane: {value: new Vector4()},
    uMistLoad: {value: 0},
    uCrown: {value: null as DataTexture | null},
    uDoorPane: {value: null as DataTexture | null},
    uRake: {value: new Vector4()},
    uBlade: {value: new Vector4()},
    uStroke: {value: new Vector4()},
    uGlassReflection: {value: null as Texture|null},
    uGlassMap: {value: new Matrix4()},
    uGlassReturn: {value: 0},
  }
}

/** A separate, low-resolution virtual eye sees only the inside of the car.
 * Reflect the actual illuminated binnacle, vents and rim. Reflections from
 * the two glass faces separate by a few pixels at a grazing angle. */
class Dashboard {
  private plane=new Plane()
  private mirror=new PerspectiveCamera()
  private point=new Vector3()
  private target:WebGLRenderTarget
  constructor(private r:WebGLRenderer,private light:LightRig){
    const type=r.extensions.has('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType
    this.target=new WebGLRenderTarget(1,1,{type})
    this.mirror.layers.set(6)
    light.sun.layers.enable(6)
    light.ambient.layers.enable(6)
  }
  capture(cam:PerspectiveCamera,surface:Windscreen,uniforms:GlassState['uniforms'],tier:number){
    const m=this.mirror,r=this.r
    const shell=surface.shell.matrixWorld
    const {x:y,y:z,z:dy,w:dz}=surface.wipers.pane.axis
    this.point.set(0,y+.011,z)
    this.plane.normal.set(0,-dz,dy)
    this.plane.setFromNormalAndCoplanarPoint(this.plane.normal,this.point).applyMatrix4(shell)
    if(!reflectView(cam,m,this.plane))return
    const w=tier>2?640:tier===2?448:304
    this.target.setSize(w,Math.ceil(w/cam.aspect))
    const target=r.getRenderTarget()
    r.setRenderTarget(this.target)
    r.render(this.light.scene,m)
    r.setRenderTarget(target)
    uniforms.uGlassMap.value.multiplyMatrices(m.projectionMatrix,m.matrixWorldInverse).multiply(shell)
    uniforms.uGlassReflection.value=this.target.texture
    uniforms.uGlassReturn.value=1
  }
}

const panes = new WeakMap<LightRig, GlassState>()

function paneFor(light: LightRig) {
  let state = panes.get(light)
  if (!state) {
    state = new GlassState()
    panes.set(light, state)
  }
  return state
}

export const windscreenUniforms = (light: LightRig) => paneFor(light).uniforms

/** Clip to body space, in double precision before uploading to the shader.
 * Follow both the actual suspension travel and subpixel sample jitter. */
export function prepareWindscreen(light: LightRig, cam: PerspectiveCamera,renderer?:WebGLRenderer,tier=0) {
  const state=paneFor(light)
  const {active, uniforms} = state
  const {uPaneRay, uPaneEye, uPane} = uniforms
  uPane.value.x = 0
  uniforms.uGlassReturn.value=0
  if (!active || (active.water < .002&&tier===0)) return
  for (let node: Object3D | null = active.shell; node; node = node.parent) {
    if (!node.visible) return
  }
  cam.updateMatrixWorld()
  const ray = uPaneRay.value.copy(active.shell.matrixWorld).invert().multiply(cam.matrixWorld)
  const p = uPaneEye.value.setFromMatrixPosition(ray)
  if (Math.abs(p.x - .36) > .12 || Math.abs(p.y - 1.08) > .13 || Math.abs(p.z - .255) > .14) return
  ray.setPosition(0, 0, 0).multiply(cam.projectionMatrixInverse)
  const {axis, sweep, texture, side} = active.wipers.pane
  uniforms.uCrown.value = texture
  uniforms.uDoorPane.value = side
  uniforms.uRake.value.copy(axis)
  uniforms.uBlade.value.copy(sweep)
  uniforms.uStroke.value.copy(active.stroke)
  uPane.value.set(active.water, active.time, active.flow, active.air)
  uniforms.uMistLoad.value=active.spray
  if(tier>0&&renderer){
    state.dashboard??=new Dashboard(renderer,light)
    state.dashboard.capture(cam,active,uniforms,tier)
  }
}

export class Windscreen {
  readonly wipers: Wipers
  readonly stroke = new Vector4(2, 1, 1, rest)
  private readonly state: GlassState
  private previous = 1
  private period = 1
  private elapsed = 2
  private sweep = false
  private parked = 1
  private setting = NaN
  water = 0
  spray = 0
  time = 0
  flow = 0
  air = 0

  constructor(readonly shell: Object3D, model: 'kaido' | 'tsuru', private readonly light: LightRig, fade: {value: number}) {
    this.state = paneFor(light)
    this.wipers = new Wipers(shell, model, light, fade)
    shell.getObjectByName('Cabin')?.traverse(node=>node.layers.enable(6))
  }

  update(dt: number, speed: number, interior: boolean, outside=this.light.uniforms.uOutside.value, spray=0) {
    if (interior) this.state.active = this
    else if (this.state.active === this) this.state.active = undefined
    const u = this.light.uniforms
    const rain = u.uRain.value * outside
    this.spray = spray*u.uWet.value
    const incoming=Math.max(rain,.45*this.spray)
    if (this.setting !== u.uRain.value) {
      this.setting = u.uRain.value
      this.water = rain
      this.sweep = false
      this.elapsed = 2
      this.parked = 1
      this.stroke.set(2, 1, 1, rest)
      this.wipers.setAngle(rest)
    }
    // Rain stops at the portal. Water already on the glass survives until
    // the current sweep finishes and the unswept corners drain.
    this.water += (incoming - this.water) * (1 - Math.exp(-dt * (incoming > this.water ? 6 : .66)))
    if (incoming < .001 && this.water < .002 && !this.sweep) return
    this.time += dt
    this.air += (Math.min(1, Math.max(0, (Math.abs(speed) - 7) / 22)) - this.air) * (1 - Math.exp(-3 * dt))
    this.flow += dt * (.035 + .205 * this.air)
    if (!this.sweep) {
      this.parked += dt
      // Complete each oscillation at one motor speed, even across a portal.
      if ((rain > .035 || this.water>.073) && this.parked > .08 + 2.2 * (1 - incoming) ** 2) {
        this.sweep = true
        this.previous = this.parked
        this.parked = 0
        this.period = 1.39 - .52 * incoming
        this.elapsed = 0
      }
    }
    this.elapsed += dt
    const phase = this.elapsed / this.period
    if (phase >= 1) this.sweep = false
    const angle = rest + (limit - rest) * (.5 - .5 * Math.cos(2 * Math.PI * Math.min(1, phase)))
    this.stroke.set(phase, this.period, this.previous, angle)
    this.wipers.setAngle(angle)
  }

  dispose() {
    if (this.state.active === this) this.state.active = undefined
    if (this.state.uniforms.uCrown.value === this.wipers.pane.texture) {
      this.state.uniforms.uCrown.value = null
      this.state.uniforms.uDoorPane.value = null
    }
    this.wipers.dispose()
  }
}

export const windscreenShader = /* glsl */ `
  uniform mat4 uPaneRay;
  uniform vec3 uPaneEye;
  uniform vec4 uPane;
  uniform float uMistLoad;
  ${sweepShader}
  uniform sampler2D uCrown, uDoorPane;
  uniform sampler2D uGlassReflection;
  uniform mat4 uGlassMap;
  uniform float uGlassReturn;

  vec3 glassRandom(vec2 key) {
    vec3 d=fract(key.xyx*vec3(.1031,.11369,.13787));
    d+=dot(d,d.yzx+19.19);
    return fract((d.xxy+d.yzz)*d.zyx);
  }

  // Signed crown height and glass coverage in the same coordinates as
  // the physical carrier. The mask excludes the side windows and pillars.
  vec2 crownAt(vec2 p) {
    vec2 uv=vec2(.5+p.x/${span},(p.y-(${foot}))/${rise});
    vec4 samplePane=textureLod(uCrown,uv,0.);
    return vec2(.20*(samplePane.r+samplePane.g/255.)-.1,samplePane.a);
  }

  vec2 doorAt(vec2 yz) {
    vec2 uv=(yz.yx+vec2(.8,-.74))/vec2(2.35,.52);
    vec4 pane=textureLod(uDoorPane,uv,0.);
    return vec2(.20*(pane.r+pane.g/255.)-.1,pane.a);
  }

  // xy is the normal of a spherical cap in glass space, z its soft coverage.
  // Keep the footprint finite as beads shrink below one display pixel.
  vec3 capNormal(vec2 delta,float radius,float footprint) {
    float dist=length(delta);
    float feather=footprint*.77;
    float weight=1.-smoothstep(radius-feather,radius+feather,dist);
    weight*=smoothstep(0.,footprint*.83,radius);
    return vec3(delta/max(radius,dist+.00001),weight);
  }

  vec3 pinnedBead(vec2 glass,float pitch,float load,float footprint,float time) {
    vec2 uv=glass/pitch;
    vec2 tile=floor(uv);
    vec3 key=glassRandom(tile);
    float cycle=time*(.15+.29*key.x)+key.y;
    vec3 seed=glassRandom(tile.yx+floor(cycle)*vec2(7.11,15.72)+52.41);
    vec2 center=.22+.56*seed.xy;
    float gate=smoothstep(.71*key.z,.71*key.z+.23,load);
    float t=fract(cycle);
    float radius=(.052+.15*seed.z*seed.z)*gate
      *smoothstep(.0,.105,t)*(1.-smoothstep(.83,1.,t));
    vec2 q=fract(uv)-center;
    q.x+=q.y*(key.x-.5)*.34;
    q.y*=.78+.25*key.y;
    q.y+=.058*key.x*t*t*t;
    return capNormal(q*pitch,radius*pitch,footprint);
  }

  // A moving, heavy lens collects a fine chain of drops in its wake.
  // At road speed the air stream drives water up the glass against gravity.
  vec3 rivulet(vec2 p,float travel,float load,float footprint) {
    float col=floor(p.x/.052);
    vec3 seed=glassRandom(vec2(col,19.7));
    float dx=(.21+.58*seed.x)*.052;
    float bend=sin(p.y*34.+seed.z*93.)*.0033+sin(p.y*97.+seed.y*37.)*.00086;
    float x=p.x-col*.052-dx+bend;
    float stepY=.232+.23*seed.z;
    float stream=p.y+travel*(.39+1.05*seed.y)+.19*seed.x;
    float d=(fract(stream/stepY+.10)-.10)*stepY;
    vec3 bead=glassRandom(vec2(col,floor(stream/stepY+.10)));
    float w=(.0031+.0032*bead.z)*smoothstep(.49*bead.x,.49*bead.x+.36,load);
    float tail=.055+bead.y*.108;
    float breaks=sin(d*400.+seed.x*177.)*sin(d*197.+seed.y*39.);
    float line=1.-smoothstep(tail*.4,tail,d);
    float radius=w*mix(1.,.32+.17*breaks,smoothstep(.0,w*2.+.0001,d))*line;
    vec3 drop=capNormal(vec2(x,min(d,0.)*.64),radius,footprint);
    drop.y+=.38*exp(-abs(d-.004)*199.);
    drop.z*=mix(1.,.72,smoothstep(.002,.014,d));
    return drop;
  }

  vec3 largerLens(vec3 a,vec3 b){return a.z>b.z?a:b;}

  vec3 throughWindscreen(vec3 scene,float z) {
    if (uPane.x<.002&&uGlassReturn<.5) return scene;
    // A unit of ray length equals one metre of view-space depth. Reconstruct
    // only the ray, not a remote world position, to avoid subpixel shimmer.
    vec3 ray=(uPaneRay*vec4(tex*2.-1.,0.,1.)).xyz;
    vec2 origin=uPaneEye.yz-uRake.xy;
    vec2 normal=vec2(uRake.w,-uRake.z);
    float denom=dot(normal,ray.yz);
    float surfaceDepth=metres(z);
    if(surfaceDepth<.19) return scene;
    vec2 start=vec2(uPaneEye.x,dot(origin,uRake.zw));
    vec2 slope=vec2(ray.x,dot(ray.yz,uRake.zw));
    float base=-dot(normal,origin);
    float t=(base+.012)/max(.08,denom);
    vec2 p=start+slope*t;
    float glass=0.;
    if(denom>.08&&abs(p.x)<.97&&p.y>-.2&&p.y<1.09){
      for(int i=0;i<3;i++){
        t=(base+crownAt(p).x)/denom;
        p=start+slope*t;
      }
      glass=crownAt(p).y;
    }
    bool side=glass<.01;
    if(side){
      // The left and right side windows have the same curved profile.
      // Rain on them is finer and drains without being swept by either arm.
      float sideN=abs(ray.x)+.43*ray.y;
      if(sideN<.16) return scene;
      float d=.807-sign(ray.x)*uPaneEye.x-.43*(uPaneEye.y-.8);
      t=d/sideN;
      vec2 yz=uPaneEye.yz+ray.yz*t;
      if(yz.x<.68||yz.x>1.31||yz.y<-.92||yz.y>1.59) return scene;
      for(int i=0;i<2;i++){
        t=(d+doorAt(yz).x)/sideN;
        yz=uPaneEye.yz+ray.yz*t;
      }
      glass=doorAt(yz).y;
      p=vec2(yz.y*sign(ray.x),yz.x)*1.46;
    }
    float visible=glass*smoothstep(-.001,.007,surfaceDepth-t);
    if(side)visible*=mix(.24,.74,smoothstep(.28,.78,surfaceDepth-t));
    if(visible<.01) return scene;

    float water=uPane.x;
    if(uGlassReturn>.5){
      float grazing=1.-clamp(denom/length(ray),0.,1.);
      vec3 passColor=scene*vec3(.974,.987,.983);
      if(!side){
        vec4 clip=uGlassMap*vec4(uPaneEye+ray*t,1.);
        vec2 coord=clip.xy*(.5/clip.w)+.5;
        vec2 stepUV=1./vec2(textureSize(uGlassReflection,0));
        // Follow the glass crown and soften the second, weaker image.
        coord.x+=p.x*p.x*p.x*.086;
        vec3 inside=texture2D(uGlassReflection,coord).rgb;
        inside=mix(inside,texture2D(uGlassReflection,coord+vec2(.28,1.21)*stepUV).rgb,.28);
        float strength=.064+.21*pow(grazing,4.);
        passColor+=min(inside,vec3(1.28))*vec3(.91,.988,1.)*strength;
        float strip=smoothstep(.685,.853,p.y);
        passColor*=mix(vec3(1.),vec3(.80,.90,.925),strip);
      }else passColor*=vec3(.965,.97,.982);
      scene=mix(scene,passColor,visible);
    }
    if(water<.002)return scene;
    vec2 film=side?vec2(0.):bladeFilm(p,water);
    float dried=film.x;
    float amount=sqrt(water)*(side?.67:1.-.985*dried);
    float spacing=max(.00049,t*length(uPaneRay[0].xyz)*pixel.x*2.);
    float clock=uPane.y;
    vec3 drop=pinnedBead(p,.048,amount*.84,spacing,clock);
    drop=largerLens(drop,pinnedBead(vec2(p.x-.274*p.y,p.y+.274*p.x)+.23,.025,amount,spacing,clock));
    if(spacing<.0026) {
      float layer=side?amount:amount*(1.+.32*uMistLoad);
      vec3 micro=pinnedBead(p.yx+5.1,.011,layer,spacing,clock);
      micro.z*=.68*(1.-smoothstep(.0012,.0026,spacing));
      drop=largerLens(drop,micro.yxz);
      if(!side&&uMistLoad>.02){
        vec3 spray=pinnedBead(p+.733,.009,layer,spacing,clock*3.31);
        spray.z*=.67*uMistLoad;
        drop=largerLens(drop,spray);
      }
    }
    vec3 fall=rivulet(p,clock*.034,amount*(1.-.79*uPane.w),spacing);
    vec3 lift=rivulet(side?vec2(p.y+.28,-p.x):vec2(p.x+.018,-p.y),uPane.z,amount*uPane.w,spacing);
    lift.xy=side?vec2(-lift.y,lift.x):vec2(lift.x,-lift.y);
    drop=largerLens(drop,largerLens(fall,lift));
    float residue=film.y;
    vec3 sky=mix(vec3(.56,.66,.79),vec3(.055,.067,.098),uNight);
    vec3 result=scene+(sky*.61-scene)*residue;
    if(drop.z<.008) return mix(scene,result,visible);

    vec2 n=drop.xy;
    vec2 aspect=vec2(pixel.x/pixel.y,1.);
    vec2 offset=-n*aspect*(.013+.016*dot(n,n));
    vec2 uv=clamp(tex+offset,0.,1.);
    float free=smoothstep(-.01,.01,metres(textureLod(zBuffer,uv,0.).r)-t);
    vec3 refracted=textureLod(screenImage,uv,0.).rgb;
    vec3 transmitted=mix(scene,refracted,free*.86);
    float rim=smoothstep(.49,1.,dot(n,n));
    float glint=pow(max(0.,1.-dot(n-vec2(-.26,.47),n-vec2(-.26,.47))),12.);
    float focus=pow(max(0.,1.-dot(n-vec2(.18,-.63),n-vec2(.18,-.63))),6.);
    vec3 glare=textureLod(bloom0,tex-.032*aspect*n,0.).rgb;
    vec3 lens=transmitted*(.91-.37*rim-.19*n.y)
      +(sky+min(vec3(3.),glare))*(.048+.16*focus+.31*glint+.10*rim);
    return mix(scene,mix(result,lens,.82*drop.z),visible);
  }
`
