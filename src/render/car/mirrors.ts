import {
  DoubleSide, Frustum, HalfFloatType, Material, Matrix4, Mesh, PerspectiveCamera,
  ShaderMaterial, Sphere, UnsignedByteType, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import {vec} from '../geometry'
import type {LightRig} from '../light'
import type {Quality} from '../quality'
import type {CarView} from './model'

const vertex=/* glsl */ `
  varying vec3 pane;
  void main(){
    pane=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const fragment=/* glsl */ `
  uniform sampler2D rear;
  uniform float coupe;
  varying vec3 pane;
  void main(){
    bool door=abs(pane.x)>.31;
    vec2 q;
    if(door){
      float x=abs(pane.x)-mix(.9516,.9686,coupe);
      float y=pane.y-mix(.886,.91,coupe)-x*mix(.064,-.043,coupe);
      q=vec2(sign(pane.x)*x/mix(.227,.211,coupe),y/.111);
    }else{
      vec2 anchor=mix(vec2(.001,1.119),vec2(.002,1.149),coupe);
      q=(pane.xy-anchor)/mix(vec2(.234,.062),vec2(.226,.054),coupe);
    }
    float radial=dot(q,q);
    // The door glass is convex and mildly blue, with a wider field of view.
    if(door)q*=.845+.48*radial;
    vec2 uv=clamp(vec2(.5-q.x,.5+q.y),.005,.995);
    uv.y*=.5;
    if(door)uv.x=.5*uv.x+(pane.x<0.?0.:.5);
    else uv.y+=.5;
    vec3 image=texture2D(rear,uv).rgb;
    vec3 tint=door?vec3(.71,.794,.88):vec3(.83,.844,.86);
    vec3 result=image*tint*(1.-.35*radial);
    if(!door){
      // Faint heater traces on the rear window.
      float wire=1.-smoothstep(.0,.115,abs(fract(q.y*6.31)-.5));
      result*=1.-.085*wire;
    }
    gl_FragColor=vec4(result+vec3(.002,.003,.004),1.);
  }`

/** Three cameras in one target. Render only the panes actually visible from
 * the driver's head. The player is hidden for these passes. The rival stays
 * in view, including lights, brake state, tyre orientation and body roll. */
export class Mirrors {
  private readonly atlas:WebGLRenderTarget
  private readonly camera=new PerspectiveCamera(14,4,.1,4650)
  private readonly glass:ShaderMaterial
  private readonly frustum=new Frustum()
  private readonly vp=new Matrix4()
  private readonly pane=new Sphere()
  private readonly aim=vec()
  private readonly lenses=new Map<Mesh,Material|Material[]>()
  private active?:CarView
  private captures=0
  private lastMask=0
  constructor(private renderer:WebGLRenderer){
    const type=renderer.extensions.has('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType
    this.atlas=new WebGLRenderTarget(1,1,{type,depthBuffer:true})
    this.atlas.scissorTest=true
    this.glass=new ShaderMaterial({
      vertexShader:vertex,fragmentShader:fragment,side:DoubleSide,
      uniforms:{rear:{value:this.atlas.texture},coupe:{value:0}},
    })
  }
  release(){
    if(!this.active)return
    for(const [m,material] of this.lenses)m.material=material
    this.lenses.clear()
    this.active=undefined
    this.lastMask=0
  }
  render(view:PerspectiveCamera,player:CarView,rig:LightRig,quality:Quality,force:boolean){
    if(this.active!==player){
      this.release()
      this.active=player
      player.root.traverse(o=>{
        if(o instanceof Mesh&&o.material===player.mats.get('Mirror')){
          this.lenses.set(o,o.material)
          o.material=this.glass
        }
      })
      this.glass.uniforms.coupe.value=player.model==='kaido'?1:0
      force=true
    }
    const cam=this.camera,map=this.atlas,r=this.renderer
    const size={low:384,auto:640,high:960,ultra:1280}[quality]
    if(map.width!==size){map.setSize(size,size/2);force=true}
    const car=player.root
    const saved=r.getRenderTarget()
    player.shell.updateWorldMatrix(true,false)
    view.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse))
    const center=this.pane.center
    let mask=0
    for(const side of [-1,0,1]){
      if(side===0)center.set(0,player.model==='kaido'?1.149:1.119,player.model==='kaido'?-.155:-.219)
      else center.set(side*.957,.9,-.489)
      center.applyMatrix4(player.shell.matrixWorld)
      this.pane.radius=.132
      if(this.frustum.intersectsSphere(this.pane))mask|=1<<(side+1)
    }
    if(!force&&mask===this.lastMask&&quality==='low'&&this.captures++%2)return
    this.lastMask=mask
    car.visible=false
    for(let i=0;i<3;i++){
      if(!(mask&(1<<i)))continue
      const side=i-1
      const w=side?size/2:size,h=size/4
      map.viewport.set(i===2?w:0,side?0:h,w,h)
      map.scissor.copy(map.viewport)
      cam.aspect=w/h
      cam.fov=side?25:13
      cam.position.set(side*.971,side?.898:1.149,side?-.42:.38).applyMatrix4(player.shell.matrixWorld)
      this.aim.copy(cam.position).addScaledVector(player.forward,-1)
        .addScaledVector(player.side,.275*side).addScaledVector(player.normal,side?-.097:-.051)
      cam.up.copy(player.normal)
      cam.lookAt(this.aim)
      cam.updateProjectionMatrix()
      r.setRenderTarget(map)
      r.render(rig.scene,cam)
    }
    car.visible=true
    r.setRenderTarget(saved)
  }
}
