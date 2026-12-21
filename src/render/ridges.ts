import {Color,Group,Mesh,BufferGeometry,Sphere,Box3,type Texture} from 'three'
import type {LightRig} from './light'
import {noise} from './ground'
import {Batch,vec} from './geometry'
import {random,clamp,smooth} from '../sim/course'

// The far range moves very slightly with the viewer. All material coordinates
// come from the relief itself, so the rock, snow, trees and houses stay put.
const air=/* glsl */ `
  vec3 mountainAir(vec3 rgb,vec3 d,float layer,float hollow,float mist){
    float valley=1.-smoothstep(-.18,.22,d.y);
    float scattering=.206+.146*layer+.063*mist+valley*(.114+.134*hollow);
    scattering-=.284*smoothstep(.073,.325,d.y);
    float depth=.54+.27*layer+.74*valley;
    float weather=1.-exp(-depth*(uFog*2.88+uRain*.59+uOvercast*.128));
    float extinction=mix(clamp(scattering,.13,.969),1.,weather);
    float sun=max(.0,dot(d,uSun));
    vec3 aerosol=uHaze*mix(vec3(.686,.808,.957),vec3(1.17,1.19,1.24),layer*.25);
    aerosol=mix(aerosol,uHaze,weather);
    aerosol+=uSunlight*(.037*pow(sun,6.)+.081*pow(sun,37.));
    return mix(rgb,aerosol,extinction);
  }
`

const farHills=/* glsl */ `
  uniform sampler2D uCrag;
  `+air+/* glsl */`
  void main(){
    vec3 n=normalize(vN);
    if(n.y<0.)n=-n;
    vec3 d=normalize(vP-cameraPosition);
    float layer=vC.r;
    float h=vC.g;
    float hollow=vC.b;
    vec2 p=vUv;
    // Forest patches follow the folds of the ground. The finest scale
    // represents the lit tips of individual cedar and maple crowns.
    vec2 drainage=p+vec2(.086,.24)*h;
    float valleyMist=noise2(drainage*.0061);
    float grove=noise2(drainage*.0147+valleyMist*.86);
    float spruce=noise2(p*.081+grove);
    float crowns=surfaceNoise(drainage*.31);
    float brush=surfaceNoise(p*.652);
    float needles=.25*brush+.54*crowns+.21*spruce;
    float maple=smoothstep(.577,.81,.67*grove+.33*spruce);
    vec3 forest=mix(vec3(.016,.034,.029),vec3(.087,.122,.058),spruce);
    forest=mix(forest,mix(vec3(.26,.095,.028),vec3(.268,.19,.055),grove),maple*.83);
    float leafLight=max(0.,dot(n,uSun)+needles*.54-.214);
    vec3 color=forest*(uSky*.88+uSunlight*(.032+.77*leafLight))*(.48+1.04*needles);
    if(layer>1.5){
      // Wind-loaded ledges and couloirs retain snow. Tilted rock beds and
      // exposed faces emerge even at the top of the highest summits.
      vec3 q=vec3(p.x,h,p.y);
      vec3 w=n*n; w*=w;
      w/=max(.001,w.x+w.y+w.z);
      vec3 rockX=texture2D(uCrag,q.zy*vec2(.0068,.0049)).rgb;
      vec3 rockY=texture2D(uCrag,q.xz*.0063).rgb;
      vec3 rockZ=texture2D(uCrag,q.xy*vec2(.0068,.0049)).rgb;
      if(textureSize(uCrag,0).x<2)rockX=rockY=rockZ=vec3(.52,.52,.61);
      vec3 fracture=w.x*vec3(0.,rockX.y-.52,rockX.x-.52)+
        w.y*vec3(rockY.x-.52,0.,rockY.y-.52)+w.z*vec3(rockZ.x-.52,rockZ.y-.52,0.);
      float stone=dot(w,vec3(rockX.b,rockY.b,rockZ.b));
      vec2 grain=p*.027+vec2(.003,.012)*h;
      float gully=noise2(grain+valleyMist*.57);
      float joint=noise2(grain*3.13+gully*.68);
      float seam=.58*gully+.27*joint+.15*stone;
      vec3 face=normalize(n+1.96*fracture);
      float band=noise2(vec2(.023*dot(p,vec2(.91,.43)),h*.142+p.x*.033+gully));
      vec3 slate=mix(vec3(.055,.061,.078),vec3(.237,.207,.18),seam*.78+band*.22);
      slate*=.42+.88*stone;
      float altitude=h+84.*(valleyMist-.5)+51.*(seam-.5);
      float rock=smoothstep(177.,356.,altitude+105.*(.54-n.y));
      float lee=.49*face.y+.19*n.y+.095*face.z+.084*hollow;
      float drift=lee+.43*(seam-.5)+.25*(stone-.57)+.12*(band-.5);
      float snowfall=smoothstep(456.,622.,altitude+77.*(hollow-.4));
      float cover=snowfall*smoothstep(.55-.18*snowfall,.698-.156*snowfall,drift);
      // Smooth settled snow reduces small fractures without erasing crags.
      vec3 normalSnow=normalize(mix(face,n,cover*.48));
      float incidence=max(0.,dot(normalSnow,uSun));
      vec3 snow=mix(vec3(.65,.76,.864),vec3(.94,.96,.985),.29+.65*stone);
      vec3 albedo=mix(slate,snow,cover);
      vec3 bounce=uSky*(.41+.57*max(.0,normalSnow.y));
      float sunlight=incidence*(.79+.21*incidence);
      vec3 reflected=uSky*(.368+.159*max(.0,normalSnow.y))+uSunlight*.043;
      vec3 cliff=albedo*(bounce+reflected*cover+uSunlight*sunlight*.84);
      color=mix(color,cliff,rock);
    }
    color*=1.-hollow*.36;
    gl_FragColor=vec4(mountainAir(color,d,layer,hollow,valleyMist),1.);
  }`

