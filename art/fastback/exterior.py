"""Curved lenses, retractable headlight pods, panel breaks, aero and hardware."""
from form import *
from inscriptions import label, registration, crest


def panel(name, mat, sign, x0, x1, low, high, off, angle=0., rise=0., roundness=.009, bevel=.002, n=13, m=4):
    """Project a rolled rectangular panel onto a curved bumper by its developed width."""
    r = min(.46*(high-low), abs(x1-x0)*.22, roundness)
    def fit(u,v):
        # Place vertices on both corner fillets, including small indicators.
        if n>=6 and r>.002:
            k = min(3,n//3)/n
            f = r/abs(x1-x0)
            if u<k:
                u = f*(1.-cos(u/k*pi/2))
            elif u>1.-k:
                u = 1.-f*(1.-cos((1-u)/k*pi/2))
            else:
                u = lerp(f,1.-f,(u-k)/(1.-2*k))
        x = lerp(x0,x1,u)+angle*(v-.5)
        edge = min(u,1.-u)*abs(x1-x0)
        corner = r-sqrt(max(0,r*r-max(0,r-edge)**2))
        y = lerp(low+corner,high-corner,v)+u*rise
        d = off+bevel*4*v*(1.-v)*(.7+.3*sin(pi*u))
        return face(sign,x,y,d)
    grid(name,body,mat,n,m,fit,(x1<x0)!=(sign<0))
    return fit


def tailglass():
    # This is a sculpted one-piece smoke cover. Both banks of inner lenses are
    # concentric with it at the corner returns. Short raised ribs catch side light.
    def substrate(q,v,depth):
        x = q*(.759+.039*v-.009*(1-v)**5)
        y = lerp(.544+.035*q*q,.747-.024*q*q,v)
        return face(1,x,y,depth)
    for mat,d,b in ((gap,.006,0.),(smoke,.012,.006)):
        grid('Wrap lamp backing',body,mat,60,10,
             lambda u,v: substrate((u*2-1)*(1-b),lerp(2*b,1-2*b,v),d))
    for i in (0.,1.):
        curve('Tail seal',body,gap,[substrate(q,i,.008) for q in steps(-1,1,46)],.0046,6)
    for s in SIDES:
        def side_lens(u,v):
            inner = .204+.043*(1-v)
            x = lerp(inner,.744+.031*v,u)
            y = lerp(.573+.017*u,.724-.013*u,v)
            return face(1,s*x,y,.018+.005*sin(v*pi))
        grid('Tail prism block',body,ruby,26,8,side_lens,s<0)
        for j,(bottom,high) in enumerate([(.589,.626),(.657,.702)]):
            for mat,offset,pad in [(gap,.024,.004),(tail,.028,0.)]:
                a = (.244 if j==0 else .222)-pad
                b = (.674 if j==0 else .699)+pad
                panel('Twin rear signature',mat,1,s*a,s*b,bottom-pad,high+pad,offset,
                      angle=s*.014,rise=.011 if not j else -.005,roundness=.007,bevel=.003,n=22,m=3)
            # Small darker vertical flutes and a clear prismatic crown.
            for i,x in enumerate(steps(a+.02,b-.008,22)):
                y = lerp(0,.011 if j==0 else -.005,i/22)
                panel('Fresnel flute',ruby,1,s*(x-.0012),s*(x+.0012),bottom+y+.002,high+y-.002,
                      .032,angle=s*.007,roundness=.0004,bevel=.001,n=1,m=1)
        panel('Corner indicator',amber,1,s*.701,s*.735,.612,.692,.03,angle=s*.02,rise=.004,n=4)
        panel('Reverse lamp',reverse,1,s*.154,s*.206,.579,.628,.019,angle=-s*.011,n=6)
        for i in range(3):
            panel('Reverse scallop',steel,1,s*.159,s*.201,.588+.012*i,.59+.012*i,.023,
                  angle=-s*.001,roundness=.0002,n=4,m=1)
        curve('Lamp return',body,rubber,[substrate(s,t,.01) for t in steps(0,1,8)],.006,6)
    # An offset plate for the small stamped model script creates a continuous
    # surface behind the letters over the deepest portion of the recess.
    block('Tail badge insert',body,smoke,(0,.672,2.145),(.378,.068,.026),.009)
    label('TSURU',body,chrome,(-.154,.654,2.159),.04,.034,.068,.0027,.025)
    for name,mat,span,start,end,depth in [('High brake recess',gap,.315,.18,.448,.0037),
                                         ('High brake',brake,.307,.207,.421,.0059)]:
        grid(name,body,mat,20,3,lambda u,v:Vector(trailing((2*u-1)*span,lerp(start,end,v)))
             +Vector((0,0,depth)))
    block('Model mount',body,trim,(.426,.455,2.138),(.126,.057,.023),.009)
    label('Z',body,chrome,(.375,.437,2.151),.04,.036,.04,.0038,.21)
    label('X',body,caliper,(.424,.437,2.151),.04,.036,.04,.0038,.21)


def valance():
    # The cut-in diffuser follows the actual rounded bumper returns.
    def edge(q,v):
        y = .12 + (.141 + .025*(1-q*q))*v
        x = .714*q*(1.-.089*v)
        return face(1,x,y,.012+.032*(1-v)**3)
    grid('Rear diffuser',body,trim,38,6,lambda u,v:edge(2*u-1,v))
    curve('Rear splitter edge',body,rubber,[edge(q,0) for q in steps(-1,1,42)],.013)
    for x in (-.254,-.086,.086,.254):
        block('Diffuser vane',body,trim,(x,.118,2.048),(.015,.068,.223),.006,(.115,0,0),2)
    for s in SIDES:
        panel('Lower reflector gasket',gap,1,s*.557,s*.706,.311,.353,.009,angle=s*.008,n=10)
        panel('Rear marker',ruby,1,s*.563,s*.7,.318,.347,.014,angle=s*.007,n=10)
        curve('Pressed join',body,trim,[face(1,s*x,.512,.004) for x in steps(.213,.817,30)],.00335)
        def apron(u,v):
            z = lerp(1.676,2.147,u)
            roll = .015*(1.-v)**2*(1.-fade(.72,1.,u))
            return Vector(side(s,z,.113+.118*v,roll-.0015))
        grid('Quarter apron',body,paint,17,5,apron,s>0)
        grid('Folded apron',body,paint,17,2,lambda u,v:apron(u,0)+Vector((-s*.076*v,.009*v,0)))
        grid('Apron end return',body,paint,3,5,
             lambda u,v:apron(0,v)+Vector((-s*.049*u,0,.002*u)))
    # Single slash-cut titanium exhaust with a rolled stainless end.
    def pipe(u,v,r,shift=0):
        angle = u*2*pi
        return (-.472+r*cos(angle)-.024*v,.174+r*sin(angle)+.021*v,
                lerp(1.881,2.221,v)+.014*sin(angle)*v+shift)
    bar('Exhaust resonator',body,steel,(-.444,.19,1.673),(-.478,.18,2.018),.082,22,.072)
    bar('Exhaust surround',body,gap,(-.484,.187,2.023),(-.488,.193,2.095),.093,28,.081)
    grid('Burnt titanium tip',body,titanium,38,3,lambda u,v:pipe(u,v,.069),wrap=True)
    grid('Dark bore',body,gap,38,2,lambda u,v:pipe(u,v,.062),True,wrap=True)
    grid('Exhaust wall',body,gap,38,1,lambda u,v:pipe(u,1.,lerp(.062,.069,v)),wrap=True)
    curve('Rolled exhaust edge',body,chrome,[pipe(i/38,1.,.0655) for i in range(38)],.0041,6,True)
    curve('Blue heat ring',body,steel,[pipe(i/32,.956,.0695) for i in range(32)],.0024,5,True)
    block('Tow bracket',body,steel,(.469,.175,2.054),(.065,.043,.116),.015)
    ring('Tow loop',body,caliper,(.469,.158,2.119),.031,.0065,2,20,5)


def popups():
    for s in SIDES:
        def foot(u,v):
            x = .357 + .334*u + .018*v
            z = lerp(-2.052,-1.586,v)
            return Vector(top(z,s*x/(width(z)-.013)))
        def brow(u,v):
            p = foot(u,v)
            # The painted lid is a curved pressing, tapered nearly flush to the rear hinge.
            peak = .791-.012*(2*u-1)**2
            p.y = lerp(peak,foot(u,1.).y,v)+.005+.006*sin(pi*v)
            p.z -= .019*(1-v)
            return p
        def lower(u,v,t):
            a,b = foot(u,v),brow(u,v)
            a.y -= .012
            b.y -= .009
            return a.lerp(b,t)
        def optic_point(u,v,d):
            p = lower(u,0.,.174+.727*v)
            p.z -= d
            return p
        grid('Raised headlight lid',body,paint,14,11,brow,s>0)
        for i in (0.,1.):
            grid('Side shroud',body,trim,10,3,lambda u,v:lower(i,u,v))
            grid('Wing of lid',body,paint,10,2,lambda u,v:
                Vector(brow(i,u))+Vector((s*(2*i-1)*.001,-.016*v,0)))
            curve('Hinge seal',body,gap,[foot(i,t) for t in steps(0,1,12)],.006,6)
            # Three pressed ribs on the shroud between the lamp and its
            # hinge. They taper with the open cover, clear of the side seal.
            for j in range(3):
                def flute(u,v):
                    d=.079+.097*j+.039*u+.022*v
                    p=lower(i,d,.22+.58*v)
                    p.x+=s*(2*i-1)*(.0011+.0025*sin(pi*u))
                    return p
                grid('Lamp shroud flute',body,rubber,3,2,flute)
            for h in (.232,.744):
                p = lower(i,.024,h)
                bar('Cover screw',body,steel,p,p+Vector((s*(2*i-1)*.0024,0,0)),.0046,8)
        grid('Bezel',body,gap,15,6,lambda u,v:lower(u,0,v),s<0)
        grid('Lid nose',body,paint,16,3,lambda u,v:brow(u,0)+Vector((0,-.015*v,-.0015*v)))
        curve('Lid rolled edge',body,paint,[brow(u,0) for u in steps(0,1,18)],.005,6)
        curve('Pod pivot reveal',body,trim,[foot(u,1)+Vector((0,.002,0)) for u in steps(0,1,15)],.005)
        for mat, margin, d in [(alloy,.048,.004),(titanium,.066,.007)]:
            grid('Lamp seat',body,mat,14,4,
                 lambda u,v:optic_point(lerp(margin,1-margin,u),lerp(margin,1-margin,v),d))
        for j in (0,1):
            def jewel(a,r,d,k=1.):
                def arc(t):
                    return math.copysign(abs(t)**k,t)
                x=(.28+.441*j) + .191*arc(cos(a))*r
                y=.5+.411*arc(sin(a))*r
                return optic_point(x,y,d)
            for name,mat,r0,r1,d0,d1,k in [('Projector bezel',chrome,.80,1.,.017,.01,.57),
                                           ('Black annulus',gap,.7,.80,.015,.017,.57),
                                           ('Silver reflector',alloy,.37,.71,.011,.016,.57),
                                           ('Light crown',head,.46,.628,.017,.017,.82),
                                           ('Glass pupil',head,.018,.367,.024,.015,1.)]:
                grid(name,body,mat,24,1,lambda u,v:jewel(u*pi*2,lerp(r0,r1,v),lerp(d0,d1,v),k),wrap=True)
            for n in range(12):
                grid('Refractor',body,chrome,1,1,lambda u,v:
                     jewel((n+.21*u)*pi/6,.372+.33*v,.0174,.83))
        grid('Optical cover',body,optic,17,5,
             lambda u,v:optic_point(lerp(.051,.949,u),lerp(.042,.958,v),.026+.003*sin(pi*v)))


def front():
    popups()
    for s in SIDES:
        # Set the upper indicators into a single rolled dark moulding.
        panel('Running strip surround',trim,-1,.293*s,.746*s,.371,.456,.008,
              angle=s*.035,rise=-.012,roundness=.02,n=23)
        panel('Parking light',chrome,-1,s*.316,s*.583,.389,.444,.014,
              angle=s*.018,rise=-.008,roundness=.012,n=14)
        panel('Parking filament',head,-1,s*.323,s*.573,.409,.423,.018,
              angle=s*.004,rise=-.008,roundness=.006,n=14)
        panel('Marker cover',optic,-1,s*.317,s*.582,.389,.444,.022,
              angle=s*.018,rise=-.008,roundness=.01,n=14)
        panel('Signal',amber,-1,.594*s,.727*s,.381,.434,.016,
              angle=s*.018,rise=-.008,n=10)
        for i in range(6):
            x=.61+i*.0192
            panel('Signal prism',titanium,-1,x*s,(x+.002)*s,.384,.425,.019,angle=s*.009,n=1,m=1)
        panel('Brake air duct',gap,-1,.526*s,.726*s,.169,.304,.013,
              angle=-s*.052,rise=.008,roundness=.021,n=14,m=5)
        for j in range(3):
            panel('Duct vane',trim,-1,(.553-.014*j)*s,(.724-.014*j)*s,.192+.038*j,.203+.038*j,.019,
                  angle=-s*.004,rise=.006,roundness=.004,n=12,m=1)
    panel('Oil cooler mouth',gap,-1,-.464,.464,.154,.33,.016,roundness=.03,n=38,m=9)
    # The cooler is planar behind the more sharply curved outer pressing.
    # Its dark top and base turn back into the full width rubber reveal.
    def core(x,y,d):
        return (x,y,-2.225+.023*x*x-d)
    grid('Intercooler',body,steel,19,1,lambda u,v:core(lerp(-.389,.389,u),lerp(.18,.292,v),.0),True)
    for i in range(10):
        y=.181+.0115*i
        grid('Fin',body,trim,19,1,lambda u,v:core(lerp(-.389,.389,u),y+v*.0061,.002),True)
    for x in steps(-.365,.365,6):
        grid('Core edge',body,alloy,1,1,lambda u,v:core(x+u*.006,.181+.109*v,.003),True)
    for s in SIDES:
        grid('Core reveal',body,gap,3,6,lambda u,v:Vector(core(.387*s,y:=.178+.119*v,.003))
             .lerp(Vector(face(-1,.438*s,y,.016)),u))
    for y in (.178,.295):
        grid('Horizontal reveal',body,gap,19,3,lambda u,v:Vector(core(x:=lerp(-.392,.392,u),y,.003))
             .lerp(Vector(face(-1,x,y,.016)),v))
    curve('Bumper join',body,trim,[fascia(-1,q,.346,.0034) for q in steps(-1,1,60)],.0031)
    def chin(q,t):
        p=Vector(fascia(-1,q,.122+.043*t,.073*(1.-t)+.011))
        p.y -= (.018+.005*q*q)*(1-t)
        return p
    grid('Chin spoiler',body,paint,44,6,lambda u,v:chin(u*2-1,v))
    grid('Splitter',body,trim,44,5,lambda u,v:chin(2*u-1,0)+Vector((0,-.016*v,.088*v-.021)))
    curve('Splitter lip',body,trim,[chin(q,0)+Vector((0,-.003,-.021)) for q in steps(-1,1,50)],.0065,6)
    for s in SIDES:
        def return_edge(u,v):
            k = fade(0,.21,u)
            end = Vector(side(s,lerp(NOSE,-1.675,u),lerp(.105,.174,v),.009*(1.-v)**2-.001))
            return chin(s,v).lerp(end,k)
        grid('Front lip return',body,paint,17,4,return_edge,s>0)
        grid('Front tip return',body,paint,3,4,lambda u,v:return_edge(1,v)+Vector((-s*.037*u,0,-.002*u)))
        grid('Air dam base',body,trim,17,2,lambda u,v:return_edge(u,0)+Vector((-s*.094*v,.014*v,0)))
        curve('Rocker return',body,trim,[return_edge(v,0) for v in steps(0,1,20)],.0072)
    crest(body,lambda x,y:face(-1,x,.413+y,.006),1.07)


def mirror_pod(s):
    def section(a,k,d):
        def bold(t):
            return math.copysign(abs(t)**.812,t)
        x,z=.132*k*bold(cos(a)),.063*k*bold(sin(a))
        return (s*(.962+.974*x-.226*d),.886+z+.063*x,-.522+.226*x+.974*d)
    # The lens and seal share an edge, avoiding the intersecting ellipsoid
    # silhouettes visible in a cockpit mirror at grazing angles.
    for name,mat,rows in [
       ('Mirror cover',paint,[(0.,-.092),(.343,-.082),(.651,-.066),(.862,-.039),(.981,-.008),
                              (1.,.016),(.995,.037),(.982,.045)]),
       ('Mirror seal',trim,[(.982,.045),(.958,.049),(.927,.048),(.885,.044)]),
       ('Convex mirror',mirror,[(.885,.044),(.72,.045),(.46,.047),(0.,.048)])
    ]:
        surface=Network()
        surface.patch([i%28 for i in range(29)],rows,lambda i,row:section(i*pi/14,*row),s<0)
        surface.submit(name,body,mat)


def doors():
    for s in SIDES:
        # Panel breaks follow the pressing, including the rounded lower corners.
        for left in (False,True):
            a,b = (-.805,-.756) if left else (.762,.637)
            def seam(v):
                z = lerp(a,b,(1.-v)**1.2)
                return side(s,z,lerp(.227,top(z,1)[1],v),.0014)
            curve('Door edge',body,gap,[seam(v) for v in steps(0,1,28)],.003)
            curve('Shoulder shutline',body,gap,[top(a,q*s,.001) for q in steps(.888,1.,12)],.003)
        curve('Door sill reveal',body,gap,[side(s,z,.227,.003) for z in steps(-.756,.637,34)],.003)
        for a,b,h in [(NOSE,-1.647,.346),(1.589,REAR,.512)]:
            curve('Fascia split',body,trim,[side(s,z,h,.0025) for z in steps(a,b,22)],.003)
        def scoop(u,v):
            z = lerp(.679+.126*v,.899+.014*v,u)
            y = .246 + (.161+.042*u)*v + .012*u
            return Vector(side(s,z,y,.003+u*.007+.014*sin(pi*v)*u*u))
        grid('Cooling cove',body,gap,10,6,scoop,s>0)
        grid('Flared brake intake',body,paint,9,6,lambda u,v:scoop(.704+.296*u,v)+
             Vector((s*(.018-.031*u),.014*(v-.5),.008*u)),s>0)
        curve('Cove sill',body,paint,[scoop(.72,v)+Vector((s*.013,0,0)) for v in steps(0,1,8)],.007,6)
        for j in range(2):
            curve('Cove vane',body,trim,[scoop(t,.28+.27*j)+Vector((s*.004,0,0)) for t in steps(.05,.72,6)],.005,5)
        # Inset handle and key. The lever sits over the surface by 6 mm.
        p = Vector(side(s,.489,.651,.0025))
        oval('Lever socket',body,trim,p,(.014,.025,.101),18,(0.,s*.036,0.))
        block('Flush pull',body,paint,tuple(p+Vector((s*.011,.006,.0))),(.021,.022,.162),.009,(0.,s*.032,0.))
        q = Vector(side(s,.619,.648,.004))
        bar('Barrel',body,chrome,q,tuple(q+Vector((s*.009,0,0))),.0098,10)
        oval('Wing repeater',body,amber,side(s,-.864,.631,.004),(.009,.014,.036),12)
        # Three pieces form the pivot, housing and recessed mirror.
        lower_anchor = Vector(column(s,-.618,.194,.009))
        block('Mirror sail',body,trim,lower_anchor,(.054,.081,.164),.022,(.38,0,s*.18))
        bar('Mirror neck',body,trim,lower_anchor,(s*.92,.868,-.548),.041,12,.029)
        mirror_pod(s)
    curve('Fuel flap',body,gap,[side(-1,1.785+.071*cos(i*pi/18),.625+.071*sin(i*pi/18),.0018)
          for i in range(36)],.0028,5,True)


def upper_trim():
    for s in SIDES:
        curve('Bonnet return',body,gap,[top(z,s*lerp(.839,.736,fade(-2.20,-.96,z)),.002)
              for z in steps(-2.23,FRONT_GLASS,34)],.0034)
        curve('Boot reveal',body,trim,[top(z,s*.881,.001) for z in steps(HATCH,2.12,17)],.0033)
        curve('Wiper',body,rubber,[roof(-.903+.047*sin(u*pi),s*lerp(.021,.857,u),.007)
              for u in steps(0,1,24)],.008,6)
        oval('Wiper spindle',body,rubber,roof(-.935,s*.854,.004),(.017,.014,.017),10)
        curve('Wiper arm',body,trim,[roof(-.935+.079*u,s*lerp(.854,.455,u),.015)
              for u in steps(0,1,10)],.0062)
    curve('Hood reveal',body,trim,[top(-2.231,q,.003) for q in steps(-.839,.839,43)],.0035,6)
    curve('Cowl',body,trim,[top(-.985,q,.003) for q in steps(-.738,.738,36)],.009,7)
    # Fine screen-printed demister tracks on the inner face of the rear pane.
    for z in steps(.808,1.744,12):
        grid('Rear demister',body,titanium,25,1,
             lambda u,v:roof(z+.0019*(v-.5),lerp(-.958,.958,u),-.002))
    # Hide the motor under the bottom edge of the rear wiper.
    base=roof(1.781,.027,.002)
    oval('Wiper bearing',body,trim,base,(.024,.019,.018),12)
    curve('Rear wiper arm',body,trim,[roof(1.786-.13*v,.027+.431*v,.013) for v in steps(0,1,9)],.0066)
    curve('Rear wiper',body,trim,[roof(1.682-.052*u,.13+.646*u,.007) for u in steps(0,1,15)],.008)
    p=Vector(top(1.753,-.939,.001))
    oval('Radio grommet',body,trim,p,(.023,.015,.024),12)
    bar('Flexible mast',body,trim,p,p+Vector((-.014,.28,.148)),.0048,8,.0021)


def undercarriage():
    # The undersides of the front and rear returns taper into the chassis,
    # leaving a real gap for steering behind each wheel opening.
    for direction in SIDES:
        def floor_strip(u,v):
            q=u*2.-1.
            a=Vector(fascia(direction,q,FLOOR))
            b=Vector((q*.64,.118,direction*1.709))
            return a.lerp(b,v)
        grid('Undertray',body,gap,30,3,floor_strip,direction<0)
    for side_sign in SIDES:
        block('Inner rocker',body,rubber,(side_sign*.711,.152,0),(.266,.079,1.786),.022)
        for z in AXLES:
            bar('Tie rod',body,steel,(side_sign*.446,.205,z-.137),(side_sign*.73,.243,z),.017,8)
            bar('Trailing arm',body,trim,(side_sign*.448,.195,z+.216),(side_sign*.722,.198,z),.029,8)
    for z in (-1.301,.753,1.39):
        block('Cross member',body,rubber,(0,.111,z),(1.182,.036,.076),.009,steps=2)
    oval('Final drive',body,titanium,(0,.161,1.316),(.149,.089,.219),14)
    bar('Prop shaft',body,steel,(0,.125,.041),(0,.125,1.321),.034,12)
    curve('Exhaust run',body,titanium,[(-.277,.137,-1.308),(-.234,.091,-.938),
          (-.193,.091,.412),(-.369,.105,1.154),(-.436,.174,1.724)],.026,10)
    bar('Centre box',body,steel,(-.204,.115,-.066),(-.204,.115,.338),.047,14)


def finish():
    tailglass()
    registration()
    valance()
    front()
    doors()
    upper_trim()
    undercarriage()
