import {Vector3,type PerspectiveCamera} from 'three'
import {clamp} from '../sim/course'

// Actual entrance pupil diameter = focal length / f-number. The first stop
// is a pinhole for completely sharp architectural shots.
export const stops=[Infinity,16,11,8,5.6,4,2.8,2,1.4,1] as const

/** A 24 mm film gate viewed through a rounded nine-blade iris. Pairs of
 * opposing samples keep the optical centre stable as the image settles.
 * Each ray begins at a different point of the pupil and intersects the same
 * world-space plane, preserving occlusions through fences and foliage. */
export class Film {
  private readonly origin=new Vector3()
  private readonly offset=new Vector3()
  focus=0
  distance=5
  stop=7
  get aperture(){return stops[this.stop]}
  get focusPlane(){return this.focus||clamp(this.distance-.92,1,250)}

  sample(cam:PerspectiveCamera,index:number){
    this.origin.copy(cam.position)
    if(!index||!this.stop)return
    const t=Math.floor((index-1)*.5)+1
    const angle=2*Math.PI*((t*.7548776662466927)%1)+Math.PI*((index-1)%2)
    const blade=Math.PI/9
    const iris=.35+.65*Math.cos(blade)/Math.cos((angle%(2*blade))-blade)
    const focal=.012*cam.projectionMatrix.elements[5]
    const r=iris*Math.sqrt((.5+t*.5698402909980532)%1)*Math.min(.058,focal/(2*this.aperture))
    const x=r*Math.cos(angle),y=r*Math.sin(angle)
    cam.position.add(this.offset.set(x,y,0).applyQuaternion(cam.quaternion))
    const p=cam.projectionMatrix.elements
    p[8]-=x*p[0]/this.focusPlane
    p[9]-=y*p[5]/this.focusPlane
  }

  restore(cam:PerspectiveCamera){
    cam.position.copy(this.origin)
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
  }
}

// A single depth lookup for the focus picker. A 16-bit logarithmic value
// covers objects a metre away through to the mountains on the horizon.
export const meter=/* glsl */ `
  uniform sampler2D zBuffer;
  uniform vec2 at,clipPlanes;
  void main(){
    float z=textureLod(zBuffer,at,0.).r;
    float d=clipPlanes.x*clipPlanes.y/(clipPlanes.y-z*(clipPlanes.y-clipPlanes.x));
    float q=floor(65535.*clamp(log2(d+1.)/13.,0.,1.)+.5);
    gl_FragColor=vec4(floor(q/256.),mod(q,256.),0.,255.)/255.;
  }`
