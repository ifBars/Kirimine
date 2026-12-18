"""Surface joinery, optics, cockpit and rolling stock of the original coupe."""
from coachwork import *
from math import atan2, tau

ink=material('Ink','17302c',.48,.22)
burnished=material('Titanium','534653',.31,.83)
light_red=material('BrakeBar','dd1f13',.2,.14,.45,('ff1905',.3))
night_panel=material('Instruments','15181b',.51,0,0,('f49343',.96))
black_lens=material('BlackLight','230e16',.17,.35,.61)
clear=material('Optic','768390',.179,.7,.64,alpha=.55)
white_lens=material('Reversing','ded2b5',.24,.62,.36)
gold=material('Gold','dca659',.28,.8)
dial=material('Dial','13161b',.47)
needle=material('Vermilion','fb4519',.3,.22,.41,('ee3a0a',1.5))


def face(s,x,y,d):
    z=REAR if s>0 else FRONT
    q=x/side_xyz(1,z,y)[0]
    return end_xyz(s,q,y,d)


def panel(name,mat,s,x0,x1,y0,y1,d,camber=.0,skew=0):
    def patch(u,v):
        x=lerp(x0,x1,u)+skew*(v-.5)
        y=lerp(y0,y1,v)
        return face(s,x,y,d+camber*sin(pi*u)*sin(pi*v))
    return grid(name,body,mat,24,6,patch,s<0)


def optical(name,mat,s,x,y,r0,r1,d,d2=None,facets=44):
    def rim(u,v):
        r=lerp(r0,r1,v)
        return face(s,x+r*cos(pi*2*u),y+r*sin(pi*2*u),lerp(d,d2 if d2!=None else d,v))
    return grid(name,body,mat,facets,1,rim,s>0,wrap=True)


def insignia(s,x,y,d,k=1):
    for i in (0,1,2):
        a=x+k*(-.032+.025*i)
        tube('Summit emblem',body,chrome if i<2 else red,
             [face(s,a+dx*k,y+dy*k,d) for dx,dy in [(-.013,-.014),(.007,.017),(.018,.017),(-.002,-.014)]],.0031*k,6,True)


