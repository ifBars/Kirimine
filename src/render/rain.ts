import {
  DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PerspectiveCamera,
  PlaneGeometry, ShaderMaterial, Vector3, Vector4,
} from 'three'
import {random,type Station} from '../sim/course'
import {common,type LightRig} from './light'
import type {Quality} from './quality'
import {galleryHi,galleryLo} from './weather'

const layer=6
const capacity={low:4400,auto:10300,high:16700,ultra:24600}
const vertex=/* glsl */ `
  attribute vec4 seed;
  uniform float uClock;
  uniform vec3 uCameraVelocity;
  uniform vec4 uSurvey;
  varying vec3 point;
  varying vec3 intensity;
  void main(){
    // Periodic in world space so individual drops continue down the same
    // path when the player brakes, steers, or looks out of a side window.
    vec3 period=vec3(46.,17.,46.);
    float size=seed.w;
    vec3 velocity=vec3(-1.38,-7.3-3.2*size,.59);
    vec3 base=seed.xyz*period+velocity*uClock;
    base.x+=.84*sin(uClock*.45+seed.y*8.);
    vec3 centre=cameraPosition+mod(base-cameraPosition+.5*period,period)-.5*period;
    float range=distance(centre,cameraPosition);
    float alpha=(1.-smoothstep(14.,22.5,range))*smoothstep(.49,1.94,range);
    // Project drops to the straight gallery, including both portals.
    float s=uSurvey.w+dot(centre.xz-uSurvey.xy,vec2(sin(uSurvey.z),-cos(uSurvey.z)));
    float outside=smoothstep(-.19,.85,max(${galleryLo}.0-s,s-${galleryHi}.0));
    alpha*=mix(1.,outside,1.-smoothstep(4.36,5.53,centre.y-cameraPosition.y));
    vec3 streak=velocity-uCameraVelocity;
    float exposure=.006+.011*size;
    vec3 p=centre+streak*(position.y*exposure);
    vec3 right=cross(centre-cameraPosition,streak);
    p+=right*inversesqrt(max(.0001,dot(right,right)))*position.x*mix(.0035,.014,size)*(.89+.048*range);
    point=p;
    intensity=vec3(position.xy*2.,alpha*(.095+.24*size));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`
const fragment=/* glsl */ `
  varying vec3 point;
  varying vec3 intensity;
  void main(){
    float alpha=intensity.z*max(.0,1.-dot(intensity.xy,intensity.xy));
    if(alpha<.003)discard;
    vec3 loc=carSpace(point);
    if(abs(loc.x)<.94&&abs(loc.z)<2.19&&loc.y<1.32)discard;
    float beam=headlights(loc,uLampPose);
    if(beam>.01)beam*=beamVisibility(point,vec3(0.,1.,0.));
    vec3 lum=uSky*1.23+vec3(.066,.081,.095)+vec3(1.,.953,.82)*min(2.5,beam*.78);
    if(uNight>.5){
      for(int i=0;i<4;i++) {
        vec3 d=uLamps[i]-point;
        lum+=vec3(1.,.53,.23)*max(0.,d.y)*3.1/(1.+dot(d,d));
      }
      lum+=rearLamp(loc,uBrake);
    }
    gl_FragColor=vec4(lum,alpha*uRain);
  }`

export class Rain {
  private readonly streaks:Mesh<InstancedBufferGeometry,ShaderMaterial>
  private readonly anchor=new Vector3()
  private readonly motion=new Vector3()
  private readonly velocity=new Vector3()
  private readonly survey=new Vector4()
  constructor(private readonly light:LightRig,cam:PerspectiveCamera){
    const g=new InstancedBufferGeometry()
    const plane=new PlaneGeometry(1,1)
    g.setIndex(plane.index)
    g.setAttribute('position',plane.attributes.position)
    const rand=random(6397)
    const seeds=Float32Array.from({length:4*capacity.ultra},()=>rand())
    g.setAttribute('seed',new InstancedBufferAttribute(seeds,4))
    const material=new ShaderMaterial({
      uniforms:{...light.uniforms,uCameraVelocity:{value:this.velocity},uSurvey:{value:this.survey}},
      vertexShader:vertex,fragmentShader:common+fragment,transparent:true,depthWrite:false,
      side:DoubleSide,forceSinglePass:true,
    })
    const mesh=this.streaks=new Mesh(g,material)
    mesh.name='Roadside rain'
    mesh.frustumCulled=false
    mesh.renderOrder=6
    mesh.visible=false
    // Streaks measure motion relative to the camera exposure and don't
    // belong on top of cubemaps, puddle captures or mirror images.
    mesh.layers.set(layer)
    cam.layers.enable(layer)
    light.scene.add(mesh)
  }
  animate(camera:Vector3,p:Station,dt:number,tier:Quality,cut:boolean){
    this.streaks.visible=this.light.uniforms.uRain.value>0
    this.streaks.geometry.instanceCount=capacity[tier]
    if(cut||this.anchor.distanceToSquared(camera)>36)this.velocity.set(0,0,0)
    else if(dt>0)this.velocity.lerp(this.motion.subVectors(camera,this.anchor).multiplyScalar(1/dt).clampLength(0,54),1-Math.exp(-dt*12))
    this.anchor.copy(camera)
    this.survey.set(p.x,p.z,p.heading,p.s)
  }
}