// The lanes of each hamlet follow the foothills. Every window is drawn on
// its wall, using a filtered glow rather than an unrelated cloud of points.
const village=/* glsl */ `
  `+air+/* glsl */`
  void main(){
    vec3 n=normalize(vN);
    if(dot(n,cameraPosition-vP)<0.)n=-n;
    vec3 rgb=vC*(uSky*.74+uSunlight*.83*max(0.,dot(n,uSun)));
    vec2 footprint=clamp(fwidth(vUv),vec2(.001),vec2(1.));
    if(abs(n.y)<.2){
      // An occasional shop has three bays. Only a few of the rooms in
      // each cluster are lit, each with a different lamp temperature.
      float key=fract(floor(vC.r*1536.)*.673);
      float rooms=1.+floor(key*2.494);
      float cell=abs(vUv.x)*rooms;
      float room=hash21(vec2(floor(cell),key*96.));
      float lintel=.793+.075*(key-.5);
      vec2 delta=vec2((fract(cell)-.5)/rooms,vUv.y-lintel);
      vec2 aperture=vec2(.088+.068*room,.052);
      vec2 size=aperture+.44*footprint;
      float window=exp(-dot(delta/size,delta/size)*1.38);
      float brightness=window*aperture.x*aperture.y/(size.x*size.y);
      vec3 bulb=mix(vec3(1.,.336,.089),vec3(1.,.754,.482),key);
      bulb=mix(bulb,vec3(.58,.772,1.),smoothstep(.872,.985,room));
      float intensity=.096+1.28*room*room;
      float eaves=smoothstep(.83,.975,vUv.y);
      float footing=smoothstep(.4,.76,vUv.y+.26*(noise2(vUv*vec2(6.,2.)+key)-.5));
      rgb*=mix(.18,.97,footing)*(1.-.62*eaves)*(1.-.85*window);
      if(vUv.x>.0)rgb+=bulb*brightness*intensity*uNight;
    }
    vec3 d=normalize(vP-cameraPosition);
    float layer=step(664.,distance(cameraPosition,vP));
    gl_FragColor=vec4(mountainAir(rgb,d,layer,.48,.55),1.);
  }`

const tau=Math.PI*2
const radii=[547,915,1430,2110,2810]
const baseHeight=[.013,.047,.066]
const amplitude=[.079,.106,.114]
const widths=[2216,1744,1576,2480,2512]
const depths=[15,14,15,22,23]
// World-space coverage from the circular skirts. The innermost saddle is
// 30 m below the reference plane and at least 519 m from the centre. The
// outer slopes below these levels are fully occluded, even at the bottom
// of the pass where the eye has moved 100 m relative to the landscape.
const buried=[-Infinity,-208,-274,-157,-104]

