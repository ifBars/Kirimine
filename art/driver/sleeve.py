"""Articulated suit sleeves. Cuffs and piping carry the same weights as the cloth."""
from base import *

STATIONS = (0., .18, .33, .411, .475, .54, .606, .67, .795, .912, 1.)
A, B = .269, .238


def joint_name(s,k):
    return 'Bend_' + axis(s) + '_' + str(k)


def reach(s):
    shoulder=Vector((CENTER+s*.174,.848,.228))
    wrist=grip(s)+turn(s,.027,-.013,.076)
    line=(wrist-shoulder).normalized()
    length=(wrist-shoulder).length
    along=(length*length+A*A-B*B)/(2*length)
    pole=Vector((s*.31,-1.,-.115))
    pole=(pole-line*pole.dot(line)).normalized()
    elbow=shoulder+line*along+pole*sqrt(max(0.,A*A-along*along))
    return shoulder,elbow,wrist


def frame(points,t):
    shoulder,elbow,wrist=points
    a=shoulder.lerp(elbow,.66)
    b=wrist.lerp(elbow,.66)
    if t<.33:
        c=shoulder.lerp(elbow,t*2.)
        d=elbow-shoulder
    elif t>.67:
        c=elbow.lerp(wrist,t*2.-1.)
        d=wrist-elbow
    else:
        u=(t-.33)/.34
        left,right=a.lerp(elbow,u),elbow.lerp(b,u)
        c=left.lerp(right,u)
        d=right-left
    s=1 if shoulder.x>CENTER else -1
    z=(-d.normalized()).lerp(Vector((0,0,1)),.72*fade(.81,1.,t)).normalized()
    x=(Vector((1,0,0))-z*z.x).normalized()
    y=z.cross(x)
    twist=s*ANGLE*fade(.63,1.,t)
    x,y=x*cos(twist)+y*sin(twist),y*cos(twist)-x*sin(twist)
    return c,x,y,z


def build_armature():
    rig=bpy.data.armatures.new('SleeveRig')
    arm=object_of('SleeveRig',rig,root)
    bpy.context.view_layer.objects.active=arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for s in SIDES:
        rest=reach(s)
        for k,t in enumerate(STATIONS):
            c,x,y,z=frame(rest,t)
            bone=rig.edit_bones.new(joint_name(s,k))
            bone.head=xyz(c)
            bone.tail=xyz(c+.018*y)
            bone.align_roll(Vector(xyz(z)))
    bpy.ops.object.mode_set(mode='OBJECT')
    arm.select_set(False)
    return arm


def attach(obj,rig,s,coords):
    obj.parent=rig
    modifiers=obj.modifiers.new('Sleeve deformation','ARMATURE')
    modifiers.object=rig
    groups=[obj.vertex_groups.new(name=joint_name(s,k)) for k in range(len(STATIONS))]
    assert len(coords)==len(obj.data.vertices)
    for i,t in enumerate(coords):
        t=clamp(t)
        k=0
        while k+1<len(STATIONS)-1 and STATIONS[k+1]<t:
            k+=1
        u=(t-STATIONS[k])/(STATIONS[k+1]-STATIONS[k])
        if u<1.:
            groups[k].add([i],1.-u,'REPLACE')
        if u>0.:
            groups[k+1].add([i],u,'REPLACE')


