import {
  Color, Euler, Float32BufferAttribute, Matrix4, Mesh, Sphere, Vector3,
  type BufferGeometry, type ShaderMaterial,
} from 'three'
import {clamp, mix, pointAt, smooth, type Course} from '../sim/course'
import {Batch, asVec, vec} from './geometry'
import type {LightRig} from './light'

// Local coordinates are metres. The head points down -Z. Both birds use
// three wing sections on either side, plus a neck, tail fan and tucked feet.
const torso=0, head=1, tail=2, feet=3, left=4, right=7
const {sin,cos,exp,PI,atan2,hypot}=Math
const tau=PI*2, chest=.027, perchHeight=.173, rootHalfWidth=.038

const birdVertex=/* glsl */ `
  attribute float part;
  uniform mat4 plumage[10];
  varying vec3 vP, vN, vC;
  varying vec2 vUv;
  void main(){
    vUv=uv;
    mat4 m=modelMatrix*plumage[int(part+.5)];
    vP=(m*vec4(position,1.)).xyz;
    // Folding the trailing edge shears the section frame. Transform its
    // normal by the cofactor so a raised wing catches light on its edge.
    vec3 x=m[0].xyz,y=m[1].xyz,z=m[2].xyz;
    vN=normalize(mat3(cross(y,z),cross(z,x),cross(x,y))*normal);
    vC=color;
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`
const birdFragment=/* glsl */ `
  uniform float visibility;
  void main(){
    if(visibility<.999 && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))>visibility)discard;
    vec3 n=normalize(vN),v=normalize(cameraPosition-vP);
    if(dot(n,v)<0.)n=-n;
    vec3 diffuse=vC*(.86*skyLight(n)+directSun(vP,n));
    // Slight blue-violet iridescence on the black coverts in raking light.
    float rim=1.-max(0.,dot(n,v));
    vec3 sheen=vec3(.016,.022,.037)*uSky*rim*rim;
    gl_FragColor=vec4(atmos(diffuse+sheen,vP),1.);
  }
`

