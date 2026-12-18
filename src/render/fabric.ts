import {
  BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, Group, Matrix4, Mesh,
  Quaternion, Vector2, Vector3, type MeshStandardMaterial,
} from 'three'
import {clamp} from '../sim/course'
import type {LightRig} from './light'
import {windAt} from './wind'

const {abs,sin,sqrt}=Math
type Pose=(world:Matrix4,t:number,rain:number,wet:number)=>void
type Point={rest:Vector3,p:Vector3,n:Vector3,indices:number[]}

// Wind is sampled in world space, but the shop at the bottom of the pass
// faces the opposite direction. Project it onto the local lintel and facade.
function gust(world:Matrix4,x:number,z:number,t:number,rain:number,out:Vector2){
  const e=world.elements
  const w=windAt(e[12]+e[0]*x+e[8]*z,e[14]+e[2]*x+e[10]*z,t,rain,out)
  return out.set(w.x*e[0]+w.y*e[2],w.x*e[8]+w.y*e[10])
}

// The noren shares a batch with all the printed surfaces, the shide with
// painted timber and rope. Weld only the duplicates of the original sheets.
// Their corner colours, UV seams and the rest of each batch remain intact.
function readPoints(mesh:Mesh,source:BufferGeometry,noren:boolean){
  const {position,uv,color}=source.attributes
  const list=new Map<string,Point>(),p=new Vector3()
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).multiply(mesh.scale).add(mesh.position)
    if(noren){
      // The two indigo glyphs on the original 2048 × 1536 print atlas.
      const u=uv.getX(i)*2048,v=uv.getY(i)*1536
      if(v<270||v>540||!((u>12&&u<272)||(u>288&&u<544)))continue
      if(p.y<1.8||p.y>2.36||p.z<-.75||p.z>-.66||p.x< -2.03||p.x>.13)continue
    }else{
      // Five folded paper sheets on the curved shimenawa. The narrower
      // golden tassels alternate with these, on the half-spacing.
      if(p.y<2.05||p.y>2.52||p.z< -1.37||p.z> -1.21||color.getZ(i)<.72*color.getX(i))continue
      const j=Math.round(p.x/(1.415*.342)),t=j*.342
      const x=p.x-1.415*t,y=p.y-2.387-.244*t*t,z=p.z+1.32+.092*t*t
      if(abs(j)>2||x<-.04||x>.18||y<-.33||y>.02||z<-.001||z>.11)continue
    }
    const key=p.x+','+p.y+','+p.z
    const old=list.get(key)
    if(old)old.indices.push(i)
    else list.set(key,{rest:p.clone(),p:p.clone(),n:new Vector3(),indices:[i]})
  }
  return [...list.values()]
}

