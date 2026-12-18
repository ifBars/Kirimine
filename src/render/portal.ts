import {Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, type Texture, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset} from '../assets'
import {clamp, mix, pointAt, random, smooth, type Course} from '../sim/course'
import {asVec, Batch, vec} from './geometry'
import type {LightRig, Surfaces} from './light'
import {leavesMaterial, Sprays} from './trees'

/** Height above the road frame. Depth is positive into the mountain, from
 * the mouth at course.length + 42. Both the rock cap and trees use this. */
export function portalHeight(d:number,depth:number) {
  const a=Math.abs(d)
  const roughness=Math.sin(d*.46+depth*.22)+Math.sin(d*.88-depth*.73)*.53+
    .23*Math.sin(.946*d+depth*1.83)+.13*Math.sin(d*2.443+depth*.929)
  const slope=smooth(1,21,depth)
  const toe=9.02-2.28*smooth(5.83,8.14,a)+Math.min(0,depth)*.536
  // Broad forested ridge with an off-centre summit. Restrict the smaller
  // facets to the exposed rock nearer the entrance, below the skyline.
  const ridge=1.23*Math.cos(.148*(d+4.7))-.074*d+.32*Math.sin(depth*.21-d*.18)
  const crest=toe+slope*(10.3+ridge)+smooth(9,38,depth)*3.24
  const ledge=(.072+.83*smooth(.8,6.8,depth)*(1.-smooth(7,16,depth)))*roughness
  const roll=smooth(6.91,14.9,a)*(2.11+6.43*slope)
  return crest+ledge-roll-smooth(43,47,depth)*3.1
}


const vertex=/* glsl */`
  attribute float level;
  varying vec3 vP,vN,vC,vBore;
  varying vec2 vUv;
  void main(){
    vUv=uv;
    vC=color.rgb;
    vBore=vec3(position.x,level,-position.z);
    vP=(modelMatrix*vec4(position,1.)).xyz;
    vN=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`
const finishes=['Masonry','Lining','Hardware','Bronze','Asphalt','Halogen','Terminus']
const finishShader=/* glsl */`
  varying vec3 vBore;
  uniform sampler2D baseMap, weather;
  uniform float finish;
  void main(){
    vec3 n=normalize(vN);
    vec3 V=normalize(cameraPosition-vP);
    if(dot(n,V)<0.)n=-n;
    float q=vBore.z,x=abs(vBore.x),h=vBore.y;
    float inside=smoothstep(.0,6.44,q);
    float sunMask=1.-smoothstep(.03,2.9,q);
    float travel=1.-smoothstep(7.,44.7,q);
    float lamp=1.92+5.174*round((q-1.92)/5.174);
    vec3 delta=vec3(3.1-x,5.89-h,lamp-q);
    vec3 warm=vec3(1.,.418,.114)*travel;
    // The deep baffle is dark, but light from the outdoor air in front
    // of the portal still reaches the eye. Only the segment inside the
    // bore has reduced extinction. Preserve the common path across the rim.
    float metres=max(.01,distance(cameraPosition,vP));
    vec3 airPoint=vP+V*min(metres,.87*max(0.,q));
    vec3 darkness=vec3(.0012,.0014,.0016);
    if(finish>5.5){
      gl_FragColor=vec4(atmos(darkness,airPoint),1.);
      return;
    }
    if(finish>4.5){
      // The narrow entrance lamps and the two rows of luminaires have
      // separate brightness levels to keep the inscription legible.
      vec3 e=q<0.?vec3(.68,.53,.32):vec3(5.83,2.48,.53);
      gl_FragColor=vec4(atmos(mix(darkness,e,travel),airPoint),1.);
      return;
    }
    vec3 c=vC;
    float spec=.012,retro=0.;
    if(finish<1.5){
      vec3 block=texture2D(baseMap,vUv).rgb;
      vec2 u=vec2(abs(n.z)>.65?vBore.x:q,h);
      float streak=.36*noise2(u*vec2(22.41,.354))+.64*noise2(u*vec2(5.172,.41));
      float moss=smoothstep(.31,.91,noise2(u*.36)+.33*streak);
      float darken=smoothstep(.64,.865,streak);
      vec3 aggregate=texture2D(weather,vUv*2.417).rgb;
      c*=block*clamp(vec3(.717)+aggregate*1.256,.64,1.24);
      c*=mix(vec3(1.),vec3(.46,.317,.24),.72*darken);
      c*=mix(vec3(1.),vec3(.4,.53,.27),moss*(.41+.49*smoothstep(5.94,7.89,x)));
      if(q<.02&&h>7.5&&x<2.65)c*=1.-.4*smoothstep(8.87,9.17,h);
    }else if(finish<2.5){
      spec=.116;
      retro=step(.56,c.r)*1.79;
    }else if(finish<3.5){
      c*=texture2D(baseMap,vUv).rgb;
      spec=.067;
      retro=.57;
    }else{
      float line=smoothstep(.16,.42,c.r);
      vec3 pavement=texture2D(baseMap,vBore.xz*.24).rgb;
      c*=mix(vec3(.64)+pavement*2.44,vec3(.82)+pavement*.65,line);
      retro=1.23*line;
    }
    float front=sunMask*sunVisibility(vP,n);
    vec3 bounce=skyLight(n)*mix(.83,.066,inside);
    vec3 direct=max(0.,dot(n,uSun))*front*uSunlight;
    vec3 light=localLights(vP,n,retro)*(.85-.49*inside);
    vec3 color=c*(bounce+direct+light);
    color+=spec*front*uSunlight*pow(max(.0,dot(normalize(V+uSun),n)),45.);
    if(q<0.&&h>6.6&&h<8.83&&x<4.3){
      // The two projecting lamps wash the raised letters from above.
      float drop=8.83-h;
      float cone=smoothstep(.0,.20,drop)*exp(-sq((x-2.18+.69*drop)/(.51+drop)));
      color+=c*vec3(.134,.096,.058)*cone*exp(-1.17*drop);
    }else if(q>0.){
      float dist=dot(delta,delta);
      // Warm wall pools, falling off well before the optical baffle.
      color+=warm*c*(.032+3.17/(1.+dist*.73))*(.36+.64*inside);
      if(finish>3.5){
        float track=exp(-.481*sq(x-2.5));
        color+=warm*(track*.031+.002)*(.66+.34*cos(1.21*(q-1.92)))*inside;
      }
    }
    gl_FragColor=vec4(atmos(mix(darkness,color,travel),airPoint),1.);
  }
`

