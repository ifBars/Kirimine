import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, RGFormat, Vector2, Vector3,
} from 'three'
import {clamp,mix,pointAt,random,smooth} from '../sim/course'
import {Batch,asVec,vec} from './geometry'
import {excluded,wallHeight,type Ground} from './ground'
import type {LightRig} from './light'
import type {Clearance} from './clearance'
import type {Quality} from './quality'
import {windField,vergeWind} from './wind'

const {sin,cos,PI}=Math, turn=PI*2

// Each tile describes the hairs of one flowering branch. The red
// channel holds strand coverage, green the premultiplied silver silk fraction.
// Each panicle below opens into a loose fan of separately curved branches.
function filaments(){
  const w=512,h=256,pixels=new Uint8Array(w*h*2),rnd=random(17219)
  const strand=(x0:number,y0:number,dx:number,dy:number,r:number,silver:number,curl:number)=>{
    const edge=Math.min(h-2,y0+dy)
    for(let y=Math.ceil(y0);y<=edge;y++){
      const t=(y-y0)/dy
      const cx=x0+dx*t+curl*t*(1-t)
      const radius=r*(1-.85*t*t)+.49
      for(let x=Math.ceil(cx-radius);x<=cx+radius;x++){
        const k=(x+y*w)*2
        const a=clamp(radius-Math.abs(x-cx))
        pixels[k]=Math.round(pixels[k]*(1-a)+255*a)
        pixels[k+1]=Math.round(pixels[k+1]*(1-a)+255*a*silver)
      }
    }
  }
  for(let cell=0;cell<8;cell++){
    const middle=(cell+.5)*64
    const curve=4*rnd()-2
    strand(middle,1,0,233,1.24,.12,curve)
    const branches=31+Math.floor(7*rnd())
    for(let j=0;j<branches;j++){
      const y=8+j*214/branches+rnd()*5, t=y/233
      const x=middle+curve*t*(1-t)
      const s=j%2?1:-1, spread=(.54+.46*sin(t*PI))*(.8+.2*rnd())
      const a=s*(3+11*rnd())*spread,b=7+13*rnd()
      strand(x,y,a,b,1.13,.05+rnd()*.25,s*.74)
      const hairs=4+Math.floor(3*rnd())
      for(let i=0;i<hairs;i++){
        const k=.24+.68*rnd()
        const outward=s*spread*(1+15*rnd())
        strand(x+k*a,y+k*b,outward,7+31*rnd(),.37+.58*rnd(),.65+.34*rnd(),s*(2+7*rnd()))
      }
      strand(x+.57*a,y+.57*b,.76*a,6+10*rnd(),.86,.15+.27*rnd(),s*1.16)
    }
  }
  const map=new DataTexture(pixels,w,h,RGFormat)
  map.name='Susuki silk'
  map.generateMipmaps=true
  map.minFilter=LinearMipmapLinearFilter
  map.magFilter=LinearFilter
  map.anisotropy=2
  map.needsUpdate=true
  return map
}

const vertex=windField+vergeWind+/* glsl */ `
  attribute float spring;
  uniform vec2 grassRange;
  varying vec3 vP,vN,vC;
  varying vec2 vUv;
  varying vec2 vFalloff;
  void main(){
    vec3 p=position;
    vec2 wind=valleyWind(p.xz);
    vec2 wake=draft(p-uCar,uCarFlow)+draft(p-uRival,uRivalFlow);
    float phase=dot(p,vec3(.824,.641,.652));
    float flutter=sin(phase*4.7-4.63*uClock)+.46*sin(phase*8.04-7.83*uClock);
    vec2 wave=vec2(sin(phase+2.57*uClock),sin(.87*phase+1.94*uClock));
    vec2 lean=.056*(wind+vec2(.58,.14))+.023*wave+.011*vec2(.73,-1.)*flutter+1.45*wake;
    // The same envelope is used by the all-weather clearance test. Spring
    // is exactly zero at every underground vertex and increases up the culm.
    vec2 move=lean*spring*min(1.,.241*inversesqrt(max(dot(lean,lean),1.e-6)));
    p.xz+=move;
    p.y-=dot(move,move)*.64+.022*spring*uRain;
    vec3 delta=p-cameraPosition;
    float d2=dot(delta,delta);
    vFalloff=1.-smoothstep(vec2(grassRange.x,54.),vec2(grassRange.y,530.),vec2(d2));
    vN=normalize(normal-vec3(0.,dot(normal.xz,move)*1.36,0.));
    // Keep the thin straw connected to its head at a subpixel diameter.
    if(uv.x>1.5&&uv.x<3.5){
      float width=min(.005,sqrt(d2)*.000153)*smoothstep(0.,.08,spring);
      p.xz+=vN.xz*width*(uv.x>2.25?.37:1.);
    }
    vP=p;
    vC=color;
    vUv=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`
