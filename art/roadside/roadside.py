"""Kirimine Pass infrastructure, metre scale. Run plates.py before this build.

The Blender file keeps individually named parts. The GLB batches rigid surfaces
sharing a finish under each parent. Web positions are relative to the parent
origins, so the editable line-up does not constrain road stationing.
"""
from pathlib import Path
from math import cos, sin, pi, sqrt, tan, atan2
import sys
import bpy
from mathutils import Vector

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
sys.path.insert(0,str(HERE.parent))
from layout import BOXES
from netting import post
from meshkit import (bar, tube, block, ring, hull, oval, mesh, grid,
                     material, joint, color, lerp, clamp, xyz)

ROOT=HERE.parents[1]
QA=ROOT/'.qa'/'roadside'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.view_settings.view_transform='AgX'
scene.render.engine='CYCLES'
scene.frame_start=scene.frame_end=1

# Baked finishes retain their base colours in glTF. Tarnish, aggregate and
# retroreflection respond to weather, headlights and the sky in the game shader.
steel=material("Zinc","969891",.45,.61)
bright=material("Fittings","b9bbb5",.33,.76)
alloy=material("Cast","727d7e",.49,.48)
patina=material("Oxide","76543a",.75,.29)
button=material("Pins","454745",.49,.59)
rubber=material("Insulation","282829",.68,.02)
ceramic=material("Ceramic","e1e6df",.27,.08,.42)
stone=material("Concrete","8f8b82",.82)
chalk=material("Paint","d6d6cc",.48,.24,.32)
orange=material("Orange","e95512",.32,.17,.58)
red=material("Catseye","c1250d",.28,.3,.36)
mirror=material("Convex","c7d5da",.088,.93,.88)
bulb=material("Sodium","ffdeb1",.24,.12,.4,("ffdba1",1.2))
face=material("Graphic","f6f7f1",.47,.11,.12)

im=bpy.data.images.load(str(QA/'plates.jpg'))
im.name='Kirimine_film'
im.pack()
tree=face.node_tree
texture=tree.nodes.new("ShaderNodeTexImage")
texture.image=im
tree.links.new(texture.outputs['Color'],tree.nodes["Principled BSDF"].inputs['Base Color'])


def fixture(name,x,z=0):
    ob=joint(name,None,(x,0,z))
    ob['bas_role']='roadside_assembly'
    return ob


def atlas(key,u,v):
    """Coordinates relative to the printed face, lower left through upper right."""
    left,top,w,h=BOXES[key]
    return ((left+.5+u*(w-1))/2048,1.-(top+.5+(1.-v)*(h-1))/1536)


def skin(name,group,key,outline,depth,x=0,y=0,flip=False):
    umin,vmin=min(a[0] for a in outline),min(a[1] for a in outline)
    width=max(a[0] for a in outline)-umin
    height=max(a[1] for a in outline)-vmin
    uv=[atlas(key,1.-(px-umin)/width if flip else (px-umin)/width,(py-vmin)/height) for px,py in outline]
    points=[(x+px,y+py,depth) for px,py in outline]
    return mesh(name,group,face,points,[tuple(range(len(points)))],False,uv)


def roundcorners(coords,t=0.09,steps=4):
    out=[]
    for i,b in enumerate(coords):
        a=coords[i-1]
        c=coords[(i+1)%len(coords)]
        for j in range(steps+1):
            u=j/steps
            k=(1.-u)**2*t
            l=u**2*t
            out.append(tuple((1-k-l)*b[d]+k*a[d]+l*c[d] for d in (0,1)))
    return out


def rounded_rect(w,h,r):
    k=[]
    for i in range(4):
        a=i*pi/2
        x=(w*.5-r)*(1 if i in (0,3) else -1)
        y=(h*.5-r)*(1 if i<2 else -1)
        for j in range(5):
            k.append((x+r*cos(a+j*pi/8), y+r*sin(a+j*pi/8)))
    return k


