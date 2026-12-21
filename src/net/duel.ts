import {codePattern,decode,encode,RemoteCar,validPose} from './state'
import type {CourseId} from '../sim/course'
import type {Stage} from '../sim/stage'
import {weathers,type Weather} from '../render/weather'
import {RUN_RULES} from '../sim/run'

type RoomSettings={route:CourseId,weather:Weather,night:boolean}
type Callbacks={
  created:(code:string)=>void
  pair:(weather:Weather,night:boolean)=>void
  start:(delay:number)=>void
  result:()=>void
  left:(reason:string)=>void
}
export function roomURL(address:string){
  const url=new URL(address)
  if(!['ws:','wss:'].includes(url.protocol)||url.username||url.password||url.hash)throw Error('Enter a WebSocket server address.')
  if(location.protocol==='https:'&&url.protocol!=='wss:')throw Error('This page needs a secure wss:// server.')
  if(url.pathname==='/')url.pathname='/race'
  return url.href
}
export class Duel{
  private socket:WebSocket
  private rival=new RemoteCar()
  private last=-Infinity
  private ping=0
  private latency=0
  private timer:number
  private startAt=0
  private paired=false
  private done=false
  private closed=false
  private sent=false
  readonly guest:boolean
  constructor(address:string,code:string,settings:RoomSettings,private stage:Stage,private callbacks:Callbacks){
    this.guest=!!code
    const ws=this.socket=new WebSocket(roomURL(address))
    const deadline=performance.now()+10000
    const probe=()=>{this.ping=performance.now();this.send({type:'ping'})}
    this.timer=window.setInterval(()=>{
      if(ws.readyState===WebSocket.OPEN)probe()
      else if(performance.now()>deadline)this.leave('Cannot connect to the race server.')
    },5000)
    ws.onopen=()=>{
      probe()
      this.send(code?{type:'join',code}:{type:'create',...settings})
    }
    ws.onclose=e=>this.leave(e.code===4001?'Room missing or full.':e.code===4002?'Other driver left.':'Race server unavailable. Check the server address.')
    ws.onmessage=e=>{
      if(this.closed||typeof e.data!=='string'||e.data.length>1024)return
      let m
      try{m=JSON.parse(e.data)}catch{return}
      if(m?.type==='pong'){this.latency=Math.min(500,(performance.now()-this.ping)/2);return}
      if(!this.startAt){
        if(m?.type==='created'&&typeof m.code==='string'&&codePattern.test(m.code))callbacks.created(m.code)
        if(!this.paired&&m?.type==='pair'&&weathers.includes(m.weather)){
          this.paired=true
          callbacks.pair(m.weather,m.night===true)
          // Let the grid, cars and lighting render before starting the clock.
          requestAnimationFrame(()=>requestAnimationFrame(()=>this.send({type:'ready'})))
        }
        if(this.paired&&m?.type==='start'&&stage.online){
          const delay=3000-this.latency
          this.startAt=performance.now()+delay
          callbacks.start(delay/1000)
        }
        return
      }
      if(m?.type==='pose'&&validPose(m.values))this.rival.push(decode(m.values,performance.now()))
      if(m?.type==='finished'&&Number.isFinite(m.time)&&m.time>0){
        stage.otherTime=m.time
        stage.other!.s=stage.track.length
        stage.otherBrake=1
        stage.remoteGas=0
      }
      if(m?.type==='complete'&&stage.run.finished&&stage.otherTime){
        this.done=true
        callbacks.result()
        this.close()
      }
    }
  }
  private send(data:object){
    if(!this.closed&&this.socket.readyState===WebSocket.OPEN)this.socket.send(JSON.stringify(data))
  }
  step(now:number){
    const stage=this.stage
    if(!this.startAt||this.closed||stage.otherTime)return
    const pose=this.rival.display(now,2*this.latency,stage.track)
    if(pose){
      stage.other=pose.car
      stage.otherBrake=pose.brake
      stage.remoteGas=pose.gas
    }
  }
  publish(now:number,brake:number,gas:number){
    if(this.closed||!this.startAt||this.sent)return
    const {car,run}=this.stage
    if(run.finished){
      this.sent=true
      // Include lost time after a suspension or a clamped physics tick.
      run.seconds=Math.max(run.seconds,(now-this.startAt)/1000+run.penalties*RUN_RULES.recoverPenalty)
      this.send({type:'finish',time:run.seconds})
    }else if(now-this.last>=48&&now>=this.startAt&&this.socket.bufferedAmount<2048){
      this.send({type:'pose',values:encode(car,brake,gas)})
      this.last=now
    }
  }
  private leave(reason:string){
    if(this.closed||this.done)return
    this.close()
    this.callbacks.left(reason)
  }
  close(){
    this.closed=true
    clearInterval(this.timer)
    this.socket.close()
  }
}
