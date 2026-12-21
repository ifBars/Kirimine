import {
  BufferGeometry, Color, DepthTexture, DoubleSide, DynamicDrawUsage, GLSL3,
  InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter,
  Matrix4, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  Texture, UnsignedShortType, WebGLRenderer, WebGLRenderTarget, Vector3, LessEqualCompare, LinearFilter, RedFormat,
} from 'three'
import {common,type LightRig} from './light'
import {vec} from './geometry'
import {windField} from './wind'
import {leafLight,spraySample,treePhase,treeRank} from './leaf-light'

/** WebGL2 tree impostors. The strip silhouette and depth-corrected
 * three-view blend were informed by https://www.youtube.com/watch?v=fu5HhA6oGco
 * and the instanced atlas by https://www.youtube.com/watch?v=JIMvWMFqFPA.
 * Capture both hemispheres for switchbacks. Only geometry and material
 * properties are baked so weather, headlamps and sun remain live. */

// Four subdivisions of each octahedron edge. The equator belongs to both
// hemispheres. Moving downhill across it must leave the same two samples.
const columns=22, rows=21
const directions:Vector3[]=[]
for(const y of [0,1,2,3,4,-1,-2,-3,-4]){
  const r=4-Math.abs(y)
  if(!r)directions.push(vec(0,y,0))
  for(let i=0;i<r*4;i++){
    const x=i<2*r?r-Math.abs(i-r):Math.abs(i-3*r)-r
    directions.push(vec(x,y,Math.abs(i-2*r)-r))
  }
}
const views=directions.length // 16 equatorial + 2 × (12 + 8 + 4 + 1)

const grid=/* glsl */ `
  const vec2 layoutSize=vec2(${columns}.,${rows}.);
  vec3 boxSize(float kind){
    return kind<2.5?vec3(kind<.5?13.75:13.,24.5,26.):vec3(15.,18.,20.);
  }
  vec3 centerOf(float kind){return vec3(0.,kind<2.5?10.25:7.,0.);}
  vec2 tileOrigin(float i){
    return vec2(mod(i,layoutSize.x),floor(i/layoutSize.x));
  }
  mat3 frameAt(vec3 d){
    vec3 eye=normalize(d);
    vec3 side=abs(eye.y)>.99999?vec3(1.,0.,0.):normalize(vec3(eye.z,0.,-eye.x));
    return mat3(side,cross(eye,side),eye);
  }
`
const captureVertex=/* glsl */ `
  ${grid}
  uniform float kind;
  uniform vec3 directions[${views}];
  out vec3 tint, nrm;
  out vec2 coords;
  out vec3 local,metric;
  void main(){
    mat3 axes=frameAt(directions[gl_InstanceID]);
    metric=(position-centerOf(kind))*axes;
    local=metric/boxSize(kind);
    coords=uv; tint=color;
    nrm=normal;
    vec2 p=(tileOrigin(kind*${views}.+float(gl_InstanceID))+local.xy+.5)/layoutSize;
    gl_Position=vec4(p*2.-1.,-2.*local.z,1.);
  }`
const captureFragment=/* glsl */ `
  ${spraySample}
  uniform sampler2D tex;
  in vec3 tint, nrm, local, metric;
  in vec2 coords;
  layout(location=0) out vec4 pigment;
  layout(location=1) out vec4 shape;
  void main(){
    #ifdef FOLIAGE
      vec3 plane=normalize(cross(dFdx(metric),dFdy(metric)));
    #endif
    vec4 s=textureGrad(tex,coords,dFdx(coords)*.7,dFdy(coords)*.7);
    if(max(abs(local.x),abs(local.y))>.489)discard;
    #ifdef FOLIAGE
      float cut=sprayCoverage(s.a,abs(plane.z));
      float rank=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      #ifdef COMPACT_CEDAR
        // The compact atlas sees a spray at half resolution. Preserve
        // filtered needle tips without widening the broadleaf crowns.
        if(cut<.064+.686*rank)discard;
      #else
        if(cut<.13+.80*rank)discard;
      #endif
      vec3 spray=sprayChannels(s);
      pigment=vec4(tint.r*spray.r*.5,spray.g,.375+.625*spray.b,1.);
    #else
      // Reserve the bottom of the age channel for bark, including
      // mixed wood / leaf texels as the two buffers filter down.
      pigment=vec4(dot(s.rgb,vec3(.32,.49,.19))*tint.r*7.,0.,0.,1.);
    #endif
    shape=vec4(normalize(nrm)*.5+.5,.5+local.z);
  }`

