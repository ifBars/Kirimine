import type {MeshStandardMaterial,Texture} from 'three'
import {painted} from '../geometry'

// Small screen-printed badges. All larger forms are cut directly against the
// car's body coordinates below, so a stripe stays sharp across panel gaps.
let atlas:Texture|undefined
function transferSheet(){
  return atlas??=painted(1024,1024,g=>{
    const ink='#131923',parchment='#fff8e8',orange='#f44920'
    const polygon=(points:number[],fill:string)=>{
      g.fillStyle=fill
      g.beginPath()
      for(let i=0;i<points.length;i+=2)g.lineTo(points[i],points[i+1])
      g.closePath()
      g.fill()
    }
    // Square-ended slanted racing numerals, in a 100 x 140 unit cell.
    const numerals:Record<string,number[]>={
      '1':[8,25,55,0,86,0,86,140,49,140,49,38,8,56],
      '2':[0,20,20,0,80,0,100,20,100,64,35,108,100,108,100,140,0,140,0,97,64,54,64,31,36,31,36,48,0,48],
      '3':[0,0,100,0,100,36,65,62,81,62,100,81,100,121,81,140,0,140,0,108,64,108,64,84,26,84,26,60,62,32,0,32],
      '4':[43,0,78,0,36,80,59,80,59,50,92,50,92,80,103,80,103,110,92,110,92,140,58,140,58,110,0,110,0,80],
    }
    const number=(s:string,x:number,y:number,size:number)=>{
      g.save()
      g.translate(x,y)
      g.transform(size,0,-.17*size,size,0,0)
      g.translate(-105,-70)
      for(const digit of s){polygon(numerals[digit],ink);g.translate(110,0)}
      g.restore()
    }
    for(const [index,s] of ['24','31'].entries()){
      const x=index*512
      for(const [radius,col] of [[244,parchment],[233,ink],[224,parchment]] as const){
        g.fillStyle=col
        g.beginPath()
        g.arc(x+256,256,radius,0,Math.PI*2)
        g.fill()
      }
      number(s,x+256,256,1.62)
      g.fillStyle=parchment
      g.fillRect(x+32,544,448,300)
      g.fillStyle=ink
      g.fillRect(x+40,552,432,61)
      g.fillStyle=parchment
      g.font='italic 900 41px Arial, sans-serif'
      g.fillText('K I R I M I N E',x+59,597,279)
      for(let i=0;i<3;i++){
        const b=x+345+38*i
        polygon([b,607,b+19,558,b+49,558,b+30,607],['#fec451','#fc7330',orange][i])
      }
      number(s,x+256,728,1.34)
    }
    // A stylised ridge, followed by the lettering on the rocker panel.
    g.save()
    g.translate(20,887)
    polygon([2,94,98,4,155,94,112,94,90,53,49,94],parchment)
    polygon([128,23,154,5,217,94,171,94],parchment)
    g.font='italic 900 111px Arial, sans-serif'
    g.translate(246,0)
    g.scale(734/g.measureText('K I R I M I N E').width,1.06)
    g.fillStyle=parchment
    g.fillText('K I R I M I N E',0,94)
    g.restore()
  })
}

