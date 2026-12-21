import {Color, FrontSide, Group, Mesh, Vector3} from 'three'
import { Course, CUT_IN, RUNOUT, clamp, mix, pointAt, random, smooth, type Station } from '../sim/course'
import {MapGrid,behindRidge} from './spatial'
import {Batch, asVec, vec} from './geometry'
import {LightRig, type Surfaces} from './light'

export const places=[
  { id:'kiosk',s:12,side:-1,offset:7.6,half:12,depth:17 },
  { id:'shrine',s:820,side:1,offset:6.9,half:8,depth:19 },
  { id:'shelter',s:114,side:-1,offset:6.6,half:6,depth:11 },
  { id:'shelter',s:1897,side:1,offset:6.4,half:6,depth:11 },
  { id:'kiosk',s:2859,side:1,offset:7.6,half:11,depth:17 },
] as const
export const excluded=(s:number,side:number)=>places.some(l=>l.side===side&&Math.abs(l.s-s)<l.half+2)
export const highSide=(p:Station)=>p.cos>=0?-1:1
import {galleryLo,galleryHi} from './weather'
export {galleryLo,galleryHi}
export const galleryMid=(galleryLo+galleryHi)*.5
export const byGallery=(s:number,pad=0)=>s>galleryLo-pad&&s<galleryHi+pad
export function wallHeight(p:Station,side:number){
  const uphill=smooth(.12,.7,-side*p.cos)
  const wall=.51+.48*Math.sin(p.s*.037-1.2)+.38*Math.sin(p.s*.012+.8)
  let h=uphill*(1.5+2.25*wall)*smooth(.14,.53,wall)
  for(const place of places){
    if(place.side===side) h*=smooth(place.half+3,place.half+14,Math.abs(p.s-place.s))
  }
  return h*smooth(27,37,Math.abs(p.s-galleryMid))
}
export function clearing(s:number){
  // Views across the ravine alternate with enclosed cedar corridors.
  let t=0
  for(const [mid,r] of overlooks)t=Math.max(t,1-smooth(r*.5,r,Math.abs(s-mid)))
  return t
}
const overlooks=[[14,67],[537,51],[878,65],[1190,64],[1678,82],[2080,38],[2175,60],[2618,79],[2842,54]]
export function forestSection(s:number){
  return smooth(314,352,s)*(1-smooth(798,823,s))+
    smooth(1214,1277,s)*(1-smooth(1656,1700,s))+
    smooth(2182,2230,s)*(1-smooth(2560,2617,s))
}

function h2(x:number,y:number){
  let s=Math.imul(x,1073676287)^Math.imul(y,248364211)
  s ^= s>>>15; s=Math.imul(s,1597334677)
  return ((s^s>>>14)>>>0)/2147483648-1
}
export function noise(x:number,y:number) {
  const ix=Math.floor(x),iy=Math.floor(y)
  const u=smooth(0,1,x-ix),v=smooth(0,1,y-iy)
  return mix(mix(h2(ix,iy),h2(ix+1,iy),u),mix(h2(ix,iy+1),h2(ix+1,iy+1),u),v)
}
const terrainFragment=/* glsl */ `
  uniform sampler2D rockTex,litterTex,vergeTex,rockShape,earth;
  void main(){
    vec3 n=normalize(vN);
    if(n.y<0.)n=-n;
    vec3 projection=pow(abs(n),vec3(4.));
    projection/=max(.001,projection.x+projection.y+projection.z);
    vec2 uv=vP.xz*.345;
    vec3 viewer=cameraPosition-vP;
    mat3 basis=basisAt(n,vP,uv);
    vec2 st=parallaxUV(earth,uv,normalize(viewer)*basis,.011,length(viewer));
    vec3 leaf=textureGrad(litterTex,st,dFdx(uv),dFdy(uv)).rgb;
    vec3 soil=texture2D(vergeTex,vP.xz*.22).rgb;
    float cover=noise2(vP.xz*.22)*.72+noise2(vP.xz*1.7)*.28;
    vec3 floorColor=mix(leaf*.73,soil*.87,cover);
    floorColor=mix(floorColor,vec3(.092,.128,.028)*(.48+leaf.r*3.1),smoothstep(.45,.8,cover));
    float soilMask=smoothstep(.48,.89,n.y+cover*.19-.1);
    vec3 pos=stoneUV(rockShape,vP*.197,n,projection,viewer,.018*(1.-soilMask));
    #if COMPACT_SURFACE
    // Zero weights skip all six cliff taps without branching over derivatives.
    if(soilMask>=1.)projection=vec3(0.);
    #endif
    vec3 rock=stoneDiffuse(pos,vP*.197,projection,rockTex);
    vec3 base=mix(rock*.62,floorColor,soilMask);
    vec3 detail=textureGrad(earth,st,dFdx(uv),dFdy(uv)).rgb;
    vec3 cliff=stoneNormal(n,pos,vP*.197,projection,rockShape,.91);
    vec3 floorN=relieve(basis,detail.rg,.41);
    n=normalize(mix(cliff,floorN,soilMask));
    base*=mix(.88+detail.b*.236,1.,1.-soilMask)*(1.-.26*uWet);
    vec3 col=lit(base*vC,vP,n,.81,0.);
    gl_FragColor=vec4(col,1.);
  }
`