const fragment=/* glsl */ `
  varying vec2 vFalloff;
  uniform sampler2D silk;
  void main(){
    vec2 dx=dFdx(vUv),dy=dFdy(vUv);
    vec3 px=dFdx(vP),py=dFdy(vP);
    bool flower=vUv.x>3.5;
    bool blade=vUv.x<1.5;
    vec3 base=vC;
    float cut=1.,fibre=0.;
    if(flower){
      vec2 strand=textureGrad(silk,vUv-vec2(4.,0.),dx*.58,dy*.58).rg;
      cut=smoothstep(.058+.054*vFalloff.y,.4+.24*vFalloff.y,strand.r);
      fibre=smoothstep(.17,.78,strand.g/max(.06,strand.r));
      base*=mix(vec3(.51,.364,.334),vec3(1.1,1.096,1.088),fibre);
    }
    float stipple=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    if(cut<.074||vFalloff.x<stipple)discard;
    vec3 view=normalize(cameraPosition-vP);
    vec3 n=normalize(vN);
    if(dot(n,view)<0.)n=-n;
    vec3 tangent=px*dy.x-py*dx.x;
    tangent*=inversesqrt(max(1.e-18,dot(tangent,tangent)));
    if(blade){
      // The pale midrib and the fine longitudinal striations disappear
      // independently as these ribbons narrow below one sample.
      float span=abs(dx.x)+abs(dy.x);
      float rib=1.-smoothstep(.037,.095,abs(vUv.x-.5));
      float vein=sin(61.*vUv.x+1.41*sin(6.*vUv.y))*(1.-smoothstep(.015,.11,span));
      float detail=1.-smoothstep(.12,.93,span);
      base*=1.+.64*detail*rib+.073*vein;
      n=normalize(n+cross(n,tangent)*(.185-.37*vUv.x)*detail);
    }else if(vUv.x<2.25){
      // Faint darker nodes and pale rims where the two leaf sheaths end.
      float node=vUv.y-(vUv.y<.5?.333333:.666667);
      float core=1.-smoothstep(.002,.008,abs(node));
      float lip=1.-smoothstep(.001,.006,abs(node-.007));
      base*=1.+(.21*lip-.29*core)*(1.-smoothstep(.002,.012,abs(dx.y)+abs(dy.y)));
    }
    float sun=sunVisibility(vP+uSun*.026,n);
    vec3 h=normalize(view+uSun);
    float edge=1.-sat(dot(view,n));
    float against=sat(dot(-view,uSun));
    float cosLight=dot(n,uSun);
    float transmission=(.11+.51*against*against*against)*max(0.,-cosLight);
    float scatter=flower?.044+.26*fibre*pow(against,4.):0.;
    float diffuse=.094+.73*max(0.,cosLight)+transmission;
    if(flower)diffuse=.162+.49*max(0.,cosLight)+.75*transmission+scatter;
    float spec=pow(sat(dot(n,h)),34.+uWet*46.)*(.037+uWet*.073);
    float gloss=pow(sat(1.-sq(dot(tangent,h))),27.);
    if(flower)spec+=gloss*(.041+.092*edge)*fibre;
    else if(blade)spec+=gloss*(.013+.07*edge*edge)*(1.+uWet);
    base*=1.-uWet*(flower?.18:.27);
    vec3 fill=(flower?mix(skyLight(n),uSky,.67)*1.19:skyLight(n)*.78)+localLights(vP,n,0.);
    vec3 rgb=base*fill+sun*uSunlight*(base*diffuse+spec);
    gl_FragColor=vec4(atmos(rgb,vP),cut);
  }
`

// The three rows behind the rail use the same berm and diagonal as Road.
// Interpolate XYZ together so even roots on the inside of a bend sit on
// the rendered triangle. In places the real hillside rises above the fill.
const apron=[5.18,5.72,6.86]
function foot(ground:Ground,s:number,d:number){
  const row=Math.floor(s),u=s-row,side=Math.sign(d)
  const k=Math.abs(d)>apron[1]?1:0
  const v=(Math.abs(d)-apron[k])/(apron[k+1]-apron[k])
  const at=(sample:number,col:number)=>{
    const p=asVec(pointAt(ground.course.sample(sample),side*apron[col],-.021))
    p.y=mix(p.y,ground.height(p.x,p.z)-.12,col/3)
    return p
  }
  const p=at(row,k).multiplyScalar(1-Math.max(u,v))
    .addScaledVector(at(row,k+1),Math.max(0,v-u))
    .addScaledVector(at(row+1,k+1),Math.min(u,v))
    .addScaledVector(at(row+1,k),Math.max(0,u-v))
  p.y=Math.max(p.y,ground.height(p.x,p.z))-.019
  return p
}

