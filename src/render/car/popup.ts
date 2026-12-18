import {
  BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, Mesh,
  Object3D, Vector3,
} from 'three'

// First triangle and length in each Tsuru material batch, taken directly
// from the editable Blender objects by art/popup/faces.py. Both lamps
// share a cross shaft. Their optical coordinates remain in the car frame.
const ranges = {
  Pearl:[36370,1416], Satin:[5712,616], Shutline:[4552,1160],
  Aluminium:[260,416], Chrome:[894,288], Head:[376,384], Optic:[0,340],
  Rubber:[3746,144], Steel:[640,224], Titanium:[228,224],
} as const
const hingeHeight=.724

function part(source:BufferGeometry,at:number,count:number,moving:boolean) {
  const triangles=source.index!.array
  const mapping=new Int32Array(source.getAttribute('position').count).fill(-1)
  const start=at*3, end=(at+count)*3
  const indices=moving?triangles.slice(start,end):triangles.slice(0,triangles.length-count*3)
  if(!moving) indices.set(triangles.subarray(end),start)
  const points=new Int32Array(Math.min(mapping.length,indices.length))
  let size=0
  for(let i=0;i<indices.length;i++) {
    const v=indices[i]
    if (mapping[v]===-1) {
      mapping[v]=size
      points[size++]=v
    }
    indices[i]=mapping[v]
  }
  const subset=new BufferGeometry()
  subset.setIndex(new BufferAttribute(indices,1))
  for(const [name,attr] of Object.entries(source.attributes)) {
    const n=attr.itemSize
    const values=attr.array.slice(0,size*n)
    for (let i=0;i<size;i++) {
      for(let j=0;j<n;j++) values[i*n+j]=attr.array[points[i]*n+j]
    }
    subset.setAttribute(name,new BufferAttribute(values,n,attr.normalized))
  }
  return subset
}

// Build a narrow rolled reveal over the original continuous bonnet. Project
// every station onto its actual triangulation so the gap follows the crown.
function reveal(shell:BufferGeometry) {
  const p=shell.getAttribute('position'),indices=shell.index!
  // Bin by lateral position once so a garage swap does not test every
  // front-end triangle against every edge sample.
  const strips=Array.from({length:32},()=>[] as number[])
  const bin=(x:number)=>Math.max(0,Math.min(31,Math.floor(32*x)))
  for(let i=0;i<indices.count;i+=3) {
    const a=indices.getX(i)
    if(p.getY(a)<=.48 || p.getZ(a)>=-1.39 || p.getX(a)<=.225 || p.getX(a)>=.842)continue
    const b=indices.getX(i+1),c=indices.getX(i+2)
    const left=bin(Math.min(p.getX(a),p.getX(b),p.getX(c))-.00001)
    const right=bin(Math.max(p.getX(a),p.getX(b),p.getX(c))+.00001)
    for(let j=left;j<=right;j++) strips[j].push(a,b,c)
  }
  function height(x:number,z:number) {
    let high=0
    const triangles=strips[bin(x)]
    for (let i=0;i<triangles.length;i+=3) {
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2]
      const ax=p.getX(a),az=p.getZ(a),bx=p.getX(b)-ax,bz=p.getZ(b)-az
      const cx=p.getX(c)-ax,cz=p.getZ(c)-az
      const det=bx*cz-bz*cx
      if(Math.abs(det)<1e-11) continue
      const u=((x-ax)*cz-(z-az)*cx)/det,v=((z-az)*bx-(x-ax)*bz)/det
      if(u>=-1e-5 && v>=-1e-5 && u+v<=1.00001)
        high=Math.max(high,p.getY(a)*(1-u-v)+p.getY(b)*u+p.getY(c)*v)
    }
    if (high<.52) throw new Error('Missing Tsuru bonnet under headlight reveal')
    return high
  }
  // Same developed pressing as foot() in the authored popups. Round each
  // corner over an 11 mm radius and follow the swept leading edge in plan.
  const path:Vector3[]=[]
  function station(u:number,v:number) {
    const x=.357+.334*u+.018*v, q=x/(.8622+.054*v)
    const z=-2.052+.466*v
    const f=Math.max(0,(-z-1.756)/.521)
    // The nose has a rolled overhang. Seat the trim at its projected
    // footprint with the linkage closed, tapering to zero at the pivot.
    const overhang=(.009+.006*u)*(1-v)
    path.push(new Vector3(x,0,z+(.113*q*q+.126*q**8)*f*f*(3-2*f)-overhang))
  }
  for (let j=0;j<4;j++) {
    const a=(j-2)*Math.PI*.5
    const center=(k:number)=>[k===0||k===3?.011:.323,k<=1?.011:.455]
    const [x,z]=center(j),[nx,nz]=center((j+1)%4)
    for(let i=0;i<6;i++){
      const t=a+i*Math.PI/12
      station((x+.011*Math.cos(t))/.334,(z+.011*Math.sin(t))/.466)
    }
    const end=a+Math.PI*.5
    for(let i=0;i<28;i++)
      station((x+(nx-x)*i/28+.011*Math.cos(end))/.334,(z+(nz-z)*i/28+.011*Math.sin(end))/.466)
  }
  const projected=path.map((a,i)=>{
    const tangent=path[(i+1)%path.length].clone().sub(path[(i+path.length-1)%path.length]).normalize()
    const y=height(a.x,a.z)
    const slope=(height(a.x-.005*tangent.z,a.z+.005*tangent.x)-y)/-.005
    return {a,y,slope,tangent}
  })
  function strip(profile:number[][]) {
    const verts:number[]=[],faces:number[]=[]
    for(const sign of [1,-1]) {
      const first=verts.length/3
      for(let i=0;i<projected.length;i++){
        const {a,y,slope,tangent}=projected[i]
        for(const [w,h] of profile) {
          const x=a.x+w*tangent.z,z=a.z-w*tangent.x
          verts.push(x*sign,y+h+slope*w,z)
        }
        for(let j=0;j<profile.length-1;j++) {
          const b=first+i*profile.length+j,c=first+((i+1)%path.length)*profile.length+j
          if(sign>0) faces.push(b,c,b+1,b+1,c,c+1)
          else faces.push(b,b+1,c,b+1,c+1,c)
        }
      }
    }
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(verts,3))
    g.setAttribute('_cavity',new BufferAttribute(new Uint8Array(verts.length/3*4),4,true))
    g.setIndex(faces)
    g.computeVertexNormals()
    return g
  }
  // The pressed edge picks up a thin reflection just inside the rubber.
  return {
    seal:strip([[-.0028,-.0005],[-.002,.0008],[.00165,.0008],[.0026,-.0005]]),
    lip:strip([[-.006,-.00045],[-.0048,.00048],[-.0038,.00113],[-.0028,.00132],[-.002,.00086],[-.0016,-.00022]]),
  }
}

