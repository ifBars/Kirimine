import { AdditiveBlending, ShaderMaterial, Texture } from 'three'
import type { LightRig } from '../light'
import type { RoadMirrors } from './mirrors'

/** Uniform film, mounting steel, concrete, enamel, glass, luminous bowl and
 * fittings use the same draw call. The tag is constant across each triangle. */
export const finishes: Record<string,number>={
  Graphic:1, Cast:2, Zinc:2, Fittings:2, Pins:2, Weathered:2, Concrete:3,
  Orange:4, Convex:5, Sodium:6, Ceramic:7, Oxide:8, Paint:9,
}

const posts=/* glsl */ `
attribute float surface;
uniform vec3 uDomeCenter;
varying vec3 vP,vN,vC,vOrigin,vBank;
varying vec2 vUv;
varying float vType,vAltitude;
void main(){
  vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
  vP=world.xyz;
  // Use the radial normal even at the boundary of the spherical cap, where
  // mesh normals average only the triangles on one side of the rim.
  vec3 localN=surface==5.?position-uDomeCenter:normal;
  vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*localN);
  vC=color;
  vUv=surface==5.?vec2(position.x,position.y-2.811):uv;
  vOrigin=(modelMatrix*instanceMatrix[3]).xyz;
  vBank=instanceColor;
  vType=surface;
  vAltitude=position.y;
  gl_Position=projectionMatrix*viewMatrix*world;
  // A few depth-buffer steps prevent coplanar bleed from the thin
  // backing tray at long range without detaching the film at the edge.
  if(surface==1.)gl_Position.z-=gl_Position.w*.00000041;
}`

