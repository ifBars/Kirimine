import {random,smooth,type Course} from '../sim/course'
import {galleryLo,galleryHi} from './weather'

// Positions use the same lateral and longitudinal metres as the tyres.
// Length and width are half extents. Each piece owns a little extra space
// beyond both ends so all vertices of a covered triangle share one recipe.
export type Work={kind:'infill'|'seal'|'cover'|'limit',s:number,x:number,w:number,h:number,age:number}
export const workId={infill:1,seal:2,cover:3,limit:4} as const
export const lids=[
  [13.68,-2.86],[119.26,-3.04],[815.25,2.82],[1893.84,2.95],
  [2053.2,-2.97],[2111.7,-2.87],[2853.56,2.84],
] as const
export function roadworks(course:Course){
  const rng=random(68522),list:Work[]=[]
  for(const [s,x] of lids)list.push({kind:'cover',s,x,w:.396,h:.396,age:rng()})
  // The last speed sign is moved upstream of the covered gallery. Match
  // all five existing 30 km/h plates, regardless of the driver's HUD unit.
  const limits=[104.55,...course.bends.filter(b=>b.radius<36).map(b=>{
    const s=b.start-53
    return s>galleryLo&&s<galleryHi?galleryLo-26:s
  })]
  for(const s of limits)list.push({kind:'limit',s,x:-1.82,w:1.05,h:2.75,age:rng()})
  const fill=(s:number,x:number,w:number,h:number,age:number)=>
    list.push({kind:'infill',s,x,w,h,age})
  fill(30.86,2.23,.92,2.11,.24)
  fill(58.62,-2.64,.65,1.18,.48)
  for(let s=71;s<course.length-38;s+=17+rng()*44){
    const seal=rng()<.4
    const w=seal?.021+rng()*.016:.38+rng()**1.52*1.045
    const x=(rng()>.5?1:-1)*(w+.29+rng()*(3.1-w*2))
    const h=seal?1.57+rng()*4.5:.63+rng()**2*4.3
    if(s+h>galleryLo-6&&s-h<galleryLo+54)continue
    if(list.some(other=>Math.abs(s-other.s)<h+other.h+4.2))continue
    if(course.bends.some(b=>b.radius<37&&s+h>b.start-41&&s-h<b.start-3))continue
    list.push({kind:seal?'seal':'infill',s,x,w,h,age:rng()})
  }
  return list.sort((a,b)=>a.s-b.s)
}

/** One lookup per metre when building the road. Draw calls and materials
 * remain the same, and clear stretches skip all detail in the shader. */
export function workRow(list:Work[],s:number){
  const a=list.find(job=>Math.abs(s-job.s)<job.h+1.8)
  return a?[a.x,a.s,a.w,a.h,workId[a.kind],a.age]:[0,0,0,0,0,0]
}
const runs=new WeakMap<Course,(Work|undefined)[]>()
/** Body motion after the tyre has smoothed the edge. A shallow depression,
 * with a small proud sealing bead at the perimeter of an asphalt repair. */
