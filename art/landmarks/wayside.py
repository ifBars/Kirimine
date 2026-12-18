"""The shrine and bus stop on Prefectural Route 38."""

from model import *

granite=('Stone','a09c88')
moss=('Stone','6f7953')
field=('Stone','79776b')
charcoal=('Sheet','323736')
vermilion=('Wash','cc4927')
red=('Wash','973824')
straw=('Wash','c2a464')
paper=('Wash','f0ece0')
cedar=('Timber','956b43')
teak=('Timber','6b482b')
sugi=('Timber','4d3729')
brass=('Metal','bf9752')
iron=('Metal','554b3c')
copper=('Sheet','436158')
warm=('Warm','ffc16d')
shadow=('Wash','191817')
gilt=('Metal','b7a472')


def lintel(s,mat,width,z,y,h,d,flare=0,sweep=.0):
    # A tapered faceted beam whose ends curl upwards. The outer top tips project
    # past the lower ones, unlike a straight box bent with a single arc.
    def at(u,v,edge):
        x=2*u-1
        return ((width/2+flare*v)*x, y+v*h+sweep*(abs(x)**3.6), z+d*.5*edge)
    n=28 if sweep else 1
    for sign in [-1,1]:
        s.sail(mat,n,1,lambda u,v:at(u,v,sign),rev=sign<0)
        s.sail(mat,n,1,lambda u,v:at(u,.5+.5*sign,2*v-1),rev=sign>0)
        s.sail(mat,1,1,lambda u,v:at(.5+.5*sign,v,2*u-1),rev=sign>0)


def gate(s):
    s.section='Myojin gate'
    z=-1.582
    for sign in [-1,1]:
        x=sign*1.449
        def p(t):
            return (x-.107*t*sign,.113+3.32*t,z)
        s.box(field,(x,.082,z),(.664,.287,.643),.032)
        s.rod(granite,(x,.19,z),(x,.327,z),.325,12,.293)
        s.rod(shade(field,.96),(x,.326,z),(x,.395,z),.293,14,.237)
        s.rod(vermilion,p(.076),p(1),.191,26,.154)
        s.rod(charcoal,p(.083),p(.237),.202,24,.191)
        for t,r in [(.084,.225),(.224,.2),(.906,.179),(.987,.204)]:
            s.rod(shade(charcoal,.8),p(t),p(t+.021),r,24)
        s.rod(red,p(.92),p(.976),.176,22,.221)
        s.box(vermilion,(x-.102*sign,3.411,z),(.437,.128,.413),.015)
        s.box(charcoal,(x-.102*sign,3.434,z),(.466,.047,.439),.01)
        for a in [-1,1]:
            s.box(shade(red,1.23),(x-.086*sign+a*.225,3.021,z),(.091,.139,.2),.008,(0,0,-.07*a))
        # Short tie lashes wind around the pillars where the rope starts.
        for i in range(5):
            t=.741+i*.0055
            s.rod(shade(straw,R.uniform(.75,1.1)),p(t),p(t+.0054),.18+sin(i)*.002,22)
    lintel(s,vermilion,4.155,z,2.749,.228,.225,.006)
    lintel(s,red,4.634,z,3.408,.104,.296,.039,.133)
    lintel(s,vermilion,4.757,z,3.505,.178,.405,.085,.153)
    lintel(s,charcoal,4.98,z,3.679,.11,.501,.048,.164)
    lintel(s,shade(copper,.78),5.106,z,3.777,.042,.556,.022,.169)
    s.box(red,(0,3.212,z),(.263,.574,.201),.012)
    s.box(iron,(0,3.156,z+.165),(.397,.759,.134),.011)
    s.box(brass,(0,3.156,z+.238),(.363,.728,.03),.006)
    s.face('shrine',(0,3.156,z+.257),.314,.676)
    for x in [-.16,.16]:
        for y in [2.824,3.486]:
            s.rod(gilt,(x,y,z+.248),(x,y,z+.263),.012,8)

    s.section='Shimenawa'
    def path(t):
        return (1.415*t,2.631-.244*(1.-t*t),z+.17+.092*(1.-t*t))
    for k in range(3):
        knots=[]
        steps=157
        for i in range(steps+1):
            t=i/steps
            a=tau*(22*t+k/3)
            x,y,pz=path(t*2.-1.)
            r=.023*(1.-.22*abs(t*2-1))
            knots.append((x,y+r*sin(a),pz+r*cos(a)))
        s.pipe(shade(straw,.82+.13*k),knots,.021,5,False)
    for i in [-2,-1,0,1,2]:
        x,y,pz=path(i*.342)
        # Folded paper shide, including the underside fold that joins the tabs.
        dx=.014*(i%2)*2-.012
        points=[(-.031,.016,.0),(.042,.012,.0),(.054,-.086,.029),(-.014,-.084,.029),
                (.02,-.082,.026),(.091,-.079,.026),(.104,-.203,.064),(.025,-.209,.064),
                (.069,-.202,.058),(.153,-.198,.058),(.172,-.323,.106),(.088,-.32,.106)]
        world=[(x+u+dx*v,y+v,pz+w) for u,v,w in points]
        for off in [0,4,8]:
            s.quad(paper,*world[off:off+4])
        for off in [2,6]:
            s.quad(shade(paper,.7),world[off+1],world[off],world[off+3],world[off+2])
    for i in [-2.5,-1.5,-.5,.5,1.5,2.5]:
        x,y,pz=path(i*.342)
        s.rod(shade(straw,.84),(x,y,pz),(x,y-.081,pz),.019,8,.025)
        for j in range(8):
            a=tau*j/8
            s.rod(shade(straw,R.uniform(.66,1.01)),(x+.014*sin(a),y-.063,pz+.014*cos(a)),
                  (x+.043*sin(a),y-R.uniform(.211,.244),pz+.046*cos(a)),.008,5,.016,False)


