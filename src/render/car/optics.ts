import {Vector3,type MeshStandardMaterial} from 'three'
import {coachDetail} from './coach-detail'

// The covers, reflectors and emitters are separate surfaces in each GLB.
// Keep the lamp type and car in uniforms so both models share programs.
const types:Record<string,number>={
  Head:1,Optic:2,Chrome:3,Aluminium:3,Tail:4,Ruby:5,BrakeBar:6,Amber:7,Reversing:8,
  Registration:9,Ink:9,
}

const lenses=/* glsl */ `
  varying vec3 vLampPoint;
  uniform mat4 modelViewMatrix;
  uniform vec3 uOptics;
  uniform float uLampsOn;

  // Reject cycles smaller than two pixels. At chase distances the broad
  // reflector lobes still show, but the tooling marks merge into the glass.
  float flute(float cycles,float width){
    return cos(6.2831853*cycles)*(1.-smoothstep(.19,.51,width));
  }
  float lip(float distanceToLine,float halfWidth,float aa){
    return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(distanceToLine));
  }

  // Projectors sit behind a common pressed cover. The RZ has three circular
  // barrels per side. The ZX uses two squarish bowls in each raised pod.
  vec2 projector(vec2 p,bool rz){
    if(rz){
      float x=p.x<.4515?.377:p.x<.60?.526:.674;
      float scale=p.x<.4515?.943:p.x<.60?1.:.925;
      return (p-vec2(x,.472))/(.062*scale);
    }
    vec2 c=p.x<.524?vec2(.45052,.6925):vec2(.59781,.6903);
    return (p-c)/vec2(.0638,p.x<.524?.0597:.0613);
  }

  void lensSurface(inout vec4 base,inout vec3 n,inout vec3 emission,
                   inout float rough,vec3 viewDir,float powered){
    vec3 p=vLampPoint;
    vec3 dp=fwidth(p);
    float role=uOptics.x;
    bool rz=uOptics.y>.5;
    // Chrome and aluminium are also used by the cabin, rims and disc brakes.
    // Those rigid batches have their own origins and never enter this volume.
    bool pod=p.z< -1.94 && (rz?p.y>.398&&p.y<.55:p.y>.614&&p.y<.77);
    if(role==3.&&(!pod||abs(p.x)<.29||abs(p.x)>.7825))return;
    if(role==1.&&p.z>0.)return; // Separate licence plate lamps.
    // Kaido batches the high mount with Ruby. Decode this individual car's
    // Ruby intensity from CarView.pose so the opponent can brake separately.
    if(rz&&role==5.&&p.y>.97){
      float brake=clamp((emission.r/max(.00001,uOptics.z)-.12)/.39,0.,1.);
      emission=vec3(.33,.00362,.00057)*(.04+6.*brake);
    }
    if(role==9.){
      // The two hood lamps throw overlapping pools onto the pressed plate.
      // Ink and enamel receive the same illumination, with different albedo.
      float drop=max(.0,(rz?.518:.495)-p.y);
      float width=.045+.58*drop;
      vec2 dx=(p.x+vec2(1.,-1.)*(rz?.101:.111))/width;
      vec2 cones=1./(1.+dx*dx);
      float light=(.046+.53*dot(cones,cones))/(1.+15.*drop);
      emission+=base.rgb*vec3(1.,.85,.67)*(light*powered);
      return;
    }
    float px=max(.000035,max(max(dp.x,dp.y),.35*dp.z));
    float detail=1.-smoothstep(.008,.021,px);
    if(detail<.001)return;
    mat3 axes=mat3(modelViewMatrix);
    vec3 eye=viewDir*axes;
    float side=sign(p.x);
    p.x=abs(p.x);
    eye.x*=side;
    vec2 slope=vec2(0.);
    vec3 tint=vec3(1.);
    float gain=1.;
    float gloss=rough;
    if(role<=3.&&pod&&(!rz||p.x<.7825)){
      vec2 q=projector(p.xy,rz);
      float r=max(.001,length(q));
      vec2 radial=q/r;
      float aa=px*16.5;
      float pupil=rz?.436:.367;
      float depth=length(q+.144*eye.xy);
      float fluting=flute(r*10.,aa*10.);
      if(role==1.){
        // The convex pupil sees a dark housing and an offset image of the
        // filament. Turning the light on fills the bowl from its centre.
        float lit=smoothstep(1.,4.,emission.r);
        float core=1.-smoothstep(.062,.243+aa,depth);
        float rim=lip(r-pupil+.055,.018,aa);
        float crown=smoothstep(pupil,pupil+.081,r);
        float sector=flute(atan(q.y,q.x+.0001)*1.9098593,1.91*aa/r);
        float facet=.54+.32*sector-.21*radial.y;
        float glass=lip(depth-.217,.027,aa+.028);
        slope=radial*(1.04*r+.031*fluting-.53*crown);
        slope+=vec2(-radial.y,radial.x)*.165*sector*crown;
        tint=mix(vec3(.016,.035,.076),vec3(.43,.48,.55)*facet,crown);
        tint+=rim*vec3(.048,.13,.17)+vec3(.096,.159,.21)*glass;
        gloss=.105+.055*crown;
        float burn=mix(.083+1.48*core+.52*(1.-smoothstep(.2,.42+aa,r)),
                       .037+.84*facet*lip(r-.536,.054,aa+.068),crown);
        gain=mix(.038+.081*core+.073*rim+.138*facet*crown,burn,lit);
      }else if(role==2.){
        // Fine flutes are on the cover's inner face. Keep the broad outer
        // reflection intact across the seams between neighbouring bowls.
        float boundary=smoothstep(.67,1.11,r);
        float lines=flute(p.x/.0064,dp.x/.0064);
        float crosscut=flute(p.y/.0125,dp.y/.0125);
        slope=vec2(lines*.046,crosscut*.017)*(.34+.66*boundary);
        slope+=radial*(.217*lip(r-.31,.185,aa+.062)+.016*fluting);
        tint=vec3(.35,.42,.48)*(.79+.21*lines);
        float bounce=lip(depth-.571,.106,aa+.182)*(.76-.41*radial.y+.058*lines);
        emission+=vec3(.249,.191,.126)*powered*detail*bounce;
        gloss=.091+.071*boundary;
        base.a*=1.-detail*(.25-.18*boundary);
      }else{
        float segments=rz?18.:12.;
        float ribs=flute(atan(q.y,q.x+.0001)*segments*.15915494,aa*.15915494*segments/r);
        // Alternating facet slopes fan out the real local road reflection.
        slope=radial*((.77-r)*.71+.025*fluting)+vec2(-radial.y,radial.x)*ribs*.092;
        tint=vec3(.85,.94,1.)*(.76+.18*ribs+.16*fluting+.25*radial.y);
        gloss=.139+.036*ribs;
      }
    }else if(role>=4.&&role<=6.&&p.y>.54&&p.y<.89){
      if(rz){
        // Two annular lenses with separate inner bulbs. Rib spacing follows
        // the 28 pressed facets in the mesh, with a second finer radial cut.
        float radius=p.x<.5485?.087:.098;
        vec2 q=(p.xy-vec2(p.x<.5485?.439:.658,.706))/radius;
        float r=max(.001,length(q)),aa=px/radius;
        vec2 radial=q/r;
        float facets=flute(atan(q.y,q.x+.0001)*4.4563384,aa*4.4563384/r);
        float grooves=flute(r*13.,aa*13.);
        float focusRadius=length(q+.119*eye.xy);
        if(role==4.){
          float outer=lip(r-.738,.043,aa+.031);
          float inner=lip(r-.516,.019,aa+.013);
          float glow=lip(focusRadius-.722,.054,aa+.048);
          float glint=pow(abs(radial.y),4.)*(.6+.4*facets);
          float core=.84*outer+.68*inner;
          gain=.118+(.67+.39*facets+.24*grooves)*core+.17*glow+.36*glint;
          float braking=smoothstep(2.6,7.,emission.r);
          gain+=braking*(.11+.36*core);
          emission.g*=1.+detail*(1.-.82*braking)*(1.25*core+2.02*glint);
          tint=vec3(.29+.25*outer+.19*facets);
          slope=radial*(.068*grooves+.36*(r-.704))+
                vec2(-radial.y,radial.x)*facets*.061;
        }else if(role==6.){
          gain=.58+.99*(1.-smoothstep(.025,.257+aa,focusRadius))+.18*grooves;
          tint=vec3(.22,.082,.096);
          slope=radial*(r*.61+.048*grooves);
        }else{
          float cup=1.-smoothstep(.89,1.01+aa,r);
          float rim=lip(r-.894,.014,aa+.012);
          float flank=flute((p.x-.5*p.z)/.008,(dp.x+.5*dp.z)/.008);
          float rays=mix(flank,grooves,cup);
          slope=mix(vec2(.042*flank,0.),radial*(.049*rays+.18*rim),cup);
          tint=vec3(.38+.22*cup+.18*rays+.38*rim,.26,.33);
          gain=.61+.2*rays+.41*rim;
        }
        gloss=.151+.03*grooves;
      }else{
        // The ZX has two sloping horizontal light guides. Each reflector
        // pocket fans into a finer set of lenticular strips above and below.
        bool upper=p.y>.646;
        float u=clamp((p.x-(upper?.222:.244))/(upper?.477:.43),0.,1.);
        float y=p.y-(upper?.6795-.005*u:.6075+.011*u);
        float h=upper?.0225:.0185;
        float vertical=flute((p.x-.19*y)/.008,dp.x/.008);
        float prisms=flute(y/.0063,dp.y/.0063);
        float cup=flute(5.*u+.22*eye.x,px*11.);
        float middle=1.-smoothstep(.0,.81*h+px,abs(y));
        float edge=lip(abs(y)-.69*h,.0017,px+.0011);
        float arc=lip(y+.16*h,.002,px+.001);
        slope=vec2(.046*vertical+.064*cup,.033*prisms+.15*clamp(y/h,-1.,1.)*lip(y,h,px+.003));
        tint=vec3((role==4.?.33:.39)+.12*vertical+.082*prisms);
        float cut=.68+.14*vertical+.18*prisms;
        gain=.126+cut*(middle*(.64+.33*cup)+.44*edge+.43*arc)+.069*cup;
        float braking=smoothstep(2.6,7.,emission.r);
        gain+=braking*(.12+.46*middle);
        emission.g*=1.+detail*(1.-.82*braking)*(1.25*middle+1.9*arc);
        if(role==6.)gain=.92+.17*vertical;
        gloss=.17+.025*vertical;
      }
    }else{
      // Prism blocks for reversing lights, amber markers and corner returns.
      // Develop the ribs around the rounded corners, including the repeaters.
      bool sideLamp=abs(p.z)<1.8;
      float wrap=sideLamp?1.:.49;
      float x=(sideLamp?0.:p.x)-abs(p.z)*wrap;
      float pitch=role==8.?.0056:.0085;
      float v=flute((x-.047*p.y)/pitch,(dp.x+wrap*dp.z)/pitch);
      float h=flute(p.y/.0042,dp.y/.0042);
      float cell=flute(x/.038+.24*eye.x,px/.038);
      float highlight=max(.0,v)*max(.0,v);
      slope=vec2(.121*v+.04*cell,.038*h);
      tint=vec3(.54+.094*cell+.32*highlight+.084*h);
      gain=.68+.13*cell+.34*highlight+.074*h;
      gloss=.169+.036*h;
      if(role==7.&&!sideLamp){
        float y=p.z>0.?(rz?.703:.654):(rz?(p.y>.403?.474:.363):.404);
        float hot=lip(p.y-y,.007,dp.y+.016);
        gain*=.71+.61*hot;
        tint*=.8+.53*hot;
      }
      if(role==8.){
        vec2 lens=rz?(p.xy-vec2(.2615,.665))/vec2(.0335,.039):
                     (p.xy-vec2(.18-.225*(p.y-.6035),.6035))/vec2(.026,.0245);
        float bulb=1.-smoothstep(.09,1.03,length(lens+.19*eye.xy));
        slope+=lens*.093;
        gain*=.29+1.15*bulb;
        tint*=.64+.53*bulb;
      }
      if(role==2.&&rz)tint*=vec3(1.,.47,.23);
    }
    base.rgb*=mix(vec3(1.),max(vec3(.015),tint),detail);
    emission*=mix(1.,max(.08,gain),detail);
    rough=mix(rough,gloss,detail);
    n=normalize(n+axes*vec3(slope.x*side,slope.y,0.)*detail);
  }
`

/** Layer moulded lenses on top of the car's lighting, coverage and AO pass. */
export function optics(material:MeshStandardMaterial,id:'kaido'|'tsuru',lampsOn:{value:number}):void{
  coachDetail(material,id)
  const kind=types[material.name]
  if(!kind)return
  // The RZ's clear reverse lens was authored without an emissive tint.
  // Give it the same filament as the ZX. Gear selection controls intensity.
  if(id==='kaido'&&material.name==='Reversing'&&!material.emissive.r){
    material.emissive.setRGB(.448,.4,.322)
    material.emissiveIntensity=0
  }
  const compile=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-optics'
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.uniforms.uOptics={value:new Vector3(kind,Number(id==='kaido'),material.emissive.r)}
    shader.uniforms.uLampsOn=lampsOn
    shader.vertexShader='varying vec3 vLampPoint;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvLampPoint=position;')
    shader.fragmentShader=lenses+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      lensSurface(diffuseColor,normal,totalEmissiveRadiance,roughnessFactor,normalize(vViewPosition),
                  uLampsOn);
    `)
  }
}