export function repairedTravel(course:Course,s:number,d:number){
  let rows=runs.get(course)
  if(!rows){
    rows=[]
    for(const job of roadworks(course)){
      if(job.kind==='limit'||job.kind==='seal')continue
      for(let i=Math.floor(job.s-job.h-1);i<=Math.ceil(job.s+job.h+1);i++)rows[i]=job
    }
    runs.set(course,rows)
  }
  const a=rows[Math.floor(s)]
  if(!a)return 0
  const x=d-a.x,y=s-a.s
  if(a.kind==='cover'){
    const r=Math.hypot(x,y)
    return -.0037*(1-smooth(.151,.481,r))+.001*(1-smooth(.018,.164,Math.abs(r-.381)))
  }
  const r=Math.max(Math.abs(x)-a.w,Math.abs(y+x*(.126*a.age-.064))-a.h)
  return (.00155*(1-smooth(.022,.21,Math.abs(r)))-.00127*(1-smooth(-.15,.071,r)))*(1-.38*a.age)
}
export const workAttributes=/* glsl */ `
  flat varying vec4 repair;
  flat varying vec2 processAge;
`
export const maintenance=/* glsl */ `
  ${workAttributes}
  // In a chip-sealed crack, a narrow polished bead breaks up along the
  // edges. The same small-scale relief also marks the perimeter of a patch.
  float mend(vec2 st,float fine,vec3 grit,float variation,inout vec3 base){
    vec2 q=st-repair.xy;
    vec2 halfSize=repair.zw;
    float age=processAge.y;
    float ageFade=1.-.57*age;
    float seal=0.,tar=0.;
    if(processAge.x==1.){
      float warp=noise2(st*4.3)-.48;
      float gritEdge=warp*.047+(fine-.5)*.025+grit.x*.018;
      q.y+=q.x*(.126*age-.064);
      vec2 rim=abs(q)-halfSize+.047;
      float delta=length(max(rim,vec2(0.)))+min(0.,max(rim.x,rim.y))-.047+gritEdge;
      float aa=max(.003,.56*fwidth(delta));
      float inset=1.-smoothstep(-aa,aa,delta);
      float lip=.019+.015*fine;
      seal=1.-smoothstep(lip-aa,lip+aa,abs(delta));
      // Fresh binder is darker and bluer than the worn road. Keep some of
      // the old aggregate visible through it, especially on older repairs.
      float chip=clamp(.52+grit.y*.76+warp*.36,.15,.95);
      vec3 asphalt=mix(base,vec3(.032,.034,.038)*(.74+.46*chip),.34)*vec3(.637,.665,.71)*variation;
      base=mix(base,asphalt,inset*ageFade);
      tar=inset*.28;
    }else{
      float path=noise2(vec2(repair.y*.22,q.y*1.1));
      float knit=noise2(vec2(age*8.,q.y*6.8));
      float line=q.x+(path-.5)*.33+(knit-.5)*.063+(fine-.5)*.013;
      float wiggle=abs(line)+grit.x*.013;
      float aa=max(.002,.55*fwidth(line));
      float r=halfSize.x*(.71+.55*knit);
      float stem=1.-smoothstep(r-aa,r+aa,wiggle);
      float branch=abs(line-.38*q.y)-.017;
      float arm=(1.-smoothstep(-aa,aa,branch))*smoothstep(-.035,0.,q.y)*(1.-smoothstep(.29,.56+age*.87,q.y));
      seal=max(stem,arm)*(1.-smoothstep(halfSize.y-.29,halfSize.y,abs(q.y)));
    }
    base*=1.-seal*(.4+.32*ageFade);
    return max(seal,tar)*ageFade;
  }

  // Weathered, elongated thermoplastic numerals. Work in the road plane
  // to keep them flat against the crossfall, even midway through a bend.
  float limitStencil(vec2 q){
    float r=q.x>=0.?1.:-1.;
    q.x-=r*.502;
    q.y*=.297;
    float d;
    if(r>0.){
      vec2 a=abs(q)-vec2(.076,.425);
      d=abs(length(max(a,0.))+min(max(a.x,a.y),0.)-.238)-.092;
    }else{
      vec2 a=vec2(q.x,(abs(q.y)-.335)*.955);
      float shape=abs(length(a)-.314)-.095;
      d=max(shape,min(-a.x-.047,.08-a.y));
      d=min(d,length(vec2(max(abs(q.x-.016)-.102,0.),q.y))-.082);
      d=min(d,length(vec2(q.x+.303,abs(q.y)-.418))-.091);
    }
    float aa=max(.003,.56*fwidth(d));
    return 1.-smoothstep(-aa,aa,d);
  }

  // A cast access lid with a raised anti-slip diamond tread, a locking
  // ring, paired lifting keyways and a two-peak foundry mark.
  float ironCover(vec2 p,vec3 grit,float fine,inout vec3 base,inout vec2 slope){
    float r=length(p),aa=max(.00075,.57*fwidth(r));
    float shell=1.-smoothstep(.399-aa,.399+aa,r+(fine-.5)*.019);
    float inner=1.-smoothstep(.335-aa,.335+aa,r);
    if(shell<.001)return 0.;
    float edge=1.-smoothstep(.355-aa,.355+aa,r);
    float seat=1.-smoothstep(.006-aa,.006+aa,abs(r-.318));
    float lip=1.-smoothstep(.003-aa,.003+aa,abs(r-.348));
    vec2 v=abs(p);
    float notch=1.-smoothstep(.012-aa,.012+aa,length(vec2(max(v.x-.021,0.),v.y-.284)));
    float recess=max(max(lip,seat),notch);
    float ring=1.-smoothstep(.0035-aa,.0035+aa,abs(r-.097));
    vec2 cell=fract(vec2(p.x+p.y,p.x-p.y)*16.)-.5;
    float w=max(abs(cell.x),abs(cell.y));
    float raised=1.-smoothstep(.305-15.*aa,.318+15.*aa,w);
    raised*=smoothstep(.102,.109,r)*(1.-smoothstep(.302,.308,r))*(1.-smoothstep(.005,.017,aa));
    vec2 m=p*vec2(1.,.77);
    float peak=min(abs(m.y+.9*abs(m.x+.018)-.029),abs(m.y+.84*abs(m.x-.029)-.011));
    float emblem=(1.-smoothstep(.006-aa,.006+aa,peak))*smoothstep(-.028,-.023,m.y)*(1.-smoothstep(.079,.084,r));
    float relief=max(max(raised,emblem),ring);
    vec3 metal=vec3(.025,.025,.026)*(.81+.24*grit.r+.29*fine);
    metal+=vec3(.024,.022,.018)*relief+vec3(.043,.019,.008)*(edge-inner);
    float oxide=smoothstep(.64,.95,noise2(p*26.)*.65+.325*grit.g+.21*fine);
    metal+=vec3(.084,.028,.008)*oxide*(1.-.88*relief);
    metal*=1.-.89*recess;
    vec3 gravel=base*(.525+.34*fine+.24*grit.y);
    base=mix(base,mix(gravel,metal,edge),shell);
    vec2 grad=(abs(cell.x)>abs(cell.y)?sign(cell.x)*vec2(1.,1.):sign(cell.y)*vec2(1.,-1.));
    grad*=smoothstep(.18,.305,w)*raised;
    slope=mix(slope,grad*.121+grit.xy*.027,edge);
    return edge*(.45+.61*relief)*(1.-recess);
  }
`