def rear():
    # A smoked tail panel flows around the corner into the side markers.
    panel('Tail housing',gap,1,-.84,.84,.585,.823,.004)
    panel('Tailglass',black_lens,1,-.834,.834,.592,.816,.009,.006)
    for side in SIDES:
        panel('Ruby surround',red_lens,1,side*.313,side*.826,.599,.807,.017,.006)
        for i in range(3):
            panel('Corner fluting',amber,1,side*(.786+i*.013),side*(.795+i*.013),.632,.773,.024)
        for x,r in ((.439,.087),(.658,.098)):
            x*=side
            y=.706
            optical('Recess',gap,1,x,y,r*.79,r,.031,.023)
            optical('Bright bezel',red_lens,1,x,y,r*.85,r*.94,.038,.031)
            optical('Running lamp',tail,1,x,y,r*.627,r*.855,.036,.038)
            optical('Outer fresnel',red_lens,1,x,y,r*.558,r*.627,.04,.035)
            optical('Inner lamp',tail,1,x,y,r*.474,r*.561,.037,.039)
            optical('Inner lens',red_lens,1,x,y,.002,r*.472,.041,.036)
            optical('Lamp core',light_red,1,x,y,.002,r*.282,.043,.042)
            for i in range(28):
                a=i*2*pi/28
                b=a+.029
                grid('Lens prism',body,red_lens,1,1,lambda u,v:face(1,x+r*(.639+.207*v)*cos(lerp(a,b,u)),
                     y+r*(.639+.207*v)*sin(lerp(a,b,u)),.039))
        panel('Reverse socket',gap,1,side*.219,side*.303,.617,.714,.02)
        panel('Reverse lens',white_lens,1,side*.228,side*.295,.626,.704,.023,.004)
        for i in range(5):
            panel('Reverse ribs',rotor,1,side*.228,side*.295,.633+i*.014,.635+i*.014,.028)
        tube('Rear return',body,gap,[face(1,side*lerp(.01,.842,i/24),.555,.004) for i in range(25)],.003)
        panel('Bumper marker trim',trim,1,side*.633,side*.792,.235,.284,.013)
        panel('Bumper marker',red_lens,1,side*.642,side*.783,.241,.277,.015,.009)
        # Turn the outboard edge around the quarter rather than ending it in mid air.
        grid('Side lamp',body,black_lens,9,3,lambda u,v:side_xyz(side,lerp(2.047+.084*(1-v),2.203,u),lerp(.647,.797,v),.004))
        grid('Side reflector',body,red_lens,9,3,lambda u,v:side_xyz(side,lerp(2.061+.072*(1-v),2.203,u),lerp(.657,.787,v),.006))
        grid('Corner lens',body,red_lens,3,3,lambda u,v:(
            Vector(face(1,side*.823,lerp(.655,.788,v),.023)).lerp(
                Vector(side_xyz(side,2.203,lerp(.657,.787,v),.006)),u)))
        block('Sill finisher',body,trim,(side*.781,.131,1.901),(.175,.05,.39),.021,(0,side*-.09,0))
    insignia(1,0,.727,.024,1.16)
    # Separate lighted registration recess and formed metal surround.
    block('Licence recess',body,trim,(0,.427,2.181),(.455,.229,.08),.034)
    block('Aluminium frame',body,alloy,(0,.424,2.222),(.358,.186,.014),.006)
    block('Plate',body,plate,(0,.424,2.229),(.338,.172,.009),.004)
    block('Plate light hood',body,paint,(0,.539,2.207),(.406,.035,.071),.012)
    for s in SIDES:
        block('Plate light',body,head,(s*.101,.518,2.23),(.057,.006,.019),.002)
        bar('Licence bolt',body,alloy,(s*.119,.479,2.23),(s*.119,.479,2.238),.007,10)
    license_glyphs()
    # Deep twin outlets with a rolled chrome edge and dark bores.
    panel('Rear diffuser',trim,1,-.776,.776,.127,.204,.023)
    for x in [-.512,-.392]:
        bar('Silencer',body,rotor,(x,.165,1.871),(x,.165,2.198),.071,24)
        bar('Exhaust',body,burnished,(x,.163,2.153),(x,.184,2.306),.051,30,.058,True)
        bar('Bore',body,gap,(x,.17,2.225),(x,.182,2.296),.049,30,.051)
        ring('Rolled tip',body,chrome,(x,.184,2.306),.054,.0045,n=32)
    for x in [-.232,.241,.578]:
        block('Strake',body,trim,(x,.13,2.079),(.014,.079,.242),.005,(.12,0,0))
    block('Rear tow mount',body,gap,(.495,.154,2.173),(.071,.06,.096),.012)
    ring('Tow eye',body,red,(.495,.158,2.227),.037,.008,n=20)


def license_glyphs():
    # Raised registration strokes, including the small mountain and valley marks.
    shapes={
      '2':[[(0,.77),(.04,.9),(.18,1),(.71,1),(.94,.88),(.95,.67),(.86,.59),(.06,.16),(0,0),(1,0)]],
      '4':[[ (.79,0),(.79,1),(.65,1),(0,.35),(0,.27),(1,.27) ]],
      '8':[[(.21,.49),(0,.61),(0,.86),(.19,1),(.8,1),(1,.86),(1,.62),(.76,.49),(.21,.49),(0,.36),
            (0,.13),(.18,0),(.8,0),(1,.14),(1,.36),(.76,.49)]],
      '7':[[(0,.8),(0,1),(1,1),(1,.94),(.33,0)]],
      '0':[[(.2,0),(0,.15),(0,.86),(.2,1),(.8,1),(1,.86),(1,.14),(.8,0),(.2,0)]],
      '3':[[(0,.89),(.22,1),(.8,1),(1,.84),(1,.63),(.7,.51),(.4,.51),(.75,.51),(1,.38),(1,.12),(.76,0),(.2,0),(0,.15)]],
      '-':[[(0,.48),(1,.48)]],
      '山':[[(0,.8),(0,0),(1,0),(1,.8)],[(.5,1),(.5,0)]],
      '川':[[(.14,1),(.14,.4),(0,0)],[(.55,.95),(.55,.15)],[(1,1),(1,0)]],
      'し':[[(.1,1),(.1,.22),(.29,0),(.68,0),(1,.26)]],
    }
    for string,x0,y,w,h,dx,r in [('24-87',-.105,.363,.037,.068,.054,.0047),
                                  ('山川302',-.066,.456,.019,.031,.028,.00235),
                                  ('し',-.149,.384,.021,.03,.03,.0025)]:
        for i,letter in enumerate(string):
            for stroke in shapes[letter]:
                tube('Embossing',body,ink,[(x0+i*dx+x*w,y+v*h,2.2348) for x,v in stroke],r,5,caps=True)


