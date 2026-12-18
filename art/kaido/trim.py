"""Moulded panels, tubular door pulls, seat shells, quilting and overhead trim."""
from kaido.kit import *


def seat(room,s):
    cx=s*.364
    # Sculpt the padded shell behind the insert. The side wings build from
    # the lumbar region to the shoulders and roll back at the headrest.
    stations=[(.332,.438,.305,.419),(.417,.471,.292,.439),
              (.528,.467,.286,.447),(.638,.457,.294,.459),
              (.761,.452,.311,.477),(.849,.47,.319,.488),
              (.911,.428,.355,.49),(.962,.347,.378,.487),
              (.976,.304,.409,.477)]
    loft('Seat back shell',room,cabin,[
        [(cx+x,y,(front+back)*.5-z) for x,z in contour(w,back-front,.042,4)]
        for y,w,front,back in stations],True)
    for side in SIDES:
        bolster=[(.435,.188,.103,.285,.074),(.469,.193,.122,.283,.068),
           (.567,.191,.118,.286,.069),(.731,.19,.104,.292,.071),
           (.821,.191,.116,.302,.081),(.87,.188,.113,.318,.08),
           (.93,.154,.092,.349,.056),(.952,.133,.068,.379,.038)]
        loft('Shoulder bolster',room,cabin,
           [[(cx+side*(x+a),y,z-b) for a,b in contour(w,depth*2,.043,4)]
               for y,x,w,z,depth in bolster],True,side<0)
        edge=[(cx+side*(x-.022),y,z-d+.002) for y,x,w,z,d in bolster]
        tube('Bolster piping',room,gasket,edge,.00245,6)
        embroidery('Bolster welt',room,cord,[(x+side*.005,y,z+.001) for x,y,z in edge],pitch=.006)
        thigh=[(-.125,.177,.088,.398,.063),(-.076,.182,.107,.42,.103),
               (.083,.187,.109,.416,.144),(.219,.192,.111,.422,.144),(.308,.182,.087,.416,.13)]
        loft('Thigh support',room,cabin,
            [[(cx+side*(x+a),y+b,z) for a,b in contour(w,h,.036,5)]
             for z,x,w,y,h in thigh],True,side<0)
        tube('Thigh piping',room,cord,[(cx+side*(x-.017),y+h*.5,z) for z,x,w,y,h in thigh],.00139)
        bar('Headrest rod',room,rotor,(cx+side*.063,.965,.424),(cx+side*.063,1.045,.444),.008,10)
        bar('Headrest clip',room,trim,(cx+side*.063,.963,.424),(cx+side*.063,.984,.428),.016,10)
    loft('Head restraint',room,cabin,[
        [(cx+x,y,z-a) for x,a in contour(w,d,.039,5)]
        for y,z,w,d in [(.987,.449,.197,.069),(.995,.45,.246,.092),(1.009,.452,.275,.115),
                        (1.029,.455,.283,.12),(1.103,.475,.276,.122),(1.132,.48,.263,.113),
                        (1.149,.484,.246,.101),(1.158,.487,.221,.074),(1.162,.488,.191,.055)]],True)
    for dy,w,z in [(.432,.41,-.079),(.4,.39,.234)]:
        pad('Seat support',room,trim,(cx,dy-.066,z),w,.089,.175,.039,steps=2)
    pad('Front pad',room,fabric,(cx,.394,.093),.326,.113,.449,.044,(.06,0,0),3)
    # An unbroken, dished cushion leaves valleys where it is quilted to the
    # foam. Return the top and bottom edges into the structural shell.
    lumbar=profile([(.407,.299),(.46,.257),(.548,.244),(.7,.271),(.776,.283),
                    (.834,.29),(.906,.34),(.951,.355),(.968,.421)])
    def back(u,v):
        x=u*2-1
        y=.407+.561*v
        z=lumbar(y)+.0097*cos(tau*5.37*v)**9-.012*x*x+.034*abs(x)**8
        return cx+.168*x,y,z
    grid('Quilted seat insert',room,fabric,14,60,back,True)
    for side in SIDES:
        tube('Insert bead',room,cabin,[(cx+side*.132,y,z-.011) for y,z in [
            (.463,.265),(.606,.27),(.776,.286),(.863,.31),(.95,.354)]],.0027)
    def cushion(u,v):
        x=u*2-1
        y=.466-.015*v+.01*x*x-.007*(.5+.5*cos(v*tau*4))**7-.018*x**10
        y-=.056*fade(.18,0.,v)+.017*fade(.81,1.,v)
        return cx+.163*x,y,-.12+.409*v
    grid('Seat cushion inset',room,fabric,12,41,cushion,True)
    pad('Seat hinge',room,trim,(cx+.218*s,.418,.336),.064,.145,.133,.026,steps=2)
    bar('Recline drive',room,gasket,(cx+.237*s,.434,.323),(cx+.259*s,.434,.323),.042,18,.039)
    # The receiver sits to the inboard side of each cushion.
    pad('Buckle',room,gasket,(cx-s*.225,.44,.214),.037,.118,.066,.008,(.24,0,0),2)
    pad('Belt release',room,cord,(cx-s*.226,.492,.222),.026,.017,.046,.005,(.24,0,0))


