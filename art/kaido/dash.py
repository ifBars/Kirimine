"""Driver-oriented fascia. Keep the gauge display and DIN artwork in their
existing body-space positions. Their day and night prints are supplied at run time."""
from kaido.kit import *

# The upper dash rolls down ahead of the vent frames, returns under the
# centre stack and narrows at each door. All trim shares this datum.
dash_curve=profile([(-.865,.774),(-.826,.786),(-.783,.796),(-.639,.806),(-.557,.805),
                    (-.496,.798),(-.457,.791),(-.435,.782),(-.422,.765),(-.416,.731)])


def deckpoint(x,z,dy=0.):
    y=dash_curve(z)
    y-=.013*(abs(x)/.757)**6
    y+=.004*exp(-((x+.372)/.28)**2)+.0035*exp(-((x-.319)/.184)**2)
    z+=.024*(abs(x)/.757)**2*(1.-.94*fade(-.797,-.419,z))
    return x,y+dy,z


def coaming(room):
    # The plenum bridges the base of the raked windshield and the dash.
    def cover(u,v):
        p=Vector(deck(-.841,(u*2-1)*.84,.006))
        q=Vector(deckpoint(p.x,-.779,-.003))
        return p.lerp(q,v)+Vector((0,.0038*sin(pi*v),0))
    grid('Cowl plenum',room,gasket,42,6,cover,True)
    strip=[-.868,-.843,-.826,-.81,-.788,-.767,-.734,-.68,-.629,-.574,-.531,
           -.489,-.459,-.443,-.433,-.425,-.421,-.418,-.416]
    grid('Swept dash cap',room,cabin,46,len(strip)-1,
         lambda u,v:deckpoint(.757*(2*u-1),strip[round(v*(len(strip)-1))]),True)
    pad('Dash beam',room,gasket,(0,.618,-.611),1.495,.307,.404,.046,steps=3)
    pad('Knee rail',room,cabin,(0,.516,-.566),1.461,.124,.343,.056,steps=3)
    for z,material,radius in [(-.471,gap,.0019),(-.475,cord,.00075),(-.467,cord,.00075)]:
        pts=[deckpoint(-.728+i*.029,z,.00022) for i in range(31)]
        if material==cord:embroidery('Dash double stitch',room,material,pts,radius)
        else:tube('Dash cap joint',room,material,pts,radius,5)
    # Passenger pad and the inset lid cut around its own moulding.
    face=lambda x,y,z:(x-.371,y+.737,z-.406)
    frame('Passenger pad',room,cabin,face,.377,.109,.034,
        [(.011,-.034),(.007,-.009),(.003,0),(.0,.004),(-.006,.005)],6,True)
    for m,y,d in [(gap,.696,.0023),(trim,.691,.0028)]:
        tube('Pad piping',room,m,[(-.592+i*.0277,y,-.400+.0025*sin(i*.139)) for i in range(17)],d)
    for s in SIDES:
        # Recessed demister ducts. Their slats follow the compound top skin.
        def at(u,v,w):
            return deckpoint(s*.316+u,-.749+v+s*u*.039,w)
        frame('Screen duct',room,trim,at,.455,.048,.019,
            [(.004,-.007),(.003,.002),(0,.0041),(-.002,.004),(-.004,.0013)],5)
        grid('Demister cavity',room,gap,18,1,lambda u,v:at((u-.5)*.443,(v-.5)*.039,.0013))
        for j in (-1,0,1):
            tube('Plenum slat',room,gasket,[at((i/17-.5)*.445,.0098*j,.0027) for i in range(18)],.0018,5)
        strokes('Defroster dividers',room,trim,[(at(dx,-.019,.0028),at(dx,.019,.0028))
             for dx in [j*.022 for j in range(-9,10)]],.0013)
        # Short ducts at the ends direct warm air onto the side glass.
        def end(u,v,w):
            return deckpoint(s*(.642+.838*u-.546*v),-.68+.546*u+.838*v,w)
        frame('Side demister',room,gap,end,.121,.049,.016,[(.001,-.005),(0,.002),(-.003,.003)],4,True)
        strokes('Side deflectors',room,trim,[(end(u,-.018,.004),end(u+.003,.018,.004))
                for u in [-.049+i*.012 for i in range(9)]],.0022,5)
        # Flush tweeters with a perforated steel surround.
        def point(a,r,dy=0.):
            return deckpoint(s*.641+r*cos(a),-.552+r*sin(a),dy)
        loft('Dash tweeter',room,gasket,
             [[point(i*tau/32,r,z) for i in range(32)] for r,z in [(.042,-.002),(.041,.0021),(.037,.004),(.033,.003)]],True)
        tube('Tweeter bead',room,trim,[point(i*tau/40,.038,.0033) for i in range(40)],.00114,5,True)
        grating=[]
        for i in range(-7,8):
            x=.0043*i
            z=sqrt(.033**2-x*x)
            grating.append((deckpoint(s*.641+x,-.552-z,.0036),deckpoint(s*.641+x,-.552+z,.0036)))
        strokes('Speaker mesh',room,trim,grating,.00116)
    # A deep glove box return, a flush lock and a recessed finger catch.
    at=lambda u,v,w:(-.388+u,.587+v,-.377+w-.043*v)
    frame('Glovebox joint',room,gap,at,.466,.185,.026,[(.006,-.057),(.004,-.005),(0,0)],5,True)
    frame('Glove lid',room,cabin,at,.46,.178,.023,[(.002,-.018),(0,.005),(-.003,.009),(-.012,.011)],5,True)
    escutcheon('Catch pocket',room,gap,(-.391,.636,-.36),.147,.055,.017)
    escutcheon('Recessed latch',room,trim,(-.391,.646,-.351),.128,.028,.008,.013)
    pad('Latch inlay',room,rotor,(-.397,.637,-.35),.085,.004,.005,.001)
    cylinder('Glovebox lock',room,rotor,(-.337,.646,-.35),[(.009,-.003),(.008,.002)],16,True)
    pad('Keyway',room,gap,(-.337,.646,-.347),.0017,.011,.002,0)