function curtain(points:Point[]):Pose|undefined {
  // Recreate each 15×7 vertex grid from the rest coordinates, independent
  // of primitive ordering and the split vertices at each colour seam.
  const cols=15,rows=7,size=cols*rows
  const grid:Point[]=[],links=new Float32Array(4*size),weft=new Float32Array(4*size)
  if(points.length!==4*size)return
  for(const a of points){
    const {x,y}=a.rest
    const panel=Math.round((x+1.763-.016*(2.359-y)/.49)/.535)
    const middle=-1.763+.535*panel
    const row=Math.round((2.359-y)*6/.49)
    const col=Math.round((x-middle-.016*row/6)*14/.519)+7
    if(panel<0||panel>3||row<0||row>=rows||col<0||col>=cols)return
    const i=panel*size+row*cols+col
    if(grid[i])return
    grid[i]=a
  }
  for(let start=0;start<grid.length;start+=size){
    // Thread the top hem through the two 66 mm wide suspension tabs. Ease
    // the original corrugations into their centres over the adjacent row.
    for(let j=0;j<=1;j++)for(let c=0;c<cols;c++){
      const a=grid[start+j*cols+c]
      const near=abs(abs(c-7)-5)
      const grip=(near===0?1:near===1?.53:0)*(j===0?1:.23)
      a.rest.z+=(-.705-a.rest.z)*grip
      a.p.copy(a.rest)
    }
    for(let i=cols;i<size;i++){
      const p=grid[start+i].rest
      links[start+i]=p.distanceToSquared(grid[start+i-cols].rest)
      if(i%cols)weft[start+i]=p.distanceToSquared(grid[start+i-1].rest)
    }
  }

  const wind=new Vector2(),across=new Vector3(),up=new Vector3()
  return (world,time,rain,wet)=>{
    // Larger slow deflection under pressure, followed by a little free
    // ripple at the hem. Water adds mass and damps the faster mode first.
    const load=1-.39*wet-.19*rain
    const flutter=load*(1-.54*wet)
    for(let panel=0;panel<4;panel++){
      const start=panel*size
      const x=grid[start+7].rest.x
      for(let r=1;r<rows;r++){
        const f=r/6
        const t=time-.23*f
        gust(world,x,-.703,t,rain,wind)
        const speed=clamp(wind.length()*.43)
        const phase=t*2.73+1.34*panel+wind.x*.35
        const pressure=.0138*wind.y+(.0028+.0075*speed)*sin(phase)
        const billow=(.0019+.0046*speed)*flutter*f*f
        const lateral=.0022*wind.x+.0016*sin(phase-.81)
        const sway=clamp(lateral*load,-.0025,.0025)*f
        const bend=pressure*load*f*(.42+.58*f)
        for(let c=0;c<cols;c++){
          const i=start+r*cols+c
          const {rest,p}=grid[i],above=grid[i-cols].p
          const u=(c-7)/7
          p.x=rest.x+sway
          p.z=rest.z+bend+billow*(sin(5.32*t+.83*panel+1.68*u)+.52*u*sin(phase+u))
          // Solve the hanging height instead of stretching the warp yarn.
          const dx=p.x-above.x,dz=p.z-above.z
          p.y=above.y-sqrt(Math.max(0,links[i]-dx*dx-dz*dz))
        }
        // Let a fold take up width as it deepens. Work outwards from the
        // centre, keeping a little transverse compliance at the selvedge.
        const mid=start+r*cols+7
        for(let side=-1;side<=1;side+=2)for(let k=1;k<=7;k++){
          const i=mid+k*side
          const p=grid[i].p,next=grid[i-side].p,above=grid[i-cols].p
          const dy=p.y-next.y,dz=p.z-next.z
          const span=weft[side<0?i+1:i]-dy*dy-dz*dz
          p.x+=clamp(next.x+side*sqrt(Math.max(0,span))-p.x,-.0025,.0025)
          p.y=above.y-sqrt(Math.max(0,links[i]-(p.x-above.x)**2-(p.z-above.z)**2))
        }
      }
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
        const i=start+r*cols+c
        across.subVectors(grid[c===14?i:i+1].p,grid[c===0?i:i-1].p)
        up.subVectors(grid[r===0?i:i-cols].p,grid[r===6?i:i+cols].p)
        grid[i].n.crossVectors(across,up).normalize()
      }
    }
  }
}

function paper(points:Point[]):Pose|undefined{
  // Folded paper is appreciably stiffer. Each flap pivots on its real top
  // edge, including the two hidden return folds between the visible tabs.
  if(points.length!==5*12)return
  const wind=new Vector2()
  const folds=[0,29,26,64,58,106]
  const sections=Array.from({length:5},(_,j)=>{
    const stack=points.filter(a=>Math.round(a.rest.x/(1.415*.342))===j-2)
    const at=(a:Point)=>folds.indexOf(Math.round(1000*(a.rest.z+1.32+.092*((j-2)*.342)**2)))
    if(stack.some(a=>at(a)<0))return []
    stack.sort((a,b)=>at(a)-at(b)||a.rest.x-b.rest.x)
    return stack
  })
  if(sections.some(stack=>stack.length!==12))return
  const axis=new Vector3(),rotation=new Quaternion()
  return (world,time,rain,wet)=>{
    for(let j=0;j<sections.length;j++){
      const stack=sections[j]
      for(const a of stack)a.p.copy(a.rest)
      const {x,z}=stack[0].rest
      gust(world,x,z,time,rain,wind)
      const speed=clamp(wind.length()*.44)
      const phase=x*3.54+.47*wind.x
      const load=1-.36*wet-.24*rain
      for(let k=0;k<3;k++){
        const i=k*4
        const pivot=stack[i].p
        axis.subVectors(stack[i+1].p,pivot).normalize()
        const wave=sin(3.66*time+phase-.87*k)+.4*sin(6.03*time-1.41*phase-.72*k)
        const angle=load*((k===0?-.025:-.008)*wind.y+(.005+.008*speed)*wave)
        rotation.setFromAxisAngle(axis,angle)
        for(let m=i+2;m<stack.length;m++){
          const a=stack[m]
          a.p.sub(pivot).applyQuaternion(rotation).add(pivot)
        }
      }
    }
  }
}

