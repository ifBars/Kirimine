import {
  BufferGeometry, Camera, Color, DynamicDrawUsage, Float32BufferAttribute, Frustum, Group,
  InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Texture, TextureLoader, Vector3,WebGLRenderer,
} from 'three'
import {asset} from '../assets'
import {random,pointAt,smooth,mix,clamp,Course} from '../sim/course'
import {MapGrid} from './spatial'
import {Batch,vec,asVec} from './geometry'
import {Ground,forestSection,clearing,noise,wallHeight} from './ground'
import {LightRig,type Surfaces,worldVertex} from './light'
import {Canopy} from './canopy'
import {leafLight,spraySample,treePhase,treeRank} from './leaf-light'
import {visibility,type Quality} from './quality'
import {Clearance,Crown} from './clearance'
import {windField,treeBend,tipBend,vergeWind} from './wind'

// Evaluate stochastic coverage only after computing texture derivatives.
// Other plants use the same leaf shader without the tree LOD bands.
const meshCoverage=/* glsl */ `
  #ifdef TREE_LOD
    ${treeRank}
    uniform vec3 uLodWindow;
    varying vec3 vLod;
    bool hiddenByLod(){
      float lodFade=smoothstep(uLodWindow.x,uLodWindow.y,vLod.x);
      float rank=treeRank(vLod.z);
      return lodFade>rank||vLod.y>rank||vLod.y+1.<=rank;
    }
  #else
    bool hiddenByLod(){return false;}
  #endif
`
const barkCode=/* glsl */ `
  ${meshCoverage}
  uniform sampler2D barkTex,barkDetail;
  void main(){
    vec3 n=normalize(vN);
    mat3 tbn=basisAt(n,vP,vUv);
    vec2 dx=dFdx(vUv),dy=dFdy(vUv);
    vec2 st=parallaxUV(barkDetail,vUv,normalize(cameraPosition-vP)*tbn,.008,length(cameraPosition-vP));
    if(hiddenByLod())discard;
    vec3 detail=textureGrad(barkDetail,st,dx,dy).rgb;
    n=relieve(tbn,detail.rg,.665);
    vec3 wood=textureGrad(barkTex,st,dx,dy).rgb*(1.-.19*uWet);
    float hue=dot(wood,vec3(.32,.49,.19));
    wood=mix(wood,vec3(hue),.38);
    vec3 c=wood*vC*(.61+.49*noise2(vP.xz+vP.y*.16))*(.76+.51*detail.b);
    vec3 rgb=lit(c,vP,n,.675,0.);
    gl_FragColor=vec4(rgb,1.);
  }`
const leafCode=/* glsl */ `
  ${meshCoverage}
  ${leafLight}
  ${spraySample}
  uniform sampler2D atlas,leaflet;
  void main() {
    // Preserve the colour of narrow overlapping twigs at every mip. The
    // slopes are authored in the two directions of the spray, independent
    // of the softer, outward-facing canopy normal.
    vec2 dx=dFdx(vUv),dy=dFdy(vUv);
    vec3 ax=dFdx(vP),ay=dFdy(vP);
    if(hiddenByLod())discard;
    vec4 s=textureGrad(atlas,vUv,dx*.7,dy*.7);
    vec3 plane=normalize(cross(ax,ay));
    vec3 view=normalize(cameraPosition-vP);
    float edge=abs(dot(plane,view));
    float cut=sprayCoverage(s.a,edge);
    if(cut<.05)discard;
    vec3 channels=sprayChannels(s);
    vec3 crown=normalize(vN);
    float leaf=channels.g;
    float age=channels.b-.51;
    float d2=dot(cameraPosition-vP,cameraPosition-vP);
    vec3 n=crown;
    float ambient=1.;
    if(uRelief>0&&d2<3025.){
      vec3 relief=textureGrad(leaflet,vUv,dx,dy).xyz;
      vec2 xy=2.*relief.xy-1.;
      float side=sign(dx.x*dy.y-dy.x*dx.y);
      vec3 U=normalize((ax*dy.y-ay*dx.y)*side);
      vec3 V=normalize((ay*dx.x-ax*dy.x)*side);
      float show=1.-smoothstep(529.,3025.,d2);
      n=normalize(crown+(U*xy.x+V*xy.y)*(.96*show));
      ambient=mix(1.,.59+.74*relief.b,show*leaf);
    }
    float sun=sunVisibility(vP+uSun*.117,crown);
    vec3 color=shadeLeaf(vC,leaf,age,channels.r,ambient,
                         n,view,localLights(vP,n,0.),sun);
    gl_FragColor=vec4(atmos(color,vP),cut);
  }`

export function leavesMaterial(rig:LightRig,atlas:Texture) {
  const vs=windField+vergeWind+worldVertex.replace('vP = world.xyz;',treeBend+tipBend+'vP = world.xyz;')
  const material=rig.world(leafCode,{atlas,leaflet:atlas.userData.leaflet},vs)
  material.alphaToCoverage=true
  return material
}
export async function botanyMap(){
  const loader=new TextureLoader()
  const [atlas,leaflet]=await Promise.all(['botany','leaflet'].map(k=>loader.loadAsync(asset('textures/'+k+'.webp'))))
  atlas.anisotropy=4
  atlas.premultiplyAlpha=true
  leaflet.anisotropy=2
  atlas.userData.leaflet=leaflet
  return atlas
}

