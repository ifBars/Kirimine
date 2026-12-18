"""Original hard-surface tooling for rims. Dimensions in mm, +X outwards."""
from math import asin, cos, hypot, pi, sin, atan2, sqrt
from meshkit import Vector, material, mesh, joint, lerp, fade, clamp, profile
from mathutils import Matrix


TAU = 2*pi
STEPS = 60
nickel = material('Chrome', 'e0e0dc', .146, .93, .13)
steel = material('Steel', '7e8289', .347, .75)
shadow = material('Shutline', '16171b', .55, .11)
satin = material('Titanium', '45474e', .291, .77)
alloy = material('Aluminium', 'b9bec3', .265, .84)
crimson = material('Caliper','b81f16', .37, .24, .32)
blue = material('Cobalt','21558d', .226, .66, .48)
gold = material('Gold','cfaa6a', .293, .75)
lacquer = {
    'Kiri':material('KiriFace','92949a', .225, .84, .44),
    'Kumo':material('KumoFace','c69c5b', .3, .72, .23),
    'Shiro':material('ShiroFace','f6f4ed', .324, .23, .57),
    'Raika':material('RaikaFace','585c62', .26, .74, .34),
}


def polar(r,a,x):
    return Vector((x,r*cos(a),r*sin(a)))


def spacing(a, b, n):
    return [lerp(a,b,i/n) for i in range(n+1)]


class Casting:
    """Join adjacent radial patches along common edges before smoothing."""
    def __init__(self, label, owner, finish):
        self.label = label
        self.owner = owner
        self.finish = finish
        self.verts, self.faces, self.table, self.hard = [],[],{},[]

    def point(self, coord):
        key = tuple(round(v,4) for v in coord)
        if key not in self.table:
            self.table[key] = len(self.verts)
            self.verts.append(Vector(coord)*.001)
        return self.table[key]

    def polygon(self, seq, flat=False, flip=False):
        face = tuple(dict.fromkeys(seq))
        if len(face)<3:
            return
        if flat:
            self.hard.append(len(self.faces))
        self.faces.append(face[::-1] if flip else face)

    def loft(self, sections, *, flip=False, wrap=True, cap=False, flat=False):
        last=None
        for points in sections:
            row = [self.point(coord) for coord in points]
            if last is None:
                if cap and cap!='front':
                    self.polygon(row,True,not flip)
            else:
                assert len(row) == len(last)
                for i in range(len(row) if wrap else len(row)-1):
                    j=(i+1)%len(row)
                    self.polygon((last[i],last[j],row[j],row[i]),flat,flip)
            last = row
        if cap:
            self.polygon(last,True,flip)

    def finish_mesh(self):
        ob=mesh(self.label,self.owner,self.finish,self.verts,self.faces)
        for i in self.hard:
            ob.data.polygons[i].use_smooth=False
        return ob


def spun(label,parent,mat,sections,*,n=STEPS,origin=(0,0,0),angle=0,cap=False,flat=False,reverse=False):
    """Turn a profile of (radius, axial distance) about a local wheel axis."""
    p = Vector(origin)
    lathe = Casting(label,parent,mat)
    rows = [[polar(r,TAU*i/n+angle,x)+p for i in range(n)] for r,x in sections]
    # Ordinary open barrels run from the inside out. Filled fasteners run
    # from back to front with an outward-facing rim and a flat driving face.
    lathe.loft(rows,flip=reverse if cap else not reverse,cap=cap,flat=flat)
    return lathe.finish_mesh()


def logo(parent,x,mat,scale=1.,angle=0):
    """Two nested arrowheads encircle an unpainted slot on each centre disc."""
    q=Matrix.Rotation(angle,3,'X')
    label=Casting('Kite inlay',parent,mat)
    for sign in (-1,1):
        points=[(0,1.8),(13,sign*2.8),(4,sign*13),(-12,sign*9.8),(-3,sign*7.6)]
        points[0]=(0,sign*1.8)
        label.polygon([label.point(q@Vector((x,y*scale,z*scale))) for y,z in points],True,sign<0)
    return label.finish_mesh()


