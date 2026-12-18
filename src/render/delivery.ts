import {
  Group, LOD, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Vector3,
  type WebGLCubeRenderTarget,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../assets'
import type { Ground } from './ground'
import type { LightRig } from './light'

// The compact mesh uses the same 2 m decode scale on all six batches.
// Keep the dust, drops and folds in the truck's own frame.
const detail = /* glsl */ `
  varying vec3 vTruck;
  uniform samplerCube uLocalA,uLocalB;
  uniform vec3 uSourceA,uSourceB;
  uniform float uLocalMix,uDeliveryKind,uDeliveryCapture;
  float truckHash(vec2 p) {
    vec3 q=fract(p.xyx*vec3(.1031,.1137,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float truckNoise(vec2 st) {
    vec2 f=fract(st),i=floor(st);
    f=f*f*(3.-2.*f);
    return mix(mix(truckHash(i),truckHash(i+vec2(1.,0.)),f.x),
               mix(truckHash(i+vec2(0.,1.)),truckHash(i+1.),f.x),f.y);
  }
`

const coating = /* glsl */ `
  bool enamel=uDeliveryKind==1.;
  bool pane=uDeliveryKind==2.;
  bool lens=uDeliveryKind==3.;
  vec3 truckPt=vTruck;
  vec2 grainUV=vec2(truckPt.x+.907*truckPt.z,truckPt.y+.071*truckPt.z);
  float footprint=max(length(dFdx(truckPt)),length(dFdy(truckPt)));
  float detail=1.-smoothstep(.007,.024,footprint);
  float wet=uWet;
  float lateral=abs(truckPt.x);
  bool optical=pane&&truckPt.z>1.50&&truckPt.y<.90;
  bool mirror=uDeliveryKind==4.&&truckPt.z>1.26&&truckPt.y>1.073&&lateral>.74;
  if(enamel&&detail>.001) {
    // Road spray and rubbed paint follow the wheel opening and the two
    // exposed folds of the side gates. Leave the clean crown untouched.
    float spray=1.-smoothstep(.215,.613,truckPt.y);
    float grunge=truckNoise(grainUV*vec2(7.,4.));
    float dots=truckNoise(grainUV*vec2(161.,234.));
    float grains=smoothstep(.70,.956,dots)*(1.-smoothstep(.0016,.0065,footprint));
    float drip=truckNoise(grainUV*vec2(213.,14.));
    float oxide=smoothstep(.54,.91,drip)*(.38+.62*grunge);
    float swage=1.-smoothstep(.004,.028,abs(truckPt.y-.664));
    float edge=swage*step(truckPt.z,.226)*smoothstep(.57,.647,lateral);
    float arch=length(truckPt.zy-vec2(truckPt.z>0.?.955:-.977,.257));
    float lip=(1.-smoothstep(.001,.017,abs(arch-.307)))*smoothstep(.631,.65,lateral);
    float rail=1.-smoothstep(.001,.054,abs(truckPt.y-.979));
    float latch=smoothstep(.65,.675,lateral)*step(truckPt.z,.221);
    float worn=lip+edge+latch*rail;
    float deposit=spray*(.084+.17*oxide+.58*grains)+worn*(oxide*.64+.34*grains);
    deposit+=latch*.38*oxide*(1.-smoothstep(.0,.26,abs(truckPt.y-.91)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.128,.073,.038),detail*min(.76,deposit));
    roughnessFactor+=detail*(deposit*.31+.027*grunge);
    wet*=.79+.21*grunge;
  }
  if(uDeliveryKind==6.&&detail>.001) {
    if(truckPt.y>.80&&truckPt.z<.154&&truckPt.z>-.891&&lateral<.613){
      // Sun-bleached duck canvas. The broad dye variation and fine warp
      // stay in the bed's frame, even when seen in the road mirror.
      vec2 canvas=truckPt.xz+vec2(.94,.81)*truckPt.y;
      float shade=truckNoise(canvas*15.)-.5;
      float fibre=truckNoise(canvas*201.)-.5;
      diffuseColor.rgb*=1.+detail*(.195*shade+.38*fibre);
      diffuseColor.r*=1.+.28*smoothstep(1.08,1.233,truckPt.y);
    }else if(truckPt.y<.53&&lateral>.54){
      vec2 wheel=truckPt.zy-vec2(truckPt.z>0.?.955:-.977,.257);
      float radius=length(wheel);
      float grit=truckNoise(grainUV*132.);
      float angle=atan(wheel.y,wheel.x+.00001);
      float ribs=cos(angle*101.)*smoothstep(.188,.207,radius)*(1.-smoothstep(.222,.232,radius));
      float tread=1.-smoothstep(.0018,.004,footprint);
      diffuseColor.rgb*=1.+detail*(.29*(grit-.5)+.16*ribs*tread);
      roughnessFactor-=.087*ribs*tread;
    }
  }
  if(lens&&abs(truckPt.z)>1.30) {
    float face=1.-smoothstep(.0034,.0085,footprint);
    float rib=sin(1050.*(truckPt.x+.29*truckPt.z))*cos(706.*truckPt.y);
    diffuseColor.rgb*=1.+.19*rib*face;
    roughnessFactor+=.038*face*rib;
  }
  if(uDeliveryKind>=5.)diffuseColor.rgb*=1.-.22*wet;
  roughnessFactor=mix(roughnessFactor,max(.108,roughnessFactor*.57),wet);
`

const gloss = /* glsl */ `
  float attention=(1.-smoothstep(14.,36.,distance(vLightWorld,uSourceB)))*(1.-uDeliveryCapture);
  float rim=pow(1.-clamp(dot(worldNormal,towardViewer),0.,1.),4.);
  if(pane)diffuseColor.a=optical?.295+.257*rim:.519+.284*rim+.075*wet;
  if(uDeliveryKind>=5.&&truckPt.y>.565&&truckPt.y<1.63&&
     truckPt.z>.332&&truckPt.z<1.389&&lateral<.627)outgoingLight*=.62;
  if(enamel&&!gl_FrontFacing&&truckPt.y>.628&&truckPt.y<1.754&&
     truckPt.z>.273&&truckPt.z<1.398&&lateral<.65)outgoingLight*=.46;
  if(attention>.001&&(uDeliveryKind<4.5||wet>.01)) {
    vec3 R=reflect(-towardViewer,worldNormal);
    if(optical) {
      vec2 bowl=(vec2(lateral,truckPt.y)-vec2(.434,.746))/vec2(.132,.073);
      vec3 horizontal=vec3(worldNormal.z,0.,-worldNormal.x)*sign(truckPt.x);
      float flute=cos(lateral*971.)*(1.-smoothstep(.001,.0034,footprint));
      R=normalize(R+.33*(horizontal*bowl.x+vec3(0.,bowl.y,0.))+.08*flute*horizontal);
    }
    if(pane&&wet*detail>.001){
      vec2 cell=mat2(.928,.371,-.371,.928)*grainUV*vec2(52.,46.);
      vec2 seed=floor(cell);
      vec2 offset=fract(cell)-.16-.68*vec2(truckHash(seed),truckHash(seed+7.3));
      float size=.05+.147*truckHash(seed+1.4);
      float mask=1.-smoothstep(.015,size,length(offset));
      R=normalize(R+vec3(offset.x,offset.y*.8,-offset.x)*mask*wet*detail*2.12);
    }
    // Reproject the reflected ray to the road or to the opposite tree line.
    // Both cube maps are complete before the capture pass can sample them.
    float reach=mix(17.,51.,smoothstep(.06,.58,R.y));
    if(R.y<-.025)reach=min(reach,max(.19,truckPt.y)/-R.y);
    vec3 hit=vLightWorld+reach*R;
    float mip=mirror?.67:pane?.91:clamp(roughnessFactor*6.2,.91,4.5);
    vec3 sky=mix(textureLod(uLocalA,hit-uSourceA,mip).rgb,
                 textureLod(uLocalB,hit-uSourceB,mip).rgb,uLocalMix);
    sky=min(sky,vec3(5.4));
    float strength=pane?.344:lens?.123:enamel?.101:uDeliveryKind==4.?.23:.018;
    strength=clamp(strength*(1.+1.76*rim)+wet*(.054+.096*rim),.0,.83);
    if(mirror)strength=.891;
    if(optical)strength=.612;
    outgoingLight=mix(outgoingLight,sky,strength*attention);
  }
`

const kinds:Record<string,number>={ Enamel:1, Glass:2, Lens:3, Zinc:4, Trim:5, Rubber:6 }

function finish(rig:LightRig,mat:MeshStandardMaterial) {
  rig.shadeCar(mat)
  const kind=kinds[mat.name.slice('Delivery '.length)]
  if(kind===2) {
    mat.depthWrite=false
    mat.forceSinglePass=true
  }
  if(!rig.probe||!kind)return
  const capture={value:0}
  mat.onBeforeRender=renderer=>{
    const target=renderer.getRenderTarget() as WebGLCubeRenderTarget|null
    capture.value=target?.isWebGLCubeRenderTarget?1:0
  }
  const setup=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-delivery'
  mat.onBeforeCompile=(shader,renderer)=>{
    setup.call(mat,shader,renderer)
    Object.assign(shader.uniforms,rig.probe.uniforms,{uDeliveryKind:{value:kind},uDeliveryCapture:capture})
    shader.vertexShader='varying vec3 vTruck;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvTruck=position*2.;')
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',detail+'\nvoid main() {')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+coating)
      .replace('#include <opaque_fragment>',gloss+'\n#include <opaque_fragment>')
  }
}

// Indirect contact remains visible below the truck in overcast light. The
// directional shadow itself comes from the real mesh on the sun atlas.
function contact() {
  const mat=new ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 vFloor;
      void main(){
        vFloor=vec2(position.x,-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 vFloor;
      void main(){
        vec2 p=vFloor;
        vec2 q=abs(p)-vec2(.343,1.24);
        float body=1.-smoothstep(.0,.602,length(max(q,0.)));
        float wheelY=p.y>0.?.955:-.977;
        vec2 tire=vec2(abs(p.x)-.602,p.y-wheelY);
        float touch=1.-smoothstep(.044,.153,length(tire*vec2(1.,.81)));
        float soft=1.-smoothstep(.072,.315,length(tire));
        float alpha=1.-(1.-.49*body)*(1.-.86*touch)*(1.-.40*soft);
        gl_FragColor=vec4(.002,.003,.004,alpha);
      }`,
  })
  const shadow=new Mesh(new PlaneGeometry(2.03,3.86),mat)
  shadow.name='Underbody contact'
  shadow.rotation.x=-Math.PI/2
  shadow.position.y=.004
  shadow.renderOrder=-2
  return shadow
}

/** Shared by the headless placement check and the live scene. */
export function parkDelivery(rig:LightRig,ground:Ground,source:Group):Group {
  const site=ground.sites.find(l=>l.id==='kiosk'&&l.s===12)
  if(!site)throw new Error('The summit forecourt is missing')
  const truck=new Group()
  truck.name='Tea house delivery'
  truck.position.copy(site.position).add(new Vector3(8.10,0,-.99).applyAxisAngle(new Vector3(0,1,0),site.angle))
  truck.rotation.y=site.angle-.925
  const done=new Set<MeshStandardMaterial>()
  source.traverse(node=>{
    if(!(node instanceof Mesh))return
    const mat=node.material as MeshStandardMaterial
    if(!mat.transparent)node.layers.enable(1)
    if(!done.has(mat)){finish(rig,mat);done.add(mat)}
  })
  source.add(contact())
  // Let each camera update the range test, including the 118 m sun camera.
  // Within this range Three still frustum-culls the individual surface batches.
  const distance=new LOD()
  distance.layers.enable(1)
  distance.addLevel(source,0)
  distance.addLevel(new Group(),188)
  truck.add(distance)
  rig.scene.add(truck)
  return truck
}

export async function buildDelivery(rig:LightRig,ground:Ground):Promise<Group> {
  const {scene}=await new GLTFLoader().loadAsync(asset('models/delivery.glb'))
  return parkDelivery(rig,ground,scene)
}
