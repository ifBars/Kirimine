import {
  Color,DoubleSide,DynamicDrawUsage,Euler,InstancedMesh,Matrix4,PlaneGeometry,
  Quaternion,ShaderMaterial,Texture,Vector3,
} from 'three'
import {pointAt,random,smooth} from '../sim/course'
import type {Vehicle} from '../sim/types'
import {Batch,vec} from './geometry'
import {Ground,byGallery,excluded} from './ground'
import type {LightRig} from './light'
import {leavesMaterial,type Woodland} from './trees'
import {advect,createLeaf,floorUnder,stir,wakeOf,type Leaf,type LeafSeed} from './leaf-motion'

const extent=15,limit=2048
type Source=LeafSeed & {y:number}
type Layer={seeds:LeafSeed[];sources:Source[]}
type Fall=Leaf & {matrix?:Matrix4;tint:Color;fromTree:boolean}
type Patch={leaves:Fall[];next:number;rng:()=>number;layer:Layer}

// Two folds give each maple a midrib and a cupped edge. The atlas used
// by the forest and its stationary litter also supplies the vein pigment.
function surface(){
  const g=new Batch()
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
    const x=(i-1)*.5,z=(1-j)*.5
    const a=g.point(vec(x,.091*x*x+.116*z*z+.033*x*z,z),.751+i*.124,.001+j*.124)
    if(i&&j)g.quad(a-4,a-3,a,a-1)
  }
  return g.geometry()
}

function contact(){
  return new ShaderMaterial({
    transparent:true,side:DoubleSide,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-1,
    vertexShader:`varying vec2 q; varying float a;
      void main(){
        a=instanceColor.r;
        q=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 q; varying float a;
      void main(){
        float edge=1.-smoothstep(.04,1.,dot(q,q));
        gl_FragColor=vec4(.007,.005,.002,edge*edge*a);
      }`,
  })
}

/** Road-space cells keep a fixed amount of live simulation around the
 * player. Only actual maple canopies can emit, and the pressure wake
 * lifts the existing verge litter without leaving a duplicate on the road. */
export class Autumn {
  disable(){
    this.blades.visible=this.shadows.visible=false
    this.live.clear()
    this.last=Infinity
    this.stats.visible=0
  }
  private readonly layers=new Map<number,Layer>()
  private readonly live=new Map<number,Patch>()
  private readonly blades:InstancedMesh
  private readonly shadows:InstancedMesh
  private readonly matrix=new Matrix4()
  private readonly place=new Vector3()
  private readonly scale=new Vector3()
  private readonly rotate=new Quaternion()
  private readonly tilt=new Quaternion()
  private readonly curve=new Euler()
  private readonly normal=new Vector3()
  private readonly up=vec(0,1,0)
  private readonly dark=new Color()
  private last=Infinity
  readonly stats={sources:0,loose:0,kicked:0,airborne:0,settled:0,visible:0}

