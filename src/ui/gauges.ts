import {clamp, type Course} from '../sim/course'
import type {Vehicle} from '../sim/types'
import {indicatedSpeed,type SpeedUnit} from '../sim/speed'
import {get} from './layout'

const font='"Bahnschrift","Helvetica Neue",Arial,sans-serif'
const white='#fff',red='#ff4c29'
const pi=Math.PI
export function clock(seconds:number) {
  const ms=Math.round(Math.max(seconds,0)*1000)
  const part=(n:number,width=2)=>String(n).padStart(width,'0')
  return part(Math.floor(ms/60000))+':'+part(Math.floor(ms/1000)%60)+'.'+part(ms%1000,3)
}
export const score=(n:number)=>Math.floor(n).toLocaleString('en-US')
function label(g:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,colour=white,italic=false,weight=600) {
  g.font=(italic?'italic ':'')+weight+' '+size+'px '+font
  g.fillStyle=colour
  g.textAlign='center'
  g.textBaseline='middle'
  g.fillText(s,x,y)
}
export class Gauges {
  private tach=get<HTMLCanvasElement>('tach').getContext('2d')!
  private strip=get<HTMLCanvasElement>('navigator').getContext('2d')!
  private readonly face=document.createElement('canvas')
  private mapKey=''
  private revKey=''
  constructor(private readonly road:Course){
    this.face.width=this.tach.canvas.width
    this.face.height=this.tach.canvas.height
    const g=this.face.getContext('2d')!
    g.scale(2,2)
    const gradient=g.createRadialGradient(173,149,35,173,149,121)
    gradient.addColorStop(0,'#090d154b')
    gradient.addColorStop(.69,'#06091131')
    gradient.addColorStop(1,'#06091100')
    g.fillStyle=gradient
    g.fillRect(0,0,308,219)
    this.arc(g,0,8,8,'#11182291')
    this.arc(g,0,7,6,'#fffa')
    this.arc(g,7,8,6,red)
    for(let t=0;t<=40;t++){
      const value=t/5,a=this.angle(value)
      g.save()
      g.translate(167,151)
      g.rotate(a)
      g.fillStyle=value>=7?red:t%5===0?'#fff':'#fffa'
      const w=t%5===0?2.6:1.3
      g.fillRect(108,-w/2,t%5===0?8:4,w)
      g.restore()
      if(t%5===0)label(g,String(value),167+128*Math.cos(a),151+128*Math.sin(a),15,value<7?white:'#ff7854',true,680)
    }
    label(g,'×1000',96,181,10,'#ffffffc0',false,500)
    g.transform(1,0,-.16,1,22,0)
    g.fillStyle='#0c101aac'
    g.fillRect(84,115,42,46)
    g.fillStyle=red
    g.fillRect(84,115,3,46)
  }

