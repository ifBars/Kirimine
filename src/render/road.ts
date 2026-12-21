import {Color, Float32BufferAttribute, Matrix4, Mesh, ShaderMaterial, Vector3} from 'three'
import {Course, CUT_IN, RUNOUT, clamp, pointAt, mix, random, smooth} from '../sim/course'
import {Batch, asVec,vec,painted} from './geometry'
import {Ground,excluded,forestSection,wallHeight,places} from './ground'
import {LightRig,worldVertex,type Surfaces} from './light'
import {bodyShadow} from './coach-light'
import {waterCode} from './water'
import {onStrips,stripeFrequency} from './ride'
import {treadLength,treadWidth} from './wet-treads'
import {roadworks,workRow,maintenance,workAttributes} from './roadworks'
import {galleryLo,galleryHi} from './weather'

// The one-metre road rings resolve even the tightest skid curve. Interpolate
// its centre on Mobile, retaining the fragment derivative for paint width.
const skids=/* glsl */ `
  #if COMPACT_SURFACE
  varying vec4 skidPaths;
  #endif
  float skidPath(float s,float a){
    return sin(s*(.034+.003*a)+a*17.)*(1.27+.17*a)+.47*cos(s*.094+a*2.)-.29;
  }
`
const pavementVertex=skids+workAttributes+'attribute vec4 site; attribute vec2 operation;\n'+
  worldVertex.replace('vUv = uv;',`vUv = uv; repair=site; processAge=operation;
    #if COMPACT_SURFACE
    for(int i=0;i<4;i++)skidPaths[i]=skidPath(uv.y,float(i));
    #endif
  `)

