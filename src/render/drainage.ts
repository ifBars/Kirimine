import { Color, Mesh, Vector3 } from 'three'
import { type Course, pointAt, random } from '../sim/course'
import { Batch, asVec, vec } from './geometry'
import { byGallery, excluded, forestSection, galleryHi, galleryLo, wallHeight } from './ground'
import type { LightRig } from './light'

// The grout, metalwork, bearing bars, split plates and glass all share one
// material. U is a local coordinate in metres plus a per-face finish number.
const metal=/* glsl */ `
  float integral(float t,float width){
    t+=.5*width;
    return floor(t)*width+min(fract(t),width);
  }
  // Area-filter the narrow ribs. Once the pitch is smaller than a pixel,
  // maintain the mean open area instead of flashing between solid and black.
  float band(float phase,float width){
    float d=max(.001,fwidth(phase));
    float a=integral(phase+.5*d,width)-integral(phase-.5*d,width);
    return mix(clamp(a/d,0.,1.),width,smoothstep(.55,1.1,d));
  }
  void main(){
    vec3 n=normalize(vN), V=normalize(cameraPosition-vP);
    if(dot(n,V)<0.)n=-n;
    float id=floor(vUv.x+.5);
    vec2 st=vec2(vUv.x-id,vUv.y);
    float sun=sunVisibility(vP,n);
    vec3 base=vC;
    float retro=0., spec=.17, sky=.78;
    if(id<.5){
      // Recesses and the bitumen bed around a marker.
      spec=.002; sky=.42;
    }else if(id<3.5){
      float fine=noise2(vP.xz*253.);
      float rust=smoothstep(.58,.83,noise2(vP.xz*13.)*.53+noise2(vP.xz*42.)*.29+fine*.18);
      base=mix(base*(.84+.24*fine),vec3(.12,.048,.019),rust*.86);
      spec*=1.-.81*rust;
      if(id==2.){
        vec2 pitch=vec2(.076,.034);
        vec2 at=st/pitch+vec2(.5,0.);
        float bar=band(at.y,.214);
        float ties=band(at.x,.09);
        float solid=1.-(1.-bar)*(1.-ties);
        // Trace a short sightline into each opening. In grazing views the
        // dark sides of the bearing bars occlude the well beneath them.
        vec3 px=dFdx(vP),py=dFdy(vP);
        vec2 dx=dFdx(st),dy=dFdy(st);
        float handed=sign(dx.x*dy.y-dx.y*dy.x);
        vec3 T=normalize(px*dy.y-py*dx.y)*handed;
        vec3 B=normalize(py*dx.x-px*dy.x)*handed;
        vec2 slant=vec2(dot(V,T),dot(V,B))/max(.16,dot(n,V));
        vec2 cell=fract(at);
        vec2 gap=(mix(1.-cell,cell,step(vec2(0.),slant))-vec2(.045,.107))*pitch;
        gap.x=min(gap.x,.098+sign(slant.x)*st.x);
        vec2 reach=gap/max(abs(slant),vec2(.001));
        float depth=max(0.,min(reach.x,reach.y));
        float detail=1.-smoothstep(.015,.042,max(fwidth(st.x),fwidth(st.y)));
        float web=.50*exp(-depth*77.)*(1.-smoothstep(.017,.027,depth));
        vec3 cavity=vec3(.005,.004,.003)+base*mix(.064,web,detail);
        base=mix(cavity,base,solid);
        spec*=solid;
        sky=.64+.25*solid;
      }
      if(id==3.){
        // Alternating pressed diamonds on the two sliding leaves.
        vec2 q=st*vec2(43.,52.);
        float detail=1.-smoothstep(.28,.94,max(fwidth(q.x),fwidth(q.y)));
        float row=floor(q.y);
        q.x+=.5*mod(row,2.);
        vec2 xy=fract(q)-.5;
        float tilt=(mod(floor(q.x)+row,2.)-.5)*1.8;
        vec2 uv=vec2(xy.x+tilt*xy.y,xy.y-tilt*xy.x);
        float knurl=abs(uv.x)*1.83+abs(uv.y)*8.;
        float rib=1.-smoothstep(.66,1.12,knurl);
        base*=.83+detail*rib*(.46+3.4*uv.y);
        spec*=.59+detail*rib*.91;
      }
    }else{
      // Two opposing prismatic inserts. Return is driven by the car's
      // light cone, so markers in the unlit lane stay dark.
      float groove=band(st.x/.006,.16);
      float pane=smoothstep(.001,.003,abs(st.x));
      base*=.82+.09*pane-.11*groove;
      retro=(1.9+2.8*pane)*smoothstep(.05,.68,dot(n,V));
      spec=.29;
    }
    float bright=max(0.,dot(n,uSun))*sun;
    vec3 light=skyLight(n)*sky+uSunlight*bright+localLights(vP,n,retro);
    float highlight=pow(max(0.,dot(n,normalize(V+uSun))),62.);
    vec3 col=base*light+spec*(uSunlight*sun*highlight+uSky*.059);
    gl_FragColor=vec4(atmos(col,vP),1.);
  }
`