def brow(room):
    # The inner edge clears the active panel (x=.151 to .589, y<=.827).
    # A soft dome and off-centre shoulder blend into the full width fascia.
    def arc(width,h,r,z,xo):
        points=[]
        def sample(x,y):
            t=abs(x)/width
            return xo+x,y+.0077*(1-t*t),z-.0092*t*t
        for i in range(-20,21):
            s=1 if i>=0 else -1
            u=min(1.,abs(i)/10)
            a=max(0,abs(i)-10)*pi/20
            x=s*((width-r)*u+r*sin(a))
            points.append(sample(x,h-r*(1.-cos(a))))
        return points
    # Each line is one station of the leather instrument shroud.
    rows=[
        (.224,.779,.086,-.734,.354),(.242,.805,.080,-.652,.354),
        (.25,.836,.076,-.60,.355),(.248,.85,.074,-.54,.358),
        (.246,.858,.072,-.477,.358),(.243,.863,.070,-.412,.36),
        (.237,.863,.066,-.364,.364),(.234,.862,.061,-.331,.367),
        (.232,.860,.058,-.309,.369),(.231,.858,.054,-.299,.370),
        (.23,.856,.050,-.279,.370),(.23,.854,.048,-.263,.370),
        (.229,.852,.045,-.253,.370),(.228,.849,.044,-.247,.370),
        (.226,.845,.042,-.245,.370),(.224,.84,.040,-.246,.370),
        (.223,.837,.039,-.251,.370),(.222,.834,.038,-.26,.370),
        (.221,.831,.035,-.27,.370),(.22,.829,.033,-.284,.370)
    ]
    arch=[arc(*row) for row in rows]
    for s in SIDES:
        i=0 if s<0 else -1
        for j,row in enumerate(rows):
            x,y,z=arch[j][i]
            foot=min(y-.034,.637 if j<12 else .677)
            pts=[(x+s*dx,lerp(y,foot,t),z-t*.037) for t,dx in [(.27,.003),(.67,.002),(1.,-.006)]]
            if s<0:arch[j]=list(reversed(pts))+arch[j]
            else:arch[j].extend(pts)
    grid('Sculpted binnacle',room,cabin,len(arch[0])-1,len(rows)-1,
         lambda u,v:arch[round(v*(len(rows)-1))][round(u*(len(arch[0])-1))],True)
    tube('Instrument pad seam',room,gap,arch[9][2:-2],.00147,6)
    for sign in SIDES:
        p=[(x,y+.0003,z+sign*.0043) for x,y,z in arch[9][2:-2]]
        embroidery('Binnacle red thread',room,cord,p,.00077,.0058)
    tube('Eyebrow bead',room,gasket,arch[17][2:-2],.00195,5)
    escutcheon('Meter pack',room,dial,(.37,.713,-.283),.438,.228,.026,.089,.005,6)
    # Three stock instruments remain visible through the external glass.
    # Digital and analogue readings are rendered in front at z=-.271.
    for j,(x,r) in enumerate([(.279,.069),(.434,.069),(.548,.032)]):
        y=.742
        bar('Dial',room,dial,(x,y,-.292),(x,y,-.278),r,48)
        ring('Instrument rim',room,rotor,(x,y,-.279),r,.0026,n=48,steps=5)
        marks=[]
        for i in range(33):
            t=lerp(-2.32,2.32,i/32)
            def tick(rr):
                return x+rr*sin(t),y+rr*cos(t),-.276
            marks.append((tick(r*(.80 if i%4==0 else .91)),tick(r*.965)))
        strokes('Meter scale',room,night_panel,marks,.00098)
        sel=joint(['Tach','Speed','Boost'][j],room,(x,y,-.274))
        hull('Hand',sel,needle,
          [[-.0021,-r*.116,depth] for depth in [-.001,.0008]]+
          [[.0021,-r*.116,depth] for depth in [.0008,-.001]],
          [[-.00074,r*.884,depth] for depth in [-.001,.0008]]+
          [[.00074,r*.884,depth] for depth in [.0008,-.001]])
        cylinder('Axle',sel,trim,(0,0,0),[(.008,-.002),(.009,.002),(.0071,.004)],20,True)


