import {
  HalfFloatType, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Plane,
  ShaderMaterial, Texture, UnsignedByteType, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import {type Station} from '../sim/course'
import type {LightRig} from './light'
import type {Quality} from './quality'

/** Tangent plane of the banked pavement in world coordinates. */
export function roadPlane(p:Station,out=new Plane()){
  out.normal.set(-p.sin*p.grade-p.cos*p.bank,1,p.cos*p.grade-p.sin*p.bank).normalize()
  out.constant=-out.normal.dot(new Vector3(p.x,p.y,p.z))
  return out
}

const forward=new Vector3(),clip=new Vector4(),q=new Vector4()
const inView=new Plane()

/** Mirror the exit pupil, then replace the near plane by the road plane.
 * Reproject with the same matrix used for rendering. A slope or a banked
 * curve changes the horizon and cannot be handled by flipping screen Y. */
export function reflectView(camera:PerspectiveCamera,mirror:PerspectiveCamera,plane:Plane){
  const altitude=plane.distanceToPoint(camera.position)
  if(altitude<.06)return false
  camera.updateMatrixWorld()
  mirror.position.copy(camera.position).addScaledVector(plane.normal,-2*altitude)
  camera.getWorldDirection(forward).reflect(plane.normal).add(mirror.position)
  mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(plane.normal)
  mirror.lookAt(forward)
  mirror.updateMatrixWorld()
  mirror.near=camera.near
  mirror.far=camera.far
  mirror.projectionMatrix.copy(camera.projectionMatrix)
  const p=mirror.projectionMatrix.elements
  // A little overscan for the refraction of ripples near the frame edges.
  p[0]*=.94
  p[5]*=.94
  inView.copy(plane)
  inView.constant+=.017
  inView.applyMatrix4(mirror.matrixWorldInverse)
  const n=inView.normal
  clip.set(n.x,n.y,n.z,inView.constant)
  // Oblique frustum clipping. Pick the opposite far corner in clip space.
  q.set((Math.sign(n.x)+p[8])/p[0],(Math.sign(n.y)+p[9])/p[5],-1,(1+p[10])/p[14])
  const denom=clip.dot(q)
  if(denom<.001)return false
  clip.multiplyScalar(2/denom)
  p[2]=clip.x
  p[6]=clip.y
  p[10]=clip.z+1
  p[14]=clip.w
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
  return true
}

/** One HDR reflection for all the puddles on the local stretch of road.
 * Fall back to the rolling cubemap on steep changes of grade, on lower
 * hardware and when the pavement is seen from another mirror. */
export class Water {
  private readonly plane=new Plane()
  private readonly camera=new PerspectiveCamera()
  private readonly matrix=new Matrix4()
  private readonly previous=new Matrix4()
  private readonly previousProjection=new Matrix4()
  private readonly map:WebGLRenderTarget
  private last=-1
  readonly uniforms={
    uRoadMirror:{value:null as Texture|null},
    uWaterPlane:{value:new Vector4()},
    uWaterVP:{value:this.matrix},
    uPlanar:{value:0},
  }
  constructor(private readonly renderer:WebGLRenderer,private readonly light:LightRig,
              private readonly pavement:ShaderMaterial) {
    const type=renderer.extensions.has('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType
    this.map=new WebGLRenderTarget(1,1,{type,minFilter:LinearMipmapLinearFilter,generateMipmaps:true})
    this.map.texture.name='Wet road reflection'
    Object.assign(pavement.uniforms,this.uniforms,{
      uWaterSky:light.probe.uniforms.uLocalB,
      uWaterOrigin:light.probe.uniforms.uSourceB,
    })
  }
  auxiliary(){
    this.uniforms.uRoadMirror.value=null
    this.uniforms.uPlanar.value=0
  }
  capture(camera:PerspectiveCamera,station:Station,quality:Quality,force:boolean,extra:(active:boolean)=>void){
    const u=this.uniforms,r=this.renderer,light=this.light,env=light.uniforms
    if(env.uWet.value<.05||quality==='low'||env.uOutside.value===0)return
    roadPlane(station,this.plane)
    if(!reflectView(camera,this.camera,this.plane))return
    const scale={auto:.42,high:.58,ultra:.76}[quality]
    const width=Math.max(32,Math.ceil(r.domElement.width*scale))
    const height=Math.max(32,Math.ceil(r.domElement.height*scale))
    const cam=this.camera
    const now=env.uClock.value
    const elapsed=now-this.last
    const changed=!this.previous.equals(cam.matrixWorld)||!this.previousProjection.equals(cam.projectionMatrix)||
      this.map.width!==width||this.map.height!==height
    if(force||changed||elapsed>.16||elapsed<0||this.last<0){
      this.map.setSize(width,height)
      this.matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
      const n=this.plane.normal
      u.uWaterPlane.value.set(n.x,n.y,n.z,this.plane.constant)
      const old=r.getRenderTarget(),visible=this.pavement.visible
      this.pavement.visible=false
      extra(true)
      try{
        r.setRenderTarget(this.map)
        r.render(light.scene,cam)
      } finally {
        r.setRenderTarget(old)
        extra(false)
        this.pavement.visible=visible
      }
      this.previous.copy(cam.matrixWorld)
      this.previousProjection.copy(cam.projectionMatrix)
      this.last=now
    }
    u.uRoadMirror.value=this.map.texture
    u.uPlanar.value=1
  }
}

export const waterCode=/* glsl */`
  uniform mat4 uWaterVP;
  uniform vec4 uWaterPlane;
  uniform float uPlanar;
  uniform sampler2D uRoadMirror;
  uniform samplerCube uWaterSky;
  uniform vec3 uWaterOrigin;

  // Shallow depressions in the shoulders and occasional hollows between
  // wheel paths. Aggregate breaks up the advancing waterline.
  float reservoir(vec2 uv,float grain,float path,float rough,float edge){
    float side=abs(uv.x);
    float warp=noise2(uv*vec2(1.26,.58)+.2);
    vec2 p=uv+vec2(warp-.5,rough-.5)*.73;
    float trough=noise2(p*vec2(.912,.51)+vec2(13.2,7.13));
    float chip=noise2(p*vec2(3.14,2.78));
    float erratic=noise2(uv*13.82);
    float fill=.63*trough+.17*chip+.16*warp+.04*erratic;
    fill+=.07*path+.112*smoothstep(2.81,3.7,side)-.17*smoothstep(3.92,4.12,side);
    fill-=.053*grain;
    return fill+edge*.012;
  }
  vec2 ringlet(vec2 p,float time){
    vec2 id=floor(p);
    float seed=hash21(id);
    float progress=fract(time+seed);
    vec2 q=fract(p)-.5-.33*(vec2(hash21(id+.4),hash21(id+2.2))-.5);
    float d=length(q);
    float wave=d-.31*sqrt(progress);
    float bend=sin(wave*118.)*exp(-abs(wave)*33.)*(1.-progress);
    return q/(d+.002)*bend*smoothstep(.22,.51,seed)*smoothstep(.0,.056,progress);
  }
  vec3 wetReturn(vec3 V,vec3 n,vec2 xy,vec3 geom,float depth,float range,float wet){
    vec3 R=reflect(-V,n);
    float spread=mix(4.05-.83*wet,.27,depth);
    float distanceHint=mix(15.,6.8,abs(dot(uSide,R)));
    vec3 env=textureLod(uWaterSky,R*distanceHint+vP-uWaterOrigin,spread).rgb;
    float trust=uPlanar*(1.-smoothstep(15.,41.,range));
    if(trust>.001){
      float height=dot(vec4(vP,1.),uWaterPlane);
      vec3 tangent=vP-uWaterPlane.xyz*height;
      vec4 p=uWaterVP*vec4(tangent,1.);
      vec2 uv=p.xy*(.5/p.w)+.5;
      uv+=xy*mix(.108,.044,depth);
      float bound=max(abs(uv.x-.5),abs(uv.y-.5));
      float alignment=dot(geom,uWaterPlane.xyz);
      trust*=smoothstep(.9946,.9997,alignment)*(1.-smoothstep(.105,.47,abs(height)));
      trust*=(1.-smoothstep(.451,.494,bound))*step(.001,p.w);
      vec3 photo=textureLod(uRoadMirror,uv,spread).rgb;
      env=mix(env,photo,trust);
    }
    return env;
  }
`