const rushes=[0x737748,0x636d43,0x6d713c,0x7f7b48,0x73794b,0x5e6d43]
const straw=[0xa1875c,0x93815f,0x93714c,0xae895e]
const husks=[0xc8b9ab,0xb5a799,0xb29c94,0xb8ada6,0xc1b7a1]
const ash=new Color(0x977253)
type Root=readonly [station:number, offset:number, vigour:number]

class Stand extends Batch {
  private spring:number[]=[]
  private coarse:number[]=[]
  private readonly rnd:()=>number
  private readonly pointA=vec()
  private readonly pointB=vec()
  private readonly tone=new Color()
  constructor(seed:number){
    super()
    this.rnd=random(seed)
  }
  override geometry(){
    const g=super.geometry()
    g.setAttribute('spring',new Float32BufferAttribute(this.spring,1))
    // Include swept tips in the bound used by every reflection camera.
    g.boundingSphere!.radius+=.26
    return g
  }
  distant(close:BufferGeometry){
    const g=new BufferGeometry()
    for(const [key,attribute] of Object.entries(close.attributes))g.setAttribute(key,attribute)
    g.setIndex(this.coarse)
    g.boundingSphere=close.boundingSphere
    return g
  }
  // Both levels use the same attributes, silhouettes, roots and attachments.
  // Only skip alternate rows between joints in the distant index buffer.
  private stitch(first:number,rows:number,columns:2|4,pinned=0){
    for(let lod=1;lod<=2;lod++){
      const indices=lod===1?this.indices:this.coarse
      for(let i=0;i<rows;){
        const low=first+columns*i
        i+=i<pinned?1:lod
        const high=first+columns*i
        for(let j=0;j<(columns===2?1:4);j++){
          const k=(j+1)%columns
          indices.push(low+j,low+k,high+k,low+j,high+k,high+j)
        }
      }
    }
  }
  private tint(palette:number[]){
    return new Color(palette[Math.floor(this.rnd()*palette.length)])
  }
  private strip(p:Vector3,across:Vector3,u:number,w:number,t:number,c:Color,bend:number){
    this.point(this.pointA.copy(p).sub(across),u,t,c)
    this.point(this.pointB.copy(p).add(across),u+w,t,c)
    this.spring.push(bend,bend)
  }
  private blade(base:Vector3,a:number,length:number,reach:number,flex:number,dry:number){
    const rnd=this.rnd
    const age=rnd()<dry
    const blade=this.tint(age?straw:rushes).multiplyScalar(.72+.41*rnd())
    const fold=(rnd()-.5)*1.8,tip=length>1.21?.08+rnd()*.14:.16+rnd()*.46
    const width=(.0068+rnd()*.0069)*(flex>0?.96:1)
    const sway=(rnd()-.5)*.19
    const dc=cos(a),ds=sin(a)
    const p=vec(),across=vec()
    const first=this.length,segments=length>1.05||tip>.37?8:6
    for(let i=0;i<=segments;i++){
      const q=i/segments,t=q*(1+.29*(1-q)),f=t*t
      const run=reach*t*(.15+.85*t),turning=sway*reach*sin(PI*t)
      const y=length*t*(1.26-.26*t-tip*f)
      p.set(base.x+ds*run+dc*turning,base.y+y,base.z+dc*run-ds*turning)
      const angle=a+fold*t
      const breadth=width*(.74+.26*smooth(0,.28,t))*(1-.967*f*t)
      across.set(cos(angle),.44*sin(fold*t)*t,-sin(angle)).multiplyScalar(breadth)
      this.tone.copy(blade).lerp(ash,smooth(.68,1,t)*(age?.26:.65))
        .multiplyScalar((flex>0?.64:.24)+.63*smooth(0,.66,t))
      this.strip(p,across,0,1,t,this.tone,flex+.39*f)
    }
    this.stitch(first,segments,2)
  }
  private ring(p:Vector3,r:number,a:number,t:number,c:Color,flex:number,u=2){
    for(let j=0;j<4;j++){
      const angle=a+j*PI*.5
      this.point(this.pointA.set(p.x+r*sin(angle),p.y,p.z+r*cos(angle)),u,t,c)
      this.spring.push(flex)
    }
  }
  private panicle(base:Vector3,dx:number,dz:number,scale:number){
    const rnd=this.rnd
    const length=scale*(.248+rnd()*.142)
    const lean=.079+rnd()*.12
    const a=-1.98+.54*sin(.217*base.x-.234*base.z)+(rnd()-.5)*1.48
    const x=sin(a)*lean,z=cos(a)*lean
    const silver=this.tint(husks).multiplyScalar(.81+.23*rnd())
    const axis=(v:Vector3,t:number)=>v.set(
      base.x+t*(dx*.36+x*t),base.y+length*t*(1.16-(.108+1.38*lean)*t*t),base.z+t*(dz*.36+z*t))
    const p=vec(),across=vec()
    const rachis=this.length
    for(let i=0;i<=4;i++){
      const t=i/4
      this.ring(axis(p,t),.0026-.0022*t,a,t,this.tone.copy(silver).multiplyScalar(.54),.7+.3*t,2.5)
    }
    this.stitch(rachis,4,4,2)
    const n=8+Math.floor(4*rnd())
    const fullness=.032+.033*rnd()
    for(let j=0;j<n;j++){
      const start=j<4?0:j<8?.25:.5
      const end=Math.min(1,.573+rnd()*.362+.26*start)
      const spread=fullness*(.63+.53*rnd())*(1-start)
      const angle=a+j*2.4+.36*rnd()
      const yaw=angle+.35+1.46*rnd()
      const width=.016+rnd()*.009
      const cell=Math.floor(rnd()*8)
      const shade=.64+.52*rnd()
      const first=this.length
      for(let k=0;k<=4;k++){
        const t=k/4,u=mix(start,end,t)
        const spreadAt=spread*t*(1.87-1.05*t)
        axis(p,u)
        p.x+=sin(angle)*spreadAt
        p.z+=cos(angle)*spreadAt
        p.y-=.42*spreadAt*t
        const b=yaw+.76*t
        across.set(cos(b),-.18*sin(b-a)*t,-sin(b))
          .multiplyScalar(width*(.22+.78*smooth(0,.31,t)))
        this.tone.copy(silver).multiplyScalar(shade*(.39+.74*t))
        this.strip(p,across,4+(cell+.035)/8,.93/8,t,this.tone,.7+.3*u)
      }
      this.stitch(first,4,2)
    }
  }
  private stem(base:Vector3,a:number,scale:number,dry:number){
    const rnd=this.rnd
    const distance=.075+.237*rnd()
    const dx=sin(a)*distance-.048,dz=cos(a)*distance-.012
    const height=(1.25+.416*rnd())*scale
    const r=.0052+rnd()*.0016
    const lower=this.tint(rushes).multiplyScalar(.44),upper=this.tint(straw)
    const roots=vec(),node=vec(),p=vec()
    const first=this.length
    for(let i=0;i<=6;i++){
      const t=i/6,bend=t*(.29+.71*t)
      p.set(base.x+dx*bend,base.y+height*t,base.z+dz*bend)
      this.tone.copy(lower).lerp(upper,smooth(0,.86,t))
      this.ring(p,r*(1-.54*t),a,t,this.tone,.7*t*t)
      if(i===2)roots.copy(p)
      if(i===4)node.copy(p)
    }
    this.stitch(first,6,4)
    this.panicle(p,dx,dz,scale)
    // The upper blades alternate and emerge directly from culm joints.
    this.blade(roots,a-.41,scale*(.62+.32*rnd()),.31+.19*rnd(),.7/9,dry)
    this.blade(node,a+2.82,scale*(.42+.28*rnd()),.24+.14*rnd(),2.8/9,dry)
  }
  clump(ground:Ground,[s,d,scale]:Root){
    const rnd=this.rnd,azimuth=rnd()*turn
    const dry=.115+.35*rnd()
    const leaves=Math.floor(scale*(34+18*rnd()))
    for(let j=0;j<leaves;j++){
      const a=azimuth+j*2.3999+.53*rnd()
      const shell=Math.sqrt(rnd())
      const base=foot(ground,s+cos(a)*shell*.178,d+sin(a)*shell*.118)
      const length=scale*(1.03+.71*rnd())*(1-.26*shell)
      const reach=.16+.42*shell+.074*rnd()
      this.blade(base,a,length,reach,0,dry+.16*shell)
    }
    const flowers=Math.floor(scale*(6+5*rnd()))
    for(let j=0;j<flowers;j++){
      const a=azimuth+j*2.3999+.42*rnd()
      const base=foot(ground,s+cos(a)*.133*rnd(),d+sin(a)*.09*rnd())
      this.stem(base,a,scale,dry*.73)
    }
  }
}