const treeVertex=/* glsl */ `
  ${grid}
  ${treePhase}
  attribute float treeKind;
  varying vec3 vP,vC;
  varying vec3 vWeights,vFace;
  varying vec4 vFirst,vSecond,vThird;
  varying vec3 vTiles,vPlane,vScale;
  varying vec4 vInfo,vLod;
  uniform vec3 uLodEye,uLodWindow;
  
  ${windField}
  // Count all complete rings before this latitude, then walk clockwise
  // from +Z in the same order as the capture instances.
  float indexFor(vec3 q){
    float r=4.-abs(q.y);
    float offset=40.-2.*r*(r+1.)+(q.y<0.?25.:0.);
    float stepInRing=q.z>0.&&q.x>=0.?q.x:q.x>0.?r-q.z:q.z<0.?2.*r-q.x:3.*r+q.z;
    return treeKind*${views}.+offset+stepInRing;
  }
  vec4 projectCell(vec3 p,vec3 ray,vec3 size,vec3 oct,out float tile,out float plane,out float factor){
    mat3 axes=frameAt(oct);
    vec3 d=ray*axes;
    vec3 projected=p*axes;
    tile=indexFor(oct);
    plane=projected.z/size.z;
    factor=1./max(.42,d.z);
    return vec4(.5+projected.xy/size.xy,d.xy*factor*size.z/size.xy);
  }
  void main(){
    vec3 center=centerOf(treeKind);
    vec3 size=boxSize(treeKind);
    vec3 base=instanceMatrix[3].xyz;
    vLod.xy=vec2(length(uLodEye-(base+vec3(0.,6.,0.))),treePhase(base));
    #ifndef FOREST_DEPTH
    if(vLod.x<=uLodWindow.x||vLod.x>=uLodWindow.z){
      gl_Position=vec4(2.,0.,0.,1.);
      return;
    }
    #endif
    vec3 pivot=base+instanceMatrix[1].xyz*center.y;
    // Reuse one instance list in the main view and the reflection faces.
    // Reject an enclosing sphere before doing the three projections.
    vec3 scale=vec3(length(instanceMatrix[0].xyz),instanceMatrix[1].y,0.);
    scale.z=scale.x;
    vec4 clip=projectionMatrix*viewMatrix*vec4(pivot,1.);
    float radius=.5*length(size.xy)*max(scale.x,scale.y)+.55;
    vec2 span=abs(vec2(projectionMatrix[0].x,projectionMatrix[1].y))+abs(projectionMatrix[2].xy)+1.;
    if(any(greaterThan(abs(clip.xy),clip.w+span*radius))){
      gl_Position=vec4(2.,0.,0.,1.);
      return;
    }
    #ifdef FOREST_DEPTH
      vec3 toEye=normalize(vec3(.59,.44,-.79))*mat3(instanceMatrix)/(scale*scale)*1.e5;
    #else
      vec3 toEye=(cameraPosition-pivot)*mat3(instanceMatrix)/(scale*scale);
    #endif
    vec3 dir=normalize(toEye);
    // Project onto the positive face of the L1 sphere. Its XY triangle
    // determines the three neighbours. Reapply the signs at the end.
    vec3 octant=step(vec3(0.),dir)*2.-1.;
    vec2 st=4.*abs(dir.xy)/dot(abs(dir),vec3(1.));
    vec2 lower=floor(st);
    if(lower.x+lower.y>=4.)lower-=lower.x>0.?vec2(1.,0.):vec2(0.,1.);
    vec2 f=st-lower;
    float upper=lower.x+lower.y<3.?step(1.,f.x+f.y):0.;
    vec2 t=mix(f,1.-f,upper);
    vec3 weights=max(vec3(0.),vec3(1.-t.x-t.y,t));
    // Favour the closest frame without a discontinuous nearest-view swap.
    weights*=.24+.76*weights;
    vWeights=weights/dot(weights,vec3(1.));
    vec2 cell=lower+upper;
    vec3 a=vec3(cell,4.-cell.x-cell.y);
    vec3 b=a+vec3(1.,0.,-1.)*(1.-2.*upper);
    vec3 c=a+vec3(0.,1.,-1.)*(1.-2.*upper);

    // Connected strips taper at the feet and tips. Widen the
    // envelope as oblique views project the branches across more strips.
    float tilt=abs(dir.y);
    float width=1.;
    #ifndef REFLECTION
      float row=position.y+.5;
      float baseRow=treeKind<2.5?.243+.062*treeKind:.186;
      width=mix(.22,1.,smoothstep(baseRow-.136,baseRow,row+.32*tilt));
      float tip=treeKind<2.5?.48:.69;
      width*=1.-(treeKind<2.5?.66:.47)*smoothstep(tip,1.08,row-.27*tilt);
    #endif
    mat3 axes=frameAt(dir);
    vec3 p=axes*vec3(position.x*size.x*width,position.y*size.y,0.);
    vec3 ray=dir-p/length(toEye);
    // Start each ray on the vertical axis plane. The foot and tip
    // then have a common address in all three views even on a slope.
    float axial=-dot(p.xz,ray.xz)/max(.25,dot(ray.xz,ray.xz));
    vLod.z=axial/size.z;
    vec3 anchor=p+ray*axial;
    vFirst=projectCell(anchor,ray,size,a*octant,vTiles.x,vPlane.x,vScale.x);
    vSecond=projectCell(anchor,ray,size,b*octant,vTiles.y,vPlane.y,vScale.y);
    vThird=projectCell(anchor,ray,size,c*octant,vTiles.z,vPlane.z,vScale.z);
    // Stacked sprays widen when seen at a shallow incline. Compensate
    // for the overlap between rings, keeping the corrections continuous
    // as the closest atlas views change. The compact bake is sparser.
    float cedar=treeKind<2.5?1.:0.;
    float slope=smoothstep(.01,.235,tilt)*(1.-smoothstep(.26,.558,tilt));
    float level=1.-smoothstep(0.,.22,tilt);
    float shallow=1.-smoothstep(.315,.59,tilt);
    #ifdef COMPACT
      vLod.w=-.032-.057*cedar+.062*slope-.068*cedar*level;
      float coarse=mix(-.055+.068*shallow,.006,cedar)+.085*slope;
    #else
      vLod.w=-.033-.017*cedar+.077*slope-.019*cedar*level;
      float coarse=mix(-.021+.076*shallow+.082*slope,.043+.041*shallow+.047*slope,cedar);
    #endif
    vInfo=vec4(instanceMatrix[0].xz/scale.x,scale.y/scale.x,coarse);
    vFace=mat3(instanceMatrix)*ray*size.z;
    vP=pivot+mat3(instanceMatrix)*p;
    #ifndef FOREST_DEPTH
      vC=instanceColor;
      vP.xz+=crownBend(vP,vP.y-base.y);
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`