def ishidoro(s,x,z):
    s.section='Granite lanterns'
    y=.101
    s.box(field,(x,.026,z),(.692,.156,.661),.024)
    def level(a,b,r,q,mat=granite,n=8):
        s.rod(mat,(x,y+a,z),(x,y+b,z),r,n,q)
    level(.0,.116,.321,.32,field)
    level(.116,.182,.309,.243)
    level(.182,.234,.234,.194,shade(granite,.82))
    level(.234,.292,.202,.182)
    level(.292,.746,.149,.135)
    level(.728,.798,.162,.176)
    level(.795,.875,.192,.268)
    level(.875,.937,.273,.263,field)
    s.box(granite,(x,y+.981,z),(.466,.099,.467),.014)
    for i in range(8):
        a=(i+.5)*tau/8
        width=.067
        base=Vector((x,y+.792,z))
        outward=Vector((cos(a),0,sin(a)))
        tangent=Vector((sin(a),0,-cos(a)))
        s.quad(granite,base+outward*.17,base+outward*.227+tangent*width+Vector((0,.036,0)),
               base+outward*.253+Vector((0,.091,0)),base+outward*.227-tangent*width+Vector((0,.036,0)))
    s.box(shadow,(x,y+1.186,z),(.266,.331,.266),.009)
    for a in [-1,1]:
        for b in [-1,1]:
            s.box(granite,(x+a*.151,y+1.18,z+b*.151),(.065,.337,.065),.009)
        for h in [1.054,1.309]:
            s.box(field,(x,y+h,z+.145*a),(.317,.061,.044))
            s.box(field,(x+.145*a,y+h,z),(.044,.061,.317))
        s.box(warm,(x,y+1.175,z+.136*a),(.18,.193,.011))
        s.box(warm,(x+.136*a,y+1.175,z),(.011,.193,.18))
        for d in [-.05,.05]:
            s.box(shade(field,.72),(x+d,y+1.175,z+.155*a),(.018,.21,.022))
            s.box(shade(field,.72),(x+.155*a,y+1.175,z+d),(.022,.21,.018))
    s.box(granite,(x,y+1.38,z),(.445,.111,.445),.022)
    # Upturned four-sided roof with a narrow machined lip under the moss.
    for i in range(4):
        a=tau*i/4
        def cap(u,v):
            r=lerp(.353,.083,v)
            lateral=(2*u-1)*r
            return (x+cos(a)*r+sin(a)*lateral,y+1.413+.216*v*v+.067*(lateral/.353)**4,
                    z+sin(a)*r-cos(a)*lateral)
        s.sail(shade(moss,1.06),10,5,cap,smooth=True)
        s.sail(granite,10,1,lambda u,v:Vector(cap(u,0))-Vector((0,.055*v,0)))
        s.sail(field,10,1,lambda u,v:Vector(cap(u,.392*v))-Vector((0,.055,0)))
    level(1.611,1.672,.116,.123,moss,12)
    level(1.671,1.731,.105,.064,field,12)
    level(1.719,1.795,.079,.113,moss,14)
    level(1.795,1.869,.113,.071,moss,14)
    level(1.869,1.969,.071,.015,moss,14)


