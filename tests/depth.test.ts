import {expect,test} from 'bun:test'
import {Mesh,MeshBasicMaterial,type Object3D} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {CarDepth} from '../src/render/car/depth'
import {Popups} from '../src/render/car/popup'

// Hash in draw order at each independent pivot, including the actual
// coordinates addressed by each index. This catches e.g. a broken index
// offset in a combined batch even if the total face count hasn't changed.
function silhouette(root:Object3D,layer:number){
  let calls=0
  const pivots=new Map<string,number>()
  root.traverseVisible(m=>{
    if(!(m instanceof Mesh)||!m.layers.isEnabled(layer)||m.material.transparent)return
    const g=m.geometry
    const v=g.attributes.position
    const points=new Uint32Array(v.array.buffer,v.array.byteOffset,v.array.length)
    const pivot=m.parent!.uuid
    let h=pivots.get(pivot)??2166136261
    for(let i=0;i<(g.index?.count??v.count);i++){
      const k=3*(g.index?.array[i]??i)
      h=Math.imul(h^points[k],16777619)
      h=Math.imul(h^points[k+1],16777619)
      h=Math.imul(h^points[k+2],16777619)
    }
    pivots.set(pivot,h)
    calls++
  })
  return {pivots,calls}
}

for(const id of ['kaido','tsuru'])test(id+' shadow batches preserve the opaque shell at every pivot',async()=>{
  const bytes=await Bun.file(new URL('../public/models/'+id+'.glb',import.meta.url)).arrayBuffer()
  const root=(await new GLTFLoader().parseAsync(bytes,'')).scene
  if(id==='tsuru')new Popups(root.getObjectByName('Body')!).update(.26,true)
  const depth=new CarDepth()
  const material=new MeshBasicMaterial()
  const original=silhouette(root,0)
  depth.set(root,material,0,0)
  const rival=silhouette(root,5)
  expect(rival.pivots).toEqual(original.pivots)
  expect(rival.calls).toBeLessThan(original.calls/2)
  expect(silhouette(root,0)).toEqual(original)
  const batch=root.getObjectByName('Shadow of Body') as Mesh
  expect(batch.material).toBe(material)
  let disposals=0
  batch.geometry.addEventListener('dispose',()=>disposals++)
  depth.assign(root,true)
  expect(silhouette(root,4)).toEqual(rival)
  expect(silhouette(root,5).calls).toBe(0)
  depth.set(root,material,0,0)
  expect(disposals).toBe(0)
  const spin=root.getObjectByName('Spin_FL')!
  const rim=spin.children.find(x=>x instanceof Mesh&&x.layers.isEnabled(0)&&!x.material.transparent)!
  rim.visible=false
  depth.set(root,material,1,0)
  expect(disposals).toBe(1)
  expect(silhouette(root,4).pivots).toEqual(silhouette(root,0).pivots)
  expect(silhouette(root,5).calls).toBe(0)
  depth.clear()
  expect(root.getObjectByName('Shadow of Body')).toBeUndefined()
  material.dispose()
})