type Section = [z:number, height:number, rx:number, ry:number]
function birdGeometry(kite: boolean) {
  const g=new Batch(), ids:number[]=[]
  const finish=(id:number)=>{while(ids.length<g.length)ids.push(id)}
  const back=new Color(kite?0x56412d:0x1d222b), belly=new Color(kite?0x7a5736:0x14151d)
  const cap=new Color(kite?0x806952:0x1c1b21), beak=new Color(kite?0x383124:0x101218)
  const tip=new Color(kite?0x38291f:0x171821), covert=new Color(kite?0x684d33:0x28303e)
  const tailColor=new Color(kite?0x744e2f:0x171b24), claw=new Color(kite?0x916736:0x16171d)
  const eye=new Color(0x080808)
  // Swept elliptical sections describe the keel, rump, domed crown and
  // short hooked kite bill or pronounced, high-arched crow bill.
  function loft(rows:Section[], n:number, upper:Color, under=upper) {
    for(let k=0;k<rows.length;k++){
      const [z,y,w,h]=rows[k]
      const row=g.length
      for(let j=0;j<n;j++){
        const a=j*tau/n
        g.point(vec(w*cos(a),y+h*sin(a),z),0,0,under.clone().lerp(upper,.5+.5*sin(a)))
        if(k){
          const i=row+j,l=row+(j+1)%n
          g.quad(i-n,l-n,l,i)
        }
      }
    }
  }
  loft([[-.144,.044,.026,.028],[-.112,.022,.049,.052],[-.07,-.004,.065,.067],
        [-.019,-.009,.069,.07],[.056,-.002,.067,.06],[.123,.004,.047,.04],
        [.166,.009,.02,.019],[.182,.013,.005,.008]],kite?8:11,back,belly)
  finish(torso)
  loft([[-.188,.052,.015,.016],[-.171,.066,.036,.033],[-.147,.066,.047,.045],
        [-.122,.061,.047,.046],[-.096,.038,.042,.042],[-.081,.029,.026,.025]],
       kite?8:10,cap,belly)
  loft(kite?[[-.211,.036,.002,.002],[-.205,.049,.008,.015],
           [-.188,.055,.016,.016],[-.164,.05,.021,.018]]:
          [[-.244,.035,.001,.002],[-.234,.044,.007,.01],[-.209,.051,.014,.017],
           [-.185,.053,.019,.021],[-.165,.05,.022,.018]],6,beak)
  for(const s of [-1,1]){
    const p=vec(.034*s,.072,-.16),q=vec(.042*s,.073,-.16)
    g.tube(p,q,.007,.005,6,eye,eye)
    g.tube(q,vec(.043*s,.073,-.16),.005,.00035,6,eye,eye)
    if(!kite)g.tube(vec(.018*s,.044,-.183),vec(.001*s,.035,-.242),.0012,.00045,4,cap,back)
  }
  finish(head)

  function vane(root: Vector3, end: Vector3, span:Vector3, a:Color, b:Color, narrow=false) {
    const steps=narrow?5:3
    for(let k=0;k<=steps;k++){
      const t=k/steps
      const chord=root.clone().lerp(end,t)
      const width=narrow?[.63,1,.906,.735,.497,.109][k]:[.74,1,.91,.584][k]
      const c=a.clone().lerp(b,smooth(.26,.92,t))
      chord.y+=sin(t*PI)*.008
      const i=g.point(chord.clone().addScaledVector(span,-width),t,0,c)
      g.point(chord.clone().addScaledVector(span,width),t,1,c.clone().multiplyScalar(.84))
      if(k)g.quad(i-2,i-1,i+1,i)
      if(k===steps&&!narrow){
        // Soft leading corner on the overlap between adjacent vanes.
        const apex=end.clone().sub(root).setLength(.005).add(end)
        g.indices.push(i,i+1,g.point(apex,1,.5,b))
      }
    }
  }
  for(let i=-5;i<=5;i++){
    const u=i/5
    const z=kite?.321+.047*u*u:.337-.034*u*u
    vane(vec(u*.019,.012,.091),vec(u*(kite?.077:.092),.004-u*u*.009,z),
      vec(kite?.012:.013,0,-u*.003),tailColor,tip)
  }
  finish(tail)

  // The toes straddle the rolled edge of the W beam. During flight the
  // feet rotate up behind the keel, underneath the tail coverts.
  if(!kite)for(const s of [-1,1]){
    const x=.026*s
    const thigh=vec(x,-.029,.024),hock=vec(x,-.104,.041),toe=vec(x,-perchHeight+.006,0)
    g.tube(thigh,hock,.018,.006,6,belly,claw)
    g.tube(hock,toe,.005,.0045,6,claw,claw)
    for(const d of [-1,0,1,2]){
      const z=d===2?.03:d===0?-.038:-.029
      const end=vec(x+(d===2?0:d*.012),-perchHeight+.0006,z)
      g.tube(toe,end,.0036,.0024,4,claw,claw)
      g.tube(end,vec(end.x,-perchHeight-.0054,z*.96),.0024,.00051,4,claw,claw)
    }
  }
  finish(feet)

  for(const s of [-1,1]){
    const id=s<0?left:right
    const len=kite?1.438:1
    // A bent leading edge and scalloped secondary feathers. The elbow
    // sits behind the shoulder, the wrist reaches ahead of it again.
    for(let segment=0;segment<2;segment++){
      const lo=segment?.172:rootHalfWidth/len, hi=segment?.312:.172
      const za=segment?-.03:-.071, zb=segment?-.084:-.03
      const zc=segment?.176:.146, zd=segment?.137:.176
      for(let i=0;i<=5;i++){
        const t=i/5, x=s*mix(lo,hi,t)*len, z=mix(za,zb,t), depth=mix(zc,zd,t)-z
        for(let j=0;j<5;j++){
          const chord=[0,.135,.418,.67,.945][j]
          const y=chest+[0,.011,.016,.007,-.005][j]
          const tint=[back,covert,back,covert,tip][j]
          const v=g.point(vec(x,y,z+chord*depth),0,0,tint)
          if(i&&j)g.quad(v-6,v-5,v,v-1,s<0)
        }
      }
      for(let i=0;i<5;i++){
        const k=(i+.5)/5, a=s*mix(lo,hi,k)*len
        const start=mix(za,zb,k),end=mix(zc,zd,k)
        vane(vec(a,chest+.009,mix(start,end,.42)),vec(a-s*.008,chest-.012,end+.006),
          vec(s*.020*len,.001,0),i%2?covert:back,tip)
      }
      finish(id+segment)
    }
    // A row of wrist coverts bridges the two spars even when the hand
    // bends sharply on the upstroke. Each side follows its own joint.
    const bridge=g.length
    for(let i=0;i<=8;i++){
      const d=i/8
      g.point(vec(.282*s*len,chest+.004,-.073+.204*d),0,0,covert)
    }
    finish(id+1)
    for(let i=0;i<=8;i++){
      const d=i/8
      const v=g.point(vec(.346*s*len,chest+.005,-.078+.208*d),0,0,covert)
      if(i)g.quad(bridge+i-1,v-1,v,bridge+i,s<0)
    }
    // Each outer primary has an independent tapered tip. Black kites
    // show pale bases and six separated 'fingers' on a shallow bow.
    const fan=kite?[[.485,-.091],[.528,-.078],[.561,-.041],[.567,-.005],
      [.556,.034],[.542,.065],[.517,.098],[.488,.121],[.455,.141],[.411,.151],[.357,.151]]:
      [[.456,-.09],[.512,-.069],[.547,-.032],[.548,.003],[.532,.038],
       [.507,.07],[.474,.104],[.424,.129],[.384,.143],[.351,.145]]
    for(let i=0;i<fan.length;i++){
      const [x,z]=fan[i], v=i/(fan.length-1)
      const root=vec(.312*s*len,chest+.002,-.072+.194*v)
      const end=vec(x*s*len,chest+.018*cos(PI*v),z)
      const spread=vec(-s*.006*len*(2*v-.7),.002,.0238)
      vane(root,end,spread,kite&&i<6?new Color(0x9f8764):covert,tip,i<6)
    }
    finish(id+2)
  }
  const geometry=g.geometry()
  geometry.setAttribute('part',new Float32BufferAttribute(ids,1))
  geometry.boundingSphere=new Sphere(vec(),kite?.95:.72)
  return geometry
}