def rear_seats(room):
    pad('Parcel shelf',room,cabin,(0,.823,1.226),1.479,.081,.654,.03,steps=2)
    pad('Rear squab',room,cabin,(0,.432,.798),1.394,.149,.448,.051,(.114,0,0),2)
    pad('Rear seat back',room,cabin,(0,.623,1.04),1.416,.436,.203,.067,(.278,0,0),3)
    for s in SIDES:
        pad('Rear seat insert',room,fabric,(s*.362,.659,.949),.425,.351,.129,.056,(.279,0,0),3)
        pad('Rear bolster',room,fabric,(s*.352,.465,.772),.411,.105,.36,.044,(.082,0,0),2)
        pad('Rear head pad',room,cabin,(s*.35,.854,1.011),.277,.113,.149,.042,(.269,0,0),2)
        pad('Bass speaker',room,trim,(s*.454,.861,1.229),.251,.029,.153,.013,steps=2)
        for i in range(11):
            pad('Speaker slot',room,gap,(s*(.351+i*.02),.875,1.23),.01,.003,.128,0)
        for x in [.153,.574]:
            tube('Rear panel seam',room,cord,[(x*s,.531,.844),(x*s,.741,.902),(x*s,.802,.931)],.0014)
    pad('Parcel well',room,gasket,(0,.867,1.304),.402,.019,.162,.008)


