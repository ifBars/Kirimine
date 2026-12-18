"""Bumper, lamp units, hardware and an empty two-place cabin."""
from kit import *
from cab import width, front, face
from plate import plate,stencil

def bumper(p):
    # Sectional injection-moulded bumper, with pressed-in louvres and the
    # plate offset to leave the radiator's lower intake breathing room.
    levels=[(.207,.618,1.544),(.226,.656,1.583),(.257,.684,1.614),
            (.34,.689,1.617),(.517,.696,1.61),(.536,.696,1.621),
            (.566,.696,1.621),(.583,.683,1.602)]
    path=[]
    for y,w,d in levels:
        q=[(-w,y,1.417),(-w,y,d-.079)]
        q+=[(-w+.052*(1.-cos(j*pi/12)),y,d-.058*(1.-sin(j*pi/12))) for j in range(7)]
        q+=[(-.559,y,d+.003),(-.287,y,d+.008),(0,y,d+.010)]
        path.append(q+[(-x,b,c) for x,b,c in q[-2::-1]])
    for j in range(len(path)-1):strip(p,'Pigmented bumper',SKIN,path[j:j+2])
    for j in (0,-1):
        mesh(p,'Bumper return',SKIN,path[j],[tuple(range(len(path[j])))[::-1 if j==0 else 1]],False)
    tube(p,'Flash edge',BLACK,[(-.688,.521,1.491),(-.68,.521,1.590),(-.641,.521,1.614),
         (0,.521,1.626),(.641,.521,1.614),(.68,.521,1.59),(.688,.521,1.491)],.007,6,cap=True)
    contour(p,'Lower air intake',SHADE,0,.396,1.623,.889,.226,.037,.019,3)
    for i in range(4):
        y=.327+.044*i
        block(p,'Grille blade',BLACK,(0,y,1.635),(.856,.014,.033),.004,angles=(.076,0,0))
    for x in (-.33,-.177,-.034,.104,.288):
        block(p,'Duct rib',BLACK,(x,.398,1.634),(.009,.203,.012))
    for s in (-1,1):
        x=.546*s
        contour(p,'Reflex pocket',BLACK,x,.43,1.614,.172,.114,.013,.027,2)
        contour(p,'Amber reflex',AMBER,x,.438,1.632,.147,.081,.009,.013,2)
        for j in range(6):
            block(p,'Prism',AMBER,(x-.049+j*.0196,.438,1.639),(.003,.071,.004))
        block(p,'Bumper insert',BLACK,(x,.312,1.618),(.121,.032,.012),.005)
    block(p,'Air dam',BLACK,(0,.209,1.535),(1.233,.029,.079),.012,2)
    plate(p,.194,.397,1.66,1)

def optics(p,s):
    # The lens follows the bow of the nose. The dark setting, bright cup,
    # translucent fluted cover and amber return have their own depths.
    def frontpoint(x,y,d):
        return (s*x,y,front(y)-.024*(x/(width(y)-.065))**2+d)
    def shape(name,mat,pts,a,b):
        return prism(p,name,mat,[frontpoint(x,y,a) for x,y in pts],[frontpoint(x,y,b) for x,y in pts])
    border=[(.258,.672),(.254,.718),(.262,.791),(.288,.821),(.338,.843),
            (.627,.841),(.649,.828),(.667,.808),(.667,.673),(.647,.653),(.274,.653)]
    shape('Lamp gasket',SEAL,border,-.014,.017)
    shape('Satin lamp setting',DULL,[(.273,.674),(.278,.778),(.315,.814),(.347,.822),(.565,.821),
          (.569,.672)],.011,.023)
    outer=[(.282,.685),(.288,.777),(.318,.804),(.353,.813),(.557,.811),(.557,.684)]
    shape('Lamp reflector',BRIGHT,outer,.017,.025)
    for j in range(4):
        q=.695+j*.028
        rod(p,'Reflector facet',HARD,frontpoint(.31,q,.026),frontpoint(.551,q,.026),.0028,5)
    center=frontpoint(.435,.745,.024)
    rod(p,'Lamp barrel',DULL,center,frontpoint(.435,.745,.034),.044,14,.037)
    rod(p,'Filament window',BRIGHT,frontpoint(.435,.745,.034),frontpoint(.435,.745,.038),.033,12,.028)
    strip(p,'Lens seating flange',DULL,[[frontpoint(x,y,d) for x,y in outer]
          for d in (.021,.046)],s<0,True,False)
    shape('Lamp cover',GLASS,outer,.045,.048)
    for j in range(13):
        x=.303+.0198*j
        lo=.687
        hi=.771 if j==0 else .794 if j==1 else .808
        rod(p,'Cut glass',PALE,frontpoint(x,lo,.048),frontpoint(x,hi,.048),.0013,4)
    corner=[(.578,.675),(.578,.822),(.627,.822),(.655,.803),(.655,.688),(.643,.675)]
    shape('Amber corner',AMBER,corner,.015,.043)
    for j in range(4):
        x=.59+.015*j
        rod(p,'Amber ribs',AMBER,frontpoint(x,.687,.044),frontpoint(x,.802,.044),.0024,5)
    # Repeater sits flush against the wing, behind the rolled corner.
    block(p,'Side setting',SEAL,(s*.701,.742,1.367),(.017,.063,.108),.008,2)
    block(p,'Repeater',AMBER,(s*.711,.742,1.367),(.017,.052,.095),.008,2)

