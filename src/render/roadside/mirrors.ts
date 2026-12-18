import {
  type Camera, Frustum, HalfFloatType, type InstancedMesh, LinearMipmapLinearFilter,
  Matrix4, PerspectiveCamera, Sphere, type Texture, UnsignedByteType, Vector3, Vector4,
  type WebGLRenderer, WebGLRenderTarget,
} from 'three'
import type { LightRig } from '../light'
import type { Quality } from '../quality'
import type { Site } from './survey'

// Solar dome in art/roadside/roadside.py. The aperture and sphere have
// different centres. The seven-degree downward tilt is baked into the mesh.
const radius=1.005, aperture=.416, pitch=.123
const bulge=radius-Math.sqrt(radius*radius-aperture*aperture)
const localAxis=new Vector3(0,-Math.sin(pitch),Math.cos(pitch))
const socket=new Vector3(0,2.811,.314)
const levels={
  low:  {base:128, detail:256,  range:25, nearRate:20, rate:12},
  auto: {base:256, detail:640,  range:37, nearRate:40, rate:24},
  high: {base:384, detail:768,  range:48, nearRate:60, rate:40},
  ultra:{base:512, detail:1024, range:60, nearRate:90, rate:60},
}
type Panel={site:Site; mesh:InstancedMesh; face:Sphere; axis:Vector3; apex:Vector3}
export type ReflectRoadside=(renderer:WebGLRenderer, view:PerspectiveCamera, quality:Quality|false,
  snap:boolean, auxiliary?:(active:boolean)=>void)=>void

/** One live feed for the largest visible convex mirror. The shader samples
 * the reflection direction on the actual curved glass. A virtual camera just
 * behind the cap approximates the reflected rays' common point of origin. */
export class RoadMirrors {
  private readonly panels:Panel[]=[]
  private readonly frustum=new Frustum()
  private readonly vp=new Matrix4()
  private readonly camera=new PerspectiveCamera(115,1,.11,4650)
  private readonly offset=new Vector3()
  private readonly aim=new Vector3()
  private readonly lastAim=new Vector3()
  private readonly car=new Vector3()
  private readonly rival=new Vector3()
  private lastPanel?:Panel
  private lastQuality?:Quality
  private target?:WebGLRenderTarget
  private primary?:PerspectiveCamera
  private capturing=false
  private clock=-Infinity
  private light=-1
  private wet=-1
  private brake=0
  private rivalStrength=0
  private intensity=0
  readonly uniforms={
    uDomeCenter:{value:socket.clone().addScaledVector(localAxis,bulge-radius)},
    uDomeProject:{value:new Matrix4()},
    uDomeMount:{value:new Vector4(0,0,0,0)},
    uDomeImage:{value:null as Texture|null},
  }
  constructor(private readonly rig:LightRig){}
  add(site:Site,mesh:InstancedMesh){
    const axis=localAxis.clone().transformDirection(site.transform)
    const apex=socket.clone().applyMatrix4(site.transform).addScaledVector(axis,bulge)
    const face=new Sphere(apex.clone().addScaledVector(axis,-bulge*.5),aperture+.006)
    this.panels.push({site,mesh,face,axis,apex})
  }

  // The cube, cockpit and wet-road passes must never copy a reflected copy of
  // themselves. Unbind the texture as well as disabling its shader branch.
  bind(view:Camera){
    const active=this.primary===view&&!this.capturing
    this.uniforms.uDomeImage.value=active?this.target!.texture:null
    this.uniforms.uDomeMount.value.w=active?this.intensity:0
  }