def backing(name,g,outline,x,y,z,depth=.026):
    # Rolled perimeter, continuous weatherproof rear and shallow metal rim.
    hull(name,g,alloy,[(x+a,y+b,z-depth) for a,b in outline],
         [(x+a,y+b,z) for a,b in outline])
    outside=[(x+a,y+b,z+.0003) for a,b in outline]
    tube("Aluminium return",g,bright,outside,.0042,4,True)


def rivet(g,x,y,z,r=.009,s=1):
    bar('Fastener',g,button,(x,y,z-s*.001),(x,y,z+s*.005),r,6)
    bar('Zinc head',g,bright,(x,y,z+s*.004),(x,y,z+s*.009),r*.73,6)


def column(g,y,h,r,mat=chalk,x=0,z=0,n=14,top=None):
    return bar('Column',g,mat,(x,y,z),(x,h,z),r,n,top)


def band(g,y,r,d,mat=steel,x=0,z=0,n=14):
    return bar('Band',g,mat,(x,y-d/2,z),(x,y+d/2,z),r,n)


def footprint(g,r=.04,heavy=False):
    cap=.14 if heavy else .076
    width=r+( .115 if heavy else .047 )
    column(g,-.196,cap,width,stone,n=10,top=width-.009)
    band(g,cap+.003,r+.013,.022,patina,n=10)
    if heavy:
        for n in range(4):
            a=pi/4+n*pi/2
            column(g,cap,cap+.032,.013,button,x=(r+.032)*cos(a),z=(r+.032)*sin(a),n=6)


def mast(g,top=2.26):
    footprint(g)
    column(g,-.08,top,.040)
    band(g,top,.043,.021,steel)
    band(g,.363,.042,.026,steel)


def struts(g,y,w,dy=.146,z=.104):
    for s in (-1,1):
        level=y+s*dy
        band(g,level,.046,.044)
        block("Back rib",g,steel,(0,level,z-.048),(w,.049,.045))
        block("Clasp",g,alloy,(0,level,.002),(.128,.061,.094),.008,steps=1)
        for t in (-1,1):
            rivet(g,t*.053,level,-.042,.010,-1)
            rivet(g,t*.421*w,level,z-.07,.011,-1)


def traffic_sign(name,x,stamp,flip=False):
    g=fixture(name,x)
    y=2.177
    if stamp in ("double","bend","pin"):
        # A 780 mm square, hung on the diagonal.
        loop=roundcorners([(.552,0),(0,.552),(-.552,0),(0,-.552)],.075)
        struts(g,y,.669)
    elif stamp=="limit":
        loop=[(.371*cos(i*pi/24),.371*sin(i*pi/24)) for i in range(48)]
        struts(g,y,.563)
    else:
        loop=roundcorners([(.431*cos(i*pi/3),.431*sin(i*pi/3)) for i in range(6)],.073)
        struts(g,y,.619)
    mast(g,y+.228)
    backing("Enamel tray",g,loop,0,y,.103)
    skin("Safety graphic",g,stamp,loop,.105,0,y,flip)
    return g


def chevron(name,x,flip):
    g=fixture(name,x)
    y=1.46
    loop=rounded_rect(.54,.79,.027)
    mast(g,y+.299)
    struts(g,y,.452,.202)
    backing("Marker",g,loop,0,y,.103)
    skin("Kickback",g,'chevron',loop,.105,0,y,flip)
    for s in (-1,1):
        rivet(g,-.219 if flip else .219,y+s*.304,.105)
    return g


def curved_piece(g,p,mat,fn,start,end,steps=25,radius=.005):
    return tube(p,g,mat,[fn(lerp(start,end,i/steps)) for i in range(steps+1)],radius,5)


