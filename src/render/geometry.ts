import {
  BufferGeometry, Float32BufferAttribute, Matrix4, Color, Vector3,
  Mesh, Material, Object3D, CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter,
} from 'three'

export type XYZ = {x:number; y:number; z:number}
export const vec = (x=0, y=0, z=0) => new Vector3(x,y,z)
export const asVec = (p:XYZ) => vec(p.x,p.y,p.z)
export const white = new Color(1,1,1)

/** Indexed triangles, with seams only where intentional. Used for swept surfaces,
 * terrain, branch forks and trim that share one draw call. */
export class Batch {
  positions:number[] = []
  uv:number[] = []
  colors:number[] = []
  indices:number[] = []
  get length() { return this.positions.length/3 }

  point(p:XYZ, u=0,v=0,c:Color=white) {
    this.positions.push(p.x,p.y,p.z)
    this.uv.push(u,v)
    this.colors.push(c.r,c.g,c.b)
    return this.length-1
  }
  quad(a:number,b:number,c:number,d:number,flip=false) {
    if (flip) this.indices.push(a,c,b,a,d,c)
    else this.indices.push(a,b,c,a,c,d)
  }
  plane(a:XYZ,b:XYZ,c:XYZ,d:XYZ,tint=white, u=1, v=1) {
    const n=this.length
    this.point(a,0,0,tint); this.point(b,u,0,tint)
    this.point(c,u,v,tint); this.point(d,0,v,tint)
    this.quad(n,n+1,n+2,n+3)
  }
  grid(nu:number,nv:number,fn:(u:number,v:number)=>XYZ,flip=false) {
    for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++) {
      const u=i/nu, v=j/nv
      const n=this.point(fn(u,v),u,v)
      if(i&&j) this.quad(n-nu-2,n-nu-1,n,n-1,flip)
    }
    return this
  }
  /** Tapered beam with arbitrary orientation, UV along its length. */
  tube(from:XYZ,to:XYZ,r0:number,r1:number,sides=6,c0=white,c1=c0,us=1,vs=1) {
    const axis=asVec(to).sub(from).normalize()
    const a=Math.abs(axis.y)>.97 ? vec(1,0,0) : vec(0,1,0)
    const b=vec().crossVectors(axis,a).normalize()
    a.crossVectors(b,axis)
    const r=vec(), p=vec()
    for(let i=0;i<=sides;i++){
      const u=i/sides
      r.copy(a).multiplyScalar(Math.cos(u*2*Math.PI)).addScaledVector(b,Math.sin(u*2*Math.PI))
      const n=this.point(p.copy(from).addScaledVector(r,r0),u*us,0,c0)
      this.point(p.copy(to).addScaledVector(r,r1),u*us,vs,c1)
      if(i) this.quad(n-2,n,n+1,n-1)
    }
  }
  /** Transform and append an existing primitive once at construction time. */
  append(geometry:BufferGeometry, matrix:Matrix4, tint=white) {
    const pos=geometry.getAttribute('position'), tex=geometry.getAttribute('uv')
    const p=vec(), start=this.length, ind=geometry.index
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(matrix)
      this.point(p,tex?.getX(i)??0,tex?.getY(i)??0,tint)
    }
    for(let i=0;i<(ind?.count??pos.count);i++) this.indices.push(start+(ind?ind.getX(i):i))
  }
  geometry(normals=true) {
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    g.setIndex(this.indices)
    if (normals) g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
  add(parent:Object3D, material:Material, shadow=0, normals=true) {
    const mesh=new Mesh(this.geometry(normals),material)
    if (shadow) mesh.layers.enable(shadow)
    parent.add(mesh)
    return mesh
  }
}

export function painted(w:number,h:number,paint:(g:CanvasRenderingContext2D)=>void,srgb=true){
  const canvas=document.createElement('canvas')
  canvas.width=w; canvas.height=h
  const g=canvas.getContext('2d')!
  paint(g)
  const texture=new CanvasTexture(canvas)
  if (srgb) texture.colorSpace=SRGBColorSpace
  texture.minFilter=LinearMipmapLinearFilter
  texture.anisotropy=4
  return texture
}