const vertical=vec(0,1,0)
const radial=(theta:number)=>vec(Math.sin(theta),0,Math.cos(theta))
const scaleColor=(color:Color,t:number)=>color.clone().multiplyScalar(t)
const gray=(v:number)=>new Color(v,v,v)
const cyan=new Color(0xe6e5d6)

/** A spray is attached to the last woody stem. The normal field follows
 * the crown, so crossed planes don't read as flat squares in hard sun. */
export class Sprays extends Batch {
  readonly normals:number[]=[]
  spray(tile:number,base:Vector3,reach:Vector3,across:Vector3,n:Vector3,tint:Color,bend=0) {
    const idx=this.length
    const num=bend===0?1:2, col=tile%4, row=3-Math.floor(tile/4)
    const pt=vec(),c=new Color(),nn=vec()
    for(let j=0;j<=num;j++){
      const f=j/num
      const value=.615+.47*f
      c.copy(tint).multiplyScalar(value)
      for(const k of [-1,1]){
        pt.copy(base).addScaledVector(reach,f).addScaledVector(across,k*.5)
        pt.y+=bend*4*f*(1-f)
        this.point(pt,(col+(k<0?.004:.996))*.25,(row+.004+f*.992)*.25,c)
        nn.copy(n).addScaledVector(across,.13*k).addScaledVector(reach,.096*f).normalize()
        this.normals.push(nn.x,nn.y,nn.z)
      }
      if(j)this.quad(idx+j*2-2,idx+j*2-1,idx+j*2+1,idx+j*2)
    }
  }
  override geometry() {
    const g=super.geometry(false)
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3))
    return g
  }
}

const spruce=[[0x466235,0x455f40,0x5a7048],[0x3d5737,0x557145,0x45623b]]
const maple=[[0x738936,0x859c3c,0x96a442,0xb29638],[0x668039,0x7e9236,0x789034,0x91a744],[0x9c822b,0xc69232,0x74842a,0x969334]]
const scarlet=[0xc94112,0xd5531e,0xe88019,0xbd4518]
const spring=[0x75a442,0x4f893e,0x94b657,0x447f54,0x9fb840]