def mirror_post():
    g=fixture('Mirror',-1.58)
    footprint(g,.054)
    column(g,-.088,3.005,.052,orange,n=16)
    for y in [.53,1.172,1.719,2.64,2.878]:
        band(g,y,.055,.023,steel)
        if y>2.6:
            block("Tilt bracket",g,steel,(0,y,.084),(.096,.047,.163),.009,steps=2)
            block("Swivel socket",g,button,(0,y,.178),(.109,.078,.06),.006,steps=1)
            bar("Hinge axle",g,bright,(-.073,y,.171),(.073,y,.171),.015,8)
            block("Adjustment lock",g,patina,(0,y,-.059),(.047,.033,.044))
    band(g,3.006,.054,.025,orange)
    # The warning strip clips independently around the mast.
    loop=rounded_rect(.176,.602,.009)
    backing("Caution plate",g,loop,0,1.45,.079,.019)
    skin("Attention",g,'caution',loop,.0805,0,1.45)
    for y in [1.178,1.722]:
        rivet(g,.067,y,.0805,.006)
    # The polished spherical cap bulges toward the driver; a sloped attachment
    # swivels it down 7 degrees so its centre sees the opposite lane.
    cy=2.811
    pitch=.123
    def pt(x,y,z):
        return (x,cy+y*cos(pitch)-z*sin(pitch),.314+y*sin(pitch)+z*cos(pitch))
    def revolve(name,mat,points,n=48):
        verts=[]
        faces=[]
        last=None
        for rad,z in points:
            start=len(verts)
            if rad==0:
                verts.append(pt(0,0,z))
            else:
                verts.extend(pt(rad*cos(i*pi*2/n),rad*sin(i*pi*2/n),z) for i in range(n))
            if last is not None:
                for i in range(n):
                    j=(i+1)%n
                    if prev_r==0: faces.append((last,start+i,start+j))
                    elif rad==0: faces.append((last+i,start,last+j))
                    else: faces.append((last+i,start+i,start+j,last+j))
            last=start
            prev_r=rad
        return mesh(name,g,mat,verts,faces)
    lens=.416
    R=1.005
    revolve('Solar dome',mirror,[(r:=lens*i/12,sqrt(R**2-r**2)-sqrt(R**2-lens**2)) for i in range(13)],64)
    revolve('Elastomer seal',rubber,[(.413,.002),(.416,.007),(.422,.009),(.426,.004)])
    revolve('Orange rim',orange,[(.421,.008),(.427,.015),(.439,.014),(.448,.003),(.448,-.031),(.437,-.059)])
    revolve("Convex shell",orange,[(.44,-.052),(.412,-.068),(.296,-.105),(.173,-.132),(.125,-.139),(0,-.139)])
    # Visor with turned-up leading lip, side rivets and bright edge.
    def hood(v,t):
        a=lerp(.155,pi-.155,v)
        r=.441+.022*t
        return pt(r*cos(a),r*sin(a),-.036+t*(.082+.115*sin(a)))
    grid('Rain visor',g,orange,36,2,hood)
    for t in (0,1):
        curved_piece(g,'Visor crimp',orange,lambda v:hood(v,t),0,1,36,.008)
    for x in (-.432,.432):
        bar("Visor bolt",g,bright,pt(x,.094,-.009),pt(x,.094,.018),.012,8)
    for a in (pi/5,2*pi/5,3*pi/5,4*pi/5,5*pi/4,7*pi/4):
        bar('Case screw',g,button,pt(.433*cos(a),.433*sin(a),.012),pt(.433*cos(a),.433*sin(a),.019),.007,6)
    return g