def nosework():
    panel('Upper grille',gap,-1,-.825,.825,.389,.55,.024)
    panel('Centre insert',trim,-1,-.272,.272,.414,.544,.029,.007)
    for y in [.43,.485,.536]:
        panel('Grille blade',rotor,-1,-.258,.258,y,y+.007,.037)
    insignia(-1,0,.492,.055,1.16)
    panel('Intercooler opening',gap,-1,-.495,.495,.171,.351,.023)
    panel('Core',rotor,-1,-.449,.449,.19,.313,.027)
    for i in range(11):
        y=.188+.0118*i
        panel('Cooling fin',trim,-1,-.446,.446,y,y+.005,.031)
    for i in range(6):
        x=-.405+.162*i
        panel('Fin support',alloy,-1,x,x+.006,.192,.31,.033)
    for s in SIDES:
        panel('Headlamp bevel',chrome,-1,s*.289,s*.785,.402,.542,.03)
        panel('Headlight liner',trim,-1,s*.295,s*.777,.409,.537,.034)
        for i,x0 in enumerate([.377,.526,.674]):
            x=x0*s
            y=.472
            scale=[.943,1.,.925][i]
            for name,mat,r0,r1,d0,d1 in [
                ('Recessed barrel',gap,.004,.062,.036,.037),
                ('Headlight trim',trim,.055,.061,.053,.038),
                ('Machined projector ring',chrome,.052,.055,.054,.053),
                ('Lamp edge',rotor,.047,.052,.049,.054),
                ('Reflector bowl',alloy,.031,.047,.04,.049),
                ('Lens seat',gap,.027,.032,.051,.039),
                ('Convex projector',head,.019,.027,.055,.051),
                ('Projector core',head,.00074,.019,.056,.055)]:
                optical(name,mat,-1,x,y,r0*scale,r1*scale,d0,d1,32)
            for j in range(18):
                a=tau*j/18
                grid('Bowl flute',body,rotor,1,1,lambda u,v:face(-1,
                    x+(.033+.013*v)*scale*cos(a+.091*u),y+(.033+.013*v)*scale*sin(a+.091*u),
                    .042+.0087*v))
        panel('Glass cover',clear,-1,s*.295,s*.782,.41,.541,.059,.015)
        # Seat the optic on a deep perimeter return, following the curve
        # right to the corner where the lens meets the indicator.
        perimeter=[(lerp(.291,.781,i/16),.408) for i in range(17)]
        perimeter+=[(.781,.452),(.781,.496)]
        perimeter+=[(lerp(.781,.291,i/16),.543) for i in range(17)]
        perimeter+=[(.291,.496),(.291,.452)]
        def lip(i,v):
            x,y=perimeter[i]
            return face(-1,x*s,y,lerp(.022,.058,v))
        grid('Lamp return',body,trim,len(perimeter),2,
             lambda u,v:lip(round(u*len(perimeter)),v),s>0,wrap=True)
        tube('Cover seal',body,gasket,[lip(i,1) for i in range(len(perimeter))],.0033,5,True)
        # A ribbed amber return wraps the body corner into the bumper line.
        def turn(u,v,depth=0):
            y=.416+.115*v
            if u<=.50:return face(-1,s*(.783+.105*u),y,.043+depth)
            p=Vector(face(-1,s*.8355,y,.043+depth))
            q=Vector(side_xyz(s,-2.159,y,depth+.004))
            t=2*u-1
            return p.lerp(q,t)+Vector((s*.009*sin(pi*t),0,0))
        grid('Indicator',body,amber,12,4,turn,s<0)
        for i in range(13):
            a=.022+i*.077
            grid('Indicator rib',body,clear,1,1,lambda u,v:turn(a+u*.021,.029+.941*v,.0021),s<0)
        for t in (0,1):
            tube('Turn lamp lip',body,gasket,[turn(i/12,t,.0008) for i in range(13)],.0034,5)
        panel('Intake',gap,-1,s*.561,s*.79,.176,.319,.03,.004,-s*.06)
        for y in [.192,.235,.278]:
            panel('Intake blade',rotor,-1,s*.587,s*.756,y,y+.01,.039)
        panel('Indicator repeat',amber,-1,s*.57,s*.76,.348,.378,.027)
        grid('Front lip',body,trim,24,4,lambda u,v:face(-1,.846*s*u,lerp(.091,.138,v),.024+.035*(1.-v)))
        tube('Bonnet shut',body,gap,[deck(lerp(-2.21,-.857,i/39),s*lerp(.674,.745,i/39),.002) for i in range(40)],.0036)
        tube('Flute',body,paint,[deck(lerp(-2.04,-.88,i/27),s*lerp(.524,.602,i/27),.0009) for i in range(28)],.0046)
    tube('Hood edge',body,gap,[deck(-2.211,lerp(-.678,.678,i/40),.002) for i in range(41)],.0036)
    tube('Bonnet cowl',body,gasket,[deck(-.841,lerp(-.807,.807,i/36),.003) for i in range(37)],.011)


