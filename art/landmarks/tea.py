"""The tea stop on Kirimine Pass, viewed from the road (+Z)."""
from model import *

old=('Timber','715342')
dark=('Timber','443831')
wheat=('Timber','ad8258')
slate=('Sheet','52605f')
verdigris=('Sheet','7b847a')
clay=('Wash','d1c2a3')
frame=('Metal','786e5d')
black=('Wash','2a2d2a')
glass=('Glass','93a0aa')
paint=('Wash','d3cbb6')
concrete=('Stone','847e6d')
steel=('Metal','abb3ad')
warm=('Warm','eec894')
cool=('Bulb','bdd9e6')




EAVE=-.385
PEAK=-3.63
BACK=-6.123
FRONT=-1.316


def shell(s):
    s.section='Concrete apron'
    s.box(concrete,(0,-.017,-3.183),(10.28,.235,6.186),.028)
    s.box(shade(concrete,.66),(0,.034,-.138),(10.16,.031,.206),.009)
    for i in range(7):
        x=-4.38+1.46*i
        s.box(shade(concrete,R.uniform(.85,1.23)),(x,.112,-.713),(1.455,.034,1.218),.005)
    for x in (-4.63,4.61):
        s.box(black,(x,.132,-.268),(.48,.008,.232))
        for j in range(16):
            s.box(frame,(x-.216+j*.0288,.139,-.268),(.014,.009,.225))
        for z in [-.164,-.281,-.371]:
            s.box(frame,(x,.141,z),(.471,.011,.012))

    s.section='Weathered cladding'
    s.box(shade(clay,.72),(0,1.491,-3.57),(9.48,2.739,4.504))
    s.box(concrete,(0,.292,-3.57),(9.6,.405,4.581),.011)
    for direction in (-1,1):
        x=4.77*direction
        s.quad(clay,(x,2.792,FRONT),(x,4.13,PEAK),(x,2.861,-5.822),(x,2.728,-5.822))
        for i in range(28):
            z=FRONT-.08-.16*i
            t=abs(z-PEAK)/(EAVE-PEAK if z>PEAK else PEAK-BACK)
            cap=4.181-1.56*t+.132*t*t
            h=cap-.438
            s.box(shade(old,R.uniform(.72,1.37)),(x,.438+h*.5,z),(.1,h,.153))
        for y in [.47,1.244,2.534,2.861]:
            s.box(dark,(direction*4.837,y,-3.57),(.069,.143,4.548),.005)
        for z in [FRONT-.098,-3.64,-5.75]:
            s.box(dark,(x,1.637,z),(.223,2.561,.144),.008)
        # Slender recessed sliding windows in heavy surrounds.
        for z in [-2.493,-4.699]:
            s.box(dark,(direction*4.854,1.909,z),(.086,1.126,1.72),.009)
            s.box(('Metal','3d4a4b'),(direction*4.901,1.909,z),(.019,.98,1.56))
            for i in range(8):
                s.box(wheat if i==4 else old,(direction*4.922,1.925,z-.769+i*.218),(.049,1.03,.032))
            for y in [1.412,1.91,2.417]:
                s.box(old,(direction*4.942,y,z),(.063,.056,1.603))
            s.box(slate,(direction*4.977,2.494,z),(.29,.068,1.954),.008,(0,0,-.17*direction))
        # Lapped gable fill follows the roof, with its open tie and king post.
        s.box(old,(direction*4.862,3.094,PEAK),(.132,.16,3.717),.008)
        s.box(old,(direction*4.867,3.602,PEAK),(.15,.992,.154),.008)
        for side in [-1,1]:
            s.beam(dark,(direction*4.884,3.154,PEAK+1.22*side),(direction*4.884,3.678,PEAK+.081*side),.105,.104,.006)
    for i in range(60):
        x=-4.672+i*.1585
        s.box(shade(old,R.uniform(.72,1.41)),(x,1.645,-5.847),(.15,2.424,.076))
    for y in [.474,1.43,2.692]:
        s.box(dark,(0,y,-5.875),(9.537,.161,.088),.008)
    for x in [-4.62,-2.32,0,2.32,4.62]:
        s.box(dark,(x,1.551,-5.923),(.151,2.52,.09),.006)
        s.box(dark,(x,1.708,FRONT+.054),(.165,2.787,.151),.011)
    for y in [2.531,2.833,2.969]:
        s.box(old,(0,y,-1.229),(9.57,.198,.164),.01)
    for i in range(53):
        x=-4.628+i*.178
        s.box(shade(old,R.uniform(.7,1.18)),(x,2.699,-1.227),(.159,.178,.13))
        if x>2.046:
            s.box(shade(old,R.uniform(.7,1.18)),(x,1.414,-1.232),(.169,2.162,.135))