def overhead(name,x,stamp):
    g=fixture(name,x)
    # Offset cantilever clears the traffic lane while keeping the upright set
    # just outside the crash barrier. Stays deliberately visible from behind.
    footprint(g,.122,True)
    column(g,-.114,7.49,.121,steel,n=18,top=.105)
    band(g,7.476,.112,.042,bright)
    for h in [.23,.31,.65,1.64,4.923,5.844,6.693,7.194]:
        band(g,h,.132 if h<2 else .126,.035,alloy)
    for y in (5.86,7.18):
        bar('Cantilever',g,steel,(.158,y,0),(-4.828,y,0),.067,14)
        block("Clamp",g,alloy,(0,y,.006),(.273,.182,.278),.016,steps=2)
        bar("Keeper",g,bright,(.085,y,.125),(.085,y,.164),.019,6)
        for u in (-4.805,-.725,-3.054,-1.845):
            bar("Truss clamp",g,alloy,(u-.054,y,0),(u+.054,y,0),.079,10)
    bar("Knee brace",g,steel,(0,4.947,0),(-1.85,5.86,0),.057)
    for i in range(4):
        x0=-.17-i*1.137
        a,b=(7.184,5.862) if i%2 else (5.862,7.184)
        bar("Truss diagonal",g,alloy,(x0,a,-.029),(x0-1.137,b,-.029),.038,8)
    for dx in (-4.548,-2.896,-1.242):
        block("Runner",g,alloy,(dx,6.524,.096),(.077,1.731,.079),.005,steps=1)
        for y in (5.86,7.18):
            block("Mount",g,steel,(dx,y,.006),(.122,.139,.147))
            rivet(g,dx,y,-.071,.026,-1)
    for y in (5.715,6.136,6.806,7.325):
        block("Guide rail",g,steel,(-2.897,y,.163),(3.945,.063,.061))
    loop=rounded_rect(4.044,1.86,.101)
    backing("Destination board",g,loop,-2.895,6.522,.25,.056)
    skin("Direction",g,stamp,loop,.253,-2.895,6.522)
    for dx in (-4.858,-.93):
        for dy in (5.947,7.102):
            rivet(g,dx,dy,.253,.009)
    return g

def hazard_wrap(g,r,base,top):
    # Printed sleeve clipped to the tapered mast, not a floating rectangle.
    n=22
    verts=[]; faces=[]; uv=[]
    for i in range(n+1):
        a=2*pi*i/n-pi
        for j,y in enumerate((base,top)):
            verts.append((r*sin(a),y,r*cos(a)))
            uv.append(atlas('bands',i/n,j))
        if i:
            k=2*i
            faces.append((k-2,k,k+1,k-1))
    mesh('Anti-strike sleeve',g,face,verts,faces,True,uv)
    for y in (base,top):band(g,y,r+.003,.031,alloy)


def pot(g,x,y,z=0,small=False):
    r=.045 if small else .072
    h=.173 if small else .247
    column(g,y-h,y+.028,r*.34,button,x,z,8)
    # Porcelain stack with undercuts and a steel neck to seat the wire.
    profile=[(.87,.345),(.86,.459),(.44,.494),(.42,.566),(.99,.604),
             (.99,.668),(.68,.779),(.64,.926),(.41,.952),(.49,.982)]
    verts=[]; sides=[]
    n=10
    for j,(rad,dh) in enumerate(profile):
        for i in range(n):
            a=pi*2*i/n
            verts.append((x+r*rad*cos(a),y-h+h*dh,z-r*rad*sin(a)))
            if j:
                low=n*(j-1)
                a,b=low+i,low+(i+1)%n
                sides.append((a,b,b+n,a+n))
    mesh('Porcelain skirt',g,ceramic,verts,sides)
    bar('Cable saddle',g,rubber,(x,y,z-.074),(x,y,z+.074),r*.365,8)


def fx_cable(g,points,r=.012):
    # Cubic arc from terminal to terminal with insulated elbows.
    controls=list(map(Vector,points))
    def spline(t):
        pp=controls
        while len(pp)>1:
            pp=[a.lerp(b,t) for a,b in zip(pp[:-1],pp[1:])]
        return pp[0]
    tube('Drop wire',g,rubber,[spline(i/11) for i in range(12)],r,5)