// Each entry identifies one perennial crown in a surveyed opening.
// The offline check also compares the planted points
// with rocks and the complete seeded woodland, including low branches.
const sites:Root[][]=[
  [
    [0.1,5.66,0.84],[0.81,5.75,1],[1.47,5.66,0.92],[5.27,5.74,1.03],
    [5.94,5.65,1.08],[7.11,5.82,0.98],[8.38,5.72,0.84],
  ],
  [
    [37.42,5.67,0.86],[38.09,5.75,1.08],[38.83,5.69,1.14],[42.15,5.68,0.94],
    [43.08,5.75,1.16],[43.68,5.64,1.14],[44.22,5.81,0.89],[44.91,5.67,0.95],
    [46.14,5.68,0.84],
  ],
  [
    [530.67,5.74,0.83],[531.25,5.66,0.96],[531.89,5.78,0.94],[533.62,5.66,0.96],
    [534.3,5.71,1.03],[534.87,5.85,1.11],[535.49,5.71,1.08],[536.1,5.66,0.94],
    [536.81,5.76,0.97],[539.19,5.78,0.91],
  ],
  [
    [885.49,-5.67,0.91],[888.18,-5.73,0.88],[888.83,-5.82,1.04],[889.47,-5.66,1.08],
    [890.39,-5.74,1.04],[894.23,-5.64,1.08],[894.93,-5.75,1.1],[895.54,-5.69,0.91],
  ],
  [
    [1197.82,5.66,0.88],[1198.55,5.71,1.11],[1199.15,5.63,1.07],[1199.77,5.76,0.99],
    [1205.22,5.68,1.16],[1205.81,5.63,1.02],[1206.52,5.69,0.91],
  ],
  [
    [1649.28,5.68,0.84],[1649.94,5.71,0.93],[1650.61,5.64,0.89],[1651.81,5.73,1.08],
    [1652.51,5.67,1.12],[1653.14,5.75,1.03],[1653.8,5.81,1.14],[1654.46,5.73,0.98],
    [1655.16,5.68,0.94],
  ],
  [
    [2190.85,5.75,1.1],[2191.46,5.71,1.07],[2192.16,5.64,0.87],[2196.31,5.69,1.03],
    [2197.19,5.71,0.99],
  ],
  [
    [2610.82,5.68,0.85],[2611.45,5.75,0.97],[2612.16,5.67,1.08],[2612.89,5.74,0.98],
    [2617.2,5.65,1.02],[2617.82,5.77,1.16],[2618.36,5.62,1.12],[2619.22,5.68,0.97],
    [2623.13,5.67,0.99],[2623.93,5.7,1.12],[2624.51,5.76,1.04],
  ],
]
const range:Record<Quality,number>={low:35,auto:52,high:68,ultra:78}
const detail:Record<Quality,number>={low:16,auto:21,high:27,ultra:33}

