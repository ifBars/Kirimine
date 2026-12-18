import {RepeatWrapping,type MeshStandardMaterial,type Texture} from 'three'
import {painted} from '../geometry'

// Three strips unroll the outer shoulder. Red encodes the vulcanised die,
// green the tyre paint and blue the small factory balance mark. The same
// normal fields and mould seams are readable with any rim installed.
let rubber:Texture|undefined
function mould(){
  if(rubber)return rubber
  const tex=rubber=painted(4096,384,g=>{
    g.fillStyle='#000'
    g.fillRect(0,0,4096,384)
    g.textAlign='center'
    g.textBaseline='middle'
    for(let k=0;k<3;k++){
      g.save()
      g.translate(0,64+k*128)
      const cut=(x:number,y:number,w:number,size:number,text:string,ink=false)=>{
        g.fillStyle=ink?'#ffff00':'#ff0000'
        g.font=`italic 900 ${size}px Arial, sans-serif`
        g.fillText(text,x,y,w)
      }
      const blocks=(x:number,width:number,col:string)=>{
        g.fillStyle=col
        for(let n=0;n<4;n++){
          const pos=x+(width+7)*n
          g.beginPath()
          g.moveTo(pos-7,23);g.lineTo(pos+10,-23)
          g.lineTo(pos+width+10,-23);g.lineTo(pos+width-7,23)
          g.fill()
        }
      }
      // The Tsuru has real raised geometry for the size on its sidewall.
      // Its shader keeps this central run free of additional lettering.
      cut(2048,-1,330,42,'245/40 R17   95W')
      cut(1002,1,716,69,'K I R I M I N E',k===2)
      blocks(511,17,k===2?'#ffff00':'#c10000')
      cut(3075,1,740,63,['R D – 1    TOURING','S P – 2    SPORT','R S – 3    CIRCUIT'][k],k===2)
      blocks(3521,18,k===2?'#ffff00':'#c10000')
      cut(1615,-10,311,24,'RADIAL   •   TUBELESS')
      cut(1615,15,303,23,'STEEL BELTED     XL')
      cut(2458,-9,306,24,'OUTSIDE     ▸   ▸   ▸')
      cut(2458,16,315,22,'MOUNT THIS SIDE OUT')
      cut(3752,1,165,33,'K R  1 7')
      cut(255,-11,398,22,'KIRIMINE   MOTOR   WORKS')
      cut(255,12,398,20,['TREADWEAR  320','TREADWEAR  220','TREADWEAR  100'][k]+'    A   A')
      g.fillStyle='#cf0000'
      for(let j=0;j<326;j++){
        const x=j*4096/326
        g.fillRect(x,-47,3.1,9)
        g.fillRect(x,38,3.1,6)
        if(j%41===0)g.fillRect(x,-50,10,13)
      }
      g.fillStyle='#0000ff'
      g.beginPath();g.arc(3947,7,9.6,0,2*Math.PI);g.fill()
      g.restore()
    }
  },false)
  tex.wrapS=RepeatWrapping
  tex.name='Radial sidewall dies'
  return tex
}

const sidewall=/* glsl */ `
  uniform sampler2D uMould;
  uniform float uCompound,uFastback;
  void tyreFinish(vec3 p,mat3 frame,float wet,inout vec3 norm,inout vec3 color,inout float rough){
    float rad=length(p.yz);
    if(rad<.01)return;
    vec2 dir=p.yz/rad,tangent=vec2(dir.y,-dir.x);
    // A wrap-safe angular derivative avoids a low-resolution line along
    // the bottom of the tyre. Local spindle space follows the rolling hub.
    vec2 a=dFdx(p.yz),b=dFdy(p.yz);
    float aa=max(length(a),length(b));
    float nearDetail=1.-smoothstep(.0038,.015,aa);
    float side=smoothstep(.101,.113,p.x);
    float shoulder=smoothstep(.278,.313,rad);
    color*=1.26+.37*shoulder;
    color+=vec3(.0034,.0029,.0026)*shoulder;
    rough=mix(rough,.57,.41*side);
    if(side>.0&&rad>.233&&rad<.294&&nearDetail>.0){
      float turn=atan(-p.z,p.y)*.159154943;
      vec2 t=vec2(turn+.5,(2.5-uCompound)/3.+(rad-.264)/.168);
      vec2 span=vec2(.159154943/rad,1./.168);
      vec2 dx=span*vec2(dot(a,tangent),dot(a,dir));
      vec2 dy=span*vec2(dot(b,tangent),dot(b,dir));
      float envelope=smoothstep(.235,.243,rad)*(1.-smoothstep(.284,.291,rad));
      float k=envelope*side*nearDetail;
      if(uFastback>.5&&abs(turn)<.049)k=0.;
      vec3 label=textureGrad(uMould,t,dx,dy).rgb;
      vec2 eps=vec2(1./4096.,1./384.);
      vec2 high=vec2(textureGrad(uMould,t+vec2(eps.x,0.),dx,dy).r,
                      textureGrad(uMould,t+vec2(0.,eps.y),dx,dy).r);
      vec2 low=vec2(textureGrad(uMould,t-vec2(eps.x,0.),dx,dy).r,
                     textureGrad(uMould,t-vec2(0.,eps.y),dx,dy).r);
      vec2 slope=high-low;
      norm=normalize(norm-frame*vec3(0.,tangent*slope.x+dir*slope.y)*(.53*k));
      color*=1.+k*(.64*label.r-.27*length(slope));
      color=mix(color,vec3(.54,.516,.428),.81*k*label.g);
      color=mix(color,vec3(.758,.362,.046),.76*k*label.b);
      rough-=k*.14*label.r;
    }
    // Rubber takes on a continuous damp sheen first along the tread.
    float film=wet*(.38+.57*shoulder);
    color*=1.-.36*film;
    rough=mix(rough,.237,film);
  }
`