def transformer(g):
    x=-.465
    z=.016
    column(g,7.715,8.604,.291,alloy,x,z,22,.306)
    for y,r,h,m in [(7.713,.299,.044,steel),(7.787,.294,.014,button),
                    (8.518,.313,.024,button),(8.567,.317,.056,steel),
                    (8.61,.335,.055,alloy),(8.645,.309,.025,bright)]:
        band(g,y,r,h,m,x,z,22)
    for s in (-1,1):
        block("Transformer shoe",g,steel,(-.368,7.647,s*.159),(.815,.104,.082),.012,steps=1)
        bar("Load brace",g,alloy,(0,7.16,s*.113),(-.659,7.656,s*.159),.031,8)
        bar("Terminal",g,ceramic,(x+s*.16,8.644,z),(x+s*.16,8.847,z),.038,10)
        for y in (8.701,8.792):band(g,y,.062,.032,ceramic,x+s*.16,z,10)
        fx_cable(g,[(x+s*.16,8.851,z),(x+s*.25,9.243,.09),(s*.565,9.44,.159),(s*1.06,10.682,0)],.012)
    block('Reference plate',g,button,(x,8.098,.313),(.204,.211,.018),.005,steps=1)
    skin('Utility plaque',g,'tab',rounded_rect(.142,.207,.006),.325,x,8.099)
    for a in (-1.43,-1.04,-.68,-.36,.36,.68,1.04,1.43):
        bar("Can rib",g,steel,(x+.291*sin(a),7.802,z+.291*cos(a)),
            (x+.304*sin(a),8.48,z+.304*cos(a)),.012,6)
    # Loop outside the near load brace and land in the left hand clamp.
    # Taking this lead across the shaft fouls the messenger on angled spans.
    fx_cable(g,[(-.736,8.17,0),(-1.024,7.937,.03),(-.832,7.137,.581),
                (-.486,7.76,.416),(-.22,7.439,0)])
    for i in (0,1):
        x2=.292+.101*i
        bar("Cutout",g,ceramic,(x2,8.476,.026),(x2+.126,8.893,.036),.027,8)
        fx_cable(g,[(x2,8.486,.025),(x2+.05,8.026,.325),(-.24,7.939,.518),(-.593,8.697,.24),(-.54,8.626,.182)],.011)


def tower(name,x,tx=False):
    g=fixture(name,x)
    footprint(g,.164,True)
    column(g,-.197,10.96,.167,stone,n=18,top=.094)
    hazard_wrap(g,.166,.46,1.464)
    band(g,10.964,.095,.039,button)
    for y in (1.773,2.18,4.471,6.104,7.208,7.624,8.541,9.925,10.474):
        r=.172-y*.0064
        band(g,y,r,.049,alloy)
        block("Steel cleat",g,button,(0,y,r),(.075,.039,.04))
    block('Mast plaque',g,alloy,(0,1.957,.157),(.145,.262,.024),.009,steps=1)
    skin('District plaque',g,'tab',rounded_rect(.13,.242,.01),.172,0,1.959)
    for j in range(13):
        y=3.22+j*.463
        s=1 if j%2 else -1
        bar('Access pin',g,alloy,(s*.081,y,.04),(s*.279,y,.04),.019,6)
        bar('Stopper',g,button,(s*.242,y,.04),(s*.272,y,.04),.033,8)
    for y,s in ((10.435,1.182),(8.749,.754)):
        block("Crossarm",g,steel,(0,y,0),(2*s,.083,.094),.005,steps=1)
        block("Crossarm spine",g,alloy,(0,y-.035,-.049),(2*s,.088,.014))
        for sign in (-1,1):
            bar("Arm stay",g,alloy,(0,y-.587,.015),(sign*s*.76,y-.032,.017),.021,7)
            rivet(g,sign*s*.769,y-.013,.047,.021)
    for x,y in [(-1.06,10.682),(0,11.183),(1.06,10.682),(-.64,8.922),(.64,8.922)]:
        pot(g,x,y,small=y<10)
    for s in (-1,1):
        bar("Messenger mount",g,alloy,(.099*s,7.439,.02),(.254*s,7.439,.02),.025,8)
        for y in [7.206,7.439]:
            bar("Clamp",g,rubber,(s*.22,y,-.108),(s*.22,y,.108),.054,9)
        bar("Support strap",g,steel,(.22*s,7.439,.02),(.22*s,7.206,.02),.017,6)
    # Cable take-up loop, riser and terminal.
    ring("Service loop",g,rubber,(.238,6.882,.024),.286,.017,axis=0,n=20,steps=5)
    bar("Riser",g,rubber,(.145,1.309,.053),(.128,6.329,.062),.022,8)
    fx_cable(g,[(.129,6.331,.062),(.177,6.911,.194),(.222,6.935,.185),(.22,7.207,.023)],.019)
    if tx:transformer(g)
    return g