def side_mirror(s):
    # The fairing, rubber seal and glass meet at nested rings. The outboard
    # end of the housing sweeps back toward the window.
    def section(theta, radius, depth):
        def power(t):
            return math.copysign(abs(t)**.781,t)
        x=.128*radius*power(cos(theta))
        y=.065*radius*power(sin(theta))
        return (s*(.982+.9659*x-.25882*depth),.91+y-.041*x,-.531+.25882*x+.9659*depth)
    count=36
    for title,mat,rows in [
        ('Mirror shell',paint,[(0,-.099),(.24,-.096),(.53,-.083),(.76,-.061),
                              (.921,-.032),(.997,-.002),(1,.021),(.989,.037),(.965,.048)]),
        ('Mirror surround',gasket,[(.965,.048),(.949,.053),(.914,.055),(.874,.054),(.856,.049)]),
        ('Silvered mirror',mirror,[(.856,.049),(.68,.052),(.47,.054),(.21,.055),(0,.056)])
    ]:
        verts=[]
        faces=[]
        prev=None
        for size,depth in rows:
            ring=[]
            for i in range(count if size>0 else 1):
                ring.append(len(verts))
                verts.append(section(i*pi*2/count,size,depth))
            if prev:
                for i in range(count):
                    j=(i+1)%count
                    if len(prev)==1: face=(prev[0],ring[j],ring[i])
                    elif len(ring)==1: face=(prev[i],prev[j],ring[0])
                    else: face=(prev[i],prev[j],ring[j],ring[i])
                    faces.append(face if s>0 else face[::-1])
            prev=ring
        mesh(title,body,mat,verts,faces)


def trimwork():
    for s in SIDES:
        # The seam points lie on the actual pressing, including the lower swage.
        for a,b in [(-.79,-.775),(.776,.705)]:
            tube('Door shut',body,gap,[side_xyz(s,lerp(a,b,(1-v)**3),
                 lerp(.215,corner(lerp(a,b,(1-v)**3)),v),.002) for v in [i/26 for i in range(27)]],.0034)
            tube('Door return',body,gap,[deck(a,s*lerp(.897,1,i/10),.001) for i in range(11)],.0037)
        tube('Door shut low',body,gap,[side_xyz(s,lerp(-.774,.704,i/40),.217,.003) for i in range(41)],.003)
        for a,b in [(-2.21,-1.701),(1.697,2.19)]:
            tube('Bumper joint',body,trim,[side_xyz(s,lerp(a,b,i/16),.496 if a<0 else .555,.003) for i in range(17)],.004)
        tube('Lower rocker fold',body,paint,[side_xyz(s,lerp(-.87,.894,i/36),.265+.021*i/36,.002) for i in range(37)],.006)
        oval('Handle recess',body,trim,(s*.9,.683,.568),(.014,.029,.106),20)
        block('Door lever',body,paint,(s*.917,.689,.574),(.027,.025,.162),.011,(0,s*.034,0))
        bar('Door keyhole',body,chrome,(s*.904,.68,.705),(s*.919,.68,.705),.011,10)
        oval('Side repeater',body,amber,(s*.893,.615,-.862),(.012,.023,.042),14)
        # Stalk, dark underside, colour-keyed aerodynamic cover and recessed lens.
        block('Mirror sail',body,trim,(s*.793,.837,-.593),(.066,.115,.168),.026,(.0,0,s*.22))
        bar('Mirror arm',body,trim,(s*.801,.844,-.605),(s*.961,.894,-.512),.042,12,.032)
        side_mirror(s)
        tube('Boot shut',body,gap,[deck(lerp(1.574,2.202,i/19),s*.79,.002) for i in range(20)],.0035)
        tube('Bonnet wiper',body,trim,[roof(-.792+.04*i/17,s*lerp(.04,.82,i/17),.015) for i in range(18)],.009)
    for i in range(9):
        tube('Demister',body,burnished,[roof(.915+i*.063,lerp(-.944,.944,j/24),.0017) for j in range(25)],.00095,4)
    # Flush round fuel flap and short flexible aerial.
    tube('Fuel flap',body,gap,[side_xyz(-1,1.818+.072*cos(i*pi/18),.676+.071*sin(i*pi/18),.0014) for i in range(36)],.0021,5,True)
    oval('Aerial collar',body,trim,(-.762,.878,1.68),(.025,.021,.023),12)
    bar('Aerial',body,trim,(-.762,.879,1.68),(-.769,1.101,1.763),.005,8,.002)


