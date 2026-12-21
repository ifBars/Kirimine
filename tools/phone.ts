/** Temporary LAN test host. Only serve a compiled phone build and accept bounded
 * measurements. A rebuilt entry point signals the idle phone to run again. */
import {appendFile, mkdir} from 'node:fs/promises'
import {isIPv4} from 'node:net'
import {networkInterfaces} from 'node:os'

const host=process.argv[2]??Object.values(networkInterfaces()).flat().find(i=>
  i?.family==='IPv4'&&!i.internal&&i.address.startsWith('192.168.'))?.address
if(!host||!isIPv4(host)||! /^(127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))
  throw Error('Pass your LAN IPv4 address to bun run phone')
const root='.qa/phone-site/'
const base='/'+crypto.randomUUID().slice(0,8)+'/'
const entry=Bun.file(root+'index.html')
if(!await entry.exists())throw Error('Run bun run phone:build first')
const directory='.qa/phone-runs'
await mkdir(directory,{recursive:true})
const log=directory+'/'+Date.now()+'.jsonl'
const revision=async()=>Bun.hash(await Bun.file(root+'index.html').text()).toString(16)
const server=Bun.serve({
  hostname:host,port:5191,maxRequestBodySize:8192,
  async fetch(req){
    const url=new URL(req.url)
    const fail=()=>new Response('Not found',{status:404})
    if(!url.pathname.startsWith(base))return fail()
    const path=url.pathname.slice(base.length)
    if(path==='report'&&req.method==='POST'&&req.headers.get('origin')===url.origin){
      const data=await req.json().catch(()=>null)
      if(!data||typeof data!=='object')return fail()
      await appendFile(log,JSON.stringify({at:new Date().toISOString(),data})+'\n')
      console.log(JSON.stringify(data).slice(0,560))
      return new Response(null,{status:204})
    }
    if(req.method!=='GET')return fail()
    const live={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
    if(path==='revision')return new Response(await revision(),{headers:live})
    if(!path){
      const html=await Bun.file(root+'index.html').text()
      const id=Bun.hash(html).toString(16)
      const script=`<script>
        window.phoneBuild="${id}";
        window.reportPhone=data=>fetch('./report',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({build:phoneBuild,...data})}).catch(()=>{});
        addEventListener('error',e=>reportPhone({event:'error',message:String(e.message).slice(0,180)}));
        addEventListener('unhandledrejection',e=>reportPhone({event:'error',message:String(e.reason).slice(0,180)}));
        reportPhone({event:'loading',width:innerWidth,height:innerHeight,dpr:devicePixelRatio});
      </script>`
      return new Response(html.replace('<head>','<head>'+script),{headers:{...live,'Content-Type':'text/html;charset=utf-8'}})
    }
    if(!/^(assets|textures|models|audio)\/[\w.-]+\.[a-z0-9]+$/.test(path)&&path!=='game.webmanifest')return fail()
    const file=Bun.file(root+path)
    return await file.exists()?new Response(file):fail()
  },
  error(){return new Response('Building',{status:503})},
})
console.log('Phone test http://'+host+':'+server.port+base+'  •  '+log)
setTimeout(()=>{server.stop(true);process.exit()},90*60*1000)