// Heading in degrees and height as a fraction of range. The opening pass
// sits between the ridge at 18 degrees and the shoulder at 332. The high
// summits at 61 and 90 degrees are visible across the eastern valley.
const alpine=[
  [[0,.058],[7,.078],[13,.139],[15,.149],[19,.182],[25,.157],[31,.112],[39,.091],
    [50,.111],[56,.086],[66,.129],[73,.115],[79,.159],[83,.144],[91,.109],[96,.132],
    [102,.186],[107,.211],[114,.153],[125,.119],[130,.142],[140,.067],[148,.091],
    [158,.131],[163,.129],[176,.195],[183,.163],[191,.11],[200,.108],[214,.203],
    [222,.186],[229,.144],[243,.077],[251,.066],[258,.123],[265,.145],[276,.101],
    [287,.169],[292,.164],[304,.185],[311,.148],[321,.171],[329,.133],[338,.105],
    [347,.078],[355,.064],[360,.058]],
  [[0,.089],[4,.106],[9,.167],[12,.172],[16,.218],[18.4,.232],[20,.224],[23,.248],
    [25,.278],[26,.274],[29,.247],[32,.239],[37,.179],[42,.157],[49,.205],
    [54,.267],[57,.293],[61,.342],[62.6,.331],[67,.285],[74,.219],[77,.239],
    [81,.265],[83,.266],[86,.301],[87,.304],[90,.341],[92,.324],[96,.306],[101,.232],
    [108,.19],[113,.206],[120,.174],[131,.231],[134,.22],[136,.224],[146,.146],
    [159,.115],[167,.139],[174,.205],[177,.21],[183,.267],[188,.235],[193,.237],
    [206,.267],[214,.232],[227,.153],[238,.185],[251,.151],[258,.194],[267,.145],
    [274,.134],[281,.18],[286,.176],[295,.246],[302,.241],[313,.145],[321,.206],
    [326,.272],[331,.328],[335,.317],[337,.298],[341,.29],[345,.252],[352,.151],[360,.089]],
]

function silhouette(k:number,width:number){
  const heights=new Float32Array(width)
  if(k<3)return heights
  const points=alpine[k-3]
  let upper=1
  for(let i=0;i<width;i++){
    const angle=360*i/width
    while(angle>points[upper][0])upper++
    const [start,h1]=points[upper-1],[end,h2]=points[upper]
    const h0=points[upper-2]?.[1]??points[points.length-2][1]
    const h3=points[upper+1]?.[1]??points[1][1]
    const t=(angle-start)/(end-start)
    const lift1=(h2-h0)*.275,lift2=(h3-h1)*.275
    heights[i]=h1+(h2-h1)*t*t*(3-2*t)+t*(1-t)*((1-t)*lift1-t*lift2)
  }
  return heights
}

function upperSlope(k:number,a:number,b:number,i:number,v:number,outline:Float32Array){
  // Use a different fall line in each basin. The ridges fan out and cross
  // subordinate spurs as they descend, leaving one continuous skyline.
  const seed=k*34.3,width=outline.length
  const flow=noise(a*5+seed,b*5)
  const sweep=v*(.15+.23*flow)*(k===3?-1:1)
  const loc=i+sweep*width/tau+width
  const j=Math.floor(loc),t=loc-j
  const crest=(1-t)*outline[j%width]+t*outline[(j+1)%width]
  const x=a-b*sweep,z=b+a*sweep
  const saddle=noise(6.4*x+seed-1.48*v,6.4*z+1.9*v)
  const rib=Math.abs(noise(13.4*x+seed+3.8*v,13.4*z+2.37*v))
  const spurs=Math.abs(noise(29*x+seed+v*9.87,29*z-6.24*v+saddle*.63))
  const grooves=Math.abs(noise(67*x+seed-13.1*v+rib*.7,67*z+17.1*v))
  const breakage=noise(148*x+seed+24.*v,148*z+38.*v)
  const grain=noise(338*x+seed-19.*v,338*z+81.*v)
  const relief=.031*saddle+.024*(.37-rib)+.012*(.37-spurs)+.0054*(.37-grooves)
  const detail=.0031*breakage+.00146*grain
  const depth=.216+.784*smooth(0,.179,v)
  const outcrop=(relief*depth+detail*(.46+.54*depth))*(k===3?.74:1.)
  const r0=1.+.036*noise(a*3+seed,b*3)
  const r=radii[k]*(r0-.39*v)
  return vec(a*r,radii[k]*(r0*crest+outcrop-.317*v-.242*v*v),b*r)
}

