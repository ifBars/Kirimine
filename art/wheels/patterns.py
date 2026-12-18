"""Punched monoblock windows, split forgings and crossed web patterns."""
from foundry import *


def casting_window(part, count, start, stop, height, data, *, side_samples, arcs,
                   twist=lambda r:0, half=None, fork=False, slope=0):
    """Build the radiused negative space between spokes.

    Each sector runs from the hub to the turned shoulder. Its outer borders
    coincide with the adjacent sectors. Successive inner loops describe the
    rounded cut edge, the throat and a small back bevel. No opaque cut decals.
    """
    if not half:
        half=lambda r:pi/count
    for i in range(count):
        center=(i+(.0 if fork else .5))*TAU/count
        def edge(r,theta,b,add):
            azimuth=center+twist(r)+b*theta
            return polar(r,azimuth,add)
        def loop(lo,hi,shoulder,depth):
            # Trace up the counterclockwise arc, return down the flank
            # and follow the shorter inner arc back to the sector boundary.
            def sample(q,b):
                r=lerp(lo,hi,q)
                width=half(r)
                if shoulder:
                    reduction=min(width-.022,asin(min(.97,shoulder(r,q)/r)))
                    width-=reduction
                x=depth(r,q)
                if slope:
                    x+=slope*(1.-b*b)*sin(q*pi)
                return edge(r,width,b,x)
            line=[sample(1,t) for t in spacing(-1,1,arcs)]
            line.extend(sample(q,1.) for q in reversed(side_samples[1:-1]))
            line.extend(sample(0,t) for t in spacing(1,-1,arcs))
            line.extend(sample(q,-1.) for q in side_samples[1:-1])
            return line
        lip=lambda r,t:height(r)
        reverse=lambda r,t:67.1+1.5*fade(72,118,r)
        boundary=loop(start,stop,None,lip)
        rows=[boundary]
        for lo,hi,w,d in data:
            rows.append(loop(lo,hi,w,d if callable(d) else lambda r,t:height(r)-d))
        rows.append(loop(start,stop,None,reverse))
        part.loft(rows)


def punch(low,high,width,rounding,bevel):
    def cut(inset):
        def shoulder(r,q):
            at_end=abs(2*q-1)
            return width(r,q)+inset+rounding*(.85*at_end**19+.15*at_end**4)
        return shoulder
    return [(low,high,cut(0),.04),
            (low+.39*bevel,high-.39*bevel,cut(.39*bevel),.124*bevel),
            (low+.82*bevel,high-.82*bevel,cut(.82*bevel),.48*bevel),
            (low+bevel,high-bevel,cut(bevel),bevel),
            (low+bevel+1,high-bevel-1,cut(bevel+1),lambda r,t:69.8)]


def kiri(owner,mat):
    top=profile([(37,78),(56,75),(69,77),(75,80.4),(101,85.5),
                 (134,86.5),(165,83.6),(184,80.2)])
    start,stop=73.5,184.
    def twist(r):
        return .092*fade(start,stop,r)
    def w(r,q):
        return 21.6+4.9*q+6.7*abs(q*2-1)**2
    p=Casting('Swept five arm disc',owner,mat)
    casting_window(p,5,start,stop,top,punch(85,178,w,10.2,4.45),
                   side_samples=(0,.016,.043,.119,.31,.53,.72,.91,.958,.986,1),
                   arcs=12,twist=twist)
    p.finish_mesh()
    socket_disc(owner,mat,top,82,accent=gold,base_angle=pi/5)
    flange(owner,mat,stop,top(stop),deep=True)
    spun('Kiri centre',owner,satin,[(29,80),(28,83.5),(24,84.6)],n=36,cap=True)
    logo(owner,85,nickel,1.14,.06)
    stamp(owner,satin,'KIRI',top,twist(126)+.047,126,5.05,7.7,1.23)
    stamp(owner,satin,'17X9',top,TAU*.6+twist(129)+.041,129,4.5,6.4,1.05)
    # A machined scallop follows each swept blade. The cut changes from
    # narrow at the hub to broader near the outer shoulder.
    for i in range(5):
        a=i*TAU/5
        def mark(r,b):
            t=(r-94)/71
            width=.55+1.25*sin(t*pi)
            return polar(r,a+twist(r)-(11+width*b)/r,top(r)+.36)
        stripe=Casting('Diamond cut spine',owner,alloy)
        stripe.loft([[mark(r,b) for r in spacing(94,165,9)] for b in (-1,1)],wrap=False)
        stripe.finish_mesh()
    stem(owner,pi/5+.16,192,88)


def shiro(owner,mat):
    top=profile([(37,79),(55,75.8),(69,83),(76,89),(93,97.1),
                 (116,100),(162,103.7),(183,104.5),(205,104)])
    p=Casting('Tarmac casting',owner,mat)
    casting_window(p,6,73.5,205,top,punch(88,196,lambda r,t:20+6*t+3*(t*2-1)**2,11.1,5.85),
                   side_samples=(0,.015,.05,.129,.229,.41,.67,.84,.93,.975,1),arcs=10)
    p.finish_mesh()
    socket_disc(owner,mat,top,82.5,accent=satin)
    flange(owner,mat,205,top(205))
    spun('Blue cap',owner,blue,[(29.9,81),(28.7,85),(26,89),(23,89.4)],n=36,cap=True)
    logo(owner,90,nickel,1.17)
    stamp(owner,satin,'SHIRO',top,pi/3,116,5.1,7.7,1.29)
    stamp(owner,satin,'17X9',top,4*pi/3,137,4.65,6.4,1.1)
    stem(owner,pi/6,200,102)
    # Two colour-filled cast marks on one spoke enable the wheel to be
    # read in strobing light. The white centre stays clear of both lug rows.
    for i in range(2):
        red=Casting('Inspection band',owner,crimson)
        red.loft([[polar(r,pi/3+(q+.29*(r-152))/r,top(r)+.42)
                   for r in spacing(137+i*12,144+i*12,3)]
                  for q in (-18,18)],wrap=False)
        red.finish_mesh()