function bind(mesh:Mesh,base:BufferGeometry,noren:boolean):Pose|undefined {
  const points=readPoints(mesh,base,noren)
  const pose=noren?curtain(points):paper(points)
  if(!pose)return
  const shape=new BufferGeometry()
  for(const [key,attr] of Object.entries(base.attributes))shape.setAttribute(key,attr)
  shape.setIndex(base.index)
  shape.boundingSphere=base.boundingSphere
  shape.boundingBox=base.boundingBox
  mesh.geometry=shape

  // Share static data between the two kiosks. Each clone has a private
  // position/normal pair so reflections see the same pose as the main view.
  function writable(key:string){
    const src=base.attributes[key]
    const dest=new Float32BufferAttribute(3*src.count,3).setUsage(DynamicDrawUsage)
    for(let i=0;i<src.count;i++)dest.setXYZ(i,src.getX(i),src.getY(i),src.getZ(i))
    shape.setAttribute(key,dest)
    return dest
  }
  const position=writable('position'),normal=writable('normal')
  const byIndex=new Map<number,Point>()
  let first=Infinity,last=0
  for(const a of points)for(const i of a.indices){
    byIndex.set(i,a)
    first=Math.min(i,first)
    last=Math.max(i,last)
  }

  // Paper corners have separate normals on opposite sides of a crease.
  const facets:{a:Point;b:Point;c:Point;i:number;j:number;k:number}[]=[]
  const indices=base.index!
  if(!noren)for(let t=0;t<indices.count;t+=3){
    const i=indices.getX(t)
    const a=byIndex.get(i)
    if(!a)continue
    const j=indices.getX(t+1),k=indices.getX(t+2)
    facets.push({a,b:byIndex.get(j)!,c:byIndex.get(k)!,i,j,k})
  }
  const x=new Vector3(),y=new Vector3(),p=new Vector3()
  const previous=new Matrix4()
  let tick=NaN,rainfall=0,water=0
  return (world,t,rain,wet)=>{
    if(t===tick&&rainfall===rain&&water===wet&&world.equals(previous))return
    tick=t
    rainfall=rain
    water=wet
    previous.copy(world)
    pose(world,t,rain,wet)
    for(const a of points){
      p.copy(a.p).sub(mesh.position).divide(mesh.scale)
      for(const i of a.indices){
        position.setXYZ(i,p.x,p.y,p.z)
        if(noren)normal.setXYZ(i,a.n.x,a.n.y,a.n.z)
      }
    }
    for(const {a,b,c,i,j,k} of facets){
      const n=x.subVectors(b.p,a.p).cross(y.subVectors(c.p,a.p)).normalize()
      normal.setXYZ(i,n.x,n.y,n.z)
      normal.setXYZ(j,n.x,n.y,n.z)
      normal.setXYZ(k,n.x,n.y,n.z)
    }
    for(const attr of [position,normal]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(first*3,(last-first+1)*3)
      attr.needsUpdate=true
    }
  }
}

// Animate before the renderer uploads the scene, so the headlight cameras,
// the cached sun atlas (on each refresh) and every reflection use one pose.
// A time-based solution also survives paused photos and random replay seeks.
export class FabricSite extends Group {
  private source?:{name:string,base:BufferGeometry,rig:LightRig}
  private pose?:Pose

