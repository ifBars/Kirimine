"""Curved crash pad, hooded instrument aperture, ducts and the central stack."""
from coach import *
from inscriptions import label


def cowl(room):
    # Carry the lower windscreen seal around both corners, matching the glass
    # leading edge. The back edge tucks under the foam pad and the footwell.
    stations = [(-965,756,28,798),(-958,763,28,797),(-947,766,27,794),
                (-921,768,20,790),(-893,768,13,783),(-874,767,5,777),
                (-851,762,2,775),(-830,747,1,774),(-704,740,0,772)]
    def row(z,y,rise,width):
        for t in steps(-1,1,32):
            fraction = abs(t)
            crown = y+rise*fraction**1.72
            corner = 792+clamp((z+965)/195)*10
            yield (t*width,lerp(crown,corner,fade(.83,.974,fraction)),z)
    join_sections('Flexible cowl seal',room,rubber,[list(row(*r)) for r in stations],reverse=True)


def pad_top(x,z,lift=0):
    edge = abs(x)/735
    # A broad low crown gives the passenger side a gently curved reflection.
    y = 775.7+6.2*math.cos((z+580)*.0105)-5.5*edge**4+4.8*fade(-310,-122,x)
    y += 5.6*fade(-336,-64,x)*(1-fade(68,119,x))*fade(-743,-525,z)
    return (x,y+lift,z+18*edge**3)


def front(x,y,z):
    # The instrument panel wraps in toward the centre stack at its ends.
    bend = 18*(abs(x)/735)**3 + 8*fade(-329,-130,x)*(1-fade(67,156,x))
    return (x,y,z+bend)


def foundation(room):
    xs = [-751,-735,-709,-682,-648,-602,-562,-520,-466,-389,-320,-251,
          -184,-130,-96,-68,-31,0,31,68,96,130,184,251,320,389,466,520,562,
          602,648,682,709,735,751]
    zs = [-896,-857,-825,-776,-715,-642,-564,-507,-474]
    rows = [[mm(*pad_top(x,z)) for x in xs] for z in zs]
    # Two actual pockets rather than a grille resting on solid upholstery.
    verts,faces = [p for row in rows for p in row],[]
    for j in range(1,len(rows)):
        for i in range(1,len(xs)):
            if j==3 and 68<=abs((xs[i]+xs[i-1])*.5)<=562:
                continue
            a=(j-1)*len(xs)+i
            faces.append((a-1,a+len(xs)-1,a+len(xs),a))
    mesh('Dash crown with demist apertures',room,cabin,verts,faces)
    def wrap(x,z,sink):
        u,y,v=pad_top(x,-474)
        return (u, y-sink, v+(z+474)+8*fade(-329,-130,x)*(1-fade(67,156,x))*fade(-474,-406,z))
    rows = [[wrap(x,z,sink) for x in xs] for z,sink in [
        (-507,.94),(-474,0),(-446,1.6),(-425,5.1),(-410,12),(-399,23),
        (-392,37),(-390,53),(-391,69),(-398,94),(-410,114),(-427,122)]]
    # Tuck the leading tangent just beneath the wide crown.
    for i,(x,y,z) in enumerate(rows[0]):
        rows[0][i]=(x,y-3,z)
    join_sections('Rolled upper crash pad',room,cabin,rows,reverse=True)
    rows = [[front(x,y,z) for x in xs[::2]+([xs[-1]] if len(xs)%2==0 else [])] for z,y in [
        (-410,691),(-399,667),(-397,645),(-403,579),(-423,521),(-448,482),
        (-486,464),(-517,458),(-629,457),(-640,285)]]
    join_sections('Lower fascia and footwell',room,trim,rows,reverse=True)
    # The staggered piping changes tangent at the rounded passenger airbag.
    xline=steps(-686,124,40)
    def ledge(x):
        return -481+17*fade(-655,-466,x)-18*fade(-253,-96,x)
    rail('Airbag split',room,gap,[pad_top(x,ledge(x),.05) for x in xline],1.5,5)
    stitch('Crash pad topstitch',room,steel,
           [(pad_top(x,ledge(x)-6.5,1.32),pad_top(x+4.4,ledge(x+4.4)-6.5,1.32),(0,0,1))
            for x in range(-678,104,8)],.83)
    # Edge seam continues over the dash shoulder and down the centre stack.
    for x in (-146,127):
        rail('Fascia parting line',room,gap,[wrap(x,z,d-.15) for z,d in
             [(-479,0),(-448,1.8),(-425,5),(-410,11.5),(-399,23),(-391,37),(-389,54)]],1.25)
    for s in SIDES:
        rail('Knee reveal',room,gap,[front(x,657,-394) for x in steps(s*142,s*702,18)],2,5)


