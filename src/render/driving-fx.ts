import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage,
  InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry,
  ShaderMaterial, Vector2, Vector3, RepeatWrapping,
} from 'three'
import {Course, clamp, pointAt, random, smooth, mix} from '../sim/course'
import type {Vehicle} from '../sim/types'
import {readVehicleTelemetry} from '../sim/vehicle'
import {painted, vec} from './geometry'
import {noise} from './ground'
import type {LightRig} from './light'
import {common} from './light'
import {Afterfire} from './afterfire'
import {windAt} from './wind'
import {exposed} from './weather'
import {WetTreads} from './wet-treads'
import {deposition} from './puddles'
import {WheelSpray} from './wheelspray'
import type {ModelId} from './car/model'

// A tread strip is made of independent trapezoids. Breaking the stream does
// not connect two patches of rubber on opposite sides of a switchback.
const CAP=6600
class Rubber {
  private cursor=0
  private last:[Vector3,Vector3]|undefined
  private width=vec()
  private strength=0
  readonly geometry=new BufferGeometry()
  readonly position=new BufferAttribute(new Float32Array(CAP*12),3).setUsage(DynamicDrawUsage)
  readonly weights=new BufferAttribute(new Float32Array(CAP*8),2).setUsage(DynamicDrawUsage)
  constructor(rig:LightRig){
    const order=new Uint16Array(CAP*6)
    for(let i=0;i<CAP;i++) {
      const j=i*4
      order.set([j,j+1,j+2,j+2,j+3,j],i*6)
    }
    const g=this.geometry
    g.setAttribute('position',this.position)
    g.setAttribute('rubber',this.weights)
    g.setIndex(new BufferAttribute(order,1))
    g.setDrawRange(0,0)
    const material=new ShaderMaterial({
      side:DoubleSide,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1.25,polygonOffsetUnits:-1,
      vertexShader:`attribute vec2 rubber;
        varying vec2 v;
        varying vec3 p;
        void main(){
          p=position;
          v=rubber;
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      uniforms:{...rig.uniforms},
      fragmentShader:common+`
        varying vec2 v;
        varying vec3 p;
        void main(){
          float grain=hash21(floor(p.xz*120.));
          float d=abs(v.x);
          float grooves=smoothstep(.037,.16,abs(d-.46));
          float fade=1.-smoothstep(45.,89.,length(p-cameraPosition));
          float alpha=(.69+grain*.21+.1*grooves)*v.y*(1.-smoothstep(.64,.995,d))*fade;
          gl_FragColor=vec4(vec3(.005,.004,.0045)*mix(1.,.27,uNight),alpha);
        }`,
    })
    const mesh=new Mesh(g,material)
    mesh.renderOrder=1
    mesh.frustumCulled=false
    rig.scene.add(mesh)
  }
  add(a:Vector3,b:Vector3,power:number) {
    if(power<.024){
      this.last=undefined
      return
    }
    const width=b.clone().sub(a).normalize().multiplyScalar(.123)
    if(this.last){
      const dist=a.distanceToSquared(this.last[0])
      if(dist<.04)return
      if(dist<5){
        for(let i=0;i<2;i++){
          const j=this.cursor*4,p=this.last[i],q=i?b:a
          this.bar(j,p,this.width,this.strength)
          this.bar(j+2,q,width,-power)
          this.cursor=(this.cursor+1)%CAP
          this.geometry.setDrawRange(0,Math.min(CAP*6,this.geometry.drawRange.count+6))
        }
        this.position.needsUpdate=this.weights.needsUpdate=true
      }
    }
    this.last=[a.clone(),b.clone()]
    this.width.copy(width)
    this.strength=power
  }
  private bar(j:number,p:Vector3,w:Vector3,alpha:number){
    const sign=Math.sign(alpha)
    for(const i of [0,1]){
      const s=sign*(1-i*2)
      this.position.setXYZ(i+j,p.x+w.x*s,p.y+w.y*s,p.z+w.z*s)
      this.weights.setXY(i+j,s,Math.abs(alpha))
    }
  }
  cut(){this.last=undefined}
  clear(){
    this.cursor=0
    this.cut()
    this.geometry.setDrawRange(0,0)
  }
}

type Puff={
  p:Vector3;v:Vector3;age:number;ttl:number;size:number;opacity:number;
  rotation:number;omega:number;kind:number;seed:number
  floorX:number;floorZ:number;floorH:number;rival:boolean
}
const maxSmoke=320
function smokeMap(){
  const t=painted(256,256,g=>{
    const f=g.createImageData(256,256)
    // Different octaves sampled on a seamless domain let the smoke evolve as it expands.
    for(let j=0;j<256;j++)for(let i=0;i<256;i++){
      const u=i/256,v=j/256
      let a=0
      for(let k=6;k<=96;k*=2){
        const x=u*k,y=v*k
        a+=Math.pow(6/k,.85)*mix(
          mix(noise(x,y),noise(x-k,y),u),mix(noise(x,y-k),noise(x-k,y-k),u),v)
      }
      const n=(j*256+i)*4
      f.data[n]=f.data[n+1]=f.data[n+2]=128+a*107
      f.data[n+3]=255
    }
    g.putImageData(f,0,0)
  },false)
  t.wrapS=t.wrapT=RepeatWrapping
  return t
}
const particleVertex=/* glsl */ `
  attribute vec4 posSize;
  attribute vec4 params;
  attribute vec3 ground;
  varying vec2 vQuad;
  varying vec3 p;
  varying vec4 stats;
  varying float fade;
  varying float height;
  void main(){
    vQuad=position.xy*2.;
    vec4 v=viewMatrix*vec4(posSize.xyz,1.);
    float a=params.y;
    vec2 offsets=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;
    if(params.z>.5&&params.z<1.5) offsets*=vec2(1.,.76);
    v.xy+=offsets*posSize.w;
    // Signed distance at the billboard corner, in the local road frame.
    // Fade the lower edge before it intersects a banked or sloping road.
    vec3 n=vec3(ground.x,1.,ground.y);
    height=dot(n,posSize.xyz)-ground.z+dot((mat3(viewMatrix)*n).xy,offsets*posSize.w);
    stats=params;
    p=posSize.xyz;
    fade=smoothstep(.14,1.28,-v.z);
    gl_Position=projectionMatrix*v;
  }`
const particleFragment=/* glsl */ `
  uniform sampler2D puff;
  varying vec2 vQuad;
  varying vec3 p;
  varying vec4 stats;
  varying float fade;
  varying float height;
  void main(){
    vec2 uv=vQuad;
    float r2=dot(uv,uv);
    if(r2>1.)discard;
    if(stats.z>1.5&&stats.z<2.5) {
      float a=exp(-3.8*r2);
      gl_FragColor=vec4(6.,1.9,.25,stats.x*a*fade);
      return;
    }
    vec2 offs=vec2(stats.w,stats.w*.79);
    float density=texture2D(puff,offs+uv*.31+vec2(.083,-.041)*uClock).r;
    float curl=texture2D(puff,offs-.23+uv*.64-vec2(-.037,.092)*uClock).r;
    float a=(1.-smoothstep(.01,1.,r2+.69*(.53-density)))*(.38+.64*curl);
    a*=smoothstep(.003,stats.z>3.5?.075:.132,height);
    if(a<.005)discard;
    vec3 kd=stats.z>3.5?vec3(.85,.87,.89):stats.z>2.5?vec3(.68,.766,.846):stats.z>.5?vec3(.34,.218,.119):vec3(.79,.823,.83);
    vec3 v=normalize(p-cameraPosition);
    vec3 key=uSunlight*(.24+.5*pow(max(0.,dot(uSun,v)),8.))*sunVisibility(p,uSun);
    vec3 rgb=kd*(uSky*.92+key+localLights(p,vec3(0.,1.,0.),0.)*.39);
    if(stats.z>2.5){
      // Rear running lamps can be seen through the backlit water mist.
      vec3 q=carSpace(p),r=opponentSpace(p);
      float red=(.04+.16*uBrake)*exp(-1.6*abs(q.z+2.3)-2.3*abs(abs(q.x)-.61));
      red+=uRivalStrength*(.04+.16*uRivalBrake)*exp(-1.6*abs(r.z+2.3)-2.3*abs(abs(r.x)-.61));
      rgb+=vec3(1.,.034,.005)*red*(.22+.78*uNight);
    }
    gl_FragColor=vec4(atmos(rgb,p),a*stats.x*fade);
  }`

export class DrivingFx {
  readonly afterfire:Afterfire
  readonly treads=new WetTreads()
  private readonly beads:WheelSpray
  windshieldMist=0
  private readonly mist=[0,0]
  private readonly condensation=[0,0]
  private readonly wind=new Vector2()
  private readonly rng=random(84142)
  private readonly rubber:Rubber
  private readonly particles:Puff[]=[]
  private readonly cloud=new InstancedBufferGeometry()
  private readonly centers=new InstancedBufferAttribute(new Float32Array(4*maxSmoke),4).setUsage(DynamicDrawUsage)
  private readonly params=new InstancedBufferAttribute(new Float32Array(4*maxSmoke),4).setUsage(DynamicDrawUsage)
  private readonly ground=new InstancedBufferAttribute(new Float32Array(3*maxSmoke),3).setUsage(DynamicDrawUsage)
  private readonly a=vec()
  private readonly b=vec()
  private amount=0
  private hit=0
  constructor(readonly rig:LightRig,readonly track:Course) {
    this.afterfire=new Afterfire(rig.scene)
    this.beads=new WheelSpray(rig)
    const g=this.cloud
    const plane=new PlaneGeometry(1,1)
    g.setIndex(plane.index)
    g.setAttribute('position',plane.attributes.position)
    g.setAttribute('posSize',this.centers)
    g.setAttribute('params',this.params)
    g.setAttribute('ground',this.ground)
    g.instanceCount=0
    const mat=new ShaderMaterial({
      uniforms:{...rig.uniforms,puff:{value:smokeMap()}},
      vertexShader:particleVertex,fragmentShader:common+particleFragment,
      transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    })
    const mesh=new Mesh(g,mat)
    mesh.frustumCulled=false
    mesh.renderOrder=4
    rig.scene.add(mesh)
    this.rubber=new Rubber(rig)
  }
  clear(keepMarks=false){
    this.afterfire.clear()
    this.treads.clear()
    this.beads.clear()
    this.windshieldMist=0
    this.mist.fill(0)
    this.condensation.fill(0)
    if(keepMarks)this.rubber.cut()
    else this.rubber.clear()
    this.amount=this.hit=this.cloud.instanceCount=this.particles.length=0
  }
  private emit(p:Vector3,v:Vector3,kind:number,density:number,s:number,rival=false) {
    const rand=this.rng
    const q=this.track.sample(s)
    const floorX=-q.bank*q.cos-q.grade*q.sin,floorZ=-q.bank*q.sin+q.grade*q.cos
    const floorH=q.y+floorX*q.x+floorZ*q.z
    if(this.particles.length>=maxSmoke)this.particles.shift()
    this.particles.push({
      p:p.clone(),v,age:0,seed:rand(),kind,rotation:rand()*6.28,omega:rand()*1.8-.9,floorX,floorZ,floorH,rival,
      ttl:kind===2?.15+rand()*.27:kind===3?.27+rand()*.39:kind===4?.72+rand()*.72:1.18+rand()*1.92,
      size:kind===2?.032+rand()*.064:kind===3?.55+rand()*.95:kind===4?.39+rand()*.53:1.17+rand()*2.,opacity:density,
    })
  }
  // Called at the physics rate to leave steady marks even when rendering at 30 Hz.
  sample(car:Vehicle,dt:number,wheelSpin=readVehicleTelemetry(car).wheelSpin) {
    const speed=Math.hypot(car.forward,car.side)
    const s=car.s,k=car.lateral
    const off=smooth(3.14,3.52,Math.abs(k))*smooth(1.8,9,speed)
    const slide=smooth(.088,.50,Math.abs(car.slip))*smooth(6,16,speed)
    // A rolling wheel slips slightly whenever it transmits torque. Only a
    // large mismatch between the tread and the road heats it enough to smoke.
    const burnout=smooth(2.75,14.5,Math.abs(wheelSpin))
    const scrub=Math.max(slide,burnout,smooth(.36,.96,car.skid)*.88)
    const u=this.rig.uniforms
    const water=exposed(s)*u.uWet.value
    const power=Math.max(scrub,off*.52)
    if(power>.02||car.impact>.03){
      const rand=this.rng
      const p=this.track.sample(s)
      const yaw=car.yaw,si=Math.sin(yaw),co=Math.cos(yaw)
      const at=(v:Vector3,x:number,z:number)=>{
        const ds=(-co*z-si*x)/(1-k*p.curvature)
        const q=this.track.sample(s+ds)
        const pos=pointAt(q,k+x*co-z*si-.5*p.curvature*ds*ds,.007)
        v.set(pos.x,pos.y,pos.z)
      }
      at(this.a,-.815,1.291)
      at(this.b,.815,1.291)
      this.rubber.add(this.a,this.b,.68*scrub*(1-.86*water))
      this.amount+=power*dt*(17+speed*1.46)
      while(this.amount>=1){
        this.amount--
        const forward=car.forward*(.04+rand()*.09)
        const angle=p.heading+yaw
        for(const point of [this.a,this.b]){
          const v=vec(Math.sin(angle)*forward+rand()*1.6-.7,.45+rand()*.88,-Math.cos(angle)*forward+rand()*1.5-.75)
          const start=point.clone().add(vec(rand()*.2-.1,.135,rand()*.2-.1))
          this.emit(start,v,off>.45&&rand()<off?1:0,(.046+.416*power)*(1.-.96*water),s)
        }
      }
      if(car.impact-this.hit>.12 || (car.impact>.08&&rand()<dt*13&&speed>8)){
        const sign=Math.sign(k)
        const point=pointAt(p,sign*4.29,.32)
        const start=vec(point.x,point.y,point.z)
        for(let i=0;i<2+car.impact*19;i++){
          const u=-sign*(.75+rand()*3.7),v=rand()*(4+speed*.44)
          this.emit(start,vec(u*p.cos+v*p.sin,rand()*3.3-.36,u*p.sin-v*p.cos),2,.97,s)
        }
      }
    } else this.rubber.cut()
    this.hit=car.impact
  }
  environment(player:Vehicle,other:Vehicle|undefined,dt:number,model:ModelId) {
    const u=this.rig.uniforms
    this.treads.update(this.track,player,other,dt,u.uWet.value,u.uRain.value)
    if(dt<=0)return
    this.plume(player,dt,0,model,1)
    if(other&&Math.abs(player.s-other.s)<65&&u.uRivalStrength.value>.01){
      this.plume(other,dt,1,model==='kaido'?'tsuru':'kaido',u.uRivalStrength.value)
    }else this.mist[1]=this.condensation[1]=0
  }
  private plume(c:Vehicle,dt:number,index:number,id:ModelId,visible:number){
    const u=this.rig.uniforms,speed=Math.hypot(c.forward,c.side)
    const outside=exposed(c.s),wet=u.uWet.value*outside
    const spray=smooth(4,26,speed)*wet*wet
    const base=4*index,depth=this.treads.water
    const speedWeight=smooth(2,21,speed)*visible
    const splash=Math.max(depth[base],depth[base+1],depth[base+2],depth[base+3])*speedWeight
    // Cool, saturated air condenses the exhaust for a short distance.
    const cold=Math.max(u.uFog.value,u.uNight.value*.39,u.uRain.value*.5)
    const vapour=cold*(1-smooth(2,12,speed))*(c.rpm>0?1:0)
    if(spray<.01&&vapour<.01&&splash<.01)return
    const p=this.track.sample(c.s),a=p.heading+c.yaw,si=Math.sin(a),co=Math.cos(a)
    const sa=Math.sin(c.yaw),ca=Math.cos(c.yaw),rnd=this.rng
    const at=(x:number,z:number,h:number,lag:number)=>{
      // Position successive releases between frames, even on a 30 Hz display.
      const localX=x-c.side*lag,localZ=z+c.forward*lag
      const ds=(-ca*localZ-sa*localX)/(1-c.lateral*p.curvature)
      const q=pointAt(this.track.sample(c.s+ds),c.lateral+localX*ca-localZ*sa-.5*p.curvature*ds*ds,h)
      return this.a.set(q.x,q.y,q.z)
    }
    if(splash>.01)for(let i=0;i<4;i++){
      const water=speedWeight*depth[base+i]
      if(water<.01)continue
      const start=at((i%2?1:-1)*(i<2?.881:.906),i<2?-1.294:1.291,.071,0)
      this.beads.release(base+i,start,p,dt,water,si,co,c.forward,c.side)
    }
    const rate=(14+speed*1.36)*Math.sqrt(spray+.25*splash)
    this.mist[index]+=dt*rate
    while(this.mist[index]>=1){
      const lag=--this.mist[index]/rate
      for(let sign=-1;sign<=1;sign+=2){
        const origin=at(sign*(.813+rnd()*.092),1.291,.108+rnd()*.071,lag)
        const burst=depth[base+(sign===1?3:2)]*speedWeight
        const radius=sign*(.61+rnd()*.88+.69*burst)+c.side*.14
        const drag=c.forward*(.045+rnd()*.107)
        const up=(.21+1.04*rnd())*(.6+.53*spray)+.75*burst
        this.emit(origin,vec(si*drag+co*radius,up,-co*drag+si*radius),3,visible*(.037+.103*spray+.123*burst),c.s,!!index)
      }
    }
    if(vapour<.01)return
    this.condensation[index]+=dt*25
    while(this.condensation[index]>=1){
      this.condensation[index]--
      const pair=id==='kaido'
      const start=pair?at(rnd()<.5?-.512:-.392,2.33,.184,0):at(-.496,2.245,.195,0)
      const discharge=1.15+.6*rnd()+.00023*c.rpm-.21*c.forward
      const drift=.35*(rnd()-.5)
      this.emit(start,vec(-si*discharge+co*drift,.18+rnd()*.17,co*discharge+si*drift),4,
        visible*vapour*(.079+.036*rnd()),c.s)
    }
  }
  animate(dt:number) {
    let n=0
    const u=this.rig.uniforms
    this.beads.advance(dt)
    let caught=0
    for(const a of this.particles){
      a.age+=dt
      if(a.age>=a.ttl)continue
      const t=a.age/a.ttl
      this.particles[n]=a
      a.p.addScaledVector(a.v,dt)
      if(a.kind===2)a.v.y-=dt*11
      else {
        const breeze=windAt(a.p.x,a.p.z,u.uClock.value,u.uRain.value,this.wind)
        const drag=1-Math.exp(-dt*(a.kind===4?2.22:1.14))
        a.v.multiplyScalar(1-drag)
        a.v.y+=(a.kind===4?.71:a.kind===3?.06:.43)*dt
        a.v.x+=breeze.x*drag*u.uOutside.value
        a.v.z+=breeze.y*drag*u.uOutside.value
      }
      const size=a.kind===2?a.size:a.kind===4?.094+a.size*t**.72*1.62:.32+a.size*Math.sqrt(t)*1.61
      if(a.rival&&a.kind===3){
        const offset=this.b.subVectors(a.p,u.uCar.value)
        const ahead=offset.dot(u.uDir.value)-.48
        if(Math.abs(ahead)<.93){
          const across=offset.dot(u.uSide.value)
          const h=a.p.y-(-a.floorX*a.p.x-a.floorZ*a.p.z+a.floorH)
          caught+=deposition(ahead,across,h,size)*a.opacity*(1-t)
        }
      }
      this.centers.setXYZW(n,a.p.x,a.p.y,a.p.z,size)
      this.ground.setXYZ(n,a.floorX,a.floorZ,a.floorH)
      this.params.setXYZW(n,a.opacity*(1-t)**1.53,a.rotation+a.omega*a.age,a.kind,a.seed)
      n++
    }
    this.particles.length=this.cloud.instanceCount=n
    const incoming=clamp(caught*2.7)*smooth(4,19,u.uCarFlow.value.length())*u.uOutside.value
    this.windshieldMist+=(incoming-this.windshieldMist)*(1-Math.exp(-dt*(incoming>this.windshieldMist?12:3.15)))
    if(n>0)this.centers.needsUpdate=this.params.needsUpdate=this.ground.needsUpdate=true
  }
}
