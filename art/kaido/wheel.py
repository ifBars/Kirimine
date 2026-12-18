"""The steering head rotates around the exact glove and driver rig pivot."""
from kaido.kit import *

GRIP=.162
HUB=(.36,.684,-.139)


def wrap(a,b,lift=0):
    # The outer grip stays concentric at the thumbs. A pear-shaped inner
    # section and thumb swell give the leather a fuller, subtler silhouette.
    thumb=exp(-((abs(sin(a))-.40)/.131)**2)*fade(-.06,.17,sin(a))
    buttress=exp(-((sin(a)-.127)/.133)**2)
    thickness=.0156+.0014*cos(2*a)+.0019*(1-sin(a))*.5
    radius=GRIP+cos(b)*(thickness+lift)
    radius-=(thumb*.0048+buttress*.0032)*(1-cos(b))*.5
    z=sin(b)*(.0171+.0014*cos(2*a)+.0017*thumb+lift)-.0014*thumb
    return Vector((radius*cos(a),radius*sin(a),z))


def rim(root):
    loft('Hand wrapped steering rim',root,cabin,
         [[wrap(i*tau/112,j*tau/16) for i in range(112)] for j in range(16)],loop=True)
    # A leather witness stripe with two narrow rolled edges straddles centre.
    loft('Amber centre index',root,gold,[
        [wrap(pi*.5+a,j*tau/20,r) for j in range(20)]
        for a,r in [(-.028,-.001),(-.027,.00053),(-.023,.00092),
                    (.023,.00092),(.027,.00053),(.028,-.001)]],flip=True)
    for axis in [.788,pi-.788,pi+.824,tau-.824]:
        tube('Leather joint',root,gap,[wrap(axis,j*tau/22) for j in range(22)],.00084,5,True)
        for side in SIDES:
            tube('Seam welt',root,trim,[wrap(axis+.012*side,j*tau/20) for j in range(20)],.00059,4,True)
    # Two lines of waxed stitching interlocked across the recessed grip seam.
    tube('Inner binding',root,gap,[wrap(i*tau/120,2.31) for i in range(120)],.0013,5,True)
    thread=[]
    for i in range(144):
        a=tau*i/144
        p=wrap(a,2.176,.00041)
        q=wrap(a+.024,2.464,.00045)
        thread.append((p,q))
        thread.append((q,wrap(a+.042,2.176,.00038)))
    strokes('Crossed wheel lace',root,cord,thread,.00069,4)


def spoke(root,angle,lower=False):
    # The tapered openings go completely through the plate. Six concentric
    # edge loops leave an unbroken chamfer on both edges of each cutout.
    def point(x,y,z):
        z-=.011*fade(.049,.161,x)
        return x*cos(angle)-y*sin(angle),x*sin(angle)+y*cos(angle),z
    def outside(inset,z):
        ring=[]
        for x,y in contour(.136-2*inset,.048-2*inset,.012-inset,5):
            X=x+.095
            Y=y*(.713+.73*fade(.103,.165,X)+.28*fade(.073,.029,X))
            ring.append(point(X,Y,z))
        return ring
    def hole(inset,z):
        ring=[]
        for x,y in contour((.048 if lower else .053)+2*inset,.016+2*inset,.0078+inset,5):
            ring.append(point(x+.092,y*(.99+8.13*x),z))
        return ring
    loft('Routed spoke',root,rotor,[
        outside(.0016,-.0075),outside(0,-.0064),outside(0,-.0021),
        outside(.0013,-.0007),hole(.0019,-.0007),hole(.0008,-.0014),
        hole(.0001,-.0023),hole(0,-.0075)],loop=True)
    # Textured leather extends into the end of the forged spoke.
    def station(r,h,half):
        return [point(r,x,z-.009) for x,z in contour(h,half,min(.008,half*.48),3)]
    loft('Spoke saddle',root,cabin,[station(x,h,t) for x,h,t in [
        (.119,.038,.012),(.122,.041,.017),(.137,.053,.026),
        (.146,.069,.032),(.154,.067,.029),(.159,.049,.021)]],True)
    embroidery('Saddle seam',root,cord,[point(.132,u*.017,.00255-.0008*u**4)
        for u in [j/6 for j in range(-6,7)]],pitch=.004)