def demisters(room):
    for s in SIDES:
        def turn(x,y,z):
            return pad_top(x,-y,z)
        center=(315*s,800.5,0)
        # The lower rim drops 18 mm below the cutout. Fins split the long slot
        # into five banks, aligned to the curvature of the windshield.
        bezel('Demist escutcheon',room,trim,center,(511,61,14),
              [(0,-2),(1.4,1.4),(3,2.3),(7,2),(9,-.5),(10,-16)],4,False,turn)
        bezel('Demist plenum',room,gap,center,(506,53,10),
              [(0,-18),(1,-16)],3,True,turn)
        for j in range(3):
            z=-814+13*j
            join_sections('Deflector vane',room,rubber,
                          [[pad_top(x,z+offset,rise) for x in steps(s*74,s*556,8)]
                           for offset,rise in [(4,-12),(1,-2),(0,0),(-1,.1),(-3,-.4)]])
        for x in [105,183,271,359,447,525]:
            join_sections('Duct divider',room,trim,
                          [[pad_top(s*x+dx,z,lift) for z in (-822,-780)]
                           for dx,lift in [(-2,-13),(-1.55,.85),(1.55,.85),(2,-13)]])
        # Short side outlets are canted toward the quarter glass.
        def side_duct(x,y,z):
            return pad_top(650*s+x-.27*s*y,-607-y,z)
        bezel('Corner demist vent',room,trim,(0,0,0),(66,115,22),
              [(0,-1),(1,1.2),(3,2.4),(6,2.3),(8,.8)],3,False,side_duct)
        bezel('Side demist shadow',room,gap,(0,0,0),(53,102,17),
              [(0,-1),(1,.8)],3,True,side_duct)
        for i in range(-3,4):
            join_sections('Side vent blade',room,cabin,
                          [[side_duct(t,12*i+y,h) for t in (-20,22)]
                           for y,h in [(-3,.6),(-2,3.6),(1,3.5),(2,.4)]])
    # Narrow centre speaker with a rolled edge and a recessed perforated face.
    def speaker(x,y,z):
        return pad_top(x,-676-y,z)
    bezel('Centre tweeter rim',room,trim,(0,0,0),(116,64,24),
          [(0,-1),(1,1.8),(4,2.1),(5,1.)],4,False,speaker)
    bezel('Centre speaker',room,gap,(0,0,0),(108,56,20),[(0,.35),(1,1)],3,True,speaker)
    flat_detail('Speaker screen',room,cabin,[[speaker(x,y,1.5) for x,y in [
        (-w,i-1.1),(w,i-1.1),(w,i+1.1),(-w,i+1.1)]]
        for i in range(-23,24,4) for w in [50-12*(abs(i)/23)**4]])


