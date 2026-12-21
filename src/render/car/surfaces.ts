import {
  DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,type MeshStandardMaterial,
} from 'three'
import {clamp,random,smooth} from '../../sim/course'

// One small, periodic embossing tile shared by both cars. The RG channels
// store the slope of the grain, blue stores the leather dye and alpha is
// independent fibre/flake noise. All four values are linear, not sRGB.
let tile:DataTexture|undefined
export function materialGrain(){
  if(tile)return tile
  const size=384,n=38,rand=random(4120182),tau=2*Math.PI
  const points=Array.from({length:n*n},()=>[.07+rand()*.86,.07+rand()*.86,.25+rand()*.75])
  const pixels=new Uint8Array(size*size*4),field=new Float32Array(size*size)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size
    const x=u*n+.39*Math.sin(v*tau*5)+.143*Math.cos(tau*(u*14+v*11))
    const y=v*n+.42*Math.cos(tau*(u*3+v*4))+.18*Math.sin(tau*(v*17-u*9))
    const ix=Math.floor(x),iy=Math.floor(y)
    let first=10,second=20,dye=0
    for(let b=iy-1;b<=iy+1;b++)for(let a=ix-1;a<=ix+1;a++){
      const seed=points[(b+n)%n*n+(a+n)%n]
      const dx=x-a-seed[0],dy=y-b-seed[1]
      const r=dx*dx+dy*dy
      if(r<first){second=first;first=r;dye=seed[2]}
      else if(r<second)second=r
    }
    const separation=Math.sqrt(second)-Math.sqrt(first)
    const grain=smooth(0,.14,separation)+.34*smooth(0,.39,separation)-.26*first
    const index=i+j*size
    field[index]=grain*(.55+.29*dye)+.42*rand()
    pixels[4*index+2]=255*clamp(.17+.23*grain+.22*dye+.26*(rand()-.5))
    pixels[4*index+3]=255*rand()
  }
  const at=(x:number,y:number)=>field[(x+size)%size+((y+size)%size)*size]
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const p=(j*size+i)*4
    pixels[p]=255*clamp(.5+.56*(at(i-1,j)-at(i+1,j)))
    pixels[p+1]=255*clamp(.5+.56*(at(i,j-1)-at(i,j+1)))
  }
  tile=new DataTexture(pixels,size,size)
  tile.name='Pebbled vinyl, leather and weave'
  tile.wrapS=tile.wrapT=RepeatWrapping
  tile.magFilter=LinearFilter
  tile.minFilter=LinearMipmapLinearFilter
  tile.generateMipmaps=true
  tile.anisotropy=4
  tile.needsUpdate=true
  return tile
}

const grain:Record<string,number>={
  Leather:1,Suede:2,Satin:3,Rubber:3,Tyre:4,Pearl:5,Welt:2,
}
export const grainType=(m:MeshStandardMaterial)=>grain[m.name]??0

const textile=/* glsl */ `
  varying vec3 vStockPoint,vStockNormal;
  uniform sampler2D uGrain;
  uniform float uMaterial;
  // Blend tangent gradients in the rest pose. Neither the fibre direction
  // nor the metallic flakes swim when the steering wheel or body rotates.
  void finishStock(inout vec3 norm,inout vec3 tint,inout float rough,vec3 viewDirection,mat3 localToView){
    vec3 n=normalize(vStockNormal);
    vec3 a=n*n;
    a*=a;
    a/=max(.001,a.x+a.y+a.z);
    bool paint=uMaterial==5.;
    float frequency=paint?4.3:uMaterial<1.5?7.6:uMaterial<2.5?12.1:9.65;
    vec3 p=vStockPoint*frequency;
    float scale=max(length(dFdx(p)),length(dFdy(p)));
    float detail=1.-smoothstep(.036,.125,scale);
    if(detail<.002)return;
    vec4 x=texture2D(uGrain,p.zy)-.5;
    vec4 y=texture2D(uGrain,p.xz)-.5;
    vec4 z=texture2D(uGrain,p.xy)-.5;
    vec4 pat=x*a.x+y*a.y+z*a.z;
    vec3 gradient=vec3(a.y*y.r+a.z*z.r,a.x*x.g+a.z*z.g,a.x*x.r+a.y*y.g);
    gradient-=n*dot(n,gradient);
    vec3 bump=localToView*gradient;
    // Paint has a smooth lacquer over the metallic base. Keep only a very
    // shallow orange-peel relief on the lacquer and split the base highlight.
    float slope=paint?.023:uMaterial==1.?.49:uMaterial==2.?.42:.23;
    norm=normalize(norm+bump*(slope*detail*float(gl_FrontFacing?1.:-1.)));
    if(paint){
      rough=clamp(rough+(.14*pat.w+.024*pat.z)*detail,.06,.9);
      tint*=1.+pat.w*.089*detail;
      return;
    }
    float weave=pat.w+.42*pat.z;
    if(uMaterial==2.){
      float edge=pow(1.-max(0.,dot(norm,viewDirection)),3.);
      tint=tint*(1.+detail*weave*1.13)+vec3(.014,.014,.016)*edge;
      rough=clamp(rough+.17*weave*detail,.62,.97);
    }else{
      float pebble=uMaterial==1.?1.:.62;
      tint*=1.+detail*(pebble*pat.z*.85+weave*.28);
      rough=clamp(rough-(pat.z*.38+weave*.09)*detail*pebble,.26,.95);
    }
  }
`

type Program=Parameters<MeshStandardMaterial['onBeforeCompile']>[0]
export function physicalDetail(shader:Program,kind:number,cavity:boolean,hasModelMatrix:boolean){
  if(cavity){
    shader.vertexShader='attribute vec4 _cavity; varying vec4 vCavity;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCavity=_cavity;')
    shader.fragmentShader='varying vec4 vCavity;\n'+shader.fragmentShader.replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      // The two-sided bake resolves contact seams and general shelter
      // separately. Direct sun is already visibility tested in the light rig.
      vec2 covered=gl_FrontFacing?vCavity.xy:vCavity.zw;
      float visibility=clamp(1.-covered.x*.55-covered.y*.47,.18,1.);
      reflectedLight.indirectDiffuse*=visibility;
      reflectedLight.indirectSpecular*=visibility*(1.-.35*covered.y);
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect*=visibility;
      #endif
    `).replace('#include <opaque_fragment>',`
      outgoingLight*=1.-.21*covered.x*covered.x;
      #include <opaque_fragment>`)
  }
  if(!kind)return
  Object.assign(shader.uniforms,{uGrain:{value:materialGrain()},uMaterial:{value:kind}})
  shader.vertexShader='varying vec3 vStockPoint,vStockNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vStockPoint=position;
    vStockNormal=normal;
  `)
  shader.fragmentShader=(hasModelMatrix?'':'uniform mat4 modelMatrix;\n')+textile+
    shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(!uCompactCar)finishStock(normal,diffuseColor.rgb,roughnessFactor,normalize(vViewPosition),mat3(viewMatrix)*mat3(modelMatrix));
    `)
}