const patterns=/* glsl */ `
  uniform float uVinyl;
  uniform sampler2D uTransfers;

  // Coverage integral for a finite band. Retains its area below one pixel
  // instead of blinking in and out at grazing angles.
  float ribbon(float d,float halfWidth,float aa){
    return clamp((d+halfWidth)/aa+.5,0.,1.)-clamp((d-halfWidth)/aa+.5,0.,1.);
  }

  void livery(vec3 p,bool coupe,inout vec3 paint,inout float metal,inout float rough){
    if(uVinyl<.5)return;
    vec3 charcoal=vec3(.012,.016,.021),cream=vec3(.865,.826,.723);
    vec3 gold=vec3(.772,.46,.159),vermilion=vec3(.869,.049,.012);
    float x=abs(p.x);
    float ax=max(.00045,fwidth(p.x));
    float ay=max(.00045,fwidth(p.y));
    vec2 uv=vec2(-sign(p.x)*p.z,p.y);
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    float flank=smoothstep(.685,.815,x);
    float lower=p.y-.018*p.z;
    float da=max(.00045,fwidth(lower));
    float mark=0.;
    float transfer=0.;
    vec3 decal=cream;
    if(uVinyl<1.5){
      // Two-tone touring trim, with a double coachline tapering into the
      // corners of the front and rear lamp recesses.
      float dark=1.-smoothstep(.324-ay*.5,.324+ay*.5,p.y);
      float border=ribbon(p.y-.333,.0045,ay)+ribbon(p.y-.35,.0026,ay);
      float taper=flank*(1.-smoothstep(1.86,2.14,abs(p.z)));
      float crease=p.y-.717-.022*p.z;
      float dc=max(.00045,fwidth(crease));
      border+=taper*(ribbon(crease,.0043,dc)+ribbon(crease-.015,.002,dc));
      paint=mix(mix(paint,charcoal,dark),gold,min(border,1.));
      mark=max(dark,border);
    }else if(uVinyl<2.5){
      // Club roundels and roof stripes. Keep the lettering legible on the
      // driver and passenger doors, even though the layout is mirrored.
      vec3 stripe=dot(paint,vec3(.28,.57,.15))<.112?cream:charcoal;
      float twin=ribbon(x-.135,.098,ax)+ribbon(x-.258,.009,ax);
      float skirt=ribbon(lower-.241,.049,da)+ribbon(lower-.313,.007,da);
      mark=max(twin,flank*skirt);
      paint=mix(paint,stripe,mark);
    }else{
      // Kirimine hill climb. Two chevrons follow the rising shoulder,
      // wrapping down the tail. A single off-centre flash crosses the nose.
      float run=p.z-1.40*(p.y-.44)+.67*max(.0,.85-x);
      float dw=max(.0005,fwidth(run));
      float shoulder=smoothstep(.68,.82,x+max(0.,p.z-1.31));
      float slash=ribbon(run-.492,.202,dw);
      float red=ribbon(run-.814,.091,dw);
      float amber=ribbon(run-.966,.032,dw);
      float edge=ribbon(run-.25,.011,dw);
      float shoe=1.-smoothstep(.339-.5*da,.339+.5*da,lower);
      float coaming=ribbon(lower-.365,.012,da);
      float h=p.x+.326+.082*(p.z+1.75);
      float dh=max(.0005,fwidth(h));
      float front=1.-smoothstep(-.72,-.515,p.z);
      // The white keyline terminates at the sill band. Keep the panel
      // below it clear for the door lettering.
      edge*=smoothstep(.366-da,.366+da,lower);
      float black=max(max(shoe,shoulder*slash),front*ribbon(h,.134,dh));
      float accent=max(max(coaming,shoulder*red),front*ribbon(h-.204,.045,dh));
      float tip=max(shoulder*amber,front*ribbon(h-.296,.019,dh));
      paint=mix(mix(mix(mix(paint,charcoal,black),cream,shoulder*edge),vermilion,accent),gold,tip);
      mark=max(max(black,accent),max(tip,shoulder*edge));
    }
    if(x>.76&&abs(p.z)<.86&&p.y<.767){
      bool heritage=uVinyl<1.5,club=uVinyl<2.5;
      if(!heritage&&p.y>.302){
        vec2 mid=club?vec2(-.139,.529):vec2(-.236,.535);
        vec2 dim=club?vec2(.391):vec2(.498,.336);
        vec2 location=vec2(-sign(p.x)*mid.x,mid.y);
        vec2 st=(uv-location)/dim;
        vec2 span=club?vec2(.5):vec2(.5,.328125);
        if(max(abs(st.x),abs(st.y))<.5){
          vec2 addr=vec2(coupe?.25:.75,club?.75:.322265625)+st*span;
          vec4 badge=textureGrad(uTransfers,addr,dx*span/dim,dy*span/dim);
          transfer=badge.a;
          decal=badge.rgb;
        }
      }else if(heritage||!club){
        vec2 st=(uv-vec2(.075*sign(p.x),heritage?.258:.247))/vec2(.606,.085);
        vec2 span=vec2(1.,.138671875);
        if(max(abs(st.x),abs(st.y))<.5){
          transfer=textureGrad(uTransfers,vec2(.5,.06933594)+st*span,dx*span/vec2(.606,.085),dy*span/vec2(.606,.085)).a;
          decal=heritage?gold:cream;
        }
      }
    }
    paint=mix(paint,decal,transfer);
    float coverage=clamp(max(transfer,mark),0.,1.);
    rough=mix(rough,.305,coverage*.7);
    metal=mix(metal,uVinyl<1.5?.51:.125,coverage);
  }
`

export function applyLivery(material:MeshStandardMaterial,style:{value:number}){
  const key=material.customProgramCacheKey(),prior=material.onBeforeCompile
  material.customProgramCacheKey=()=>key+'-livery'
  material.onBeforeCompile=(shader,renderer)=>{
    prior.call(material,shader,renderer)
    shader.uniforms.uVinyl=style
    shader.uniforms.uTransfers={value:transferSheet()}
    shader.fragmentShader=patterns+shader.fragmentShader.replace('#include <normal_fragment_maps>',
      'livery(vStockPoint,uRz>.5,diffuseColor.rgb,metalnessFactor,roughnessFactor);\n#include <normal_fragment_maps>')
  }
}