const painted=/* glsl */ `
uniform sampler2D uSigns, uGlade;
uniform sampler2D uDomeImage;
uniform mat4 uDomeProject;
uniform vec4 uDomeMount;
uniform float uHasGlade;
varying float vType,vAltitude;
varying vec3 vOrigin,vBank;

vec3 panorama(vec3 ray){
  float up=ray.y;
  vec2 uv=vec2(atan(ray.z,ray.x)*.159154943+.5,asin(clamp(ray.y,-1.,1.))*.318309886+.5);
  vec3 grove=texture2D(uGlade,uv).rgb;
  vec3 sky=uSky*(.29+.34*max(0.,up));
  vec3 env=mix(sky,min(grove,vec3(3.7))*(.8-.757*uNight),uHasGlade);
  return mix(env,sky,.67*uOvercast+.25*uFog);
}

// Distant glass and auxiliary passes use the road's banked tangent plane.
vec3 distantGlass(vec3 ray,float shade){
  vec3 env=panorama(ray);
  vec3 across=normalize(vec3(vBank.x,0.,vBank.y));
  vec3 bed=normalize(vec3(-vBank.z*across.z,1.,vBank.z*across.x)-across*(length(vBank.xy)-1.));
  float roadDist=dot(vOrigin-vP,bed)/min(-.002,dot(ray,bed));
  vec3 hit=vP+ray*roadDist;
  float d=dot(hit-vOrigin,across)+4.79;
  float nearby=1.-smoothstep(14.,40.,roadDist);
  float road=1.-smoothstep(4.1,4.45,abs(d));
  float aa=clamp(fwidth(d)*.48,.017,.84);
  float edge=1.-smoothstep(.068-aa,.068+aa,abs(abs(d)-3.646));
  float stripe=1.-smoothstep(.073-aa,.073+aa,abs(d));
  vec3 paint=(edge*vec3(.62,.6,.56)+stripe*vec3(.89,.38,.05))*min(1.,.142/aa);
  vec3 light=uSky*(.76+.31*shade);
  if(nearby>0.)light+=localLights(hit,bed,0.)*.71;
  vec3 path=(vec3(.081,.087,.095)*(1.-.38*uWet)+paint)*light;
  env=mix(env,path,nearby*road);
  // Intersect the far W-beam at its actual height in the reflected view.
  float reach=(dot(vP-vOrigin,across)+9.14)/max(.002,-dot(ray,across));
  float h=dot(vP+ray*reach-vOrigin,bed);
  float rail=(1.-smoothstep(.06,.32,abs(h-.67)))*(1.-smoothstep(16.,38.,reach));
  env=mix(env,.49*light,rail);
  // A low-cost, eye-dependent silhouette near the mirror. This avoids an
  // additional render pass for every visible mirror on a bend.
  vec3 eye=carSpace(vP);
  vec3 aim=vec3(dot(ray,uSide),dot(ray,cross(uSide,uDir)),dot(ray,uDir));
  vec3 off=(eye-vec3(0.,.596,0.))/vec3(.97,.61,2.17);
  vec3 axis=normalize(aim/vec3(.97,.61,2.17));
  float t=-dot(axis,off);
  float radius=length(off+axis*max(0.,t));
  float body=(1.-smoothstep(.85,1.15,radius))*(1.-smoothstep(14.,29.,length(vP-uCar)));
  vec3 coat=uSky*mix(vec3(.044,.08,.12),vec3(.63),smoothstep(-.74,.02,-(off+t*axis).y));
  env=mix(env,coat,body);
  if(uNight>.5 && eye.z>2. && eye.z<30.){
    // Small elliptical headlight highlights follow both yaw and position.
    vec3 delta=eye+aim*((2.05-eye.z)/min(-.04,aim.z));
    vec2 lens=vec2(abs(delta.x)-.65,delta.y-.61)/(vec2(.20,.115)+.009*eye.z);
    float flare=3.2*exp(-dot(lens,lens))+.14*exp(-.15*dot(lens,lens));
    env+=vec3(1.,.918,.783)*flare*(1.-smoothstep(13.,30.,eye.z));
  }
  return env;
}

// A wet pane carries small pinned beads and a few larger moving ones.
// The two populations have separate scales, orientations and coverage.
vec4 droplets(vec2 p,float moving){
  float pixel=max(fwidth(p.x),fwidth(p.y));
  float visible=1.-smoothstep(.16,.43,pixel);
  if(visible<=0.)return vec4(0.);
  float column=hash21(vec2(floor(p.x),35.79));
  float slide=moving*uRain*smoothstep(.76,.99,column);
  float age=.62*uClock+17.*column;
  p.y+=slide*(age+.11*sin(4.*age));
  vec2 id=floor(p);
  float seed=hash21(id+vec2(43.17,-38.66));
  float wet=hash21(id.yx*vec2(.83,1.75)+vec2(8.21,54.03));
  vec2 jitter=vec2(hash21(id+vec2(-21.5,7.21)),hash21(id.yx+vec2(68.16,-3.02)));
  vec2 d=fract(p)-.5+.65*(jitter-.5);
  float size=.048+.092*seed*seed;
  vec2 h=d*vec2(1.05,1.-.23*slide)/size;
  float edge=length(h);
  float feather=clamp(pixel*.63/size,.16,.87);
  float bead=1.-smoothstep(1.-feather,1.+feather,edge);
  float trail=slide*(1.-smoothstep(.012,.051,abs(d.x)))*smoothstep(.01,.087,d.y)
    *(1.-smoothstep(.101,.17,d.y));
  float weight=visible*uWet*smoothstep(.54,.87,wet+.078*uRain-.148*smoothstep(.17,.39,vUv.y));
  vec2 sparkle=h-vec2(-.32,.39);
  float glint=exp(-6.6*dot(sparkle,sparkle));
  float rim=smoothstep(.46,1.04,edge);
  return weight*vec4(h*bead*.022,bead*(.12+.92*glint+.4*rim*sat(h.y))+.08*trail,
                     .31*bead*rim+.09*trail);
}

vec3 lookingGlass(vec3 V,vec3 n,float shade){
  vec3 ray=reflect(-V,n);
  vec3 env=vec3(0.);
  float amount=0.;
  vec4 water=vec4(0.);
  if(uDomeMount.w>0.&&distance(vOrigin,uDomeMount.xyz)<.05){
    // Transform directions, not points. Camera translation is already
    // accounted for by the capture position at the mirror's virtual pupil.
    vec4 clip=uDomeProject*vec4(ray,0.);
    vec2 q=clip.xy/max(.01,clip.w);
    float edge=max(abs(q.x),abs(q.y));
    amount=uDomeMount.w*step(.01,clip.w)*(1.-smoothstep(.914,.988,edge));
    if(uWet>.001){
      vec2 warp=vec2(noise2(vUv*9.7),noise2(vUv*11.1-7.3));
      water=droplets(vUv*vec2(34.,29.)+.69*warp,1.);
      water+=.48*droplets(mat2(.79,.61,-.61,.79)*vUv*62.+warp,0.);
      q-=water.xy;
    }
    env=texture2D(uDomeImage,clamp(q*.5+.5,.002,.998)).rgb;
  }
  if(amount<.999)env=mix(distantGlass(ray,shade),env,amount);
  float rim=pow(1.-sat(dot(n,V)),3.);
  float seal=smoothstep(.378,.418,length(vUv));
  vec3 coat=env*vec3(.861,.918,.947)*(1.-.14*seal-water.w*amount);
  return coat+uSky*(.018+.174*rim+.35*water.z*amount)+vec3(.0013);
}

void main(){
  vec3 V=normalize(cameraPosition-vP);
  vec3 n=normalize(vN);
  n=dot(n,V)<0.?-n:n;
  vec3 base=vC;
  float kind=floor(vType+.5);
  float dist=length(cameraPosition-vP);
  float wear=1.-smoothstep(38.,97.,dist);
  float metal=0.,retro=0.,shine=.019,hardness=32.;
  float shade=sunVisibility(vP,n);
  float facing=max(.0,dot(n,uSun));
  float grime=1.,film=0.;
  if (dist<97.) {
    vec2 mark=vec2(vP.x*.861+vP.z*1.57,vP.y+.17*vP.z);
    float coarse=noise2(mark*vec2(10.1,1.77));
    float rain=noise2(mark*vec2(77.4,4.1));
    float fleck=noise2(mark*424.);
    float mottling=smoothstep(.61,.86,.28*coarse+.34*rain+.38*fleck);
    grime=mix(1.,.773+.15*coarse+.12*rain+.138*fleck,wear);
    // Runoff leaves narrow streaks down painted metal. The underside of a
    // bracket stays sheltered and rougher than the top of a lamp or sign.
    film=uWet*wear*smoothstep(-.89,-.05,n.y)*(.54+.37*rain+.09*coarse);
    if(kind==2. || kind==4. || kind==9.){
      vec3 oxide=vec3(.114,.042,.013);
      base=mix(base,oxide,mottling*wear*.62);
    }
    if(kind==3.){
      float dark=smoothstep(.76,.96,fleck)*.36;
      grime*=(.74+.27*coarse+.19*rain-dark)*(1.-.38*film);
    }
  }
  if(kind==1.){
    base=texture2D(uSigns,vUv).rgb*.8;
    retro=.73*pow(max(0.,dot(n,V)),4.);
    shine=.036; hardness=81.;
  }else if(kind==2.){
    metal=.64; shine=.237; hardness=49.;
  }else if(kind==4.){
    metal=.24; shine=.263; hardness=99.;
  }else if(kind==7.){
    shine=.259; hardness=91.;
  }else if(kind==8.)grime*=.83;
  bool sealed=kind==1.||kind==2.||kind==4.||kind==7.||kind==9.;
  if(sealed){
    grime*=1.-.13*film;
    shine+=.34*film;
    hardness=mix(hardness,159.,film);
  }
  float foot=mix(.45,1.,smoothstep(-.02,.68,vAltitude));
  vec3 sky=skyLight(n);
  float facingEye=pow(1.-sat(dot(n,V)),4.);
  vec3 rgb=base*grime*(sky*.86*foot+facing*uSunlight*shade+localLights(vP,n,retro));
  float spec=pow(sat(dot(normalize(V+uSun),n)),hardness);
  rgb+=uSky*(.12+.23*facingEye)*metal*smoothstep(-.41,.57,reflect(-V,n).y);
  if(sealed&&film>.001){
    vec3 R=reflect(-V,n);
    vec3 sheen=panorama(R);
    if(uNight>.5){
      for(int i=0;i<4;i++){
        vec3 source=uLamps[i]-vP;
        float d2=dot(source,source);
        float gloss=pow(sat(dot(R,source*inversesqrt(max(.001,d2)))),112.);
        sheen+=vec3(1.,.52,.23)*gloss*(36./(d2+5.));
      }
    }
    rgb+=film*(.046+.58*facingEye)*sheen*(kind==1.?.66:1.);
  }
  if(kind==5.)rgb=lookingGlass(V,n,shade)*(.90+.1*grime);
  if(kind==6.)rgb+=vec3(11.6,5.87,2.27)*uNight;
  rgb+=uSunlight*shade*facing*spec*shine;
  gl_FragColor=vec4(atmos(rgb,vP),1.);
}`