  rigFabric(rig:LightRig){
    if(this.name!=='Kiosk'&&this.name!=='Shrine')return this
    const name=this.name==='Kiosk'?'Kiosk_Print':'Shrine_Wash'
    const mesh=this.getObjectByName(name)
    if(mesh instanceof Mesh)this.source={name,base:mesh.geometry,rig}
    return this
  }
  override copy(source:this,recursive=true){
    super.copy(source,recursive)
    this.source=recursive?source.source:undefined
    this.pose=undefined
    // Prepare the three clones during course assembly, before a driver
    // rounds the bend and brings a previously hidden site into view.
    if(this.source)this.prepare()
    return this
  }
  private prepare(){
    const {name,base}=this.source!
    const mesh=this.getObjectByName(name)
    if(mesh instanceof Mesh)this.pose=bind(mesh,base,name==='Kiosk_Print')
    if(!this.pose)this.source=undefined
  }
  override updateMatrixWorld(force?:boolean){
    super.updateMatrixWorld(force)
    if(!this.visible||!this.source)return
    const {uClock,uRain,uWet}=this.source.rig.uniforms
    if(!this.pose)this.prepare()
    this.pose?.(this.matrixWorld,uClock.value,uRain.value,uWet.value)
  }
}

// Both printed noren tiles share a batch with signs, plaques and lanterns.
// Work in their original textile coordinates so the fibres stay attached
// across all poses. A folded, stitched edge remains at driving distances.
const cotton=/* glsl */ `
  #ifdef USE_MAP
    vec2 plate=vMapUv*vec2(2048.,1536.);
    bool tea=plate.x>12.&&plate.x<272.;
    bool crest=plate.x>288.&&plate.x<544.;
    vec2 texel=fwidth(plate)*vec2(.002,.00182);
    if((tea||crest)&&plate.y>270.&&plate.y<540.){
      vec2 weave=(plate-vec2(tea?12.5:288.5,270.5))/vec2(tea?259.:255.,269.);
      vec2 yarn=weave*vec2(.519,.49);
      float footprint=max(texel.x,texel.y);
      float aa=clamp(footprint*.57,.00012,.006);
      float crosswise=min(yarn.x,.519-yarn.x);
      float lengthwise=min(yarn.y,.49-yarn.y);
      float edge=min(crosswise,lengthwise);
      float turn=min(crosswise-.0095,lengthwise-.015);
      float detail=1.-smoothstep(.006,.019,footprint);
      float folded=1.-smoothstep(-aa,aa,turn);
      float ridge=1.-smoothstep(.00022,.0016+aa,abs(turn));
      float highlight=1.-smoothstep(.0001,.001+aa,abs(turn+.002));
      float stitchAt=crosswise-.0095<lengthwise-.015?yarn.y:yarn.x;
      float thread=1.-smoothstep(.0002,.0005+aa,abs(turn+.0027));
      float knot=.62+.38*cos(stitchAt*1020.)*(1.-smoothstep(.001,.003,footprint));
      float wear=1.-smoothstep(.0004,.0026+aa,edge);
      float hem=detail*(.153*highlight-.29*ridge-.184*folded+.21*wear);
      float fuzz=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      // Filter thread bundles and the finer crossing fibres separately.
      float slub=sin(yarn.x*1124.+.31*sin(52.*yarn.y))+.61*sin(yarn.y*899.);
      float warp=sin(yarn.x*5264.+.59*sin(186.*yarn.y));
      float weft=sin(yarn.y*4625.+.38*sin(253.*yarn.x));
      float nap=.056*slub*(1.-smoothstep(.001,.0035,footprint))+
        (.14*warp+.088*weft+.067*warp*weft)*(1.-smoothstep(.00031,.00083,footprint));
      float wet=uWet*(.31+.47*smoothstep(.37,1.,weave.y));
      diffuseColor.rgb*=vec3(.91,.948,.966)*(1.+hem+nap-.29*wet);
      diffuseColor.rgb+=vec3(.013,.021,.023)*(fuzz+.75*thread*knot*detail);
      roughnessFactor=.874-.143*wet;
      metalnessFactor=0.;
    }
  #endif
`

export function norenFinish(mat:MeshStandardMaterial){
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-noren'
  mat.onBeforeCompile=(shader,renderer)=>{
    compile.call(mat,shader,renderer)
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\n'+cotton)
  }
}