export class Popups {
  private readonly shaft=new Group()
  private readonly rim:Mesh
  private readonly parts:BufferGeometry[]=[]
  private readonly shade:BufferAttribute
  private readonly original:Uint8Array
  private readonly hood:number[]=[]
  private phase=-1
  private opening=0
  get lift() { return this.opening }

  constructor(shell:Object3D,private readonly ghost=false) {
    const rest=new Group()
    const axis=this.shaft
    axis.name='HeadlampShaft'
    axis.position.set(0,hingeHeight,-1.594)
    rest.name='HeadlampCarrier'
    rest.position.copy(axis.position).negate()
    axis.add(rest)
    for(const [name,[at,count]] of Object.entries(ranges)) {
      const mesh=shell.getObjectByName('Body_'+name) as Mesh
      const source=mesh.geometry
      const lamp=mesh.clone(false)
      lamp.name='Popups_'+name
      lamp.geometry=part(source,at,count,true)
      mesh.geometry=part(source,at,count,false)
      this.parts.push(mesh.geometry,lamp.geometry)
      rest.add(lamp)
    }
    const paint=shell.getObjectByName('Body_Pearl') as Mesh
    const bonnet=paint.geometry
    const gasket=shell.getObjectByName('Body_Shutline') as Mesh
    const {seal,lip}=reveal(bonnet)
    this.rim=new Mesh(seal,gasket.material)
    const rolled=new Mesh(lip,paint.material)
    rolled.name='PodReturn'
    this.rim.add(rolled)
    this.rim.name='PodReveal'
    this.parts.push(seal,lip)
    shell.add(axis,this.rim)
    // The original occlusion bake contains the raised units. Remove only
    // their contact shadow as the motor folds them under the bonnet.
    const p=bonnet.getAttribute('position')
    this.shade=bonnet.getAttribute('_cavity') as BufferAttribute
    this.original=(this.shade.array as Uint8Array).slice()
    for(let i=0;i<p.count;i++) {
      const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i)
      if (x>.205 && x<.84 && z< -1.39 && z> -2.206 && y>.518 && Math.abs(bonnet.getAttribute('normal').getY(i))>.61)
        this.hood.push(i*4)
    }
  }

  update(dt:number,raised:boolean) {
    const end=raised?1:0
    if(this.phase===end)return
    const step=(Number.isFinite(dt)?Math.max(0,dt):0)/(raised?.61:.54)
    let phase=this.phase<0?end:raised?this.phase+step:this.phase-step
    if(phase<1e-8) phase=0
    else if(phase>1-1e-8) phase=1
    if(phase===this.phase)return
    this.phase=phase
    // Constant-speed crank. The connecting rod slows at both dead centres.
    this.opening=.5-.5*Math.cos(Math.PI*phase)
    this.shaft.visible=phase>0
    const folded=1-this.opening
    // A short cam draws the rear edge down onto its gasket at the very end.
    this.shaft.position.y=hingeHeight-.015*folded**22
    this.shaft.rotation.x=-.452*folded
    this.rim.visible=!this.ghost&&phase<1
    const weight=this.opening
    const data=this.shade.array
    for(const k of this.hood) for(let j=k;j<k+4;j++) data[j]=Math.round(this.original[j]*weight)
    this.shade.clearUpdateRanges()
    this.shade.addUpdateRange(this.hood[0],this.hood[this.hood.length-1]-this.hood[0]+4)
    this.shade.needsUpdate=true
  }

  dispose() {
    this.shaft.removeFromParent()
    this.rim.removeFromParent()
    for(const geometry of this.parts) geometry.dispose()
  }
}
