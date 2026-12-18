"""Common tooling. Cross sections are drafted in mm around each end of the vehicle."""
import bmesh
from math import cos,sin,pi
from mathutils import Vector
from meshkit import mesh,profile,material,bar,lerp,fade,tube

UP=Vector((0,1,0))
SIDES=(-1,1)
paint=material('Pearl','e3e2dc',.231,.34,.89)
carbon=material('Titanium','3d4044',.297,.39,.33)
rubber=material('Satin','18191d',.47,.13)
metal=material('Aluminium','a1a0a0',.266,.84)
_shoulder=profile([(0,0),(.035,.24),(.12,.79),(.26,1.),(.43,.98),(.71,.65),(.94,.148),(1,0)])


def samples(a,b,n):
    return [lerp(a,b,i/n) for i in range(n+1)]


def spline(keys,n):
    funcs=[profile(list(enumerate(column))) for column in zip(*keys)]
    return [tuple(fn(t) for fn in funcs) for t in samples(0,len(keys)-1,(len(keys)-1)*n)]


def fairing(rings,tolerance):
    """Omit a station only when every edge stays within the fit tolerance."""
    if len(rings)<4:
        return rings
    start,end=rings[0],rings[-1]
    span=[b-a for a,b in zip(start,end)]
    length=sum(v.length_squared for v in span)
    worst,split=tolerance*tolerance,None
    if length<1e-9:
        return rings
    for i,ring in enumerate(rings[1:-1],1):
        delta=[p-a for p,a in zip(ring,start)]
        t=sum(d.dot(v) for d,v in zip(delta,span))/length
        error=max((d-v*t).length_squared for d,v in zip(delta,span))
        if error>worst:
            worst,split=error,i
    if split is None:
        return [start,end]
    return fairing(rings[:split+1],tolerance)[:-1]+fairing(rings[split:],tolerance)


def twill(ob,rings):
    """Develop each strip in millimetres. The cloth wraps continuously over
    the rolled edge. Keep the UV join on the underside of the moulding.
    """
    width=len(rings[0])
    distance=[0.]
    cross=[]
    centers=[]
    for ring in rings:
        centers.append(sum(ring,Vector((0,0,0)))/width)
        if len(centers)>1:
            distance.append(distance[-1]+(centers[-1]-centers[-2]).length)
        across=[0.]
        for a,b in zip(ring,ring[1:]+ring[:1]):
            across.append(across[-1]+(b-a).length)
        cross.append(across)
    data=ob.data
    uv=data.uv_layers.new(name='Carbon layup')
    for face in data.polygons:
        if len(face.vertices)>4:
            row=face.vertices[0]//width
            axis=(centers[1]-centers[0] if row==0 else centers[-1]-centers[-2]).normalized()
            side=axis.orthogonal().normalized()
            rise=axis.cross(side)
            for loop in face.loop_indices:
                point=rings[row][data.loops[loop].vertex_index%width]-centers[row]
                uv.data[loop].uv=(point.dot(side)/15,point.dot(rise)/15)
        else:
            seam=any(v%width==width-1 for v in face.vertices)
            for loop in face.loop_indices:
                row,col=divmod(data.loops[loop].vertex_index,width)
                if seam and col==0:
                    col=width
                uv.data[loop].uv=(distance[row]/15,cross[row][col]/15)


def sweep(name,parent,mat,rings):
    """Join a closed mould section at each guided station with hard cut ends."""
    if len(rings)>12:
        rings=fairing(rings,.26 if mat==paint else .38)
    width=len(rings[0])
    verts=[Vector(p)*.001 for ring in rings for p in ring]
    faces=[]
    for j in range(1,len(rings)):
        base=(j-1)*width
        for i in range(width):
            a,b=base+i,base+(i+1)%width
            faces.append((a,b,b+width,a+width))
    faces.extend([tuple(range(width)),tuple(reversed(range(len(verts)-width,len(verts))))])
    ob=mesh(name,parent,mat,verts,faces)
    for p in ob.data.polygons[-2:]:
        p.use_smooth=False
    bm=bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    if mat==carbon:
        twill(ob,rings)
    return ob


def dowel(parent,start,end,radius,mat=metal,name='Boss',n=10,r2=None):
    return bar(name,parent,mat,start*.001,end*.001,radius*.001,n,
               r1=r2*.001 if r2 else None)