class TreeShape {
  bark=new Batch()
  leaves=new Sprays()
  readonly outer={leaves:new Sprays(),bark:new Batch(),lod:0}
  readonly bud:()=>number
  rng
  height
  conifer
  constructor(readonly kind:number,readonly lod:number){
    this.bud=random(71385+613*kind)
    this.rng=random(2+kind*11123)
    this.conifer=kind<3
    this.height=this.conifer?20.35:12.62
    if(this.conifer)this.cedar()
    else this.maple()
  }
  section(a:Vector3,b:Vector3,r:number,s:number,lum:number,n:number) {
    const v=b.clone().sub(a).normalize()
    // Preserve the same sprays through both LODs. Recover triangles on
    // subpixel woody stems by simplifying their cross section instead.
    this.bark.tube(a.clone().addScaledVector(v,-r*.42),b.clone().addScaledVector(v,s*.45),r,s,this.lod?3:n,gray(lum),gray(lum*1.11),
      Math.max(.22,r*3.24),Math.max(.2,a.distanceTo(b)/2))
  }
  trunk(stem:(f:number)=>Vector3,radius:(t:number)=>number,steps:number){
    const n=this.lod?7:14

    for(let j=-1;j<=steps;j++){
      const t=j/steps, f=Math.max(t,0), pt=stem(f)
      if(j<0)pt.y=-1.63
      const r=radius(f)
      for(let i=0;i<=n;i++){
        const a=i*2*Math.PI/n
        const ridge=Math.sin(4*a+f*6)*.4+Math.cos(7*a+2.3)*.27+Math.sin(2*a+f*3)*.48
        const x=pt.x+Math.sin(a)*r*(1.+ridge*(.102+.22*Math.exp(-Math.max(0,pt.y)*1.85)))
        const z=pt.z+Math.cos(a)*r*(1.+ridge*.09)
        const col=gray(.655+ridge*.129+.37*smooth(0,1.86,pt.y))
        if(pt.y<.8){col.g*=1.23;col.b*=.72}
        const k=this.bark.point({x,y:pt.y,z},i*1.38/n+.06*f,pt.y*.47,col)
        if(j>=0&&i)this.bark.quad(k-n-2,k-n-1,k,k-1)
      }
    }
  }
  roots(r:number){
    for(let i=0;i<7;i++){
      const dir=radial(i*.897)
      this.section(vec(0,.54,0),dir.multiplyScalar(r*3.66).setY(-1.31),r*.62,.021,.58,6)
    }
  }
  cedar(){
    const rnd=this.rng
    const top=this.height
    const thickness=.258+rnd()*.1
    const turn=rnd()*Math.PI*2
    const stem=(f:number)=>vec(f*.61*Math.cos(turn+f),f*top,f*.84*Math.sin(turn+f))
    const radius=(t:number)=>thickness*(1-.97*t)+.172*(1-smooth(0,.095,t))
    if(!this.lod)this.roots(thickness)
    this.trunk(stem,radius,this.lod?7:18)
    const base=[.285,.398,.476][this.kind]
    const tierCount=[78,83,72][this.kind]
    for(let i=0;i<tierCount;i++){
      const t=i/tierCount
      const f=.102+t*.891
      const a=i*2.4+turn+rnd()*.36
      const center=stem(f)
      const radialD=radial(a),side=radial(a+Math.PI/2)
      const live=f>base
      const envelope=Math.pow(1-(f-base)/(1-base),.79)*smooth(base-.11,base+.063,f)
      const length=live?envelope*(2.31+rnd()*1.85)+.34:.16+rnd()*.63
      const out=radialD.clone().multiplyScalar(length)
      out.y=live?.44+(.39-rnd())*length*.55+.31*f:.45*rnd()-.19
      const start=center.clone().addScaledVector(radialD,.031)
      const bend=start.clone().addScaledVector(out,.5).addScaledVector(vertical,-.091*length)
      const tip=center.clone().add(out)
      if(!this.lod||live&&i%3===0) {
        const thick=clamp(.014+.07*(1-f),.014,.064)
        this.section(start,bend,thick,thick*.61,.63,5)
        this.section(bend,tip,thick*.61,.006,.71,4)
      }
      if(!live)continue
      const variation=.71+rnd()*.41
      const light=variation*(.75+.35*t)
      const n=radialD.clone().setY(.35+rnd()*.75).normalize()
      const width=length*1.09+.56
      const axis=side.clone().multiplyScalar(width)
      axis.y=rnd()*length*.63-.31*length
      const s=start.clone().lerp(bend,.62)
      const dir=out.clone().multiplyScalar(1.035)
      dir.y-=length*.105
      this.leaves.spray(i%4+4,s,dir,axis,n,gray(light),this.lod?0:.21)
      for(const k of [-1,1]){
        const sub=dir.clone().multiplyScalar(.645)
        sub.addScaledVector(side,k*.29*width).addScaledVector(vertical,.25+length*.124)
        this.leaves.spray((i+1)%4+4,bend,sub,
          vec().copy(side).multiplyScalar(.52*width).addScaledVector(vertical,k*width*.27),n,gray(light*.93))
      }
      const tail=dir.clone().multiplyScalar(.635).addScaledVector(vertical,-.337*length-.29)
      const fold=side.clone().multiplyScalar(.68*width).addScaledVector(vertical,.48-rnd())
      this.leaves.spray(4+(i+3)%4,bend,tail,fold,n,gray(light*.82),this.lod?0:-.18)
      // Secondary shoots descend under their own weight. A few grow
      // back towards the light, breaking up the silhouette against sky.
      if(!this.lod)for(let j=0;j<6;j++){
        const r=this.bud
        const sideSign=j%2===0?-1:1
        const az=a+sideSign*(.57+.62*r())
        const tipLength=Math.min(1.58,length*.31+.52)*(.74+.57*r())
        const from=bend.clone().lerp(tip,clamp(.075+j*.159+r()*.154))
        const shoot=radial(az).multiplyScalar(tipLength).setY(tipLength*(1.42*r()-.96))
        const slope=radial(az+Math.PI*.5).setY(.76*sideSign*(.16+r())).multiplyScalar(tipLength*(.6+.75*r()))
        const up=radial(az).setY(.44+r()).normalize()
        const end=from.clone().addScaledVector(shoot,.56)
        this.outer.bark.tube(from,end,.014,.004,3,gray(.74),gray(.82),.18,.48)
        this.outer.leaves.spray(4+(j+i)%4,from,shoot,slope,up,gray(light*(.93+.24*r())),-.043*length)
      }
    }
    for(let i=0;i<4;i++){
      const axis=radial(i*1.31)
      this.leaves.spray(4+i,stem(.891),vec(.05,2.49,.06),axis.multiplyScalar(1.83),vertical,gray(.97))
    }
  }
  /** Continuous rings down the limb. Transport the cross section between
   * bends so even the fork at the top of the trunk has no flat end faces. */
  limb(points:Vector3[],r:number,tip:number,n:number,lum:number) {
    const last=points.length-1
    const dir=vec(),across=vec(),edge=vec(),pt=vec(),tint=new Color()
    let v=0
    if(this.lod)n=4
    for(let j=0;j<=last;j++){
      const a=points[j]
      dir.subVectors(points[Math.min(j+1,last)],points[Math.max(j-1,0)]).normalize()
      if(j===0)across.crossVectors(dir,Math.abs(dir.y)<.94?vertical:vec(0,0,1)).normalize()
      else {
        v+=a.distanceTo(points[j-1])
        across.addScaledVector(dir,-dir.dot(across)).normalize()
      }
      edge.crossVectors(dir,across)
      const rad=mix(r,tip,j/last)*(j===0?1.21:1)
      for(let i=0;i<=n;i++) {
        const k=i/n, sin=Math.sin(2*Math.PI*k),cos=Math.cos(2*Math.PI*k)
        const radius=rad*(1+.051*Math.cos(2*Math.PI*k*3+j*.3))
        pt.copy(a).addScaledVector(across,cos*radius).addScaledVector(edge,sin*radius)
        tint.setScalar(lum*(.83+.17*j/last+.048*sin))
        const z=this.bark.point(pt,k*Math.max(.094,r*3.4),v*.48,tint)
        if(j&&i)this.bark.quad(z-n-2,z-n-1,z,z-1)
      }
    }
  }
  /** Close enough to see daylight through the gaps between individual
   * blades, grow a terminal shoot from the same joint as the wider crown.
   * A petiole and its free end flutter without moving the attached end. */
  twig(origin:Vector3,angle:number,reach:Vector3,tint:Color,low:boolean){
    const r=this.bud,w=radial(angle+Math.PI*.5)
    const end=origin.clone().addScaledVector(reach,.72+.21*r())
      .addScaledVector(w,.51*(r()-.5)).addScaledVector(vertical,low?-.33*r():.23*(r()-.5))
    const arc=origin.clone().lerp(end,.59).addScaledVector(vertical,.21*r())
    const wood=gray(.74),tip=gray(.89)
    this.outer.bark.tube(origin,arc,.011,.006,3,wood,tip,.13,.47)
    this.outer.bark.tube(arc,end,.006,.0026,3,tip,tip,.11,.36)
    for(let j=0;j<4;j++){
      const a=angle+(j%2===0?-1:1)*(1.29-.245*j)+.48*(r()-.5)
      const size=.47+.51*r()
      const from=arc.clone().lerp(end,.115+j*.284)
      const dir=radial(a).multiplyScalar(size)
      dir.y=size*((low?-.91:-.51)+r())
      const across=radial(a+Math.PI*.5).setY(1.1*r()-.55).multiplyScalar(size*.97)
      const n=radial(a).setY(.5+1.3*r()).normalize()
      const leaf=scaleColor(tint,1.05+.28*r())
      if(this.kind%2===1)leaf.g*=.94+.33*r()
      this.outer.leaves.spray(12+this.kind%2,from,dir,across,n,leaf)
      const free=from.clone().addScaledVector(dir,.79)
      this.outer.bark.tube(from,free,.005,.0018,3,tip,tip,.09,.22)
      // Opposite leaves separated by a few centimetres of shoot.
      for(let i=0;i<6;i++){
        const phi=a+(i%2?1:-1)*(.48+r())+.33*r()
        const size=.137+.075*r()
        const axis=radial(phi).setY(-.72+.91*r()).normalize().multiplyScalar(size)
        const span=radial(phi+Math.PI*.5).setY(.87*(r()-.5)).multiplyScalar(size)
        const b=from.clone().lerp(free,.52+.094*i)
        const normal=vec().crossVectors(axis,span).normalize()
        this.outer.leaves.spray(15,b,axis,span,normal,scaleColor(leaf,.89+r()*.5))
      }
    }
  }
  maple(){
    const rand=this.rng
    const thick=.205+.077*rand()
    const low=2.13+rand()*1.13
    const top=9.93+rand()*1.56
    const bend=radial(rand()*Math.PI*2)
    const reachOut=[1.03,.89,1.09,.98][this.kind-3]
    const stem=(f:number)=>vec(.19*Math.sin(f*8.72),f*top,.175*Math.sin(f*12.6)).addScaledVector(bend,f*.75+f*f*.61)
    const ring=(t:number)=>thick*Math.pow(Math.max(0.,1-t),.76)+.124*Math.exp(-t*32)+.011
    if(!this.lod)this.roots(thick)
    this.trunk(stem,ring,this.lod?10:29)
    const rotation=rand()*Math.PI*2
    for(let b=0;b<13;b++){
      const f=b/12
      const t=mix(low/top,.93,f)
      const base=stem(t)
      const theta=rotation+b*2.399+rand()*.48
      const dir=radial(theta),side=radial(theta+Math.PI*.5)
      const radius=ring(t)*(.51+.24*rand())
      const length=reachOut*(1.-.73*f*f)*(1.941+rand()*1.36)
      const rise=(1.-.67*f)*(1.29+rand()*2.14)+.34
      const elbow=base.clone().addScaledVector(dir,length*.19).addScaledVector(vertical,rise*.368)
      const k0=elbow.clone().addScaledVector(dir,length*.17).addScaledVector(vertical,rise*.093).addScaledVector(side,.23-rand()*.43)
      const mid=base.clone().addScaledVector(dir,length*.61).addScaledVector(vertical,rise*.61).addScaledVector(side,rand()*.61-.39)
      const k1=mid.clone().addScaledVector(dir,length*.257).addScaledVector(vertical,rise*.12).addScaledVector(side,rand()*.35-.15)
      const end=base.clone().addScaledVector(dir,length).addScaledVector(vertical,rise).addScaledVector(side,rand()*.72-.26)
      this.limb(this.lod?[base,elbow,mid,end]:[base,elbow,k0,mid,k1,end],radius,.023,8,1.05)
      if(!this.lod){
        const spur=k0.clone().addScaledVector(dir,.23).addScaledVector(side,.29*(b%2?1:-1)).addScaledVector(vertical,-.23)
        this.section(k0,spur,.033,.013,.72,5)
      }
      // Secondary branches grow at different levels along each scaffold.
      // The sprays form loose horizontal tiers with a few pendulous tips.
      for(let j=0;j<6;j++){
        const a=theta+(j%2?1:-1)*(j<2?1.15:j<4?.88:.41)+rand()*.44-.18
        const ray=radial(a),across=radial(a+Math.PI/2)
        const h=j<2?mid:j<4?k1:end
        const len=(.81+rand()*.86)*(1.-f*.39)
        const slope=(j===0?-.29:.15)+rand()*1.32+f*.4
        const point=h.clone().addScaledVector(ray,len).addScaledVector(vertical,slope)
        const knuckle=h.clone().lerp(point,.53).addScaledVector(across,rand()*.51-.25).addScaledVector(vertical,rand()*.45-.25)
        if(!this.lod)this.limb([h,knuckle,point],.042-.003*j,.011,5,.92)
        else if(j>=2)this.section(h,point,.033,.009,.75,4)
        const light=.653+rand()*.32+.21*f
        for(let i=0;i<5;i++){
          const rot=a+(i-2)*1.07+(rand()-.5)*.8
          const branch=radial(rot)
          const length=(1.41+rand()*.943)*(1.-f*.11)
          const y=(i===0?-.92:i===1?-.36:i===2?.21:i===3?.57:.92)+rand()*.73
          const reach=branch.clone().multiplyScalar(length).setY(y)
          const width=1.852+rand()*1.21
          const span=radial(rot+Math.PI*.5).multiplyScalar(width)
          span.y=width*(rand()-.5)*.893
          const n=branch.setY(rand()*.94+.16).normalize()
          const anchor=i<2?knuckle:point
          const pigment=gray(light*mix(.771,1.18,rand()))
          const tile=(i===0||i===4?12:rand()>.5?2:0)+(this.kind%2===1||rand()>.69?1:0)
          this.leaves.spray(tile,anchor,reach,span,n,pigment,this.lod?0:i%2?.21:-.153)
          if(!this.lod&&(i===2||i===1&&j%2===0))this.twig(anchor,rot,reach,pigment,i===1||j===0)
        }
      }
    }
  }
}