const soil=/* glsl */`
  uniform sampler2D rock, litter, moss;
  void main(){
    vec3 n=normalize(vN);
    if(dot(n,cameraPosition-vP)<0.)n=-n;
    vec3 blend=pow(abs(n),vec3(4.));
    blend/=max(.001,blend.x+blend.y+blend.z);
    vec3 face=texture2D(rock,vP.zy*.197).rgb*blend.x+
        texture2D(rock,vP.xz*.197).rgb*blend.y+texture2D(rock,vP.xy*.197).rgb*blend.z;
    vec3 cover=texture2D(litter,vP.xz*.345).rgb;
    vec3 green=texture2D(moss,vP.xz*.215).rgb;
    float damp=noise2(vP.xz*.26)*.7+noise2(vP.xz*1.41)*.3;
    vec3 earth=mix(cover*.73,green*.87,damp);
    earth=mix(earth,vec3(.092,.128,.028)*(.48+cover.r*3.1),smoothstep(.45,.8,damp));
    vec3 c=mix(face*.62,earth,smoothstep(.45,.88,n.y+damp*.19-.1));
    gl_FragColor=vec4(lit(c*vC,vP,n,.81,0.),1.);
  }
`



/** Build the actual slopes over the bore independently from the course
 * heightfield. That leaves both the roadway and the top of the hill intact. */