const asphalt=/* glsl */ `
  ${skids}
  ${bodyShadow}
  ${waterCode}
  ${maintenance}
  uniform sampler2D aggregate, rough, old, debris, leaves, concreteMap;
  uniform float courseLength;
  uniform sampler2D treadMap;
  uniform float treadS;
  uniform vec3 rivalPos, rivalDir;
  uniform vec4 uAfterfire;
  float stroke(float x, float radius){
    float f=max(.001,fwidth(x)*.64);
    return 1.-smoothstep(radius-f,radius+f,abs(x));
  }
  float box(vec2 p,vec2 b){
    vec2 q=abs(p)-b;
    return length(max(q,0.))+min(max(q.x,q.y),0.);
  }
  vec2 shadow(vec3 loc,vec2 sunlight) {
    if(dot(loc.xz,loc.xz)>47.)return vec2(1.);
    vec2 q=loc.xz;
    float belt=box(q+sunlight*.57,vec2(.962,2.069));
    float roof=box(q+sunlight*1.22+vec2(0.,.32),vec2(.72,1.038));
    float lower=box(q+sunlight*.23,vec2(.952,2.08));
    float sun=smoothstep(-.07,.09,min(min(belt,roof),lower));
    float d=box(q,vec2(.76,1.818));
    float occlusion=.17+.83*smoothstep(-.125,.64,d);
    float wheel=length((abs(q)-vec2(.80,1.29))*vec2(1.37,.93));
    occlusion*=.18+.82*smoothstep(.075,.395,wheel);
    return vec2(sun,occlusion);
  }
  void main(){
    float x=vUv.x,s=vUv.y;
    float d=abs(x);
    float forest=vC.r;
    vec2 uv=vec2(x,s);
    float fractures=surfaceNoise(uv*.167);
    float stains=surfaceNoise(uv*vec2(.98,.132))*.64+.36*surfaceNoise(uv*.395);
    float fine=noise2(uv*5.5);
    float edge=smoothstep(3.48,4.25,d+stains*.18-.09);
    vec3 normal=normalize(vN);
    vec3 viewer=cameraPosition-vP;
    float distanceZ=length(viewer);
    vec3 V=viewer/max(.001,distanceZ);
    mat3 stoneFrame=basisAt(normal,vP,uv);
    vec2 tile=uv/4.8;
    vec2 dx=dFdx(tile),dy=dFdy(tile);
    vec2 st=parallaxUV(rough,tile,V*stoneFrame,.0026,distanceZ);
    vec3 stone=textureGrad(aggregate,st,dx,dy).rgb;
    vec3 grain=textureGrad(rough,st,dx,dy).xyz*2.-1.;
    vec3 fractured=texture2D(old,uv/vec2(6.1,5.45)+fractures*.082).rgb;
    float specks=sat(dot(stone,vec3(1.5))+grain.g*.45);
    float variation=mix(.77,1.13,stains)+.057*(fine-.5);
    float cracks=mix(1.,clamp(fractured.g*10.1,.22,1.5),smoothstep(.31,.78,fractures));
    vec3 albedo=stone*vec3(.301,.336,.372)*variation*cracks;
    float wheelpath=abs(d-1.86);
    float polished=exp(-sq(3.2*(wheelpath-.79)));
    albedo*=1.-.117*polished;
    float ravelling=surfaceNoise(uv*vec2(5.27,.23));
    float trackWear=.44*ravelling+.56*stains;
    albedo*=mix(.795,1.154,trackWear);
    float fix=0.;
    if(processAge.x==1.||processAge.x==2.)
      fix=mend(uv,fine,grain,variation,albedo)*(1.-smoothstep(36.,69.,distanceZ));
    // The red oxide strips are laid before the sharpest switchbacks.
    float ribs=vC.b*stroke(fract(s*${stripeFrequency})-.5,.293)*(1.-smoothstep(3.4,3.5,d));
    albedo=mix(albedo,albedo*vec3(2.17,.64,.46),ribs*.87);
    // Weathering through the paint exposes the stone aggregate.
    float shoulder=stroke(d-3.646+.009*(fine-.5),.068);
    float line=stroke(x+.01*(fine-.5),.073);
    float faded=smoothstep(.16,.68,specks*.71+fractures*.19+fine*.13);
    float intact=clamp(.45+.49*faded-.27*forest,.08,.97)*cracks;
    float marks=max(shoulder,line);
    vec3 paint=mix(vec3(.69,.67,.594),vec3(.887,.401,.05),step(.1,line));
    vec3 pigment=paint*(.645+stone.g*1.24);
    albedo=mix(albedo,pigment,clamp(intact,0.,1.)*marks*(1.-.86*forest));
    if(processAge.x==4.){
      float stencil=limitStencil(uv-repair.xy);
      float survive=.91-.47*processAge.y-.24*polished;
      float chips=smoothstep(.165,.63,.41*specks+.37*fine+.22*cracks);
      float coverage=stencil*survive*(.19+.79*chips)*mix(.65,1.,faded);
      albedo=mix(albedo,vec3(.871,.409,.062)*(.68+stone.g),coverage);
      marks=max(marks,coverage);
    }
    if(abs(s-courseLength)<1.02){
      float tile=mod(floor(x*2.7)+floor((s-courseLength)*2.7),2.);
      albedo=mix(albedo,mix(vec3(.016),vec3(.61),tile),.82*stroke(s-courseLength,.74)*intact);
    }
    // A set of overlapping arcs burnt into the asphalt at different slip angles.
    float turn=smoothstep(.006,.021,abs(vC.g));
    float scorch=0.;
    float skidWear=.1+.29*surfaceNoise(uv*vec2(7.,.12));
    for(int i=0;i<4;i++){
      float a=float(i);
      #if COMPACT_SURFACE
      float path=skidPaths[i];
      #else
      float path=skidPath(s,a);
      #endif
      float width=.127+.019*a;
      float skid=stroke(abs(x-path)-.789,width)+.28*stroke(abs(x-path)-.789,width*1.74);
      scorch+=skid*skidWear*turn;
    }
    albedo*=max(.46,1.-.73*scorch);
    if(d>3.18){
      vec3 dirt=texture2D(debris,vP.xz*.482).rgb;
      float litter=smoothstep(3.52,4.12,d+.63*(fine-.5)+fractures*.38);
      vec3 mulch=mix(dirt,texture2D(leaves,vP.xz*.6).rgb,forest*.7+.16);
      albedo=mix(albedo,mulch,clamp(.83*litter+.27*edge,0.,1.));
      if(d>4.08) {
        vec3 cement=texture2D(concreteMap,uv*vec2(.8,.35)).rgb;
        float joint=smoothstep(.021,.033,abs(fract(s*.677)-.5));
        albedo=mix(albedo,cement*.585*(.56+.44*joint)*(.65+.47*stains),
                  smoothstep(4.08,4.10,d)*(1.-smoothstep(4.365,4.38,d)));
      }
    }
    float gallery=1.-smoothstep(17.,25.1,abs(s-2082.));
    float water=uWet*(1.-smoothstep(-.9,3.6,min(s-${galleryLo}.,${galleryHi}.-s)));
    float puddle=0.;
    vec2 ripple=vec2(0.);
    vec2 tread=vec2(0.);
    if(water>.02){
      float height=reservoir(uv,grain.b,polished,stains,edge);
      float threshold=mix(.945,.67,water);
      puddle=smoothstep(threshold-.019,threshold+.014,height)*smoothstep(.08,.53,water);
      if(abs(s-treadS)<31.){
        tread=texture2D(treadMap,vec2(.5+x/${treadWidth}.,s/${treadLength}.)).rg;
        tread*=1.-smoothstep(23.,31.,abs(s-treadS));
        tread.x*=.87+.13*fine;
        puddle*=1.-.944*tread.x;
        puddle+=tread.y*(1.-puddle)*water*(.22+.47*smoothstep(threshold-.15,threshold,height));
      }
      if(uRain>.01&&puddle>.001&&distanceZ<18.){
        ripple=ringlet(uv*3.06,uClock*1.92)+ringlet(uv*4.37+1.4,uClock*2.65);
        ripple*=uRain*(1.-smoothstep(7.,18.,distanceZ));
      }
      ripple+=(grain.xy+vec2(fine-.5,ravelling-.5))*.72*tread.y;
      albedo*=1.-water*(.36+.19*puddle+.11*stains)*(1.-.6*marks);
      albedo*=1.-water*.26*tread.x;
    }
    vec2 slope=grain.xy*mix(.26,.18,water)*(1.-.68*fix);
    float iron=0.;
    if(processAge.x==3.)iron=ironCover(uv-repair.xy,grain,fine,albedo,slope);
    slope=slope*(1.-.982*puddle)+ripple*.081;
    vec3 N=normalize(stoneFrame*vec3(slope,1.));
    vec3 H=normalize(V+uSun);
    float gloss=(.51+.32*stains+.17*polished)*(1.-edge)*(1.-tread.x*.58);
    gloss+=.61*fix+1.28*iron;
    float spec=pow(max(0.,dot(N,H)),66.)*.097+pow(max(0.,dot(N,H)),181.)*.084;
    float ao=.9-.39*smoothstep(3.35,4.5,d);
    ao*=1.-gallery*(.47+.31*smoothstep(-4.5,3.,x));
    vec2 oc=shadow(carSpace(vP),vec2(dot(uSun,uSide),dot(uSun,uDir))/uSun.y);
    // Retain the analytic silhouette and wheel contacts on phones without
    // having to render the separate vehicle shadow atlas.
    if(uCastShadows)oc.x=bodyVisibility(vP,normal);
    vec3 rv=normalize(cross(rivalDir,vec3(0.,1.,0.)));
    vec3 dv=vP-rivalPos;
    vec2 secondary=shadow(vec3(dot(rv,dv),0.,dot(rivalDir,dv)),vec2(dot(uSun,rv),dot(uSun,rivalDir))/uSun.y);
    oc*=mix(vec2(1.),secondary,vec2(max(0.,uRivalStrength-uSecondShadow),uRivalStrength));
    float sun=oc.x*sunVisibility(vP,normal);
    vec3 key=uSunlight*sun;
    vec3 direct=albedo*max(.0,dot(N,uSun))+spec*gloss;
    float fresnel=pow(1.-sat(dot(N,V)),4.);
    vec3 ambient=albedo*skyLight(N)*ao+uSky*(.037*fresnel+.005)*gloss;
    vec3 lamp=localLights(vP,N,marks*.25);
    vec2 sodium=vec2(x+.51,mod(s-2058.,8.)-4.);
    lamp+=vec3(.49,.212,.046)*gallery*(1.-uNight)*exp(-dot(sodium,sodium)*.093);
    if(uNight>.5) {
      for(int i=0;i<4;i++){
        vec3 l=uLamps[i]-vP;
        vec3 h=normalize(V+normalize(l));
        ambient+=vec3(1.,.47,.17)*(6./(1.+dot(l,l)))*gloss*pow(max(0.,dot(h,N)),72.);
      }
    }
    vec3 color=key*direct+oc.y*(ambient+lamp*(albedo+fresnel*.012));
    if(water>.02){
      float skin=water*(.46+.3*stains+.12*polished)*(1.-.63*edge)*(1.-tread.x*.8);
      float fill=mix(skin,1.,puddle);
      vec3 sheen=wetReturn(V,N,slope,normal,puddle,distanceZ,water);
      float f=.024+.89*pow(1.-sat(dot(V,N)),5.);
      float film=fill*mix(.26,.98,puddle);
      vec3 reflection=min(sheen,vec3(9.))*(.45+.55*oc.y);
      color=mix(color,reflection,clamp(f*film,0.,.96));
      color+=key*pow(max(.0,dot(H,N)),mix(138.,680.,puddle))*.51*fill;
      color+=vec3(.26,.36,.39)*(.005+.009*f)*puddle*oc.y;
    }
    vec3 R=reflect(-V,N);
    if(uAfterfire.w>.001){
      vec3 delta=uAfterfire.xyz-vP;
      float d2=dot(delta,delta);
      if(d2<1.51){
        float spec=pow(sat(dot(normalize(delta),R)),18.);
        color+=vec3(1.,.27,.077)*uAfterfire.w*(.092+water*.13+spec*.36)*
          (1.-smoothstep(.09,1.51,d2))/(1.+d2*31.);
      }
    }
    for(int i=0;i<2;i++){
      if(i==1&&uRivalStrength<.001)continue;
      vec3 center=i==0?uCar:uRival;
      vec3 axis=i==0?uDir:uRivalDir;
      vec3 side=i==0?uSide:uRivalSide;
      float strength=i==0?1.:uRivalStrength;
      float along=dot(vP-center,axis);
      float brake=i==0?uBrake:uRivalBrake;
      vec3 lampPos=center+vec3(0.,.706,0.)-axis*2.14-vP;
      if(along< -1.6&&along> -20.){
        float shine=0.;
        for(int k=-1;k<=1;k+=2){
          vec3 L=normalize(lampPos+side*.59*float(k));
          shine+=pow(sat(dot(L,R)),47.);
        }
        color+=vec3(1.,.012,.003)*shine*strength*smoothstep(0.,1.,-along-1.6)
             *(.016+uNight*.12+.092*brake+.19*water)*(1.-tread.x*.6)*exp(-length(lampPos)*.46)*(.55+.65*fine);
      }
      if(along>2.1&&along<35.&&(i==0?uLampPose.w:uRivalLampPose.w)>.001){
        vec4 mount=i==0?uLampPose:uRivalLampPose;
        vec3 headPos=center+axis*1.96+cross(side,axis)*mount.y-vP;
        vec3 dx=side*mount.x;
        float shine=.5*(pow(sat(dot(normalize(headPos-dx),R)),92.)+pow(sat(dot(normalize(headPos+dx),R)),92.));
        color+=vec3(1.,.91,.78)*(.095+.24*water)*shine*strength*headlights(i==0?carSpace(vP):opponentSpace(vP),mount)*gloss;
      }
    }
    gl_FragColor=vec4(atmos(color,vP),1.);
  }`