interface Tree {x:number;y:number;z:number;kind:number;col:Color;matrix:Matrix4}
class Stand {
  bark:InstancedMesh
  leaf:InstancedMesh
  count=0
  private readonly order:Tree[]=[]
  private dirty=false
  constructor(rig:LightRig,shape:TreeShape['outer']|Stand,trunk:ShaderMaterial,branches:ShaderMaterial,tier=0,casters?:Group){
    const proxy=shape instanceof Stand
    const limit=proxy?(casters?shape.bark.instanceMatrix.count:256):shape.lod?1200:450
    this.bark=new InstancedMesh(proxy?shape.bark.geometry:shape.bark.geometry(),trunk,limit)
    this.leaf=new InstancedMesh(proxy?shape.leaf.geometry:shape.leaves.geometry(),branches,limit)
    this.leaf.instanceMatrix=this.bark.instanceMatrix
    this.leaf.setColorAt(0,cyan)
    const parent=casters??rig.scene
    for(const m of [this.bark,this.leaf]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage)
      m.frustumCulled=false
      m.count=0
      if(casters)m.layers.set(m===this.bark?1:2)
      else if(proxy)m.layers.enable(m===this.bark?1:2)
      if(!proxy){
        const count=m.geometry.getAttribute('position').count
        m.geometry.setAttribute('branchLevel',new Float32BufferAttribute(new Float32Array(count).fill(tier),1))
      }
      parent.add(m)
    }
    this.leaf.instanceColor!.setUsage(DynamicDrawUsage)
  }
  add(t:Tree) {
    if(this.count>=this.leaf.instanceMatrix.count)return
    // Tree transforms and tint are immutable. Avoid touching a GPU buffer
    // when the same instances are visible from a slightly different view.
    if(this.order[this.count]===t){this.count++;return}
    this.order[this.count]=t
    this.dirty=true
    this.bark.setMatrixAt(this.count,t.matrix)
    this.leaf.setColorAt(this.count,t.col)
    this.count++
  }
  show(enabled:boolean){this.leaf.visible=this.bark.visible=enabled&&this.count!==0}
  upload(visible=true){
    this.leaf.count=this.bark.count=this.count
    this.show(visible)
    if(!this.count||!this.dirty)return
    this.dirty=false
    for(const attr of [this.leaf.instanceMatrix,this.leaf.instanceColor!]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,attr.itemSize*this.count)
      attr.needsUpdate=true
    }
  }
}

