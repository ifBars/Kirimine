import {
  Camera, CubeCamera, HalfFloatType, LinearMipmapLinearFilter, Object3D,
  Scene, UnsignedByteType, Vector3, WebGLCubeRenderTarget, WebGLRenderer,
} from 'three'
import {vec} from './geometry'
import {probeRes,reflectionRate,type Quality} from './quality'

/** Rolling local reflections for the caps, paint and glass. Keep the two
 * completed probes intact while the six faces of their successor are captured.
 * Reproject from each capture origin before blending to suppress horizon jumps. */
export class RoadProbe {
  private readonly maps:WebGLCubeRenderTarget[]
  private readonly eye:CubeCamera
  private readonly anchors=[vec(),vec(),vec()]
  private buffer=0
  private previous=0
  private capturing=-1
  private side=0
  private interpolation=0
  private stale=true
  private wasNight=false
  private lastQuality=''
  private lastCapture=-Infinity
  private readonly rivalAnchor=vec()
  private hadRival=false
  private readonly pos=vec()
  private readonly lastPosition=vec()
  readonly uniforms
  constructor(private readonly renderer:WebGLRenderer,private readonly secondary=false){
    const type=renderer.extensions.has('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType
    this.maps=this.anchors.map(()=>new WebGLCubeRenderTarget(256,{
      type,depthBuffer:true,generateMipmaps:true,minFilter:LinearMipmapLinearFilter,
    }))
    this.eye=new CubeCamera(.25,4650,this.maps[0])
    this.eye.coordinateSystem=renderer.coordinateSystem
    this.eye.updateCoordinateSystem()
    this.uniforms={
      uLocalA:{value:this.maps[0].texture},uLocalB:{value:this.maps[0].texture},
      uSourceA:{value:this.anchors[0]},uSourceB:{value:this.anchors[0]},
      uLocalMix:{value:0},
    }
  }
  invalidate(){this.stale=true}
  get needsCapture(){return this.stale}
  update(scene:Scene,root:Object3D,other:Object3D|undefined,night:boolean,quality:Quality,clock:number,interior=false){
    const r=this.renderer,c=this.eye
    const pos=this.pos.copy(root.position);pos.y+=1.08
    // At speed a completed probe can be several frames behind the car.
    const reset=this.stale||night!==this.wasNight||quality!==this.lastQuality||pos.distanceToSquared(this.lastPosition)>13**2
    this.lastPosition.copy(pos)
    this.wasNight=night
    this.lastQuality=quality
    this.stale=false
    // The three driver mirrors and dashboard glass have their own live
    // views. Spend one face per frame on the bonnet in the cockpit.
    const rate=this.secondary?(quality==='ultra'?2:1):interior&&quality==='high'?1:reflectionRate[quality]
    const size=this.secondary?(quality==='ultra'?256:160):probeRes[quality]
    if(this.maps[0].width!==size)for(const target of this.maps)target.setSize(size,size)
    const next=this.capturing<0
    this.interpolation=Math.min(1,this.interpolation+rate/6)
    this.uniforms.uLocalMix.value=this.interpolation
    // Clouds and the nearby car keep moving while the player is parked.
    // Freeze the sky clock with the photo so accumulation stays consistent.
    const age=clock-this.lastCapture
    const rival=!!(other?.visible&&quality!=='low'&&quality!=='auto'&&other.position.distanceToSquared(root.position)<34**2)
    const rivalChanged=rival!==this.hadRival||rival&&other!.position.distanceToSquared(this.rivalAnchor)>.18**2
    if(!reset&&next&&!rivalChanged&&age>=0&&age<({low:1.2,auto:.6,high:.32,ultra:.12}[quality])&&
       pos.distanceToSquared(this.anchors[this.buffer])<({low:6,auto:.58,high:.24,ultra:.028}[quality])**2)return
    if(next||reset){
      this.capturing=(this.buffer+1)%3
      this.anchors[this.capturing].copy(pos)
      this.lastCapture=clock
      this.hadRival=rival
      if(other)this.rivalAnchor.copy(other.position)
      this.side=0
    }
    const target=this.maps[this.capturing]
    c.position.copy(this.anchors[this.capturing])
    c.updateMatrixWorld(true)
    const visible=other?.visible,prevRoot=root.visible
    const lastTarget=r.getRenderTarget()
    root.visible=false
    // The active reflection targets are read-only until this capture is
    // complete. It is safe to include the nearby opponent in the next cube.
    if(other&&!rival)other.visible=false
    // Complete all six faces at the grid, after a cut or when changing light.
    const count=reset?6:rate
    try{
      for(let i=0;i<count&&this.side<6;i++){
        target.texture.mipmapsAutoUpdate=this.side===5
        r.setRenderTarget(target,this.side)
        r.render(scene,c.children[this.side] as Camera)
        this.side++
      }
    }finally{
      r.setRenderTarget(lastTarget)
      root.visible=prevRoot
      if(other)other.visible=visible!
    }
    if(this.side<6)return
    this.previous=reset||rate===6?this.capturing:this.buffer
    this.buffer=this.capturing
    this.capturing=-1
    this.interpolation=reset?1:0
    const u=this.uniforms
    u.uLocalA.value=this.maps[this.previous].texture
    u.uLocalB.value=this.maps[this.buffer].texture
    u.uSourceA.value=this.anchors[this.previous]
    u.uSourceB.value=this.anchors[this.buffer]
    u.uLocalMix.value=this.interpolation
  }
}

/** Each car's shader parameters stay stable when changing cars. Redirect the
 * rolling cube references when a car becomes the nearby rival, and retain its
 * own tangent frame and sill height even on the single-probe settings. */
export class PanelLighting {
  readonly compact={value:false}
  readonly uniforms
  constructor(probe:RoadProbe,center:Vector3,side:Vector3,up:Vector3){
    const u=probe.uniforms
    this.uniforms={
      uLocalA:{value:u.uLocalA.value},uLocalB:{value:u.uLocalB.value},
      uLocalMix:{value:0},uSourceA:{value:u.uSourceA.value},uSourceB:{value:u.uSourceB.value},
      uPanelCenter:{value:center},uPanelSide:{value:side},uPanelUp:{value:up},uPanelOutside:{value:1},
    }
  }
  follow(probe:RoadProbe){
    const src=probe.uniforms,u=this.uniforms
    u.uSourceA.value=src.uSourceA.value
    u.uSourceB.value=src.uSourceB.value
    u.uLocalA.value=src.uLocalA.value
    u.uLocalB.value=src.uLocalB.value
    u.uLocalMix.value=src.uLocalMix.value
  }
}

export const localEnv=/* glsl */ `
  uniform samplerCube uLocalA,uLocalB;
  uniform vec3 uSourceA,uSourceB;
  uniform float uLocalMix;
  // Approximate the reflecting volume of a road cutting. When looking down
  // there is a well-defined road plane only a metre under the probe.
  vec3 lookupRay(vec3 R,vec3 P,vec3 origin,vec3 center,vec3 side,vec3 up){
    float slope=dot(R,up);
    float across=max(.001,abs(dot(R,side)));
    float lengthHint=mix(mix(24.,8.6,across),16.,smoothstep(.15,.79,slope));
    if(slope<-.05){
      float floorHeight=max(.145,dot(P-center,up));
      lengthHint=mix(lengthHint,min(lengthHint,floorHeight/(-slope)),smoothstep(.05,.36,-slope));
    }
    // A car outside the active probe volume can still use the distant
    // environment, but parallax at that separation would smear the sky.
    vec3 delta=P-origin;
    return R*lengthHint+delta*(1.-smoothstep(5.,12.,length(center-origin)));
  }
  vec3 panelReflection(vec3 R,vec3 P,float level,vec3 center,vec3 side,vec3 up){
    vec3 a=textureLod(uLocalA,lookupRay(R,P,uSourceA,center,side,up),level).rgb;
    vec3 b=textureLod(uLocalB,lookupRay(R,P,uSourceB,center,side,up),level).rgb;
    return mix(a,b,uLocalMix);
  }
  vec3 roadReflection(vec3 R,vec3 P,float level) {
    return panelReflection(R,P,level,uCar,uSide,cross(uSide,uDir));
  }
`