const black=new Color(0x282621), cast=new Color(0x575853), zinc=new Color(0x939690)
const washer=new Color(0x654734), bolt=new Color(0xb4b4ac), rubber=new Color(0x191916)
const ivory=new Color(0xe4e1cb), amber=new Color(0xffac31)
type Point=[number,number,number]
const enum Finish { Recess, Steel, Grid, Plate, Lens }

/** Coordinates on one indexed metre of Road. The two road triangles meet
 * from the smaller lateral coordinate at s to the larger one at s+1.
 * Interpolate the same diagonal even on bank transitions and hairpins. */
class Seat {
  private a:Vector3
  private b:Vector3
  private c:Vector3
  private d:Vector3
  private w:number
  readonly length:number
  private tmp=vec()
  constructor(readonly batch:Batch, course:Course, station:number,
              readonly side:number, gutter:boolean){
    const lo=gutter?4.118:3.61, hi=gutter?4.365:4.068
    const left=side>0?lo:-hi, right=side>0?hi:-lo
    const p=course.sample(station), q=course.sample(station+1)
    this.a=asVec(pointAt(p,left))
    this.b=asVec(pointAt(p,right))
    this.c=asVec(pointAt(q,right))
    this.d=asVec(pointAt(q,left))
    this.w=hi-lo
    this.length=(this.a.distanceTo(this.d)+this.b.distanceTo(this.c))*.5
  }
  private add(p:Point,color:Color,finish:Finish){
    const [x,z,y]=p, u=.5+x/this.w, v=.5+z/this.length
    const world=this.tmp.copy(this.a).multiplyScalar(1-Math.max(u,v))
      .addScaledVector(this.b,Math.max(0,u-v)).addScaledVector(this.c,Math.min(u,v))
      .addScaledVector(this.d,Math.max(0,v-u))
    world.y+=y
    return this.batch.point(world,x+finish,z,color)
  }
  face(points:Point[],color:Color,finish=Finish.Steel){
    const first=this.batch.length
    for(const p of points)this.add(p,color,finish)
    for(let i=2;i<points.length;i++)this.batch.indices.push(first,first+i-1,first+i)
  }
  sides(low:Point[],high:Point[],color:Color,finish=Finish.Steel){
    for(let i=0;i<low.length;i++){
      const j=(i+1)%low.length
      this.face([low[i],low[j],high[j],high[i]],color,finish)
    }
  }
}

function rectangle(x:number,z:number,h:(x:number)=>number,center=0):Point[]{
  return [[-x,center-z,h(-x)],[x,center-z,h(x)],[x,center+z,h(x)],[-x,center+z,h(-x)]]
}

function nut(p:Seat,x:number,z:number,y:number){
  const ring=(r:number,h:number):Point[]=>Array.from({length:6},(_,i)=>{
    const theta=i*Math.PI/3
    return [x+r*Math.cos(theta),z+r*Math.sin(theta),h]
  })
  const low=ring(.0125,y-.00175),high=ring(.0088,y+.0053)
  p.sides(low,high,washer)
  p.face(high,bolt)
}

function cover(p:Seat,joint:boolean,tone:number){
  const half=joint?.182:Math.min(.472,p.length*.46)
  // The inner concrete corner is 44 mm below grade. The outer lip rises
  // back to the road surface. Cast the trim into both sides of that trough.
  const bed=(x:number)=>-.022+.044*p.side*x/.247
  const cap=(x:number)=>-.0115+.027*p.side*x/.247
  const sill=rectangle(.117,half,x=>bed(x)-.001)
  const rim=rectangle(.114,half-.005,x=>cap(x)-.00165)
  const top=rectangle(.110,half-.009,cap)
  const tinted=zinc.clone().multiplyScalar(tone)
  const inside=rectangle(.098,half-.039,cap)
  p.sides(sill,rim,cast)
  p.sides(rim,top,tinted)
  p.sides(top,inside,tinted)
  if(joint){
    const a=(half-.045)*.5
    for(const side of [-1,1]){
      p.face(rectangle(.098,a,cap,side*(a+.006)),cast,Finish.Plate)
    }
    p.face(rectangle(.098,.006,cap),rubber,Finish.Recess)
  }else{
    p.face(inside,tinted,Finish.Grid)
  }
  for(const x of [-.078,.078])for(const end of [-1,1])nut(p,x,end*(half-.025),cap(x))
}