def roof(s):
    s.section='Exposed rafters'
    # Proportional pitch with a slight swept upturn at the bargeboards.
    for sign in (1,-1):
        length=EAVE-PEAK if sign>0 else PEAK-BACK
        def p(x,t,dy=0):
            return (x,4.252-1.56*t+.132*t*t+.086*(abs(x)/5.303)**7+dy,PEAK+t*length*sign)
        s.sail(dark,18,6,lambda u,v:p((u-.5)*10.55,v,-.077),smooth=True)
        for i in range(36):
            x=-5.07+.29*i
            s.beam(shade(old,R.uniform(.81,1.2)),p(x,.015,-.105),p(x,.992,-.147),.105,.142,.008)
        for x in [-5.277,5.277]:
            for segment in range(8):
                s.beam(dark,p(x,segment/8,-.091),p(x,(segment+1)/8,-.091),.126,.199)
                s.beam(slate,p(x,segment/8,.032),p(x,(segment+1)/8,.032),.134,.092)
        s.section='Weathered standing seam roof'
        for i in range(23):
            x0=(i-11.5)*.461
            x1=x0+.463
            col=shade(slate,R.uniform(.83,1.15))
            s.sail(col,1,7,lambda u,v:p(lerp(x0,x1,u),v),smooth=True,rev=sign>0)
            s.sail(shade(col,.71),1,7,lambda u,v:p(x0+.011,v,.036*u))
            s.sail(shade(col,1.21),1,7,lambda u,v:p(x0-.006+.033*u,v,.036))
            for t in [.37,.713]:
                s.sail(shade(col,.73),1,1,lambda u,v:p(lerp(x0,x1,u),t+.008*v,.004))
        s.section='Eave and gutters'
        for dy,h,mat in [(-.041,.102,verdigris),(-.158,.145,old),(-.243,.054,dark)]:
            for i in range(15):
                x0=(i-7.5)*.71
                x1=x0+.711
                s.beam(mat,p(x0,1,dy),p(x1,1,dy),.109,h)
        for i in range(2):
            xa=(-1+i)*5.206
            s.rod(verdigris,(xa,2.727,p(0,1)[2]+sign*.095),(xa+5.206,2.727,p(0,1)[2]+sign*.095),.066,10)
        for i in range(14):
            x=-4.96+.765*i
            z=p(0,1)[2]+sign*.087
            s.box(frame,(x,2.672,z-sign*.027),(.038,.041,.195))
    s.box(slate,(0,4.269,PEAK),(10.683,.22,.225),.034)
    for i in range(17):
        s.box(shade(verdigris,.8),(-5.24+.655*i,4.273,PEAK),(.045,.235,.242),.011)
    for x in [-5.31,5.31]:
        s.box(verdigris,(x,4.289,PEAK),(.111,.291,.31),.034)
    for x in [-4.684,4.684]:
        s.pipe(verdigris,[(x,2.742,-.281),(x,2.498,-.281),(x,2.326,-.537),
                          (x,.311,-.537),(x,.189,-.314)],.052,10)
        for y in [.416,1.31,2.202]:
            s.rod(frame,(x,y-.024,-.537),(x,y+.024,-.537),.069,10)
        s.box(steel,(x,.254,-.345),(.149,.157,.194),.017)

    s.section='Front columns'
    s.box(old,(0,2.641,-.656),(9.641,.206,.178),.014)
    for x in [-4.548,-2.224,.331,4.533]:
        s.box(shade(concrete,1.28),(x,.271,-.656),(.289,.286,.287),.018)
        s.box(shade(old,R.uniform(.78,1.17)),(x,1.487,-.656),(.173,2.316,.176),.012)
        for y in [.431,2.38]:
            s.box(frame,(x,y,-.656),(.188,.084,.187),.006)
            s.rod(steel,(x,y,-.574),(x,y,-.551),.018,8)
        s.beam(old,(x,2.21,-.706),(x,2.741,-1.186),.097,.115,.006)
        for j in [-1,1]:
            if abs(x+j*.34)<4.671:
                s.beam(old,(x,2.254,-.655),(x+j*.393,2.591,-.655),.087,.106,.005)


