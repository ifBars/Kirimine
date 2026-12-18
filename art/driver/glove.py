"""Fitted gauntlets with rolled seams, a suede palm and reinforced knuckles."""
from base import *
from mathutils.bvhtree import BVHTree

# Wrist to knuckle sections in local wheel space. +Y is the index side.
PALM=[
    (.079,.027,-.013,.017,.021),(.073,.027,-.013,.022,.028),
    (.066,.025,-.011,.024,.034),(.057,.022,-.006,.024,.037),
    (.046,.021,-.002,.022,.04),(.033,.021,.002,.02,.043),
    (.022,.024,.002,.017,.045),(.011,.0303,.001,.013,.045),
    (.001,.0301,0.,.01165,.044)]


def running_stitch(name,parent,mat,points,r=.00042,step=.0038):
    """Slightly raised, separate thread runs on a continuous seam allowance."""
    vertices,faces=[],[]
    distance=0.
    lengths=[0.]
    for a,b in zip(points,points[1:]):
        distance+=(b-a).length
        lengths.append(distance)
    count=max(1,round(distance/step))
    def locate(t):
        j=1
        while lengths[j]<t and j<len(lengths)-1:
            j+=1
        w=(t-lengths[j-1])/max(1e-10,lengths[j]-lengths[j-1])
        return points[j-1].lerp(points[j],w)
    for i in range(count):
        p,q=[locate(distance*(i+t)/count) for t in (.123,.877)]
        tangent=(q-p).normalized()
        normal=tangent.orthogonal().normalized()
        side=tangent.cross(normal)
        start=len(vertices)
        for a in (p,q):
            vertices.extend(a+r*d for d in (normal,side,-normal,-side))
        for k in range(4):
            j=(k+1)%4
            faces.append((start+k,start+j,start+j+4,start+k+4))
    return mesh(name,parent,mat,vertices,faces)