export class Woodland {
  readonly trees:Tree[]
  private readonly grid:MapGrid<Tree>
  readonly layout:Planting
  readonly groups:Stand[][]=[]
  readonly canopy:Canopy
  private readonly reflected:Stand[]=[]
  private readonly distant:Tree[]=[]
  private reflectedCount=0
  readonly shadows=new Group()
  private readonly casters:Stand[][]=[]
  private readonly local:{tree:Tree;radius:number;bottom:number;top:number;bands:number}[]=[]
  private readonly frustum=new Frustum()
  private readonly vp=new Matrix4()
  private readonly fullWindow=vec()
  private readonly meshBands=vec()
  private last=vec(Infinity,0,Infinity)
  private level:Quality='auto'
  private mobile=false
  private compact=false
  private cast=true
  constructor(readonly rig:LightRig,readonly ground:Ground,t:Surfaces,atlas:Texture,renderer:WebGLRenderer,clearance:Clearance,portal:(d:number,depth:number)=>number){
    const woodVertex=windField+worldVertex.replace('vP = world.xyz;',treeBend+'vP = world.xyz;')
    const bark=rig.world(barkCode,{barkTex:t.cedar,barkDetail:t.bark},woodVertex)
    const foliage=leavesMaterial(rig,atlas)
    rig.mask.uniforms.atlas.value=atlas
    const shapes=nursery()
    this.layout=new Planting(ground,clearance,portal,shapes)
    this.trees=this.layout.trees
    this.grid=new MapGrid(this.trees,t=>t)
    for(let k=0;k<7;k++){
      this.groups[k]=shapes[k].map((s,i)=>new Stand(rig,s,bark,foliage,i))
      this.groups[k].push(new Stand(rig,shapes[k][0].outer,bark,foliage,2))
      this.casters[k]=this.groups[k].map(stand=>new Stand(rig,stand,bark,foliage,0,this.shadows))
      this.reflected.push(new Stand(rig,this.groups[k][1],bark,foliage))
    }
    rig.scene.add(this.shadows)
    // Bake exactly the stand that meets the impostor at the far boundary.
    this.canopy=new Canopy(rig,renderer,this.groups.map(([,mid])=>({leaf:mid.leaf.geometry,bark:mid.bark.geometry})),atlas,t.cedar,this.trees)
    for(const m of [bark,foliage]){
      m.defines.TREE_LOD=1
      m.uniforms.uLodWindow=this.canopy.transition
      m.uniforms.uLodEye=this.canopy.eye
      m.uniforms.uBranchBands={value:this.meshBands}
      m.vertexShader=treePhase+'uniform vec3 uLodEye,uBranchBands; attribute float branchLevel; varying vec3 vLod;\n'+
        m.vertexShader.replace('void main(){',`void main(){
          float d=length(uLodEye-(instanceMatrix[3].xyz+vec3(0.,6.,0.)));
          float blend=smoothstep(-4.,4.,d-uBranchBands.x)*(1.-uBranchBands.z)+uBranchBands.z;
          vLod=vec3(d,branchLevel>1.5?smoothstep(-6.,0.,d-uBranchBands.y):
            (branchLevel>.5?blend-1.:blend),treePhase(instanceMatrix[3].xyz));`)
    }
  }
  /** A mirror pixel covers much more of the mountain. Reuse the mid-distance
   * meshes in its foreground and the same view-dependent atlas beyond it. */
  auxiliary(active:boolean){
    this.canopy.auxiliary(active,this.reflectedCount)
    for(const levels of this.groups)for(const stand of levels)stand.show(!active)
    for(const stand of this.reflected)stand.show(active)
    const window=this.canopy.transition.value
    this.meshBands.z=active?1:0
    if(active)window.set(30,43,Math.min(303,this.fullWindow.z))
    else window.copy(this.fullWindow)
  }
  /** The shadow camera still sees every tree behind or above the player.
   * For the main pass, cull entire trees inside the instanced stands. The
   * six plane tests bound the full crown, including a wet gust and jitter. */
  focus(camera:Camera){
    camera.updateMatrixWorld()
    const planes=this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).planes
    for(const levels of this.groups)for(const stand of levels)stand.count=0
    next: for(const t of this.local){
      const {tree,radius,bottom,top,bands}=t
      for(let i=0;i<6;i++){
        const p=planes[i],n=p.normal
        // The support point of the vertical box in the normal direction.
        if(n.x*tree.x+n.z*tree.z+p.constant+n.y*(n.y<0?bottom:top)+
          (Math.abs(n.x)+Math.abs(n.z))*radius<0)continue next
      }
      const levels=this.groups[tree.kind]
      // The cached list has two metres of slack. Reject fully faded
      // stands here using the current eye, before vertex wind and masking.
      if(this.mobile){
        const eye=this.canopy.eye.value
        const d=Math.hypot(tree.x-eye.x,tree.y+6-eye.y,tree.z-eye.z)
        if(d>=this.fullWindow.y)continue
        if(d<this.meshBands.x+4)levels[0].add(tree)
        if(d>this.meshBands.x-4)levels[1].add(tree)
      }else{
        if(bands&1)levels[0].add(tree)
        if(bands&2)levels[1].add(tree)
      }
      if(bands&4)levels[2].add(tree)
    }
    for(const levels of this.groups)for(const stand of levels)stand.upload()
  }
  update(eye:Vector3,level:Quality='auto',compact=false,cast=true,mobile=false) {
    // Move the LOD bands continuously even when the list of available
    // trees has not changed. The two-metre guard band covers reuse.
    this.canopy.eye.value.copy(eye)
    this.rig.uniforms.uShadowEye.value.copy(eye)
    this.rig.uniforms.uShadowReach.value=compact?30:44
    if(eye.distanceToSquared(this.last)<3.6&&level===this.level&&compact===this.compact&&cast===this.cast&&mobile===this.mobile)return
    this.mobile=mobile
    this.canopy.simplify(mobile)
    this.cast=cast
    this.compact=compact
    this.last.copy(eye)
    this.level=level
    for(const levels of this.casters)for(const stand of levels)stand.count=0
    for(const stand of this.reflected)stand.count=0
    let n=0
    const [near,medium,far]=mobile?[10,32,148]:compact?[12,35,148]:visibility[level]
    const fine=compact?0:{low:0,auto:16,high:24,ultra:33}[level]
    const stampFrom=mobile?18:compact?19:28
    this.meshBands.set(near,fine,0)
    const begin=medium*.693
    this.fullWindow.set(begin,medium,far)
    this.canopy.clear(eye,begin,medium,far)
    this.distant.length=0
    for(const t of this.grid.nearby(eye,far)){
      const ds=(t.x-eye.x)**2+(t.z-eye.z)**2+(t.y+6-eye.y)**2
      if(ds>far*far)continue
      // Keep the reflection range at the front of the shared instance
      // buffer. Leave two metres for movement before the next rebuild.
      if(ds>305*305)this.distant.push(t)
      else if(ds>stampFrom*stampFrom)this.canopy.stamp(t.matrix,t.col,t.kind)
      if(ds<45*45)this.reflected[t.kind].add(t)
      // A crown beyond the mesh transition can still shade the near road.
      // Keep a sunward margin for the ten metres between atlas refreshes.
      if(cast&&ds>=(medium+2)**2&&ds<(compact?60:79)**2)this.casters[t.kind][1].add(t)
      if(ds>=(medium+2)**2)continue
      const bands=(ds<(near+6)**2?1:0)|(ds>(near-6)**2?2:0)|(fine&&ds<(fine+2)**2?4:0)
      if(cast){
        const levels=this.casters[t.kind]
        if(bands&1)levels[0].add(t)
        if(bands&2)levels[1].add(t)
        if(bands&4)levels[2].add(t)
      }
      const entry=this.local[n++]??={tree:t,radius:0,top:0,bottom:0,bands:0}
      const m=t.matrix.elements
      entry.tree=t
      entry.bands=bands
      entry.radius=this.layout.crowns[t.kind].radius*Math.hypot(m[0],m[2])+.76
      entry.bottom=t.y-2.3*m[5]-.25
      entry.top=t.y+25*m[5]+.25
    }
    this.local.length=n
    this.reflectedCount=this.canopy.count
    for(const t of this.distant)this.canopy.stamp(t.matrix,t.col,t.kind)
    this.canopy.upload()
    for(const stand of this.reflected)stand.upload(false)
    if(cast)for(const levels of this.casters)for(const stand of levels)stand.upload()
  }
}

