import {
  DoubleSide,DynamicDrawUsage,InstancedBufferAttribute,InstancedBufferGeometry,Mesh,PlaneGeometry,
  ShaderMaterial,Vector2,type Vector3,
} from 'three'
import {random,type Station} from '../sim/course'
import {common,type LightRig} from './light'
import {windAt} from './wind'

const capacity=1344
const vertex=/* glsl */ `
  attribute vec4 center;
  attribute vec4 velocity;
  varying vec2 droplet;
  varying vec3 point;
  varying float alpha;
  void main(){
    point=center.xyz;
    vec3 eye=(viewMatrix*vec4(point,1.)).xyz;
    vec3 speed=mat3(viewMatrix)*velocity.xyz;
    vec2 flow=speed.xy-eye.xy*(speed.z/min(-.08,eye.z));
    float m=length(flow);
    vec2 axis=m>.001?flow/m:vec2(0.,1.);
    // A short exposure stretches fast beads without turning them into
    // bright lines. Small distant drops lose energy as they go subpixel.
    float size=max(center.w,.00152*abs(eye.z));
    float lengthwise=size+min(.037,m*.0046);
    vec2 offset=position.y*axis*lengthwise+position.x*vec2(axis.y,-axis.x)*size;
    eye.xy+=offset;
    droplet=position.xy*2.;
    alpha=velocity.w*center.w/size*smoothstep(.48,1.6,-eye.z);
    gl_Position=projectionMatrix*vec4(eye,1.);
  }
`
const fragment=/* glsl */ `
  varying vec2 droplet;
  varying vec3 point;
  varying float alpha;
  void main(){
    float d=dot(droplet,droplet);
    if(d>=1.)discard;
    vec3 v=normalize(cameraPosition-point);
    float sun=sunVisibility(point,vec3(0.,1.,0.));
    float back=pow(max(0.,-dot(v,uSun)),8.);
    vec3 glint=uSky*1.16+uSunlight*sun*(.61+back*2.);
    glint+=localLights(point,vec3(0.,1.,0.),.25)*.74;
    glint+=vec3(.012,.015,.023);
    gl_FragColor=vec4(glint,alpha*(1.-d)*(.9-.26*droplet.y));
  }`

/** Coarse droplets travel ballistically for a fraction of a second. The much
 * lighter airborne fraction is handled by the mist particles in DrivingFx. */
export class WheelSpray {
  private geometry=new InstancedBufferGeometry()
  private readonly pos=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  private readonly flow=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  private readonly floor=new Float32Array(capacity*3)
  private readonly owed=new Float32Array(8)
  private readonly air=new Vector2()
  private readonly rand=random(785771)
  private live=0
  constructor(private rig:LightRig){
    const quad=new PlaneGeometry(1,1),g=this.geometry
    g.setIndex(quad.index)
    g.setAttribute('position',quad.getAttribute('position'))
    g.setAttribute('center',this.pos)
    g.setAttribute('velocity',this.flow)
    g.instanceCount=0
    const mesh=new Mesh(g,new ShaderMaterial({
      uniforms:{...rig.uniforms},vertexShader:vertex,fragmentShader:common+fragment,
      transparent:true,side:DoubleSide,forceSinglePass:true,depthWrite:false,
    }))
    mesh.name='Displaced surface water'
    mesh.frustumCulled=false
    mesh.renderOrder=4
    rig.scene.add(mesh)
  }
  clear(){
    this.live=this.geometry.instanceCount=0
    this.owed.fill(0)
  }
  release(id:number,start:Vector3,station:Station,dt:number,depth:number,
          sine:number,cosine:number,forward:number,side:number){
    if(depth<=.01)return
    const speed=Math.min(36,Math.hypot(forward,side)),sign=id%2?1:-1,rnd=this.rand
    const rate=depth*(61+speed*9.7)
    this.owed[id]+=rate*dt
    while(this.owed[id]>=1){
      const back=--this.owed[id]/rate
      if(this.live>=capacity)continue
      const j=this.live++
      const x=sign*(.014+.061*rnd())-side*back
      const z=-forward*back-(.08+.092*rnd())*Math.sign(forward)
      this.pos.setXYZW(j,start.x+x*cosine+z*sine,start.y+.057*rnd(),start.z+x*sine-z*cosine,
        .0032+.0117*rnd()**2)
      const push=sign*(.56+(.034+.14*rnd())*speed)+side*.27
      const momentum=forward*(.009+rnd()*.31)
      const lift=.33+speed*(.018+.147*rnd()**2)*(.5+.5*depth)
      this.flow.setXYZW(j,cosine*push+sine*momentum,lift,sine*push-cosine*momentum,.42+.48*rnd())
      const a=-station.bank*station.cos-station.grade*station.sin
      const b=-station.bank*station.sin+station.grade*station.cos
      this.floor[j*3]=a
      this.floor[j*3+1]=b
      this.floor[j*3+2]=station.y+a*station.x+b*station.z
    }
  }
  advance(dt:number){
    if(!this.live||dt<=0)return
    const v=this.flow.array,p=this.pos.array,f=this.floor,u=this.rig.uniforms
    const air=windAt(u.uCar.value.x,u.uCar.value.z,u.uClock.value,u.uRain.value,this.air)
    const drag=Math.exp(-1.54*dt)
    let n=0
    for(let i=0;i<this.live;i++){
      const m=i*4,j=i*3,x=p[m]+dt*v[m],y=p[m+1]+dt*(v[m+1]-4.905*dt),z=p[m+2]+dt*v[m+2]
      if(y+f[j]*x+f[j+1]*z<=f[j+2]+.006)continue
      this.pos.setXYZW(n,x,y,z,p[m+3])
      this.flow.setXYZW(n,drag*v[m]+(1-drag)*air.x,v[m+1]-9.81*dt,drag*v[m+2]+(1-drag)*air.y,v[m+3])
      if(n!==i){f[n*3]=f[j];f[n*3+1]=f[j+1];f[n*3+2]=f[j+2]}
      n++
    }
    this.live=this.geometry.instanceCount=n
    for(const a of [this.pos,this.flow]){
      a.clearUpdateRanges()
      if(n)a.addUpdateRange(0,n*4)
      a.needsUpdate=true
    }
  }
}