def front_panel():
    p=group('Lighting and crash beam')
    bumper(p)
    # Slim slots beneath the cowl, with a raised trim reveal.
    for s in (-1,1):optics(p,s)
    contour(p,'Vent gasket',SEAL,0,.746,1.567,.482,.109,.017,.016)
    for i in range(3):
        block(p,'Upper air slot',SKIN,(0,.711+i*.031,1.581),(.451,.011,.018),.003)
    for s in (-1,1):
        block(p,'Blanking tab',DULL,(s*.186,.745,1.582),(.008,.094,.012))
    tube(p,'Cowl detail',RIM,[face(0,j/10,.899,.002) for j in range(11)],.004,5,cap=True)
    for s in (-1,1):
        for j in range(7):
            x=s*(.136+.028*j)
            z=front(.945)-.024*(x/.63)**2
            block(p,'Scuttle vent',SEAM,(x,.945,z+.001),(.012,.018,.006),.002)

def side_hardware():
    for s in (-1,1):
        p=group('Driver trim' if s<0 else 'Passenger trim')
        # Recessed pull with its own stamped lip and metal door lock.
        block(p,'Handle recess',SEAM,(s*.697,.769,.451),(.015,.167,.094),.007)
        block(p,'Inner pull',SHADE,(s*.708,.766,.451),(.012,.143,.075),.005)
        block(p,'Handle',BLACK,(s*.718,.764,.468),(.018,.113,.027),.007,2)
        diskX(p,'Lock',HARD,s,.705,.873,.452,.016,.020,10)
        block(p,'Lock slot',SEAL,(s*.715,.872,.452),(.0023,.016,.0025))
        for v in (.838,.667):
            block(p,'Door hinge',RIM,(s*.699,v,1.433),(.012,.042,.051),.004)
            rod(p,'Hinge pin',RIM,(s*.705,v-.024,1.452),(s*.705,v+.024,1.452),.007,6)
            diskX(p,'Fixing',DULL,s,.706,v,1.424,.004,.004,6)
        # V-shaped stalks and a slim adjustable mirror. The case deliberately
        # sits clear of the window when viewed from the driver's position.
        block(p,'Mirror foot',BLACK,(s*.692,1.044,1.321),(.042,.063,.091),.014,2)
        tube(p,'Mirror bracket',BLACK,[(s*.694,1.033,1.327),(s*.773,1.032,1.351),
             (s*.815,1.068,1.36),(s*.822,1.149,1.362)],.013,8,cap=True)
        rod(p,'Upper strut',BLACK,(s*.705,1.061,1.343),(s*.806,1.081,1.368),.008,6)
        m.oval('Ball seat',p,SEAL,(s*.813,1.1,1.36),(.033,.027,.027),10)
        angle=-s*.205
        case=block(p,'Mirror shell',BLACK,(s*.829,1.185,1.357),(.141,.196,.065),.026,4,angles=(.045,angle,0))
        for f in case.data.polygons:f.use_smooth=True
        block(p,'Mirror frame',SEAL,(s*.834,1.184,1.324),(.139,.19,.019),.009,2,angles=(.045,angle,0))
        block(p,'Mirror glass',BRIGHT,(s*.836,1.184,1.314),(.12,.164,.008),.003,2,angles=(.045,angle,0))
        # Slender rain deflector over the side glass.
        k=1 if s>0 else 3
        pts=[face(k,u,1.611,.019) for u in (.065,.19,.46,.71,.923)]
        strip(p,'Deflector return',BLACK,[pts,[face(k,u,1.632,-.002) for u in (.065,.19,.46,.71,.923)]])
        tube(p,'Drip guard',SKIN,pts,.007,5,cap=True)
    p=group('Aerial')
    rod(p,'Roof grommet',BLACK,(-.574,1.708,.418),(-.584,1.737,.418),.016,9)
    rod(p,'Aerial',DULL,(-.584,1.735,.418),(-.596,1.87,.31),.0036,5,.0021)
    m.oval('Aerial tip',p,SEAL,(-.596,1.87,.31),(.006,.007,.006),6)