const nursery=()=>Array.from({length:7},(_,kind)=>[0,1].map(l=>new TreeShape(kind,l)))

/** Deterministic planting plan, shared by the renderer and the clearance
 * tests. Generate the same seed field first so moving a pole only affects
 * the individual crowns that actually need to move. */
export class Planting {
  readonly trees:Tree[]=[]
  readonly crowns:Crown[]
  readonly stats={attempts:0,wire:0,building:0,road:0,fixture:0,wall:0,moved:0,removed:0,overTunnel:0}
  constructor(ground:Ground,clearance:Clearance,portal:(d:number,depth:number)=>number,shapes=nursery()){
    this.crowns=shapes.map(levels=>new Crown([...levels,levels[0].outer]))
    this.plant(ground)
    const field=this.trees.splice(0)
    const sight=ground.course.sample(2080)
    const occupied=new Map<number,Tree[]>()
    const axis=new Quaternion(),scale=vec(),pt=vec()
    const add=(t:Tree,x:number,y:number,z:number,s:number,sy:number)=>{
      const cx=Math.floor(x/3.15),cz=Math.floor(z/3.15)
      for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
        const neighbors=occupied.get(i*8192+j)
        if(neighbors)for(const q of neighbors)if((q.x-x)**2+(q.z-z)**2<2.85**2)return false
      }
      t.x=x;t.y=y;t.z=z
      t.matrix.compose(pt.set(x,y,z),axis,scale.set(s,sy,s))
      const k=cx*8192+cz
      const cell=occupied.get(k)
      if(cell)cell.push(t)
      else occupied.set(k,[t])
      this.trees.push(t)
      return true
    }
    const candidates=[[0,0,1,1],[1.31,0,.95,1],[2.72,.53,.96,1],[4.41,-.51,.94,1],
      [5.83,.21,1,1],[2.1,1.51,.69,.87],[6.4,1.78,.84,.88],[7.84,-1.68,.92,1],[3.3,-2.25,.67,.79]]
    for(const t of field){
      const dx=t.x-sight.x,dz=t.z-sight.z
      const offset=dx*sight.cos+dz*sight.sin
      const along=dx*sight.sin-dz*sight.cos
      if(offset<0&&offset> -34&&along> -20&&along<18)continue
      if(ground.underGallery(t.x,t.z,5.1)||ground.underPortal(t.x,t.z,1))continue
      this.stats.attempts++
      t.matrix.decompose(pt,axis,scale)
      const sx=scale.x,sy=scale.y
      const crown=this.crowns[t.kind]
      const close=ground.range(t.x,t.z)<27?ground.project(t.x,t.z):null
      let placed=false
      for(const [push,slide,width,height] of candidates){
        if(push>0&&!close)break
        const {p,side}=close??{p:sight,side:1}
        const x=t.x+side*p.cos*push+slide*p.sin
        const z=t.z+side*p.sin*push-slide*p.cos
        if(push>0&&(ground.range(x,z)<6.32||ground.nearSite(x,z,.97)||ground.underGallery(x,z,4)||ground.underPortal(x,z,1)))continue
        let y=ground.height(x,z)-.11
        if(close){
          const d=Math.abs(close.across)+push
          const h=wallHeight(p,side)
          if(h>.14&&d<8.77){
            if(d<5.21+.31*h+sx*.63)continue
            y=Math.max(y,ground.fill(p,side,d,h)-.16)
          }
        }
        // Seat flared roots into steep banks on the downhill side as well.
        if(close&&ground.range(x,z)>8.92){
          const r=.59*sx*width
          const low=Math.min(ground.height(x-r,z),ground.height(x+r,z),ground.height(x,z-r),ground.height(x,z+r))
          y=Math.min(y,Math.max(y-.81,low+.24))
        }
        const why=clearance.obstruction(x,y,z,sx*width,sy*height,crown)
        if(why){
          if(push===0)this.stats[why]++
          continue
        }
        if(add(t,x,y,z,sx*width,sy*height)){
          if(push>0)this.stats.moved++
          placed=true
          break
        }
      }
      if(!placed)this.stats.removed++
    }
    const rng=random(1414)
    for(let row=0;row<9;row++)for(let col=0;col<5;col++){
      const d=-8.46+col*4.24+rng()*1.27-.61
      const depth=5.14+row*4.35+rng()*1.63
      const {x,y,z}=pointAt(ground.course.sample(ground.course.length+42+depth),d,portal(d,depth)-.48)
      const k=row===0||rng()<.23?3+Math.floor(4*rng()):Math.floor(3*rng())
      const pal=k<3?spruce[k%2]:ground.course.id==='aoba'?spring:row<2&&col%2===0?scarlet:maple[k%3]
      const tint=new Color(pal[Math.floor(rng()*pal.length)]).multiplyScalar(.796+rng()*.192)
      axis.setFromAxisAngle(vertical,rng()*6.283)
      const size=.729+rng()*.423
      if(!clearance.obstruction(x,y,z,size,size,this.crowns[k])&&
        add({x,y,z,kind:k,col:tint,matrix:new Matrix4()},x,y,z,size,size))this.stats.overTunnel++
    }
  }
  private plant(ground:Ground){
    const r=random(61508),track=ground.course
    const cells=new Map<number,Tree[]>()
    const tree=(x:number,z:number,kind:number,scale:number,fall:number,minSpacing:number)=>{
      const cx=Math.floor(x/4),cz=Math.floor(z/4)
      for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
        const here=cells.get(i*8192+j)
        if(here?.some(t=>(t.x-x)**2+(t.z-z)**2<minSpacing**2))return
      }
      if(ground.nearSite(x,z,.68)||ground.range(x,z)<6.31)return
      const y=ground.height(x,z)-.123
      const species=kind<3?spruce[kind%2]:track.id==='aoba'?spring:fall>.5?scarlet:maple[kind%3]
      const col=new Color(species[Math.floor(r()*species.length)]).multiplyScalar(.64+.46*r())
      const s=scale*(.87+r()*.27)
      const stretch=s*(.87+r()*.28)
      const q=new Quaternion().setFromAxisAngle(vertical,r()*Math.PI*2)
      const matrix=new Matrix4().compose(vec(x,y,z),q,vec(s,stretch,s))
      const t={x,y,z,kind,col,matrix}
      this.trees.push(t)
      const key=cx*8192+cz
      if (!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(t)
    }
    // Deliberate framing at the summit. There is clear air to the east.
    for(const [s,d,k,h,a] of [[20.3,15.56,5,1.23,1],[28.4,13.52,6,.85,0],[34,9.69,1,1.28,0],
      [41,8.81,4,1.21,1],[52,9.65,3,1.16,0],[-10,8.24,6,1.05,0],[39,-7.5,4,1.33,1],
      [30,-10.81,1,1.42,0],[24,-12,4,1.07,1],[-16,-8.31,2,1.02,0]]){
      const p=pointAt(track.sample(s),d)
      tree(p.x,p.z,k,h,a,1)
    }
    for(let band=0;band<17;band++)for(const side of [-1,1]){
      for(let s=-49+r()*5;s<track.length+81;s+=band===0?3.1+r()*5.8:2.7+r()*3.9){
        const p=track.sample(s)
        const d=6.9+band*4.35+(r()-.31)*(band===0?2.8:6)
        const pos=pointAt(p,d*side)
        const forest=track.id==='aoba'?.15:forestSection(s)
        const open=clearing(s)
        if(open>.42&&side*p.cos>.31&&r()<open*.984)continue
        if(track.id==='aoba'&&side*p.cos>.32&&band<7&&r()<.79)continue
        if(s<39&&s>-18&&side===1)continue
        if(band===0&&r()>.75+forest*.22)continue
        const kind=r()<.36+.53*forest?Math.floor(r()*3):3+Math.floor(r()*4)
        const fall=r()+noise(pos.x*.039,pos.z*.039)*.46>.823?1:0
        tree(pos.x,pos.z,kind,(.69+r()*.56)*(1-.14*open),fall,3.13)
      }
    }
    for(let i=0;i<16900;i++){
      const x=-139+r()*845,z=-965+r()*1090
      if(ground.range(x,z)<60)continue
      const kind=r()<.52?Math.floor(r()*3):3+Math.floor(r()*4)
      tree(x,z,kind,.87+r()*.58,r()>.89?1:0,3.84)
    }
  }
}