def stairway(s):
    s.section='Forecourt and stonework'
    for j in range(4):
        for i in range(-2,3):
            s.box(shade(granite,R.uniform(.69,1.03)),(.599*i,.015,-.354-.595*j),(.591,.158,.587),.011)
    for j in range(8):
        z=-2.59-.342*j
        base=.103+.148*j
        for i in range(3):
            x=(i-1)*.716
            s.box(shade(granite,R.uniform(.86,1.1)),(x,base+.064,z),(.712,.169,.348),.009)
            s.box(shade(moss,R.uniform(.62,1.05)),(x,base+.023,z+.168),(.704,.074,.018))
        s.box(field,(0,(base-.038)/2,z),(2.137,base+.065,.342))
    for sign in [-1,1]:
        x=1.155*sign
        for j in range(4):
            z=-2.759-.684*j
            h=.281+.296*j
            s.box(shade(field,R.uniform(.77,1.15)),(x,h*.5,z),(.186,h+.034,.688))
        s.beam(moss,(x,.296,-2.382),(x,1.502,-5.168),.204,.177,.009)
        s.box(shade(granite,.96),(x,.181,-2.416),(.241,.403,.246),.015)
        s.box(granite,(x,1.315,-5.175),(.245,.536,.252),.014)
        # Embedded edge boulders and the retaining course make this vignette
        # self-supporting on a flat clearing.
        for j in range(6):
            z=-2.868-.41*j
            h=.19+j*.149
            s.box(shade(field,R.uniform(.61,1.17)),
                  (sign*1.452,h*.5-.037,z),(.576,h+.11,.459),.072,(0,sign*.08,.037))
    for j in range(4):
        # The half-length course stops the wall reading as a uniform grid.
        ends=[-2.334]+[(i-2.5+(j%2)*.5)*.778+R.uniform(-.049,.049) for i in range(6-j%2)]+[2.334]
        for x0,x1 in zip(ends,ends[1:]):
            mat=shade(field,R.uniform(.69,1.1))
            s.box(mat,((x0+x1)*.5,.143+.312*j,-7.19+R.uniform(-.011,.011)),(x1-x0-.005,.322,4.067),R.uniform(.016,.035))
        for sign in [-1,1]:
            ends=[-5.158]+[-5.158-(i+.5+(j%2)*.5)*.677+R.uniform(-.051,.051) for i in range(6-j%2)]+[-9.214]
            for z0,z1 in zip(ends,ends[1:]):
                s.box(shade(field,R.uniform(.63,1.12)),(2.369*sign,.139+.311*j,(z0+z1)*.5),(.216,.313,z0-z1-.006),.025)
    s.box(moss,(0,1.25,-7.162),(4.973,.147,4.258),.019)
    # Narrow, uneven approach flags lead to the offering box.
    for i in [-1,0,1]:
        s.box(shade(granite,.91),(i*.71,1.316,-5.469),(.705,.055,.637),.009)