def stamp(parent,mat,label,height,angle,radius,width=4.6,size=6.7,line=.93,*,casting=None):
    """Hand-cut letter dies projected onto the wheel face, reading around the arc."""
    shapes={
        'A':[[(0,0),(.48,1),(.56,1),(1,0)],[(.2,.38),(.8,.38)]],
        'H':[[(0,0),(0,1)],[(0,.51),(1,.51)],[(1,0),(1,1)]],
        'I':[[(.5,0),(.5,1)]],
        'K':[[(0,0),(0,1)],[(0,.38),(.96,1)],[(.33,.59),(1,0)]],
        'M':[[(0,0),(0,1),(.5,.37),(1,1),(1,0)]],
        'O':[[(.25,0),(0,.22),(0,.79),(.21,1),(.79,1),(1,.79),(1,.22),(.78,0),(.25,0)]],
        'R':[[(0,0),(0,1),(.74,1),(1,.82),(1,.66),(.75,.5),(0,.5)],[(.42,.5),(1,.0)]],
        'S':[[(1,.97),(.24,.99),(0,.81),(0,.68),(.21,.54),(.78,.46),(1,.31),(.96,.13),(.72,.01),(0,0)]],
        'U':[[(0,1),(0,.21),(.2,0),(.8,0),(1,.24),(1,1)]],
        '1':[[(.1,.77),(.49,1),(.49,.01)]],
        '7':[[(0,1),(1,1),(.35,.0)]],
        'X':[[(0,0),(1,1)],[(0,1),(1,0)]],
        '9':[[(.1,0),(.82,0),(.99,.22),(.99,.81),(.77,1),(.18,1),
              (0,.81),(0,.63),(.18,.48),(1,.48)]],
    }
    die=Casting(label+' stamp',parent,mat)
    # On a split spoke the turn into each rib means that the triangulated
    # casting and the original radial profile can differ at the die corners.
    # Intersect the real surface before raising the lettering.
    if casting:
        from mathutils.bvhtree import BVHTree
        geometry=casting.data
        geometry.calc_loop_triangles()
        tree=BVHTree.FromPolygons([p.co for p in geometry.vertices],
                                  [f.vertices[:] for f in geometry.loop_triangles],all_triangles=True)
    def locate(p):
        r=radius+p.y
        q=polar(r,angle-p.x/r,height(r)+.41)
        if casting:
            hit=tree.ray_cast((.25,-.001*q.z,.001*q.y),(-1,0,0))[0]
            assert hit and abs(hit.x*1000-q.x)<1.5
            q.x=hit.x*1000+.36
        return q
    for i,letter in enumerate(label):
        offset=(i-(len(label)-1)*.5)*width*1.38
        def coord(x,y):
            return Vector((offset+(x-.5)*width+.17*y*size,(y-.5)*size))
        for path in shapes[letter]:
            for a,b in zip(path,path[1:]):
                p,q=coord(*a),coord(*b)
                tangent=(q-p).normalized()
                n=Vector((-tangent.y,tangent.x))*(.5*line)
                p-=tangent*(.27*line)
                q+=tangent*(.27*line)
                die.polygon([die.point(locate(v)) for v in (p-n,q-n,q+n,p+n)],True)
    return die.finish_mesh()


def disk(label,parent,mat,origin,r,n):
    area=Casting(label,parent,mat)
    area.polygon([area.point(Vector(origin)+polar(r,i*TAU/n,0)) for i in range(n)],True)
    return area.finish_mesh()


def stem(parent, angle, r, x):
    """Valve below the outer lip, inclined to allow a pump to fit the cap."""
    def part(name,mat,rows,n):
        component=Casting(name,parent,mat)
        def point(radius,d,i):
            # Keep even the forward-facing racing valve inside the sidewall.
            axial=.844 if x<99 else .31
            radial=sqrt(1.-axial**2)
            p=polar(r-radial*d,angle,x+axial*d)
            circum=TAU*i/n
            return p+polar(radius*cos(circum),angle+pi/2,0)+polar(-axial*radius*sin(circum),angle,-radial*radius*sin(circum))
        component.loft([[point(a,b,i) for i in range(n)] for a,b in rows],cap=True)
        component.finish_mesh()
    part('Sealing grommet',shadow,[(7,-3),(7,1),(6,3)],12)
    part('Valve',nickel,[(4.3,1),(3.7,14)],10)
    part('Valve cap',satin,[(4.5,12),(4.5,19),(4,20)],10)


