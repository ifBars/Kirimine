import {
  DataTexture,LinearFilter,LinearMipmapLinearFilter,RedFormat,type MeshStandardMaterial,
} from 'three'

// An etched supplier mark. Draw the original die in a single channel and use
// mipmaps so its fine strokes don't break up at normal replay distances.
let stamp:DataTexture|undefined
function glassStamp(){
  if(stamp)return stamp
  const w=144,h=64,pixels=new Uint8Array(w*h)
  const mark=(x:number,y:number)=>{pixels[(h-1-y)*w+x]=255}
  const dies:Record<string,number[]>={
    K:[17,18,20,24,20,18,17],I:[31,4,4,4,4,4,31],R:[30,17,17,30,20,18,17],
    T:[31,4,4,4,4,4,4],E:[31,16,16,30,16,16,31],M:[17,27,21,21,17,17,17],
    P:[30,17,17,30,16,16,16],D:[30,17,17,17,17,17,30],
  }
  function print(word:string,x:number,y:number,size:number){
    for(const c of word){
      const shape=dies[c]
      for(let j=0;j<7*size;j++)for(let i=0;i<5*size;i++){
        if(shape[Math.floor(j/size)]&(16>>Math.floor(i/size)))mark(x+i,y+j)
      }
      x+=6*size
    }
  }
  for(let y=-19;y<=19;y++)for(let x=-19;x<=19;x++){
    const r=Math.hypot(x,y)
    const ridge=Math.min(Math.abs(x+3)-8,Math.abs(x-8)-4)
    if((r>=16&&r<=18.6)||(r<13&&Math.abs(y-ridge)<2.4))mark(x+22,y+31)
  }
  print('KIRI',47,7,4)
  print('TEMPERED',46,43,2)
  for(let x=47;x<=139;x++)for(let y=38;y<40;y++)mark(x,y)
  stamp=new DataTexture(pixels,w,h,RedFormat)
  stamp.name='Kiri tempered glass etch'
  stamp.minFilter=LinearMipmapLinearFilter
  stamp.magFilter=LinearFilter
  stamp.generateMipmaps=true
  stamp.needsUpdate=true
  return stamp
}

// Smooth fits to the outside edges of the Blender glazing grids in metres.
// Evaluate per vertex. Interpolate the three edge distances independently
// across each triangle to retain a clean corner at the pillars.
const paneFit=/* glsl */ `
  varying vec4 vFrit;
  vec4 glassEdges(vec3 p,vec3 norm,bool rz){
    float x=abs(p.x),z=p.z;
    if(abs(norm.x)>.428){
      // Only the bonded quarter glass carries a frit. The moving door
      // windows have clear edges. The B post separates the two regions.
      float t=z-.9;
      float bottom=rz?.85104+t*(.02308-.01805*t):.85627+t*(.09749-.05849*t);
      float top,post;
      if(rz){
        float a=z-.7,b=z-1.;
        top=min(1.20005-a*(.10023+.24736*a),1.0066+b*(-.73482+b*(.54615+.80443*b)));
        post=.757-.433*(p.y-.847);
      }else{
        top=1.06374+t*(-.3902+t*(-.17148+.30929*t));
        // The two edges meet in a narrow, nearly level tail below the seal.
        if(z>1.32){
          float q=z-1.326;
          bottom=.8863+q*(.010-.208*q);
          top=min(.8908+q*(-.003-.224*q),p.y+1.463-z);
        }
        post=.655+.35*(p.y-.829);
      }
      return vec4(p.y-bottom,top-p.y,z-post,2.*sign(p.x));
    }
    float side,front,back;
    if(z<0.){
      if(rz){
        float t=z+.5;
        side=.66443+t*(-.26235+t*(-.0091+t*(.45285+.79836*t)));
        front=-.93+.106*x*x;
        back=-.1877+.15044*x*x;
      }else{
        float a=z+.816,b=z+.423;
        side=z<-.69?.76667+a*(-.34744+a*(-.35312+3.02437*a)):.66862+b*(-.20833+.01871*b);
        front=-.963;
        back=-.1869+.18747*x*x;
      }
    }else if(rz){
      float t=z-1.2;
      side=.66505+t*(.15982+t*(.12708-.00663*t));
      front=.8288-.05895*x*x;
      back=1.613-.09741*x*x;
    }else{
      float a=z-1.,b=z-1.65;
      side=z<1.447?.63904+a*(.09825+a*(.03686+.02641*a)):
            .77541+b*(.38988+b*(-.96467+b*(-3.13186+6.04094*b)));
      front=.6694-.02805*x*x;
      back=1.836-x*x*(.0105+.018*x*x);
    }
    // Allow for the rake of the windscreens and the bow in the leading edge.
    return vec4(side-x,(z-front)*1.13,(back-z)*1.11,step(0.,z));
  }
`