def door(room,s):
    # Roll the waist inward far enough to cover the exterior sill. Match its
    # mild rising beltline rather than fitting a level slab to the glass.
    def at(x,y,z):
        return (s*(x+.012*fade(.358,.715,z)),y+.012*(z+.215),z)
    def line(x,y,z0,z1):
        return [at(x,y,lerp(z0,z1,i/24)) for i in range(25)]
    zscale=[-.685,-.627,-.53,-.284,-.124,.167,.358,.56,.703,.781]
    def card(label,mat,rows):
        grid(label,room,mat,len(rows)-1,len(zscale)-1,
             lambda u,v:at(*rows[round(u*(len(rows)-1))],zscale[round(v*(len(zscale)-1))]),s>0)
    card('Leather waist rail',cabin,[(.718,.714),(.694,.736),(.68,.77),(.679,.785),
        (.683,.801),(.691,.809),(.71,.816),(.74,.816),(.773,.809),(.80,.801)])
    card('Sill scraper',gasket,[(.748,.807),(.751,.823),(.755,.826),(.77,.824),(.778,.799)])
    card('Door skin',trim,[(.706,.792),(.705,.677),(.705,.608),(.709,.431),(.713,.315),(.746,.259),(.789,.254)])
    tube('Waist piping',room,gap,line(.682,.793,-.71,.689),.00184)
    embroidery('Door double stitch',room,cord,line(.684,.8,-.708,.694),.00085,.0064)
    # The upper pad wraps around the handle and sweeps back up at the elbow.
    def padpoint(u,v):
        z=-.405+1.068*u
        top=.684+.008*z+.062*fade(-.111,.62,z)
        bottom=.441+.091*fade(-.098,.628,z)
        x=.704-.024*sin(pi*v)**.35-.006*sin(pi*u)
        x+=.025*(fade(.21,.0,u)+fade(.935,1.,u))
        return s*x,lerp(bottom,top,v),z
    grid('Upholstered door insert',room,fabric,24,12,padpoint,s>0)
    for v in (.037,.963):
        tube('Door insert piping',room,gasket,[padpoint(i/26,v) for i in range(27)],.00229,5)
    # The pull lives inside an elliptical pocket, clear of the steering hand.
    def catch(u,v,w):return s*(.676-w),.665+v,-.245+u
    frame('Handle bezel',room,cabin,catch,.196,.083,.022,
         [(.009,-.044),(.006,-.01),(.003,.004),(-.003,.007),(-.008,.003)],5)
    frame('Catch recess',room,gap,catch,.18,.068,.018,[(.0,-.021),(.0,.0025)],4,True)
    tube('Door release',room,alloy,[catch(x,y,z) for x,y,z in [
        (-.066,.002,.001),(-.051,.008,.019),(-.027,.009,.023),(.016,.011,.023),
        (.041,.013,.018),(.054,.014,.01)]],lambda t:.008+.002*cos(4*t),10,caps=True)
    pad('Lock latch',room,gasket,catch(.065,.006,.011),.021,.035,.021,.004)
    pad('Lock telltale',room,cord,catch(.065,.015,.023),.003,.012,.015,.0012)
    # A finger pocket behind the pull, switches and a moulded map bin.
    pad('Armrest',room,cabin,(s*.649,.535,.081),.122,.089,.534,.034,(.023,0,0),3)
    pad('Armrest pad',room,fabric,(s*.644,.561,.179),.102,.056,.316,.026,(-.004,0,0),2)
    embroidery('Elbow seam',room,cord,[(s*.596,.576,z) for z in [.057,.136,.224,.305]],pitch=.0054)
    for u in [0,1]:
        pad('Pull anchor',room,trim,(s*.647,.57,-.149+.184*u),.065,.089,.049,.017)
    tube('Door pull',room,trim,[(s*x,y,z) for x,y,z in [
        (.671,.642,-.232),(.657,.602,-.203),(.642,.587,-.155),
        (.635,.58,-.102),(.636,.578,-.064),(.639,.578,.038)]],.016,10)
    pad('Window switch pocket',room,gap,(s*.641,.592,-.018),.082,.021,.111,.008)
    for j in ([-1,1] if s>0 else [0]):
        dx=s*(.642+.016*j)
        pad('Window switch',room,trim,(dx,.607,-.017),.028,.018,.052,.004,(-.12,0,0),2)
        pad('Window tick',room,rotor,(dx,.617,-.011),.012,.001,.003,0)
    pad('Map pocket',room,cabin,(s*.679,.372,.174),.078,.116,.585,.028,(.011,0,0),2)
    pad('Map slot',room,gap,(s*.675,.43,.178),.042,.006,.535,.002)
    base=(s*.672,.416,-.278)
    bar('Speaker cup',room,cabin,(s*.712,.416,-.278),base,.099,26,.089)
    ring('Speaker surround',room,trim,base,.081,.005,0,28,5)
    bar('Speaker grille',room,gap,base,(s*.667,.416,-.278),.077,24)
    strokes('Grille wires',room,trim,[((s*.664,.416+d,-.278-sqrt(.074**2-d*d)),
            (s*.664,.416+d,-.278+sqrt(.074**2-d*d))) for d in [i*.0077 for i in range(-9,10)]],.00172)
    # Rear quarter card continues underneath the fixed light.
    pad('Rear quarter card',room,cabin,(s*.712,.578,.987),.132,.558,.606,.048,steps=2)
    tube('Belt seam',room,gap,line(.698,.776,.74,1.32),.004)


