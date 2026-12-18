import {Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset} from '../assets'
import {pointAt, type Course} from '../sim/course'
import {asVec} from './geometry'
import type {LightRig, Surfaces} from './light'

const entrance=2058
const length=48
const vertex=/* glsl */`
  attribute float clearance;
  varying vec3 vP, vN, vC, vBay;
  varying vec2 vUv, vPour;
  void main(){
    vUv=uv;
    vC=color.rgb;
    vBay=vec3(position.x,clearance,-position.z);
    vPour=abs(normal.y)>.8?vBay.xz:vec2(abs(normal.x)>.7?vBay.z:vBay.x,clearance);
    vN=normalize(mat3(modelMatrix)*normal);
    vec4 p=modelMatrix*vec4(position,1.);
    vP=p.xyz;
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`
const finishes=['Formwork','Hardware','Growth','Identification','Sodium']
const fragment=/* glsl */`
  varying vec3 vBay;
  varying vec2 vPour;
  uniform sampler2D pigment, aggregate, soil, formwork;
  uniform float finish;
  void main(){
    vec3 n=normalize(vN), V=normalize(cameraPosition-vP);
    if(dot(n,V)<0.)n=-n;
    float x=vBay.x,h=vBay.y,s=vBay.z;
    float distanceInside=min(s,48.-s);
    float enclosure=smoothstep(.03,5.7,distanceInside)*
        (1.-smoothstep(5.83,6.41,h))*smoothstep(-5.62,-3.97,x);
    float sideLight=1.-smoothstep(-4.77,4.94,x);
    vec3 c=vC;
    float reflection=.021,retro=0.;
    if(finish<.5){
      // Break up the repetition of form marks with long mineral stains.
      vec3 panel=texture2D(pigment,vUv).rgb;
      vec2 across=vPour;
      vec2 uv=across*.534;
      mat3 basis=basisAt(n,vP,uv);
      vec2 st=parallaxUV(formwork,uv,V*basis,.0039,length(cameraPosition-vP));
      vec3 specks=textureGrad(aggregate,st,dFdx(uv),dFdy(uv)).rgb;
      n=relieve(basis,textureGrad(formwork,st,dFdx(uv),dFdy(uv)).rg,.47);
      float dust=noise2(across*vec2(2.411,.623));
      float wash=noise2(across*vec2(7.13,.31)+.778)*.535+
          noise2(across*vec2(2.01,.13))*.465;
      float damp=(1.-smoothstep(.09,.95,h))+.46*smoothstep(5.58,6.9,h);
      float runoff=smoothstep(.55,.98,wash)*.58*damp;
      c*=panel*clamp(vec3(.63)+specks*.91+dust*.19,.61,1.37);
      c*=1.-damp*.18;
      c=mix(c,vec3(.047,.055,.025),clamp(runoff,0.,1.));
      float streak=smoothstep(.76,.914,wash+.089*dust);
      c*=mix(vec3(1.),vec3(.83,.58,.39),streak*.73);
      reflection+=runoff*.034;
    }else if(finish<1.5){
      float corrosion=texture2D(aggregate,vUv*vec2(2.,.6)).r;
      c*=mix(vec3(.57,.39,.29),vec3(1.),smoothstep(.023,.18,corrosion));
      reflection=.122;
      retro=step(.68,vC.r)*(1.-step(.3,vC.b))*2.;
    }else if(finish<2.5){
      reflection=.017;
      if(h>6.77&&abs(n.y)>.92){
        c=mix(c,texture2D(soil,vP.xz*.38).rgb,.67);
      }
      c*=.88+.27*noise2(vP.xz*8.);
    }else if(finish<3.5){
      c*=texture2D(pigment,vUv).rgb;
      reflection=.056;
      retro=smoothstep(.29,.64,c.r)*.83;
    }else{
      gl_FragColor=vec4(atmos(vec3(4.6,1.59,.29),vP),1.);
      return;
    }
    float sky=mix(.96,.21+.23*sideLight,enclosure);
    float sun=sunVisibility(vP,n);
    vec3 surface=c*(skyLight(n)*sky+uSunlight*sun*max(0.,dot(n,uSun))
                      +localLights(vP,n,retro)*(1.-.22*uNight));
    vec3 halfVector=normalize(V+uSun);
    surface+=sun*uSunlight*pow(max(0.,dot(n,halfVector)),47.)*reflection;
    // The sodium tubes stay energized in daylight. Simulate light that
    // bounces back into the ceiling from the old reflector housings.
    vec3 d=vec3(-.51-x,4.82-h,4.-mod(s,8.));
    float nearTube=1./(1.+dot(d,d)*1.8);
    surface+=c*vec3(1.,.352,.086)*nearTube*(1.15+.41*max(0.,n.y));
    gl_FragColor=vec4(atmos(surface,vP),1.);
  }
`

/** The tangent is straight in plan. Bend the unrolled Blender mesh only in
 * elevation, keeping the precast columns upright and the toe on the shoulder. */
export async function buildGallery(rig:LightRig,course:Course,t:Surfaces):Promise<(eye:Vector3)=>void> {
  const {scene}=await new GLTFLoader().loadAsync(asset('models/gallery.glb'))
  const start=course.sample(entrance)
  scene.position.set(start.x,start.y,start.z)
  scene.rotation.y=-start.heading
  scene.name='Kirimine rockfall gallery'
  scene.traverse(child=>{
    if(!(child instanceof Mesh))return
    const original=child.material as MeshStandardMaterial
    const finish=finishes.indexOf(original.name.slice('Gallery '.length))
    if(finish<0)throw Error('Unexpected gallery finish '+original.name)
    const geometry=child.geometry
    const pos=geometry.getAttribute('position')
    const normal=geometry.getAttribute('normal')
    const height=new Float32Array(pos.count)
    const n=new Vector3()
    for(let i=0;i<pos.count;i++){
      const station=course.sample(entrance-pos.getZ(i))
      const d=pos.getX(i)
      height[i]=pos.getY(i)
      pos.setY(i,height[i]+station.y-start.y+station.bank*d)
      // Inverse transpose of the grade and crossfall shear.
      n.fromBufferAttribute(normal,i)
      n.x-=station.bank*n.y
      n.z+=station.grade*n.y
      n.normalize()
      normal.setXYZ(i,n.x,n.y,n.z)
    }
    geometry.setAttribute('clearance',new Float32BufferAttribute(height,1))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    if(original.map)original.map.anisotropy=6
    child.material=rig.world(fragment,{pigment:original.map??t.concrete,aggregate:t.concrete,soil:t.verge,formwork:t.cast},vertex)
    child.material.uniforms.finish={value:finish}
    child.layers.enable(1)
    original.dispose()
  })
  for(let i=0;i<6;i++){
    rig.lamps.push(asVec(pointAt(course.sample(entrance+4+i*8),-.51,4.8)))
  }
  rig.scene.add(scene)
  const center=asVec(pointAt(course.sample(entrance+length*.5),0,2.7))
  return eye=>{scene.visible=eye.distanceToSquared(center)<320*320}
}