function mountain(root:Group,rig:LightRig,course:Course,t:Surfaces,start:number) {
  const patch=new Batch(), sprigs=new Sprays(), rnd=random(6912)
  const at=(x:number,q:number,h=portalHeight(x,q))=>asVec(pointAt(course.sample(start+q),x,h))
  const front=(x:number)=>clamp((8.22-Math.abs(x))/.313,-10.54,1.18)
  const roof=(x:number,v:number)=>at(x,mix(front(x),46.85,v))
  const across=60,deep=68
  for(let i=0;i<=across;i++){
    const x=(i/across-.5)*30
    const top=roof(x,0)
    const bottom=at(x,front(x),Math.abs(x)<6.3?8.24:Math.abs(x)<8.08?5.81:-8)
    const k=patch.point(bottom,x,-1)
    patch.point(top,x,0)
    if(i)patch.quad(k-2,k,k+1,k-1)
  }
  patch.grid(across,deep,(u,v)=>roof((u-.5)*30,v))
  for(const sign of [-1,1]){
    patch.grid(deep,7,(u,v)=>{
      const x=sign*15,q=mix(front(x),46.85,u)
      const edge=roof(x,u)
      const h=portalHeight(x,q)
      const depth=sign>0?-39:-16
      const foot=at(sign*(15+.26*Math.sin(q*.69)*v),q,depth)
      const p=edge.lerp(foot,v)
      p.y+=Math.sin(v*Math.PI)*Math.sin(h*.23+q*1.2)
      return p
    },sign<0)
  }
  patch.grid(across,1,(u,v)=>{
    const x=(u-.5)*30
    return roof(x,1).lerp(at(x,46.85,-34),v)
  })
  // Large irregular rocks break up the profile of the toe on the steepest
  // sections and continue the same outcrop along either side of the coping.
  for(let i=0;i<72;i++){
    const x=(i%2===0?1:-1)*(1.12+rnd()*12.7)
    const q=Math.max(front(x)+1.62,1.68+rnd()*33)
    const r=.72+rnd()*1.54
    const center=at(x,q)
    center.y-=r*(.53+.47*smooth(8.,15.,q))
    const seed=rnd()*12
    patch.grid(8,5,(u,v)=>{
      const a=Math.PI*2*u, b=(v-.5)*2.91
      const f=r*(.935+.11*Math.sin(a*3.0+seed)+.06*Math.cos(b*7.11+seed))
      return vec(center.x+f*Math.cos(a)*Math.cos(b),
           center.y+f*(.83+.24*Math.sin(seed))*Math.sin(b),
           center.z+.84*f*Math.sin(a)*Math.cos(b))
    },true)
  }
  const surface=rig.world(soil,{rock:t.rock,litter:t.litter,moss:t.verge})
  const ridge=patch.add(root,surface,1)
  ridge.name='Rock and soil above the bore'
  const atlas=rig.mask.uniforms.atlas.value as Texture|null
  if(!atlas)return
  function spray(base:Vector3,size:number,count:number,green:Color,ivy=false){
    for(let j=0;j<count;j++){
      const a=j*2.39996+rnd()*.45
      const tile=ivy?12+Math.floor(rnd()*2):rnd()<.18?8+Math.floor(rnd()*2):rnd()<.65?10:14
      const n=vec(Math.sin(a),.4+rnd()*.6,Math.cos(a)).normalize()
      const extent=size*(.83+rnd()*.72)
      const dir=ivy?vec(.32*Math.sin(a),-extent,.12+Math.cos(a)*.08):
        vec(Math.sin(a)*extent*.84,extent*(.55+rnd()*.52),Math.cos(a)*extent*.84)
      const width=ivy?vec(extent*.61,.08*Math.sin(a),0):
        vec(Math.cos(a)*extent,(rnd()-.5)*extent*.45,-Math.sin(a)*extent)
      sprigs.spray(tile,base,dir,width,n,green,ivy?.09:extent*.14)
    }
  }
  for(let i=0;i<370;i++){
    const x=rnd()*28-14
    const q=front(x)+rnd()**1.85*39
    const where=at(x,q)
    where.y-=.075
    const hue=i%9===0?0x974522:i%6===0?0x828b31:0x607534
    spray(where,.38+(.52+.5*smooth(1,10,q))*rnd(),5,new Color(hue))
  }
  for(const side of [-1,1]){
    for(let i=0;i<22;i++){
      const x=(3.13+rnd()*4.88)*side
      const p=at(x,-.49,9.32)
      spray(p,.39+rnd()*.86,3,new Color(i%3===1?0x819242:0x52652f),true)
    }
    for(let i=0;i<33;i++){
      const q=-.78-rnd()*9.52
      const x=(6.02-.231*q+rnd()*.86)*side
      const p=at(x,q,-.061)
      spray(p,.41+rnd()*.49,5,new Color(i%4===1?0x8c8927:0x65743c))
    }
  }
  const plants=sprigs.add(root,leavesMaterial(rig,atlas),2)
  plants.name='Tunnel ferns and vines'
}

export async function buildPortal(rig:LightRig,course:Course,t:Surfaces):Promise<(eye:Vector3)=>void> {
  const {scene}=await new GLTFLoader().loadAsync(asset('models/portal.glb'))
  const s0=course.length+42, origin=course.sample(s0)
  const area=new Group()
  area.name='Yamaba • tunnel approach'
  scene.position.set(origin.x,origin.y,origin.z)
  scene.rotation.y=-origin.heading
  scene.traverse(ob=>{
    if(!(ob instanceof Mesh))return
    const src=ob.material as MeshStandardMaterial
    const index=finishes.indexOf(src.name.slice('Tunnel '.length))
    if(index<0)throw new Error('Unexpected tunnel surface '+src.name)
    const geometry=ob.geometry
    const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal')
    const level=new Float32Array(position.count)
    const n=new Vector3()
    for(let i=0;i<position.count;i++){
      const p=course.sample(s0-position.getZ(i))
      level[i]=position.getY(i)
      position.setY(i,level[i]+p.y-origin.y+p.bank*position.getX(i))
      n.fromBufferAttribute(normal,i)
      n.x-=p.bank*n.y
      n.z+=p.grade*n.y
      n.normalize()
      normal.setXYZ(i,n.x,n.y,n.z)
    }
    geometry.setAttribute('level',new Float32BufferAttribute(level,1))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    if(src.map)src.map.anisotropy=6
    ob.material=rig.world(finishShader,{baseMap:src.map??t.road,weather:t.concrete},vertex)
    ob.material.uniforms.finish={value:index}
    if(index!==4)ob.layers.enable(1)
    src.dispose()
  })
  area.add(scene)
  mountain(area,rig,course,t,s0)
  rig.scene.add(area)
  const center=asVec(pointAt(course.sample(s0+9),0,5))
  return eye=>{area.visible=eye.distanceToSquared(center)<365*365}
}