const treeFragment=/* glsl */ `
  ${grid}
  ${leafLight}
  ${treeRank}
  uniform mat4 projectionMatrix;
  uniform sampler2D uPigment,uShape;
  uniform vec3 uLodWindow;
  varying vec3 vWeights,vFace;
  varying vec4 vFirst,vSecond,vThird;
  varying vec3 vTiles,vPlane,vScale;
  varying vec4 vInfo,vLod;
  struct Relief {vec4 base;vec4 form;};
  vec4 gradients(vec2 st){return vec4(dFdx(st),dFdy(st));}
  Relief cell(vec4 p,vec4 grad,float tile,float plane,float factor,float relief){
    // Keep the coarsest samples inside this view. Grazing rays that miss
    // the box must not smear the border out to the edge of the strip.
    grad=clamp(grad,vec4(-.072),vec4(.072));
    vec2 gx=grad.xy/layoutSize,gy=grad.zw/layoutSize;
    vec2 corner=tileOrigin(floor(tile+.5));
    vec2 margin=max(abs(grad.xy),abs(grad.zw))+layoutSize/vec2(textureSize(uPigment,0));
    vec2 bound=(corner+clamp(p.xy,margin,1.-margin))/layoutSize;
    vec4 mask=textureGrad(uPigment,bound,gx,gy);
    if(mask.a==0.)return Relief(vec4(0.),vec4(0.));
    vec4 shape=textureGrad(uShape,bound,gx,gy);
    if(relief>0.&&mask.a>.04){
      vec2 dp=(shape.a/mask.a-.5-plane)*p.zw;
      vec2 q=(corner+clamp(p.xy+dp,margin,1.-margin))/layoutSize;
      vec4 base=textureGrad(uPigment,q,gx,gy);
      vec4 normal=textureGrad(uShape,q,gx,gy);
      float valid=relief*(.395+.605*smoothstep(.03,.74,base.a));
      mask=mix(mask,base,valid);
      shape=mix(shape,normal,valid);
    }
    // Convert each hit back into distance along THIS camera's ray before
    // interpolating. Empty texels carry zero depth in the filtered atlas.
    shape.a=(shape.a-(.5+plane)*mask.a)*factor;
    vec2 border=(.5-abs(p.xy-.5))/margin;
    float inside=clamp(min(border.x,border.y),0.,1.);
    return Relief(mask*inside,shape*inside);
  }
  void main(){
    // Take derivatives before the per-pixel stochastic discard.
    vec4 ga=gradients(vFirst.xy),gb=gradients(vSecond.xy),gc=gradients(vThird.xy);
    float screen=treeRank(vLod.y);
    float fade=smoothstep(uLodWindow.x,uLodWindow.y,vLod.x)*(1.-smoothstep(uLodWindow.z*.85,uLodWindow.z,vLod.x));
    #ifndef FOREST_DEPTH
      if(fade<=screen)discard;
    #endif
    // At probe resolution a single texel often spans several branches.
    // Fade the second depth lookup once it falls below that footprint.
    vec4 footprint=abs(ga)*vWeights.x+abs(gb)*vWeights.y+abs(gc)*vWeights.z;
    float pixel=max(footprint.y,footprint.w);
    float relief=(1.-smoothstep(127.,219.,vLod.x))*(1.-smoothstep(.012,.032,pixel));
    Relief a=cell(vFirst,ga,vTiles.x,vPlane.x,vScale.x,relief);
    Relief b=cell(vSecond,gb,vTiles.y,vPlane.y,vScale.y,relief);
    Relief c=cell(vThird,gc,vTiles.z,vPlane.z,vScale.z,relief);
    vec4 pigment=a.base*vWeights.x+b.base*vWeights.y+c.base*vWeights.z;
    // Compensate for twig clusters merging at coarse mips. Use the actual
    // pixel footprint so zooming the camera recovers fine silhouettes.
    float bias=.084*smoothstep(.0045,.015,pixel);
    bias+=mix(vLod.w,vInfo.w,smoothstep(.00333,.00805,pixel));
    float opacity=pigment.a-bias;
    if(opacity<.32)discard;
    vec4 shape=(a.form*vWeights.x+b.form*vWeights.y+c.form*vWeights.z)/pigment.a;
    pigment.rgb/=pigment.a;
    vec3 orig=shape.xyz*2.-1.;
    vec3 n=normalize(vec3(dot(orig.xz,vec2(vInfo.x,-vInfo.y)),orig.y*vInfo.z,dot(orig.xz,vInfo.yx)));
    vec3 P=vP+vFace*clamp(shape.a+vLod.z,-.48,.48);
    // On tile GPUs let the depth unit reject covered forest fragments
    // before sampling three atlas views. Retain per-pixel relief for
    // shading and the full depth reconstruction for the forest bake.
    #if !defined(REFLECTION) && (!defined(COMPACT) || defined(FOREST_DEPTH))
      vec4 clip=projectionMatrix*viewMatrix*vec4(P,1.);
      gl_FragDepth=clip.z/clip.w*.5+.5;
    #endif
    #ifdef FOREST_DEPTH
      gl_FragColor=vec4(1.);
    #else
    float green=smoothstep(0.,.375,pigment.b);
    float age=max(0.,(pigment.b-.375)*1.6)-.51;
    float sun=sunVisibility(P+uSun*(.117*green),n);
    vec3 local=localLights(P,n,0.);
    vec3 color=shadeLeaf(vC,pigment.g,age,pigment.r*2.12,1.,
                         n,normalize(cameraPosition-P),local,sun);
    // Mean linear chroma of cedar.webp after desaturation and bark AO,
    // divided by the 7x luminance scale used in the capture shader.
    vec3 wood=vec3(.185,.118,.086)*pigment.r*(1.-.19*uWet);
    wood*=skyLight(n)*.675+uSunlight*sun*max(dot(n,uSun),0.)+local;
    gl_FragColor=vec4(atmos(mix(wood,color,green),P),smoothstep(.18,.79,opacity));
    #endif
  }`