// A section frame maps the rest leading edge onto the articulated spar.
// The trailing vanes can fold down around the ribs independently of the
// sweep. The three section transforms agree at their shared leading edges.
class Bird {
  readonly mesh: Mesh<BufferGeometry,ShaderMaterial>
  private readonly joints=Array.from({length:10},()=>new Matrix4())
  private readonly amount={value:1}
  private readonly angles=new Euler()
  private readonly a=vec()
  private readonly b=vec()
  private readonly chord=vec()
  private readonly normal=vec()

  constructor(rig: LightRig, geometry: BufferGeometry, readonly kite: boolean, name: string){
    const material=rig.world(birdFragment,{},birdVertex)
    material.uniforms.plumage={value:this.joints}
    material.uniforms.visibility=this.amount
    this.mesh=new Mesh(geometry,material)
    this.mesh.name=name
    this.mesh.visible=false
    // Deliberately outside the static directional shadow map. Reflected
    // views draw the same posed geometry as the main camera.
    rig.scene.add(this.mesh)
  }

  show(amount: number){
    this.amount.value=amount
    return this.mesh.visible=amount>.001
  }

  private section(slot:number,side:number,x0:number,x1:number,z0:number,z1:number,
                  yaw:number,angle:number) {
    const {a,b,normal:n,chord:c}=this
    const dx=side*(x1-x0),dz=z1-z0
    const length=hypot(dx,dz)
    b.set(side*cos(yaw)*cos(angle),sin(angle),sin(yaw)*cos(angle))
      .multiplyScalar(length).add(a)
    const xx=(b.x-a.x-c.x*dz)/dx
    const xy=(b.y-a.y-c.y*dz)/dx
    const xz=(b.z-a.z-c.z*dz)/dx
    const x=side*x0
    this.joints[slot].set(
      xx,n.x,c.x,a.x-xx*x-n.x*chest-c.x*z0,
      xy,n.y,c.y,a.y-xy*x-n.y*chest-c.y*z0,
      xz,n.z,c.z,a.z-xz*x-n.z*chest-c.z*z0,
      0,0,0,1)
    a.copy(b)
  }