def exterior():
    rear()
    nosework()
    trimwork()

def wheel(hub,spin):
    lathe('Radial',spin,tire,[
        (.215,-.111),(.24,-.118),(.275,-.118),(.29,-.112),(.301,-.105),
        (.311,-.094),(.314,-.085),(.315,-.058),(.309,-.057),(.309,-.049),
        (.316,-.048),(.316,-.021),(.311,-.02),(.311,-.011),(.316,-.01),
        (.316,.01),(.311,.011),(.311,.02),(.316,.021),(.316,.048),(.309,.049),
        (.309,.057),(.315,.058),(.314,.085),(.311,.094),(.301,.105),
        (.29,.112),(.275,.118),(.24,.118),(.215,.111)],64)
    for r in (.238,.244,.28,.292):
        ring('Carcass bead',spin,tire,(.118 if r<.28 else .114,0,0),r,.00175,0,52,4)
    for i in range(50):
        a=i*2*pi/50
        for s in SIDES:
            grid('Tread siping',spin,gap,1,2,lambda u,v:(s*(.051+.047*v),
                (.31585-.0092*v**4)*cos(a+.013*u-.062*v),(.31585-.0092*v**4)*sin(a+.013*u-.062*v)))
    lathe('Wheel lips',spin,alloy,[(.208,.048),(.206,.09),(.213,.109),(.224,.11),
        (.228,.103),(.218,.092),(.218,-.108),(.201,-.108),(.2,.06)])
    lathe('Anodised dish',spin,bronze,[(.184,.037),(.191,.076),(.193,.089),(.203,.096),
        (.211,.098),(.214,.093),(.214,.076)])
    ring('Polished lip',spin,chrome,(.108,0,0),.221,.0042,0,64)
    bar('Vented rotor',spin,rotor,(.024,0,0),(.042,0,0),.167,48)
    for r in (.135,.159):
        ring('Turned edge',spin,alloy,(.042,0,0),r,.00165,0,42,4)
    for i in range(24):
        a=i*pi/12
        r=.14 if i%2==0 else .15
        bar('Drilling',spin,gap,(.042,r*cos(a),r*sin(a)),(.043,r*cos(a),r*sin(a)),.0047,6)
    bar('Hat',spin,bronze,(.034,0,0),(.085,0,0),.083,36,.071)
    bar('Cap',spin,trim,(.085,0,0),(.095,0,0),.038,24,.035)
    ring('Hub trim',spin,chrome,(.095,0,0),.032,.0019,0,24)
    block('Hub mark',spin,gold,(.096,0,0),(.002,.008,.04),0,(.68,0,0))
    for i in range(6):
        a=(i+.3)*pi/3
        def pos(l,w,x):
            return (x,l*cos(a)-w*sin(a),l*sin(a)+w*cos(a))
        def spoke(u,v):
            theta=2*pi*u
            def rounded(f): return math.copysign(abs(f)**.39,f)
            return pos(lerp(.052,.207,v),
                (.034-.016*sin(v*2.52))*rounded(cos(theta))+.022*v,
                .061+.018*sin(2.19*v)+.013*rounded(sin(theta)))
        grid('Forged spoke',spin,bronze,12,7,spoke,wrap=True)
    for i in range(5):
        a=i*pi*2/5
        pt=lambda x:(x,.052*cos(a),.052*sin(a))
        bar('Stud well',spin,gap,pt(.085),pt(.098),.0116,10)
        bar('Wheel nut',spin,chrome,pt(.097),pt(.107),.0085,6)
    block('Caliper',hub,red,(.04,0,.138),(.041,.156,.061),.017,(.24,0,0))
    block('Pad spring',hub,chrome,(.061,0,.138),(.003,.064,.007),0,(.24,0,0))


def cockpit():
    from kaido.dash import make_dash
    from kaido.wheel import make_wheel
    from kaido.console import make_console
    from kaido.trim import make_trim
    room=joint('Cabin',body)
    make_dash(room)
    make_wheel(room)
    make_console(room)
    make_trim(room)