def glove(s,study):
    parent=joint('Grip_'+axis(s),root,grip(s))
    parent.rotation_euler.y=-s*ANGLE
    verts,faces=[],[]
    def point(x,y,z):
        # Keep the palm tangent to the curved rim rather than a straight tube.
        inner=RADIUS+x
        radial=sqrt(inner*inner-y*y)-RADIUS
        return Vector((s*lerp(x,radial,fade(.08,.016,z)),y,z))
    def add(p):
        verts.append(p)
        return len(verts)-1
    def connect(a,b,skip=()):
        for j in range(len(a)):
            if j in skip:
                continue
            k=(j+1)%len(a)
            f=(a[j],a[k],b[k],b[j])
            faces.append(f[::-1] if s>0 else f)
    def palm(row,t,d):
        z,x,y,h,w=PALM[row]
        profile=1.-.31*t*t
        if d==1:
            # Four metacarpal heads beneath the soft fabric and a broader
            # ridge running diagonally up the outside of the hand.
            profile+=.107*fade(4,7.5,row)*cos(4*pi*(t-.25))
            profile+=.061*sin(8*t+1.74*row)*fade(1,4,row)*fade(8,5,row)
        else:
            # Volumes at the base of thumb and little finger leave the
            # centre of the palm recessed. The heel sits behind the rim.
            profile+=.25*math.exp(-((t-.57)**2/.143+(row-3.83)**2/3.))
            profile+=.158*math.exp(-((t+.56)**2/.127+(row-3.57)**2/3.))
            profile-=.135*math.exp(-((t-.036)**2/.064+(row-4.1)**2/4.))
        return point(x+d*h*profile,y+t*w,z+.004*t*t+.002*t)
    keys=[(i,1) for i in range(9)]+[(8,0)]+[(i,-1) for i in reversed(range(9))]+[(0,0)]
    indices={}
    for j in range(len(PALM)):
        ring=[]
        for i,d in keys:
            v=add(palm(j,(i-4)/4,d))
            indices[j,i,d]=v
            ring.append(v)
        if j:
            # Leave a side opening for the web of the thumb.
            connect(previous,ring,(8,9) if 3<=j<=5 else ())
        else:
            faces.append(tuple(ring[::s]))
        previous=ring
    for i in (2,4,6):
        indices[8,i,0]=add(palm(8,(i-4)/4,0))
    marks=[]
    for j in range(4):
        i=j*2
        base=[indices[8,i+k,d] for k,d in [
              (0,1),(1,1),(2,1),(2,0),(2,-1),(1,-1),(0,-1),(0,0)]]
        middle=(j-1.5)*.022
        reach=(2.172,2.549,2.636,2.472)[j]
        def finger(a,t,h=0.):
            q=t*reach
            joint=math.exp(-((t-.31)/.074)**2)+.74*math.exp(-((t-.684)/.078)**2)
            taper=(1.-.14*t+.091*joint)*sqrt(max(.012,1.-fade(.821,1.,t)**2))
            w=(.0098,.0105,.0107,.0104)[j]
            # A flattened contact face and two broader, folded knuckles
            # break up the silhouette along the outside of each digit.
            r=.0276+(.01085*taper+h)*smooth(cos(a),.893)
            r+=.0012*joint*max(0.,cos(a))+.00092*fade(.45,.98,t)
            r+=.00166*fade(.465,.042,t)
            y=middle+.00049*t*(j-1.5)+(w*taper+h)*smooth(sin(a),.884)
            return point(r*cos(q),y,-(r+.00138)*sin(q))
        for t in (.08,.18,.237,.299,.35,.391,.476,.565,.612,.687,.74,.815,.876,.928,.97,.999):
            next_ring=[add(finger((k-1)*pi/4,t)) for k in range(8)]
            connect(base,next_ring)
            base=next_ring
        faces.append(tuple(base[::-s]))
        if not study:
            marks.append([[finger(a,t) for a in samples(-1.13,1.13,8)]
                          for t in samples(.067,.941,20)])
    # An opposing thumb branches from the thenar side of the glove. The
    # first ring uses the actual border of the opening in the palm.
    base=[indices[j,8,d] for j,d in [(2,-1),(3,-1),(4,-1),(5,-1),(5,0),
                                     (5,1),(4,1),(3,1),(2,1),(2,0)]]
    thumb=[(.019,.044,.051,.018,.016),(.012,.049,.047,.016,.014),
           (.003,.051,.042,.014,.014),(-.008,.05,.038,.0125,.012),
           (-.018,.047,.033,.0126,.0124),(-.026,.045,.026,.0127,.0123),
           (-.031,.044,.021,.011,.011),(-.032,.044,.016,.0105,.0107),
           (-.032,.044,.012,.008,.008),(-.032,.044,.01,.004,.004)]
    normals={}
    # Parallel transport from the thenar web. A global cross-section plane
    # would collapse the tip when the digit bends over the wheel.
    normal=Vector((-1,0,0))
    for k,row in enumerate(thumb):
        prev=Vector(thumb[k-1][:3] if k else (.022,.03,.054))
        tail=Vector(thumb[min(k+1,len(thumb)-1)][:3])
        direction=(tail-prev).normalized()
        normal=(normal-direction*normal.dot(direction)).normalized()
        normals[row]=(normal,normal.cross(direction))
    def thumb_point(row,a,h=0):
        u,v=normals[row]
        return point(*(Vector(row[:3])+u*(row[3]+h)*cos(a)+v*(row[4]+h)*sin(a)))
    for row in thumb:
        next_ring=[add(thumb_point(row,(k-1.5)*pi/5)) for k in range(10)]
        connect(base,next_ring)
        base=next_ring
    faces.append(tuple(base[::-s]))
    ob=tailored('Glove',parent,leather,verts,faces)
    # One smoothing pass keeps the side web and knuckle line connected.
    sub=ob.modifiers.new('Fitted glove','SUBSURF')
    sub.levels=sub.render_levels=1
    if study:
        return
    # Fit stitches and reinforcement panels to the smoothed surface rather
    # than the original cage. Keep them inside the per-finger silhouette.
    bpy.context.view_layer.update()
    tree=BVHTree.FromObject(ob,bpy.context.evaluated_depsgraph_get())
    def surface(p,h):
        point,normal,_,_=tree.find_nearest(Vector(xyz(p)))
        q=point+normal*h
        return Vector((q.x,q.z,-q.y))
    for j,points in enumerate(marks):
        def digit(u,v,h):
            u,v=clamp(u)*20,clamp(v)*8
            k,l=min(19,int(u)),min(7,int(v))
            lo=points[k][l].lerp(points[k][l+1],v-l)
            hi=points[k+1][l].lerp(points[k+1][l+1],v-l)
            return surface(lo.lerp(hi,u-k),h)
        # Leave a flex groove at each joint. The index and little finger
        # get a suede wear patch around their exposed outer seam.
        for sign in SIDES:
            edge=.04 if sign<0 else .96
            tube('Reverse finger seam',parent,velvet,
                 [digit(t,edge,.00019) for t in samples(.028,.922,14)],.00072,4,caps=True)
            if (j==3 and sign==1) or (j==0 and sign==-1):
                running_stitch('Finger lock stitch',parent,cord,
                    [digit(t,edge,.00087) for t in samples(.052,.866,18)],.00038,.0037)
        for a,b in ((.026,.225),(.331,.596),(.715,.976)):
            def panel(u,v):
                k=lerp(a,b,u)
                f=(v-.5)*(.737+.115*sin(pi*u))
                return digit(k,f+.5,.00041+.00032*sin(pi*v))
            grid('Finger reinforcement',parent,suede if j in (0,3) or a>.6 else velvet,
                 5,6,panel)
        for t in (.277,.657):
            tube('Finger tuck',parent,velvet,
                 [digit(t+.018*sin(v*pi),v,.00021) for v in samples(.177,.823,7)],.00043,4)
        if j in (0,3):
            for t in (.121,.43,.819):
                running_stitch('Finger bar tack',parent,flame,
                    [digit(t+.024*v,v,.00096) for v in samples(.2,.8,8)],.00045,.0035)
    # Reinforce the exposed thumb with an inset suede panel. Follow the
    # gradual turn of the digit from the web over to the inside of the rim.
    angles=[]
    for row in thumb:
        u,v=normals[row]
        out=Vector((-.33,.59,.82))
        a=math.atan2(out.dot(v),out.dot(u))
        if angles:
            a=angles[-1]+math.remainder(a-angles[-1],2*pi)
        angles.append(a)
    def shield(u,v,h):
        f=.33+u*7.87
        k=int(f)
        a=lerp(angles[k],angles[k+1],f-k)
        a+=v*(.496+.643*max(0,sin(pi*u))**.605)
        p=thumb_point(thumb[k],a).lerp(thumb_point(thumb[k+1],a),f-k)
        return surface(p,h)
    grid('Thumb reinforcement',parent,suede,24,10,
         lambda u,v:shield(u,2*v-1,.00044+.00019*sin(pi*v)))
    for sign in SIDES:
        tube('Thumb piping',parent,trim,
             [shield(t,sign,.00043) for t in samples(0.,1.,24)],.00089,5,caps=True)
        running_stitch('Thumb stitch',parent,cord if sign<0 else flame,
             [shield(t,.848*sign,.00087) for t in samples(.026,.967,30)],.00049,.0033)
    # Narrow pads follow the distal joint and a three-stroke alpine mark
    # follows the web instead of floating over the flexion line.
    for d in (.666,.738,.81,.882):
        grid('Thumb grip',parent,lining,2,7,
             lambda u,v:shield(d+.029*u+.047*(v-.5)**2,(2*v-1)*.641,.00099))
    for i in range(3):
        grid('Thumb flash',parent,piping if i!=0 else red,3,8,
             lambda u,v:shield(.177+.096*i+.055*u+.107*v,(v-.5)*(1.238-.15*i),.00102))
    for t in (.538,.576):
        tube('Thumb flexion seam',parent,trim,
             [shield(t+.028*v,v,.00083) for v in samples(-.713,.713,11)],.00049,5)

    # Flat-felled seam from the base of the index over the thenar muscle
    # to the elastic. The curved needle path is visible from the driver's
    # seat, where the reinforcement on the back of the hand disappears.
    def saddle(t,w,h):
        x=.025+.0013*cos(t*pi*2)-.0064*sin(pi*t)+w
        z=lerp(.001,.067,t)
        p=tree.ray_cast(Vector((s*x,-z,.094)),Vector((0,0,-1)))[0]
        if p is None:
            return surface(Vector((s*x,.043,z)),h)
        return Vector((p.x,p.z+h,-p.y))
    grid('Index gusset',parent,velvet,4,21,lambda u,v:
         saddle(v,(u-.5)*(.0035+.004*sin(pi*v)),.00041))
    tube('Index piping',parent,leather,[saddle(t,-.00115,.00073)
         for t in samples(0.,1.,23)],.00074,5,caps=True)
    running_stitch('Index overlock',parent,flame,
                   [saddle(t,.00095,.0011) for t in samples(.027,.974,23)],.00046,.00346)
    for t in (.51,.58,.66):
        tube('Web fold',parent,velvet,[saddle(t+.046*u,.0033+.006*u,.00016)
             for u in samples(0.,1.,5)],lambda u:.00055*(.27+.73*sin(pi*u)),4)

    # The suede palm is two separate pads to allow the cup of the hand
    # to crease and the thumb to oppose. Project from the inside of the rim.
    def heel(u,v,h):
        row=lerp(2.44,5.82,u)+.163*v
        k=int(row)
        p=palm(k,v,-1).lerp(palm(k+1,v,-1),row-k)
        q=tree.ray_cast(Vector((-s*.071,-p.z,p.y)),Vector((s,0,0)))[0]
        if not q:
            return surface(p,h)
        return Vector((q.x-s*h,p.y,p.z))
    for side in SIDES:
        def pad(u,v,h):
            t=side*(.147+.599*v+.053*sin(pi*u)*v)-.085*u
            return heel(.042+.914*u-.029*sin(pi*v),t,h)
        grid('Palm bolster',parent,suede,12,7,lambda u,v:pad(u,v,.00062))
        for v in (0.,1.):
            tube('Palm welt',parent,velvet,[pad(u,v,.00054)
                 for u in samples(0,1,15)],.00082,5)
        running_stitch('Palm stitch',parent,cord,[pad(u,.083,.00111)
                       for u in samples(.046,.934,16)],.00046,.00383)
        for t in (.24,.37,.50,.63):
            grid('Palm grip',parent,lining,2,5,lambda u,v:
                pad(t+.045*u+.092*v,.226+.56*v,.00118))
    def dorsal(row,t,h):
        i=int(row)
        p=palm(i,t,1).lerp(palm(i+1,t,1),row-i)
        # Project along the dorsal normal. A nearest-vertex fit folds very
        # narrow stripes to a common edge alongside the knuckles.
        point=tree.ray_cast(Vector((s*.073,-p.z,p.y)),Vector((-s,0,0)))[0]
        if point is None:
            raise ValueError(f'Stripe extends past the palm at {row=}, {t=}')
        return Vector((point.x+s*h,p.y,p.z))
    def knuckle(u,v,h):
        row=lerp(1.85,7.28,u)-.22*v*v
        t=v*(.598+.194*fade(.08,.72,u))
        return dorsal(row,t,h)
    grid('Knuckle insert',parent,trim,18,16,
         lambda u,v:knuckle(u,2*v-1,.00056))
    for side in SIDES:
        tube('Knuckle binding',parent,lining,[knuckle(t,side,.00056)
             for t in samples(0.,1.,22)],.00105,5,caps=True)
        running_stitch('Edge thread',parent,cord,[knuckle(t,side*.926,.00117)
                       for t in samples(.037,.963,22)],.00045)
    for row in (.763,.841,.919):
        grid('Knuckle rib',parent,suede,3,18,
             lambda u,v:knuckle(row+.042*u-.023*(2*v-1)**2,(2*v-1)*.87,
                                 .00113+.00088*sin(pi*u)))
    for j in range(3):
        grid('Insignia',parent,piping if j else red,6,3,lambda u,v:
             knuckle(.242+u*(.324+.042*j),-.645+j*.356+.21*v+.28*u,.00139))
    # The gauntlet sits over the sleeve. Its rolled edge hides the join
    # even when the arm approaches the grip from the side.
    def cuff(a,row):
        z,rx,ry=row
        return point(.026+rx*smooth(cos(a),.87),-.012+ry*smooth(sin(a),.86),z+.003*cos(a))
    band('Glove cuff',parent,trim,[(.084,.012,.017),(.088,.025,.031),
         (.086,.030,.036),(.083,.031,.038),(.079,.032,.039),
         (.075,.032,.039),(.072,.031,.038),(.068,.029,.036),(.065,.022,.031)],
         cuff,24,s>0)
    for z,m,w in [(.072,velvet,.0018),(.079,suede,.0031)]:
        band('Cuff tape',parent,m,[(z+w,.0326,.0395),(z,.0326,.0395)],cuff,24,s>0)
    running_stitch('Cuff stitching',parent,cord,[cuff(a,(.0748,.0328,.0399))
                   for a in samples(-1.17,3.44,38)],.00049,.0039)
