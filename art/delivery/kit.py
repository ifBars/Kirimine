"""Truck components in metres, X across, Y high and +Z forwards."""
import sys
from math import cos,sin,pi,sqrt,hypot,atan2
from pathlib import Path
import bpy
from mathutils import Vector, Euler
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'art'))
import meshkit as m
from meshkit import profile,lerp,clamp,fade,xyz
HERE=ROOT/'art'/'delivery'
QA=HERE/'.qa'
QA.mkdir(exist_ok=True)
DRAFT='--draft' in sys.argv
QUICK=DRAFT or '--quick' in sys.argv
TAU=2*pi

# One Blender shader per pigment. Their common physical finishes are combined
# for the game. The GLB carries each pigment and its contact shadow per vertex.
surfaces={
    'Enamel':(.298,.126,.33,1.),
    'Trim':(.576,.042,0.,1.),
    'Rubber':(.79,0.,0.,1.),
    'Zinc':(.345,.69,.067,1.),
    'Lens':(.19,.256,.33,1.),
    'Glass':(.145,.28,.06,.455),
}
paints={}
def paint(name,hue,finish='Trim'):
    rough,metal,coat,alpha=surfaces[finish]
    mat=m.material(name,hue,rough,metal,coat,alpha=alpha)
    mat['surface']=finish
    paints[name]=mat
    return mat
WHITE=paint('Porcelain white','D6DBD6','Enamel')
RIM=paint('Pressings','AEBCBA','Enamel')
SEAM=paint('Pinch weld','424746')
BLACK=paint('Graphite','262B2E')
SKIN=paint('Bumper grey','3D4246')
SHADE=paint('Recess','101316','Rubber')
SEAL=paint('Window seals','131619','Rubber')
TYRE=paint('Road rubber','1E2122','Rubber')
HARD=paint('Zinc plated','AAB1AF','Zinc')
DULL=paint('Hot rolled','586261','Zinc')
BRIGHT=paint('Mirror silver','D8E2E1','Zinc')
GLASS=paint('Green tinted','435763','Glass')
PALE=paint('Prismatic clear','BAC7C0','Lens')
AMBER=paint('Indicator','F1871E','Lens')
STOP=paint('Reflector red','BE1F14','Lens')
YELLOW=paint('Registration ochre','F9CB37','Enamel')
BROWN=paint('Steel patina','876749')
DECK=paint('Scuffed ribs','83918C','Trim')
SLATE=paint('Seat cloth','484E52','Rubber')
LITE=paint('Headlining','91999B')
GREEN=paint('Truck cover','306960','Rubber')
CORD=paint('Hemp','B49A72','Rubber')
CRATE=paint('Tea crates','157B88')
GOLD=paint('Bottle crates','DE8D29')

root=m.joint('Delivery')
def group(name,parent=root):
    return m.joint(name,parent)
def block(parent,name,mat,p,d,r=0,steps=1,angles=(0,0,0)):
    # The pressed edge is visible on larger trim. Tiny laths and the long
    # concealed faces of the cargo dividers can share a plain section.
    if r<.0055 and (min(d)<.0181 or max(d)<.08):r=0
    return m.block(name,parent,mat,p,d,r,angles,steps)
def rod(parent,name,mat,a,b,r,n=8,r1=None):
    return m.bar(name,parent,mat,a,b,r,n,r1)
def tube(parent,name,mat,pts,r,n=6,loop=False,cap=False):
    return m.tube(name,parent,mat,pts,r,n,loop,cap)
def boxbeam(parent,name,mat,a,b,width,depth,r=0):
    # Extrude a rectangular strut along the line AB.
    a,b=Vector(a),Vector(b)
    rot=(b-a).to_track_quat('Z','Y').to_euler()
    return block(parent,name,mat,(a+b)*.5,(width,depth,(a-b).length),r,angles=rot)
def mesh(parent,name,mat,vs,fs,smooth=True):
    return m.mesh(name,parent,mat,vs,fs,smooth)
def grid(parent,name,mat,nu,nv,fn,flip=False):
    return m.grid(name,parent,mat,nu,nv,fn,flip)
def prism(parent,name,mat,lo,hi,r=0,steps=1):
    # Winding inferred from the first loop and extrusion direction.
    n=len(lo)
    normal=sum((Vector(lo[j-1]).cross(Vector(lo[j])) for j in range(n)),Vector())
    if normal.dot(Vector(hi[0])-Vector(lo[0]))<0:lo,hi=lo[::-1],hi[::-1]
    f=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    for i in range(n):
        j=(i+1)%n
        f.append((i,j,j+n,i+n))
    return m.bevel(mesh(parent,name,mat,lo+hi,f,False),r,steps)
def strip(parent,name,mat,loops,flip=False,closed=False,smooth=True):
    n=len(loops[0])
    assert all(len(row)==n for row in loops)
    vs=[p for row in loops for p in row]
    faces=[]
    for j in range(1,len(loops)):
        for i in range(n if closed else n-1):
            a=(j-1)*n+i
            b=(j-1)*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    if flip:faces=[f[::-1] for f in faces]
    return mesh(parent,name,mat,vs,faces,smooth)
def roundpath(x0,y0,x1,y1,r,n=3):
    pts=[]
    for i,(x,y) in enumerate(((x1-r,y1-r),(x0+r,y1-r),(x0+r,y0+r),(x1-r,y0+r))):
        for j in range(n+1):
            a=.5*pi*(i+j/n)
            pts.append((x+r*cos(a),y+r*sin(a)))
    return pts
def diskX(parent,name,mat,side,x,y,z,r,thick,n=16):
    return rod(parent,name,mat,(side*(x-thick/2),y,z),(side*(x+thick/2),y,z),r,n)
def latheX(parent,name,mat,side,base,profile,n=28,flat=0):
    # Axis-outset, radius pairs from inboard to outboard along the outer skin.
    x,y,z=base
    loops=[]
    for u,r in profile:
        row=[]
        for i in range(n):
            a=TAU*i/n
            h=y+r*cos(a)
            row.append((side*(x+u),max(flat,h) if flat else h,z+r*sin(a)))
        loops.append(row)
    return strip(parent,name,mat,loops,side<0,True)
def contour(parent,name,mat,x,y,z,w,h,r,t,steps=3,bevel=0):
    curve=roundpath(x-w/2,y-h/2,x+w/2,y+h/2,r,steps)
    return prism(parent,name,mat,[(u,v,z-t/2) for u,v in curve],[(u,v,z+t/2) for u,v in curve],bevel)
