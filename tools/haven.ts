import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
const dir = ".cache/haven"
await mkdir(dir, {recursive:true})
const headers={'User-Agent': 'Browser-Touge local content tools'}
export async function get(id:string, type = 'Diffuse', res = '1k', format = 'jpg') {
  let file = Bun.file(join(dir,id+'.json'))
  if (!await file.exists()) {
    const resp=await fetch('https://api.polyhaven.com/files/'+id,{headers})
    if (!resp.ok) throw Error(id+' '+resp.status)
    await Bun.write(file, await resp.text())
  }
  const info = (await Bun.file(join(dir,id+'.json')).json())[type]?.[res]?.[format]
  if (!info) throw Error([id,type,res,format].join(' '))
  const out=join(dir,[id,type,res].join('-')+'.'+format)
  if (await Bun.file(out).exists() && Bun.file(out).size===info.size) return out
  const resp=await fetch(info.url,{headers})
  const data=await resp.arrayBuffer()
  if (!resp.ok || createHash('md5').update(new Uint8Array(data)).digest('hex')!==info.md5) throw Error(info.url+' '+resp.status)
  await Bun.write(out,data)
  return out
}
if(import.meta.main) {
 const ids=process.argv.slice(2)
 const work=async()=>{while (ids.length) {
    const id=ids.shift()!
    try {console.log(id.startsWith('@')?await get(id.substring(1),'hdri','1k','hdr'):await get(id))} catch(err){ console.warn(String(err)) }
 }}
 await Promise.all([work(),work(),work()])
}

