"""Tapered rear undertray, outlet fairing and longitudinal vanes."""
from sections import *


def fin(parent,name,x,stations,taper,thickness):
    def ring(row):
        z,low,high,skew=row
        center=x+skew*(1 if x>0 else -1)
        # Cover the wide factory vanes, then reduce to a thin trailing edge.
        edge=lerp(thickness,min(5.2,thickness),fade(stations[-1][0]-44,stations[-1][0],z))
        def point(q,y):
            return Vector((center+q*edge+(high-y)*taper,y,z))
        return [point(-.75,low),point(.75,low),point(1,low+2.04),point(1,high-2.4),
                point(.75,high),point(-.75,high),point(-1,high-2.4),point(-1,low+2.04)]
    sweep(name,parent,carbon,[ring(row) for row in stations])


def diffuser(parent,stock,circuit):
    fast=stock.fastback
    width=352 if fast else 298
    center=2157 if fast else 2223
    face=Vector((0,0,1))
    ribs=[]
    for i in range(23):
        q=i/11-1
        x=q*width
        ytop=(245 if fast else 201)-q*q*(20 if fast else 11)
        if circuit:
            ytop+=(22 if fast else 41)*(1.-.53*q*q)
        stock_z=(2144 if fast else 2199)-(23 if fast else 10)*q*q
        upper=stock.contact(Vector((x,ytop,stock_z)),face,34)+face*2
        lip_y=(156 if circuit else 137)-q*q*(24 if circuit else 16)
        lip_z=center+19-(24 if fast else 12)*q*q
        toe=Vector((x,lip_y,lip_z))
        rib=Rib(upper,toe,face,(54 if circuit else 20)-5*q*q,i/22,15 if circuit else 11)
        if circuit and not fast:
            # A 24 mm step separates the bumper paint and the original
            # graphite valance. Wrap over the return at the two end stations.
            rib.relief=16+15*q*q
        ribs.append(rib)
    mould(parent,ribs,rubber,'Diffuser sill',.77,False)
    # Slim lip with a raised centre, tapered outer channels and a continuous
    # return underneath. The outlet is wider toward each inner wheel.
    def scoop(r):
        x=r.base.x
        y=r.edge().y
        z=r.edge().z
        def p(depth,h,s=1.):
            return Vector((x*s,h,depth))
        return [p(center-274,94,.89),p(center-242,96,.90),p(center-127,106,.938),
                p(z-73,y-18,.985),p(z-19,y-1),p(z-7,y+.64),p(z-2,y+.5),
                p(z,y-1.85),p(z-.6,y-8),p(z-3,y-11),p(z-7,y-13),
                p(z-43,y-25,.99),p(center-114,94,.944),p(center-248,85,.90),p(center-274,86,.89)]
    sweep('Discharge ramp',parent,carbon,[scoop(r) for r in ribs])
    # An outward rolled upper bead catches the sky just below the registration.
    def stip(r):
        return [r.point(q,n) for q,n in ((.016,-6),(.035,2),(.083,5.3),(.148,6.12),(.194,1.25),(.18,-4))]
    sweep('Discharge frame',parent,carbon if circuit else paint,[stip(r) for r in ribs])
    if circuit:
        # Thin polished fold on the rear-facing edge of the floor. The
        # radius and lower return carry a small highlight under the bumper.
        def edge(r):
            return [r.edge(d,h) for d,h in ((-1.,-.7),(1.,-1.1),(2.,-2.7),
                   (2.1,-5.2),(.8,-6.7),(-1.1,-7.6),(-2.8,-4.1))]
        sweep('Rolled wear strip',parent,metal,[edge(r) for r in ribs])
        # A shallow upper overhang carries the four mounting tabs. Short
        # paired return flanges cast a shadow against the matte centre.
        def visor(r):
            return [r.point(v,d) for v,d in ((.08,1.),(.097,9.),(.13,11.7),(.164,11.),
                    (.19,7.),(.174,2.3),(.119,-2.))]
        sweep('Outlet brow',parent,carbon,[visor(r) for r in ribs])
    for sign in SIDES:
        for j,x in enumerate((86,254) if fast else (79,236)):
            d=center+(76 if circuit else 41)-(12 if fast else 5)*j
            # A shallow keel under the rear floor continues the factory fins.
            station=[
                (center-256,85,99,0),
                (center-195,81,107,0),
                (center-95,77,113,0),
                (center-28,76,130,0),
                (center-6,77,141,0),
                (d-17,82 if circuit else 87,(159 if circuit else 142)-12*j,5 if circuit else 0),
                (d-2,88 if circuit else 91,(159 if circuit else 142)-12*j,7 if circuit else 0),
                (d+5,98 if circuit else 95,(157 if circuit else 139)-12*j,8 if circuit else 0),
                (d+8,108 if circuit else 102,(151 if circuit else 136)-12*j,8 if circuit else 0)]
            fin(parent,'Diffuser keel',sign*x,station,0,10.6 if j or fast else 7.15)
        if circuit:
            # The outboard fences stop short of the tow loop and exhaust cutout.
            exit=center+(50 if fast else 61)
            fin(parent,'Outlet flank',sign*(width-6),[
                (center-170,88,107,-31),(center-56,79,137,-19),
                (center-19,78,176,-9),(center+8,78,190,-4),
                (exit-17,81,180,0),(exit,88,164,0),
                (exit+9,106,159,1),(exit+11,128,151,1)],sign*.027,6.1)
            for i in (4,9):
                b=ribs[11+sign*i]
                # Rubber-isolated stand-off through the upper return.
                mount=b.point(.57,5.2)
                dowel(parent,mount-face*4.2,mount+face*2.,8.4,carbon,'Flanged bush',12,7.5)
                stud(parent,mount+face*1.7,face,5.3)