  wings(spread:number, phase:number, strength:number, bank:number){
    const len=this.kite?1.438:1
    // The wrist follows the elbow on the downstroke and flexes back on
    // recovery. In a glide the wrists ride a little below the elbows.
    for(let s=-1;s<=1;s+=2){
      const slot=s<0?left:right
      const shoulder=.118+.81*strength*cos(phase)+s*bank*.14
      const lower=-.036+strength*cos(phase-.42)+s*bank*.19
      const wrist=-.111+1.05*strength*cos(phase-.87)+s*bank*.24
      const recovery=clamp(-sin(phase))*strength
      const open=spread*(1-.093*recovery)
      this.a.set(s*rootHalfWidth,chest,-.071)
      this.chord.set(0,mix(-.344,-.058+.135*strength*sin(phase),open),mix(.408,1,open))
      this.normal.set(s*(1-open),.14+.86*open,0)
      this.section(slot,s,rootHalfWidth,.172*len,-.071,-.03,
        mix(1.42,atan2(.041,.172*len-rootHalfWidth),open),mix(-.069,shoulder,spread))
      this.section(slot+1,s,.172*len,.312*len,-.03,-.084,
        mix(-1.472,atan2(-.054,.14*len),open),mix(.039,lower,spread))
      this.section(slot+2,s,.312*len,.547*len,-.084,-.084,
        mix(1.671,.008+.21*recovery,open),mix(-.025,wrist,spread))
    }
  }

  details(gaze:number, nod:number, rudder:number, fan:number, flare:number, tuck=1, dip=0){
    const m=this.joints
    m[head].makeRotationFromEuler(this.angles.set(nod,gaze,0,'YXZ'))
    this.a.set(0,.039,-.111)
    this.b.copy(this.a).applyMatrix4(m[head])
    m[head].setPosition(this.a.sub(this.b))
    m[tail].makeRotationFromEuler(this.angles.set(flare,rudder,rudder*.78,'YXZ'))
    m[tail].scale(this.a.set(fan,1,1))
    this.a.set(0,.011,.102)
    this.b.copy(this.a).applyMatrix4(m[tail])
    m[tail].setPosition(this.a.sub(this.b))
    if(!this.kite){
      const r=-this.mesh.rotation.x-1.018*tuck
      m[feet].makeRotationX(r)
      // Retain contact on the rail while the body rocks and crouches.
      m[feet].setPosition(0,-dip*cos(r),-dip*sin(r))
    }
  }
}

// The orbit ellipses are in world coordinates. Each stays above the full
// tree crowns on the far side of a different view into the valley.
const thermals=[
  {x:304,y:-51,z:-58,radius:23,rate:-.414,phase:.93},
  {x:593,y:-111,z:-223,radius:27,rate:.348,phase:4.05},
]
function soar(bird: Bird, i:number, clock:number) {
  const {x,y,z,radius,rate,phase}=thermals[i]
  const t=clock+phase*17
  const a=phase+rate*t+.133*sin(t*.581)
  const omega=rate+.077273*cos(t*.581)
  const dx=-radius*sin(a)*omega,dz=.756*radius*cos(a)*omega
  const dy=1.044*cos(.348*t)+.362*cos(t*.181)
  const speed=hypot(dx,dz)
  const bank=-Math.sign(rate)*Math.atan(.756*radius**2*Math.abs(omega)**3/(9.81*speed))
  const roll=bank+.064*sin(t*1.38)
  const beat=t*2.87
  const cycle=t/11.4-Math.floor(t/11.4)
  const strength=.58*smooth(.017,.048,cycle)*(1-smooth(.091,.142,cycle))
  bird.mesh.position.set(x+radius*cos(a),y+3*sin(.348*t)+2*sin(t*.181),z+.756*radius*sin(a))
  bird.mesh.rotation.set(.029+atan2(dy,speed)*.84,-atan2(dx,-dz),roll,'YXZ')
  bird.wings(1,beat*tau,strength,bank)
  bird.details(.073*sin(t*.87)-.12*bank,-.19+.065*sin(1.3*t),.152*sin(t*1.51)+.19*roll,
    .858+.093*cos(.92*t)-.082*dy,.096*dy+.049*sin(1.39*t))
}

