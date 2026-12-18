"""Seated suit, restrained torso, narrow racing boots and shoulder webbing."""
from base import *
from glove import running_stitch

# body section height, half-width, front and rear depth
SHAPE = [
    (.433,.107,.141,.29),(.449,.149,.091,.319),(.477,.163,.074,.328),
    (.506,.168,.065,.333),(.554,.164,.071,.33),(.584,.151,.084,.324),
    (.618,.144,.094,.321),(.629,.145,.093,.322),(.651,.15,.095,.326),
    (.665,.147,.093,.331),(.693,.149,.096,.339),(.722,.16,.089,.34),
    (.763,.169,.084,.343),(.793,.175,.084,.348),(.823,.177,.088,.354),
    (.857,.183,.105,.354),(.88,.178,.129,.348),(.897,.162,.146,.342),
    (.909,.123,.157,.33),(.918,.091,.166,.32),(.923,.071,.177,.304),
    (.956,.063,.179,.29),(.987,.058,.18,.286)]
width,front,back=[profile([(row[0],row[i]) for row in SHAPE]) for i in range(1,4)]


def chest(a,h,pad=0):
    allowance=fade(.48,.62,h)*fade(.909,.847,h)
    wrinkle=(.0018*sin(11*a+53*h)+.0014*sin(6*a-108*h))*allowance
    for y,ang,depth in ((.659,.043,.0034),(.702,-.022,.0027),(.846,.028,.0031)):
        d=(h-y+ang*sin(2.2*a)+.004*sin(6*a))/.012
        wrinkle+=depth*(math.exp(-d*d)-.68*math.exp(-(d-1.)**2))
    depth=(back(h)-front(h))/2
    return Vector((CENTER+(width(h)+pad+wrinkle)*smooth(sin(a),.846),
                   h,front(h)+depth-(depth+pad+wrinkle)*smooth(cos(a),.92)))


def fit_backrest(ob):
    """Tsuru routes the webbing through shoulder slots. The Kaido straps
    pass above the solid backrest, just outside the two headrest rods.
    The bends have the same number of stations for both installations.
    """
    group=ob.vertex_groups.get('Backrest')
    if not group:
        return
    if not ob.data.shape_keys:
        ob.shape_key_add(name='Basis',from_mix=False)
    key=ob.shape_key_add(name='Kaido',from_mix=False)
    key.value=0.
    for src,dst in zip(ob.data.vertices,key.data):
        for weight in src.groups:
            if weight.group==group.index:
                dst.co.z+=weight.weight*.08