def glovebox(room):
    # Drop-down lid has a separate dark reveal and a recessed flush latch.
    bezel('Glovebox joint',room,gap,(-401,563,-393),(487,169,37),
          [(0,-51),(0,0),(4,1)],5,True)
    bezel('Glovebox lid',room,cabin,(-401,563,-393),(480,163,35),
          [(0,-14),(0,0),(3,4),(12,6),(27,6.8)],5,True,
          lambda x,y,z:(x,y,z-13*fade(562,480,y)))
    bezel('Lock pocket',room,rubber,(-311,611,-388),(131,40,11),
          [(0,-3),(1,3),(3,4),(6,3)],3,True)
    bezel('Glovebox handle',room,trim,(-327,614,-381),(87,22,6),
          [(0,-4),(0,4),(2,6)],2,True)
    pad('Glovebox lip',room,steel,(-327,608,-374),(76,2.7,2),.74,steps=1)
    spun('Cylinder',room,steel,(-263,612,-381),[(8,-5),(8,1),(7,2)],14,True)
    pad('Key slot',room,gap,(-263,612,-378),(1.4,8,2))
    # Rubber pad integrates the passenger airbag seam into the side outlet.
    def surround(x,y,z):
        return front(x,y,z-.13*max(y-717,0))
    bezel('Airbag break line',room,gap,(-428,700,-390),(560,98,28),
          [(0,-4),(1,1.35),(3,1.4),(4,-2)],5,False,surround)
    label('TSURU',room,steel,(-301*.001,.705,-.388),.007,.008,.01,.00067,.13,3)


def hood(room):
    # Stations vary in width, crown and rake to wrap the dials and flow back
    # to the windscreen. The front lip ends behind the runtime gauge bezels.
    stations = [(-773,150,756,717),(-719,181,786,699),(-662,204,818,668),
                (-596,217,843,650),(-522,226,855,649),(-444,233,861,646),
                (-388,236,862,645),(-364,235,859,644),(-346,231,854,644),
                (-337,231,853,644),(-332,229,848,644),(-334,227,839,644)]
    def row(z,w,top,bottom):
        return [(369+w*x,lerp(bottom,top,y),z-7*abs(x)**2.2)
                for x,y in ((-1.11,.02),(-1.085,.37),(-1.035,.63),(-.985,.761),(-.92,.861),
                            (-.849,.922),(-.746,.957),(-.56,.982),(-.31,.996),(0,1),
                            (.34,.994),(.59,.981),(.785,.949),(.88,.906),(.939,.85),
                            (.984,.768),(1.031,.605),(1.061,.36),(1.09,.0))]
    join_sections('Sculpted instrument hood',room,cabin,[row(*s) for s in stations])
    # The hood's underside rolls around a soft rubber instrument surround.
    bezel('Instrument hood inner return',room,rubber,(370,751,-343),(461,184,55),
          [(5,-65),(2,-26),(3,-9),(5,-1),(9,2),(13,1),(16,-4)],7,False)
    bezel('Instrument well',room,dial,(368,751,-355),(430,161,48),
          [(0,-14),(1,-1)],5,True)
    seam = [tuple(Vector(p)+Vector((0,.47,0))) for p in row(-385,236,862,645)][2:-2]
    rail('Hood join',room,rubber,seam,1.55,6)
    def fine(a,b):
        count=max(1,round((Vector(a)-Vector(b)).length/7.7))
        for k in range(count):
            yield (Vector(a).lerp(Vector(b),k/count)+Vector((0,1.05,-6)),
                   Vector(a).lerp(Vector(b),(k+.61)/count)+Vector((0,1.05,-6)),(0,0,1))
    stitch('Brow thread',room,steel,[r for a,b in zip(seam,seam[1:]) for r in fine(a,b)],.91)