def horn(root):
    cylinder('Horn base',root,trim,(0,0,0),[(.039,-.056),(.044,-.042),(.044,-.015),(.058,-.011),(.057,-.005)],40,True)
    cylinder('Hub bevel',root,rotor,(0,0,0),[(.055,-.005),(.056,-.002),(.055,.002),(.052,.004),(.036,.004),(.033,.003)],48)
    for i in range(6):
        a=(i+.5)*tau/6
        at=(.045*cos(a),.045*sin(a),.003)
        cylinder('Bolt shoulder',root,gap,at,[(.0066,0),(.0068,.0014),(.0053,.0023)],14,True)
        cylinder('Recess bolt',root,alloy,at,[(.0056,.0014),(.0054,.0033),(.0048,.0038)],14,True)
        bar('Hex socket',root,gap,(at[0],at[1],.00674),(at[0],at[1],.00697),.00271,6)
    cylinder('Horn collar',root,gasket,(0,0,0),[(.039,.002),(.039,.009),(.036,.013),(.034,.022),(.031,.024)],44,True)
    ring('Horn ring',root,alloy,(0,0,.022),.0329,.00119,n=44,steps=5)
    cylinder('Horn pad',root,trim,(0,0,0),[(.0317,.021),(.0314,.0249),(.029,.0269),(.0252,.0274)],44,True)
    ring('Inlaid horn edge',root,gap,(0,0,.027),.0274,.00067,n=40,steps=4)


def column(root):
    # Drop the upper shell clear of the digital strip and the speedometer.
    bar('Steering shaft',root,gap,(.36,.59,-.365),(.36,.684,-.178),.027,20,.029)
    cylinder('Steering boss',root,gasket,(.36,.684,-.139),
        [(.031,-.099),(.033,-.095),(.036,-.071),(.04,-.067),(.041,-.049)],24,True)
    for j in range(5):
        ring('Boss bellows',root,trim,(.36,.684,-.23+j*.0058),.034+j*.0007,.00196,n=26,steps=5)
    loft('Adjustable column',root,trim,
        [[(.36+x,y0+y,z) for x,y in contour(w,h,.015,4)]
         for z,y0,w,h in [(-.334,.575,.136,.066),(-.268,.581,.132,.053),
                            (-.248,.616,.113,.066),(-.237,.637,.098,.081),(-.230,.656,.087,.058)]],True)
    for sign in SIDES:
        # Right stalk is lamps and turn indicators. Left stalk is wiper mode.
        def control(t):
            return Vector((.36+sign*(.044+.164*t),.652+.047*t+.012*t*t,-.242+.054*t))
        p=lambda u:tuple(control(u))
        bar('Switch boss',root,gap,p(-.076),p(.077),.024,16,.018)
        bar('Combination lever',root,trim,p(.049),p(.612),.0125,10,.0083)
        for lo,hi,r,r1,mat in [(.517,.61,.011,.018,gasket),(.60,.79,.018,.0183,trim),
                    (.791,.807,.0181,.0181,rotor),(.807,.925,.0181,.0183,gasket),
                    (.927,.95,.0183,.019,trim),(.946,1.018,.019,.0175,trim),
                    (1.018,1.046,.0175,.0145,gasket)]:
            bar('Switch barrel',root,mat,p(lo),p(hi),r,16,r1)
        q=control(.816)
        d=control(.918)-q
        ribbed('Dial knurl',root,gasket,q,d,d.length,.0182,20,.00069)
        # Silk-screen arrows and headlamp/wash marks are real strokes.
        def mark(x,y):
            v=control(x)
            return v.x-.004*sign,v.y+y,v.z+.0187
        strokes('Stalk markings',root,rotor,[
            (mark(.634,-.003),mark(.73,-.003)),(mark(.634,.003),mark(.73,.003)),
            (mark(.747,.005),mark(.773,0)),(mark(.773,0),mark(.747,-.005)),
            (mark(.95,-.003),mark(1.015,-.003))],.00071)


def make_wheel(room):
    column(room)
    root=joint('Steering',room,HUB)
    rim(root)
    for a in (.153,pi-.153,1.5*pi):spoke(root,a,a>pi)
    horn(root)