def pillars(room,s):
    # Continuous header beneath the painted A rail, with a soft return over
    # the leading corner. The outer edge no longer protrudes through the paint.
    def pillar(u,v):
        z=lerp(-.872,lerp(-.68,.019,v),u)
        q=Vector(pane(s,z,v,-.017))
        q.x-=s*(.006+.012*sin(pi*u))
        q.y-=.013*v
        q.z+=.006*v
        return q
    grid('A post insert',room,fabric,14,22,pillar,s<0)
    tube('Window weatherstrip',room,gasket,[pillar(1,k/27) for k in range(28)],.014,8)
    tube('A post welt',room,cabin,[pillar(.889,k/25) for k in range(26)],.0041,6)
    tube('A post return',room,cabin,[(x-s*.022,y-.022,z) for x,y,z in
        [roof(lerp(-.849,-.111,i/19),s) for i in range(20)]],.027,10)
    tube('Screen bead',room,gasket,[(x-s*.031,y-.033,z) for x,y,z in
        [roof(lerp(-.833,-.128,i/19),s) for i in range(20)]],.012,7)
    tube('Headliner seal',room,trim,[(x-s*.014,y-.022,z) for x,y,z in
        [roof(lerp(-.16,.84,i/21),s) for i in range(22)]],.032,8)
    # Moulded closing pieces follow the roof radius at the A pillar.
    loft('Header corner',room,cabin,[
        [(s*(x+u),y+v,z) for u,v in contour(w,h,.026,4)]
        for x,y,z,w,h in [(.587,1.137,-.226,.044,.042),(.581,1.152,-.192,.051,.062),
         (.566,1.169,-.151,.066,.069),(.561,1.187,-.102,.071,.07),
         (.566,1.201,-.043,.062,.057),(.575,1.208,.034,.049,.036)]],True,s<0)
    def bpost(t):
        return (s*(.704-.118*t),.788+.443*t,.708-.141*t)
    tube('B post lining',room,cabin,[bpost(i/12) for i in range(13)],.042,9)
    cap=bpost(.62)
    pad('Shoulder guide',room,trim,(cap[0]-s*.028,cap[1],cap[2]),.054,.079,.092,.018)
    ring('Belt guide',room,rotor,(cap[0]-s*.05,cap[1],cap[2]),.023,.0035,0,16,5)
    belt=[(cap[0]-s*.054,cap[1]+.006,cap[2]),(s*.616,.979,.522),
          (s*.627,.858,.447),(s*.635,.62,.35),(s*.627,.476,.227),(s*.618,.304,.221)]
    grid('Belt webbing',room,gasket,3,len(belt)-1,
         lambda u,v:Vector(belt[round(v*(len(belt)-1))])+Vector((s*.005*sin(u*pi),0,(u-.5)*.047)),s<0)
    def cpost(u,v):
        return pane(s,lerp(lerp(1.281,.743,v),1.555,u),v,-.024)
    grid('C post lining',room,fabric,11,12,cpost,s>0)
    tube('Quarterlight seal',room,trim,[cpost(0,i/14) for i in range(15)],.013,7)


def canopy(room):
    grid('Headliner',room,fabric,26,14,lambda u,v:roof(lerp(-.133,.805,v),1.997*u-.9985,-.024))
    grid('Header surround',room,cabin,30,8,
         lambda u,v:roof(lerp(-.147,-.087,v),1.966*u-.983,-.024-.0047*sin(pi*v)))
    tube('Shade lip',room,trim,[roof(-.144,i/22-1,-.025) for i in range(45)],.0094,7)
    for s in SIDES:
        # Visors follow the tumblehome rather than cutting into the cabin.
        pad('Sun visor',room,cabin,(s*.328,1.237,-.036),.403,.023,.136,.011,(-.104,0,-s*.041),3)
        pad('Vanity flap',room,fabric,(s*.328,1.225,-.02),.219,.008,.088,.003,(-.104,0,-s*.041),2)
        for x in (.145,.505):
            pad('Visor clip',room,trim,(s*x,1.223,-.089),.032,.026,.034,.008,steps=2)
    pad('Map light case',room,cabin,(0,1.249,.054),.179,.029,.166,.013,steps=2)
    for s in SIDES:
        pad('Map light',room,rotor,(s*.04,1.233,.071),.07,.008,.065,.003)
        pad('Recessed switch',room,gasket,(s*.039,1.231,.008),.037,.011,.019,.004)
    # Rearview position and glass dimensions match the runtime mirror atlas.
    pad('Mirror foot',room,gasket,(0,1.22,-.224),.054,.046,.049,.01,(.44,0,0),2)
    bar('Mirror mount',room,trim,(0,1.219,-.236),(0,1.147,-.18),.009)
    pad('Interior mirror',room,trim,(0,1.149,-.17),.243,.064,.0262,.011,(-.06,.159,0),3)
    pad('Rearview',room,mirror,(.002,1.149,-.155),.228,.054,.005,.002,(-.06,.159,0),3)
    pad('Dipping tab',room,gasket,(.001,1.111,-.158),.032,.013,.019,.004,(-.42,.12,0),2)
    strokes('Mirror knurl',room,cabin,[((x,1.107,-.148),(x,1.114,-.149)) for x in [i*.004 for i in range(-3,4)]],.00087)


def make_trim(room):
    for s in SIDES:
        seat(room,s)
        door(room,s)
        pillars(room,s)
    rear_seats(room)
    canopy(room)