function foothill(k:number,a:number,b:number,v:number){
  const seed=k*197,radius=radii[k]
  const broad=noise(a*2.3+seed,b*2-v*.75)*.94+noise(a*6-v+seed,b*6-v)*.425
  const folds=noise(a*14+seed,b*14-v*2.8)*.14+noise(a*33+seed,b*33-v*4)*.056
  const edges=noise(a*112+seed,b*112-v*6)*.023+noise(a*300+seed,b*300-v*9)*.016
  const spine=Math.abs(noise(7*a+seed+v*1.8,b*6-seed+v*.9))
  const channel=Math.abs(noise(a*21+v*3.2,b*21-seed-v*1.3))
  const rib=spine*.054+channel*.022+.008*noise(a*46+v*7,b*43+seed-v)
  const h=baseHeight[k]+amplitude[k]*(broad+folds+edges)+rib*.41
  const r=radius*(1.-v*.33+.063*noise(a*4+seed,b*4+seed)+rib)
  return vec(a*r,radius*(h-v*.21-v*v*.37),b*r)
}

function hamlets(g:BufferGeometry,homes:Batch,k:number) {
  const pos=g.attributes.position,normals=g.attributes.normal
  const width=widths[k],rng=random(7102+41*k),unit=width/(tau*radii[k])
  const p=vec(),n=vec()
  const roofTints=[0x45525f,0x383f46,0x515158,0x6c7273,0x8c4a35,0x4f4b47]
  const walls=[0x958478,0x968c81,0x736c60,0xaaa38a,0x766a5f,0xa4a097]
  // Keep the two uppermost ridgelines and the crests above every house open.
  const centers=k===0?[22,46,77,91,123,165,203,240,280,310,344]:
    [4,36,68,104,134,181,218,264,302,326]
  for(const angle of centers){
    const mid=angle/360*width
    const radius=24+rng()*37
    const row=2+Math.floor(rng()*3)
    for(let lane=0;lane<3;lane++){
      if(lane===2&&rng()<.52)continue
      const j=row+lane
      for(let x=-radius+rng()*10;x<radius;x+=8.8+rng()*6.6){
        if(rng()<.20)continue
        const i=(Math.round(mid+x*unit)+width)%width
        const index=j*(width+1)+i
        p.fromBufferAttribute(pos,index)
        n.fromBufferAttribute(normals,index)
        if(Math.abs(n.y)<.6)continue
        const theta=tau*i/width+(rng()-.5)*.33
        const a=Math.sin(theta),b=Math.cos(theta)
        const w=1.94+1.12*rng(),d=1.42+.93*rng()
        const h=2.2+rng()*.95
        const peak=h+.84+.69*rng()
        const wall=new Color(walls[Math.floor(rng()*walls.length)])
        wall.multiplyScalar(.65+.17*Math.sin(i*6.41+j*32.47))
        const roof=new Color(roofTints[Math.floor(rng()*roofTints.length)])
        const q=(x:number,y:number,z:number)=>vec(p.x+b*x-a*z,p.y+y,p.z+a*x+b*z)
        const lit=rng()<.82
        homes.plane(q(-w,-6,d),q(w,-6,d),q(w,h,d),q(-w,h,d),wall,lit?1:-1,1)
        for(const side of [-1,1]){
          const t=w*side
          homes.plane(q(t,-6,d),q(t,-6,-d),q(t,h,-d),q(t,h,d),wall,-1)
          const l=homes.length
          homes.point(q(t,h,d),-1,1,wall)
          homes.point(q(t,h,-d),-1,1,wall)
          homes.point(q(t,peak,0),-1,1,wall)
          homes.indices.push(l,l+1,l+2)
          const edge=(d+.48)*side
          homes.plane(q(-w-.37,h-.12,edge),q(w+.37,h-.12,edge),
            q(w+.37,peak,0),q(-w-.37,peak,0),roof,-1)
        }
      }
    }
  }
}

