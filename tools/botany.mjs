/** Offline optical cut-outs for the last few levels of branching. All strokes
 * are procedural, including leaf serrations, paired pinnae and cedar sprays.
 * R is local brightness, G is the foliage mask and B is leaf age. */
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage()
  const layers=await page.evaluate(drawNursery)
  for(const [key,encoded] of Object.entries(layers)){
    await writeFile('public/textures/'+key+'.webp',Buffer.from(encoded.split(',')[1],'base64'))
  }
}finally{await browser.close()}

function drawNursery() {
  const cell=896
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=4*cell
  const g=canvas.getContext('2d',{willReadFrequently:true})
  // Paired tangent-space directions for the raised halves of each blade.
  // Shadowing is stored in blue at half the linear albedo resolution.
  const slopes=document.createElement('canvas')
  slopes.width=slopes.height=2*cell
  const m=slopes.getContext('2d',{willReadFrequently:true})
  m.fillStyle='rgb(128,128,255)'
  m.fillRect(0,0,slopes.width,slopes.height)
  const slope=(path,x,y)=>{
    const T=g.getTransform()
    m.setTransform(T.a*.5,T.b*.5,T.c*.5,T.d*.5,T.e*.5,T.f*.5)
    m.fillStyle='rgb('+Math.round(127.5+126*x)+','+Math.round(127.5+126*y)+',255)'
    m.fill(path)
  }
  let seed=4847761
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  const range=(a,b)=>a+rand()*(b-a)
  const pi=Math.PI
  const color=(value,leaf=1,age=.55)=>'rgb('+Math.floor(value*255)+','+Math.round(leaf*255)+','+Math.round(age*255)+')'
  const at=(p,a,l)=>[p[0]+Math.sin(a)*l,p[1]+Math.cos(a)*l]
  const mid=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]
  function twig(p,q,w,v=.65,endW=.29,green=0) {
    const dx=q[0]-p[0],dy=q[1]-p[1],r=Math.hypot(dx,dy)||1
    const x=dy/r*w*.5,y=-dx/r*w*.5
    g.fillStyle=color(v,green)
    const path=new Path2D()
    path.moveTo(p[0]-x,p[1]-y);path.lineTo(p[0]+x,p[1]+y)
    path.lineTo(q[0]+x*endW,q[1]+y*endW);path.lineTo(q[0]-x*endW,q[1]-y*endW)
    path.closePath();g.fill(path)
    const curl=green>.3?.52*Math.cos(72*v+dx*.29):.08
    slope(path,dy/r*curl,-dx/r*curl)
  }
  const gradient=(l,a,age)=>{
    const ramp=g.createLinearGradient(0,0,0,l)
    ramp.addColorStop(0,color(a*.52,1,age))
    ramp.addColorStop(.26,color(a*.78,1,age))
    ramp.addColorStop(.7,color(a,1,age))
    ramp.addColorStop(1,color(a*1.13,1,age))
    return ramp
  }
  function leaf(p,a,l,w,t,shade,age,detail=true) {
    g.save()
    g.translate(...p);g.rotate(-a)
    const bend=range(-.11,.11)*l
    for(const side of [-1,1]){
      const val=shade*range(.75,1.16)
      g.fillStyle=detail?gradient(l,val,age):color(val,1,age)
      const W=w*side
      const path=new Path2D()
      path.moveTo(0,0)
      if(t===1){
        // Five-lobed maple blade, a narrow midrib and two asymmetrical half-blades.
        const contour=[[.22,.075],[.69,.049],[.62,.105],[.98,.143],[.76,.202],[.53,.245],
          [.205,.28],[.52,.397],[.94,.633],[.68,.605],[.69,.665],[.42,.545],[.19,.41],
          [.265,.599],[.217,.585],[.24,.76],[.16,.74],[.15,.858],[0,1]]
        for(const [x,y] of contour)path.lineTo(W*x+bend*y,l*y)
      }else{
        const offset=t===2?.254:.57
        const segments=detail?12:5
        for(let j=1;j<=segments;j++){
          const f=j/segments
          let envelope=(1-Math.abs(2*f-1)**1.6)**.8
          if(t===2)envelope*=1.34-f*.77
          if(detail&&j<segments) path.lineTo(W*envelope*.824+bend*f,l*f-.027*l)
          path.lineTo(W*envelope+bend*f,l*f)
        }
      }
      path.lineTo(bend,l);path.lineTo(0,0);g.fill(path)
      const cant=.39*Math.cos(42*age+3*a)-side*(.23+Math.abs(bend/l)*2.11)
      const fold=.43*Math.sin(55*age+shade*31)+.14
      slope(path,Math.cos(a)*cant+Math.sin(a)*fold,-Math.sin(a)*cant+Math.cos(a)*fold)
      if(detail&&l>23){
        g.strokeStyle=color(shade*1.19,1,age+.065);g.lineWidth=Math.max(.68,l*.011)
        g.beginPath();g.moveTo(0,0);g.lineTo(bend,l*.93)
        for(let n=1;n<5;n++){
          const f=.11*n
          g.moveTo(bend*f,l*f)
          g.lineTo(bend*(f+.2)+W*(t===1?.62:.77),l*(f+.14))
        }
        g.stroke()
      }
    }
    g.restore()
  }
  function branch(p,angle,len,level,style,shade,density=1){
    const steps=4
    let a=angle,sign=rand()>.5?1:-1
    const shoots=[]
    for(let j=0;j<steps;j++){
      a+=range(-.215,.215)-angle*.04
      const q=at(p,a,len/steps)
      const w=len*(level===2?.023:.017)
      twig(p,q,w*(1-.14*j),.5+.35*rand(),.89)
      const c=mid(p,q,.74)
      if(level>0){
        if(j>0||level===2)shoots.push([c,a+sign*range(.58,1.43),len*range(.31,.56)*(1-.13*j)])
      }else{
        const count=Math.round(range(2.3,6.1)*density)
        for(let n=0;n<count;n++){
          const v=range(-1.37,1.37)
          const sz=range(15,40)*(style===1?1.04:.96)
          const b=at(mid(p,q,rand()),a+v,sz*range(.1,.62))
          twig(c,b,1.33,.61)
          leaf(b,a+v+range(-.4,.4),sz,sz*range(.13,style===1?.585:.39),style,shade*range(.56,1.25),range(.05,.96))
        }
      }
      p=q;sign*=-1
    }
    if(level>0){
      shoots.push([p,a,len*range(.19,.27)])
      for(const [b,t,l] of shoots)branch(b,t,l,level-1,style,shade*range(.89,1.13),density)
    }
  }
  function cedar(p,a,l,order,v) {
    let dir=a
    const count=order===2?17:order===1?11:12
    const droop=range(-.32,.32)
    const shoots=[]
    for(let i=0;i<count;i++){
      const r=i/count
      dir+=range(-.06,.06)+droop/count
      const q=at(p,dir,l/count)
      const w=(order===2?8.5:order===1?3.8:2.1)*(1-r*.8)
      twig(p,q,w,v*.72,.89,order===0?.78:.12)
      if(i>0||order===0)for(const side of [-1,1]){
        const a=dir+side*range(.34,1.34)*(1-r*.4)
        const sz=order===2?l*range(.28,.52)*(1-r*.85):order===1?
          l*range(.16,.39)*(1-r*.66):range(6,16)*(1-r*.59)
        if(order===0){
          const b=mid(p,q,rand())
          twig(b,at(b,a,sz),range(1,3.2),v*range(.45,1.28),.055,1)
        }else shoots.push([mid(p,q,rand()),a,sz])
      }
      p=q
    }
    for(const [b,t,s] of shoots)cedar(b,t,s,order-1,v*range(.8,1.18))
  }
  function blades(count,wild) {
    for(let i=0;i<count;i++){
      const x=range(-.22,.22)*cell
      const h=range(.27,.946)*cell
      const end=x*range(1.12,2.27)+range(-.16,.16)*cell
      const p=[x,-3],q=[end,Math.max(23,h-1.21*Math.abs(end))]
      const c=[end*range(.19,1),h*range(.61,.95)]
      const w=range(2.6,13.5)
      const shade=range(.29,.95)
      g.beginPath();g.moveTo(...p)
      g.quadraticCurveTo(...c,...q)
      g.quadraticCurveTo(c[0]-w*1.6,c[1],p[0]-w,p[1])
      g.fillStyle=gradient(h,shade,rand())
      g.closePath();g.fill()
      if(wild&&i%12===0){
        const a=range(-.21,.21)
        const b=at(q,a,h*.125)
        twig(q,b,3,shade,1,1)
        for(let u=0;u<30;u++) {
          const from=mid(q,b,u/30)
          twig(from,at(from,a+range(-1.12,1.12),range(10,30)),5.9,range(.71,.95),.2,1)
        }
      }
    }
  }
  function fern(ang,h) {
    let p=[0,0],a=ang
    const value=range(.54,.94)
    const bow=range(-.45,.45)+.86*ang
    for(let j=0;j<31;j++){
      const t=j/31
      a+=bow/31
      const q=at(p,a,h/31)
      twig(p,q,(1-t)*6+.7,.87,.86,1)
      if(j>3)for(const side of [-1,1]){
        const d=a+side*1.12
        const l=h*.135*(1-t*.67)*range(.82,1.16)
        let start=p
        for(let k=0;k<7;k++){
          const end=at(start,d-side*k*.062,l/7)
          twig(start,end,2.1,value,.72,1)
          for(const sign of [-1,1])twig(start,at(start,d+sign*.95,l*.177*(1-k*.087)),l*.093,value*range(.66,1.1),.15,1)
          start=end
        }
      }
      p=q
    }
  }
  // Long, lacier twigs for the points where the tree silhouette
  // breaks apart. Buds occur in pairs with a small twist at each node.
  function tips(type) {
    const root=[0,0]
    for(const turn of [-.59,.57,-.27,.23,.025]){
      const veer=range(-.21,.21)
      let p=root
      for(let k=0;k<12;k++){
        const t=k/12
        const a=turn+Math.sin(t*6+turn*2)*.12+veer*t
        const q=at(p,a,(1-Math.abs(turn)*.49)*range(52,73))
        twig(p,q,7*(1.-t*.89),range(.48,.74),.82)
        if(k>=1)for(const sign of [-1,1]){
          const j=mid(p,q,range(.4,.9))
          const ang=a+sign*range(.3,1.32)
          const len=range(73,199)*(1.-t*.42)
          let u=j
          for(let n=0;n<4;n++){
            const h=at(u,ang+range(-.22,.22),len*.25)
            twig(u,h,2.35-.39*n,.54,.75)
            for(let i=0;i<2+(n===3?3:0);i++){
              const b=at(h,ang+range(-1.31,1.31),range(4,21))
              twig(h,b,1,.81)
              const sz=range(18,48)
              leaf(b,ang+range(-1.91,1.91),sz,sz*range(.18,type?.62:.42),type,
                (.53+rand()*.39)*(.74+.4*t),range(.05,.91))
            }
            u=h
          }
        }
        p=q
      }
    }
  }
  for(let i=0;i<16;i++){
    g.save()
    const x=i%4*cell,y=Math.floor(i/4)*cell
    g.beginPath();g.rect(x+5,y+5,cell-10,cell-10);g.clip()
    g.translate(x+cell*.5,y+cell-6);g.scale(1,-1)
    if(i<4) {
      const type=[0,1,0,1][i]
      for(const a of [-.575,.595,-.367,.38,-.175,.14,.014]) branch([0,6],a,Math.abs(a)>.43?range(331,382):range(409,492),2,type,range(.59,.99),i===3?.76:1)
    }else if(i<8){
      for(const a of [-.64,.56,.041])cedar([0,4],a,Math.abs(a)<.25?715:497,2,range(.58,.89))
    }else if(i<10)blades(i===9?85:141,i===9)
    else if(i===10)for(const a of [-.72,.65,-.38,.44,-.18,.083])fern(a,(.91-Math.abs(a)*.47)*cell)
    else if(i===11){
      for(let n=0;n<15;n++){
        const angle=range(-.55,.55)
        let p=[range(-80,80),0]
        const h=range(333,720)
        for(let j=0;j<5;j++){
          const q=at(p,angle,h/5)
          twig(p,q,5,.57,.7,.75)
          for(const side of [-1,1])leaf(q,angle+side*range(.3,1.4),range(72,202),range(13,38),2,range(.37,.91),rand())
          p=q
        }
      }
    }else if(i<14)tips(i-12)
    else if(i===14){
      for(let j=0;j<7;j++)branch([range(-66,66),0],range(-.53,.53),range(262,552),2,0,range(.49,.92),.82)
    }else{
      g.scale(1.9,1.9)
      twig([0,0],[0,95],5,.69,.51)
      leaf([0,93],0,342,204,1,.96,.74)
    }
    g.restore()
  }
  // Estimate the solid angle occupied by overlapping leaves at three
  // distances with an integral image. Open tips admit the most skylight.
  const size=slopes.width
  const density=document.createElement('canvas')
  density.width=density.height=size
  const ctx=density.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(canvas,0,0,size,size)
  const rgba=ctx.getImageData(0,0,size,size).data
  const pitch=size+1,area=new Float32Array(pitch*pitch)
  for(let j=0;j<size;j++){
    let row=0
    for(let i=0;i<size;i++){
      row+=rgba[(j*size+i)*4+3]/255
      area[(j+1)*pitch+i+1]=row+area[j*pitch+i+1]
    }
  }
  const volume=(x,y,k)=>{
    const a=Math.max(0,x-k),b=Math.min(size,x+k+1)
    const top=Math.max(0,y-k)*pitch,end=Math.min(size,y+k+1)*pitch
    return (area[end+b]+area[top+a]-area[end+a]-area[top+b])/((k*2+1)**2)
  }
  const relief=m.getImageData(0,0,size,size)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const strength=.22*volume(i,j,6)+.44*volume(i,j,25)+.34*volume(i,j,65)
    relief.data[(j*size+i)*4+2]=255*(1-strength)
  }
  m.putImageData(relief,0,0)
  return {botany:canvas.toDataURL('image/webp',.938),leaflet:slopes.toDataURL('image/webp',.94)}
}
