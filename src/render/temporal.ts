/**
 * Accumulate subpixel samples in linear HDR. History lookup follows both
 * camera motion and the moving rigid car. The road under the car stays in
 * world space. A variance box in compressed YCoCg keeps fine branches,
 * wheel spokes and moving lamps from leaving long trails behind them.
 */
export const resolveTemporal=/* glsl */ `
  varying vec2 tex;
  uniform sampler2D screenImage,zBuffer,previousColor;
  uniform mat4 invVP, previousVP,carHistory;
  uniform vec3 uSide,uCar,uDir;
  uniform vec2 pixel,jitterDelta;
  uniform float initialized,retain;
  vec3 work(vec3 rgb){
    vec3 c=max(rgb,vec3(0.));
    float y=dot(c,vec3(.25,.5,.25));
    return vec3(y,c.r-c.b,c.g-(c.r+c.b)*.5)/(1.+y);
  }
  vec3 linearize(vec3 v) {
    vec3 rgb=vec3(v.x-.5*v.z+.5*v.y,v.x+.5*v.z,v.x-.5*v.z-.5*v.y);
    return max(vec3(0.),rgb/max(.006,1.-v.x));
  }
  // Five-tap reconstruction preserves thin lines under fractional camera
  // motion, without repeatedly feeding a bilinear blur back into the image.
  vec4 reconstruct(vec2 uv){
    vec2 xy=uv/pixel;
    vec2 center=floor(xy-.5)+.5;
    vec2 f=xy-center;
    vec2 w0=-.5*f*(1.-f)*(1.-f);
    vec2 w3=-.5*f*f*(1.-f);
    vec2 w2=f*(.5+f*(2.-1.5*f));
    vec2 w=1.-w0-w3;
    vec2 q=(center+w2/w)*pixel;
    vec2 a=(center-1.)*pixel,b=(center+2.)*pixel;
    vec4 colour=textureLod(previousColor,q,0.)*w.x*w.y;
    colour+=w.y*(w0.x*textureLod(previousColor,vec2(a.x,q.y),0.)+
                w3.x*textureLod(previousColor,vec2(b.x,q.y),0.));
    colour+=w.x*(w0.y*textureLod(previousColor,vec2(q.x,a.y),0.)+
                w3.y*textureLod(previousColor,vec2(q.x,b.y),0.));
    return max(vec4(0.),colour/(w.x+w.y-w.x*w.y));
  }
  void main(){
    float z=texture2D(zBuffer,tex).x;
    vec3 rgb=texture2D(screenImage,tex).rgb;
    vec4 h=invVP*vec4(tex*2.-1.,z*2.-1.,1.);
    float zEye=1./max(1.e-6,h.w);
    vec3 pos=h.xyz*zEye;
    float zTag=1./(1.+.065*zEye);
    if(initialized<.5){gl_FragColor=vec4(rgb,zTag);return;}
    vec3 v=pos-uCar;
    vec3 local=vec3(dot(v,uSide),dot(v,cross(uSide,uDir)),dot(v,uDir));
    if(abs(local.x)<1.16&&abs(local.z)<2.31&&local.y>.029&&local.y<1.45){
       pos=(carHistory*vec4(pos,1.)).xyz;
    }
    vec4 clip=previousVP*vec4(pos,1.);
    vec2 prior=clip.xy/clip.w*.5+.5+jitterDelta*pixel;
    if(clip.w<=0.||any(greaterThan(abs(prior-.5),vec2(.4999)))){gl_FragColor=vec4(rgb,zTag);return;}
    vec4 history=reconstruct(prior);
    vec3 c=work(rgb);
    vec3 total=vec3(0.),square=vec3(0.),lo=c,hi=c;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec3 x=work(textureLod(screenImage,tex+pixel*vec2(i,j),0.).rgb);
      lo=min(lo,x);hi=max(hi,x);
      total+=x;square+=x*x;
    }
    vec3 mean=total/9.;
    vec3 dev=sqrt(max(vec3(0.),square/9.-mean*mean));
    vec3 limit=1.42*dev+vec3(.004,.009,.009);
    vec3 old=work(history.rgb);
    vec3 bound=clamp(old,min(c,max(lo,mean-limit)),max(c,min(hi,mean+limit)));
    float drift=length((prior-tex)/pixel);
    float edge=abs(history.a-1./(1.+max(0.,clip.w)*.065));
    float disoccluded=smoothstep(.019,.098,edge);
    float luma=abs(c.x-bound.x);
    float reactive=smoothstep(.073,.34,max(luma,.65*length(old-bound)));
    float moving=smoothstep(.8,18.,drift);
    float confidence=1.-.82*disoccluded-.19*moving-.56*reactive;
    float weight=retain*clamp(confidence,.028,1.);
    gl_FragColor=vec4(linearize(mix(c,bound,weight)),zTag);
  }`

function radicalInverse(n:number,b:number){
  let base=1,val=0
  while(n>0){base/=b;val+=(n%b)*base;n=Math.floor(n/b)}
  return val
}
export const jitter=Array.from({length:16},(_,i)=>[
  radicalInverse(i+1,2)-.5,radicalInverse(i+1,3)-.5,
])
for(const axis of [0,1]){
  const dc=jitter.reduce((v,j)=>v+j[axis],0)/jitter.length
  for(const j of jitter)j[axis]-=dc
}
