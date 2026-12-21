import {
  Camera, Frustum, Sphere, Color, IcosahedronGeometry, Matrix4, Mesh, Quaternion,
  Texture, Vector3, BufferGeometry, Float32BufferAttribute, InstancedMesh, DynamicDrawUsage,
} from 'three'
import {CUT_IN, RUNOUT,clamp,random,mix,smooth,pointAt, type Station} from '../sim/course'
import {MapGrid} from './spatial'
import {Batch,vec,asVec} from './geometry'
import {Ground,noise,forestSection,wallHeight,clearing,excluded,byGallery} from './ground'
import {Sprays,leavesMaterial} from './trees'
import {LightRig,type Surfaces} from './light'
import type {Clearance} from './clearance'

const stoneGL=/* glsl */ `
  uniform sampler2D rock,gravel,crag;
  void main(){
    vec3 n=normalize(vN);
    vec3 w=pow(abs(n),vec3(4.));
    w/=max(.0001,w.x+w.y+w.z);
    vec3 pos=stoneUV(crag,vP*.41,n,w,cameraPosition-vP,.024);
    vec3 stone=stoneDiffuse(pos,vP*.41,w,rock);
    vec3 grain=texture2D(gravel,(vP.xz+vP.y*.43)*1.12).rgb;
    vec3 base=mix(stone*vC,grain*.82,.28);
    float moss=smoothstep(.37,.88,n.y*.44+noise2(vP.xz*.73)*.7);
    vec3 col=mix(base,base*vec3(.47,.78,.238),moss);
    n=stoneNormal(n,pos,vP*.41,w,crag,1.12);
    gl_FragColor=vec4(lit(col*(1.-.29*uWet),vP,n,.734,0.),1.);
  }`

function stone(key:number,detail=4){
  const g=new IcosahedronGeometry(1,detail)
  const vert=g.getAttribute('position')
  const c=new Color(), colors=[]
  for(let i=0;i<vert.count;i++){
    const v=vec().fromBufferAttribute(vert,i)
    const weather=noise(v.x*2.5+v.z*.6+key,v.y*2.3+key)*.166+.08*noise(v.x*3.42,v.z*3.42+key)
    v.y+=v.z*.171
    v.x+=v.y*.16
    for(const a of ['x','y','z'] as const)v[a]=Math.sign(v[a])*Math.pow(Math.abs(v[a]),.72)
    v.multiplyScalar(1+weather-.049*Math.abs(noise(v.x*5+key,v.y*4.8-v.z*3.3)))
    vert.setXYZ(i,v.x,v.y,v.z)
    c.setScalar((.34+.47*clamp(v.y+.55))*(.91+weather))
    colors.push(c.r,c.g,c.b)
  }
  g.setAttribute('color',new Float32BufferAttribute(colors,3))
  g.computeBoundingSphere()
  g.computeVertexNormals()
  // Partial smoothing keeps fractures sharp without a flat polygonal silhouette.
  const normal=g.getAttribute('normal')
  for(let i=0;i<normal.count;i++){
    const p=vec().fromBufferAttribute(vert,i).normalize()
    p.lerp(vec().fromBufferAttribute(normal,i),.58).normalize()
    normal.setXYZ(i,p.x,p.y,p.z)
  }
  return g
}

export function shoulder(ground:Ground,p:Station,d:number){
  const a=pointAt(p,d)
  const r=Math.abs(d)
  const h=wallHeight(p,Math.sign(d))
  if(h>.25&&r<7.38+h*.31)return ground.fill(p,Math.sign(d),r,h)
  if(r>7.5) return ground.height(a.x,a.z)
  const y=a.y
  if(r<4.36)return y
  if(r<=5.21)return y-.016
  const factor=r<5.72?.32*(r-5.21)/.51:r<6.86?.32+.35*(r-5.72)/1.14:.67+.33*(r-6.86)/1.54
  return mix(y-.02,ground.height(a.x,a.z)-.12,factor)
}