export function finishMaterial(rig: LightRig, atlas: Texture, mirrors:RoadMirrors){
  const mat=rig.world(painted,{uSigns:atlas,uGlade:rig.scene.environment??atlas},posts)
  Object.assign(mat.uniforms,mirrors.uniforms)
  mat.uniforms.uHasGlade={value:rig.scene.environment?1:0}
  // The HDR and this file may finish loading in either order on first entry.
  mat.onBeforeRender=(_renderer,_scene,view)=>{
    mirrors.bind(view)
    if(!mat.uniforms.uHasGlade.value && rig.scene.environment){
      mat.uniforms.uGlade.value=rig.scene.environment
      mat.uniforms.uHasGlade.value=1
    }
  }
  return mat
}

export function lampGlow(rig: LightRig){
  return new ShaderMaterial({
    uniforms:{night:rig.uniforms.uNight},
    depthWrite:false,transparent:true,blending:AdditiveBlending,
    vertexShader:/* glsl */ `
      varying vec2 vDisc;
      varying float power;
      uniform float night;
      void main(){
        vec4 p=viewMatrix*modelMatrix*instanceMatrix[3];
        power=night*smoothstep(.04,.88,normalize(cameraPosition-(modelMatrix*instanceMatrix[3]).xyz).y*-.94+.58)
          *(1.-smoothstep(87.,203.,length(p.xyz)));
        vDisc=uv*2.-1.;
        p.xy+=position.xy*2.48;
        p.z+=.193;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:/* glsl */ `
      varying vec2 vDisc;
      varying float power;
      void main(){
        float d2=dot(vDisc,vDisc);
        float ray=exp(-d2*4.9)*.157+exp(-d2*29.)*.278;
        gl_FragColor=vec4(1.,.47,.158,power*ray);
      }`,
  })
}