def hall(s):
    s.section='Timber prayer hall'
    cz=-7.402
    for x in [-1.42,-.662,.662,1.42]:
        for z in [-8.659,-7.402,-6.245]:
            s.box(granite,(x,1.459,z),(.31,.278,.311),.021)
            s.box(teak,(x,1.596,z),(.185,.301,.185),.011)
        s.box(sugi,(x,1.667,cz),(.167,.199,2.861),.008)
    for i in range(15):
        s.box(shade(cedar,R.uniform(.82,1.1)),(0,1.786,cz-1.36+.195*i),(3.261,.072,.191))
    s.box(field,(0,1.42,-5.753),(1.665,.202,.254),.012)
    s.box(granite,(0,1.506,-5.987),(1.665,.372,.243),.012)
    s.box(sugi,(0,2.767,cz-.095),(2.814,1.965,1.769))
    for x in [-1.402,-.665,.665,1.402]:
        s.box(teak,(x,2.877,-6.516),(.145,2.119,.174),.008)
    for x in [-1.437,1.437]:
        s.box(cedar,(x,2.805,-6.104),(.133,2.231,.155),.011)
        s.box(shade(teak,.82),(x,2.877,-8.347),(.146,2.156,.152),.012)
        for y in [1.856,2.573,3.553]:
            s.box(cedar,(x,y,cz-.05),(.169,.088,1.809))
        for i in range(14):
            z=-6.659-i*.118
            s.box(shade(cedar,R.uniform(.66,1.18)),(x,2.191,z),(.062,.698,.112))
            s.box(cedar,(x,3.057,z),(.073,.961,.029))
        for j in range(5):
            s.box(shade(cedar,.9),(x,2.749+j*.151,cz-.084),(.091,.026,1.734))
        for z in [-6.105,-6.521,-8.328]:
            s.box(sugi,(x,3.715,z),(.365,.169,.235),.016)
            s.box(cedar,(x,3.809,z),(.528,.115,.314),.009)
            s.box(teak,(x,3.831,z),(.734,.101,.343),.009)
        s.box(teak,(x,3.797,cz),(.191,.176,3.121))
    s.box(teak,(0,3.712,-6.111),(3.412,.199,.196),.012)
    s.box(cedar,(0,3.839,-6.107),(3.737,.131,.228),.01)
    for z in [-6.425,-8.423]:
        for h in [1.864,2.481,3.534]:
            s.box(cedar,(0,h,z),(2.771,.069,.069))
        for i in range(21):
            x=(i-10)*.133
            s.box(shade(cedar,R.uniform(.77,1.17)),(x,2.165,z),(.129,.553,.047))
            s.box(cedar,(x,3.009,z),(.021,1.005,.047))
        for i in range(7):
            s.box(teak,(0,2.601+i*.129,z+.017),(2.688,.022,.063))
    # Twin bronze pulls and two recessed lock plates.
    for sign in [-1,1]:
        x=sign*.063
        s.box(sugi,(x,2.739,-6.368),(.104,1.817,.063),.006)
        s.box(brass,(x,2.69,-6.32),(.074,.269,.022),.009)
        s.rod(iron,(x,2.68,-6.31),(x,2.68,-6.262),.026,12)
    s.section='Offering box'
    s.box(teak,(0,2.002,-6.028),(.958,.427,.435),.022)
    s.box(sugi,(0,2.184,-6.021),(1.047,.059,.529),.008)
    for i in range(13):
        s.box(cedar,((i-6)*.076,2.216,-6.024),(.036,.045,.499),.005)
    for sign in [-1,1]:
        s.box(iron,(sign*.439,1.995,-5.803),(.039,.377,.036),.005)
        s.rod(gilt,(sign*.439,2.135,-5.791),(sign*.439,2.135,-5.767),.012,8)
    s.rod(brass,(0,2.,-5.806),(0,2.,-5.789),.109,24)
    s.rod(teak,(0,2.,-5.789),(0,2.,-5.785),.086,24)
    for i in range(5):
        a=i*tau/5
        x,y=.048*sin(a),2+.048*cos(a)
        s.rod(brass,(x,y,-5.782),(x,y,-5.778),.029,8)
    s.rod(brass,(0,3.618,-6.014),(0,3.469,-5.929),.046,16,.149)
    s.rod(iron,(0,3.485,-5.929),(0,3.456,-5.929),.158,16)
    for i in range(3):
        s.pipe([paper,red,straw][i],[(.015*cos(tau*(j/9+i/3)),
              3.471-j*.022,-5.925+.015*sin(tau*(j/9+i/3))) for j in range(53)],.014,5)
    s.rod(straw,(0,2.354,-5.925),(0,2.24,-5.925),.036,10,.076)
    s.section='Hipped copper roof'
    for i in range(4):
        a=i*tau/4
        dx,dz=cos(a),sin(a)
        def hood(u,v):
            q=2*u-1
            x0=2.134*(dx+q*dz)
            z0=1.738*(dz-q*dx)
            # Long central ridge parallel to the eaves.
            x1=1.118*(dx+q*dz)
            z1=.073*(dz-q*dx)
            return (lerp(x0,x1,v),3.884+.828*(.34*v+.66*v*v)+.123*q**4*(1-v),
                    cz+lerp(z0,z1,v))
        s.sail(copper,16,7,hood,smooth=True)
        s.sail(teak,16,1,lambda u,v:Vector(hood(u,0))-Vector((0,.142*v,0)))
        s.sail(shade(copper,1.29),16,1,lambda u,v:Vector(hood(u,0))+Vector((.008*dx,-.059*v,.008*dz)))
        s.sail(sugi,16,6,lambda u,v:Vector(hood(u,v))-Vector((0,.133,0)),smooth=True)
        s.pipe(shade(copper,.71),[hood(0,j/12) for j in range(13)],.053,7)
        for j in range(15):
            u=(j+.5)/15
            s.pipe(shade(copper,1.27),[hood(u,v/7) for v in range(8)],.015,5,False)
            s.beam(shade(cedar,.89),Vector(hood(u,.02))-Vector((0,.16,0)),Vector(hood(u,.38))-Vector((0,.126,0)),.064,.074)
    s.box(shade(copper,.78),(0,4.733,cz),(2.453,.17,.238),.018)
    for sign in [-1,1]:
        s.box(gilt,(sign*1.216,4.739,cz),(.051,.181,.254),.009)


