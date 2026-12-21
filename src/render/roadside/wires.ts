import { BufferGeometry, Float32BufferAttribute, FrontSide, Mesh, Vector3 } from 'three'
import type { Course } from '../../sim/course'
import type { LightRig } from '../light'
import { conductors, lineSpan, type Site } from './survey'

const vertex=/* glsl */ `
  uniform float uWirePixel;
  varying vec3 vP, vN, vC;
  varying vec2 vUv;
  void main(){
    vec4 p=modelMatrix*vec4(position,1.);
    vP=p.xyz;
    vN=normal;
    float width=length(p.xyz-cameraPosition)*.000385;
    float radius=uv.x+clamp(width-uv.x,0.,.049);
    float coverage=1.;
    #ifdef POWER_LINES
      // A conductor narrower than a pixel can disappear for several
      // metres between samples. Spread its opacity over a continuous
      // projected tube, leaving the physical and shadow meshes alone.
      float depth=-(viewMatrix*p).z;
      float pixels=depth*uWirePixel/projectionMatrix[1][1];
      float projected=max(radius,min(.24,pixels*1.43));
      coverage=radius/projected;
      radius=projected;
    #endif
    p.xyz+=normal*(radius-uv.x);
    vUv=vec2(min(1.,uv.x/max(.0001,width)),coverage);
    vC=color;
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`
const fragment=/* glsl */ `
  void main(){
    vec3 n=normalize(vN);
    vec3 V=normalize(cameraPosition-vP);
    float sun=max(.0,dot(n,uSun));
    // A wet jacket is darker with a narrow sky reflection. Fade that
    // reflection with the actual pixel coverage of a distant conductor.
    float film=uWet*vUv.x;
    float spec=pow(max(0.,dot(n,normalize(uSun+V))),24.+41.*film);
    vec3 col=vC*(1.-.18*film)*(skyLight(n)*.84+uSunlight*sun)+uSunlight*(.037+.061*film)*spec;
    col+=uSky*.028*film*smoothstep(-.15,.79,reflect(-V,n).y);
    gl_FragColor=vec4(atmos(mix(col,uHaze,.31*(1.-vUv.x)),vP),vUv.y);
  }
`

/** A continuous indexed tube per cable. Sharing the ring at each knot is
 * important where the tangent changes. Independent cylinders leave pinholes. */
class Loom {
  positions:number[]=[]
  normals:number[]=[]
  uvs:number[]=[]
  colors:number[]=[]
  indices:number[]=[]
  add(span: ReturnType<typeof lineSpan>){
    const {start,end,steps,sag,radius}=span
    const side=new Vector3(end.z-start.z,0,start.x-end.x).normalize()
    const vertical=new Vector3(),v=new Vector3(),offset=new Vector3(),tangent=new Vector3()
    const sides=5
    for(let i=0;i<=steps;i++){
      const t=i/steps
      v.lerpVectors(start,end,t)
      v.y-=4*t*(1-t)*sag
      tangent.subVectors(end,start)
      tangent.y-=4*sag*(1-2*t)
      vertical.crossVectors(tangent,side).normalize()
      const lo=this.positions.length/3
      for(let j=0;j<sides;j++){
        const theta=j*Math.PI*2/sides
        offset.copy(side).multiplyScalar(Math.cos(theta)).addScaledVector(vertical,Math.sin(theta))
        this.normals.push(offset.x,offset.y,offset.z)
        offset.multiplyScalar(radius).add(v)
        this.positions.push(offset.x,offset.y,offset.z)
        this.uvs.push(radius,t)
        this.colors.push(.021,.022,.024)
        if(i){
          const a=lo+j, b=lo+(j+1)%sides
          this.indices.push(a-sides,b-sides,b,a-sides,b,a)
        }
      }
    }
  }
  finish(){
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uvs,2))
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    g.setIndex(this.indices)
    g.computeBoundingSphere()
    return g
  }
}

export const lineMaterial=(rig:LightRig)=>rig.world(fragment,{},vertex)

export function buildWires(rig: LightRig,course: Course,poles: Site[],spacing: number){
  const material=lineMaterial(rig)
  material.defines.POWER_LINES=1
  material.side=FrontSide
  material.transparent=true
  material.depthWrite=false
  const bySector=new Map<number,Loom>()
  for(let i=1;i<poles.length;i++){
    const a=poles[i-1],b=poles[i]
    const key=Math.floor(a.s/spacing)
    let lines=bySector.get(key)
    if(!lines){lines=new Loom();bySector.set(key,lines)}
    for(const conductor of conductors)lines.add(lineSpan(course,a,b,conductor))
  }
  const meshes=new Map<number,Mesh>()
  for(const [index,loom] of bySector){
    const cable=new Mesh(loom.finish(),material)
    cable.name='Service lines'
    cable.layers.enable(1)
    meshes.set(index,cable)
  }
  return meshes
}