def interior():
    p=group('Two seat cabin')
    block(p,'Firewall',BLACK,(0,.687,1.336),(1.255,.295,.097),.013)
    block(p,'Ceiling lining',LITE,(0,1.656,.772),(1.208,.039,.825),.015)
    for s in (-1,1):
        x=.319*s
        boxbeam(p,'Roof brace',LITE,face(2,.5+s*.302,1.645,.002),(-s*.39,1.65,.441),.039,.033,.005)
        boxbeam(p,'Anchor plate',SKIN,face(2,.5-s*.48,1.393,.002),(s*.612,1.39,.392),.028,.046,.006)
        block(p,'Seat cushion',SLATE,(x,.708,.753),(.497,.147,.49),.063,2,angles=(.106,0,0))
        block(p,'Backrest',SLATE,(x,.956,.48),(.497,.522,.142),.058,2,angles=(-.159,0,0))
        block(p,'Centre panel',SKIN,(x,.946,.554),(.346,.419,.04),.019,2,angles=(-.159,0,0))
        for j in (-1,1):
            rod(p,'Headrest rail',HARD,(x+j*.074,1.174,.453),(x+j*.074,1.266,.431),.008)
        block(p,'Head restraint',BLACK,(x,1.318,.444),(.287,.162,.108),.047,2,angles=(-.095,0,0))
        block(p,'Door card',BLACK,(.656*s,.817,.973),(.057,.294,.87),.019,2)
        block(p,'Interior pull',SKIN,(.61*s,.861,.909),(.053,.068,.24),.022,2)
        block(p,'Sun visor',LITE,(s*.316,1.603,1.176),(.474,.098,.031),.012,2,angles=(-.551,0,0))
        block(p,'Upper anchor',SKIN,(s*.622,1.397,.391),(.052,.057,.043),.012)
        diskX(p,'Belt fixing',DULL,s,.593,1.395,.39,.011,.022,6)
        boxbeam(p,'Retractor webbing',SEAL,(s*.604,1.39,.404),(s*.573,.702,.504),.011,.043,.003)
        block(p,'Seat latch',STOP,(s*.108,.797,.656),(.032,.053,.047),.005)
    block(p,'Dashboard',SKIN,(0,.921,1.341),(1.282,.143,.335),.052,3)
    block(p,'Dash lower',BLACK,(0,.789,1.342),(1.244,.24,.186),.027,2)
    block(p,'Binnacle',BLACK,(-.332,.989,1.293),(.381,.164,.23),.06,3)
    block(p,'Instrument shade',SHADE,(-.332,.971,1.181),(.318,.126,.021),.009)
    for x in (-.526,.015,.497):
        block(p,'Louvre',BLACK,(x,.994,1.365),(.161,.007,.048),.003)
    rod(p,'Column',BLACK,(-.319,.771,1.225),(-.319,1.018,1.045),.04,11)
    centre=Vector((-.319,1.017,1.04))
    def rim(a,r=.165):return centre+r*Vector((cos(a),sin(a)*.558,sin(a)*.8299))
    tube(p,'Steering rim',SEAL,[rim(j*TAU/26) for j in range(26)],.016,7,True)
    for a in (-.2,pi+.2):
        boxbeam(p,'Steering spoke',BLACK,centre,rim(a),.038,.025,.005)
    block(p,'Horn pad',BLACK,centre,(.176,.052,.089),.022,2,angles=(-.58,0,0))
    rod(p,'Lever boot',BLACK,(0,.609,.961),(0,.693,.961),.052,9,.023)
    rod(p,'Gear lever',SEAL,(0,.675,.964),(0,.936,.909),.009)
    m.oval('Gear knob',p,BLACK,(0,.936,.909),(.029,.034,.029),10)
    rod(p,'Rear-view stalk',BLACK,(0,1.647,1.173),(0,1.529,1.147),.009)
    block(p,'Cab mirror',BLACK,(0,1.537,1.146),(.19,.069,.031),.014,2)

def labels():
    # Two small inspection stickers are printed on the inside of the curved
    # windscreen. The ink sits behind the same reflections as the cab.
    p=group('Windscreen labels')
    paper=paint('Adhesive','DEDCC2')
    mint=paint('Mint ink','538683')
    blue=paint('Seal ink','435F79')
    def curved(q):
        x,y,d=q
        return x,y,front(y)-.024*(x/(width(y)-.065))**2+d
    def print_layer(name,mat,vs,fs=None):
        if not fs:fs=[tuple(range(len(vs)))]
        mesh(p,name,mat,[curved(v) for v in vs],fs,False)
    x,y=.483,1.547
    def sticker(r,d):
        return [(x+r*cos(i*TAU/22),y+r*sin(i*TAU/22),d) for i in range(22)]
    disc=sticker(.033,-.0112)
    print_layer('Service label',paper,disc)
    strip(p,'Service ring',mint,[[curved(v) for v in sticker(r,-.01055)] for r in (.031,.0225)],False,True)
    draw,vs,fs=stencil(x,y,-.01055,1)
    draw('8',-.008,.014,.016,.027,.0035)
    print_layer('Service month',blue,vs,fs)
    x,y=.031,1.574
    print_layer('Permit',blue,[(x+u,y+v,-.0111) for u,v in roundpath(-.021,-.017,.021,.017,.002,2)])
    draw,vs,fs=stencil(x,y,-.0105,1)
    draw('6',-.0061,.0104,.0122,.0208,.0023)
    print_layer('Permit number',paper,vs,fs)

def outfit():
    front_panel()
    side_hardware()
    interior()
    labels()