def understory(s):
    """Sedge, fallen maple leaves and mossy scree collecting at the edges."""
    s.section='Stone garden'
    plant_palette=['44522d','6c7e3b','556535','8c9042','5d6125']
    def tuft(x,y,z,size):
        for i in range(11):
            a=2.4*i+R.random()*.35
            w=R.uniform(.017,.044)*size
            h=R.uniform(.121,.353)*size
            reach=R.uniform(.06,.177)*size
            def blade(u,v):
                r=(.038+.31*v*reach+reach*v*v)*size
                dx=(u-.5)*w*(1.-v*.949)
                return (x+cos(a)*r-sin(a)*dx,
                        y-.024+v*h+sin(v*pi)*reach*.75,
                        z+sin(a)*r+cos(a)*dx)
            s.sail(('Wash',R.choice(plant_palette)),1,3,blade,smooth=True,
                   tint=lambda u,v:.45+v*.79)
    for side in (-1,1):
        for j in range(9):
            x=side*R.uniform(1.65,2.096)
            z=-2.74-j*.272
            w=R.uniform(.087,.231)
            h=R.uniform(.116,.375)
            def stone(u,v):
                a=tau*u
                r=w*(1.13-v**1.89)*(.96+.08*cos(a*3)+.1*sin(a*2))
                return (x+cos(a)*r,-.033+h*v*(.95+.12*sin(a)),z+sin(a)*r)
            s.sail(shade(field,R.uniform(.71,1.19)),7,2,stone,rev=True)
            s.rod(shade(moss,R.uniform(.77,1.27)),(x,h*.55-.033,z),(x,h*1.017-.033,z),w*.869,7,w*.27)
            if R.random()<.8:
                tuft(x+side*.082,.003,z+.194,R.uniform(.75,1.13))
        for i in range(6):
            tuft(side*R.uniform(1.796,2.163),1.33,-5.39-.6*i,R.uniform(.43,.95))
    # Several little clusters of leaves collect against the raised stair edges.
    for j in range(8):
        for i in range(R.randint(3,8)):
            x=R.choice((-1,1))*R.uniform(.711,1.04)
            y=.254+.148*j+.00068*i
            z=-2.59-.342*j+R.uniform(-.117,.11)
            a=R.random()*tau
            r=R.uniform(.026,.064)
            edge=[(0,-.83),(-.87,-.23),(-.39,.04),(-.95,.56),(-.3,.4),
                  (0,1.07),(.3,.4),(.95,.56),(.39,.04),(.87,-.23)]
            points=[(x,y,z)]+[(x+r*(dx*cos(a)-dz*sin(a)),y+.008*abs(dx),z+r*(dz*cos(a)+dx*sin(a))) for dx,dz in edge]
            s.geo(('Wash',R.choice(['b24925','a86529','d6902e','943921'])),points,[(0,i+1,(i+1)%10+1) for i in range(10)])


