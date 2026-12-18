import {Color, Mesh, ShaderMaterial, Vector3} from 'three'
import {type Station,Course,CUT_IN,RUNOUT,pointAt,smooth,random,clamp,mix} from '../sim/course'
import {wallHeight,excluded,forestSection} from './ground'
import {LightRig, type Surfaces} from './light'
import {Batch,asVec,vec} from './geometry'

const paint=/* glsl */ `
  uniform sampler2D stains;
  void main(){
    vec3 n=normalize(vN), V=normalize(cameraPosition-vP);
    if(dot(n,V)<0.)n=-n;
    vec2 k=vec2(vUv.x*.37,vUv.y*2.5);
    float spots=texture2D(stains,k).r;
    float rust=texture2D(stains,k*vec2(3.,.46)).r;
    float dirt=clamp(.57+1.46*spots+.38*noise2(k*vec2(13.,1.2)),.44,1.24);
    vec3 c=vC*dirt;
    float oxidation=1.-smoothstep(.052,.121,spots+rust*.18);
    c=mix(c,c*vec3(.79,.335,.127),oxidation);
    float retro=step(.6,vC.r)*(1.-smoothstep(.17,.53,vC.b));
    float sun=sunVisibility(vP,n);
    vec3 b=c*(skyLight(n)*.86+uSunlight*sun*max(.0,dot(n,uSun))+localLights(vP,n,retro*2.7));
    vec3 h=normalize(V+uSun);
    b+=sun*uSunlight*pow(max(0.,dot(n,h)),68.)*.185;
    b+=uSky*vec3(.12,.15,.17)*smoothstep(-.15,.55,reflect(-V,n).y);
    gl_FragColor=vec4(atmos(b,vP),1.);
  }
`
const endMetal=new Color(0x868883), fastener=new Color(0x797875)
const delineator=new Color(0xf5f2df),amber=new Color(0xff7c06), cap=new Color(0x525351)
const lower=new Color(0x6b695e),silver=new Color(0xb4b3ae)
const wShape=[
  [.119,.836,.72],[.08,.841,.92],[.042,.831,1.06],[.007,.774,.77],[.014,.752,.65],
  [.069,.694,.61],[.074,.67,.66],[.019,.615,1.08],[.008,.589,.96],[.04,.542,.64],
  [.096,.523,.57],[.118,.526,.45],
] as const
function row(g:Batch,p:Station,sign:number,coating:Color,endFactor:number,first:boolean) {
  const c=new Color()
  for(let i=0;i<wShape.length;i++){
    const [inset,h,luma]=wShape[i]
    const n=g.point(pointAt(p,sign*(4.347+inset+.078*endFactor),h-.203*endFactor),p.s,h,c.copy(coating).multiplyScalar(luma))
    if (i&&!first)g.quad(n-wShape.length-1,n-wShape.length,n,n-1,sign>0)
  }
}
function post(g:Batch,p:Station,sign:number,reflector:boolean) {
  const pt=(d:number,h:number)=>pointAt(p,sign*d,h)
  g.tube(pt(4.567,-.164),pt(4.567,.825),.071,.068,9,lower,silver)
  g.tube(pt(4.567,.807),pt(4.567,.836),.074,.074,9,cap,endMetal)
  g.tube(pt(4.568,.828),pt(4.568,.842),.073,.001,9,silver,cap)
  g.tube(pt(4.54,.681),pt(4.36,.681),.061,.023,8,cap,silver)
  g.tube(pt(4.371,.681),pt(4.341,.681),.026,.012,6,fastener,silver)
  if(!reflector)return
  g.tube(pt(4.574,.81),pt(4.574,1.027),.027,.025,7,silver,delineator)
  const center=asVec(pt(4.574,1.036))
  const axis=vec(p.sin,0,-p.cos)
  axis.multiplyScalar(.975).addScaledVector(vec(p.cos,0,p.sin),sign*.2).normalize()
  const a=center.clone().addScaledVector(axis,-.025)
  g.tube(center,a,.071,.062,12,delineator,delineator)
  g.tube(center,center.clone().addScaledVector(axis,.003),.071,.001,12,cap,silver)
  g.tube(a,center.clone().addScaledVector(axis,-.029),.062,.051,12,delineator,delineator)
  g.tube(center.clone().addScaledVector(axis,-.029),center.clone().addScaledVector(axis,-.036),.051,.0002,14,amber,amber)
}

export function makeRails(rig:LightRig,course:Course,t:Surfaces,register?:(mesh:Mesh)=>void) {
  const material=rig.world(paint,{stains:t.concrete})
  const rails:Mesh[]=[]
  const add=(g:Batch)=>{if(g.indices.length)rails.push(g.add(rig.scene,material,1))}
  for(const sign of [-1,1]) {
    let g=new Batch(),posts=new Batch(),span=0
    let prev=false
    const okay=(s:number)=>{
      if(s>course.length+39)return false
      const p=course.sample(s)
      if(excluded(s,sign)||wallHeight(p,sign)>.48)return false
      return !(s>=-16&&s<30&&sign<0)
    }
    const c=new Color()
    for(let s=-CUT_IN;s<=course.length+RUNOUT;s++){
      if(!okay(s)){prev=false;continue}
      const p=course.sample(s)
      const next=okay(s+1)
      c.setScalar((.43+.03*Math.sin(.427*s))*(1-.41*forestSection(s)))
      c.r*=1.025;c.b*=.93
      if(!prev)row(g,course.sample(s-1),sign,c,1,true)
      row(g,p,sign,c,0,false)
      if(!next)row(g,course.sample(s+1),sign,c,1,false)
      if(s%4===0||!prev||!next)post(posts,p,sign,s%12===0)
      if(++span>76) {
        add(g);add(posts);g=new Batch();posts=new Batch()
        span=0
        if(next)row(g,p,sign,c,0,true)
      }
      prev=next
    }
    add(g)
    add(posts)
  }
  if(register)rails.forEach(register)
  return (eye:Vector3)=>{
    for(const m of rails)m.visible=m.geometry.boundingSphere!.center.distanceToSquared(eye)<285**2
  }
}
