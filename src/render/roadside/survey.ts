import { Matrix4, Vector3 } from 'three'
import { Course, CUT_IN, RUNOUT, clamp, pointAt, random } from '../../sim/course'
import { byGallery, galleryHi, galleryLo, wallHeight } from '../ground'
import { asVec, vec } from '../geometry'

export type Fixture =
  | 'Bend' | 'Winding' | 'Hairpin' | 'Arrow' | 'Speed' | 'Route'
  | 'Mirror' | 'Kirimine' | 'Yamaba' | 'Lantern' | 'Power' | 'Line' | 'Crossing'
  | 'NetPost'

export interface Site {
  kind: Fixture
  s: number
  side: number
  origin: Vector3
  rotation: number
  reversed: boolean
  transform: Matrix4
}

export type Excluded = (s: number, side: number) => boolean

/** Lower wires on the messenger rack, then the two low arms, two outboard pins
 * and the crown. These points are the fastener centres in roadside.py. */
export const conductors = [
  [-.22, 7.206, .026], [-.22, 7.439, .0135],
  [.22, 7.206, .018], [.22, 7.439, .012],
  [-.64, 8.922, .015], [.64, 8.922, .015],
  [-1.06, 10.682, .012], [1.06, 10.682, .012], [0, 11.183, .012],
] as const

const guide = (k: Fixture) => k==='Kirimine'||k==='Yamaba'
const line = (k: Fixture) => k==='Line'||k==='Power'||k==='Crossing'
export const mastExtension = 3

// High cut faces only, leaving gaps for the rock outcrops. All stations
// follow the wall's one-metre grid, with a diagonal stay at each end.
const cuts=[
  [48,66,-1], [591,630,1], [1047,1077,1],
  [1589,1634,-1], [2241,2280,-1], [2639,2666,-1],
] as const

function fenceSurvey(course: Course){
  return cuts.map(([start,end,side])=>{
    const row:Site[]=[]
    const crown=(s:number)=>{
      const p=course.sample(s), h=wallHeight(p,side)
      // Centre of the concrete coping profile in Road.
      return asVec(pointAt(p,side*(4.65+.31*h+.1855),h+.126))
    }
    for(let s=start;s<=end;s+=3){
      const p=course.sample(s)
      const origin=crown(s)
      // Keep the upright plumb while shearing the foot to sit on the
      // measured slope of the coping in both directions.
      const x=crown(s+1).sub(crown(s-1))
      x.multiplyScalar(-side/Math.hypot(x.x,x.z))
      const z=vec(p.cos,p.bank,p.sin).multiplyScalar(-side)
      const transform=new Matrix4().makeBasis(x,vec(0,1,0),z).setPosition(origin)
      row.push({kind:'NetPost',s,side,origin,transform,rotation:Math.atan2(z.x,z.z),reversed:false})
    }
    return row
  })
}

/** Return an ordered route survey, with no scene or renderer dependencies.
 * Tangential billboards look back along the actual preceding arc. Cantilevers
 * stay perpendicular to the road. Crossarms bisect the cable runs. */