def air_outlets(room):
    pad('Centre air box',room,trim,(0,.727,-.423),.315,.119,.106,.022,steps=3)
    for x in (-.634,-.076,.076,.653):
        z=-.365
        reach=.136 if abs(x)<.45 else .13
        def at(u,v,w):
            return x+u,.731+v,z+w
        frame('Outlet bezel',room,cabin,at,reach,.085,.014,
              [(.007,-.069),(.005,-.019),(.004,-.004),(.002,.001),(-.002,.003),(-.005,.002),(-.008,-.006)],4)
        escutcheon('Vent recess',room,gap,(x,.731,-.382),reach-.009,.078,.009,.04)
        for i in range(5):
            y=.731+.0148*(i-2)
            pad('Directional vane',room,trim,(x,y,-.369),reach-.016,.0037,.018,.00084,(-.136,0,0))
            if i in (1,3):pad('Vane edge',room,dial,(x,y-.00026,-.3596),reach-.02,.00121,.0014,0)
    # The rotating fingers and the vertical deflectors are in instruments.ts.


def stereo(room):
    escutcheon('Centre stack',room,cabin,(0,.594,-.356),.298,.219,.023,.149,.008,5)
    escutcheon('DIN pocket',room,gap,(0,.614,-.337),.272,.139,.011,.059)
    escutcheon('Tuner',room,trim,(0,.616,-.331),.26,.126,.007,.016)
    escutcheon('Slot bevel',room,gasket,(0,.66,-.33045),.175,.017,.004,.007,.001)
    escutcheon('Frequency',room,night_panel,(.002,.633,-.3261),.147,.032,.003,.011,.0012)
    for s in SIDES:
        p=(s*.104,.624,-.335)
        cylinder('Tuning ring',room,gap,p,[(.025,-.008),(.025,.006),(.022,.009)],24,True)
        cylinder('Knob',room,trim,p,[(.02,.005),(.02,.018),(.0183,.021)],24,True)
        ribbed('Knob grip',room,gasket,(p[0],p[1],-.329),(0,0,1),.012,.02025,23,.00095)
        ring('Knob bead',room,rotor,(p[0],p[1],-.3151),.0189,.00092,n=24,steps=4)
        for row in range(3):
            pad('Equaliser key',room,dial,(s*.104,.648+.009*row,-.328),.032,.006,.008,.0013)
    for i in range(6):
        x=-.065+.026*i
        pad('Preset',room,trim,(x,.586,-.3273),.021,.016,.014,.0027,steps=2)
    # Below the radio sit three mechanical air-conditioning knobs.
    escutcheon('Heater',room,trim,(0,.513,-.324),.257,.069,.012,.089,.0035,4)
    for i in (-1,0,1):
        p=(i*.076,.513,-.323)
        cylinder('Heater collar',room,gap,p,[(.029,-.004),(.029,.004),(.026,.005)],24,True)
        cylinder('Climate control',room,gasket,p,[(.023,.003),(.023,.014),(.0215,.018),(.019,.0188)],24,True)
        ribbed('Grip rib',room,trim,(p[0],p[1],-.32),(0,0,1),.011,.023,21,.0011)
        a=.521+i*1.2
        pad('Control blade',room,trim,(p[0],p[1],-.301),.009,.034,.008,.003,(0,0,a))
        pad('Index',room,night_panel,(p[0]-.013*sin(a),p[1]+.013*cos(a),-.2968),.0031,.006,.001,0,(0,0,a))
        marks=[]
        for j in range(11):
            angle=lerp(-2.42,2.42,j/10)
            def tick(r):return p[0]+r*sin(angle),p[1]+r*cos(angle),-.3182
            marks.append((tick(.0245),tick(.028)))
        strokes('Climate marks',room,rotor,marks,.0007,4)


def make_dash(room):
    coaming(room)
    brow(room)
    air_outlets(room)
    stereo(room)