/** Distance field around the survey. Diffusion stitches the cut slopes together
 * where two switchbacks have very different elevations on the same hillside. */
const CELL=1.8, TILE=32
const NX=16*TILE, NZ=21*TILE, ORIGIN_X=-184, ORIGIN_Z=-1016
const gridX=(x:number)=>(x-ORIGIN_X)/CELL
const gridZ=(z:number)=>(z-ORIGIN_Z)/CELL
// A distant tile still meets every vertex along its four borders. The
// interior fans span four cells and share the original positions/normals.
function coarseTerrain(){
  const indices:number[]=[]
  const stride=TILE+1
  for(let z=0;z<TILE;z+=4)for(let x=0;x<TILE;x+=4){
    const a=z*stride+x,m=a+2*stride+2
    const edge=(start:number,dir:number,border:boolean)=>{
      const step=border?1:4
      for(let i=0;i<4;i+=step)indices.push(m,start+(i+step)*dir,start+i*dir)
    }
    edge(a,1,z===0)
    edge(a+4,stride,x===TILE-4)
    edge(a+4+4*stride,-1,z===TILE-4)
    edge(a+4*stride,-stride,x===0)
  }
  return indices
}
const coarse=coarseTerrain()
export class Ground {
  private heights=new Float32Array((NX+1)*(NZ+1))
  private nearest=new Int32Array(this.heights.length).fill(-1)
  private distance=new Float32Array(this.heights.length).fill(1e6)
  readonly group=new Group()
  private tiles!:MapGrid<Mesh>
  private active:Mesh[]=[]
  private chunks:Mesh[]=[]
  private hidden:Mesh[]=[]
  private road:Mesh[]=[]
  private roadGrid?:MapGrid<Mesh>
  private maxRadius=0
  private visibleRoad:Mesh[]=[]
  private resident=new Set<Mesh>()
  register(mesh:Mesh,road=false,far?:number[]){
    mesh.geometry.computeBoundingBox()
    this.chunks.push(mesh)
    if(road){
      this.road.push(mesh)
      this.maxRadius=Math.max(this.maxRadius,mesh.geometry.boundingSphere!.radius)
      this.roadGrid=undefined
      mesh.visible=false
      if(far?.length){
        const geo=mesh.geometry,indices=geo.index!
        geo.userData.full=indices.count
        geo.setIndex([...indices.array,...far])
        geo.setDrawRange(0,indices.count)
      }
    }
    mesh.onAfterRender=()=>{this.resident.add(mesh)}
  }
  // Only the main camera may use its terrain occluders. Restore the
  // scene before any mirror, shadow or environment camera can see it.
  cull(eye:Vector3){
    for(const m of this.chunks){
      if(!m.visible||!behindRidge(eye,m.geometry.boundingBox!,this.heights,NX,NZ,ORIGIN_X,ORIGIN_Z,CELL))continue
      m.visible=false
      this.hidden.push(m)
    }
  }
  restore(){
    for(const m of this.hidden)m.visible=true
    this.hidden.length=0
  }
  readonly sites: {s:number;side:number;position:Vector3;angle:number;id:typeof places[number]['id']}[]=[]
  constructor(readonly course:Course){
    const w=NX+1
    const source=new Float32Array(this.heights.length)
    const weights=new Float32Array(this.heights.length)
    for(const l of places){
      const p=course.sample(l.s), d=l.side*l.offset
      const position=asVec(pointAt(p,d,-.044))
      this.sites.push({...l,position,angle:-p.heading-l.side*Math.PI/2})
    }
    for(let a=0;a<course.stations.length;a+=3){
      const p=course.stations[a]
      const cx=Math.round(gridX(p.x)),cz=Math.round(gridZ(p.z))
      for(let j=Math.max(0,cz-38);j<=Math.min(NZ,cz+38);j++){
        const dz=ORIGIN_Z+CELL*j-p.z
        for(let i=Math.max(0,cx-38);i<=Math.min(NX,cx+38);i++){
          const dx=ORIGIN_X+CELL*i-p.x,k=j*w+i
          const d2=dx*dx+dz*dz
          if(d2<this.distance[k]){
            this.distance[k]=d2
            this.nearest[k]=a
          }
        }
      }
    }
    const wallL=course.stations.map(p=>wallHeight(p,-1))
    const wallR=course.stations.map(p=>wallHeight(p,1))
    for(let j=0;j<=NZ;j++)for(let i=0;i<=NX;i++){
      const x=ORIGIN_X+i*CELL,z=ORIGIN_Z+j*CELL,k=j*w+i
      const a=this.nearest[k]
      const range=Math.sqrt(this.distance[k])
      this.distance[k]=range
      const crags=noise(x*.083,z*.083)+.42*noise(z*.215,x*.215)+.14*noise(x*.37,z*.37)
      const ridges=19*noise(x*.016,z*.016)+39*noise(x*.0055,z*.0055)
      let base=-8-x*.29+ridges+2.8*crags
      if(a>=0 && range<65){
        const p=course.stations[a]
        const ds=(x-p.x)*p.sin-(z-p.z)*p.cos
        const d=(x-p.x)*p.cos+(z-p.z)*p.sin
        const side=d<0?-1:1
        const cut=side<0?wallL[a]:wallR[a]
        const slope=-side*p.cos*.77+Math.sin(.0131*p.s+.81)*.24
        const edge=p.y+p.grade*ds+p.bank*clamp(d,-5,5)
        const bank=Math.max(0,range-5.04)
        const roughness=crags*1.83+noise(x*.027,z*.027)*4.2
        const ledge=cut*smooth(5.2,7.1,range)
        const lip=range<5.58?-.35:-.065
        let local=edge+lip+ledge+slope*bank+roughness*smooth(5.7,15,range)
        const open=clearing(p.s)*smooth(-.2,.48,p.cos*side)
        local-=open*Math.min(24,bank*.48)
        // A wooded shoulder opposite the summit tea house. The escarpment
        // starts beyond its maples, on the far side of the utility easement.
        if(side===1&&p.s<48){
          const seat=(1.-smooth(8,22,Math.abs(p.s-16)))*smooth(5.7,8,d)*(1.-smooth(16,27,d))
          local=mix(local,Math.max(local,edge-.136-.29*bank+crags*.57),seat)
        }
        base=mix(local,base,smooth(19,65,range))
        weights[k]=1.-smooth(7,20,range)
      }
      source[k]=base
    }
    let prev=source.slice(),next=source.slice()
    for(let pass=0;pass<39;pass++){
      for(let j=1;j<NZ;j++)for(let i=1;i<NX;i++){
        const k=j*w+i
        const avg=(prev[k-w]+prev[k+w]+prev[k-1]+prev[k+1])*.25
        next[k]=mix(avg,source[k],weights[k]*.978+.022)
      }
      const t=next; next=prev; prev=t
    }
    this.heights=prev
    for(let j=0;j<=NZ;j++)for(let i=0;i<=NX;i++){
      const k=j*w+i, x=ORIGIN_X+i*CELL,z=ORIGIN_Z+j*CELL
      const d=this.distance[k]
      let y=prev[k]+(noise(x*.223,z*.223)*1.6+noise(x*.49,z*.49)*.76)*smooth(7,18,d)
      for(let l=0;l<places.length;l++){
        const place=places[l],site=this.sites[l]
        const p=course.sample(place.s)
        const dx=x-p.x,dz=z-p.z
        const along=Math.abs(dx*p.sin-dz*p.cos)
        const out=(dx*p.cos+dz*p.sin)*place.side
        if(along>place.half+6||out<1.7||out>place.depth+6) continue
        const weight=(1-smooth(place.half+1.82,place.half+6,along))*
          smooth(4,6.46,out)*(1-smooth(place.depth+2.1,place.depth+6,out))
        y=mix(y,site.position.y-.117,weight)
        // Allow for a full grid diagonal around the surveyed platform.
        // The ramp meets a sloping shoulder on one side and a flat forecourt
        // on the other. Its lowest corner, not its centre, limits the bank.
        if(along<place.half+1.85&&out<place.depth+2.09){
          const p0=this.course.sample(place.s+dx*p.sin-dz*p.cos)
          const grade=p0.y+p0.bank*place.side*4.38
          y=Math.min(y,site.position.y-.167, out<8.87?grade-.25:Infinity)
        }
      }
      if(d<10 && this.nearest[k]>=0) {
        const p=this.course.stations[this.nearest[k]]
        const ds=(x-p.x)*p.sin-(z-p.z)*p.cos
        const across=(x-p.x)*p.cos+(z-p.z)*p.sin
        const road=p.y+ds*p.grade+p.bank*across
        if(d<6.36)y=Math.min(y,road-.23)
        // Clip the *whole triangle* behind an inclined retaining plane.
        // Merely depressing vertices under the asphalt lets a triangle span
        // from a buried vertex to the exposed upper slope through the wall.
        const reach=Math.abs(across)
        const side=across<0?-1:1
        const cut=side<0?wallL[this.nearest[k]]:wallR[this.nearest[k]]
        if(cut>0||Math.abs(p.cos)>.035){
          y=Math.min(y,road+Math.max(-8.21,2.57*(reach-5.038)))
        }
        if(byGallery(p.s,3)&&d<8.25)y=Math.min(y,road-.32)
      }
      if(this.nearest[k]>=0){
        const p=course.stations[this.nearest[k]]
        if(p.s>=course.length+28&&d<18) {
          const portal=smooth(course.length+28,course.length+37,p.s)*(1-smooth(12,18,d))
          y=mix(y,Math.min(y,p.y-1.02),portal)
        }
      }
      prev[k]=y
    }
  }
  height(x:number,z:number) {
    const i=clamp(gridX(x),0,NX-.001), j=clamp(gridZ(z),0,NZ-.001)
    const u=i%1,v=j%1,k=Math.floor(j)*(NX+1)+Math.floor(i), h=this.heights
    // Linear interpolation over the same diagonal as the indexed terrain.
    return h[k]+(h[k+NX+2]-h[k])*Math.min(u,v)+
      (h[k+1]-h[k])*Math.max(0,u-v)+(h[k+NX+1]-h[k])*Math.max(0,v-u)
  }
  /** Fitted fill at the crest of a retaining wall. The outside edge goes
   * back under the continuous terrain, the inside end meets the coping. */
  fill(p:Station,side:number,out:number,h=wallHeight(p,side)){
    const nose=4.65+.31*h+.19
    const pt=pointAt(p,out*side)
    const y=this.height(pt.x,pt.z)
    const top=pt.y+h+.034
    const blend=smooth(.11,2.24,out-nose)
    return mix(top,y-.105,blend)+.071*(1-blend)*noise(p.s*1.24,out)
  }
  range(x:number,z:number) {
    const i=Math.round(gridX(x)),j=Math.round(gridZ(z))
    if(i<0||i>NX||j<0||j>NZ)return 999
    const idx=this.nearest[j*(NX+1)+i]
    if(idx<0)return 999
    const p=this.course.stations[idx]
    return Math.hypot(p.x-x,p.z-z)
  }
  project(x:number,z:number){
    const i=Math.round(gridX(x)),j=Math.round(gridZ(z))
    if(i<0||j<0||i>NX||j>NZ)return null
    const k=this.nearest[j*(NX+1)+i]
    if(k<0)return null
    let p=this.course.stations[k]
    for(let n=0;n<3;n++){
      const dx=x-p.x,dz=z-p.z
      const lambda=clamp(1-(dx*p.cos+dz*p.sin)*p.curvature,.25,2)
      p=this.course.sample(p.s+(dx*p.sin-dz*p.cos)/lambda)
    }
    const across=(x-p.x)*p.cos+(z-p.z)*p.sin
    return {p,across,side:Math.sign(across)}
  }
  nearSite(x:number,z:number,pad=0){
    for(let i=0;i<this.sites.length;i++){
      const l=this.sites[i],p=this.course.sample(l.s)
      const dx=x-p.x,dz=z-p.z, out=(dx*p.cos+dz*p.sin)*l.side
      if(out>3.7-pad && out<places[i].depth+pad && Math.abs(dx*p.sin-dz*p.cos)<places[i].half+pad)return true
    }
    return false
  }
  underGallery(x:number,z:number,pad:number){
    const p=this.course.sample(galleryMid)
    const dx=x-p.x,dz=z-p.z
    return Math.abs(dx*p.sin-dz*p.cos)<24+pad&&Math.abs(dx*p.cos+dz*p.sin)<6.6+pad
  }
  underPortal(x:number,z:number,pad=0){
    const p=this.course.sample(this.course.length+42)
    const dx=x-p.x,dz=z-p.z,along=dx*p.sin-dz*p.cos
    return along> -13-pad&&along<50+pad&&Math.abs(dx*p.cos+dz*p.sin)<12+pad
  }

