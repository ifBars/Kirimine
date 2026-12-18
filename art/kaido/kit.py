"""Hand-built interior trim. Coordinates are metres in the game's body frame."""
from coachwork import *
from detailing import gold, dial, night_panel, needle
from math import atan2, copysign, hypot, tau

cord=material('Welt','9e463b',.73,.024)


def contour(w,h,r,steps=4):
    """Counterclockwise rounded rectangle with straight panel edges."""
    a=w/2
    b=h/2
    r=max(.00006,min(r,a*.993,b*.993))
    out=[]
    for k,(i,j) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for t in range(steps+1):
            angle=(k+t/steps)*pi/2
            out.append((i*(a-r)+r*cos(angle),j*(b-r)+r*sin(angle)))
    return out


def loft(label,root,mat,rings,capped=False,flip=False,loop=False):
    rings=list(rings)
    size=len(rings[0])
    verts=[p for row in rings for p in row]
    faces=[]
    for j in range(len(rings) if loop else len(rings)-1):
        a=j*size
        b=(j+1)%len(rings)*size
        for i in range(size):
            k=(i+1)%size
            faces.append((a+i,a+k,b+k,b+i))
    if capped:
        faces.extend((tuple(reversed(range(size))),tuple(range(len(verts)-size,len(verts)))))
    if flip:faces=[f[::-1] for f in faces]
    o=mesh(label,root,mat,verts,faces)
    if capped:
        for p in o.data.polygons[-2:]:p.use_smooth=False
    return o


def frame(label,root,mat,at,w,h,r,sections,steps=4,capped=False):
    # 'at' accepts local coordinates in the plane of the face and outward
    # depth. This keeps the bead profiles continuous on angled and curved parts.
    rings=[[at(x,y,z) for x,y in contour(w+2*q,h+2*q,r+q,steps)] for q,z in sections]
    return loft(label,root,mat,rings,capped)


def escutcheon(label,root,mat,p,w,h,corner,depth=.015,edge=.002,steps=3):
    edge=min(edge,depth*.35,corner*.96)
    return frame(label,root,mat,lambda x,y,z:(p[0]+x,p[1]+y,p[2]+z),w,h,corner,
        [(0,-depth),(0,-edge),(-edge*.3,-edge*.23),(-edge,0)],steps,True)


def pad(label,root,mat,p,w,h,d,r=.005,angles=(0,0,0),steps=1):
    return block(label,root,mat,p,(w,h,d),min(r,.45*min(w,h,d)),angles,steps)


def cylinder(label,root,mat,base,profiles,n=24,cap=False):
    x,y,z=base
    return loft(label,root,mat,
        [[(x+r*cos(i*tau/n),y+r*sin(i*tau/n),z+d) for i in range(n)]
         for r,d in profiles],cap)


def embroidery(label,root,mat,path,r=.00062,pitch=.0055):
    """Short stitches rising from the seam. Keep only the exposed silk."""
    verts=[]
    faces=[]
    knots=list(map(Vector,path))
    length=0.
    nxt=0.
    for a,b in zip(knots,knots[1:]):
        axis=b-a
        size=axis.length
        if size<1.e-6:continue
        axis.normalize()
        t=axis.orthogonal().normalized()
        p=axis.cross(t)
        while nxt<length+size:
            q=a+axis*(nxt-length)
            start=len(verts)
            for j in (-1,1):
                for i in range(3):
                    u=i*tau/3
                    verts.append(q+axis*(j*pitch*.357)+(t*cos(u)+p*sin(u))*r)
            for i in range(3):
                k=(i+1)%3
                faces.append((start+i,start+k,start+k+3,start+i+3))
            nxt+=pitch
        length+=size
    if faces:return mesh(label,root,mat,verts,faces)


def strokes(label,root,mat,segments,r=.001,steps=4):
    """A small set of strokes or slats as a single mesh, with flat end cuts."""
    verts=[]
    faces=[]
    for a,b in segments:
        axis=Vector(b)-Vector(a)
        if axis.length<.00001:continue
        axis.normalize()
        t=axis.orthogonal().normalized()
        p=axis.cross(t)
        start=len(verts)
        for q in (Vector(a),Vector(b)):
            for i in range(steps):
                u=i*tau/steps
                verts.append(q+(t*cos(u)+p*sin(u))*r)
        for i in range(steps):
            k=(i+1)%steps
            faces.append((start+i,start+k,start+k+steps,start+i+steps))
    if faces:return mesh(label,root,mat,verts,faces)


def ribbed(label,root,mat,origin,direction,length,radius,count=21,r=.00075):
    n=Vector(direction).normalized()
    side=n.orthogonal().normalized()
    up=n.cross(side)
    strokes(label,root,mat,[
        (Vector(origin)+(side*cos(a)+up*sin(a))*radius,
         Vector(origin)+(side*cos(a)+up*sin(a))*radius+n*length)
        for a in [tau*i/count for i in range(count)]],r,3)
