import {projectors} from './lamps'

// Wind moves wisps through a shallow layer of saturated air below the
// main cloud deck. The frozen density volume is shared with the sky.
// Use full world positions so camera movement reveals actual parallax.
export const bankedMist=/* glsl */ `
  uniform highp sampler3D lowCloud;
  uniform float uClock;
  uniform vec4 galleryAir;
  uniform vec3 galleryShape;
  float mistDepth(vec3 eye,vec3 ray,float end,float rng) {
    if(end<3.)return 0.;
    int count=steps>=60?15:steps>=40?10:6;
    float width=(end-3.)/float(count);
    vec3 advect=vec3(1.14,.075,.39)*uClock;
    float mass=0.;
    for(int i=0;i<count;i++){
      float t=3.+(float(i)+.21+.58*rng)*width;
      vec3 p=eye+ray*t;
      vec3 q=p+advect;
      q.xz+=vec2(1.,.57)*(p.y*.51);
      vec4 cell=textureLod(lowCloud,q*vec3(.0128,.064,.0115),0.);
      float plume=smoothstep(.448,.682,dot(cell,vec4(.58,.26,.113,.047)));
      float height=p.y-uCar.y;
      float lower=1.-smoothstep(1.6,8.4,height);
      // The valley side of the gallery is open. Shelter its road surface
      // and retain mist seen beyond the columns and out of the far portal.
      vec2 delta=p.xz-galleryAir.xy;
      float along=dot(delta,galleryAir.zw);
      float across=dot(delta,vec2(-galleryAir.w,galleryAir.z));
      float cover=1.-smoothstep(galleryShape.z-3.8,galleryShape.z+.4,abs(along));
      cover*=1.-smoothstep(3.9,5.8,abs(across));
      cover*=1.-smoothstep(4.4,6.7,abs(p.y-galleryShape.x-along*galleryShape.y));
      mass+=plume*lower*(1.-.9*cover)*(1.-smoothstep(31.,65.,t));
    }
    return 1.-exp(-mass*width*(.019*uFog));
  }
`

/** Scattering between the lens and the first visible surface. The movable
 * headlight volume shares the reflectors' cutoff and shadow frustum. Static
 * street lamps use an analytic integral so even narrow pools remain stable
 * on a passing car. All terms are in linear light, before film exposure. */
export const airlight=/* glsl */ `
  ${projectors}
  uniform vec3 uCar,uSide,uDir,uLamps[4];
  uniform float uBrake;

  float lanterns(vec3 eye,vec3 ray,float end){
    float glow=0.;
    for(int i=0;i<4;i++){
      vec3 v=uLamps[i]-eye;
      float axis=dot(v,ray);
      vec3 d=v-ray*clamp(axis,0.,end);
      float rr=dot(d,d);
      if(rr>=169.)continue;
      float h=sqrt(max(.0,dot(v,v)-axis*axis)+.59);
      float area=(atan((end-axis)/h)+atan(axis/h))/h;
      float below=smoothstep(-.69,.44,d.y*inversesqrt(.1+rr));
      glow+=area*below*(1.-smoothstep(18.,169.,rr));
    }
    return glow;
  }
  vec3 headlightAir(vec3 eye,vec3 ray,float distanceZ,float rand,int count){
    vec3 up=cross(uSide,uDir);
    float humidity=.21+uRain*.81+uFog*1.89+uWet*.16;
    vec3 offset=eye-uCar;
    vec3 base=vec3(dot(offset,uSide),dot(offset,up),dot(offset,uDir));
    vec3 dir=vec3(dot(ray,uSide),dot(ray,up),dot(ray,uDir));
    float lit=0.,red=0.;
    float stride=distanceZ/float(count);
    // Single shadow comparison per sample. The lens combines adjacent
    // rays with a depth-aware kernel to hide the low-resolution noise.
    vec4 beamOrigin=uBeamMatrix*vec4(eye,1.);
    vec4 beamLine=uBeamMatrix*vec4(ray,0.);
    for(int j=0;j<count;j++){
      float t=(float(j)+rand)*stride;
      vec3 q=base+dir*t;
      float lum=headlights(q,uLampPose);
      if(lum>.005&&uBeamEnabled>.5){
        vec4 clip=beamOrigin+beamLine*t;
        vec3 uv=clip.xyz/max(.01,clip.w);
        if(clip.w>.18&&max(abs(uv.x-.5),abs(uv.y-.5))<.5)
          lum*=textureLod(uBeamShadow,uv-vec3(0.,0.,.00007),0.);
      }
      if(uRivalStrength>.01){
        vec3 other=opponentSpace(eye+ray*t);
        lum+=headlights(other,uRivalLampPose)*uRivalStrength*(1.-smoothstep(9.,32.,other.z))*.7;
        red+=rearLamp(other,uRivalBrake).r*uRivalStrength;
      }
      red+=rearLamp(q,uBrake).r;
      lit+=min(6.,lum)/(1.+.013*t);
    }
    // Forward scatter when looking back into the lamps from trackside.
    float phase=.83+.61*pow(max(0.,-dir.z),5.);
    vec3 light=vec3(1.,.945,.814)*(.00115*lit*phase);
    light+=vec3(1.,.045,.012)*(.00163*red)*max(uNight,max(.54*uRain,.47*uFog));
    light*=stride;
    if(uNight>.5)light+=vec3(1.,.54,.245)*(.045*lanterns(eye,ray,distanceZ));
    return light*humidity;
  }
`