def torso(study):
    ys=sorted(set([row[0] for row in SHAPE]+samples(.637,.867,19)))
    band('Jacket',suit,dark,ys,lambda a,h:chest(a,h),32,True,True,True)
    if study:
        return
    for h1,h2,pad,mat in [(.891,.926,.004,trim),(.918,.924,.005,red),(.928,.97,.004,trim),
                          (.578,.614,.005,trim),(.607,.61,.006,piping)]:
        band('Tailored band',suit,mat,samples(h1,h2,4),lambda a,h:chest(a,h,pad),32,True)
    for q in (-.052,.052):
        tube('Zip welting',suit,trim,[chest(q,h,.0022) for h in ys if .61<h<.93],.0026,5)
    tube('Zip',suit,lining,[chest(0,h,.0027) for h in ys if .61<h<.93],.002,5)
    for h in (.943,.95,.957):
        band('Knitted collar',suit,suede,[h,h+.0033],lambda a,y:chest(a,y,.0048),28,True)
    for h in (.655,.871):
        p=chest(0,h,.008)
        softbox('Zip pull',suit,silver,p,(.0105,.019,.0046),.0016)
        softbox('Pull grip',suit,foam,p+Vector((0.,-.003,-.0024)),(.0056,.0085,.0019),.00076)
    for s in SIDES:
        # Quilted chest and shoulder sections tuck under the harness.
        def breast(u,v,pad):
            return chest(s*(.084+.815*u),.75+.109*v-.037*u+.016*sin(pi*u),pad)
        grid('Chest yoke',suit,suede,9,9,lambda u,v:breast(u,v,.00174))
        for z in (0.,1.):
            tube('Yoke edge',suit,trim,[breast(u,z,.00186)
                 for u in samples(0,1,14)],.00191,5)
        running_stitch('Yoke seam',suit,lining,[breast(u,.042,.00278)
                       for u in samples(0.,1.,18)],.00059,.0048)
        if s>0:
            for i,m in enumerate((red,piping,piping)):
                grid('Suit crest',suit,m,3,4,lambda u,v:
                     breast(.135+.093*i+.052*u+.053*v,.358+.221*v,.0035))
        for a,m,w in [(.822,trim,.057),(.923,red,.034),(.982,piping,.014)]:
            grid('Side seam',suit,m,2,18,lambda u,v:chest(s*(a+w*u),.609+.256*v,.0029))
        # The belt runs over the shoulder and behind the seat. Each strap
        # curves into the front cam lock, with a raised adjuster and anchor.
        existing=set(suit.children)
        sections=[]
        for y in samples(.577,.887,22):
            angle=lerp(.088,.638,fade(.558,.84,y))
            sections.append((chest(s*angle,y,.0095),angle))
        for y,z,k,x in [(.899,.153,.627,.116),(.91,.172,.571,.115),(.919,.194,.484,.114),
                        (.924,.227,.348,.113),(.922,.261,.215,.111),(.914,.293,.133,.109),
                        (.91,.325,.088,.106),(.904,.358,.041,.104),(.899,.388,.024,.101),
                        (.895,.424,0.,.099),(.891,.464,0.,.097),(.89,.501,0.,.096),
                        (.883,.525,0.,.096),(.866,.534,0.,.096),(.819,.53,0.,.096),
                        (.781,.50,0.,.096),(.744,.465,0.,.096)]:
            sections.append((Vector((CENTER+s*x,y,z)),k))
        def strap(t,u,height):
            c,a=sections[t]
            tangent=sections[min(len(sections)-1,t+1)][0]-sections[max(0,t-1)][0]
            right=Vector((cos(a*.69),0,s*sin(a*.69)))
            n=tangent.cross(right).normalized()
            right=n.cross(tangent).normalized()
            return c+right*u+n*(height+.00093*(1-(u/.025)**2))
        # A folded pad distributes the belt load over the shoulder. The
        # darker edges and the running thread sit above the pad, below
        # the two rolled sides of the webbing.
        for mat,w,h in [(trim,.032,-.0036),(lining,.0287,-.0021)]:
            grid('Harness pad',suit,mat,4,13,lambda u,v:
                 strap(16+round(v*13),w*(2*u-1),h))
        for mat,beg,end,h in [(weave,-.024,.024,0),(red,-.023,-.020,.0006),
                              (red,.02,.023,.0006),(velvet,-.018,-.016,.0004)]:
            grid('Harness webbing',suit,mat,2,len(sections)-1,
                 lambda u,v:strap(round(v*(len(sections)-1)),lerp(beg,end,u),h))
        for side in SIDES:
            tube('Harness edge',suit,velvet,[strap(t,.024*side,-.00088)
                 for t in range(len(sections))],.00147,4)
            running_stitch('Harness stitching',suit,flame,
                  [strap(t,.019*side,.00077) for t in range(8,27)],.00051,.0054)
        # A metal friction slide stands proud of the strap. The webbing
        # feeds over its centre bar and returns underneath the lower bar.
        for side in SIDES:
            bar('Buckle cheek',suit,silver,strap(13,.026*side,.0043),strap(17,.026*side,.0043),
                .00357,8)
        grid('Slide return',suit,trim,4,4,lambda u,v:
             strap(13+round(v*4),.0234*(2*u-1),.00364+.0035*sin(pi*v)))
        grid('Belt fold',suit,velvet,4,4,lambda u,v:
             strap(13+round(v*4),.0194*(2*u-1),.00534+.00486*sin(pi*v)))
        for t in (13,17):
            bar('Belt bar',suit,silver,strap(t,-.03,.0064),strap(t,.03,.0064),.00334,9)
        for t in (18,20):
            running_stitch('Belt bar tack',suit,cord,
                           [strap(t,-.017,.0015),strap(t,.017,.0015)],.00065,.0038)
        for side in SIDES:
            running_stitch('Belt cross stitch',suit,cord,
                           [strap(18,-.017*side,.0015),strap(19,0,.0015),
                            strap(20,.017*side,.0015)],.00055,.0041)
        # Store the two seat routings as a simple shape key. Only the
        # return through the seat changes. The front fit stays the same.
        rise=profile([(.232,0),(.261,.003),(.293,.017),(.325,.035),(.358,.048),
                      (.388,.06),(.424,.068),(.464,.073),(.501,.072),(.534,.073)])
        for ob in set(suit.children)-existing:
            group=None
            for v in ob.data.vertices:
                lift=rise(-v.co.y)*fade(.77,.867,v.co.z)
                if lift<=0:
                    continue
                if not group:
                    group=ob.vertex_groups.new(name='Backrest')
                group.add([v.index],lift/.08,'REPLACE')
        # A separate lap strap follows the hips.
        grid('Belt',suit,weave,20,4,lambda u,v:
            chest(s*lerp(.0,1.875,u),lerp(.553,.519,u)+.048*v,.012))
    bar('Harness mount',suit,silver,(CENTER,.577,.041),(CENTER,.577,.078),.033,24)
    bar('Cam lock',suit,trim,(CENTER,.577,.033),(CENTER,.577,.046),.029,24)
    softbox('Latch',suit,red,(CENTER,.578,.031),(.052,.014,.013),.005,(0,0,.367))