def shrine(s):
    stairway(s)
    gate(s)
    for sign in [-1,1]:
        ishidoro(s,sign*2.061,-.777)
    hall(s)
    understory(s)




oxide=('Sheet','9c6446')
porcelain=('Enamel','d7d9c8')
enamel=('Enamel','307da5')
white=('Sheet','c3c4ae')
steel=('Metal','84918f')
coal=('Metal','383e42')
bluegrey=('Sheet','568383')
pane=('Glass','7da4a8')


def ripple(s,material,length,fn,spacing=.091):
    """Roll-formed galvanised sheets, folded along the long edge."""
    count=max(1,round(length/spacing))
    for i in range(count):
        x=i/count
        color=shade(material,R.uniform(.82,1.11))
        s.sail(color,5,1,lambda u,v:fn(x+u/count,v,.021*max(0.,1.-abs(u-.5)*3.17)))


def stop_hut(s,cx):
    s.section='Hut footings'
    s.box(field,(cx,.002,-1.193),(3.75,.216,1.995),.022)
    s.box(shade(granite,1.22),(cx,.111,-1.189),(3.672,.031,1.927),.009)
    s.box(shade(white,.74),(cx,.126,-.245),(3.687,.028,.095),.004)
    s.section='Weathered shelter'
    for x in (-1.687,1.687):
        for z in [-.537,-1.945]:
            h=2.163+(z+1.945)*.157
            s.box(field,(cx+x,.209,z),(.212,.191,.211),.018)
            s.box(white,(cx+x,(h+.234)/2,z),(.109,h-.234,.109),.011)
            for y in [.356,1.131,h-.188]:
                s.box(oxide,(cx+x,y,z),(.117,.062,.122),.005)
                s.rod(steel,(cx+x,y,z+.049),(cx+x,y,z+.074),.011,7)
        s.beam(oxide,(cx+x,2.072,-1.991),(cx+x,2.335,-.394),.114,.158,.009)
        s.beam(white,(cx+x,1.82,-.568),(cx+x,2.239,-1.019),.063,.063,.004)
        s.beam(white,(cx+x,1.761,-1.89),(cx+x,2.154,-1.521),.063,.063,.004)
    for off,mat in [(0,bluegrey),(1,white)]:
        start=.212+.691*off
        h=.688 if off==0 else 1.062
        ripple(s,mat,3.342,lambda u,v,d:(cx+(u-.5)*3.342,start+v*h,-1.955+d))
    for sign in [-1,1]:
        x=cx+sign*1.682
        ripple(s,bluegrey,1.324,lambda u,v,d:(x+sign*d,.215+.67*v,-1.897+u*1.324))
        for h in [.19,.906,1.931]:
            s.box(white,(x,h,-1.232),(.104,.074,1.318),.005)
        s.box(white,(x,1.413,-1.271),(.059,1.006,.051),.005)
        for z in [-1.587,-.947]:
            s.quad(pane,(x,.91,z-.326),(x,.91,z+.326),(x,1.932,z+.326),(x,1.932,z-.326))
    for y in [.213,.906,1.93]:
        s.box(white,(cx,y,-1.927),(3.424,.064,.097),.008)
    for x in [-.861,0,.861]:
        s.box(white,(cx+x,1.114,-1.912),(.057,1.955,.116),.004)
    s.box(oxide,(cx,2.299,-.54),(3.528,.136,.137),.01)
    s.box(white,(cx,2.064,-1.919),(3.528,.126,.127),.008)
    # A practical notice and a local mountain poster mounted inside.
    for x,label,size in [(-1.261,'travel',(.614,.604)),(.419,'table',(.487,.726))]:
        w,h=size
        s.box(coal,(cx+x,1.437,-1.884),(w+.067,h+.067,.083),.009)
        s.face(label,(cx+x,1.437,-1.835),w,h)
        for a in [-1,1]:
            for b in [-1,1]:
                y=1.437+b*(h/2+.012)
                s.rod(steel,(cx+x+a*w/2,y,-1.847),(cx+x+a*w/2,y,-1.826),.009,7)

    s.section='Galvanised roof'
    def cover(u,v,d):
        return (cx+(u-.5)*3.916,2.155+v*.312+d,-2.206+2.091*v)
    ripple(s,shade(bluegrey,.86),3.916,cover,.119)
    for v in [.0,.331,.691,1.]:
        x,y,z=cover(.5,v,0)
        s.box(shade(oxide,.84),(x,y-.036,z),(3.943,.088,.081),.004)
        if v in [0,1]:
            for i in range(13):
                s.rod(steel,(x-1.792+i*.297,y-.038,z),(x-1.792+i*.297,y-.038,z+.051),.011,7)
    for i in range(7):
        x=cx-1.869+i*.623
        s.beam(white,(x,2.051,-2.186),(x,2.355,-.129),.049,.069)
    for u in [0,1]:
        s.beam(oxide,cover(u,0,-.037),cover(u,1,-.037),.069,.107,.007)
    s.box(white,(cx,2.384,-.183),(3.842,.127,.052),.004)
    s.box(bluegrey,(cx,2.348,-.155),(3.825,.026,.015))
    s.rod(steel,(cx-1.962,2.105,-2.222),(cx+1.962,2.105,-2.222),.049,9)
    s.pipe(white,[(cx-1.716,2.115,-2.22),(cx-1.714,1.898,-2.046),
                  (cx-1.713,.228,-2.046),(cx-1.819,.153,-2.122)],.043,10)
    for y in [.422,1.61]:
        s.box(oxide,(cx-1.707,y,-2.042),(.118,.043,.114),.01)
    s.box(coal,(cx,2.219,-.585),(.951,.044,.126),.01)
    s.box(('Bulb','b7c3c8'),(cx,2.195,-.583),(.889,.02,.067),.009)