const glassPrint=/* glsl */ `
  varying vec4 vFrit;
  uniform sampler2D uEtch;
  void ceramicPrint(vec3 p,inout vec3 rgb,inout float alpha,float night){
    bool side=abs(vFrit.w)>1.5;
    vec2 coord=side?p.zy:p.xz;
    vec2 dx=dFdx(coord),dy=dFdy(coord);
    float px=max(.00003,max(length(dx),length(dy)));
    float edge=min(vFrit.x,min(vFrit.y,vFrit.z));
    float band=side?.018:(vFrit.w>.5?.033:.027);
    if(!side&&vFrit.w<.5){
      // A small increase in the top band under the central mirror pad.
      edge=min(edge,vFrit.z-.051*(1.-smoothstep(.051,.106,abs(p.x))));
    }
    if(edge<band+.026&&(!side||vFrit.z>-.017)){
      float d=edge-band;
      float solid=1.-smoothstep(-px*.72,px*.72,d);
      float row=1.-smoothstep(.001,.018,d);
      vec2 dotUV=coord/.00475;
      dotUV.x+=.5*mod(floor(dotUV.y),2.);
      float r=.439*row;
      float area=3.14159*r*r;
      float aa=px/.0075;
      float pattern=1.-smoothstep(r-aa,r+aa,length(fract(dotUV)-.5));
      float ink=mix(pattern,area,smoothstep(.00077,.00252,px))*smoothstep(.0,.15,row);
      float coverage=solid+(1.-solid)*ink;
      // The ceramic is on the inner surface. Retain reflections and water
      // highlights from the outside of the glass over the ink.
      rgb=mix(rgb,rgb*.41+vec3(.003,.004,.005),coverage);
      alpha=mix(alpha,.986,coverage);
    }
    if(side&&p.z>.76&&p.z<1.01&&p.y<1.013&&px<.005){
      vec2 scale=vec2(-sign(vFrit.w)/.085,1./.0378);
      vec2 uv=.5+scale*vec2(p.z-.879,vFrit.x-.064);
      float etch=textureGrad(uEtch,uv,dx*scale,dy*scale).r*(1.-smoothstep(.0019,.005,px));
      rgb=mix(rgb,rgb*.46+vec3(.244,.269,.282)*(1.-.89*night),etch*.73);
      alpha=mix(alpha,.93,etch);
    }
  }
`

// A narrow door seal or bumper seam can occlude the entire sampling hemisphere
// at a vertex. Limit that shadow before it spreads across the adjacent panel.
// The continuous shadows at the handle and the side vent are outside the mask.
const panelSeams=/* glsl */ `
  {
    float y=position.y,z=position.z,outward=position.x*normal.x;
    bool door=outward>.71&&y>.29&&y<.594&&((z>-.84&&z<-.72)||(z>.615&&z<.757))&&vCavity.x>.58;
    bool bumper=outward>.56&&((z>1.57&&z<1.96&&y>.49&&y<.57)||
                (z< -1.59&&z> -2.09&&((y>.32&&y<.37)||(y>.47&&y<.51))));
    if(door||bumper)
      vCavity.xy=min(vCavity.xy,door?vec2(.073,.092):vec2(.101,.123));
  }
`