// Split each ring into cullable sectors only after calculating the normals.
// No vertex attributes are copied and there is no seam at the north meridian.
function sectors(parent:Group,g:Batch,strip:BufferGeometry,k:number,material:Mesh['material']){
  const pos=strip.attributes.position,normal=strip.attributes.normal
  const v=vec(),other=vec()
  const width=widths[k],rows=depths[k]
  const slices=8
  for(let j=0;j<=rows;j++){
    const a=j*(width+1),b=a+width
    v.fromBufferAttribute(normal,a).add(other.fromBufferAttribute(normal,b)).normalize()
    normal.setXYZ(a,v.x,v.y,v.z)
    normal.setXYZ(b,v.x,v.y,v.z)
  }
  for(let part=0;part<slices;part++){
    const start=part*width/slices,end=(part+1)*width/slices
    const geo=new BufferGeometry()
    geo.attributes=strip.attributes
    const indices:number[]=[]
    const bounds=new Box3()
    let endRow=rows
    while(endRow>1){
      const offset=(endRow-1)*(width+1)
      let hidden=true
      for(let i=start;i<=end;i++)if(pos.getY(offset+i)>buried[k]){hidden=false;break}
      if(!hidden)break
      endRow--
    }
    for(let j=0;j<=endRow;j++){
      for(let i=start;i<=end;i++)bounds.expandByPoint(v.fromBufferAttribute(pos,j*(width+1)+i))
      if(j<endRow)indices.push(...g.indices.slice(6*(j*width+start),6*(j*width+end)))
    }
    // Keep full silhouette density. Coarsen the buried slopes first.
    const full=indices.length
    for(let j=0;j<endRow;j+=3){
      const stride=Math.min(3,endRow-j)*(width+1)
      for(let i=start;i<end;i+=2){
        const a=j*(width+1)+i,d=a+stride
        const step=Math.min(2,end-i)
        if(!j&&step===2)indices.push(a,d+2,a+1,a+1,d+2,a+2)
        else indices.push(a,d+step,a+step)
        indices.push(a,d,d+step)
      }
    }
    geo.setIndex(indices)
    geo.setDrawRange(0,full)
    geo.userData.full=full
    geo.boundingSphere=bounds.getBoundingSphere(new Sphere())
    const mesh=new Mesh(geo,material)
    mesh.name='Range '+(k+1)+' • '+(part+1)
    parent.add(mesh)
  }
}

export function setRangeDetail(group:Group,detailed:boolean){
  for(const child of group.children){
    if(!(child instanceof Mesh))continue
    const geo=child.geometry as BufferGeometry
    const full=geo.userData.full
    if(full&&geo.index)geo.setDrawRange(detailed?0:full,detailed?full:geo.index.count-full)
  }
}

export function ranges(rig:LightRig) {
  const all=new Group()
  const peaks=rig.surface(farHills)
  all.userData.crag=peaks.uniforms.uCrag={value:null as Texture|null}
  const homes=new Batch(),c=new Color()
  const rng=random(5928)
  for(let k=0;k<radii.length;k++){
    const g=new Batch()
    const width=widths[k],rows=depths[k]
    const a=new Float64Array(width),b=new Float64Array(width),outline=silhouette(k,width)
    for(let i=0;i<width;i++){
      const theta=i/width*tau
      a[i]=Math.sin(theta)
      b[i]=-Math.cos(theta)
    }
    for(let j=0;j<=rows;j++){
      // Increase sampling density over the visible upper third of each slope.
      const t=j/rows
      const v=t*(.485+.515*t)
      for(let i=0;i<=width;i++){
        const s=i%width
        const p=k<3?foothill(k,a[s],b[s],v):upperSlope(k,a[s],b[s],s,v,outline)
        if(j===0&&k<3){
          const clump=noise(a[s]*83+k,b[s]*83)
          p.y+=i===width?g.positions[1]-p.y:(1.1+clump*.94+rng()**1.74*3.65)
        }
        const vertex=g.point(p,p.x,p.z,c.setRGB(k,p.y,0))
        if(i&&j)g.quad(vertex-width-2,vertex-width-1,vertex,vertex-1,true)
      }
      // Recessed channels pick up diffuse shade and shelter deeper deposits.
      const start=j*(width+1)
      const step=k>=2?6:10
      for(let i=0;i<=width;i++){
        const l=start+(i+width-step)%width,r=start+(i+step)%width
        const shade=(g.positions[l*3+1]+g.positions[r*3+1])*.5-g.positions[(start+i)*3+1]
        g.colors[(start+i)*3+2]=clamp(.37+shade*4.8/radii[k]*step)
      }
    }
    const strip=g.geometry()
    if(k<2)hamlets(strip,homes,k)
    sectors(all,g,strip,k,peaks)
  }
  homes.add(all,rig.world(village)).name='Valley hamlets'
  rig.scene.add(all)
  return all
}