const rotor=/* glsl */ `
  uniform float uBrakePart;
  varying vec3 vRotor;
  void brakeFinish(inout vec3 paint,inout float gloss,inout float metal){
    float r=length(vRotor.yz);
    float dd=max(.00008,fwidth(r));
    if(r<.091||r>.169||vRotor.x<.035||vRotor.x>.044)return;
    float radial=.5+.5*sin(2180.*r+.58*sin(658.*r));
    float track=smoothstep(.09,.108,r)*(1.-smoothstep(.158,.169,r));
    float fade=1.-smoothstep(.00057,.0036,dd);
    float turn=atan(vRotor.y,vRotor.z);
    float brushed=sin(r*572.)*.078+sin(172.*r)*.062+radial*.176*fade;
    paint*=.76+.43*track+brushed;
    gloss=clamp(.48-.155*track+.12*brushed,.2,.64);
    metal=.82;
    if(uBrakePart>.5){
      float repeats=uBrakePart>1.5?11.:7.;
      float phase=turn*repeats*.15915494+(r-.119)*5.36;
      float cut=abs(fract(phase)-.5)*6.2831853*r/repeats;
      float along=abs(r-.133)-.021;
      float channel=length(vec2(cut,max(0.,along)));
      float gap=1.-smoothstep(.0023-dd,.0023+dd,channel);
      float lip=1.-smoothstep(.00068-dd,.00068+dd,abs(channel-.003));
      paint*=1.+lip*.57-gap*.86;
      if(uBrakePart>1.5){
        float fastener=fract(turn*2.546479+.5)-.5;
        float head=length(vec2(fastener*.03927,r-.098));
        float ring=1.-smoothstep(.005-dd,.005+dd,head);
        float bolt=1.-smoothstep(.0033-dd,.0033+dd,head);
        paint*=mix(vec3(1.),vec3(.19,.17,.158),1.-smoothstep(.101,.107,r));
        paint=mix(paint,vec3(.018),ring);
        paint=mix(paint,vec3(.372,.237,.123),bolt);
      }
    }
  }
`

export class RollingSurfaces{
  private compound={value:0}
  private brakes={value:0}
  set(tyres=0,brakes=0){
    this.compound.value=tyres
    this.brakes.value=brakes
  }
  apply(mat:MeshStandardMaterial,fastback:boolean){
    const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey()
    const tyre=mat.name==='Tyre'
    mat.customProgramCacheKey=()=>key+(tyre?'-rubber':'-disc')
    mat.onBeforeCompile=(shader,renderer)=>{
      previous.call(mat,shader,renderer)
      if(tyre){
        Object.assign(shader.uniforms,{uMould:{value:mould()},uCompound:this.compound,uFastback:{value:Number(fastback)}})
        shader.fragmentShader=sidewall+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          tyreFinish(vStockPoint,mat3(viewMatrix)*mat3(modelMatrix),uWet,normal,diffuseColor.rgb,roughnessFactor);
          #include <emissivemap_fragment>`)
      }else{
        shader.uniforms.uBrakePart=this.brakes
        shader.vertexShader='varying vec3 vRotor;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nvRotor=position;')
        shader.fragmentShader=rotor+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          brakeFinish(diffuseColor.rgb,roughnessFactor,metalnessFactor);
          #include <emissivemap_fragment>`)
      }
    }
  }
}
