"""Passenger cell, trim pads, manual transmission tunnel and upholstery."""
from coach import *
from dashboard import dash
from helm import steering
from inscriptions import GLYPHS


def tunnel(room):
    def cross(z,w,y):
        return [(t*w, y-h, z) for t,h in [(-1.06,190),(-1.03,44),(-1.,20),(-.96,10),
                (-.9,4),(-.8,0),(0,0),(.8,0),(.9,4),(.96,10),(1,20),(1.03,44),(1.06,190)]]
    stations = [(-494,148,395),(-343,143,438),(-292,140,448),(-240,132,450),
                (-160,125,447),(-68,123,444),(28,121,444),(205,120,445),
                (332,118,449),(484,115,462),(642,113,472),(738,104,437)]
    join_sections('Leather tunnel',room,cabin,[cross(*args) for args in stations],reverse=True)
    top = lambda x,y,z:(x,z,-y)
    bezel('Shift surround seal',room,rubber,(-6,23,448),(214,452,39),
          [(0,-12),(0,0),(3,2),(6,1)],4,True,top)
    bezel('Centre cover',room,trim,(-6,23,450),(204,443,34),
          [(0,-8),(0,0),(4,3),(11,3.5)],4,True,top)
    bezel('Gaiter frame',room,gap,(-21,119,454),(157,186,40),
          [(0,-4),(1,2),(5,3),(8,1)],4,True,top)
    bezel('Gaiter bezel',room,steel,(-21,119,456),(151,180,38),
          [(0,-.6),(1.7,1.1),(3,1)],4,False,top)
    # Sewn boot with irregular folds. Each ring shifts slightly toward the
    # driver's seat as it climbs the short-throw shaft.
    profile = [(0,451,1.),(.069,460,.993),(.19,465,.88),(.30,477,.76),(.43,493,.66),
               (.57,499,.57),(.66,511,.53),(.79,519,.45),(.9,535,.29),(1,555,.215)]
    def gaiter(t,y,r,a):
        def rounded(v):
            return math.copysign(abs(v)**(.54+.46*t),v)
        pleat = 1 + (.131*sin(a*7+1.7*t)+.062*cos(11*a-6*t)+.11*cos(19*t-4*a))*sin(t*pi)
        h = y+6.1*sin(pi*t)*sin(3*a-12*t)
        return (-21+12*t+70*r*pleat*rounded(cos(a)),h,-119+29*t-83*r*pleat*rounded(sin(a)))
    join_sections('Gathered leather boot',room,rubber,
                  [[gaiter(*row,2*pi*i/28) for i in range(28)] for row in profile],close=True)
    for a in (.91,2.49,4.26,5.82):
        rail('Gaiter seam',room,cabin,[gaiter(*row,a) for row in profile],1.38,4)
    spun('Shift collar',room,steel,(-9,90,555),[(16,-5),(16,1),(15,4),(11,5)],18,False,top)
    spun('Shift stem',room,alloy,(-9,90,565),[(10,-7),(10,25)],14,False,top)
    spun('Shift knob',room,cabin,(-9,90,608),
         [(14,-25),(21,-19),(27,-11),(29,4),(27,14),(22,21),(18,24)],24,True,top)
    spun('Knob inset',room,steel,(-9,90,632),[(17,0),(16,.7),(14,1.1)],20,False,top)
    spun('Gate stamp',room,trim,(-9,90,632),[(14,.6),(14,1.3)],20,True,top)
    # Raised six-position H pattern, viewed from the driver.
    for dx in (-8,0,8):
        pad('Gate',room,alloy,(-9+dx,633.7,-90),(.97,.73,11.5))
    pad('Gate',room,alloy,(-9,633.7,-90),(17,.73,1))
    marks=[]
    for i,c in enumerate('13524R'):
        x0=-18.27+8*(i%3)
        z0=-97.1+18.1*(i//3)
        for stroke in GLYPHS[c]:
            for (x,y),(u,v) in zip(stroke,stroke[1:]):
                marks.append(((x0+x*2.5,634.1,z0-y*3.85),(x0+u*2.5,634.1,z0-v*3.85),
                              (3.85*(v-y),0,2.5*(u-x))))
    stitch('Engraved pattern',room,alloy,marks,.47)
    bezel('Handbrake boot',room,rubber,(79,-99,456),(42,173,20),
          [(0,-8),(1,9),(4,13),(6,15)],3,True,top)
    rail('Brake lever',room,trim,[(80,462,147),(80,481,121),(80,510,29),(80,532,-42)],14,12)
    rail('Brake handle',room,cabin,[(80,502,53),(80,534,-53)],17.4,14)
    rail('Release',room,alloy,[(80,533,-53),(80,536,-64)],9.8,12)
    for dx in (-71,-30):
        bezel('Auxiliary switch',room,rubber,(dx,-22,454),(31,47,6),[(0,-3),(1,2),(4,4)],2,True,top)
        bezel('Switch paddle',room,trim,(dx,-22,457),(21,30,4),[(0,-2),(1,5)],1,True,top)
        pad('Switch icon',room,alloy,(dx,462.2,17),(9,1,1.4))
    bezel('Change pocket',room,gap,(-27,-126,454),(113,123,18),
          [(0,-3),(2,2),(5,3),(7,1)],3,True,top)
    for i in range(8):
        pad('Pocket traction',room,rubber,(-27,455.8,84+12*i),(86,1.9,3))
    bezel('Centre rest',room,trim,(-1,-330,463),(194,251,26),[(0,-20),(0,2),(3,7)],3,True,top)
    bezel('Centre rest pad',room,cabin,(-1,-330,473),(200,249,30),
          [(0,-7),(0,6),(3,15),(8,20),(15,24)],4,True,top)
    rail('French seam',room,rubber,[(x-1,496,330-y) for x,y in outline(175,224,21,6)],1.52,5,True)


def footwell(room):
    # Stop inside the wheel tubs, even at full steering lock.
    pad('Carpet',room,rubber,(0,241,0),(1542,62,1762))
    pad('Bulkhead',room,rubber,(0,356,-680),(1484,247,113),16,(.17,0,0),1)
    top = lambda x,y,z:(x,z,-y)
    for s in SIDES:
        bezel('Fitted mat',room,suede,(412*s,249,275),(477,646,46),
              [(0,-5),(0,1),(6,3)],3,True,top)
        rail('Mat binding',room,rubber,[(412*s+x,278,-249-y) for x,y in outline(466,636,41,3)],3,4,True)
    for x,w,h in ((225,59,71),(355,67,76),(471,43,119)):
        rail('Pedal bracket',room,trim,[(x,514,-562),(x,463,-486),(x,371,-458)],8,6)
        def slant(x,y,z):
            return (x,y,z-.29*(y-366))
        bezel('Pedal',room,steel,(x,366,-451),(w,h,10),[(0,-9),(1,-.5),(3,0)],2,True,slant)
        for i in steps(-.33*h,.33*h,4):
            pad('Pedal rib',room,rubber,slant(x,366+i,-449),(w*.76,6,6),0,(-.28,0,0))
    # Carpet hides the inner returns of the rockers at steep downward angles.
    for s in SIDES:
        join_sections('Kick panel',room,rubber,
            [[(s*x,y,z) for x,y in ((625,268),(678,289),(684,405),(693,498),(728,575))]
             for z in (-777,-412,99,557,1022)],reverse=s<0)

def doors(room):
    for s in SIDES:
        # A single padded moulding turns the waist into a vertical door skin.
        # The outward roll follows the rising waist of the side glass.
        def crown(z):
            return max(0,(-z-476)*.013)+13*fade(258,748,z)
        stations=(-777,-633,-544,-426,-321,-236,-106,18,131,248,365,461,550,607,683,868)
        def cap(z):
            return [(s*x,y+crown(z),z) for x,y in
                    [(697,619),(684,672),(678,716),(679,739),(684,752),(695,765),
                     (710,773),(732,777),(751,780),(761,784),(765,797),(771,800),(779,798),(781,781)]]
        join_sections('Door cap',room,cabin,[cap(z) for z in stations],reverse=s>0)
        rail('Belt weatherstrip',room,rubber,[(s*757,784+crown(z),z) for z in stations],3.7,5)
        rail('Piping',room,trim,[(s*682,749+crown(z),z) for z in stations],1.92,5)
        stitch('Door topstitch',room,steel,
               [((s*679,745+crown(z),z),(s*679,745+crown(z),z+5),(0,1,0))
                for z in range(-585,561,8)],.91)
        join_sections('Door carrier',room,trim,
                      [[(s*x,y,z) for x,y in [(725,285),(681,303),(671,327),(677,425),
                                               (694,481),(702,570),(695,633),(688,686),(690,716)]]
                       for z in stations[::2]+(stations[-1],)],reverse=s>0)

        def face(z,y,d):
            return (s*(694-d),y,z)
        # Padded fabric island reappears above and below the handle.
        bezel('Door pad reveal',room,gap,(73,557,0),(886,237,78),
              [(0,-24),(2,4),(9,7)],5,True,face)
        bezel('Door bolster',room,suede,(73,557,0),(869,227,73),
              [(0,3),(3,9),(14,15),(37,18)],5,True,face)
        # A recessed satin door release with latch pin and locking telltale.
        bezel('Release bezel',room,rubber,(-192,645,18),(199,71,28),
              [(0,-11),(1,4),(5,8),(9,8),(13,4)],4,True,face)
        bezel('Latch recess',room,gap,(-192,645,23),(170,48,19),
              [(0,-3),(1,.7)],3,True,face)
        rail('Release arm',room,steel,[face(-264,638,22),face(-247,642,36),
                                        face(-210,646,42),face(-151,648,47)],7.9,9)
        rail('Release inlay',room,alloy,[face(-250,646,35),face(-210,651,46),face(-153,652,51)],1.52,5)
        bezel('Lock tab',room,trim,(-129,646,27),(22,33,6),[(0,-6),(0,8),(1,10)],2,True,face)
        pad('Lock indicator',room,caliper,face(-129,654,37),(1.8,5,12))
        # Swept arm support with a recessed window switch tray.
        profiles=[(-296,546,21),(-244,550,60),(-168,549,83),(-78,545,85),
                  (14,535,78),(126,525,83),(239,520,79),(314,518,50),(366,516,12)]
        join_sections('Door pull',room,cabin,[[face(z,y-off,d*width)
                     for d,off in ((-.5,5),(.26,1),(.71,0),(.89,1),(.98,7),(1,16),
                                   (.97,30),(.82,44),(.52,56),(.1,74),(-.26,87))]
                     for z,y,width in profiles],reverse=s<0)
        rail('Armrest border',room,rubber,[face(z,y-9,w) for z,y,w in profiles],1.9,5)
        def up(x,z,d):
            return (s*(643+x),548+d+.035*z,-136-z)
        bezel('Power window surround',room,rubber,(0,0,0),(62,129,18),
              [(0,-6),(1,2),(5,3)],3,True,up)
        for x in ([-12,12] if s>0 else [0]):
            bezel('Window rocker',room,trim,(x,-9,3),(20,50,5),[(0,-2),(1,7),(2,8)],2,True,up)
            rail('Glass pictogram',room,alloy,[up(x-5,3,12),up(x+5,3,12),up(x+5,9,12),up(x-3,9,12)],.54,3,True)
        bezel('Mirror adjustment',room,cabin,(0,35,3),(36,23,7),[(0,-2),(2,4)],2,True,up)
        # Lower door speaker behind narrow punched slots.
        spun('Speaker surround',room,trim,(-246,405,0),[(79,12),(79,20),(75,24),(69,24),(67,21)],26,False,face)
        spun('Bass driver',room,gap,(-246,405,0),[(70,18),(70,21.8)],26,True,face)
        flat_detail('Speaker louvres',room,cabin,[[face(-246+v,405+y,22.4) for v,y in
             ((-w,i-1.5),(w,i-1.5),(w,i+1.5),(-w,i+1.5))]
             for i in range(-64,65,6) for w in [sqrt(67**2-i**2)]])
        bezel('Map pocket',room,rubber,(150,388,0),(526,112,41),
              [(0,16),(4,32),(10,40),(17,41)],4,True,face)
        rail('Pocket lip',room,cabin,[face(z,427,41) for z in (-68,-53,218,349,374)],5,6)
        pad('Belt guide',room,rubber,(s*664,905,607),(33,64,82),11)
        join_sections('Webbing',room,trim,
                      [[(s*x,y,z+dz) for dz in (-21,21)] for x,y,z in
                       ((664,899,601),(666,573,387),(579,293,194))])

def header(room):
    def lining(u,v):
        z=lerp(ROOF_START,ROOF_END,v)
        q=1.98*u-.99
        return roof(z,q,-.019-.003*sin(pi*v)-.007*q**6)
    grid('Headlining',room,suede,20,13,lining)
    for s in SIDES:
        # Wide, asymmetric moulding with a textile face. It follows the outside
        # roof skin instead of reading as a circular roll cage tube.
        def post(z):
            p=Vector(roof(z,s))*1000
            dx=1+fade(-635,-864,z*1000)*.52
            blend=fade(-.259,-.059,z)
            forward=[(-3,-6,-2),(-26,-5,5),(-38,-14,9),(-43,-25,12),
                     (-42,-37,15),(-34,-47,18),(-19,-53,19),(-8,-60,20),
                     (-4,-63,20),(-1,-68,15)]
            upper=[(-2,-2,0),(-20,-8,0),(-45,-14,0),(-54,-22,0),(-49,-31,0),
                   (-31,-38,0),(-13,-40,0),(-6,-42,0),(-4,-39,0),(-1,-33,0)]
            sample=[]
            for a,b in zip(forward,upper):
                x,y,dz=Vector(a).lerp(Vector(b),blend)
                sample.append(tuple(p+Vector((s*x*dx,y,dz))))
            # An upholstered return spans the gap between the side glass and
            # the painted outer rain gutter, including the turn at the header.
            edge=Vector(quarter(s,z,1.,-.004))*1000
            if GLASS_START<z<GLASS_END:
                sample.append(tuple(edge+Vector((0,-4,2))))
            else:
                sample.append(tuple(p+Vector((-6*s,-11,3))))
            return sample
        zs=steps(-.899,-.067,21)[:-1]+steps(-.067,1.607,27)
        join_sections('Moulded A column and rail',room,cabin,[post(z) for z in zs],reverse=s>0)
        rail('Door aperture seal',room,rubber,[post(z)[8] for z in zs],6.2,6)
        rail('Glazing margin',room,trim,[post(z)[1] for z in zs],3.9,6)
        rail('A post reveal',room,trim,[post(z)[5] for z in zs],1.35,4)
        curve('B post lining',room,cabin,[Vector(quarter(s,.623+.104*v,v))+Vector((-s*.021,0.,0.))
            for v in steps(0,1,9)],.032,8)
        # The visor follows the camber of the roof. Hinge and retainer attach
        # to the front header, leaving clear space above the helmet.
        def shade(x,z,d):
            # A planar folded board, tangent to the roof. Projecting the whole
            # front face on the roof produced a twisted non-planar ngon.
            lateral=abs(x)-325
            return (x*.982,1192-.196*(z-31)-.061*lateral-d,-z-46+.10*lateral)
        p=(325*s,31,0)
        bezel('Sun visor',room,cabin,p,(378,147,21),[(0,-3),(0,6),(3,9),(8,9.6)],7,True,shade)
        rail('Visor binding',room,rubber,[shade(x+p[0],y+p[1],9.5)
             for x,y in outline(365,135,18,4)],1.5,5,True)
        # A small moulded document strap and sliding vanity cover.
        if s<0:
            bezel('Vanity case',room,trim,p,(218,103,11),[(0,7),(1,12),(4,13)],3,True,shade)
            bezel('Sliding lid',room,cabin,p,(203,88,8),[(0,11),(2,14)],3,True,shade)
            rail('Vanity pull',room,cabin,[shade(-239,y,15) for y in (16,46)],3,6)
        else:
            flat_detail('Document strap',room,rubber,[[shade(x,y,10.4) for x,y in
                       ((439,-34),(454,-34),(454,96),(439,96))]])
        for x in (148,491):
            pad('Visor clip',room,trim,shade(x*s,97,3),(29,26,28),7,steps=2)
    bezel('Header console',room,cabin,(0,-31,1199),(157,109,20),
          [(0,42),(0,5),(5,1),(10,-1)],3,True,lambda x,y,z:(x,z,-y))
    for s in SIDES:
        pad('Map light diffuser',room,steel,(s*35,1197,34),(55,4,55),1.8,steps=1)
        for j in range(4):
            pad('Map light ribs',room,trim,(s*35,1194,17+j*11),(50,2,2))
    # Retain the rear view camera's original pitch, position and width.
    pad('Mirror mount',room,trim,(0,1187,-139),(68,33,79),9)
    rail('Mirror pivot',room,rubber,[(0,1187,-139),(0,1175,-264)],9,12)
    rail('Mirror arm',room,rubber,[(0,1175,-264),(0,1120,-245)],12,12)
    pad('Mirror case',room,rubber,(0,1119,-235),(257,77,31),14,(-.046,.102,0),3)
    pad('Rearview',room,mirror,(1,1119,-219),(235,62,6),2,(-.046,.102,0),3)
    pad('Dipping tab',room,trim,(0,1078,-231),(32,9,19),3.1,(-.18,.102,0),2)

def seats(room):
    pad('Carpeted shelf',room,suede,(0,730,1202),(1389,152,1184),65,steps=2)
    join_sections('Hatch gasket',room,rubber,[[(x*w,h-12*x*x,z) for x in steps(-1,1,18)]
                  for z,w,h in [(1522,681,801),(1655,703,825),(1799,737,848),(1837,763,851)]],reverse=True)
    pad('Rear squab',room,cabin,(0,567,765),(1412,425,219),86,(-.22,0,0),2)
    for s in SIDES:
        def quarter_trim(z):
            end = Vector(top(z,s*TUMBLE))*1000
            h=end.y + 7.5*fade(1.84,1.38,z)
            return [(s*632,641,1000*z),(s*645,784,1000*z),(s*667,803,1000*z),
                    (s*693,h-17,1000*z),(s*724,h-6,1000*z),
                    (end.x-10*s,h,1000*z),(end.x,h-4,1000*z)]
        join_sections('Parcel shelf returns',room,rubber,
                      [quarter_trim(z) for z in steps(.716,1.83,19)],reverse=s>0)
        x = 361*s
        pad('Seat runner',room,steel,(x,301,138),(400,64,517),13,steps=1)
        # Swept sports bucket with shaped lumbar support and two deep waist
        # bolsters. The head crown tapers inboard to clear the roof rail.
        stations=[
            (366,206,325,64),(422,214,325,88),(492,212,331,107),(586,200,345,113),
            (663,194,366,99),(734,211,395,95),(802,235,416,86),(846,233,427,73),
            (868,224,434,60),(919,194,446,43),(962,147,448,29),(1024,135,444,15),
            (1083,133,453,12),(1114,125,470,9),(1130,102,495,5)]
        def seat_row(y,w,d,h):
            return [(x+w*u,y,d+z-h*extent) for u,z,extent in [
                (-.98,55,.64),(-1,6,.82),(-.969,-2,.954),(-.889,0,1),
                (-.8,0,.92),(-.705,1,.52),(-.65,4,.18),(-.12,0,0),
                (.12,0,0),(.65,4,.18),(.705,1,.52),(.8,0,.92),(.889,0,1),
                (.969,-2,.954),(1,6,.82),(.98,55,.64),
                (.7,68,.15),(.65,68,.11),(.12,65,0),(-.12,65,0),(-.65,68,.11),(-.7,68,.15)]]
        hulls=[seat_row(*p) for p in stations]
        matverts=[mm(*p) for row in hulls for p in row]
        faces=[]
        n=len(hulls[0])
        for j in range(1,len(stations)):
            for i in range(n):
                if j==9 and i in (6,8,17,19):
                    continue
                a=(j-1)*n+i
                b=(j-1)*n+(i+1)%n
                faces.append((a,a+n,b+n,b))
        faces.extend((tuple(range(n-1,-1,-1)),tuple(range(len(matverts)-n,len(matverts)))))
        mesh('Bucket shell',room,cabin,matverts,faces)
        for j,k in ((6,20),(8,18)):
            def slot(i,a,b):
                return [hulls[i][a],hulls[i][b],hulls[i+1][b],hulls[i+1][a]]
            p,q=slot(8,j,j+1),slot(8,k,k-1)
            join_sections('Harness channel',room,rubber,[p,q],close=True)
            rail('Harness eyelet',room,trim,p,5,6,True)
        # Three stitched pads fit inside the bolsters and follow their rake.
        for y0,y1 in ((429,572),(580,699),(707,844)):
            def panel(a,b,d):
                t=clamp((b-413)/718)
                return (x+a,b,310+151*t-8*math.sin(pi*t)-d-22*(a/134)**2)
            bezel('Seat back insert',room,suede,(0,(y0+y1)/2,0),(280,y1-y0,19),
                  [(0,-46),(0,3),(9,9),(28,12)],3,True,panel)
        for side_i in (3,12):
            line = [r[side_i] for r in hulls[:-1]]
            rail('Shoulder welt',room,rubber,line,1.9,5)
            rail('Bolster tape',room,caliper,[(u+(3 if side_i==3 else -3),v,w-.41)
                                             for u,v,w in line[:-3]],1.23,4)
        for sign in SIDES:
            def wing(x0,y0):
                return (x+sign*x0,1039+y0,441+.058*y0)
            flat_detail('Headrest embroidery',room,caliper,
                [[wing(2,-3),wing(43,17),wing(1,-11)],[wing(-2,-13),wing(27,-1),wing(-2,-17)]])
        # Fixed bridge and front thigh roll. Seat centres stay at 431 mm
        # under the pelvis so the driver suit retains its existing support.
        sections=[(-133,158,385,12),(-122,179,423,43),(-98,182,442,51),
                  (-52,181,440,56),(54,174,433,62),(143,168,424,65),
                  (239,168,418,55),(292,168,415,46),(343,158,407,26)]
        def base(z,w,y,h):
            return [(x+dx*w,y+lift*h,z) for dx,lift in [
                (-1.34,-1.2),(-1.36,.18),(-1.31,.72),(-1.22,1),(-1.09,.93),
                (-.97,.42),(-.94,-.17),(.94,-.17),(.97,.42),(1.09,.93),
                (1.22,1),(1.31,.72),(1.36,.18),(1.34,-1.2)]]
        join_sections('Thigh rolls',room,cabin,[base(*p) for p in sections],solid=True,close=True)
        for b in (-1,1):
            rail('Cushion welt',room,rubber,[(x+b*1.22*w,y+h,z) for z,w,y,h in sections],2,5)
        for z0,z1,y in ((-116,-11,439),(-6,111,430),(116,264,422)):
            bezel('Cushion insert',room,suede,(0,-(z0+z1)*.5,0),(339,z1-z0,16),
                  [(0,-27),(1,1),(12,6),(26,6.7)],3,True,
                  lambda u,v,d:(x+u,y+d+v*.038,-v))
        pad('Buckle',room,rubber,(x-s*232,472,227),(39,57,47),9,(.22,0,0),1)
        pad('Belt release',room,caliper,(x-s*232,499,232),(25,11,35),5,(.22,0,0),1)


def cockpit():
    room = joint('Cabin',body)
    footwell(room)
    header(room)
    doors(room)
    tunnel(room)
    seats(room)
    dash(room)
    steering(room)