def shutter(s,x,w):
    s.section='Closed steel shutters'
    s.box(dark,(x,1.356,-1.225),(w+.11,2.358,.181),.015)
    for side in [-1,1]:
        s.box(frame,(x+side*w/2,1.373,-1.076),(.081,2.304,.139),.005)
    s.box(shade(verdigris,.78),(x,2.48,-1.083),(w+.092,.232,.245),.024)
    for i in range(31):
        y=.213+i*.0696
        for dy,h,depth,col in [(0,.059,.006,paint),(.059,.011,-.016,verdigris)]:
            s.sail(shade(col,R.uniform(.87,1.04)),1,1,lambda u,v:
                (x+(u-.5)*(w-.077),y+dy+h*v,-1.086+depth*v))
    s.box(frame,(x,.194,-1.086),(w-.061,.061,.082),.009)
    s.box(black,(x,.343,-1.064),(.222,.056,.046),.01)
    s.box(steel,(x,.339,-1.033),(.167,.025,.027),.006)


def entry(s):
    shutter(s,-3.388,2.078)
    shutter(s,1.199,1.459)
    s.section='Lattice doors'
    s.box(dark,(-.963,1.357,-1.201),(2.316,2.369,.186),.015)
    for cx in [-1.49,-.427]:
        s.box(('Metal','344448'),(cx,1.535,-1.087),(.964,1.498,.048),.019)
        for i in range(11):
            x=cx-.478+i*.0956
            s.box(shade(wheat,R.uniform(.55,.83)),(x,1.33,-1.042),(.023,2.109,.058))
        for h in [.302,.817,1.269,1.717,2.26]:
            s.box(old,(cx,h,-1.021),(1.064,.047,.061))
        for h in [.426,.576,.726]:
            s.box(old,(cx,h,-1.054),(1.009,.145,.059))
        for v in [-1,1]:
            s.box(old,(cx+v*.506,1.319,-1.003),(.068,2.213,.087),.008)
        x=cx+(.387 if cx<-1 else -.387)
        s.box(frame,(x,1.058,-.973),(.063,.247,.031),.021)
        s.box(black,(x,1.058,-.951),(.029,.165,.016),.005)
    s.box(shade(concrete,1.35),(-.963,.185,-.79),(2.25,.13,.493),.013)
    s.box(shade(old,1.17),(-.963,.229,-1.019),(2.196,.096,.165),.009)
    # Canvas noren hung from a bamboo pole on forged standoffs.
    s.rod(wheat,(-2.22,2.391,-.731),(.29,2.391,-.731),.024,12)
    for x in [-2.069,.149]:
        s.rod(frame,(x,2.391,-1.13),(x,2.391,-.697),.017)
    for i in range(4):
        x=-1.763+i*.535
        h=R.uniform(.457,.514)
        for xt in [x-.191,x+.191]:
            s.box(('Wash','193e46'),(xt,2.377,-.705),(.066,.093,.013))
        s.sail(('Print','ffffff'),14,6,
            lambda u,v:(x+(u-.5)*.519+.016*(1.-v),2.359-h*(1.-v)+.007*sin(u*10)*(1.-v),
                -.703+.023*(1-v)*cos(u*12+i)+.018*sin(u*7.2+i*3)),
            'tea' if i in (1,2) else 'curtain',smooth=True,
            tint=lambda u,v:.932+.068*cos(u*11+i))
    s.box(dark,(-.867,1.528,-.897),(.179,.543,.054),.016)
    s.face('closed',(-.867,1.528,-.867),.14,.501)
    s.pipe(frame,[(-.939,1.769,-.897),(-.862,1.899,-.948),(-.795,1.769,-.897)],.004,5)
    s.rod(steel,(-.862,1.896,-1.009),(-.862,1.896,-.932),.009,8)