// Reuse the car's linear grain tile for the flecks and diluted tracks. Dirt
// touches the pigmented coat before lighting. The lacquer and rain are still
// resolved by the usual paint finish, including custom satin/metallic setups.
const roadFilm=/* glsl */ `
  {
    vec3 p=vStockPoint;
    float x=abs(p.x);
    float wrap=smoothstep(1.85,2.17,abs(p.z));
    vec2 st=vec2(p.z-wrap*x*.92+.17*p.y,p.y);
    vec2 dx=dFdx(st),dy=dFdy(st);
    if(p.y<.58&&(x>.65||p.z>2.04)){
      // The spray fan begins just behind each contact patch and tapers
      // towards the middle of the door and the return of the bumper.
      float t=p.z<1.?p.z+.932:p.z-1.655;
      float fan=smoothstep(-.052,.058,t)*(1.-smoothstep(.02,.86,t));
      float skirt=(1.-smoothstep(.131,.389+fan*.173,p.y))*smoothstep(.65,.875,x);
      float film=skirt*(.062+.157*fan);
      float soot=0.;
      if(p.z>2.04&&p.x<-.1){
        float offset=uRz>.5?min(abs(p.x+.512),abs(p.x+.392)):abs(p.x+.472);
        vec2 exhaust=vec2(offset/.116,(p.y-.196)/.129);
        soot=.37*exp(-1.41*dot(exhaust,exhaust))*smoothstep(2.04,2.11,p.z);
      }
      if(film+soot>.001){
        vec2 fine=vec2(.559,.793),streak=vec2(.097,.236);
        vec4 a=textureGrad(uGrain,st*fine,dx*fine,dy*fine);
        vec4 b=textureGrad(uGrain,st*streak,dx*streak,dy*streak);
        float grains=smoothstep(.66,.93,a.w);
        float scatter=.16+.39*b.z+.45*b.w+grains*(1.71+1.51*b.w);
        float coverage=clamp(film*scatter+soot*(.57+.78*a.w),0.,.65);
        vec3 pigment=mix(vec3(.132,.105,.083),vec3(.021,.019,.018),soot/(film+soot));
        pigment*=1.-.43*uWet;
        diffuseColor.rgb=mix(diffuseColor.rgb,pigment,coverage);
        roughnessFactor=mix(roughnessFactor,.77,coverage*(1.-.61*uWet));
        metalnessFactor*=1.-coverage;
      }
    }
  }
`

const lock=/* glsl */ `
  {
    vec2 cut=vCoachPoint.zy-(uRz>.5?vec2(.705,.68):vec2(.619,.648));
    float r=length(cut);
    float aa=max(.000035,.55*fwidth(r));
    if(r<.011&&abs(vCoachPoint.x)>(uRz>.5?.918:.9155)&&aa<.0021){
      float slot=max(abs(cut.x+.00057*sign(cut.y))-.00105,abs(cut.y)-.0051);
      float dark=1.-smoothstep(-aa,aa,slot);
      float groove=1.-smoothstep(.00026-aa,.00026+aa,abs(r-.00764));
      outgoingLight*=1.-max(.945*dark,.71*groove)*(1.-smoothstep(.00062,.0021,aa));
    }
  }
`

export function coachDetail(material:MeshStandardMaterial,id:'kaido'|'tsuru'){
  const glass=material.name==='Glass',paint=material.name==='Pearl'
  if(!glass&&!paint&&material.name!=='Chrome')return
  const compile=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-coach-'+material.name
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.uniforms.uRz={value:Number(id==='kaido')}
    const kind='uniform float uRz;\n'
    if(paint){
      shader.vertexShader=shader.vertexShader.replace('vCavity=_cavity;','vCavity=_cavity;\n'+panelSeams)
      shader.fragmentShader=kind+shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n'+roadFilm)
      return
    }
    const shared=kind+'varying vec3 vCoachPoint;\n'
    const fit=glass?'vFrit=glassEdges(position,normal,uRz>.5);':''
    shader.vertexShader=shared+(glass?paneFit:'')+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvCoachPoint=position;'+fit)
    if(glass)shader.uniforms.uEtch={value:glassStamp()}
    const layer=glass?'ceramicPrint(vCoachPoint,outgoingLight,diffuseColor.a,uNight);':lock
    shader.fragmentShader=shared+(glass?glassPrint:'')+shader.fragmentShader.replace('#include <opaque_fragment>',
      layer+'\n#include <opaque_fragment>')
  }
}
