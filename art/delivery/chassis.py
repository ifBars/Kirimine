"""Small wheels, underframe and corner access."""
from kit import *
from cab import AXLE,WY
REAR=-.977
TRACK=.602

def wheel(s,z):
    p=group(('Front' if z>0 else 'Rear')+(' right' if s<0 else ' left'))
    # The outward bulge occurs below the tread shoulder. The last few
    # millimetres at the footprint are compressed against the concrete.
    profile=[(-.048,.143),(-.066,.163),(-.072,.204),(-.07,.239),(-.063,.255),
             (-.051,.262),(.05,.262),(.063,.255),(.07,.24),(.074,.209),(.07,.177),(.057,.149)]
    if not DRAFT:
        crown=[]
        for x in (-.021,.021):
            crown+=[(x-.005,.263),(x,.256),(x+.005,.263)]
        profile=profile[:6]+crown+profile[6:]
    latheX(p,'Carcass',TYRE,s,(TRACK,WY,z),profile,32,.000001)
    diskX(p,'Wheel liner',SHADE,s,TRACK,WY,z,.152,.092,24)
    latheX(p,'Dish',RIM,s,(TRACK,WY,z),[(.038,.149),(.063,.153),(.069,.15),(.066,.141),(.046,.128)],28)
    if DRAFT:
        diskX(p,'Centre',RIM,s,TRACK+.049,WY,z,.093,.025,24)
        return

    # Radial pressed centre. Each pierced sector shares its two outside
    # edges with the next sector. The aperture rolls in towards the brake.
    vs,fs=[],[]
    for i in range(9):
        phase=TAU*(i+.18*s)/9
        arc=pi/9
        ri,ro,rh=.078,.129,.106
        domain=[(ri,-arc),(rh,-arc),(ro,-arc),(ro,0),(ro,arc),(rh,arc),(ri,arc),(ri,0)]
        for r,a in domain:
            u=.045+.018*clamp((ro-r)/(.049))
            vs.append((s*(TRACK+u),WY+r*cos(phase+a),z+r*sin(phase+a)))
        for extra,x in [(.0,.053),(-.002,.044)]:
            for j in range(8):
                a=pi*(j-3)*.25
                d=.0136+extra
                r=rh+d*cos(a)
                theta=phase+d*sin(a)*1.30/rh
                vs.append((s*(TRACK+x-.004*cos(a)),WY+r*cos(theta),z+r*sin(theta)))
        for j in range(8):
            a=i*24+j
            b=i*24+(j+1)%8
            fs+=[(a,b,b+8,a+8),(a+8,b+8,b+16,a+16)]
    mesh(p,'Nine pierced vents',RIM,vs,[f[::s] for f in fs],False)
    diskX(p,'Wheel centre',RIM,s,TRACK+.0578,WY,z,.080,.011,18)
    diskX(p,'Drive stub',DULL,s,TRACK+.066,WY,z,.032,.019,12)
    diskX(p,'Dust cover',HARD,s,TRACK+.078,WY,z,.025,.007,12)
    for i in range(4):
        angle=pi/2*(i+.25+s*.06)
        y,w=WY+.052*cos(angle),z+.052*sin(angle)
        diskX(p,'Wheel nut',DULL,s,TRACK+.067,y,w,.011,.012,6)
        diskX(p,'Wheel stud',HARD,s,TRACK+.074,y,w,.006,.004,6)
    latheX(p,'Bead',SEAL,s,(TRACK,WY,z),[(.06,.151),(.067,.157),(.067,.16),(.064,.165)],28)
    latheX(p,'Mould line',BLACK,s,(TRACK,WY,z),[(.071,.233),(.073,.235),(.071,.237)],32)
    latheX(p,'Sidewall relief',SEAL,s,(TRACK,WY,z),[(.072,.191),(.074,.192),(.073,.195)],28)
    rod(p,'Valve',SEAL,(s*(TRACK+.051),WY-.082,z+.084),(s*(TRACK+.076),WY-.085,z+.084),.004,5)
    # Alternating dark cuts between the outer tread blocks.
    vs,fs=[],[]
    for i in range(36):
        a=i*TAU/36+z
        if cos(a)<-.92:continue
        f=len(vs)
        for x,r,off in ((.046,.2637,.0),(.057,.260,.018),(.066,.251,.039),(.07,.243,.04)):
            for q in (-.009,.009):
                t=a+s*off+q
                vs.append((s*(TRACK+x),WY+r*cos(t),z+r*sin(t)))
        for j in range(f,f+6,2):
            fs.append((j,j+1,j+3,j+2)[::s])
    mesh(p,'Shoulder cuts',SEAL,vs,fs)

