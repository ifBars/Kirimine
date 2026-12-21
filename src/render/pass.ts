import {Group, PerspectiveCamera, Scene, Vector3, WebGLRenderer} from 'three'
import {CarView, loadCar, type ModelId, type Pose} from './car/model'
import {DrivingFx} from './driving-fx'
import {loadDriver} from './car/driver'
import {loadWheels} from './car/wheels'
import {loadAero} from './car/aero'
import {buildBirds} from './birds'
import type {Setup} from '../garage'
import {Mirrors} from './car/mirrors'
import {Ground,excluded} from './ground'
import {exposed,projectedLight,type Weather} from './weather'
import {constrainOrbit} from './camera'
import {TrackingCamera} from './tracking'
import {Chase,framing,speedPerspective} from './chase'
import {HeadMotion} from './ride'
import type {VehicleTelemetry} from '../sim/vehicle'
import {buildRoadside} from './roadside'
import {loadLandmarks} from './landmarks'
import {buildDelivery} from './delivery'
import {buildGallery} from './gallery'
import {buildDrainage} from './drainage'
import {buildPortal,portalHeight} from './portal'
import {Clearance} from './clearance'
import {Road} from './road'
import {Water} from './water'
import {Rain} from './rain'
import {Autumn} from './leaves'
import {addSky} from './sky'
import {solarTransmittance} from './clouds'
import {LightRig,loadSurfaces,type Surfaces} from './light'
import {lampPose} from './lamps'
import {Lens} from './lens'
import {RoadProbe} from './probe'
import {ranges,setRangeDetail} from './ridges'
import {makeRails} from './guard'
import {Woodland, botanyMap} from './trees'
import {Understory} from './understory'
import {buildSusuki} from './susuki'
import {Course, clamp, pointAt} from '../sim/course'
import {imageSize,presets,shadowSizes,qualityLevels,type Graphics,type Quality} from './quality'
import type {Vehicle} from '../sim/types'
import {vec} from './geometry'
import type {SpeedUnit} from '../sim/speed'