def boots(s,study):
    heel=Vector((CENTER+.12*s,HEEL,-.538))
    # A narrow heel and arched waist widen at the ball of the foot.
    outline=[(-.052,.021,.082),(-.044,.034,.108),(-.018,.041,.127),
             (.012,.044,.131),(.047,.041,.109),(.079,.039,.087),
             (.111,.043,.07),(.145,.048,.061),(.181,.049,.053),
             (.207,.047,.047),(.23,.036,.04),(.242,.013,.028)]
    def point(x,y,t):
        return heel+Vector((x+s*.029*t, y*.861+t*.473,-t*.881+.462*y))
    def section(a,row):
        z,w,h=row
        return point(w*smooth(cos(a),.77),.014+(h-.014)*(.5+.5*smooth(sin(a),.63)),z)
    band('Boot',suit,trim,outline,section,12,True,True,True)
    band('Sole',suit,foam,outline,lambda a,row:
         point((row[1]+.002)*smooth(cos(a),.57),.013+.009*smooth(sin(a),.43),row[0]),12,True,True,True)
    if not study:
        for i in range(5):
            t,w,h=outline[4+i]
            tube('Laces',suit,lining,[point(w*x,h-.013*x*x,t) for x in samples(-.7,.7,5)],.002,4)
        for j in SIDES:
            tube('Boot welt',suit,red,[point(j*w,.02,t) for t,w,_ in outline],.0024,5)


def legs(study):
    # The outer and inner thigh have different radii. At the top both
    # half-sections meet along a shared inseam underneath the jacket.
    shape=[(.303,.486,.07,.063,.055),(.247,.49,.076,.076,.064),
           (.178,.493,.079,.081,.069),(.102,.495,.081,.082,.071),
           (.031,.5,.105,.074,.068),(-.053,.503,.15,.067,.062),
           (-.097,.497,.171,.058,.057),(-.131,.496,.179,.056,.056),
           (-.182,.503,.18,.056,.056),(-.215,.507,.179,.055,.057),
           (-.245,.503,.176,.055,.058),(-.269,.497,.171,.054,.06),
           (-.303,.481,.161,.052,.06),(-.345,.452,.153,.051,.057),
           (-.393,.413,.142,.048,.05),
           (-.448,.383,.128,.041,.044),(-.482,.363,.124,.04,.042),
           (-.501,.355,.12,.041,.041),(-.523,.344,.12,.039,.038)]
    verts,faces,ids=[],[],{}
    for s in SIDES:
        n=16
        for k,(z,y,d,w,r) in enumerate(shape):
            ring_ids=[]
            for j in range(n):
                a=j*2*pi/n
                x=d+w*smooth(cos(a),.84)
                if k<4 and cos(a)<-.86:
                    x=0
                p=(CENTER+s*x,y+r*smooth(sin(a),.87)+.002*sin(3*a+z*57),z)
                key=tuple(round(t,7) for t in p)
                if key not in ids:
                    ids[key]=len(verts)
                    verts.append(p)
                ring_ids.append(ids[key])
            if k:
                for j in range(n):
                    if k<4 and j in (7,8):
                        continue
                    h=(j+1)%n
                    f=(last[j],last[h],ring_ids[h],ring_ids[j])
                    faces.append(f[::-1] if s>0 else f)
            else:
                faces.append(tuple(ring_ids[::s]))
            last=ring_ids
        boots(s,study)
        if not study:
            for r,m in [(.0018,trim),(.001,red)]:
                tube('Trouser piping',suit,m,[(CENTER+s*(d+w),y+(r-.001)*7,z)
                     for z,y,d,w,h in shape],r,5)
    tailored('Trousers',suit,dark,verts,faces)