// Alternate indices share all vertex attributes. Each upright spray is
// one quad. Shuffle complete quads with a separate seed so shorter draws
// thin both banks evenly without changing placement or desktop order.
function mobileIndices(batch:Sprays,floor:boolean,seed:number){
  const mobile=new Batch()
  const rand=random(seed)
  const source=batch.indices
  for(let i=0;i<source.length;i+=6){
    const start=source[i]
    // Only creased litter shares a vertex row between successive quads.
    // Skip the 4 mm crease and join its endpoints directly.
    if(source[i+6]===start+2)i+=6
    const end=source[i]+2
    mobile.quad(start,start+1,end+1,end)
  }
  const indices=mobile.indices
  if(!floor)for(let i=6;i<indices.length;i+=6){
    const j=6*Math.floor(rand()*(i/6+1))
    for(let k=0;k<6;k++){
      const value=indices[i+k]
      indices[i+k]=indices[j+k]
      indices[j+k]=value
    }
  }
  return new BufferGeometry().setIndex(indices).index!
}
type Patch={p:Vector3;plants:Mesh;floor:Mesh;original:BufferGeometry['index'][];mobile:BufferGeometry['index'][]}
type Boulder={p:Vector3;matrix:Matrix4;kind:number;reach:number;bounds:Sphere}