  readonly update:ReflectRoadside=(renderer,view,quality,snap,auxiliary)=>{
    if(this.capturing)return
    this.primary=undefined
    if(!quality){this.lastPanel=undefined;return}
    const {range,base,detail,nearRate,rate}=levels[quality]
    view.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse))
    let panel:Panel|undefined, best=0, distance=0, incidence=0
    for(const p of this.panels){
      const d=this.offset.subVectors(view.position,p.apex).length()
      if(d>=range||d<.1||!this.frustum.intersectsSphere(p.face))continue
      const facing=this.offset.dot(p.axis)/d, area=facing/(d*d)
      if(facing<.13||area<=best)continue
      panel=p
      best=area
      distance=d
      incidence=facing
    }
    if(!panel){this.lastPanel=undefined;return}
    const {apex,axis,mesh,site}=panel
    // A photo can frame just the glass. Hysteresis keeps the target stable
    // when a camera bobs around the detail threshold on a rough shoulder.
    const depth=-this.offset.copy(apex).applyMatrix4(view.matrixWorldInverse).z
    const pixels=aperture*view.projectionMatrix.elements[5]*renderer.domElement.height/Math.max(.1,depth)
    const enlarged=this.lastQuality===quality&&this.target?.width===detail
    const width=pixels>base*(enlarged ? .55 : .8) ? detail : base
    this.intensity=Math.min(1,(range-distance)*5/range,(incidence-.13)*5)
    this.aim.subVectors(apex,view.position).normalize().reflect(axis)
    const u=this.rig.uniforms
    const elapsed=u.uClock.value-this.clock
    const light=u.uNight.value*7+u.uSky.value.y+u.uSunlight.value.y
    const moving=this.car.distanceToSquared(u.uCar.value)>.0009||
      (u.uRivalStrength.value>0&&this.rival.distanceToSquared(u.uRival.value)>.0009)
    // The image is indexed by direction, so small camera movements still
    // reproject every frame when the scene in the mirror is stationary.
    const turn=this.lastAim.dot(this.aim)
    const interval=moving||turn<.9998?1/(distance<14?nearRate:rate):.32
    if(!snap&&quality===this.lastQuality&&this.target?.width===width&&panel===this.lastPanel&&elapsed>=0&&
        elapsed+.0001<interval&&Math.abs(light-this.light)<.035&&turn>.996&&
        Math.abs(u.uWet.value-this.wet)<.04&&Math.abs(u.uBrake.value-this.brake)<.4&&
        Math.abs(u.uRivalStrength.value-this.rivalStrength)<.3){
      this.primary=view
      return
    }
    if(!this.target){
      const type=renderer.extensions.has('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType
      this.target=new WebGLRenderTarget(width,width,{
        type,depthBuffer:true,generateMipmaps:true,minFilter:LinearMipmapLinearFilter,
      })
      this.target.texture.name='Roadside convex glass'
    }else if(this.target.width!==width)this.target.setSize(width,width)

    const cam=this.camera
    const focus=.5*radius*incidence
    cam.position.copy(apex).addScaledVector(this.aim,-focus*distance/(focus+distance))
    cam.lookAt(apex)
    // Twice the edge normal angle on each side, plus the angle subtended
    // at the eye by the glass itself and a margin for camera movement.
    cam.fov=Math.min(148,112+Math.atan2(aperture,distance)*360/Math.PI)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const saved=renderer.getRenderTarget(), face=renderer.getActiveCubeFace()
    const mip=renderer.getActiveMipmapLevel(), visible=mesh.visible
    this.capturing=true
    this.bind(cam)
    try{
      auxiliary?.(true)
      // The virtual eye sits inside the housing, behind the reflecting face.
      mesh.visible=false
      renderer.setRenderTarget(this.target)
      renderer.render(this.rig.scene,cam)
    }finally{
      mesh.visible=visible
      renderer.setRenderTarget(saved,face,mip)
      this.capturing=false
      auxiliary?.(false)
    }
    this.uniforms.uDomeProject.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    this.uniforms.uDomeMount.value.set(site.origin.x,site.origin.y,site.origin.z,this.intensity)
    this.primary=view
    this.lastPanel=panel
    this.lastQuality=quality
    this.clock=u.uClock.value
    this.light=light
    this.wet=u.uWet.value
    this.brake=u.uBrake.value
    this.rivalStrength=u.uRivalStrength.value
    this.lastAim.copy(this.aim)
    this.car.copy(u.uCar.value)
    this.rival.copy(u.uRival.value)
  }
}