def stud(parent,pos,axis,r=6):
    # Black elastomer cup, shouldered screw and inset hexagonal drive.
    normal=axis.normalized()
    dowel(parent,pos-normal*1.7,pos+normal*1.2,r*1.41,rubber,'Cup',8)
    dowel(parent,pos+normal*.83,pos+normal*2.65,r,metal,'Machine screw',8,r*.83)
    dowel(parent,pos+normal*2.54,pos+normal*2.76,r*.402,rubber,'Socket',6)


class Rib:
    def __init__(self,top,base,normal,projection,t,depth=12):
        self.top,self.base,self.n=top,base,normal
        self.projection=projection
        self.t=t
        self.depth=depth
        self.relief=0

    def point(self,v,w=0,h=0):
        return self.top.lerp(self.base,v)+(w+self.relief*_shoulder(v))*self.n+h*UP

    def edge(self,w=0,h=0):
        return self.base+self.n*(self.projection+w)+h*UP


def guide(stock,keys,steps,end,mirror=1):
    """Loft two splines, one against the stock pressing and one on the lip.
    The top guide is projected locally onto the actual triangulated body.
    """
    ribs=[]
    raw=spline(keys,steps)
    lines=[Vector((bx*mirror,by,bz*end)) for tx,tz,ty,bx,bz,by,e in raw]
    for i,(tx,tz,ty,bx,bz,by,e) in enumerate(raw):
        tang=lines[min(i+1,len(lines)-1)]-lines[max(i-1,0)]
        normal=Vector((-tang.z,0,tang.x)).normalized()*(end*mirror)
        target=Vector((tx*mirror,ty,tz*end))
        top=stock.contact(target,normal,19)+normal*1.3
        ribs.append(Rib(top,lines[i],normal,e,i/(len(lines)-1)))
    return ribs


def mould(parent,ribs,mat,name='Rolled apron',rounding=1,seal=True):
    def section(r):
        f=r.point
        depth=min(1.,max(.27,(r.top.y-r.base.y)/62))
        bow=depth*rounding
        return [f(.13,-25),f(.024,-13),f(0,-5),f(.008,-.3),f(.032,1.9),
                f(.12,3.3*bow),f(.49,5.9*bow),f(.798,4.6*bow),
                f(.947,2.2),f(1,.67),f(1,-4,-.9),f(1,-29,-.3)]
    sweep(name,parent,mat,[section(r) for r in ribs])
    if seal:
        path=fairing([[r.top-r.n*1.65+UP*.54] for r in ribs],.23)
        tube('Gasket',parent,rubber,[x[0]*.001 for x in path],.00198,5,caps=True)


def blade(parent,ribs,circuit,foot=53):
    """Rolled blade edge. A broad underside laps under the original return."""
    def section(r):
        f=r.edge
        inside=-r.projection-foot
        h=r.depth
        return [f(inside,-3),f(inside+5,-.35),f(-7,1.23),f(-1.7,.7),
                f(.05,-.85),f(-.04,-h+3.14),f(-2.1,-h+.53),
                f(-7.4,-h),f(inside+7,-h+1.92),f(inside,-h+3.37)]
    sweep('Splitter' if circuit else 'Edge return',parent,carbon,[section(r) for r in ribs])


def fence(parent,ribs,heights,*,lean=7,mat=carbon,bolts=True):
    """A thin rolled endplate seated on the upper lip of the tray."""
    upper=profile(heights)
    width=heights[-1][0]-heights[0][0]
    def shape(r,q):
        height=upper(heights[0][0]+q*width)
        def pt(v,w=0,y=0):
            return r.edge(-4+w+v*height*lean*.001,-2+v*height+y)
        return [pt(0,-4),pt(.02,2),pt(.07,3.7),pt(.64,4.2),
                pt(1,3.6,-2.4),pt(1,2.3,-.5),pt(1,.2,.3),pt(1,-2.4,-.4),
                pt(1,-3.9,-2.14),pt(.53,-3.8),pt(.08,-4.3)]
    sweep('Turned endplate',parent,mat,[shape(r,i/(len(ribs)-1)) for i,r in enumerate(ribs)])
    if bolts:
        for r in (ribs[len(ribs)//3],ribs[2*len(ribs)//3]):
            stud(parent,r.edge(.25,12),r.n,4.4)
