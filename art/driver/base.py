"""Driver geometry in game coordinates. The model uses the Tsuru seating position at rest."""
from meshkit import *
from math import sqrt

SIDES = (-1, 1)
CENTER = .36
HEEL = .277
HELMET = (.36,1.068,.232)
WHEEL = Vector((.36,.743,-.226))
RADIUS = .153
ANGLE = .22

dark = material('Suit', '262832', .83)
trim = material('Stretch', '14151b', .84)
weave = material('Webbing', '8e1515', .76)
red = material('SignalRed', 'db251a', .66)
piping = material('IvoryThread', 'ece6d6', .73)
foam = material('RubberSeal', '101219', .48)
silver = material('Hardpoints', 'adb1b3', .28, .83)
helmet = material('Enamel', 'efede1', .236, .19, .68)
visor = material('SmokeMirror', '14212d', .119, .65, .92)
lining = material('Grip', '383b43', .72)
leather = material('Gauntlet', 'b5241e', .79)
suede = material('Suede', '24262c', .89)
shadow = material('Seam', '0c0c10', .92)
cord = material('Lacing', 'a9a69e', .7)
velvet = material('Gusset', '600d10', .86)
flame = material('Overlock', 'f1452e', .71)
copper = material('Amber', 'f28e24', .39, .25)
root = joint('Pilot')
suit = joint('Uniform', root)
head = joint('Helmet', root, HELMET)


def axis(s):
    return 'L' if s<0 else 'R'


def smooth(x, exponent=.78):
    return math.copysign(abs(x)**exponent,x)


def samples(lo,hi,n):
    return [lerp(lo,hi,i/n) for i in range(n+1)]


def tailored(name,parent,mat,points,faces):
    """Remove unused pattern points left inside a cutout or inseam."""
    used=sorted({i for face in faces for i in face})
    mapping={i:j for j,i in enumerate(used)}
    return mesh(name,parent,mat,[points[i] for i in used],
                [tuple(mapping[i] for i in face) for face in faces])


def band(name, parent, mat, rows, fn, n=24, reverse=False, bottom=False, top=False):
    """Cut a garment from closed cross sections, with optional flat end caps."""
    vertices = [fn(i*pi*2/n,data) for data in rows for i in range(n)]
    faces = []
    for k in range(len(rows)-1):
        for i in range(n):
            a, b = k*n+i,k*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    if bottom:
        faces.append(tuple(reversed(range(n))))
    if top:
        faces.append(tuple(range(len(vertices)-n,len(vertices))))
    if reverse:
        faces = [f[::-1] for f in faces]
    obj=mesh(name,parent,mat,vertices,faces)
    if bottom:
        obj.data.polygons[-1-int(top)].use_smooth=False
    if top:
        obj.data.polygons[-1].use_smooth=False
    return obj


def grip(s):
    return WHEEL+Vector((s*RADIUS*cos(ANGLE),RADIUS*sin(ANGLE),0))


def turn(s,x,y,z):
    return Vector((s*(x*cos(ANGLE)-y*sin(ANGLE)),x*sin(ANGLE)+y*cos(ANGLE),z))


def softbox(name,parent,mat,p,dimensions,bevel_width,angles=(0,0,0)):
    ob = block(name,parent,mat,p,dimensions,bevel_width,angles,2)
    for f in ob.data.polygons:
        f.use_smooth=True
    return ob
