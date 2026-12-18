/**
 * Produce an independent HTML file that runs from file://. The shell, JS,
 * shaders, models, texture maps and Earshot banks all travel together.
 * Assets become local object URLs, so the game uses its normal loaders.
 */
import { mkdir, readdir } from 'node:fs/promises'
import { extname } from 'node:path'
import assert from 'node:assert/strict'

const out='play/Touge.html'
const read=(file:string)=>Bun.file('dist/'+file)
const files: Array<[string,string,boolean,string]>=[]
const mime:Record<string,string>={
  '.glb':'model/gltf-binary','.webp':'image/webp','.mp3':'audio/mpeg','.hdr':'image/vnd.radiance',
  '.kit':'application/octet-stream',
}
for(const folder of ['audio','textures','models']){
  for(const name of (await readdir('dist/'+folder)).sort()){
    const path=folder+'/'+name
    const type=mime[extname(name)]
    assert(type,'Unknown asset type '+path)
    const data=await read(path).bytes()
    const shrink=/\.(glb|hdr|kit)$/.test(name)
    const bytes=shrink?Bun.gzipSync(data,{level:9,mtime:0}):data
    files.push([path,type,shrink,Buffer.from(bytes).toString('base64')])
  }
}
const html=await read('index.html').text()
const licence=await read('THREE-LICENSE.txt').text()
const script=/<script type="module"[^>]* src="\.\/(assets\/[^"]+\.js)"><\/script>/
const style=/<link rel="stylesheet"[^>]* href="\.\/(assets\/[^"]+\.css)">/
const moduleTag=html.match(script),styleTag=html.match(style)
assert(moduleTag&&styleTag,'Unexpected Vite entry point')
const js=await read(moduleTag[1]).text()
const css=await read(styleTag[1]).text()
assert.equal((await readdir('dist/assets')).length,2,'Web build introduced a separate dependency')
const boot=`
await (async function loadLocalFiles(){
  const table=document.getElementById('local-files')
  const resources=JSON.parse(table.textContent)
  table.remove()
  const paths=window.__passFiles=Object.create(null)
  await Promise.all(resources.map(async ([path,mime,compressed,base64])=>{
    let bytes
    if(Uint8Array.fromBase64) bytes=Uint8Array.fromBase64(base64)
    else {
      const data=atob(base64)
      bytes=new Uint8Array(data.length)
      for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i)
    }
    let blob=new Blob([bytes],{type:mime})
    if(compressed){
      const stream=blob.stream().pipeThrough(new DecompressionStream('gzip'))
      blob=new Blob([await new Response(stream).arrayBuffer()],{type:mime})
    }
    paths[path]=URL.createObjectURL(blob)
  }))
})().catch(error=>{
  document.querySelector('#load p').textContent='The offline package could not open. Use a current WebGL 2 browser. '+String(error).slice(0,130)
  throw error
})
`
const bundle=html.replace(/<link rel="manifest"[^>]*>/,'').replace(script,'').replace(style,()=>'<style>'+css+'</style>')
  .replace('</body>',()=>`<!-- Three.js\n${licence} -->\n<script type="application/json" id="local-files">${JSON.stringify(files)}</script>
<script type="module">${boot};\n${js.replace(/<\/script/gi,'<\\/script')}</script>\n</body>`)
assert(!/<(?:script|link)[^>]+(?:src|href)="[./]/i.test(bundle),'Unbundled resource')
await mkdir('play',{recursive:true})
const bytes=await Bun.write(out,bundle)
console.log(out+' · '+files.length+' assets · '+(bytes/1048576).toFixed(2)+' MiB')