const vergeCode=/* glsl */ `
  uniform sampler2D ground,gravel,soilRelief;
  void main(){
    vec3 n=normalize(vN);
    if(n.y<0.)n=-n;
    vec2 uv=vP.xz*.44;
    mat3 basis=basisAt(n,vP,uv);
    vec2 st=parallaxUV(soilRelief,uv,normalize(cameraPosition-vP)*basis,.009,length(cameraPosition-vP));
    vec3 c=textureGrad(ground,st,dFdx(uv),dFdy(uv)).rgb;
    c=mix(c,texture2D(gravel,vP.xz*.45).rgb,1.-smoothstep(.12,.92,vUv.x));
    n=relieve(basis,textureGrad(soilRelief,st,dFdx(uv),dFdy(uv)).rg,.46);
    c*=1.-.31*uWet;
    gl_FragColor=vec4(lit(c*vC,vP,n,.71,0.),1.);
  }`

const slab=/* glsl */ `
  uniform sampler2D slabMap,reliefMap;
  uniform float masonry;
  void main(){
    vec3 n=normalize(vN);
    vec3 v=normalize(cameraPosition-vP);
    if(dot(n,v)<0.)n=-n;
    mat3 frame=basisAt(n,vP,vUv);
    vec2 dx=dFdx(vUv),dy=dFdy(vUv);
    float dist=length(cameraPosition-vP);
    float weight=1.-smoothstep(19.,48.,dist);
    vec2 st=parallaxUV(reliefMap,vUv,v*frame,mix(.0036,.013,masonry),dist);
    vec3 detail=textureGrad(reliefMap,st,dx,dy).rgb;
    vec3 c=textureGrad(slabMap,st,dx,dy).rgb*vC;
    vec2 coord=vec2(vP.x+vP.z,vP.y*.231)*1.4;
    c*=.732+.395*surfaceNoise(coord);
    float wet=0.;
    if(masonry>.5){
      vec2 axis=vec2(st.x/.237,st.y/.21);
      float rock=detail.b;
      float seam=1.-smoothstep(.195,.427,rock);
      float edge=1.-smoothstep(.0,.275,abs(fract(axis.x*.096)-.5)*10.41);
      float drip=noise2(axis*vec2(8.,.56))*.52+noise2(axis*vec2(1.8,.14))*.48;
      wet=smoothstep(.54,.81,drip)*(1.-smoothstep(.36,2.4,axis.y));
      float salt=pow(surfaceNoise(axis*vec2(.47,1.7)),3.)*drip;
      float moss=smoothstep(.42,.83,surfaceNoise(axis*.77)*.67+.61*wet+seam*.36);
      c*=.76+.39*rock-.108*seam-.128*edge-.27*wet;
      c=mix(c,c*vec3(.43,.665,.268),moss);
      c+=vec3(.051,.049,.038)*salt;
      // Weepholes and thin efflorescence below them on high cut faces.
      vec2 hole=vec2(mod(axis.x+.86,3.6)-1.8,axis.y-.556);
      float r=length(hole);
      c*=1.-(.34+.29*drip)*(1.-smoothstep(.018,.099,abs(hole.x)))*(1.-smoothstep(-.06,0.,hole.y));
      c=mix(c,vec3(.17,.155,.144),1.-smoothstep(.049,.058,r));
      c=mix(c,vec3(.009,.008,.006),1.-smoothstep(.029,.043,r));
    }
    vec3 N=relieve(frame,detail.rg,mix(.706,.92,masonry)*(.31+.69*weight));
    float sun=sunVisibility(vP,n);
    wet=max(wet,uWet*(.64+.27*n.y));
    c*=1.-wet*.31;
    float gloss=pow(max(0.,dot(N,normalize(v+uSun))),38.)*(.025+.084*wet);
    vec3 result=c*(skyLight(N)*.77+localLights(vP,N,0.))+uSunlight*sun*(c*max(0.,dot(N,uSun))+gloss);
    gl_FragColor=vec4(atmos(result,vP),1.);
  }`
