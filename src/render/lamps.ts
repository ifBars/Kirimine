import {
  DepthTexture,LessEqualCompare,LinearFilter,Matrix4,PerspectiveCamera,
  UnsignedIntType,Vector4,WebGLRenderTarget,type WebGLRenderer,
} from 'three'
import type {LightRig} from './light'
import type {Quality} from './quality'
import {vec} from './geometry'
import {clamp,smooth} from '../sim/course'

// Body-relative projector mounts, in metres. The car transform already
// includes road grade and bank. Couple the additional pitch of the sprung
// chassis to beam throw, even on the rival's independent suspension.
export function lampPose(out:Vector4,fastback:boolean,heave:number,pitch:number,lift=1){
  const depth=fastback?1.99:2.12
  const angle=clamp(pitch,-.078,.078)
  const travel=fastback?1-clamp(lift):0
  return out.set(fastback?.524:.542,
    (fastback?.691:.472)+heave+depth*Math.sin(angle)-.138*travel,
    angle-.442*travel,fastback?smooth(.57,.942,lift):1)
}

/** Both reflectors share one visibility frustum just ahead of the bumper.
 * One light-space depth lookup prevents beams from reaching the switchback
 * through the uphill bank. A shadow tap covers less than a headlight width. */
export class Beam {
  readonly camera=new PerspectiveCamera(46,2,.17,113)
  private map:WebGLRenderTarget
  private aim=vec()
  private up=vec()
  private center=vec(Infinity,0,0)
  private last=vec()
  private mount=new Vector4()
  readonly uniforms
  constructor(private renderer:WebGLRenderer){
    const depth=new DepthTexture(2,1,UnsignedIntType)
    depth.magFilter=depth.minFilter=LinearFilter
    depth.compareFunction=LessEqualCompare
    this.map=new WebGLRenderTarget(2,1,{depthTexture:depth})
    this.uniforms={uBeamShadow:{value:depth},uBeamMatrix:{value:new Matrix4()},uBeamEnabled:{value:0}}
    renderer.initRenderTarget(this.map)
  }
  invalidate(){
    this.uniforms.uBeamEnabled.value=0
    this.renderer.initRenderTarget(this.map)
  }
  illuminate(rig:LightRig,level:Quality){
    const u=this.uniforms,src=rig.uniforms
    if(src.uLampPose.value.w<.005||level==='low'){
      u.uBeamEnabled.value=0
      return
    }
    const width=Math.min(this.renderer.capabilities.maxTextureSize,{auto:768,high:1536,ultra:2048}[level])
    const at=src.uCar.value,dir=src.uDir.value
    const mount=src.uLampPose.value
    if(u.uBeamEnabled.value&&width===this.map.width&&this.last.distanceToSquared(dir)<1.e-8&&this.mount.equals(mount)&&
        this.center.distanceToSquared(at)<.0004&&!src.uRivalStrength.value)return
    this.map.setSize(width,width/2)
    u.uBeamEnabled.value=1
    this.center.copy(at);this.last.copy(dir);this.mount.copy(mount)
    const cam=this.camera
    this.up.crossVectors(src.uSide.value,dir)
    cam.position.copy(at).addScaledVector(dir,1.945).addScaledVector(this.up,mount.y)
    cam.up.copy(this.up)
    this.aim.copy(cam.position).add(dir).addScaledVector(this.up,mount.z-.045)
    cam.lookAt(this.aim)
    cam.updateMatrixWorld()
    u.uBeamMatrix.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    const r=this.renderer,scene=rig.scene
    const save=r.getRenderTarget(),auto=r.autoClear
    r.autoClear=false
    r.setRenderTarget(this.map)
    r.clear()
    scene.overrideMaterial=rig.solid
    cam.layers.set(1)
    cam.layers.enable(5)
    r.render(scene,cam)
    scene.overrideMaterial=rig.mask
    cam.layers.set(2)
    r.render(scene,cam)
    scene.overrideMaterial=null
    r.setRenderTarget(save)
    r.autoClear=auto
  }
}

export const projectors=/* glsl */ `
  uniform vec3 uRival,uRivalDir,uRivalSide;
  uniform float uRivalBrake,uRivalStrength;
  uniform vec4 uLampPose,uRivalLampPose;
  uniform mat4 uBeamMatrix;
  uniform highp sampler2DShadow uBeamShadow;
  uniform float uBeamEnabled;
  vec3 opponentSpace(vec3 p){
    vec3 delta=p-uRival;
    return vec3(dot(delta,uRivalSide),dot(delta,cross(uRivalSide,uRivalDir)),dot(delta,uRivalDir));
  }
  float beamVisibility(vec3 p,vec3 n) {
    if(uBeamEnabled<.5)return 1.;
    vec4 clip=uBeamMatrix*vec4(p+n*.031,1.);
    if(clip.w<.24)return 1.;
    vec3 uv=clip.xyz/clip.w;
    float bound=max(abs(uv.x-.5),abs(uv.y-.5));
    if(bound>.5)return 1.;
    uv.z-=.000023+.0036/(clip.w*clip.w);
    vec2 d=.95/vec2(textureSize(uBeamShadow,0));
    float f=textureLod(uBeamShadow,uv+vec3(d*.77,0.),0.)+textureLod(uBeamShadow,uv-vec3(d*.77,0.),0.);
    d.x=-d.x;
    f+=textureLod(uBeamShadow,uv+vec3(d*.77,0.),0.)+textureLod(uBeamShadow,uv-vec3(d*.77,0.),0.);
    return mix(.048+.238*f,1.,smoothstep(.437,.5,bound));
  }
  float headlights(vec3 loc,vec4 mount) {
    vec3 q=loc-vec3(0.,mount.y,1.86);
    if(mount.w<=0.||q.z<0.||q.z>111.)return 0.;
    float offset=abs(q.x)-mount.x;
    float a=offset/(.33+q.z*.323);
    float b=(q.y+q.z*(.028-mount.z))/(.25+q.z*.097);
    float e=smoothstep(.87,1.54,b+.23*smoothstep(-.1,.95,a));
    float radius=a*a+b*b;
    float high=exp(-radius*1.22)*6.75;
    float spill=exp(-radius*.27)*1.28;
    float near=smoothstep(.04,1.45+abs(q.x)*.47,q.z);
    return mount.w*near*((1.-e)*high+spill)/(1.+q.z*q.z*.002809)*(1.-smoothstep(60.,111.,q.z));
  }
  vec3 rearLamp(vec3 loc,float brake){
    if(loc.z> -1.88||loc.z< -11.)return vec3(0.);
    vec3 delta=vec3(abs(loc.x)-.62,loc.y-.75,loc.z+2.21);
    return vec3(1.,.019,.008)*(.15+.595*uNight+brake*1.8)*smoothstep(0.,.5,-loc.z-1.87)/(1.+dot(delta,delta)*2.3);
  }
`