def fascia(s):
    s.section='Tea house sign'
    cx=-.504
    for x in [cx-2.251,cx-.751,cx+.751,cx+2.251]:
        s.box(dark,(x,3.044,-.528),(.107,.912,.12),.009)
        s.beam(frame,(x,3.437,-.578),(x,3.2,-1.416),.042,.046)
    s.box(old,(cx,3.176,-.349),(5.046,.872,.204),.019)
    s.face('shop',(cx,3.176,-.242),4.938,.778)
    for y in [2.768,3.584]:
        s.box(shade(wheat,.83),(cx,y,-.224),(5.079,.065,.091),.009)
    for x in [cx-2.491,cx+2.491]:
        s.box(old,(x,3.176,-.211),(.065,.854,.09),.007)
        for y in [2.823,3.523]:
            s.rod(frame,(x,y,-.18),(x,y,-.157),.017,8)
    s.box(verdigris,(cx,3.648,-.326),(5.22,.071,.42),.012)
    for x in [cx-1.62,cx,cx+1.62]:
        s.pipe(frame,[(x,3.648,-.284),(x,3.769,-.282),(x,3.773,-.164),(x,3.708,-.097)],.015,8)
        s.rod(black,(x,3.73,-.093),(x,3.665,-.124),.048,14,.095)
        s.rod(warm,(x,3.664,-.124),(x,3.656,-.127),.062,14)
    # Folded paper lanterns with visible ribbing and an original soba mark.
    for x in [-3.643,.643]:
        z=-.513
        s.pipe(black,[(x,2.647,-.613),(x,2.66,z),(x,2.411,z)],.009,6)
        for y in (2.411,1.916):
            s.rod(black,(x,y-.027,z),(x,y+.027,z),.109,22)
        def radius(t):return .087+.081*(max(0.,sin(t*pi))**.42)
        def lantern(u,v):
            angle=(u-.5)*tau
            r=radius(v)
            return (x+r*sin(angle),1.919+v*.492,z+r*cos(angle))
        s.sail(('Wash','f2d4a4'),22,14,lantern,smooth=True)
        s.sail(('Print','ffffff'),10,12,
               lambda u,v:tuple(Vector(lantern(.379+.242*u,.119+.762*v))+Vector((0,0,.006))),
               'soba',smooth=True)
        for j in range(1,15):
            t=j/15
            s.sail(('Wash','a68062'),18,1,lambda u,v:
                (x+sin(tau*u)*(radius(t)+.001),1.919+t*.492+.0024*v,z+cos(tau*u)*(radius(t)+.001)),smooth=True)


def kiosk(s):
    shell(s)
    roof(s)
    entry(s)
    fascia(s)
    drinks(s,2.554,True)
    drinks(s,3.738,False)
    furnishings(s)