// Reuse the surveyed vertices, normals and UVs. The first and last rings
// contain every gutter vertex so adjacent chunks can switch independently.
// Keep the edge at one-metre spacing, even on the tightest switchback.
export function distantPavement(rows:number){
  const all=Array.from({length:15},(_,i)=>i)
  const middle=[0,2,4,7,10,12,14]
  const indices:number[]=[]
  let prev=all
  for(let row=1;row<rows;row++){
    const next=row===rows-1?all:middle
    const offset=(row-1)*all.length
    let i=0,j=0
    while(i<prev.length-1||j<next.length-1){
      const a=offset+prev[i],b=offset+all.length+next[j]
      if((prev[i+1]??Infinity)<=(next[j+1]??Infinity))indices.push(a,offset+prev[++i],b)
      else indices.push(a,offset+all.length+next[++j],b)
    }
    prev=next
  }
  return indices
}

export class Road {
  readonly uniform
  readonly pavement:ShaderMaterial
  constructor(readonly light:LightRig,ground:Ground,t:Surfaces) {
    const course=ground.course
    const works=roadworks(course)
    const pavement=light.surface(asphalt,{
      aggregate:t.road,rough:t.grain,old:t.seams,debris:t.verge,
      leaves:t.litter,concreteMap:t.concrete,
    },pavementVertex)
    const uniform=pavement.uniforms
    this.pavement=pavement
    Object.assign(uniform,light.body?.uniforms)
    uniform.courseLength={value:course.length}
    uniform.rivalPos={value:vec(999,999,999)}
    uniform.rivalDir={value:vec(0,0,-1)}
    this.uniform=uniform
    const side=light.surface(vergeCode,{ground:t.litter,gravel:t.verge,soilRelief:t.floor})
    const cement=light.surface(slab,{slabMap:t.concrete,reliefMap:t.cast},worldVertex,true)
    const stone=light.surface(slab,{slabMap:t.wall,reliefMap:t.masonry},worldVertex,true)
    cement.uniforms.masonry={value:0}
    stone.uniforms.masonry={value:1}
    const c=new Color(), gray=new Color(.82,.864,.878)
    const profiles=[-4.386,-4.365,-4.118,-4.098,-4.068,-3.61,-2,0,2,3.61,4.068,4.098,4.118,4.365,4.386]
    for(let start=-CUT_IN;start<course.length+RUNOUT;start+=92) {
      const end=Math.min(start+92,course.length+RUNOUT)
      const road=new Batch(),verge=new Batch(),wall=new Batch(),kerb=new Batch(),backfill=new Batch()
      const repairs:number[]=[],operations:number[]=[]
      for(let s=start;s<=end;s+=1) {
        const p=course.sample(s)
        const [x,center,w,h,kind,age]=workRow(works,s)
        c.setRGB(course.id==='aoba'?.12:forestSection(s),p.curvature,onStrips(course,s)?1:0)
        for(let i=0;i<profiles.length;i++){
          const d=profiles[i],off=Math.abs(d)
          const lift=off>4.36?0:off>4.116?-.044:off>4.09?-.039:0
          const n=road.point(pointAt(p,d,lift),d,s,c)
          repairs.push(x,center,w,h)
          operations.push(kind,age)
          if(i&&s>start)road.quad(n-profiles.length-1,n-profiles.length,n,n-1)
        }
      }
      for(const sign of [-1,1]) {
        for(let s=start;s<=end;s++){
          const p=course.sample(s)
          const h=wallHeight(p,sign)*(1.-smooth(course.length+21,course.length+31,s))
          const apron=places.some(l=>l.side===sign&&Math.abs(s-.5-l.s)<l.half-1)
          for(let i=0;i<6;i++){
            const d=[4.36,4.55,5.18,5.72,6.86,8.4][i]*sign
            const pos=pointAt(p,d,i===0?-.001:-.021)
            if(i>2)pos.y=mix(pos.y,ground.height(pos.x,pos.z)-.12,(i-2)/3)
            const n=verge.point(pos,i/5,s,gray)
            if(i&&s>start&&!apron)verge.quad(n-7,n-6,n,n-1,sign<0)
          }
          const edge=4.65
          const prevH=wallHeight(course.sample(s-1),sign)
          for(let i=0;i<6;i++){
            const out=edge+.31*h+.19+i*.493
            const pt=pointAt(p,sign*out)
            pt.y=ground.fill(p,sign,out,h)-.31*(1.-smooth(.065,.34,h))
            const n=backfill.point(pt,.56+i*.092,s,gray)
            if(i&&s>start&&!apron&&(h>.01||prevH>.01))backfill.quad(n-7,n-6,n,n-1,sign<0)
          }
          for(const f of [0,1]){
            const pt=pointAt(p,sign*(edge+.31*h*f),mix(-.22,h,f))
            const n=wall.point(pt,s*.237,h*f*.21,new Color().setScalar(f?.94:.44))
            if(s>start&&f===1)wall.quad(n-3,n-1,n,n-2,sign>0)
          }
          const cap=[[0,0],[-.055,0],[-.045,.126],[.416,.126],[.42,-.51]]
          for(let i=0;i<cap.length;i++){
            const [d,v]=cap[i]
            const n=kerb.point(pointAt(p,sign*(edge+.31*h+d),h+v-.192*(1-smooth(0,.25,h))),s*.295,v,gray)
            if(i&&s>start)kerb.quad(n-6,n-5,n,n-1,sign<0)
          }
        }
      }
      const surface=road.add(light.scene,pavement)
      surface.geometry.setAttribute('site',new Float32BufferAttribute(repairs,4))
      surface.geometry.setAttribute('operation',new Float32BufferAttribute(operations,2))
      ground.register(surface,true,distantPavement(end-start+1))
      // Both shoulder strips use the same material. Keep their independent
      // normals but submit the fill together with the verge.
      const base=verge.length
      verge.positions.push(...backfill.positions)
      verge.colors.push(...backfill.colors)
      verge.uv.push(...backfill.uv)
      for(const i of backfill.indices)verge.indices.push(base+i)
      ground.register(verge.add(light.scene,side),true)
      ground.register(wall.add(light.scene,stone,1),true)
      ground.register(kerb.add(light.scene,cement,1),true)
    }
    this.platforms(ground,cement)
  }