def lantern():
    g=fixture('Lantern',-3.705)
    footprint(g,.094,True)
    column(g,-.098,5.467,.089,steel,n=14,top=.05)
    for y,r in [( .211,.099),(.579,.092),(1.114,.09),(5.44,.056)]:
        band(g,y,r,.042,alloy)
    block('Access port',g,alloy,(0,.828,.083),(.094,.368,.026),.011,steps=2)
    for y in (.697,.966):rivet(g,0,y,.094)
    points=[(-.865+.865*cos(i*pi/24),5.431+.865*sin(i*pi/24),0) for i in range(13)]
    points.extend([(-1.208,6.315,0),(-1.93,6.362,0)])
    tube('Swan neck',g,steel,points,lambda u:.050-.018*u,12)
    for x in (-1.693,-1.77):
        bar("Split clamp",g,alloy,(x,6.353,0),(x+.033,6.35,0),.054,10)
    # Flattened asymmetric canopy over a ribbed prismatic bowl.
    def housing(name,m,rx,ry,rz,y):
        oval(name,g,m,(-2.128,y,0),(rx,ry,rz),24,(0,0,-.053))
    housing("Enamel reflector",alloy,.449,.132,.192,6.346)
    housing("Galvanised lip",bright,.435,.06,.193,6.302)
    housing("Lamp seal",rubber,.402,.05,.169,6.277)
    housing("Prismatic bowl",bulb,.363,.098,.15,6.266)
    for j in (-2,-1,0,1,2):
        x=j*.099
        curve=[(-2.128+x,6.264-.1*sqrt(max(.0,1.-(x/.36)**2-((i-6)/6)**2))-.053*x,(i-6)*.025) for i in range(13)]
        tube('Lens rib',g,bright,curve,.0032,4)
    return g


def bake_groups():
    """Minimise glTF nodes but keep the named assembly origins and materials."""
    graph=bpy.context.evaluated_depsgraph_get()
    batches={}
    updates=[]
    for ob in scene.objects:
        if ob.type!='MESH':continue
        batches.setdefault((ob.parent,ob.data.materials[0]),[]).append(ob)
        if ob.modifiers:
            updates.append((ob,bpy.data.meshes.new_from_object(ob.evaluated_get(graph),depsgraph=graph)))
    for ob,data in updates:
        ob.modifiers.clear()
        ob.data=data
    bpy.context.view_layer.update()
    for (parent,mat),objects in batches.items():
        main=objects[0]
        if len(objects)>1:
            with bpy.context.temp_override(active_object=main,selected_editable_objects=objects,selected_objects=objects):
                bpy.ops.object.join()
        main.name=parent.name+'_'+mat.name


def build():
    overhead('Kirimine',-9.15,'Kirimine')
    overhead('Yamaba',11.99,'Yamaba')
    tower('Power',-7.24,True)
    tower('Line',4.592)
    lantern()
    mirror_post()
    traffic_sign('Bend',-.295,'bend')
    traffic_sign('Winding',1.097,'double')
    traffic_sign('Hairpin',2.486,'pin')
    traffic_sign('Speed',3.668,'limit')
    traffic_sign('Route',5.593,'route')
    chevron('Arrow',6.687,False)
    # A mounting plate has a shallower socket than a roadside mast. Align
    # the bottoms in the studio. The live anchor is the local plate origin.
    net=post(fixture('NetPost',-5.24),alloy,steel,bright,patina,button)
    net.location.z=-.1685
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'roadside.blend'),compress=True)
    bake_groups()
    bpy.ops.export_scene.gltf(filepath=str(ROOT/'public'/'models'/'roadside.glb'),
            export_format='GLB',export_yup=True,export_apply=True,
            export_animations=False,export_extras=False,export_texcoords=True,export_normals=True)


if __name__=='__main__':
    build()