  private angle(value:number){return pi*(.943+.144*value)}
  private arc(g:CanvasRenderingContext2D,start:number,end:number,w:number,tone:string){
    g.beginPath()
    g.arc(167,151,101,this.angle(start),this.angle(end))
    g.lineWidth=w
    g.strokeStyle=tone
    g.stroke()
  }
  draw(c:Vehicle,rival:number|undefined,unit:SpeedUnit,finish=this.road.length){
    const speed=Math.round(indicatedSpeed(c,unit))
    const key=unit+'|'+speed+'|'+Math.floor(c.rpm/22)+'|'+c.gear
    if(key!==this.revKey) {
      this.revKey=key
      const g=this.tach
      g.clearRect(0,0,g.canvas.width,g.canvas.height)
      g.drawImage(this.face,0,0)
      g.save()
      g.scale(2,2)
      const revs=clamp(c.rpm/1000,0,8)
      this.arc(g,0,revs,7.5,revs>=7?red:'#fff')
      this.arc(g,revs-.094,revs+.025,18,red)
      if(revs>7.1) {
        g.fillStyle=red
        g.transform(1,0,-.16,1,22,0)
        g.fillRect(84,115,42,46)
        g.setTransform(2,0,0,2,0,0)
      }
      label(g,c.gear<0?'R':String(c.gear),105,140,35,white,true,710)
      label(g,String(speed),192,137,68,white,true,730)
      label(g,unit.toUpperCase(),201,181,14,white,true,700)
      g.restore()
    }
    const position=finish+':'+Math.round(c.s*4)+':'+Math.round(c.yaw*30)+':'+Math.round(rival??0)
    if(this.mapKey===position)return
    this.mapKey=position
    this.map(c,rival,finish)
  }
  private map(car:Vehicle,rival:number|undefined,finish:number){
    const g=this.strip
    g.clearRect(0,0,g.canvas.width,g.canvas.height)
    g.save()
    g.scale(2,2)
    const current=this.road.sample(car.s)
    const course=this.road
    const turn=course.bends.find(b=>b.start<finish&&b.end>car.s+3)
    // Camera-relative line, with the road behind the driver fading out.
    g.translate(111,155)
    const xy=(s:number)=>{
      const p=course.sample(s)
      const dx=p.x-current.x,dz=p.z-current.z
      return [(dx*current.cos+dz*current.sin)*.87,(dz*current.cos-dx*current.sin)*.87] as const
    }
    const clips=[-51,0,55,115,180,244]
    const drawLine=(from:number,to:number,w:number,color:string)=>{
      g.beginPath()
      for(let t=from;t<to;t+=2)g.lineTo(...xy(t))
      g.lineTo(...xy(to))
      g.strokeStyle=color
      g.lineCap=g.lineJoin='round'
      g.lineWidth=w
      g.stroke()
    }
    const paint=(width:number,color:string)=>{
      for(let i=clips.length-2;i>=0;i--){
        const start=clamp(car.s+clips[i],0,finish)
        const end=clamp(car.s+clips[i+1],0,finish)
        if(end-start<.1)continue
        g.globalAlpha=[.36,1,.94,.8,.57][i]
        drawLine(start,end,width,color)
      }
    }
    paint(9,'#03060cc2')
    paint(5,'#fff')
    g.globalAlpha=1
    if(turn&&turn.start-car.s<170&&turn.radius<43)
      drawLine(Math.max(car.s,turn.start),Math.min(car.s+219,turn.end),5,'#ff7955')
    if(rival!=null&&rival>car.s-54&&rival<car.s+225){
      g.beginPath();g.arc(...xy(rival),5,0,2*pi)
      g.fillStyle='#6bc9fc'
      g.fill();g.strokeStyle='#0f2633';g.lineWidth=1;g.stroke()
    }
    if(finish-car.s<172){
      const [x,y]=xy(finish)
      g.fillStyle='#101521';g.fillRect(x-12,y-4,24,8)
      for(let i=0;i<6;i++){
        g.fillStyle=white;g.fillRect(x-12+i*4,y-4+(i%2)*4,4,4)
      }
    }
    const fade=g.createRadialGradient(0,-39,59,0,-39,108)
    fade.addColorStop(0,'#fff')
    fade.addColorStop(1,'#fff0')
    g.globalCompositeOperation='destination-in'
    g.fillStyle=fade;g.fillRect(-120,-170,240,260)
    g.globalCompositeOperation='source-over'
    g.save()
    g.translate(car.lateral*.87,0)
    g.rotate(car.yaw)
    g.beginPath()
    g.moveTo(0,-13);g.lineTo(9,9);g.lineTo(0,6);g.lineTo(-9,9);g.closePath()
    g.lineWidth=3;g.strokeStyle=white;g.stroke()
    g.fillStyle=red;g.fill()
    g.restore()
    const inside=turn&&car.s>=turn.start
    const next=turn?(inside?turn.end:turn.start)-car.s:finish-car.s
    const arrow=turn?(turn.angle>0?'R':'L'):'FINISH'
    const name=turn?arrow+(Math.abs(turn.angle)>2?(turn.radius<40?'  HAIRPIN':'  SWEEP'):'  '+Math.round(Math.abs(turn.angle)*180/pi)+'°'):arrow
    label(g,name+'   ·   '+(inside?'EXIT  ':'')+Math.round(next)+' m',0,53,14,white,false,660)
    g.restore()
  }
}
