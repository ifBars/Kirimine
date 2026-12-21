import type {ServerWebSocket} from 'bun'
import {codePattern,validPose} from '../src/net/state'
import {weathers,type Weather} from '../src/render/weather'

type Driver={room?:Room,guest:boolean,ready:boolean,finish:number,last:number,count:number}
type Socket=ServerWebSocket<Driver>
type Room={code:string,host:Socket,guest?:Socket,start:number,night:boolean,weather:Weather}
const send=(ws:Socket,data:object)=>{ws.send(JSON.stringify(data))}
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function makeCode(aoba:boolean){
  const digits=crypto.getRandomValues(new Uint8Array(5))
  return (aoba?'A':'K')+Array.from(digits,i=>alphabet[i%32]).join('')
}

// A single process owns the start signal and the lifetime of each private
// pair. Players simulate their own car. No identities, saves or public scores.
export function serveRooms(hostname='127.0.0.1',port=5190){
  const rooms=new Map<string,Room>()
  return Bun.serve<Driver>({
    hostname,port,
    fetch(req,server){
      const url=new URL(req.url)
      if(url.pathname==='/race'){
        if(server.pendingWebSockets>=128)return new Response('Server full',{status:503})
        if(server.upgrade(req,{data:{guest:false,ready:false,finish:0,last:Date.now(),count:0}}))return
        return new Response('WebSocket required',{status:426})
      }
      const file=url.pathname==='/'?'index.html':url.pathname.slice(1)
      if(req.method==='GET'&&/^(index\.html|game\.webmanifest|THREE-LICENSE\.txt|(?:assets|models|textures|audio)\/[\w.-]+\.[a-z0-9]+)$/.test(file))
        return new Response(Bun.file('dist/'+file),{headers:{'X-Content-Type-Options':'nosniff'}})
      return new Response('Not found',{status:404})
    },
    websocket:{
      idleTimeout:40,maxPayloadLength:1024,backpressureLimit:16384,closeOnBackpressureLimit:true,
      message(ws,raw){
        const d=ws.data,now=Date.now()
        if(now-d.last>=1000){d.last=now;d.count=0}
        if(++d.count>60||typeof raw!=='string')return ws.close(1008,'Invalid traffic')
        let msg
        try{msg=JSON.parse(raw)}catch{return ws.close(1007,'Invalid message')}
        if(msg?.type==='ping')return send(ws,{type:'pong'})
        if(!d.room){
          if(msg?.type==='create'&&['aoba','kirimine'].includes(msg.route)&&weathers.includes(msg.weather)){
            let code=makeCode(msg.route==='aoba')
            while(rooms.has(code))code=makeCode(msg.route==='aoba')
            d.room={host:ws,code,night:msg.night===true,weather:msg.weather,start:0}
            rooms.set(code,d.room)
            return send(ws,{type:'created',code})
          }
          if(msg?.type!=='join'||typeof msg.code!=='string'||!codePattern.test(msg.code))return ws.close(1008,'Invalid room code')
          const room=rooms.get(msg.code)
          if(!room||room.guest)return ws.close(4001,'Room missing or full')
          room.guest=ws
          d.guest=true
          d.room=room
          for(const target of [ws,room.host])send(target,{type:'pair',night:room.night,weather:room.weather})
          return
        }
        const room=d.room,peer=d.guest?room.host:room.guest
        if(!peer)return
        if(!room.start&&msg?.type==='ready'){
          d.ready=true
          if(peer.data.ready){
            room.start=now+3000
            for(const target of [ws,peer])send(target,{type:'start'})
          }
          return
        }
        if(!room.start||d.finish||now<room.start-150)return
        if(msg?.type==='pose'&&validPose(msg.values)){
          if(peer.getBufferedAmount()<2048)send(peer,{type:'pose',values:msg.values})
        }else if(msg?.type==='finish'&&Number.isFinite(msg.time)&&msg.time>0&&msg.time<36000){
          d.finish=msg.time
          send(peer,{type:'finished',time:d.finish})
          if(peer.data.finish){
            rooms.delete(room.code)
            for(const target of [ws,peer])send(target,{type:'complete'})
          }
        }
      },
      close(ws){
        const room=ws.data.room
        if(!room||rooms.get(room.code)!==room)return
        rooms.delete(room.code)
        const peer=ws.data.guest?room.host:room.guest
        peer?.close(4002,'Other driver left')
      },
    },
  })
}
if(import.meta.main){
  const server=serveRooms(process.argv[2],Number(process.env.PORT||5190))
  console.log('Private duels at '+server.url)
}