def drinks(s,cx,red_machine):
    """Two independently stocked cases. The recessed shelves are full 3D."""
    enamel=('Enamel','b2241c' if red_machine else 'e3e2d8')
    strip=('Enamel','842722' if red_machine else '305879')
    label='teaBrand' if red_machine else 'water'
    rim=('Metal','cfcbc1')
    s.section='Tea dispenser' if red_machine else 'Spring water dispenser'
    z=-.784
    f=z+.345
    width=1.09
    for side in (-1,1):
        x=cx+.362*side
        s.box(shade(concrete,1.56),(x,.163,z),(.149,.073,.814),.011)
        for k in (-1,1):
            s.rod(black,(x,.192,z+k*.245),(x,.238,z+k*.245),.046,8)
    s.box(black,(cx,.254,z),(1.032,.075,.654),.016)
    s.box(enamel,(cx,1.138,z),(width,1.757,.69),.031)
    for side in [-1,1]:
        s.face(label,(cx+side*.546,1.192,z),.573,.986,(side,0,0))
        s.box(black,(cx+side*.498,1.134,f+.009),(.016,1.691,.049))
        s.box(enamel,(cx+side*.498,1.511,f+.078),(.077,.958,.152),.012)
    # Top and base louvres, upper backlit row and the machine's inner shadow.
    s.box(enamel,(cx,1.929,f+.081),(1.039,.149,.147),.021)
    s.box(black,(cx,1.442,f+.015),(.94,.831,.029))
    s.box(cool,(cx,1.444,f+.043),(.932,.804,.021))
    s.box(enamel,(cx,.666,f+.066),(1.063,.798,.144),.022)
    s.box(black,(cx,.357,f+.141),(.937,.097,.016),.007)
    for j in range(4):
        s.box(strip,(cx,.323+j*.024,f+.154),(.946,.01,.022))
    s.box(black,(cx-.083,.534,f+.134),(.637,.193,.052),.021)
    s.box(shade(rim,.41),(cx-.083,.565,f+.166),(.573,.084,.019),.009)
    s.box(steel,(cx-.083,.609,f+.184),(.597,.016,.017),.005)
    s.box(shade(black,.44),(cx-.083,.485,f+.153),(.572,.049,.024))
    s.box(strip,(cx-.214,.821,f+.143),(.467,.259,.017),.006)
    s.face('brand1' if red_machine else 'brand0',(cx-.214,.821,f+.154),.445,.251)
    # Coin slot, return paddle, card sensor and note recess.
    s.box(black,(cx+.291,.841,f+.147),(.317,.38,.029),.023)
    s.box(shade(steel,.54),(cx+.289,.844,f+.166),(.288,.342,.02),.014)
    s.box(black,(cx+.237,.942,f+.181),(.149,.056,.014))
    s.face('credit',(cx+.237,.942,f+.19),.139,.048,lit=True)
    s.rod(rim,(cx+.373,.94,f+.168),(cx+.373,.94,f+.2),.041,12)
    s.box(black,(cx+.373,.94,f+.202),(.01,.045,.009))
    s.rod(black,(cx+.219,.831,f+.17),(cx+.219,.831,f+.198),.057,20)
    s.rod(('Enamel','2b6987'),(cx+.219,.831,f+.199),(cx+.219,.831,f+.205),.041,20)
    s.face('card',(cx+.219,.831,f+.206),.057,.057,lit=True)
    s.box(('Enamel','df8133'),(cx+.361,.852,f+.195),(.092,.025,.042),.009)
    s.box(black,(cx+.35,.735,f+.193),(.134,.098,.031),.006)
    s.face('cash',(cx+.35,.718,f+.213),.11,.048)
    s.box(black,(cx+.35,.773,f+.218),(.143,.018,.031),.003)
    s.box(('Metal','b7bbaf'),(cx+.35,.78,f+.226),(.136,.006,.022))
    s.box(('Enamel','93bc57'),(cx+.35,.758,f+.222),(.111,.005,.01))
    for dx in [-.024,.024]:
        s.rod(steel,(cx+.22+dx,.732,f+.169),(cx+.22+dx,.732,f+.184),.01,10)
        s.box(black,(cx+.22+dx,.732,f+.185),(.012,.0025,.002))
    s.box(black,(cx+.354,.556,f+.154),(.158,.156,.041),.019)
    s.box(shade(frame,.38),(cx+.354,.59,f+.171),(.127,.055,.039),.007)
    s.face('pickup',(cx-.083,.562,f+.177),.245,.061)
    s.face('serial',(cx-.455,.526,f+.14),.085,.034)
    for y in [.412,.801,1.844]:
        s.rod(steel,(cx+.499,y,f+.143),(cx+.499,y,f+.179),.013,9)

    s.section='Chilled tea shelves' if red_machine else 'Chilled water shelves'
    for j in range(3):
        y=1.066+j*.259
        hot=j==0 and red_machine
        s.box(steel,(cx,y+.019,f+.105),(.927,.057,.119))
        s.box(('Enamel','ce4f34' if hot else '2776a4'),(cx,y+.022,f+.169),(.927,.051,.017))
        s.box(cool,(cx,y+.246,f+.093),(.91,.009,.078))
        for i in range(9):
            px=cx+(i-4)*.101
            py=y+.049
            pz=f+.106
            kind=((i//2)+j*3+(0 if red_machine else 4))%12
            bottle=kind%4 in (1,2)
            h=.128 if bottle else (.112 if kind%3==2 else .151)
            r=.0324 if bottle else .035
            s.sail(('Drinks','ffffff'),10,1,lambda u,v:(
                px+r*sin((u-.5)*tau),py+h*v,pz+r*cos((u-.5)*tau)),
                'can'+str(kind),smooth=True)
            if bottle:
                s.rod(('Enamel','b4c9c2'),(px,py+h,pz),(px,py+h+.032,pz),r,10,.014,False)
                s.rod(strip,(px,py+h+.031,pz),(px,py+h+.052,pz),.015,10)
            else:
                s.rod(rim,(px,py+h-.002,pz),(px,py+h+.005,pz),.033,10)
            s.face('cost1' if hot else 'cost0',(px,y+.027,f+.181),.072,.023,lit=True)
            s.box(black,(px,y-.012,f+.178),(.071,.019,.017))
            s.box(cool,(px,y-.012,f+.19),(.05,.008,.007))
    s.quad(glass,(cx-.456,1.11,f+.15),(cx+.456,1.11,f+.15),
           (cx+.456,1.855,f+.15),(cx-.456,1.855,f+.15))


def plant(s,x,y,z,r=.172):
    terra=('Wash','b86641')
    s.rod(terra,(x,y,z),(x,y+.248,z),r*.73,12,r)
    s.rod(shade(terra,1.27),(x,y+.218,z),(x,y+.262,z),r*1.08,12)
    s.rod(('Stone','443528'),(x,y+.26,z),(x,y+.268,z),r*.98,12)
    for i in range(42):
        a=i*2.4
        height=R.uniform(.155,.391)
        reach=R.uniform(.07,.253)
        start=R.uniform(.01,.13)
        w=R.uniform(.011,.034)
        def leaf(u,v):
            length=start+reach*(.32*v+.68*v*v)
            bend=height*(.85*v+.31*sin(v*pi))-.12*v*v
            span=w*(u-.5)*2*(.12+sin(v*pi))
            return (x+length*sin(a)-span*cos(a),y+.26+bend+abs(span)*.42,z+length*cos(a)+span*sin(a))
        s.sail(('Wash',R.choice(['81933e','49642d','769542','48561e','728a3c'])),2,3,
               leaf,smooth=True,tint=lambda u,v:.45+.55*v)


def crate(s,x,y,z,paint0):
    s.box(shade(paint0,.7),(x,y+.016,z),(.512,.031,.36),.006)
    for i in [-1,1]:
        s.box(paint0,(x+.244*i,y+.134,z),(.031,.26,.358))
        for j in [-1,1]:
            s.box(paint0,(x+.242*i,y+.132,z+.169*j),(.038,.268,.033))
            s.box(paint0,(x,y+.076+.056*j,z+.176*i),(.52,.071,.026))
        s.box(paint0,(x,y+.24,z+.174*i),(.527,.045,.034))
        for j in range(8):
            s.box(paint0,(x+(j-3.5)*.066,y+.164,z+.178*i),(.014,.151,.019))


def furnishings(s):
    s.section='Outside seating'
    # A slatted seat worn to a lighter hue at its leading edge.
    for x in [-4.073,-2.76]:
        for z in [-.359,-.848]:
            s.box(old,(x,.332,z),(.079,.407,.082),.009)
        s.box(old,(x,.491,-.603),(.095,.083,.656),.005)
    for i in range(5):
        s.box(shade(wheat,1.-i*.076),(-3.416,.55,-.343-i*.134),(1.721,.055,.125),.007)
    s.box(old,(-3.416,.375,-.66),(1.374,.102,.066),.005)
    plant(s,-2.425,.13,-.381,.134)
    plant(s,.564,.13,-.394,.138)
    s.section='Crates'
    redbox=('Wash','ad3e2a')
    crate(s,.975,.13,-.73,redbox)
    crate(s,.964,.394,-.715,('Wash','89402e'))
    crate(s,1.515,.13,-.76,('Wash','b97d2f'))
    for i in range(6):
        for j in range(3):
            x=1.313+i*.079
            z=-.855+j*.09
            s.rod(('Enamel','47694a'),(x,.16,z),(x,.395,z),.031,7,.021)
            s.rod(('Enamel','48563d'),(x,.393,z),(x,.46,z),.0165,7)
    # Painted recycling bin under the far end of the eave.
    s.section='Can return'
    s.box(('Enamel','928e7f'),(1.89,.483,-.644),(.248,.71,.471),.028)
    s.box(('Enamel','c6c0aa'),(1.89,.86,-.644),(.263,.194,.482),.041)
    s.rod(black,(1.89,.849,-.426),(1.89,.849,-.399),.068,24)
    s.rod(shade(steel,.12),(1.89,.848,-.402),(1.89,.848,-.395),.051,24)
    s.face('recycle',(1.89,.684,-.406),.153,.085)
    for y in [.569,.527,.485]:
        s.box(frame,(1.89,y,-.405),(.136,.018,.014))
    service(s)


def service(s):
    s.section='Rear service equipment'
    for x in (-3.429,2.991):
        for dx in [-.341,.341]:
            s.box(concrete,(x+dx,.163,-6.045),(.108,.132,.404),.012)
        s.box(shade(paint,.85),(x,.536,-6.048),(.937,.657,.364),.027)
        s.rod(black,(x+.128,.53,-6.213),(x+.128,.53,-6.241),.264,26)
        s.rod(frame,(x+.128,.53,-6.242),(x+.128,.53,-6.257),.073,16)
        for i in range(15):
            dx=(i-7)*.035
            length=sqrt(max(0,.262**2-dx**2))
            s.box(paint,(x+.128+dx,.53,-6.253),(.009,2*length,.013))
            if i%3==1:s.box(paint,(x+.128,.53+dx,-6.268),(2*length,.012,.01))
        for i in range(9):
            s.box(frame,(x-.319,.367+i*.044,-6.233),(.152,.015,.014))
        s.pipe(steel,[(x-.475,.46,-6.061),(x-.616,.46,-6.061),(x-.642,.637,-5.982),
                      (x-.642,1.629,-5.982),(x-.618,1.779,-5.84)],.025,8)
        s.box(frame,(x-.653,1.964,-5.958),(.247,.37,.136),.014)
        s.pipe(black,[(x-.654,2.04,-6.023),(x-.654,2.626,-6.024),(x-.637,2.69,-5.854)],.012,6)
    for k in [-1,1]:
        x=4.946*k
        s.pipe(steel,[(x,2.817,-5.647),(x,.357,-5.647),(x,.212,-5.569),(x,.157,-5.384)],.047,10)
        for y in [.622,1.997,2.681]:
            s.rod(frame,(x,y-.025,-5.647),(x,y+.025,-5.647),.063,10)
        s.box(frame,(4.919*k,1.987,-3.607),(.195,.462,.324),.017)
        s.box(paint,(5.026*k,1.987,-3.607),(.03,.398,.278),.008)
        s.rod(black,(5.039*k,2.048,-3.607),(5.089*k,2.048,-3.607),.085,18)
        s.rod(steel,(5.089*k,2.048,-3.607),(5.099*k,2.048,-3.607),.068,18)
        s.pipe(black,[(4.939*k,1.757,-3.607),(4.944*k,1.387,-3.607),
                      (4.953*k,1.191,-3.713),(4.882*k,.36,-3.784)],.017,8)

