import type {Box3,Vector3} from 'three'

type Point=Pick<Vector3,'x'|'z'>

/** The switchbacks double back, so group by map coordinates, not road distance.
 * Build once. Reuse the candidate array until the eye crosses a cell edge. */
export class MapGrid<T>{
  private cells=new Map<number,T[]>()
  private candidates:T[]=[]
  private left=Infinity
  private right=Infinity
  private top=Infinity
  private bottom=Infinity
  constructor(items:T[],position:(item:T)=>Point,private size=48){
    for(const item of items){
      const p=position(item)
      const key=Math.floor(p.x/size)*65536+Math.floor(p.z/size)
      let cell=this.cells.get(key)
      if(!cell)this.cells.set(key,cell=[])
      cell.push(item)
    }
  }
  nearby(p:Point,r:number){
    const a=Math.floor((p.x-r)/this.size),b=Math.floor((p.x+r)/this.size)
    const c=Math.floor((p.z-r)/this.size),d=Math.floor((p.z+r)/this.size)
    if(this.left!==a||this.right!==b||this.top!==c||this.bottom!==d){
      this.left=a;this.right=b;this.top=c;this.bottom=d
      this.candidates.length=0
      for(let x=a;x<=b;x++)for(let z=c;z<=d;z++){
        const cell=this.cells.get(x*65536+z)
        if(cell)for(const item of cell)this.candidates.push(item)
      }
    }
    return this.candidates
  }
}

/** Reject a whole bounding box only if a continuous terrain grid line
 * crosses every ray to it above its projected top. No GPU queries, readbacks
 * or previous-frame visibility. A valley or a missing edge keeps it visible. */
export function behindRidge(eye:Vector3,box:Box3,h:Float32Array,nx:number,nz:number,
  originX:number,originZ:number,cell:number){
  const {min,max}=box
  const dx=Math.max(min.x-eye.x,eye.x-max.x)
  const dz=Math.max(min.z-eye.z,eye.z-max.z)
  const xMajor=dx>dz,near=xMajor?dx:dz
  if(near<24)return false
  const axis=xMajor?'x':'z',cross=xMajor?'z':'x'
  const far=near+max[axis]-min[axis]
  const direction=eye[axis]<min[axis]?1:-1
  const base=(eye[axis]-(xMajor?originX:originZ))/cell
  const side=(eye[cross]-(xMajor?originZ:originX))/cell
  const lo=(min[cross]-eye[cross])/cell,hi=(max[cross]-eye[cross])/cell
  const left=lo/(lo<0?near:far),right=hi/(hi<0?far:near)
  const rise=max.y-eye.y,slope=rise/(rise<0?far:near)
  const stride=xMajor?nx+1:1
  // Only use nearby terrain, well within the 410 m tile visibility radius.
  for(let line=Math.round(base)+direction*6;;line+=direction*4){
    const dist=(line-base)*direction*cell
    if(dist>=near-.1||dist>160||line<0||line>(xMajor?nx:nz))return false
    const a=Math.floor(side+left*dist),b=Math.ceil(side+right*dist)
    if(a<0||b>(xMajor?nz:nx)||Math.max(side-a,b-side)*cell>160)continue
    const top=eye.y+dist*slope+.4
    const start=(xMajor?line:line*(nx+1))+a*stride
    let index=start
    const end=start+(b-a)*stride
    while(index<=end&&h[index]>top)index+=stride
    if(index>end)return true
  }
}
