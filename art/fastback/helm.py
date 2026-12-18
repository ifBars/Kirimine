"""Leather three-spoke wheel, quick release, horn and fixed column switchgear."""
from coach import *
from inscriptions import crest


def rim(a,b,delta=0):
    # Leave the driver's grip on the 153 mm centreline. The thumb rests
    # swell toward the inside of the ring above the leading spokes.
    grip = exp(-((abs(cos(a))-.946)/.118)**2)*fade(-.26,.1,sin(a))
    inner = max(-cos(b),0.)
    radius = 153 + (15.7 + delta + 5.4*grip*inner)*cos(b)
    depth = (16.45 + 1.7*grip + delta)*sin(b)-.95*grip
    return (radius*cos(a),radius*sin(a),depth)


def wheel_trim(pivot):
    # A slight D to the cross-section under the thumb changes the highlight
    # without changing the animation axis or the glove radius.
    n, m = 96, 14
    rows = [[rim(a,2*pi*i/m) for i in range(m)]
            for a in steps(0,pi*2,n)]
    join_sections('Nappa wheel',pivot,cabin,rows,close=True,reverse=True)
    def band(label,mat,angle,width,height):
        join_sections(label,pivot,mat,
                      [[rim(a,2*pi*i/m,h) for i in range(m)]
                       for a,h in [(angle-width,-.21),(angle-width*.79,height),
                                   (angle+width*.79,height),(angle+width,-.21)]],
                      close=True,reverse=True)
    band('Zero mark',gap,pi/2,.045,1.)
    band('Red centre insert',caliper,pi/2,.033,1.45)
    for a in [.753,pi-.753,pi+.733,2*pi-.733]:
        band('Skive line',gap,a,.012,.66)
    # Cross lacing is built onto two tracks either side of the leather join.
    # The narrow strips share one draw call with the two index band finishes.
    for b in (1.903,2.293):
        rail('Piped seam',pivot,rubber,[rim(i*pi/48,b,.22) for i in range(96)],.67,4,True)
    loops = []
    for i in range(152):
        a = 2*pi*i/152
        b = 2*pi*(i+.87)/152
        if abs(cos(a))<.055 and sin(a)>0:
            continue
        side=(-sin(a),cos(a),0.)
        edge=1.916 if i%2==0 else 2.278
        loops.append((rim(a,edge,.67),rim(b,4.194-edge,.67),side))
    stitch('Scissor stitch',pivot,caliper,loops,1.02)


def blade(pivot,a,low):
    # Each pressing has an actual chamfered aperture through it. The folded
    # dish connects the deep centre boss to the shallow grip at the rim.
    def point(r,w,z):
        depth=-4.3*fade(44,128,r)+1.9*fade(120,146,r)
        return (cos(a)*r-sin(a)*w, sin(a)*r+cos(a)*w, z+depth)

    def section(x0,x1,h0,h1,rad,z):
        out = []
        for u,v in outline(x1-x0, h0+h1,rad,4):
            r = (x1+x0)*.5+u
            t = (r-x0)/(x1-x0)
            out.append(point(r, v*2*lerp(h0,h1,t)/(h0+h1), z))
        return out

    w = 17 if low else 19.7
    rows = [
        section(55,121,8,6,6,-11), section(33,152,24,w,9,-11),
        section(33,152,24,w,9,-3), section(34,151,22.3,w-1.7,8,-1.6),
        section(53,123,10,8,7,-1.6),section(55,121,8,6,6,-3.4),
    ]
    join_sections('Dished spoke',pivot,steel,rows,close=True)
    join_sections('Machined opening',pivot,trim,
                  [rows[-1],section(55,121,8,6,6,-11.2)],close=True)
    lip = [section(34,151,22.5,w-1.5,8,-1.32),section(35,150,21.4,w-2.6,7,-1.24)]
    join_sections('Satin perimeter',pivot,chrome,lip,close=True)
    # The end of each spoke disappears into a soft moulded boot.
    transitions=[(120,w-3.2,7.2,-5),(123,w-1.8,8.1,-5),
                 (130,w+.6,10.5,-4),(138,w+4,13.7,-2),(150,w+6,14.9,0)]
    lines = [[point(r,u,v+z) for u,v in outline(w*2,h*2,min(7,h-.4),2)] for r,w,h,z in transitions]
    join_sections('Thumb support',pivot,cabin,lines,close=True,solid=True)


def hub(pivot):
    spun('Quick release',pivot,rubber,(0,0,0),[(37,-61),(40,-54),(40,-30),(36,-24),(36,-19)],32)
    spun('Locking collar',pivot,steel,(0,0,0),[(37,-30),(40,-29),(40,-23),(37,-22)],32)
    spun('Boss',pivot,trim,(0,0,0),[(37,-24),(43,-16),(44,-11),(44,0),
                                    (42.7,2),(40.7,3.4),(30,3.4),(29.3,2)],40)
    spun('Centre bevel',pivot,steel,(0,0,0),[(30.1,2),(30.4,4),(28.3,4.8),(26,4.4),(25.6,2.9)],36)
    spun('Horn push',pivot,rubber,(0,0,0),[(26,1.3),(25.9,4),(24.7,6.4),(20,7.3)],36,True)
    crest(pivot,lambda x,y:(x,y-.001,.00764),.376)
    for i in range(6):
        a = i*pi/3+pi/6
        center=(35.65*cos(a),35.65*sin(a),3.4)
        spun('Bolt recess',pivot,gap,center,[(4.85,-.5),(4.8,.3),(3.3,.2)],12,True)
        spun('Cap screw',pivot,steel,center,[(3.7,.1),(3.8,1.05),(3.35,1.62),(1.9,1.62)],12)
        spun('Hex socket',pivot,gap,center,[(1.85,.86),(1.85,1.67)],6,True)


def column_stalks(room):
    bezel('Column shroud',room,trim,(360,670,-357),(139,116,46),
          [(0,-58),(0,0),(5,35),(12,54),(19,58)],4,True,
          lambda x,y,z:(x,y+.62*(z+357),z))
    spun('Column bellows',room,rubber,(360,739,-287),[(46,-36),(46,-32),(41,-28),
         (44,-24),(41,-20),(44,-16),(38,-13),(37,-9)],26)
    for s in SIDES:
        def stalk(x,y,z):
            return (360+s*z,692+x+.16*z,-311+y+.057*z)
        spun('Stalk',room,trim,(0,0,0),[(14,59),(12,77),(7.2,82),(6.7,147),(9,155)],10,False,stalk)
        spun('Rotary control',room,cabin,(0,0,0),[(9,137),(13,140),(15,163),
              (15.8,165),(15.4,179),(14,183),(9,185)],14,True,stalk)
        for d in (144,164,176):
            spun('Selector line',room,gap,(0,0,d),[(14.8,-1),(16,0),(15.7,1)],12,False,stalk)
        # Direction arrows at right, a wiping arc at left, and a detent.
        def mark(path):
            rail('Stalk printing',room,alloy,[stalk(x,15.25,z) for x,z in path],.61,4)
        mark([(1,149),(1,155)])
        if s>0:
            mark([(-2,151),(1,148),(4,151)])
            mark([(-2,154),(1,157),(4,154)])
        else:
            mark([(-2,150),(3,148),(4,153),(3,157),(-2,155),(-2,150)])
        mark([(6,168),(6,172)])


def steering(room):
    column_stalks(room)
    pivot = joint('Steering',room,(.36,.743,-.226))
    wheel_trim(pivot)
    for i,a in enumerate((-.081,pi+.081,1.5*pi)):
        blade(pivot,a,i==2)
    hub(pivot)