export type View='chase'|'wide'|'hood'|'driver'|'nose'
export type {Quality} from './quality'
export class Pass {
  speedUnit:SpeedUnit='mph'
  framing=framing()
  // The phone profiler can restore the original Mobile draws for one segment.
  fullFoliage=false
  readonly scene=new Scene()
  readonly renderer:WebGLRenderer
  readonly light:LightRig
  readonly lens:Lens
  private readonly mirrors:Mirrors
  private roadMirrors!:Awaited<ReturnType<typeof buildRoadside>>
  private recapture=true
  readonly sky
  readonly ranges
  readonly camera=new PerspectiveCamera(53,16/9,.072,4700)
  readonly ground:Ground
  readonly pointers={yaw:0,pitch:0}
  private sites:Group[]=[]
  private cars={} as Record<ModelId,CarView>
  private ghosts={} as Record<ModelId,CarView>
  private model:ModelId='kaido'
  private opponent?:CarView
  private secondProbe?:RoadProbe
  readonly orbit={theta:-.86,phi:.19,range:6.6,fov:36}
  readonly fx:DrivingFx
  road!:Road
  water!:Water
  readonly rain:Rain
  autumn!:Autumn
  private birds!:ReturnType<typeof buildBirds>
  private driven?:Vehicle
  private pursuing?:Vehicle
  private station=0
  trees!:Woodland
  understory!:Understory
  private silverGrass!:ReturnType<typeof buildSusuki>
  rails!:(eye:Vector3)=>void
  gallery!:(eye:Vector3)=>void
  drainage!:(eye:Vector3)=>void
  portal!:(eye:Vector3)=>void
  surfaces!:Surfaces
  player!:CarView
  private preset:Quality='auto'
  private profile:Graphics=presets.auto
  get quality(){return this.preset}
  invalidateReflections(){
    this.light.probe.invalidate()
    this.secondProbe?.invalidate()
    this.recapture=true
  }
  set quality(v:Quality){this.configure(v,presets[v])}
  configure(preset:Quality,graphics:Graphics,fullSurfaces=false){
    // Desktop Performance also uses low lighting and relief.
    const compact=!fullSurfaces&&!graphics.distantDetail&&!graphics.shadows&&
      graphics.light==='low'&&graphics.relief==='low'
    if(this.light.setCompactSurfaces(compact)&&this.ready){
      const previous=this.renderer.getRenderTarget()
      this.renderer.setRenderTarget(this.lens.main)
      try{this.renderer.compile(this.scene,this.camera)}
      finally{this.renderer.setRenderTarget(previous)}
    }
    if(this.profile.shadows!==graphics.shadows)this.light.invalidate()
    this.light.uniforms.uCastShadows.value=graphics.shadows
    if(!graphics.liveMirrors)this.mirrors.release()
    if(!graphics.particles&&this.ready){
      this.fx.clear()
      this.autumn.disable()
    }
    setRangeDetail(this.ranges,graphics.distantDetail)
    this.preset=preset
    this.profile={...graphics}
    this.light.uniforms.uRelief.value=qualityLevels.indexOf(graphics.relief)
    this.light.uniforms.uCloudTier.value=qualityLevels.indexOf(graphics.clouds)
    this.invalidateReflections()
    this.resize()
  }
  ready=false
  private look=vec()
  private chase=new Chase()
  private head=new HeadMotion()
  private lensSpeed=0
  private center=vec()
  private lastMode=''
  private lastCut=-1
  private rollCam=new TrackingCamera()
  private rolling=false
  private t=0
  constructor(readonly canvas:HTMLCanvasElement,readonly course=new Course()){
    this.renderer=new WebGLRenderer({
      canvas,alpha:false,antialias:false,powerPreference:'high-performance',stencil:false,
      preserveDrawingBuffer:false,
    })
    this.renderer.info.autoReset=false
    // Pose each node once per frame. Shadow, mirror and reflection views
    // sample those same transforms without traversing the scene again.
    this.scene.matrixWorldAutoUpdate=false
    this.light=new LightRig(this.scene,Math.min(this.renderer.capabilities.maxTextureSize,3072),this.renderer)
    // A night start must bind a real comparison texture even before sunrise.
    this.renderer.initRenderTarget(this.light.map)
    this.fx=new DrivingFx(this.light,this.course)
    this.rain=new Rain(this.light,this.camera)
    this.sky=addSky(this.light)
    this.lens=new Lens(this.renderer,this.light,this.sky.material.uniforms.field.value,this.course)
    this.mirrors=new Mirrors(this.renderer)
    this.ranges=ranges(this.light)
    this.ground=new Ground(this.course)
    this.resize()
  }
  async init(step:(p:number)=>void=()=>{}) {
    let done=0
    const [t,source,second,atlas,places,driver,rims,aero]=await Promise.all([
      loadSurfaces(this.scene,()=>step(.05+.025*++done)),
      loadCar('kaido'),loadCar('tsuru'),botanyMap(),loadLandmarks(this.light),loadDriver(),loadWheels(),loadAero()
    ])
    this.surfaces=t
    this.sky.material.uniforms.skyTex={value:t.sky}
    this.ranges.userData.crag.value=t.crag
    step(.47)
    this.ground.build(this.light,t)
    this.road=new Road(this.light,this.ground,t)
    this.road.uniform.treadMap={value:this.fx.treads.map}
    this.road.uniform.treadS=this.fx.treads.origin
    this.road.uniform.uAfterfire=this.fx.afterfire.spill
    this.water=new Water(this.renderer,this.light,this.road.pavement)
    this.rails=makeRails(this.light,this.course,t,m=>this.ground.register(m))
    const clearance=new Clearance(this.course)
    this.trees=new Woodland(this.light,this.ground,t,atlas,this.renderer,clearance,portalHeight)
    this.understory=new Understory(this.light,this.ground,t,atlas,clearance)
    this.silverGrass=buildSusuki(this.light,this.ground,clearance)
    this.autumn=new Autumn(this.light,this.ground,this.trees,atlas,this.understory.loose)
    this.birds=buildBirds(this.light,this.course)
    for(const id of ['kaido','tsuru'] as const){
      const model=id==='kaido'?source:second
      this.cars[id]=new CarView(model,this.light,false,driver,id,rims,aero)
      this.cars[id].castShadow(false)
      this.ghosts[id]=new CarView(model,this.light,true)
      this.cars[id].root.visible=this.ghosts[id].root.visible=false
    }
    this.select('kaido',0)
    for(const site of this.ground.sites) {
      const model=places[site.id].clone(true)
      model.rotation.y=site.angle
      model.position.copy(site.position)
      this.sites.push(model)
      this.scene.add(model)
      const addLamp=(x:number,y:number,z:number)=>
        this.light.lamps.push(vec(x,y,z).applyQuaternion(model.quaternion).add(site.position))
      if(site.id==='kiosk') addLamp(1.2,2.87,.2)
      if(site.id==='shrine') addLamp(0,2.6,-.88)
    }
    step(.78)
    const [gallery,drainage,portal,mirrors]=await Promise.all([buildGallery(this.light,this.course,t),buildDrainage(this.light,this.course),
      buildPortal(this.light,this.course,t),
      buildRoadside(this.light,this.course,excluded),buildDelivery(this.light,this.ground)])
    this.gallery=gallery
    this.drainage=drainage
    this.portal=portal
    this.roadMirrors=mirrors
    // Include culled landmarks, birds and both tunnel portals in the first
    // shader batch. A link on first sight used to stall the descent for
    // several tenths of a second. Compile against the actual HDR target so
    // the resulting programs match the output colour space of the road.
    step(.85)
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    const previous=this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(this.lens.main)
    try {
      await this.renderer.compileAsync(this.scene,this.camera)
    } finally {
      this.renderer.setRenderTarget(previous)
    }
    this.ready=true
  }
  environment(weather:Weather,night:boolean,frozen=false){
    this.invalidateReflections()
    this.light.setWeather(weather)
    if(night!==this.light.night)this.light.setNight(night)
    if(frozen){
      this.player.settleLamps(this.station)
      this.opponent?.settleLamps(this.pursuing?.s??this.station)
    }
    this.lens.cut()
  }
  select(id:ModelId,paint:number,setup?:Setup){
    this.invalidateReflections()
    this.mirrors.release()
    this.hideRival()
    if(this.player){
      this.player.panels.compact.value=false
      this.player.castShadow(false)
      this.player.root.visible=false
    }
    this.model=id
    this.player=this.cars[id]
    this.player.paint(paint,setup)
    this.lens.cut()
    this.player.castShadow(true)
    this.light.body.restore()
    this.player.root.visible=true
  }
  hideRival(){
    this.pursuing=undefined
    this.light.uniforms.uRivalStrength.value=0
    if(this.opponent)this.opponent.root.visible=false
    this.opponent=undefined
    this.road.uniform.rivalPos.value.set(999,999,999)
  }
  rival(c:Vehicle,dt:number,other:Pose|null,ghost=false,brake=0){
    if(!other||Math.abs(other.s-c.s)>205){
      this.hideRival()
      return
    }
    const rival=ghost?this.ghosts[this.model]:this.cars[this.model==='kaido'?'tsuru':'kaido']
    if(rival!==this.opponent){
      this.hideRival()
      this.opponent=rival
      rival.settleLamps(other.s)
      rival.paint(this.player.mats.get('Pearl')!.color.getHex()===0xc01d14?0:1)
    }
    this.pursuing=ghost?undefined:other as Vehicle
    const d=Math.hypot(other.s-c.s,other.lateral-c.lateral)
    const ds=other.s-c.s, dx=other.lateral-c.lateral
    const separation=Math.max(Math.abs(ds)/4.55,Math.abs(dx)/1.97)
    let coverage=(ghost?clamp((d-2.3)/4.3):clamp((separation-.81)/.38))*clamp((205-Math.abs(ds))/38)
    if((this.lastMode==='chase'||this.lastMode==='wide')&&(ds<0||this.rolling)&&Math.abs(ds)<14){
      // The opponent can drive through the non-contact player's chase rig.
      // Clear the line of sight before its roof reaches the camera.
      const car=this.player.root.position,eye=this.camera.position
      const ax=eye.x-car.x,az=eye.z-car.z
      const p=pointAt(this.course.sample(other.s),other.lateral)
      const u=clamp(((p.x-car.x)*ax+(p.z-car.z)*az)/Math.max(.001,ax*ax+az*az))
      const off=Math.hypot(p.x-car.x-u*ax,p.z-car.z-u*az)
      coverage*=clamp((off-.62)/1.39)
    }
    rival.root.visible=coverage>.01
    this.light.uniforms.uRivalStrength.value=0
    if(!rival.root.visible){
      this.road.uniform.rivalPos.value.set(999,999,999)
      return
    }
    rival.pose(this.course,other,dt,ghost?undefined:other as Vehicle,brake,false,this.speedUnit,undefined,0,
      !this.lens.photo&&d>(this.profile.distantDetail?27:12))
    if(ghost)rival.ghost(.22*coverage)
    else {
      rival.fade(coverage)
      this.road.uniform.rivalPos.value.copy(rival.root.position)
      this.road.uniform.rivalDir.value.copy(rival.forward)
      const u=this.light.uniforms
      u.uRival.value.copy(rival.root.position)
      u.uRivalDir.value.copy(rival.forward)
      u.uRivalSide.value.copy(rival.side)
      u.uRivalStrength.value=coverage
      u.uRivalBrake.value=brake
    }
  }
  get scale(){return this.profile.scale}
  rescale(scale:number){
    if(scale===this.profile.scale)return
    this.profile.scale=scale
    this.resize(true)
  }
  resize(scaleOnly=false){
    const w=Math.max(1,window.innerWidth),h=Math.max(1,window.innerHeight)
    const caps=this.renderer.capabilities
    // Preserve a useful still image even on a low-resolution racing preset.
    const dpr=window.devicePixelRatio||1
    const scale=this.lens.photo?Math.max(this.profile.scale,Math.min(1,1024/Math.max(w,h))/dpr):this.profile.scale
    const dims=imageSize(w,h,dpr,scale,caps.maxTextureSize,matchMedia('(pointer:coarse)').matches)
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
    this.lens.resize(dims.width,dims.height,this.profile)
    if(scaleOnly)return
    const shadowSize=this.profile.shadows?Math.min(caps.maxTextureSize,shadowSizes[this.profile.light]):2
    if(this.light.map.width!==shadowSize){
      this.light.map.setSize(shadowSize,shadowSize)
      this.renderer.initRenderTarget(this.light.map)
      this.light.invalidate()
    }
    this.lastMode=''
  }
  position(car:Vehicle,dt:number,mode:View|'menu',snap=false,brake=0,power?:VehicleTelemetry){
    this.rolling=false
    if(Math.abs(car.s-this.station)>7)this.player.settleLamps(car.s)
    this.driven=car
    this.station=car.s
    const p=this.course.sample(car.s)
    this.light.uniforms.uOutside.value=exposed(car.s)
    const cam=this.camera,player=this.player
    this.light.uniforms.uInspection.value.set(0,-999,0)
    if(cam.view?.enabled)cam.clearViewOffset()
    const compact=!this.profile.distantDetail&&!this.lens.photo&&!this.pointers.yaw&&(mode==='chase'||mode==='wide')
    player.panels.compact.value=compact&&this.profile.light==='low'
    player.pose(this.course,car,dt,car,brake,mode==='driver',this.speedUnit,power,this.fx.windshieldMist,compact)
    const body=player.root
    this.light.setCar(body,brake)
    const reset=snap||this.lastMode!==mode
    const speed=Math.hypot(car.forward,car.side)
    this.lensSpeed+=(speed-this.lensSpeed)*(reset?1:1-Math.exp(-4.3*dt))
    if(reset){
      this.lens.cut()
      this.recapture=true
    }
    if(mode!=='driver')this.mirrors.release()
    this.lastMode=mode
    const dir=player.forward,side=player.side,normal=player.normal
    this.center.copy(body.position)
    const narrow=cam.aspect<1.09
    const fovPad=narrow?clamp((1.1-cam.aspect)*38,0,19):0
    if(mode==='menu'){
      const A=3.68+Math.sin(this.t*.084)*.16
      const z=narrow?7.1:6.49
      cam.position.copy(this.center).addScaledVector(dir,-z).addScaledVector(side,-A)
      cam.position.y=this.center.y+1.42+Math.sin(this.t*.113)*.092
      this.look.copy(this.center).addScaledVector(side,narrow?.16:-.978).addScaledVector(dir,narrow?-.13:.14)
      this.look.y+=narrow?.87:1.01
      cam.fov=32.5+fovPad
    } else if(mode==='hood'||mode==='driver'||mode==='nose') {
      const driving=mode==='driver',bumper=mode==='nose'
      const coupe=this.model==='kaido'
      const offset=driving?(coupe?vec(.36,1.072,.272):vec(.36,1.092,.239)):bumper?vec(0,.52,-2.4):vec(0,1.016,-.96)
      if(driving){
        this.head.update(car,this.course,this.framing.headMotion,dt,reset)
        offset.x+=this.head.x
        offset.y+=this.framing.seatHeight*.01
        offset.z+=this.head.z-this.framing.seatForward*.01
      }
      offset.applyQuaternion(player.shell.quaternion).add(player.shell.position)
      cam.position.copy(offset.applyQuaternion(body.quaternion)).add(body.position)
      this.look.copy(cam.position).addScaledVector(dir,10).addScaledVector(normal,driving?(coupe?-1.56:-1.29):-.41)
      if(driving)this.look.addScaledVector(side,Math.tan(this.head.yawOffset)*10)
      cam.fov=(driving?65:60)+speedPerspective(this.lensSpeed)*(driving?11:15)*this.framing.speedZoom/100+this.framing.lensOffset+fovPad
    } else {
      cam.fov=this.chase.place(cam.position,this.look,this.center,car,this.course,p,mode==='wide',dt,reset,this.framing)+fovPad
    }
    cam.updateProjectionMatrix()
    cam.up.copy(normal).lerp(vec(0,1,0),mode==='driver'?.31:.78)
    if(mode==='driver')cam.up.addScaledVector(side,this.head.roll)
    cam.lookAt(this.look)
    if(this.pointers.yaw||this.pointers.pitch){
      cam.rotateY(-this.pointers.yaw);cam.rotateX(this.pointers.pitch)
    }
  }
  orbitCamera(garage=false,detail:'front'|'rear'|null=null) {
    this.player.panels.compact.value=false
    const {theta,phi,range,fov}=this.orbit
    const cam=this.camera, player=this.player
    const car=detail?player.wheelTarget(detail==='front',this.center):player.root.position
    if(garage&&detail){
      this.light.uniforms.uInspection.value.copy(car).addScaledVector(player.side,-1.02)
        .addScaledVector(player.normal,.65).addScaledVector(player.forward,.47)
    }
    const r=range*Math.cos(phi)
    cam.position.copy(car).addScaledVector(player.side,r*Math.sin(theta))
      .addScaledVector(player.forward,-r*Math.cos(theta))
      .addScaledVector(player.normal,(detail?.04:.63)+range*Math.sin(phi))
    this.look.copy(car).addScaledVector(player.normal,detail?.06:.69)
    const ratio=constrainOrbit(this.ground,cam.position,this.look)
    this.lens.film.distance=cam.position.distanceTo(this.look)
    // Fit a complete car inside the free portion of the viewport. An
    // off-axis projection keeps the part on the optical axis as it rotates.
    const portrait=cam.aspect<=1.1
    const width=portrait?.91:cam.aspect>1.6?.58:.52
    const field=garage?Math.max(detail?.223:.31,(detail?.39:.418)/(cam.aspect*width)):
      Math.tan((fov+clamp(1.34-cam.aspect,0,.98)*24)*Math.PI/360)
    cam.fov=Math.min(126,Math.atan(field/ratio)*360/Math.PI)
    cam.up.set(0,1,0)
    cam.lookAt(this.look)
    if(garage)cam.setViewOffset(cam.aspect,1,portrait?0:-cam.aspect*(cam.aspect>1.6?.161:.193),portrait?.255:0,cam.aspect,1)
    else cam.updateProjectionMatrix()
  }
  tracking(s:number){
    this.player.panels.compact.value=false
    this.rolling=true
    const shot=1000+this.rollCam.place(this.camera,this.player,this.course,s)
    if(shot!==this.lastCut)this.lens.cut()
    this.lastCut=shot
  }
  trackside(s:number){
    this.player.panels.compact.value=false
    const cam=this.camera
    // Place a photographer just inside the rail, on the outside of a bend.
    // Reset every short section to keep line of sight on downhill hairpins.
    const span=36, cut=Math.floor(s/span)
    if(cut!==this.lastCut)this.lens.cut()
    this.lastCut=cut
    const station=cut*span+span*.72
    const p=this.course.sample(station)
    const side=Math.abs(p.curvature)>.003?-Math.sign(p.curvature):cut%2?1:-1
    const at=pointAt(p,side*4.05,[1.32,.65,1.75,.86,1.14][cut%5])
    cam.position.set(at.x,at.y,at.z)
    this.look.copy(this.player.root.position)
    this.look.y+=.68
    const distance=this.look.distanceTo(cam.position)
    cam.fov=clamp(2*Math.atan(3.11/(.9+distance))*180/Math.PI,13,84)+clamp(1.25-cam.aspect)*13
    cam.up.set(0,1,0)
    cam.lookAt(this.look)
    cam.updateProjectionMatrix()
  }
  draw(dt:number,blur=0,stageTime?:number,pulse=0) {
    this.t+=dt
    this.light.uniforms.uClock.value=this.t
    this.light.uniforms.uBreezeTime.value=this.t
    this.renderer.info.reset()
    const eye=this.camera.position
    if(!this.light.night){
      const u=this.light.uniforms
      this.light.setSunTransmission(u.uCloudTier.value===0?.61:
        solarTransmittance(this.sky.material.uniforms.field.value,eye,u.uSun.value,u.uOvercast.value,this.t))
    }
    this.sky.position.copy(eye)
    this.sky.material.uniforms.primarySky.value=0
    this.ranges.position.set(eye.x*.91,eye.y*.77-14,eye.z*.91)
    this.ground.update(eye,!this.profile.distantDetail)
    for(const site of this.sites)site.visible=site.position.distanceToSquared(eye)<188**2
    this.rails(eye)
    this.gallery(eye)
    this.drainage(eye)
    this.portal(eye)
    const g=this.profile
    const mobile=!this.fullFoliage&&g.vegetation==='low'&&!g.distantDetail&&g.groundCover
    this.trees.update(eye,g.vegetation,!g.distantDetail,g.shadows,mobile)
    // Probes and shadows need geometry outside the driving camera too.
    const mainOnly=!g.shadows&&!g.liveReflections&&!g.liveMirrors&&!this.light.probe.needsCapture
    this.understory.update(eye,g.vegetation==='low',g.groundCover,mobile,mobile&&mainOnly?this.camera:undefined)
    this.silverGrass(eye,g.vegetation,g.groundCover)
    if(this.driven){
      const u=this.light.uniforms,c=this.driven,b=this.pursuing
      u.uCarFlow.value.copy(u.uDir.value).multiplyScalar(c.forward).addScaledVector(u.uSide.value,c.side)
      if(b&&u.uRivalStrength.value>.01)
        u.uRivalFlow.value.copy(u.uRivalDir.value).multiplyScalar(b.forward).addScaledVector(u.uRivalSide.value,b.side)
      else u.uRivalFlow.value.setScalar(0)
      if(g.particles){
        this.autumn.update(c,b,this.t,dt,g.vegetation==='low')
        this.fx.environment(c,b,dt,this.model)
      }
    }
    if(g.particles)this.fx.animate(dt)
    const lighting=this.light.uniforms
    const car=this.player,light=this.light
    lampPose(lighting.uLampPose.value,car.model==='tsuru',car.shell.position.y,car.shell.rotation.x,car.lampLift)
      .w*=projectedLight(this.station,light.night,light.weather)
    if(this.pursuing&&this.opponent){
      const enemy=this.opponent
      lampPose(lighting.uRivalLampPose.value,enemy.model==='tsuru',enemy.shell.position.y,enemy.shell.rotation.x,enemy.lampLift)
        .w*=projectedLight(this.pursuing.s,light.night,light.weather)
    }
    this.rain.animate(eye,this.course.sample(this.station),dt,this.profile.clouds,this.recapture)
    this.birds(this.station,stageTime??this.t)
    this.fx.afterfire.advance(this.player,dt,pulse)
    this.scene.updateMatrixWorld()
    this.fx.afterfire.illuminate()
    if(blur>.01){
      this.player.expose(this.lens.wheels,blur*dt,0)
      if(this.pursuing&&this.opponent?.root.visible)this.opponent.expose(this.lens.wheels,blur*dt,4)
    }
    this.water.auxiliary()
    if(g.shadows){
      this.trees.shadows.visible=true
      this.light.shadow(this.renderer,this.camera)
      this.light.body.render(this.light)
    }
    this.trees.shadows.visible=false
    this.understory.auxiliary(true)
    this.trees.auxiliary(true)
    this.light.beam.illuminate(this.light,g.shadows?g.light:'low')
    const mirror=this.light.probe,quality=this.profile.reflections,other=this.opponent
    const nearby=this.pursuing&&other?.root.visible&&
      other.root.position.distanceToSquared(this.player.root.position)<42**2
    // Only a physical car gets a second reflection origin. Keep the virtual
    // best-time ghost out of paint and windows as well as the tyre wakes.
    this.player.panels.follow(mirror)
    other?.panels.follow(mirror)
    const separate=g.liveReflections&&nearby&&(quality==='high'||quality==='ultra')
    if(separate){
      const probe=this.secondProbe??=new RoadProbe(this.renderer,true)
      probe.update(this.scene,other.root,this.player.root,this.light.night,quality,this.t)
      other.panels.follow(probe)
    }else this.secondProbe?.invalidate()
    const ghost=other&&!this.pursuing?other.root:null
    const visible=ghost?.visible
    if(ghost)ghost.visible=false
    // One small environment map per lighting setup keeps the glass and
    // paint lit without recapturing the forest as the car moves.
    if(g.liveReflections||mirror.needsCapture)
      mirror.update(this.scene,this.player.root,this.pursuing?other?.root:undefined,this.light.night,g.liveReflections?quality:'low',this.t,this.lastMode==='driver')
    if(ghost)ghost.visible=!!visible
    this.player.panels.follow(mirror)
    if(!separate)other?.panels.follow(mirror)
    if(g.liveMirrors&&this.lastMode==='driver'){
      this.mirrors.render(this.camera,this.player,this.light,this.profile.reflections,this.recapture)
    }
    const glazing=this.player.mats.get('Glass')
    const glazed=glazing?.visible
    const exterior=(active:boolean)=>{
      if(glazing)glazing.visible=active||!!glazed
    }
    this.roadMirrors(this.renderer,this.camera,g.liveMirrors&&quality,this.recapture,exterior)
    // The driver, bonnet and bumper cameras look out over the nose. The
    // part of the road that could reflect the car is hidden by the car.
    const behind=this.lastMode==='driver'||this.lastMode==='hood'||this.lastMode==='nose'
    const carVisible=this.player.root.visible
    if(behind&&!this.pointers.yaw)this.player.root.visible=false
    if(g.liveReflections)this.water.capture(this.camera,this.course.sample(this.station+1.26),quality,this.recapture,exterior)
    this.player.root.visible=carVisible
    this.trees.auxiliary(false)
    this.trees.focus(this.camera)
    this.understory.auxiliary(false)
    this.recapture=false
    this.sky.material.uniforms.primarySky.value=1
    if(this.driven)this.lens.axes.engine(this.player,this.driven)
    this.ground.cull(eye)
    try{this.lens.render(this.camera,blur,dt)}
    finally{this.ground.restore()}
  }
}
