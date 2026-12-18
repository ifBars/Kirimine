import {BufferAttribute,BufferGeometry,Mesh,type Object3D,type Material} from 'three'

// A paint batch, a window gasket and the metal pressings sharing one rigid
// pivot cast a single silhouette. The colour pass still uses the originals.
// Only batch the Blender exports whose local transform is fixed. The driver,
// moving wiper blades, illuminated instruments and glass stay independent.
const fixed=/^(?:Body|Cabin|HeadlampCarrier|Steering|Tach|Boost|Speed|Hub_[FR][LR]|Spin_\w+|(?:Kaido|Tsuru)(?:Circuit|Street))$/

function combine(parts:Mesh[]){
  let n=0,m=0
  for(const part of parts){
    n+=part.geometry.attributes.position.count
    m+=part.geometry.index!.count
  }
  const xyz=new Float32Array(n*3)
  const indices=n>65535?new Uint32Array(m):new Uint16Array(m)
  let base=0,offset=0
  for(const part of parts){
    const g=part.geometry
    const vertices=g.attributes.position
    const from=g.index!.array
    xyz.set(vertices.array,base*3)
    for(let k=0;k<from.length;k++)indices[offset++]=base+from[k]
    base+=vertices.count
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(xyz,3))
  g.setIndex(new BufferAttribute(indices,1))
  g.computeBoundingSphere()
  return g
}

export class CarDepth{
  private readonly batches=new Set<Mesh>()
  private readonly originals=new Set<Mesh>()
  private style=-1
  private layer=5

  set(root:Object3D,material:Material,wheel:number,kit:number){
    const style=wheel+kit*8
    if(this.style===style)return
    this.clear()
    this.style=style
    // Build after a wheel swap. The hidden factory barrels do not appear
    // in shadows. The moving lamp cover follows its own shaft transform.
    const pivots:Object3D[]=[]
    root.traverse(o=>{if(fixed.test(o.name))pivots.push(o)})
    for(const node of pivots){
      const prefix=node.name==='HeadlampCarrier'?'Popups_':node.name+'_'
      const parts:Mesh[]=[]
      for(const part of node.children){
        if(!(part instanceof Mesh)||!part.name.startsWith(prefix)||!part.visible||
           part.material.transparent||part.morphTargetInfluences||!part.geometry.index)continue
        const pos=part.geometry.attributes.position
        if(!pos.isBufferAttribute||pos.itemSize!==3||part.position.lengthSq()!==0||
           part.quaternion.w!==1||part.scale.x!==1||part.scale.y!==1||part.scale.z!==1)continue
        parts.push(part)
      }
      if(parts.length<2)continue
      const batch=new Mesh(combine(parts),material)
      batch.name='Shadow of '+node.name
      batch.layers.set(this.layer)
      node.add(batch)
      this.batches.add(batch)
      for(const part of parts)this.originals.add(part)
    }
    this.assign(root,this.layer===4)
  }

  assign(root:Object3D,player:boolean){
    const layer=this.layer=player?4:5
    root.traverse(o=>{
      if(!(o instanceof Mesh)||'isSkinnedMesh' in o)return
      if(this.batches.has(o)){o.layers.set(layer);return}
      o.layers.disable(4)
      o.layers.disable(5)
      if(!o.material.transparent&&!this.originals.has(o))o.layers.enable(layer)
    })
  }

  clear(){
    for(const m of this.batches){
      m.removeFromParent()
      m.geometry.dispose()
    }
    this.batches.clear()
    this.originals.clear()
    this.style=-1
  }
}