export function survey(course: Course, excluded: Excluded) {
  const fixtures: Site[]=[]
  const poles: Site[]=[]
  const rng=random(387642)
  function site(kind: Fixture, target: number, preferred=0, reversed=false, tolerance=5) {
    for (let step=0;step<=tolerance*2;step++) {
      const s=target+Math.ceil(step/2)*(step%2===0?-1:1)
      if(s>course.length+28)continue
      const p=course.sample(s)
      const side=preferred || (p.cos<0?-1:1)
      if ((side<0 && s>=-16 && s<30) || excluded(s,side) || byGallery(s,2.5)) continue
      const wall=wallHeight(p,side)
      const wallMarker=kind==='Arrow' && wall>1.67
      if (wall>.03 && !wallMarker) continue
      if (fixtures.some(a=>a.side===side && Math.abs(a.s-s)<
          (guide(kind)||guide(a.kind)?6.5:kind==='Arrow'?3.1:3.8))) continue
      const width=wallMarker?4.72:line(kind)?4.904:kind==='Mirror'?4.79:4.853
      const loc=pointAt(p,side*width,-.017)
      const origin=new Vector3(loc.x,loc.y,loc.z)
      let rotation=-p.heading
      if (guide(kind)) {
        // The board and its supports reverse together. Correct the ink separately.
        reversed=side<0
      } else if (kind==='Lantern') {
        if (side<0) rotation+=Math.PI
      } else if (!line(kind)) {
        const aim=course.sample(s-(kind==='Mirror'?11:kind==='Arrow'?15:27))
        rotation=Math.atan2(aim.x-loc.x,aim.z-loc.z)
        // The summit glass looks across the kiosk exit. Farther down the
        // pass it looks along the approach to the blind turn.
        if (kind==='Mirror') rotation-=side*(s<10?.28:.12)
      }
      const transform=new Matrix4().makeRotationY(rotation).setPosition(origin)
      const item={kind,s,side,origin,rotation,reversed,transform}
      fixtures.push(item)
      if (line(kind)) poles.push(item)
      return item
    }
  }

  if(course.id==='kirimine')site('Kirimine',305,-1)
  site('Yamaba',2517,-1)
  site('Mirror',3.45,1)
  site('Lantern',17.9,1)
  site('Bend',course.id==='aoba'?76:24.6,1,course.bends[0].angle>0)
  site('Route',51,1)
  site('Speed',93,1)
  // The gallery has no roadside shoulder. Two taller plain masts bridge
  // it in one span. Keep the braking warnings upstream of the portal.
  site('Crossing',galleryLo-4,-1,false,0)
  site('Crossing',galleryHi+8,-1,false,0)

  // The grid runs on the descending side of the cut. Shorten the spans at
  // hairpins, where a long chord would run through the far hillside.
  let index=0
  for (let s=-CUT_IN+7;s<course.length+RUNOUT-8;) {
    if(!byGallery(s,18)) site(index%7===2?'Power':'Line',s,0,false,17)
    const bend=Math.abs(course.sample(s+15).curvature)
    s+=(bend>.022?21:bend>.012?29:36)+rng()*4
    index++
  }
  poles.sort((a,b)=>a.s-b.s)
  // A span cuts a chord across the bend. Aim the saddles along the mean
  // heading of the two wires to keep each run clear of the mast and cleats.
  // Reserve sharp direction changes for plain poles without transformer stays.
  for(let i=1;i+1<poles.length;i++){
    const prev=poles[i-1], pole=poles[i], next=poles[i+1]
    const incoming=vec().subVectors(pole.origin,prev.origin).setY(0).normalize()
    const outgoing=vec().subVectors(next.origin,pole.origin).setY(0).normalize()
    if(pole.kind==='Power'&&incoming.dot(outgoing)<.75&&next.kind==='Line'){
      pole.kind='Line'
      next.kind='Power'
    }
    const mean=incoming.add(outgoing)
    pole.rotation=Math.atan2(-mean.x,-mean.z)
    pole.transform.makeRotationY(pole.rotation).setPosition(pole.origin)
  }
  // Reserve all four braking warnings before filling in the secondary bends.
  for (const b of course.bends) {
    if (b.radius<36) site('Hairpin',byGallery(b.start-38)?galleryLo-10:b.start-38,0,b.angle>0,9)
  }
  for (const [i,b] of course.bends.entries()) {
    const side=Math.sign(b.angle)
    const arc=b.end-b.start
    const sharp=b.radius<36
    if(i && !sharp && (b.radius<50 || i%4===1)) {
      // The winding arrow starts right, the single bend starts left.
      const winding=i%3===0
      site(winding?'Winding':'Bend',b.start-25,0,winding?side<0:side>0,7)
    }
    if (sharp) {
      site('Speed',byGallery(b.start-38)?galleryLo-41:b.start-68,0,false,7)
      site('Mirror',b.start+5,0,false,6)
      for(let j=0;j<6;j++)site('Arrow',b.start+arc*(.155+j*.127),-side,side<0,3)
      for(const t of [-.07,.425,.88])site('Lantern',b.start+arc*t,0,false,8)
    } else {
      if (b.radius<54 && i%3!==1 || course.id==='aoba'&&arc>300) {
        for(const t of [.29,.49,.69])site('Arrow',b.start+arc*t,-side,side<0,3)
      }
      if (i%4===2)site('Mirror',b.start+arc*.52,0,false,7)
      if (i%5===1)site('Route',b.end+5,0,false,8)
      site('Lantern',b.start+arc*(.43+(rng()-.5)*.5),0,false,8)
    }
  }
  for(const s of [119,298,412,767,837,1005,1299,1473,1620,1810,1906,2271,2415,2544,2797,2834,2884]){
    if(!fixtures.some(a=>a.kind==='Lantern'&&Math.abs(a.s-s)<31))site('Lantern',s,0,false,8)
  }
  const fences=course.id==='aoba'?[]:fenceSurvey(course)
  for(const row of fences)fixtures.push(...row)
  return { fixtures, poles, fences }
}

/** Vertical parabolic approximation to a short-span catenary. The limiting
 * clearance is evaluated against the bank and grade below the actual chord. */
export function lineSpan(course: Course, a: Site, b: Site, conductor: typeof conductors[number]) {
  const [x,y,r]=conductor
  const start=new Vector3(x,y+(a.kind==='Crossing'?mastExtension:0),0).applyMatrix4(a.transform)
  const end=new Vector3(x,y+(b.kind==='Crossing'?mastExtension:0),0).applyMatrix4(b.transform)
  const length=start.distanceTo(end)
  const steps=Math.ceil(length/3.5)
  let sag=clamp(.00051*length*length*(y>10?1.11:y>8?.95:.83),.12,1.85)
  if(y<8){
    // Ground height varies inside the bend, where a wire can cross the road.
    const at=new Vector3()
    for(let j=1;j<steps;j++){
      const t=j/steps
      at.lerpVectors(start,end,t)
      const p=course.sample(a.s+(b.s-a.s)*t)
      const dx=at.x-p.x,dz=at.z-p.z
      const lateral=dx*p.cos+dz*p.sin
      const bed=p.y+p.grade*(dx*p.sin-dz*p.cos)+p.bank*clamp(lateral,-5,5)
      // Keep the pair parallel. The limiting level is the lower attachment,
      // including enough air above the lanterns where a span cuts a bend.
      sag=Math.min(sag,Math.max(0,(at.y-(y-7.206)-bed-6.83)/(4*t*(1-t))))
    }
  }
  return { start, end, steps, sag, radius:r }
}

