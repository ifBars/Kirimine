import { Color, Group, Matrix4, Vector3 } from 'three'
import { Batch, vec } from '../geometry'
import type { LightRig } from '../light'
import type { Site } from './survey'
import { lineMaterial } from './wires'

const screen=/* glsl */ `
  // Integral of a periodic strip of wire, evaluated at the two pixel
  // boundaries. Above a full repeat, blend to the mean coverage. A hard
  // cutout would sparkle at speed and disappear at shallow viewing angles.
  float integrated(float x,float width){
    x+=width*.5;
    return floor(x)*width+min(fract(x),width);
  }
  float wire(float phase,float width){
    float w=max(.001,fwidth(phase));
    float a=integrated(phase+.5*w,width)-integrated(phase-.5*w,width);
    return mix(clamp(a/w,0.,1.),width,smoothstep(.55,1.1,w));
  }
  void main(){
    vec3 v=cameraPosition-vP;
    float range=length(v);
    vec3 V=normalize(v), n=normalize(vN);
    n=dot(n,V)<0.?-n:n;
    float oblique=1.35-.5*dot(n,V);
    vec2 t=vUv*vec2(8.7,9.25);
    float up=wire(t.x+t.y,.055*oblique);
    float down=wire(t.x-t.y,.055*oblique);
    // Four intermediate tension strands beneath the woven wire. The upper
    // and lower ropes are geometry so they keep their outline against sky.
    float rope=wire(vUv.y/.36,.043);
    float coverage=1.-(1.-up)*(1.-down)*(1.-rope);
    float alpha=coverage*(1.-smoothstep(40.,116.,range));
    if(alpha<.003)discard;
    float stain=noise2(vec2(vUv.x*.8,vUv.y*.45));
    float oxidation=smoothstep(.43,.76,stain+.12*noise2(vUv*9.1));
    vec3 steel=mix(vec3(.039,.045,.04),vec3(.116,.052,.019),oxidation);
    steel=mix(steel,vec3(.072,.077,.073),.58*rope);
    vec3 light=skyLight(n)*.77+directSun(vP,n)+localLights(vP,n,0.);
    float film=uWet*(1.-.44*oxidation);
    vec3 c=steel*light*(1.-.25*film)+uSky*(.013+.021*up+.018*film*(up+rope));
    gl_FragColor=vec4(atmos(c,vP),alpha);
  }
`

const braid=new Color(0x484946), ferrule=new Color(0x89857a), brace=new Color(0x666b68)
const seat=(post:Site,y:number,z=-.091)=>new Vector3(0,y,z-.058*y).applyMatrix4(post.transform)

function rod(steel:Batch,a:Vector3,b:Vector3,radius:number,finish:Color){
  const first=steel.length
  steel.tube(a,b,radius,radius,6,finish)
  // The same narrow-line material as the power conductors uses this radius
  // to retain fractional pixel coverage in distant spans.
  for(let i=first;i<steel.length;i++)steel.uv[2*i]=radius
}

function stay(steel:Batch,a:Site,b:Site){
  const high=seat(a,1.89,.075), low=seat(b,.169,.075)
  rod(steel,high,low,.026,brace)
  const at=(f:number)=>high.clone().lerp(low,f)
  for(const t of [.033,.933]){
    rod(steel,at(t-.027),at(t+.028),.043,ferrule)
    rod(steel,at(t+.018),at(t+.022),.046,braid)
  }
}

function web(row:Site[],mesh:Batch,steel:Batch){
  stay(steel,row[0],row[1])
  stay(steel,row.at(-1)!,row.at(-2)!)
  let distance=0
  for(let i=1;i<row.length;i++){
    const a=row[i-1],b=row[i]
    const length=a.origin.distanceTo(b.origin)
    const slack=.021+.009*Math.cos(a.s*22.134)
    const out=vec().setFromMatrixColumn(a.transform,2)
    const divisions=6
    const prev=vec()
    for(let j=0;j<=5;j++){
      const h=.153+j*.36
      const left=seat(a,h), right=seat(b,h)
      for(let k=0;k<=divisions;k++){
        const t=k/divisions
        const sag=4*t*(1-t)
        const p=left.clone().lerp(right,t)
        // The ropes droop between fixings. Let the fabric belly slightly
        // toward the road between the two heavier edge cables.
        p.y-=slack*sag
        p.addScaledVector(out,.045*sag*Math.sin(j*Math.PI/5))
        const m=mesh.point(p,distance+t*length,j*.36)
        if(j&&k)mesh.quad(m-divisions-2,m-divisions-1,m,m-1)
        if((j===0||j===5)&&k)rod(steel,prev,p,.011,braid)
        prev.copy(p)
      }
    }
    distance+=length
  }
}

export function buildNetting(rig:LightRig, fences:Site[][], spacing:number){
  const cable=lineMaterial(rig)
  const wire=rig.world(screen)
  wire.depthWrite=false
  wire.transparent=true
  wire.forceSinglePass=true
  const sections=new Map<number,Group>()
  for(const row of fences){
    const sector=Math.floor(row[Math.floor(row.length/2)].s/spacing)
    const group=sections.get(sector)??new Group()
    const steel=new Batch(), mesh=new Batch()
    web(row,mesh,steel)
    steel.add(group,cable,1).name='Tension cables'
    mesh.add(group,wire).name='Rockfall net'
    sections.set(sector,group)
  }
  return sections
}