def bench(s,cx):
    s.section='Moulded bench'
    for x in [-1.087,0,1.087]:
        for z in [-1.605,-1.243]:
            s.box(coal,(cx+x,.142,z),(.143,.034,.153),.008)
            s.box(steel,(cx+x,.311,z),(.058,.321,.065),.006)
        s.box(coal,(cx+x,.482,-1.425),(.121,.068,.514),.005)
    for z in [-1.611,-1.251]:
        s.box(steel,(cx,.508,z),(2.711,.07,.072),.006)
    # Side profile measured from the seat lip toward the upturned lumbar edge.
    path=[(-1.17,.559),(-1.164,.579),(-1.172,.601),(-1.202,.614),
          (-1.257,.603),(-1.402,.581),(-1.515,.58),(-1.572,.594),
          (-1.611,.638),(-1.643,.736),(-1.654,.762),(-1.666,.773),
          (-1.685,.767),(-1.687,.74),(-1.66,.618),(-1.604,.563),
          (-1.489,.544),(-1.272,.553),(-1.204,.54)]
    for i in range(5):
        x=cx+(i-2)*.527
        color=shade(enamel,R.uniform(.85,1.14))
        def seat(u,v):
            j=round(v*len(path))%len(path)
            z,y=path[j]
            q=2*u-1
            width=.247-.048*max(0.,(y-.646)*8.)**2
            edge=max(0.,(abs(q)-.79)/.21)**2
            return (x+q*(width-edge*.011),y+.023*q**4-.006*edge,
                    z+.02*edge*sin(j*pi/len(path)*2+pi))
        s.sail(color,12,len(path),seat,smooth=True)
        for a in [0.,1.]:
            points=[seat(a,j/len(path)) for j in range(len(path))]
            s.geo(color,points,[tuple(range(len(points)))])
        for a in [-1,1]:
            s.box(coal,(x+a*.114,.545,-1.412),(.049,.035,.398),.004)
            s.rod(coal,(x+a*.114,.572,-1.427),(x+a*.114,.59,-1.427),.011,8)