def wheelhouses(p,s):
    # Arched, pressed outer support over the rear wheel.
    r=.305
    arc=[(REAR+r*cos(i*pi/22),WY+r*sin(i*pi/22)) for i in range(23)]
    forward=[(REAR+.473,.429),(REAR+.41,.406),(REAR+.355,.38),(REAR+.322,.373),(REAR+.295,.379)]
    rear=[(REAR-.295,.379),(REAR-.324,.371),(REAR-.398,.372),(REAR-.455,.394)]
    path=forward+[(z,y) for z,y in arc if y>.388]+rear
    shape=path+[(path[-1][0],.586),(path[0][0],.586)]
    def side(x,pts):return [(s*x,y,z) for z,y in pts]
    prism(p,'Bed arch',WHITE,side(.632,shape),side(.658,shape),.005)
    strip(p,'Painted arch return',RIM,[side(.503,path),side(.642,path)],s>0)
    tube(p,'Outer folded flange',WHITE,side(.658,path),.008,5,cap=True)
    seal=arc+[(REAR-.284,.212),(REAR+.286,.212)]
    for z in (REAR,AXLE):
        strip(p,'Arch wing lining',SHADE,
              [[(s*x,y,z+v-REAR) for v,y in arc] for x in (.44,.638)],s>0)
        mesh(p,'Inner valance',SHADE,[(s*.44,y,z+v-REAR) for v,y in seal],
             [tuple(range(len(seal)))[::s]],False)
    for z in (REAR,AXLE):
        flap=z-.338
        block(p,'Mudguard hanger',DULL,(s*.557,.445,flap+.025),(.141,.176,.026),.003,angles=(.123,0,0))
        block(p,'Rubber flap',TYRE,(s*.583,.242,flap),(.172,.262,.015),.006,angles=(.129,0,0))
        block(p,'Mudguard clamp',DULL,(s*.579,.36,flap-.006),(.16,.035,.026),.004)
        for j in (-.063,.063):
            rod(p,'Flap rivet',HARD,(s*(.58+j),.36,flap-.014),(s*(.58+j),.36,flap-.025),.006,6)
    for z in (REAR-.37,REAR+.374):
        diskX(p,'Arch fastener',DULL,s,.658,.519,z,.012,.013,6)
        boxbeam(p,'Frame bracing',DULL,(s*.454,.427,z),(s*.627,.551,z),.03,.038)

def mechanical(p):
    for z in (REAR-.379,REAR+.396,.17,-1.533):
        block(p,'Crossmember',DULL,(0,.491,z),(1.154,.069,.055),.006)
    for s in (-1,1):
        for i in range(3):
            half=.425-i*.063
            pts=[(REAR+u*half,.234+.106*u*u-i*.012) for u in (-1,-.5,0,.5,1)]
            path=pts+[(z,y-.012) for z,y in reversed(pts)]
            prism(p,'Leaf spring',DULL,[(s*.389,y,z) for z,y in path],[(s*.433,y,z) for z,y in path])
        for dz in (-.399,.4):
            block(p,'Drop link',DULL,(s*.405,.402,REAR+dz),(.053,.178,.031),.009)
        rod(p,'Damper',DULL,(s*.418,.26,REAR),(s*.361,.506,REAR+.209),.021,7,.032)
    m.oval('Differential',p,DULL,(0,.252,REAR),(.141,.10,.116),10)
    rod(p,'Drive shaft',DULL,(0,.263,REAR),(0,.324,.71),.036,9)
    block(p,'Engine case',SKIN,(0,.36,-.268),(.708,.295,.662),.038,2)
    for j in range(5):block(p,'Cooling fin',DULL,(0,.249+j*.022,-.325),(.72,.009,.317))
    boxbeam(p,'Exhaust strap',DULL,(-.221,.38,-1.533),(-.221,.484,-1.533),.027,.014)
    tube(p,'Intermediate pipe',DULL,[(-.201,.364,-.579),(-.206,.38,-.75),
         (-.208,.379,-1.113),(-.221,.324,-1.17),(-.221,.328,-1.318)],.022,7)
    rod(p,'Silencer',DULL,(-.221,.328,-1.309),(-.221,.328,-1.573),.066,10)
    tube(p,'Tail pipe',DULL,[(-.221,.33,-1.53),(-.25,.297,-1.618),(-.25,.285,-1.651)],.022,8)
    rod(p,'Dark exhaust',SHADE,(-.25,.287,-1.643),(-.25,.285,-1.652),.0217,8)
    block(p,'Toolbox',RIM,(.516,.404,-.151),(.254,.305,.451),.016)
    block(p,'Lid reveal',SEAL,(.644,.415,-.151),(.008,.257,.414),.003)
    block(p,'Toolbox lid',WHITE,(.656,.415,-.151),(.021,.242,.398),.008)
    block(p,'Catch',DULL,(.671,.428,-.016),(.027,.067,.055),.004)
    for z in (-.275,-.043):
        block(p,'Zinc band',DULL,(.527,.536,z),(.228,.056,.031))
    block(p,'Fuel tank',BLACK,(-.504,.383,-.195),(.266,.289,.535),.038,3)
    diskX(p,'Filler neck',DULL,-1,.628,.431,-.043,.055,.046,12)
    diskX(p,'Fuel cap',SHADE,-1,.654,.431,-.043,.051,.016,12)
    block(p,'Cap rib',BLACK,(-.666,.431,-.043),(.011,.021,.068),.004)
    for z in (-.396,-.127):
        block(p,'Fuel strap',DULL,(-.516,.381,z),(.257,.296,.025),.012)
    for s in (-1,1):wheelhouses(p,s)

def make_chassis():
    p=group('Undercarriage')
    for s in (-1,1):
        block(p,'Side member',DULL,(s*.367,.466,-.16),(.074,.107,2.79),.008)
        for z in (AXLE,REAR):wheel(s,z)
    for z in (AXLE,REAR):
        rod(p,'Axle',DULL,(-.578,WY,z),(.578,WY,z),.04,10)
    if not DRAFT:mechanical(p)