  private platforms(ground:Ground,cement:ShaderMaterial){
    const g=new Batch(),tone=new Color(.67,.676,.69)
    for(let i=0;i<places.length;i++){
      const l=places[i], site=ground.sites[i]
      const p=ground.course.sample(l.s)
      const w=l.half-1, a=l.side
      const spot=(y:number,d:number,h:number)=>{
        const v=asVec(pointAt(p,d*a))
        v.x+=p.sin*y;v.z-=p.cos*y;v.y=site.position.y+h
        return v
      }
      const front=(ds:number)=>pointAt(ground.course.sample(l.s+ds),a*4.376,-.004)
      const back=l.depth-.7
      for(let x=-w;x<w;x++){
        const p0=spot(x,6.16,0),p1=spot(x+1,6.16,0)
        g.plane(front(x),front(x+1),p1,p0,tone,.36,.61)
        g.plane(p0,p1,spot(x+1,back,0),spot(x,back,0),tone,.32,(back-6.16)*.32)
        g.plane(spot(x,back,0),spot(x+1,back,0),spot(x+1,back,-1.75),spot(x,back,-1.75),tone,.4,.52)
      }
      for(const x of [-w,w]){
        g.plane(spot(x,6.16,0),spot(x,back,0),spot(x,back,-1.75),spot(x,6.16,-1.75),tone,3.1,.65)
        g.plane(front(x),spot(x,6.16,0),spot(x,6.16,-1.75),spot(x,4.38,-1.75),tone,.56,.65)
      }
    }
    g.add(this.light.scene,cement)
  }
}