function stud(p:Seat){
  // Low clipped shoulders surround the paired glass faces. The entire
  // fitting sits outside the white edge marking, on the flat asphalt band.
  const rim=(x:number,z:number,y:number,c:number):Point[]=>[
    [-x+c,-z,y],[x-c,-z,y],[x,-z+c,y],[x,z-c,y],
    [x-c,z,y],[-x+c,z,y],[-x,z-c,y],[-x,-z+c,y],
  ]
  const outer=rim(.066,.063,-.0007,.012)
  const shoulder=rim(.057,.052,.004,.009)
  const crown=rim(.049,.024,.020,.006)
  p.sides(outer,shoulder,black,Finish.Recess)
  for(let i=0;i<8;i++){
    if(i===0||i===4)continue
    const j=(i+1)%8
    p.face([shoulder[i],shoulder[j],crown[j],crown[i]],zinc)
  }
  p.face(crown,cast)
  // The insert replaces the centre of this facet. A single shared border
  // prevents z-fighting between the lens and its narrow aluminium bezel.
  for(const i of [0,4]){
    const f=i===0?-1:1
    const lens:Point[]=[[.039*f,.05*f,.005],[-.039*f,.05*f,.005],
      [-.037*f,.026*f,.018],[.037*f,.026*f,.018]]
    p.sides([shoulder[i],shoulder[i+1],crown[i+1],crown[i]],lens,zinc)
    p.face(lens,p.side*f>0?ivory:amber,Finish.Lens)
  }
}

/** A batch per stretch, shared by both shoulders. No extra shadow pass is
 * needed for these flush fittings. They receive shadow from the main rig. */
export async function buildDrainage(rig:LightRig,course:Course):Promise<(eye:Vector3)=>void>{
  const material=rig.world(metal)
  const groups=new Map<number,Batch>()
  const rng=random(913579)
  const seat=(s:number,side:number,gutter:boolean)=>{
    const section=Math.floor(s/72)
    let batch=groups.get(section)
    if(!batch){batch=new Batch();groups.set(section,batch)}
    return new Seat(batch,course,s,side,gutter)
  }
  const skip=(s:number,side:number)=>excluded(s+.5,side)||byGallery(s+.5)
    ||(side<0&&s>=-16&&s<30)||Math.abs(s+.5-course.length)<4
  for(const side of [-1,1]){
    // Short steel joints at the portal transitions and below the pullouts.
    const joints=[galleryLo-1,galleryHi,side<0?30:834,side<0?124:2876,side<0?1907:2052]
    for(const s of joints)if(!skip(s,side))cover(seat(s,side,true),true,.64+rng()*.35)
    // More catch basins beneath a cutting, or where banking drains to this side.
    for(let s=side<0?-25:1;s<course.length+24;){
      const p=course.sample(s+.5)
      const wet=wallHeight(p,side)>.7 || p.bank*side<-.018
      if(!skip(s,side)&&joints.every(j=>Math.abs(j-s)>1)){
        cover(seat(s,side,true),false,.64+rng()*.47)
      }
      s+=wet?14+Math.floor(rng()*7):26+Math.floor(rng()*15)
    }
  }
  // Reserve the studs for the outside of blind bends. On the inside of
  // the bend the continuous edge line and guardrail discs are sufficient.
  for(const [i,b] of course.bends.entries()){
    const side=-Math.sign(b.angle)
    const sharp=b.radius<36
    if(i!==0&&!sharp&&b.radius>48&&forestSection(b.start)<.72)continue
    for(let s=Math.round(b.start)-10;s<b.end-3;s+=sharp?7:10){
      if(!skip(s,side))stud(seat(s,side,false))
    }
  }
  const meshes:Mesh[]=[]
  for(const [section,batch] of groups){
    const m=batch.add(rig.scene,material)
    m.name='Drainage • '+section
    meshes.push(m)
  }
  return eye=>{
    for(const m of meshes){
      const sphere=m.geometry.boundingSphere!
      m.visible=sphere.center.distanceToSquared(eye)<(sphere.radius+65)**2
    }
  }
}