def marker(s,cx,z):
    s.section='Bus identifier'
    s.rod(field,(cx,-.096,z),(cx,.102,z),.304,16,.279)
    s.rod(granite,(cx,.101,z),(cx,.183,z),.268,16,.217)
    s.rod(white,(cx,.181,z),(cx,2.344,z),.045,14)
    s.rod(bluegrey,(cx,.172,z),(cx,.566,z),.056,14)
    for h in [.33,.521,.878,1.499,1.763]:
        s.rod(steel,(cx,h-.019,z),(cx,h+.019,z),.061,14)
    s.rod(coal,(cx,2.072,z-.066),(cx,2.072,z+.066),.349,48)
    for sign in [-1,1]:
        # Two-sided enamel flag. Its typographic front faces outward on each side.
        face_z=z+sign*.069
        def ring(u,v):
            a=tau*u
            r=.34*v
            return (cx+sign*r*cos(a),2.072+r*sin(a),face_z)
        positions=[(cx,2.072,face_z)]
        uv=[tile('bus',.5,.5)]
        for i in range(48):
            positions.append(ring(i/48,1))
            a=tau*i/48
            uv.append(tile('bus',.5+.5*cos(a),.5+.5*sin(a)))
        s.geo(('Print','ffffff'),positions,[(0,1+i,1+(i+1)%48) for i in range(48)],uv)
        s.box(white,(cx,1.143,z+sign*.072),(.519,.779,.057),.018)
        s.box(coal,(cx,1.143,z+sign*.103),(.493,.749,.013),.004)
        s.face('table',(cx,1.143,z+sign*.116),.463,.69,(0,0,sign))
        for a in [-1,1]:
            for b in [-1,1]:
                x=cx+.234*a
                y=1.143+.355*b
                s.rod(steel,(x,y,z+sign*.111),(x,y,z+sign*.127),.012,8)


def shelter(s):
    stop_hut(s,-.449)
    bench(s,-.449)
    marker(s,1.966,-.399)