  build(light:LightRig,t:Surfaces){
    const mat=light.surface(terrainFragment,{rockTex:t.rock,litterTex:t.litter,vergeTex:t.verge,rockShape:t.crag,earth:t.floor})
    for(let tj=0;tj<NZ;tj+=TILE) for(let ti=0;ti<NX;ti+=TILE){
      const g=new Batch(),c=new Color()
      const stride=1
      const dim=TILE/stride
      // A simplified grade must never cross an adjacent lane or fill the
      // drainage channel on a distant switchback. Preserve the road cut.
      let roadCut=false
      for(let j=0;j<=TILE;j+=stride)for(let i=0;i<=TILE;i+=stride){
        const k=(tj+j)*(NX+1)+ti+i
        if(this.distance[k]<10)roadCut=true
        const x=ORIGIN_X+(ti+i)*CELL,z=ORIGIN_Z+(tj+j)*CELL
        const y=this.heights[k]
        c.setScalar(.78+.21*noise(x*.18,z*.18)+.14*noise(x*.4,z*.4))
        c.r*=.84;c.b*=.85
        const n=g.point({x,y,z},0,0,c)
        if(i&&j)g.quad(n-dim-2,n-dim-1,n,n-1,true)
      }
      const mesh=g.add(this.group,mat,1)
      if(!roadCut)mesh.geometry.setIndex(g.indices.concat(coarse))
      mesh.geometry.setDrawRange(0,g.indices.length)
      mesh.visible=false
      this.register(mesh)
    }
    this.tiles=new MapGrid(this.group.children as Mesh[],m=>m.geometry.boundingSphere!.center,96)
    light.scene.add(this.group)
  }
  update(camera:Vector3,compact=false) {
    // Keep nearby switchbacks warm. Release only the GPU buffers for
    // distant, independently owned chunks. Three can upload them again
    // from the CPU arrays on a restart or replay seek.
    this.roadGrid??=new MapGrid(this.road,m=>m.geometry.boundingSphere!.center,100)
    for(const m of this.visibleRoad)m.visible=false
    this.visibleRoad.length=0
    const candidates=compact?this.roadGrid.nearby(camera,410+this.maxRadius):this.road
    for(const m of candidates){
      const s=m.geometry.boundingSphere!
      const d2=camera.distanceToSquared(s.center)
      if(compact&&d2>(410+s.radius)**2)continue
      const full=m.geometry.userData.full
      if(full){
        const limit=(compact?72:160)+s.radius
        const distant=d2>(limit+(m.geometry.drawRange.start?0:9))**2
        m.geometry.setDrawRange(distant?full:0,distant?m.geometry.index!.count-full:full)
      }
      m.visible=true
      this.visibleRoad.push(m)
    }
    if(compact){
      let budget=4
      for(const m of this.resident){
        const s=m.geometry.boundingSphere!
        if(camera.distanceToSquared(s.center)<(495+s.radius)**2)continue
        this.resident.delete(m)
        m.geometry.dispose()
        if(!--budget)break
      }
    }
    for(const m of this.active)m.visible=false
    this.active.length=0
    const range=410
    for(const m of this.tiles.nearby(camera,range)){
      const d2=camera.distanceToSquared(m.geometry.boundingSphere!.center)
      if(d2>=range*range)continue
      const full=TILE*TILE*6
      if(compact&&m.geometry.index!.count>full&&d2>(m.geometry.drawRange.start?175:188)**2)m.geometry.setDrawRange(full,coarse.length)
      else m.geometry.setDrawRange(0,full)
      m.visible=true
      this.active.push(m)
    }
  }
}