  constructor(private rig:LightRig,private ground:Ground,trees:Woodland,atlas:Texture,seeds:LeafSeed[]){
    const layerAt=(s:number)=>{
      const k=Math.floor(s/extent)
      if(!this.layers.has(k))this.layers.set(k,{seeds:[],sources:[]})
      return this.layers.get(k)!
    }
    for(const seed of seeds)layerAt(seed.s).seeds.push(seed)
    this.stats.loose=seeds.length
    const rng=random(891162),pt=vec(),tint=new Color()
    // Start each free flight on an actual spray of leaves. Test projected
    // height against the hillside to skip low branches behind a road cut.
    for(const tree of trees.trees){
      if(tree.kind<3||ground.range(tree.x,tree.z)>16)continue
      const position=trees.groups[tree.kind][0].leaf.geometry.attributes.position
      for(let i=0;i<10;i++){
        const idx=2*Math.floor(rng()*(position.count/2))
        pt.fromBufferAttribute(position,idx).lerp(this.place.fromBufferAttribute(position,idx+1),.5)
        pt.applyMatrix4(tree.matrix)
        const sample=ground.project(pt.x,pt.z)
        if(!sample||Math.abs(sample.across)>10.8)continue
        const {p,across:d,side}=sample
        if(byGallery(p.s,9)||excluded(p.s,side)||pt.y<floorUnder(ground,p,d)+1.62||pt.y>p.y+19)continue
        tint.copy(tree.col).lerp(this.dark.setHex(rng()<.55?0xc66016:0xe6ae33),.32+rng()*.36)
        layerAt(p.s).sources.push({s:p.s,d,size:.103+.063*rng(),color:tint.getHex(),y:pt.y,angle:Math.PI*2*rng()})
        this.stats.sources++
      }
    }
    const scatter=leavesMaterial(rig,atlas)
    this.blades=new InstancedMesh(surface(),scatter,limit)
    this.shadows=new InstancedMesh(new PlaneGeometry(1,1).rotateX(-Math.PI*.5),contact(),limit)
    for(const m of [this.blades,this.shadows]){
      m.frustumCulled=false
      m.count=0
      m.setColorAt(0,this.dark)
      m.instanceColor!.setUsage(DynamicDrawUsage)
      m.instanceMatrix.setUsage(DynamicDrawUsage)
      rig.scene.add(m)
    }
  }
  private add(patch:Patch,seed:LeafSeed|Source,y?:number){
    const p=this.ground.course.sample(seed.s)
    const floor=floorUnder(this.ground,p,seed.d)
    const l:Fall={...createLeaf(seed,floor,patch.rng),tint:new Color(seed.color),fromTree:y!==undefined}
    if(y!==undefined){
      l.y=y
      l.air=true
      l.spin=patch.rng()*3-1.5
      l.rest=0
    }
    patch.leaves.push(l)
    return l
  }
  private drop(patch:Patch,time:number,age:number,wet:number,rain:number){
    const list=patch.layer.sources
    if(!list.length)return
    const hit=list[Math.floor(patch.rng()*list.length)]
    const l=this.add(patch,hit,hit.y)
    // Populate a newly streamed stretch at mixed phases. This only runs
    // once per cell, never when changing viewpoints or opening photo mode.
    for(let t=age;t>0&&l.air;t-=.1)advect(l,this.ground,time-t,Math.min(.1,t),wet,rain)
  }
  private stream(s:number,t:number,wet:number,rain:number){
    const center=Math.floor(s/extent)
    if(Math.abs(this.last-center)>5)this.live.clear()
    if(this.last===center)return
    this.last=center
    for(const index of this.live.keys())if(Math.abs(center-index)>6)this.live.delete(index)
    for(let i=center-6;i<=center+6;i++){
      const layer=this.layers.get(i)
      if(!layer||this.live.has(i))continue
      const rng=random(859241+2341*i)
      const patch:Patch={leaves:[],next:t+rng()*1.2,rng,layer}
      this.live.set(i,patch)
      for(const seed of layer.seeds)this.add(patch,seed)
      const count=Math.min(12,Math.ceil(layer.sources.length*.7))
      for(let j=0;j<count;j++)this.drop(patch,t,rng()*10.4,wet,rain)
    }
  }
  private put(l:Fall,fade:number){
    const cards=this.blades,shadow=this.shadows
    if(cards.count>=limit||fade<.02)return
    const mat=fade===1&&l.matrix?l.matrix:this.matrix
    if(!l.matrix||l.air||fade!==1){
      const p=this.ground.course.sample(l.s),v=pointAt(p,l.d)
      const h=l.y-l.terrain,size=l.size*fade
      this.normal.set(-p.cos*p.bank-p.sin*p.grade,1,p.cos*p.grade-p.sin*p.bank).normalize()
      this.tilt.setFromUnitVectors(this.up,this.normal)
      this.rotate.setFromEuler(this.curve.set(l.pitch,l.angle,l.roll,'YXZ')).premultiply(this.tilt)
      const clearance=.43*size*(Math.abs(this.rotate.x)+Math.abs(this.rotate.z))
      this.place.set(v.x,Math.max(l.y,l.terrain+clearance)+.0065,v.z)
      this.scale.set(size,size*1.8,size)
      mat.compose(this.place,this.rotate,this.scale)
      if(!l.air&&!l.matrix&&fade===1)l.matrix=mat.clone()
      if(l.air&&h<.48&&Math.abs(l.d)<4&&shadow.count<limit){
        const sun=this.rig.uniforms.uSun.value
        this.place.y=l.terrain+.004
        this.place.addScaledVector(sun,-h*(this.rig.night?0:1.7))
        this.place.y=l.terrain+.004-(this.normal.x*(this.place.x-v.x)+this.normal.z*(this.place.z-v.z))/this.normal.y
        const width=size*(1.4+h*2.2)
        this.scale.set(width,1,width)
        shadow.setMatrixAt(shadow.count,this.contactMatrix.compose(this.place,this.tilt,this.scale))
        shadow.setColorAt(shadow.count++,this.dark.setScalar(.46*(1-smooth(0,.48,h))))
      }
    }
    cards.setMatrixAt(cards.count,mat)
    cards.setColorAt(cards.count++,l.tint)
  }
  private readonly contactMatrix=new Matrix4()
  update(car:Vehicle,other:Vehicle|undefined,time:number,dt:number,low:boolean){
    const u=this.rig.uniforms,wet=u.uWet.value,rain=u.uRain.value
    const a=wakeOf(car,wet),b=other?wakeOf(other,wet):null
    const span=low?36:67
    this.stream(car.s,time,wet,rain)
    this.blades.count=this.shadows.count=this.stats.airborne=0
    for(const patch of this.live.values()){
      const {leaves,layer,rng}=patch
      if(dt>0&&layer.sources.length&&patch.next<=time){
        const period=1.05+3.59/(1+layer.sources.length*.29)
        patch.next=time+period*(.31+1.32*rng())*(1-.32*rain)
        if(leaves.length<layer.seeds.length+30)this.drop(patch,time,0,wet,rain)
      }
      for(let i=leaves.length-1;i>=0;i--){
        const l=leaves[i]
        if(dt>0){
          if(!l.air&&(a&&stir(l,a)||b&&stir(l,b))){
            this.stats.kicked++
            l.matrix=undefined
          }
          const was=l.air
          if(was){
            for(let remaining=Math.min(.166,dt);remaining>1e-6;remaining-=1/60){
              advect(l,this.ground,time-remaining,Math.min(1/60,remaining),wet,rain)
            }
            if(!l.air)this.stats.settled++
          }else if(l.fromTree||l.rest<1)l.rest+=dt
          if(l.rest>900||l.fromTree&&!l.air&&l.rest>32){leaves.splice(i,1);continue}
        }
        const ds=Math.abs(car.s-l.s)
        if(ds>span)continue
        if(l.air)this.stats.airborne++
        const size=(1-smooth(span-14,span,ds))*(l.fromTree?1-smooth(24,32,l.rest):1)
        this.put(l,size)
      }
    }
    for(const m of [this.blades,this.shadows]){
      m.visible=m.count>0
      for(const attr of [m.instanceMatrix,m.instanceColor!]){
        attr.clearUpdateRanges()
        if(m.count){
          attr.addUpdateRange(0,m.count*attr.itemSize)
          attr.needsUpdate=true
        }
      }
    }
    this.stats.visible=this.blades.count
  }
}