def socket_disc(parent,mat,height,x_cap,*,accent=None,base_angle=0.):
    """Five recessed lug pockets on 114.3 mm PCD. A bevel follows each bore."""
    web=Casting('Bolt circle',parent,mat)
    center = 57.15
    # A machined, flat bolt pad avoids the radiating highlights that appear
    # if the deeply countersunk lug seats are pressed into a continuous dish.
    plane=height(center)
    for j in range(5):
        a=TAU*j/5+base_angle
        # The perimeter shares its radial rows with the next machined sector.
        outer=[polar(73.5,a+t,plane) for t in spacing(-pi/5,pi/5,10)]
        outer+=[polar(r,a+pi/5,plane) for r in (58,47)]
        outer+=[polar(37.5,a+t,plane) for t in spacing(pi/5,-pi/5,6)]
        outer+=[polar(r,a-pi/5,plane) for r in (47,58)]
        p=polar(center,a,0)
        # The projected rays preserve the order of vertices around each round
        # pocket. The lacquer turns inward before the deeply recessed nut.
        rays=[atan2(pt.z-p.z,pt.y-p.y) for pt in outer]
        def bore(rad,descend):
            ring=[]
            for t in rays:
                pt=p+polar(rad,t,0)
                pt.x=plane-descend
                ring.append(pt)
            return ring
        web.loft([outer,bore(14.2,.22),bore(12.2,1.32),bore(11.3,3.1),
                  [p+polar(11.1,t,59.8) for t in rays]])
        disk('Nut seat',parent,shadow,p+Vector((60.2,0,0)),11.8,12)
        spun('Hex lug',parent,accent or nickel,[(8.7,60),(8.7,78.7),(7.2,80.2),
             (4.64,80.2),(4.64,77.7)],origin=p,n=6,angle=.29*j,flat=True,reverse=True)
        disk('Hollow core',parent,shadow,p+Vector((77.9,0,0)),5.15,8)
    web.finish_mesh()
    # The rear pad clears both the Kaido rotor and the Tsuru's thicker bell.
    spun('Mounting pad',parent,satin,[(36,43),(36,59.5),(68.8,59.5),(74.8,71.5),
         (74.8,43),(36,43)],n=24)
    upper=height(75.5)
    spun('Dish chamfer',parent,mat,[(71.7,plane-.37),(72.9,plane+.24),(73.54,plane+1.7),
         (74.3,upper-.65),(75.5,upper+.28),(77,height(77)-.31)],n=50)
    spun('Centre counterbore',parent,mat,[(33,63),(34,x_cap-6),(35,x_cap-3),
         (37.5,plane+.18),(39.5,plane-1.1)],n=28)
    spun('Centre button',parent,shadow,[(35.3,60),(35.3,x_cap-2),(33.8,x_cap)],n=24,cap=True)
    spun('Cap edge',parent,nickel,[(29.5,x_cap-.8),(30.2,x_cap+.6),
         (31.5,x_cap+1.1),(32.6,x_cap+.8),(33.3,x_cap-.65)],n=28)


def barrel(parent):
    # Both tyres overlap the seat. The flat sides between stations leave
    # over 198 mm of free radius around the larger brake.
    spun('Flow formed hoop',parent,steel,[(219,-112),(211,-114),(201,-111),
         (200,-104),(199,68),(218,94),(219,-112)],n=48)


def flange(parent,mat,r_inner,x_inner,*,deep=False,line=False):
    if deep:
        spun('Stepped lip',parent,nickel,[(r_inner,68),(r_inner,x_inner),(r_inner+3,x_inner+2.6),
             (r_inner+6,x_inner+3.2),(r_inner+9,x_inner+6),(202,96),(206,97),
             (209,102),(213,110),(217,114),(223,114),(227,111),(218,94)])
        spun('Polished reveal',parent,satin,[(204.3,96.96),(206.2,97.65)])
    else:
        spun('Forged lip',parent,mat,[(r_inner,68),(r_inner,x_inner),
             (r_inner+5,x_inner+1.8),(212,107),(215,111.4),(219,114),
             (224,114.1),(226,112.7),(227,109),(218,94)])
        if line:
            spun('Diamond turn',parent,nickel,[(216,112),(219,114.4),(222,114.5),(224,113.95)])