type Source={leaf:BufferGeometry;bark:BufferGeometry}
export class Canopy {
  private readonly geometry=new PlaneGeometry(1,1,1,8)
  // Six strips need less vertex work. Trim the transparent margins to
  // offset the wider shoulders between rows while keeping the same atlas projections.
  private readonly mobile=new PlaneGeometry(1,1,1,6).scale(.94,1,1)
  private readonly card=new PlaneGeometry(1,1)
  private readonly reflection:InstancedMesh
  private readonly kinds=new InstancedBufferAttribute(new Float32Array(32768),1).setUsage(DynamicDrawUsage)
  private readonly batch:InstancedMesh
  private readonly bakeScene=new Scene()
  private readonly forest=new Scene()
  private readonly sunCamera=new OrthographicCamera(-720,720,460,-460,1,2000)
  private readonly sunlight:WebGLRenderTarget
  private readonly atlas:WebGLRenderTarget
  private readonly camera=new OrthographicCamera()
  readonly transition={value:vec(68,87,372)}
  readonly eye={value:vec()}
  private readonly previousColor=new Color()

  constructor(readonly rig:LightRig,private readonly renderer:WebGLRenderer,sources:Source[],leaves:Texture,bark:Texture,
              trees:{matrix:Matrix4;kind:number}[]) {
    const compact=renderer.capabilities.maxTextureSize<4096||matchMedia('(pointer:coarse)').matches
    // All 7 × 66 views fit in 3168 × 4032, or 1584 × 2016 on compact
    // WebGL2 hardware. Orthographic depth spans at most 26 m, so 16 bits
    // give sub-millimetre precision and avoid a full D24 allocation.
    const width=columns*(compact?72:144),height=rows*(compact?96:192)
    const depthTexture=new DepthTexture(width,height,UnsignedShortType)
    this.atlas=new WebGLRenderTarget(width,height,{count:2,depthTexture})
    for(const t of this.atlas.textures){
      t.minFilter=LinearMipmapLinearFilter
      t.generateMipmaps=true
    }
    sources.forEach(({leaf,bark:wood},kind)=>{
      for(const type of ['leaf','wood']){
        const green=type==='leaf'
        const material=new ShaderMaterial({
          uniforms:{directions:{value:directions},kind:{value:kind},tex:{value:green?leaves:bark}},
          vertexShader:captureVertex,fragmentShader:captureFragment,glslVersion:GLSL3,
          defines:green?{FOLIAGE:1,COMPACT_CEDAR:compact&&kind<3}:{},vertexColors:true,side:DoubleSide,
        })
        const m=new InstancedMesh(green?leaf:wood,material,views)
        m.frustumCulled=false
        this.bakeScene.add(m)
      }
    })
    const settings={
      uniforms:{...rig.uniforms,uLodWindow:this.transition,uLodEye:this.eye,
        uPigment:{value:this.atlas.textures[0]},uShape:{value:this.atlas.textures[1]}},
      vertexShader:treeVertex,fragmentShader:common+treeFragment,side:DoubleSide,
      alphaToCoverage:true,
    } as const
    // One stationary light-space view of every tree. Sample the same three
    // atlas views and reconstructed branch depth as the visible impostors.
    // Rebuild only on context restore, never when crossing a road cell.
    const w=compact?2048:3072,h=compact?1280:1920
    const depth=new DepthTexture(w,h,UnsignedShortType)
    depth.compareFunction=LessEqualCompare
    depth.minFilter=depth.magFilter=LinearFilter
    this.sunlight=new WebGLRenderTarget(w,h,{format:RedFormat,depthTexture:depth})
    const light=this.sunCamera,center=vec(270,-80,-420)
    light.position.copy(center).addScaledVector(vec(.59,.44,-.79).normalize(),1000)
    light.lookAt(center)
    light.updateMatrixWorld()
    rig.uniforms.uForestDepth.value=depth
    rig.uniforms.uForestMatrix.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
      .multiply(light.projectionMatrix).multiply(light.matrixWorldInverse)
    const stamps=new InstancedMesh(new PlaneGeometry(1,1,1,8),new ShaderMaterial({
      ...settings,defines:{COMPACT:compact,FOREST_DEPTH:1},
    }),trees.length)
    stamps.geometry.setAttribute('treeKind',new InstancedBufferAttribute(Float32Array.from(trees,t=>t.kind),1))
    trees.forEach((t,i)=>stamps.setMatrixAt(i,t.matrix))
    stamps.frustumCulled=false
    this.forest.add(stamps)
    this.bake()
    const shader=new ShaderMaterial({...settings,defines:{COMPACT:compact}})
    this.mobile.setAttribute('treeKind',this.kinds)
    this.geometry.setAttribute('treeKind',this.kinds)
    this.card.setAttribute('treeKind',this.kinds)
    const m=this.batch=new InstancedMesh(this.geometry,shader,this.kinds.count)
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.setColorAt(0,new Color())
    m.instanceColor!.setUsage(DynamicDrawUsage)
    m.frustumCulled=false
    m.count=0
    m.renderOrder=2
    // Tiny reflection pixels can use the card's hardware depth for early
    // occlusion. Reconstruct the same surface point for lighting and fog.
    const aux=this.reflection=new InstancedMesh(this.card,new ShaderMaterial({...settings,defines:{REFLECTION:1,COMPACT:compact}}),1)
    aux.instanceMatrix=m.instanceMatrix
    aux.instanceColor=m.instanceColor
    aux.frustumCulled=false
    aux.visible=false
    aux.renderOrder=2
    rig.scene.add(m,aux)
  }
  simplify(active:boolean){
    this.batch.geometry=active?this.mobile:this.geometry
  }
  bake(){
    const r=this.renderer,last=r.getRenderTarget()
    r.getClearColor(this.previousColor)
    const alpha=r.getClearAlpha()
    r.setClearColor(0,0)
    r.setRenderTarget(this.atlas)
    r.render(this.bakeScene,this.camera)
    r.setRenderTarget(this.sunlight)
    r.render(this.forest,this.sunCamera)
    r.setRenderTarget(last)
    r.setClearColor(this.previousColor,alpha)
  }
  clear(eye:Vector3,start:number,end:number,far:number) {
    this.eye.value.copy(eye)
    this.transition.value.set(start,end,far)
    this.batch.count=0
  }
  stamp(matrix:Matrix4,tint:Color,kind:number){
    const m=this.batch
    m.setMatrixAt(m.count,matrix)
    m.setColorAt(m.count,tint)
    this.kinds.setX(m.count,kind)
    m.count++
  }
  upload(){
    const m=this.batch
    for(const arr of [m.instanceMatrix,m.instanceColor!,this.kinds]){
      arr.clearUpdateRanges()
      arr.addUpdateRange(0,m.count*arr.itemSize)
      arr.needsUpdate=true
    }
  }
  // Probe faces trade many more vertices for relatively few covered
  // pixels. Reuse the same atlas and instance buffers on a quad.
  auxiliary(active:boolean,nearby:number){
    this.reflection.visible=active
    this.reflection.count=nearby
    this.batch.visible=!active
  }
  get count(){return this.batch.count}
}