def raika(owner,mat):
    top=profile([(37,74),(54,73),(71,78.2),(84,81),(99,83.6),(123,91.2),
                 (159,104.7),(178,109),(193,111.4),(204,110.9)])
    start,joint,stop=73.5,100,204
    def split(r):
        return max(0,r-joint)/(stop-joint)*pi/10
    def half(r):
        return pi/5-split(r)
    def width(r,t):
        return 8.2+8*fade(121,75,r)+2.55*fade(171,201,r)
    p=Casting('Forked forging',owner,mat)
    # Include the split root as a station shared between the neighbouring
    # windows. At the root the two coincident angular edges merge to a pole.
    high=(0,.0625,.1875,.375,.625,.80,.94,.985,1)
    full=(0,.025,.094)+tuple((lerp(joint,stop,q)-start)/(stop-start) for q in high)
    casting_window(p,5,start,stop,top,punch(84,197,width,7.4,2.75),
                   side_samples=full,arcs=7,half=half)
    casting_window(p,5,joint,stop,top,punch(140,198,lambda r,t:6.45,3.2,2.64),
                   side_samples=high,arcs=5,half=split,fork=True)
    casting=p.finish_mesh()
    socket_disc(owner,mat,top,80,base_angle=pi/5)
    flange(owner,mat,stop,top(stop),line=True)
    spun('Turned button',owner,shadow,[(31,80),(29,81.7),(27,82)],n=36,cap=True)
    logo(owner,82.5,nickel,1.43)
    stamp(owner,alloy,'RAIKA',top,0,96,3.28,5.9,.87,casting=casting)
    stem(owner,pi/5,198,104.3)
    # The inlay only traces one edge of each forged rib.
    for i in range(5):
        for side in (-1,1):
            def turn(r,offset):
                return polar(r,TAU*i/5+side*(split(r)+(4.5+offset)/r),top(r)+.49)
            pin=Casting('Face machining',owner,alloy)
            pin.loft([[turn(r,delta) for r in spacing(114,193,9)] for delta in (-1.2,1.2)],wrap=False)
            pin.finish_mesh()


def kumo(owner,mat):
    top=profile([(37,81.5),(59,77.6),(73.5,82.8),(113,88.4),
                 (144,88.2),(173,84.1),(187,83.3)])
    mesh=Casting('Open diamond lattice',owner,mat)
    n=12
    # Contact nodes alternate half a pitch from row to row. The two inner
    # rows are diamonds. The shortened ends make triangular apertures.
    radii=(73.5,108,140,174)
    def grid_point(i,j):
        theta=TAU*i/n
        return Vector((radii[j]*cos(theta),radii[j]*sin(theta)))
    for i in range(n):
        for j in range(4):
            mid=i+(.5 if j%2==0 else 0)
            boundary=[]
            if j>0:
                boundary.append(grid_point(mid,j-1))
            boundary.append(grid_point(mid-.5,j))
            if j<3:
                boundary.append(grid_point(mid,j+1))
            boundary.append(grid_point(mid+.5,j))
            def ring(inset,depth,rounding):
                for k,p in enumerate(boundary):
                    prev=boundary[k-1]
                    nxt=boundary[(k+1)%len(boundary)]
                    t=(prev-p).normalized()
                    u=(nxt-p).normalized()
                    bisector=(t+u).normalized()
                    q=p+bisector*inset/max(.15,abs(bisector.dot(Vector((-u.y,u.x)))))
                    for pt in (q+t*rounding,q+u*rounding):
                        r=pt.length
                        yield (top(r)-depth if depth<16 else 68.4,pt.x,pt.y)
            mesh.loft([list(ring(*q)) for q in [
                (0,0,0),(2.79,.14,1.77),(4.14,1.89,2.34),
                (5.48,26,2.9),(0,26,0)]])
    mesh.finish_mesh()
    socket_disc(owner,mat,top,84.1,accent=satin)
    # Recessed retaining ring. Fasteners are separate steel sleeves with
    # fully modelled metal hexagonal heads, washers and dark centres.
    spun('Split face flange',owner,mat,[(166,68),(166,80),(168,84.5),(170,85.8),
         (185,85.9),(188,84),(188,68)],n=60)
    for i in range(24):
        a=TAU*(i+.5)/24
        p=polar(178,a,0)
        disk('Fastener washer',owner,satin,p+Vector((86.22,0,0)),5.94,8)
        spun('Assembly screw',owner,nickel,[(4.25,85.5),(4.25,90.4),(3.65,91.3)],n=6,
             angle=a,origin=p,flat=True,cap='front')
    flange(owner,mat,187,top(187),deep=True)
    spun('Kumo nut',owner,mat,[(33,83),(33,90.4),(29,92.7)],n=10,flat=True,cap=True)
    spun('Enamel centre',owner,shadow,[(25,92),(24,93.5)],n=28,cap='front')
    logo(owner,94.1,gold,.91)
    stamp(owner,gold,'KUMO',lambda r:93.92,0,18,3.2,4,.68)
    stem(owner,pi/12,192,91)