def binnacle(room):
    # Preserve the three animated local needle pivots and their radial scales.
    # These marks face the outside camera. The high-resolution interior dials
    # fit on top at z=-332 and the pivots move forward with them.
    hood(room)
    for j,(x,r) in enumerate(((.301,.068),(.437,.062),(.553,.033))):
        y,z=.755,-.341
        bar('Dial',room,dial,(x,y,z-.012),(x,y,z),r,36)
        ring('Gauge bezel',room,steel,(x,y,z),r,.0022,2,36,4)
        count = (34,32,16)[j]
        ticks,hot = [],[]
        for i in range(count+1):
            a = lerp(-2.33,2.33,i/count)
            def at(radius,width=0):
                return (1000*(x+radius*sin(a)*r)+width*cos(a),
                        1000*(y+radius*cos(a)*r)-width*sin(a),1000*z+2)
            low = .788 if i%4==0 else .904
            weight = .89 if i%4==0 else .6
            (ticks if j or i<29 else hot).append([at(low,weight),at(.963,weight),
                                                  at(.963,-weight),at(low,-weight)])
            if not i%8 and j<2:
                number = str(i//4 if j==0 else i//4*30)
                cx,cy,cz=mm(*at(.651))
                w,h = (.0057,.0084) if j==0 else (.0037,.0069)
                label(number,room,instruments,(cx-.5*((len(number)-1)*1.46+1.)*w,cy-.5*h,cz),
                      w,h,w*1.46,.00059 if not j else .00043,0,3)
        flat_detail('Dial marks',room,instruments,ticks)
        if hot:
            flat_detail('Red line',room,needle,hot)
        hand = joint(('Tach','Speed','Boost')[j],room,(x,y,z+.005))
        block('Needle',hand,needle,(0,.364*r,0),(.0029,.991*r,.0025))
        bar('Spindle',hand,trim,(0,0,-.001),(0,0,.004),.008,14)


def vents(room):
    # Snap the four outlets around the original sliding thumbwheel positions.
    for x in (-647,-67,60,659):
        def vent(a,b,c):
            return (a+.042*(b-690),b,c)
        bezel('Flush air outlet',room,trim,(x,690,-351),(118,86,23),
              [(0,-58),(0,-17),(1,-7),(3,-1),(6,1),(9,.6),(10,-1)],4,False,vent)
        bezel('Vent return',room,rubber,(x,690,-351),(99,67,13),
              [(0,0),(2,-4),(3,-19)],3,False,vent)
        bezel('Vent throat',room,gap,(x,690,-351),(96,65,11),
              [(0,-23),(0,-18)],3,True,vent)
        for j in (-2,-1,0,1,2):
            # Profiled horizontal vanes straddle the runtime vertical blades.
            w=45 if abs(j)<2 else 39
            y=690+j*11.65
            join_sections('Louvres',room,cabin,[[vent(x+dx,y+dy,z) for dx in (-w,w)]
                          for dy,z in [(-3.4,-366),(-1.2,-353),(-.75,-351.4),(.6,-351.1),
                                       (1.3,-353),(-.6,-365)]])
            if j in (1,2):
                pad('Louvre edge',room,steel,(x+.042*(y-690),y+.7,-351),(w*1.94,.62,.62))
    bezel('Twin air outlet housing',room,cabin,(-3.5,690,-373),(265,105,31),
          [(0,-58),(1,-21),(3,-8),(7,-1),(9,.2),(13,-2)],5,True)
    # Outer vents blend into the return at the two ends of the pad.
    for x in (-647,659):
        bezel('Outlet bolster',room,cabin,(x,690,-366),(137,109,36),
              [(0,-42),(0,-25),(4,-11),(8,-4),(14,0)],4,True)


def console(room):
    # Curved transition into the shifter surround and two full-height cheeks.
    table = [(742,108,-383),(731,124,-373),(704,131,-378),(675,133,-375),
             (657,133,-349),(643,133,-339),(597,129,-321),(532,128,-315),
             (488,129,-313),(471,130,-305),(456,130,-285),(449,130,-246)]
    def row(y,w,z):
        return [(s*w,y,z+dz) for s,dz in [(-1.145,-119),(-1.103,-36),(-1.07,-17),(-1.024,-8),
                        (-.953,-2),(-.86,-3),(-.57,-3),(0.,-3),(.57,-3),(.86,-3),(.953,-2),
                        (1.024,-8),(1.07,-17),(1.103,-36),(1.145,-119)]]
    join_sections('Centre stack sides',room,cabin,[row(*p) for p in table],reverse=True)
    for s in SIDES:
        rail('Console reveal',room,gap,[(s*.89*w,y,z+.1) for y,w,z in table],1.55,5)
    bezel('Control panel',room,trim,(0,562,-309),(231,159,16),
          [(0,-46),(2,-11),(4,-5),(7,-2),(8,-4)],4,True)
    bezel('Stereo frame',room,rubber,(0,535,-302),(215,88,9),
          [(0,-16),(2,-3),(4,3),(6,3),(7,1)],3,True)
    bezel('Stereo',room,dial,(0,535,-300),(200,73,6),[(0,-2),(1,1.4)],2,True)
    bezel('Display',room,instruments,(-8,557,-297),(121,21,2),[(0,-3),(.5,.7)],1,True)
    for i in range(6):
        x=-57.5+23*i
        bezel('Preset',room,trim,(x,514,-292),(19.5,17,3),[(0,-7),(0,-1),(1,.8)],1,True)
    for s in SIDES:
        spun('Volume',room,cabin,(s*85,547,-281),[(15,-19),(15.5,-3),(14.2,0)],16,True)
        spun('Volume bezel',room,steel,(s*85,547,-284),[(15.5,-2.5),(15.7,-1),(15.4,1.3)],16)
    for i in range(3):
        x=-74+74*i
        spun('Control bezel',room,rubber,(x,617,-319),[(32,-17),(33,1),(31,5),(26,6)],22)
        spun('Climate dial',room,trim,(x,617,-299),[(26,-22),(27,-6),(27,-1),(25,0)],24,True)
        spun('Grip ring',room,steel,(x,617,-300),[(27,-3),(27.2,-2),(27.2,-.45),(26.5,.6)],24)
        # A little rubber knurl catches light around the outside shoulder.
        flat_detail('Knurl',room,cabin,[[((r*cos(a)+x),617+r*sin(a),z)
                for r,a,z in [(27.13,t,-304),(27.13,t+.069,-304),
                               (26.84,t+.069,-313),(26.84,t,-313)]]
                for t in steps(0,2*pi,24)[:-1]])
    for s in SIDES:
        x=s*106
        bezel('Blanking plate',room,trim,(x,476,-304),(20,19,5),
              [(0,-11),(0,1),(1,2)],2,True)
    # Narrow panel below the vents holds the emergency flasher and rear heater.
    def angled(x,y,z):
        return (x,y,z-(y-654)*.63)
    bezel('Ancillary switch panel',room,rubber,(0,653,-325),(211,24,8),
          [(0,-31),(1,-1),(3,.3)],3,True,angled)
    for x in (-59,0,59):
        bezel('Rocker',room,trim,(x,653,-320),(49,17,4),
              [(0,-12),(1,-1),(2,.1)],2,True,angled)
    rail('Hazard',room,caliper,[angled(x,y,-319) for x,y in ((-7,649),(7,649),(0,659))],1.14,4,True)
    for x in (-59,59):
        pad('Telltale',room,instruments,angled(x+15,653,-319),(3,2,1),0,(-.564,0,0))
        rail('Heated window',room,alloy,[angled(x-4+dx,653+dy,-319)
             for dx,dy in ((-7,4),(7,4),(8,-4),(-8,-4))],.59,3,True)
        for dx in (-8,-4,0):
            rail('Heat symbol',room,alloy,[angled(x+dx,650,-319),angled(x+dx+1.1,655,-319)],.53,3)


def dash(room):
    cowl(room)
    foundation(room)
    demisters(room)
    glovebox(room)
    vents(room)
    console(room)
    binnacle(room)