def sleeves(study):
    arm=build_armature()
    # The sleeve bunches into the elbow and again at the open end of the
    # gauntlet. The wrist is smaller and has a flatter profile than the arm.
    dimensions=[(-.121,.006),(-.112,.029),(-.09,.045),(-.063,.059),(-.026,.068),
                (0.,.069),(.057,.068),(.136,.063),(.204,.061),(.255,.058),
                (.288,.061),(.319,.057),(.33,.056),(.367,.058),(.39,.055),
                (.412,.057),(.462,.052),(.50,.053),(.535,.055),(.559,.052),
                (.588,.055),(.636,.054),(.664,.055),(.682,.053),(.697,.049),
                (.707,.045),(.744,.044),(.81,.039),(.86,.036),(.921,.032),
                (.967,.028),(1.,.025)]
    width=profile(dimensions)
    for s in SIDES:
        rest=reach(s)
        rings=22
        def loc(q,t,h=0):
            c,x,y,z=frame(rest,t)
            r=width(t)+h
            a=q if s>0 else pi-q
            # Short, asymmetric darts in the inside bend. A shallow shadow
            # under each rolled crest matters more than many parallel rings.
            crease=fade(-.055,.198,t)*fade(.761,.682,t)
            inside=.5+.5*sin(a)
            r+=crease*(.00188*sin(4*a+t*39.)+.0011*sin(6*a+t*6.)+.0013*sin(3*a-53.*t))
            for centre,skew,phase,depth,spread in (
                (.29,.037,1.06,.003,.016),(.363,.021,-.6,.004,.012),
                (.419,.03,.72,.0058,.016),(.485,-.027,.46,.0048,.014),
                (.549,.013,.92,.0044,.013),(.608,-.026,.67,.0049,.012),
                (.647,.014,-.93,.0058,.012),(.681,.006,.72,.0048,.009)):
                d=(t-centre+skew*cos(a+phase+.08*s)+.003*cos(3*a+1.2))/spread
                if -3.<d<4.:
                    taper=(.43+.57*inside) if centre<.59 else (.78+.22*sin(4*a+centre*12.))
                    r+=depth*taper*(math.exp(-d*d)-.81*math.exp(-1.6*(d-1.07)**2))
            # Elastic and hook-and-loop material over the distal forearm.
            seam=fade(.684,.722,t)*fade(.998,.953,t)
            r+=seam*(.00092*sin(5*a+29*t)+.00062*sin(7*a-57*t))
            wrist=fade(.72,.998,t)
            return c+x*(r*cos(q)*(.965-.034*wrist))+y*(r*sin(q)*(1.152-.165*fade(.15,.4,t)+.151*wrist))

        def wrap(name,mat,params):
            ob=band(name+axis(s),root,mat,params,
                    lambda a,p:loc(a,*p),rings,True,params[0][0]<0,params[-1][0]==1.)
            attach(ob,arm,s,[t for t,_ in params for _ in range(rings)])
        rows=[t for t,_ in dimensions if t<.204]+samples(.204,.704,53)+[.718,.74,.826,.91,.966,1.]
        wrap('Sleeve_',dark,[(t,-.0018*fade(.706,.734,t)) for t in rows])
        if study:
            continue
        # The cuff and sleeve overlap under a folded facing. Its distal
        # section contracts into the glove so a wrist never shows through.
        cuff=[(.704,-.004),(.704,.0019),(.706,.0033),(.711,.0046),(.72,.0041),
              (.724,.002),(.733,.002),(.751,.0024),(.773,.0017),(.797,.0016),
              (.812,.0024),(.834,.0019),(.852,.0022),(.871,.0018),(.886,.0022),
              (.901,.0016),(.925,.0019),(.945,.0021),(.963,.0022),(.988,.0017),
              (.998,.001)]
        wrap('Cuff_',trim,cuff)
        wrap('TurnedEdge_',lining,[(.708,.0048),(.712,.0051),(.715,.0051)])
        wrap('DistalEdge_',suede,[(.943,.0027),(.947,.0034),(.954,.0034),(.958,.0028)])
        def point(a,t,h):
            return loc(a if s>0 else pi-a,t,h)
        def patch(name,mat,nu,nv,fn):
            coords=[]
            def at(u,v):
                q,t,h=fn(u,v)
                coords.append(t)
                return point(q,t,h)
            ob=grid(name+axis(s),root,mat,nu,nv,at,s>0)
            attach(ob,arm,s,coords)
        def stitch(name,mat,fn,count,width=.00052):
            # Each stitch follows the arm's weights, including seams that
            # sweep diagonally across the ulnar side of the gauntlet.
            vertices,faces,coords=[],[],[]
            for i in range(count):
                ends=[fn((i+x)/count) for x in (.109,.891)]
                (q0,t0,h0),(q1,t1,h1)=ends
                p=point(q0,t0,h0)
                q=point(q1,t1,h1)
                normal=(point(q0,t0,h0+.001)-p).normalized()
                side=(q-p).cross(normal).normalized()
                for v,t in ((p,t0),(q,t1)):
                    vertices.extend((v+normal*width,v+side*width,v-normal*width,v-side*width))
                    coords.extend([t]*4)
                for j in range(4):
                    a,b=i*8+j,i*8+(j+1)%4
                    faces.append((a,b,b+4,a+4))
            ob=mesh(name+axis(s),root,mat,vertices,faces)
            attach(ob,arm,s,coords)

        # A woven side panel and low-contrast coverstitch follow the elbow.
        panel_rows=[t for t in rows if .0<=t<=.704]
        for label,m,lo,hi,h in [('ArmPanel_',trim,-.539,.291,.0019),
                                ('OuterTape_',leather,.214,.312,.00265),
                                ('InnerTape_',piping,-.54,-.491,.0026)]:
            def arm_panel(u,v):
                t=panel_rows[round(v*(len(panel_rows)-1))]
                a=lerp(lo,hi,u)+.231*sin(t*4.)-.095
                return a,t,h
            patch(label,m,4 if m==trim else 1,len(panel_rows)-1,arm_panel)
        # Rolled gray piping and a tightening band sit over the gauntlet.
        # The end of the band is shaped and stitched, not a perfect cylinder.
        wrap('Binding_',suede,[(.746,.0027),(.751,.0033),(.77,.0031),(.776,.0028)])
        wrap('WristStripe_',red,[(.754,.00384),(.764,.00383),(.782,.00359)])
        wrap('WristPiping_',piping,[(.786,.00268),(.791,.00278)])
        stitch('RimStitch_',cord,lambda u:(u*2*pi,.718,.00525),62,.00055)
        stitch('StrapStitch_',velvet,lambda u:(u*2*pi,.777,.00404),58,.00053)
        def tab(u,v,h=.0042):
            t=.814+.101*v+.011*u+.005*sin(pi*u)
            a=lerp(-.46,2.883,u)-.112*fade(.72,1.,u)*(2*v-1)**4
            return a,t,h
        patch('TabBacking_',shadow,19,7,lambda u,v:tab(u,v,.0035))
        patch('WristTab_',suede,19,7,lambda u,v:tab(.991*u,.041+.918*v,.00456))
        for v in (.116,.884):
            stitch('TabStitch_',cord,lambda u:tab(.051+.898*u,v,.00535),29,.00044)
        stitch('TabBar_',cord,lambda u:tab(.948,.102+.797*u,.0054),9,.00046)
        # Repeated motif, also visible from the passenger window.
        for i in range(3):
            patch('WristInsignia_',red if i==2 else piping,4,3,
                  lambda u,v:tab(.403+.092*i+.053*u+.086*v,.228+(.548-.048*i)*v,.0057))
        patch('TabGrip_',trim,3,7,lambda u,v:tab(.825+.071*u,.164+.672*v,.00543))
        for i in range(3):
            patch('TuckGrip_',lining,3,2,lambda u,v:
                  tab(.829+.063*u,.26+.189*i+.055*v,.00607))