class RailCrow {
  private launch=Infinity
  private readonly perch:Vector3
  private readonly threshold:number
  constructor(readonly bird:Bird,course:Course,readonly station:number,readonly direction:number){
    // Guard.ts, second fold of the W profile. These integer stations are
    // halfway between posts. The first road sign is well behind the birds.
    this.perch=asVec(pointAt(course.sample(station),-4.427,.841))
    this.threshold=station-(direction<0?13.9:15.4)
  }
  update(s:number,t:number,oldS:number,oldT:number,cut:boolean,day:boolean){
    const {direction:k,bird,perch,threshold}=this
    if(cut){
      // A seek into an existing takeoff cannot recover the car's previous
      // crossing time. Reconstruct it at a nominal 80 km/h and continue.
      this.launch=s<threshold?Infinity:t-(s-threshold)/22.22
    }else if(s<threshold-66){
      this.launch=Infinity
    }else if(oldS<threshold && s>=threshold && !Number.isFinite(this.launch)){
      this.launch=mix(oldT,t,(threshold-oldS)/(s-oldS))
    }
    const age=t-this.launch
    if(!bird.show(day?smooth(threshold-115,threshold-79,s)*(1-smooth(6.32,7.35,age)):0))return
    const fly=Number.isFinite(age)
    const u=fly?Math.max(0,age):0
    const alert=smooth(threshold-12,threshold,s)
    const dip=fly?-.023*(1-smooth(0,.063,u)):-.023*alert
    const lift=smooth(.036,.43,u)
    const wing=fly?mix(.04,1,smooth(.039,.153,u)):.04*smooth(threshold-1.46,threshold,s)
    const dx=7.78-4.63*exp(-1.49*u)
    const dz=k*(2.32+.79*cos(1.55*u))
    const x=7.78*u-4.63/1.49*(1-exp(-1.49*u))
    const z=k*(2.32*u+.79/1.55*sin(1.55*u))
    const phase=tau*((4.08+k*.109)*Math.max(0,u-.124)+.204*(1-exp(-1.96*u)))
    const beats=(1-.8*smooth(1.61,2.21,u)*(1-smooth(2.43,2.92,u)))*(1-.23*lift)
    const height=2.31*u+1.256*(1-exp(-1.928*u))-.043*lift*cos(phase)
    bird.mesh.position.copy(perch)
    bird.mesh.position.x+=x
    bird.mesh.position.z+=z
    bird.mesh.position.y+=perchHeight+height+dip
    const pitch=mix(.447+.013*sin(2.34*t+k)-.107*alert,.286+.038*cos(phase),lift)
    // Land along the rail, then turn out while pushing off. Delaying the
    // unfolding wrist keeps all feathers behind the shoulder drain.
    const yaw=-atan2(dx,-dz)-k*.534*(1-smooth(0,.29,u))
    bird.mesh.rotation.set(pitch,yaw,lift*k*.191*sin(u*1.55),'YXZ')
    bird.wings(wing,phase,beats,.09*k*lift)
    const look=fly?t-.8*u:t
    bird.details((1-lift)*(.21+.253*cos(look*1.74+k)+.76*alert)+lift*.047*sin(2.81*u),
      -.159+.047*sin(look*2.18+k),k*.097*sin(2*u),mix(.53,1.025,lift),
      -.052+.085*lift*sin(phase-.48),smooth(.081,.397,u),dip)
  }
}

/** Pose once per game clock sample, before updating scene matrices. */
export function buildBirds(rig:LightRig, course:Course){
  const glider=birdGeometry(true),corvid=birdGeometry(false)
  const kites=thermals.map((_,i)=>new Bird(rig,glider,true,'Black kite '+(i+1)))
  const crows=[new RailCrow(new Bird(rig,corvid,false,'Crow 1'),course,866,-1),
               new RailCrow(new Bird(rig,corvid,false,'Crow 2'),course,870,1)]
  let previousT=NaN,previousS=NaN,lit=false
  return (station:number,seconds:number)=>{
    const day=!rig.night && rig.uniforms.uRain.value<.5
    if(seconds===previousT && station===previousS && day===lit)return
    const dt=seconds-previousT
    const cut=!(dt>=0 && dt<=.4) || (dt===0 && station!==previousS) || Math.abs(station-previousS)>1.55+dt*85
    const p=course.sample(station)
    for(let i=0;i<kites.length;i++){
      const centre=thermals[i]
      const d2=(centre.x-p.x)**2+(centre.z-p.z)**2
      if(kites[i].show(day?1-smooth(177**2,249**2,d2):0))soar(kites[i],i,seconds)
    }
    for(const crow of crows)crow.update(station,seconds,previousS,previousT,cut,day)
    previousT=seconds
    previousS=station
    lit=day
  }
}