// Patches are batched along the road. Most plants can't be seen beyond the
// next bank, so only the nearby stretches are submitted to the GPU.
export class Understory {
  readonly loose:{s:number;d:number;size:number;angle:number;color:number}[]=[]
  private patches:Patch[]=[]
  private stones:InstancedMesh[]=[]
  private facets:BufferGeometry[][]=[]
  private readonly grid:MapGrid<Boulder>
  private readonly frustum=new Frustum()
  private readonly vp=new Matrix4()
  private mobile=false
  private current=vec(-9999,-9999,-9999)
  constructor(rig:LightRig,ground:Ground,t:Surfaces,atlas:Texture,clearance:Clearance){
    const boulders:Boulder[]=[]
    const branches=leavesMaterial(rig,atlas)
    const rock=rig.surface(stoneGL,{rock:t.rock,gravel:t.verge,crag:t.crag})
    for(let i=0;i<5;i++){
      const m=new InstancedMesh(stone(i),rock,290)
      m.frustumCulled=false
      m.layers.enable(1)
      m.instanceMatrix.setUsage(DynamicDrawUsage)
      rig.scene.add(m)
      this.stones.push(m)
      // All views use the same instances, weathering and sculpting seed.
      // Lower-resolution reflections only need the boulder's silhouette.
      this.facets.push([m.geometry,stone(i,1)])
    }
    for(const [,coarse] of this.facets){
      const mesh=new InstancedMesh(coarse,rock,290)
      mesh.frustumCulled=false
      mesh.layers.enable(1)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      rig.scene.add(mesh)
      this.stones.push(mesh)
    }
    const course=ground.course,rand=random(49012)
    const green=[0x6c8139,0x5c763b,0x5c742c,0x738844,0x829438,0x788242,0x536e34,0x7c903a]
    const golden=[0xae8d41,0xad8d39,0x838038,0x937733,0x989747]
    const fallen=[0xb25516,0xb98224,0x82421a,0x898044,0x932e10,0xe4a02c,0x522306,0x9c691f,0xa84819]
    const pick=(palette:number[])=>palette[Math.floor(rand()*palette.length)]
    const r=Math.PI*2
    const up=vec(0,1,0)
    const base=vec(),normal=vec(),growth=vec(),across=vec(),tint=new Color()
    const skip=(s:number,side:number)=>excluded(s,side)||(s>-12&&s<7&&side<0)||byGallery(s,1)||s>course.length+30
    let seed=0
    for(let start=-CUT_IN;start<course.length+RUNOUT;start+=44){
      const plants=new Sprays(),floor=new Sprays()
      const end=Math.min(start+44,course.length+RUNOUT)
      for (const side of [-1,1]){
        for(let s=start;s<end;s+=.24+rand()*.21){
          const p=course.sample(s)
          const forest=forestSection(s)
          const cover=clamp(.51+.74*noise(p.x*.1,p.z*.1)+forest*.18)
          const hwall=wallHeight(p,side)
          const gate=skip(s,side)
          const wild=rand()<.17
          const dry=rand()>.85 || cover<.18
          const kind=wild?9:8
          if(!gate&&(hwall<.2||rand()<.133)){
            const d=side*(hwall>.12?4.49+rand()*.041:4.71+rand()*.54)
            base.copy(pointAt(p,d));base.y-=.047
            const h=(.13+.38*rand()+.39*cover)*(hwall>.12?.32:1)
            const width=Math.min(h*(.83+rand()*.833),2*(Math.abs(d)-4.413-h*.33))
            for(let i=0;i<3;i++){
              const a=i*2.09+rand()
              tint.setHex(pick(dry?golden:green)).multiplyScalar(.66+.65*rand())
              normal.set(Math.sin(a),.76,Math.cos(a)).normalize()
              across.set(-Math.cos(a),0,Math.sin(a)).multiplyScalar(width)
              growth.set(.33*Math.sin(a),.82+rand()*.31,.33*Math.cos(a)).multiplyScalar(h)
              plants.spray(kind,base,growth,across,normal,tint)
            }
          }
          if(!gate && rand()<.47){
            const d=side*(4.015+rand()*.052)
            base.copy(pointAt(p,d,-.008))
            const a=rand()*r
            const size=(.055+.156*rand())*(.48+cover)
            growth.set(Math.sin(a)*.41,.97,Math.cos(a)*.44).multiplyScalar(size)
            across.set(p.sin,.04,-p.cos).multiplyScalar(size*1.34)
            tint.setHex(pick(dry?golden:green))
            floor.spray(8,base,growth,across,up,tint)
          }
          if(!gate || rand()>.65){
            // Broken leaves are thin enough to sit flush on banked asphalt.
            const amount=1+Math.floor((.4+noise(s*.16,side*392)*.65+forest*.67)*7)
            for(let i=0;i<amount;i++){
              const d=side*(3.99-Math.pow(rand(),3.8)*(.57+1.94*cover))
              const a=rand()*r, len=.065+rand()*.108
              const forward=vec(p.sin,p.grade,-p.cos),cross=vec(p.cos,p.bank,p.sin)
              growth.copy(forward).multiplyScalar(Math.cos(a)).addScaledVector(cross,Math.sin(a)).multiplyScalar(len)
              across.copy(cross).multiplyScalar(Math.cos(a)).addScaledVector(forward,-Math.sin(a)).multiplyScalar(len)
              base.copy(pointAt(p,d,.0061+rand()*.005)).addScaledVector(forward,rand()*.39)
              growth.y+=rand()*.026
              tint.setHex(pick(fallen)).multiplyScalar(.53+rand()*.58)
              // Keep compacted litter in the verge mesh. The dry leaves
              // closer to the driving line have individual physical poses.
              if(!gate&&Math.abs(d)<3.27)this.loose.push({s,d,size:len,angle:a,color:tint.getHex()})
              else floor.spray(15,base,growth,across,up,tint,-.004)
            }
          }
        }
        for(let j=0;j<8;j++)for(let s=start+rand();s<end;s+=j<2?.49*rand()+.37:.9+rand()*1.36){
          const p=course.sample(s)
          const hwall=wallHeight(p,side)
          const crest=4.65+.31*hwall
          const d=Math.max(hwall>.12?crest+.48:0,5.24+rand()*1.1+j*1.93)*side
          base.copy(pointAt(p,d))
          const cover=noise(base.x*.182,base.z*.17)
          const high=side*p.cos<-.14
          if(ground.nearSite(base.x,base.z,.7)||ground.underGallery(base.x,base.z,1.8)||
            ground.underPortal(base.x,base.z,1)||(j>3&&ground.range(base.x,base.z)<6.56))continue
          if(cover<-.19&&rand()>.4)continue
          base.y=shoulder(ground,p,d)
          const tall=rand()>.54
          const kind=rand()<.26?10:rand()<.38?11:tall?14:8
          const height=kind===14?.95+rand()*1.79:kind===11?.55+rand()*.89:kind===10?.46+rand()*.67:.32+rand()*.69
          const size=Math.min(height*(.82+rand()*.55+.25*cover)*(j>=2?1.3:.95),
            Math.max(.56,(Math.abs(d)-4.27)*.81))
          const w=size*(.85+rand()*.69)
          base.y-=size*.081+.047
          if(j===0&&Math.abs(base.y-p.y)<.44&&size>1.5)base.y-=.25
          const n=kind===14?6:3
          const c=pick(rand()>.84?golden:green)
          for(let i=0;i<n;i++){
            const angle=rand()*.69+r*i/n
            const u=Math.sin(angle),v=Math.cos(angle)
            const lean=kind===14?.41+.71*rand():.28+rand()*.4
            growth.set(u*lean,.62+.42*rand(),v*lean).multiplyScalar(size)
            across.set(-v,.24-rand()*.48,u).multiplyScalar(w)
            normal.set(u,.36+rand()*.81,v).normalize()
            tint.setHex(c).multiplyScalar(.48+.63*rand())
            const cross=Math.abs(across.x*p.cos+across.z*p.sin)*.5
            const drift=side*(growth.x*p.cos+growth.z*p.sin)
            const margin=Math.abs(d)-Math.max(hwall>.12?crest+.085:4.476,4.476)
            if(cross>margin)across.multiplyScalar(margin/cross)
            if(drift<0&&-drift>margin*.7)growth.addScaledVector(vec(p.cos,0,p.sin),side*(-drift-margin*.7))
            planted: {
              const radius=Math.max(Math.hypot(growth.x,growth.z),.03)+Math.hypot(across.x,across.z)*.5
              const mid=base.y+growth.y*.5
              for(const a of clearance.nearby(base.x,base.z)){
                if(a.kind==='road'||a.kind==='wall')continue
                if(mid+growth.y*.72<a.bottom||base.y>a.top)continue
                if((a.x-base.x)**2+(a.z-base.z)**2<(a.radius+radius)**2)break planted
              }
              plants.spray(kind,base,growth,across,normal,tint)
            }
          }
          if((j>0||hwall<.43)&&rand()<(high?.365:.097)){
            const a=rand()*6.28
            const q=new Quaternion().setFromAxisAngle(up,a)
            const dim=(.125+rand()**2*1.42)*(j>1?1.68:.61)
            const center=base.clone()
            const extent=Math.min(Math.abs(d)-4.72,dim*(1.08+rand()*.81))
            center.y+=dim*.066
            const mat=new Matrix4().compose(center,q,vec(extent,dim*(.64+.94*rand()),extent*.82))
            const model=seed++%5
            const shape=this.stones[model].geometry
            const sphere=shape.boundingSphere!.clone().applyMatrix4(mat)
            const {x,y,z}=sphere.center
            if(!clearance.collides(x,y,z,sphere.radius+.04,sphere.radius)){
              const reach=Math.max(14,sphere.radius*37)
              const bounds=sphere.union(this.facets[model][1].boundingSphere!.clone().applyMatrix4(mat))
              boulders.push({bounds,p:center,matrix:mat,kind:model,reach})
            }
          }
        }
      }
      const a=plants.add(rig.scene,branches,2)
      const b=floor.add(rig.scene,branches)
      this.patches.push({p:asVec(course.sample((end+start)*.5)),plants:a,floor:b,
        original:[a.geometry.index,b.geometry.index],mobile:[mobileIndices(plants,false,seed+1),mobileIndices(floor,true,seed+1)]})
    }
    this.grid=new MapGrid(boulders,b=>b.p)
  }
  auxiliary(enabled:boolean){
    for(let i=0;i<this.facets.length;i++)this.stones[i].geometry=this.facets[i][enabled?1:0]
  }
  private cover=true
  private low=false
  update(eye:Vector3,low:boolean,cover=true,mobile=false,camera?:Camera){
    if(!mobile&&!this.mobile&&this.low===low&&this.cover===cover&&eye.distanceToSquared(this.current)<2.6)return
    if(camera){
      camera.updateMatrixWorld()
      this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    }
    this.cover=cover
    this.low=low
    this.current.copy(eye)
    for(const batch of this.patches){
      if(mobile!==this.mobile){
        const [plants,floor]=mobile?batch.mobile:batch.original
        batch.plants.geometry.setIndex(plants)
        batch.floor.geometry.setIndex(floor)
        batch.plants.geometry.setDrawRange(0,Infinity)
      }
      const d=batch.p.distanceToSquared(eye)
      batch.plants.visible=cover&&d<(low?6800:14900)
      batch.floor.visible=cover&&d<(low?3100:5330)
      if(mobile&&batch.plants.visible){
        const g=batch.plants.geometry
        const density=1-.55*smooth(30,82,Math.sqrt(d))
        g.setDrawRange(0,6*Math.round(g.index!.count/6*density))
      }
    }
    this.mobile=mobile
    for(const mesh of this.stones)mesh.count=0
    for(const b of this.grid.nearby(eye,low?80:114)){
      if(camera&&!this.frustum.intersectsSphere(b.bounds))continue
      const distance=b.p.distanceToSquared(eye)
      if(distance>(low?6300:12900))continue
      // Only simplify the small silhouettes. A large crag can still fill
      // much of the image at the far end of the same grid cell.
      const detailed=cover&&distance<b.reach*b.reach*(low?1:4)
      const mesh=this.stones[b.kind+(detailed?0:this.facets.length)]
      if(mesh.count<mesh.instanceMatrix.count)mesh.setMatrixAt(mesh.count++,b.matrix)
    }
    for(const mesh of this.stones){
      mesh.visible=mesh.count>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
      mesh.instanceMatrix.needsUpdate=true
    }
  }
}