export function buildSusuki(light:LightRig,ground:Ground,clearance:Clearance){
  const material=light.world(fragment,{silk:filaments()},vertex)
  material.name='Susuki'
  material.alphaToCoverage=true
  const reach=new Vector2()
  material.uniforms.grassRange={value:reach}
  const stands=sites.map(group=>{
    const g=new Stand(81944+Math.round(group[0][0]*17))
    for(const root of group){
      const [s,d]=root
      const base=foot(ground,s,d),side=Math.sign(d)
      if(excluded(s,side)||wallHeight(ground.course.sample(s),side)>.01)continue
      if(ground.underGallery(base.x,base.z,2)||ground.underPortal(base.x,base.z,2))continue
      if(ground.nearSite(base.x,base.z,1)||clearance.collides(base.x,base.y+1.18,base.z,.93,1.31))continue
      g.clump(ground,root)
    }
    const mesh=g.add(light.scene,material)
    mesh.name='Susuki '+Math.round(group[0][0])
    return {mesh,near:mesh.geometry,far:g.distant(mesh.geometry)}
  })
  return (eye:Vector3,quality:Quality,enabled=true)=>{
    if(!enabled){
      for(const {mesh} of stands)mesh.visible=false
      return
    }
    const end=range[quality]
    reach.set((end*.79)**2,end*end)
    const high=detail[quality]
    for(const {mesh,near,far} of stands){
      const sphere=near.boundingSphere!
      const d2=eye.distanceToSquared(sphere.center)
      mesh.visible=d2<(end+sphere.radius)**2
      if(mesh.visible)mesh.geometry=d2<(high+sphere.radius)**2?near:far
    }
  }
}
