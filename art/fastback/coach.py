"""Cabin dies and trim. Dimensions are millimetres in the vehicle frame."""
from form import *


def mm(x, y, z):
    return Vector((x*.001, y*.001, z*.001))


def rail(name, parent, mat, pts, radius, n=5, closed=False):
    return curve(name, parent, mat, [mm(*p) for p in pts], radius*.001, n, closed)


def pad(name, parent, mat, center, size, bevel=0, angles=(0,0,0), steps=2):
    part = block(name, parent, mat, mm(*center), mm(*size), bevel*.001, angles, steps)
    if bevel:
        for face in part.data.polygons:
            face.use_smooth = True
    return part


def join_sections(name, parent, mat, lines, *, solid=False, close=False, reverse=False, flat=False):
    """Loft along open or closed stations with optional end caps."""
    rows = [[mm(*p) for p in row] for row in lines]
    n = len(rows[0])
    verts = [p for row in rows for p in row]
    faces = []
    for j in range(1, len(rows)):
        a, b = (j-1)*n, j*n
        for i in range(n if close else n-1):
            k = (i+1) % n
            faces.append((a+i, a+k, b+k, b+i))
    if solid:
        faces.extend((tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))))
    if reverse:
        faces = [tuple(reversed(face)) for face in faces]
    obj = mesh(name, parent, mat, verts, faces, not flat)
    if solid:
        for face in obj.data.polygons[-2:]:
            face.use_smooth = False
    return obj


def outline(w, h, r, n=3):
    # A distinct vertex at each tangent keeps the straight edges flat.
    r = min(r, w*.494, h*.494)
    return [(sx*(w*.5-r)+r*cos(a), sy*(h*.5-r)+r*sin(a))
            for j, (sx, sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
            for a in steps(j*pi*.5,(j+1)*pi*.5,n)]


def bezel(name, parent, mat, origin, whr, profile, n=3, cap=False, transform=None):
    """Profile of (inset, depth) around a radiused rectangular opening."""
    x, y, z = origin
    w, h, r = whr
    if not transform:
        transform = lambda a,b,c:(a,b,c)
    rows = [[transform(x+u,y+v,z+depth)
             for u,v in outline(w-2*i, h-2*i, max(.8, r-i), n)] for i,depth in profile]
    return join_sections(name,parent,mat,rows,solid=cap,close=True)


def spun(name,parent,mat,p,profile,n=24,cap=False,transform=None):
    x,y,z = p
    if not transform:
        transform=lambda a,b,c:(a,b,c)
    rows = [[transform(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n),z+d)
             for i in range(n)] for r,d in profile]
    return join_sections(name,parent,mat,rows,solid=cap,close=True)


def stitch(name,parent,mat,pairs,width):
    """Separate flat-topped threads with a tapered return at each end."""
    verts, faces = [], []
    for a,b,side in pairs:
        a,b = mm(*a),mm(*b)
        d = mm(*side).normalized()*width*.0005
        start = len(verts)
        verts.extend((a-d,a+d,b+d,b-d))
        faces.append(tuple(range(start,start+4)))
    return mesh(name,parent,mat,verts,faces,False)


def flat_detail(name, parent, mat, panels):
    verts,faces=[],[]
    for panel in panels:
        lo=len(verts)
        verts.extend(mm(*p) for p in panel)
        faces.append(tuple(range(lo,len(verts))))
    return mesh(name,parent,mat,verts,faces,False)

