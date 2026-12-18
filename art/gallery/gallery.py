"""Author the Kirimine gallery in an unrolled road frame. Dimensions in metres.

+X points to the hillside. Travel runs from Z=0 to Z=-48. Runtime follows
the road profile directly, including the slight crossfall. Use -- --quick
for a preview in .qa rather than writing the deliverables.
"""
from pathlib import Path
import sys
from math import sin,cos,tau,sqrt
from random import Random
from collections import defaultdict
from functools import lru_cache
import bpy
from mathutils import Vector
import bmesh

sys.dont_write_bytecode=True
BASE=Path(__file__).resolve().parent
QA=BASE/'.qa'
ROOT=BASE.parents[1]
QUICK='--quick' in sys.argv
R=Random(13338)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0

# Restrict the asset to five opaque surface batches.
def material(name,rough,metal=0,image=None,glowing=False):
    mat=bpy.data.materials.new('Gallery '+name)
    mat.use_backface_culling=False
    tree=mat.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=rough
    bsdf.inputs['Metallic'].default_value=metal
    col=tree.nodes.new('ShaderNodeVertexColor')
    col.layer_name='Weather'
    col.location=(-580,-150)
    pigment=col.outputs['Color']
    if image:
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(QA/(image+'.jpg')))
        tex.image.pack()
        tex.location=(-691,330)
        multiply=tree.nodes.new('ShaderNodeMixRGB')
        multiply.blend_type='MULTIPLY'
        multiply.inputs[0].default_value=1
        multiply.location=(-285,115)
        tree.links.new(tex.outputs['Color'],multiply.inputs[1])
        tree.links.new(pigment,multiply.inputs[2])
        pigment=multiply.outputs[0]
    tree.links.new(pigment,bsdf.inputs['Base Color'])
    if glowing:
        bsdf.inputs['Emission Color'].default_value=(1.,.373,.045,1.)
        bsdf.inputs['Emission Strength'].default_value=4.2
    return mat


stone=material('Formwork',.89,image='forms')
metal=material('Hardware',.54,.51)
plant=material('Growth',.81)
sign=material('Identification',.39,.06,'plaques')
lamp=material('Sodium',.24,glowing=True)

@lru_cache(None)
def rgb(hex):
    return tuple(((int(hex[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))

def limit(x):return min(1.,max(0.,x))
def lab(x,y,z):return (x,-z,y)

class Part:
    def __init__(self):
        self.xyz=[]
        self.faces=[]
        self.uv=[]
        self.pigment=[]
        self.smooth=[]

    def append(self,data):
        start=len(self.xyz)
        self.xyz.extend(data.xyz)
        self.faces.extend(tuple(start+i for i in f) for f in data.faces)
        self.uv.extend(data.uv)
        self.pigment.extend(data.pigment)
        self.smooth.extend(data.smooth)

    def create(self,parent,surface,name):
        data=bpy.data.meshes.new(name)
        data.from_pydata(self.xyz,[],self.faces)
        data.materials.append(surface)
        data.polygons.foreach_set('use_smooth',self.smooth)
        uv=data.uv_layers.new(name='Forming')
        uv.data.foreach_set('uv',self.uv)
        colors=data.color_attributes.new(name='Weather',type='FLOAT_COLOR',domain='CORNER')
        colors.data.foreach_set('color',self.pigment)
        data.color_attributes.active_color=colors
        data.update()
        ob=bpy.data.objects.new(name,data)
        ob.parent=parent
        bpy.context.scene.collection.objects.link(ob)


pieces=defaultdict(Part)
section='Approach'

def mesh(mat,colour,verts,faces,uv=None,smooth=False,tone=None,scale=1.):
    """Project the board grain along the face. Occlusion remains gentle
    at exposed edges and darkens the wet foot of each concrete pour."""
    part=pieces[(section,mat)]
    index=len(part.xyz)
    points=list(map(Vector,verts))
    part.xyz.extend(lab(*p) for p in points)
    u0,v0=R.random(),R.random()
    base=rgb(colour)
    for j,f in enumerate(faces):
        part.faces.append(tuple(index+i for i in f))
        part.smooth.append(smooth if isinstance(smooth,bool) else smooth[j])
        a,b,c=(points[n] for n in f[:3])
        normal=(b-a).cross(c-a).normalized()
        side=abs(normal.x)>.84
        flat=abs(normal.y)>.79
        for i in f:
            x,y,z=points[i]
            part.uv.extend(uv[i] if uv else
                  ((z if side else x)*.25+u0,(z if flat else y)*.25+v0))
            k=scale*(tone[i] if tone else 1.)
            if mat in (stone,metal):
                # Water line, shadow just above the footing and interior grime.
                k*=.58+.42*limit((y+.05)*1.76)
                if mat==stone:
                    if y>5.07 and normal.y<-.8:k*=.75
                    k*=.91+.09*limit(abs(x)*.21)
                if normal.x<-.89 and x>4.6:k*=.83
            part.pigment.extend([min(1.,v*k) for v in base]+[1.])


@lru_cache(None)
def block(w,h,l,edge):
    data=bmesh.new()
    v=bmesh.ops.create_cube(data,size=1.)['verts']
    for p in v:
        p.co.x*=w
        p.co.y*=h
        p.co.z*=l
    if edge:
        bmesh.ops.bevel(data,geom=list(data.edges),offset=min(.4*min(w,h,l),edge),segments=1,affect='EDGES')
    data.normal_update()
    data.verts.index_update()
    verts=[tuple(v.co) for v in data.verts]
    faces=[tuple(v.index for v in face.verts) for face in data.faces]
    data.free()
    return verts,faces


def box(mat,color,x,y,z,w,h,l,r=0.,scale=1.,warp=None):
    verts,faces=block(w,h,l,r)
    coords=[(x+u,y+v,z+t) for u,v,t in verts]
    if warp:coords=[warp(*p) for p in coords]
    mesh(mat,color,coords,faces,scale=scale)


def pipe(color,path,r=.046,sides=8,caps=True):
    path=list(map(Vector,path))
    vertices=[]
    faces=[]
    smooth=[]
    normal=None
    for i,base in enumerate(path):
        v=(path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
        normal=v.orthogonal().normalized() if normal is None else (normal-v*normal.dot(v)).normalized()
        tangent=v.cross(normal)
        for j in range(sides):
            a=j*tau/sides
            vertices.append(base+(normal*cos(a)+tangent*sin(a))*r)
            if i>0:
                p=(i-1)*sides+j
                q=(i-1)*sides+(j+1)%sides
                faces.append((p,q,q+sides,p+sides))
                smooth.append(True)
    if caps:
        faces.extend([tuple(reversed(range(sides))),tuple(range(len(vertices)-sides,len(vertices)))])
        smooth.extend([False,False])
    mesh(metal,color,vertices,faces,smooth=smooth)


def quad(mat,col,a,b,c,d,uv=None,scale=1.):
    mesh(mat,col,(a,b,c,d),[(0,1,2,3)],uv,scale=scale)


# Palettes are in sRGB. The concrete is multiplied by the authored pour map.
cast='c7c6bb'
face='d4d0c3'
edge='b5b3a8'
worn='969685'
damp='7a7968'
copper='946747'
brown='773e1f'
iron='413b34'
steel='7d8280'
dark='343535'
silver='b9b9ac'
moss='606337'
spacing=47.1/12

def support(i):return -.45-i*spacing

def lintel(z,i):
    """Haunched cross head with integral knee braces and bearing joints."""
    global section
    section='Portal' if i==0 or i==12 else 'Cross frames'
    depth=.785 if i in (0,12) else .565
    box(stone,face,0,5.641,z,11.85,.708,depth,.045,R.uniform(.88,1.08))
    for side in (-1,1):
        # Warp the exposed arris into a diagonal concrete haunch.
        def brace(x,y,k):
            p=limit((y-4.72)/.611)
            return (side*(5.414-(5.414-x)*(.47+.53*p)),y,k)
        box(stone,cast,4.565,5.114,z,1.745,.831,depth-.061,.036,warp=brace)
        box(stone,edge,5.248*side,4.738,z,.816,.17,depth-.03,.022)
    # A tar line at each precast seat and two rusted bearing plates.
    box(metal,dark,-5.274,4.676,z,.719,.069,.556)
    box(metal,iron,-5.274,4.699,z,.791,.032,.589)
    # The valley side stays open all the way through.
    section='Valley piers'
    box(stone,cast,-5.29,2.604,z,.739,4.123,.615,.043,R.uniform(.86,1.11),
        lambda x,y,t:(x-.135*(1.-y/4.68),y,t))
    box(stone,edge,-5.409,.456,z,1.212,.602,.865,.055)
    box(stone,worn,-5.408,.247,z,1.312,.236,.951,.035)
    # Dark expansion strips, salt stains at the base and a small bolt-down
    # reflector facing the driver on alternating pillars.
    for side in (-1,1):
        p=-5.22
        if i in (0,12):continue
        box(metal,iron,p,1.339,z+side*.311,.14,.272,.03,.006)
        box(metal,'efa035',p,1.348,z+side*.331,.106,.187,.015,.005)


def envelope():
    global section
    for i in range(13):
        lintel(support(i),i)
    for i in range(12):
        a=0 if i==0 else support(i)
        b=-48 if i==11 else support(i+1)
        z=(a+b)*.5
        length=a-b
        section='Retaining wall'
        # Insitu concrete lower kicker and toe, with the wet line extending
        # to the drain channel and slightly recessed shutter marks above.
        box(stone,worn,5.577,-.268,z,1.711,1.79,length-.004,.024)
        box(stone,cast,5.643,2.896,z,1.51,6.125,length-.017,.022,R.uniform(.82,1.07))
        box(stone,damp,4.817,.214,z,.193,.425,length-.03,.015)
        box(stone,edge,4.778,.587,z,.132,.132,length-.033,.017)
        box(stone,cast,5.522,5.785,z,1.816,.382,length-.012,.024)
        # Low profile wall drain on a dark concrete gutter. The valley beam
        # carries water past the foot of each pier.
        section='Drain channels'
        box(stone,damp,-5.509,-.602,z,1.502,1.795,length-.013,.025)
        box(stone,edge,-5.442,.281,z,1.42,.155,length-.018,.015)
        if i<11:
            box(metal,dark,-5.441,.279,b,1.397,.112,.057)
            box(metal,iron,4.924,2.849,b,.092,4.737,.034)
        for x in [4.713,-4.752]:
            box(metal,'221e1a',x,.132,z,.017,.114,.528)
            for k in range(7):
                box(metal,steel,x,.132,z+(k-3)*.075,.025,.121,.015)
        section='Slab'
        # Short transverse slabs, narrow shadow line and the two edge beams.
        box(stone,face,0,6.168,z,12.41,.633,length-.012,.031,R.uniform(.9,1.11))
        box(stone,cast,-5.46,5.867,z,1.097,.733,length-.018,.027)
        for j in range(1,4):
            q=a-j*length/4
            box(stone,edge,0,5.79,q,11.104,.197,.192,.018)
        box(stone,edge,0,6.481,z,12.515,.219,length-.014,.019)
        for side in [-1,1]:
            box(stone,worn,side*6.122,6.673,z,.258,.354,length-.012,.021)
            box(stone,damp,side*6.155,6.807,z,.245,.117,length-.019,.017)
        # The earth cushion behind the curb softens the silhouette.
        box(plant,'57533b',0,6.692,z,12.095,.257,length+.01)
        if i in (0,11):
            q=.056 if i==0 else -48.056
            box(stone,worn,0,6.702,q,12.558,.301,.225,.026)
            box(stone,damp,0,6.871,q,12.58,.098,.271,.016)
        if i%4==0:
            section='Scuppers'
            q=z+.32
            pipe('706a56',[(-6.1,6.63,q),(-6.413,6.46,q),(-6.43,6.277,q),
                           (-6.43,1.031,q),(-6.471,.824,q),(-6.512,.764,q)],.061,10)
            for y in [6.221,4.31,2.186,.978]:
                pipe(brown,[(-6.43,y+.047,q),(-6.43,y-.047,q)],.075)
            # Secondary bracket ties back into the outer cap and pier.
            for y in [1.03,4.31]:
                pipe(steel,[(-6.43,y,q),(-6.33,y,q+.122),(-5.55,y,a-.04)],.021,6)
            box(metal,brown,-6.243,6.562,q,.131,.203,.221,.012)


def controls():
    global section
    section='Conduit runs'
    for k in range(4):
        x=3.26+k*.144
        color=[iron,steel,'6a4937','87877c'][k]
        pipe(color,[(x,5.055,-.3),(x,5.055,-12),(x,5.055,-24),
                    (x,5.055,-36),(x,5.055,-47.7)],.047 if k==0 else .034,8)
    for end in (0,-48):
        side=1 if end==0 else -1
        # The riser elbows are concealed in a weatherproof junction housing.
        box(metal,'736f64',3.479,5.114,end-.29*side,.824,.362,.392,.028)
        box(metal,'65675f',3.479,5.112,end-.088*side,.732,.312,.023,.009)
        for dx in [-.303,.303]:
            for y in [5.018,5.206]:
                pipe(silver,[(3.48+dx,y,end-.079*side),(3.48+dx,y,end-.052*side)],.016,6)
    # A smaller cable tray above the lane powers the six sodium lights.
    for x in [-.58,-.473]:
        pipe(dark,[(x,5.089,-.31),(x,5.089,-12),(x,5.089,-24),
                   (x,5.089,-36),(x,5.089,-47.69)],.022,6)
    for i in range(13):
        z=support(i)
        for x in [3.148,3.823]:
            box(metal,iron,x,5.145,z,.042,.349,.069)
            box(metal,copper,x,5.289,z,.14,.051,.177)
        box(metal,steel,3.487,4.996,z,.768,.043,.111,.005)
        box(metal,iron,-.521,5.187,z,.195,.276,.146)
        if i%2==0:
            for x in (3.264,3.401,3.546,3.69):
                pipe(copper,[(x,5.055,z+.122),(x,5.055,z+.22)],.053,7)
        else:
            # Aligned with the evenly spaced active lamp positions in gallery.ts.
            section='Sodium fixtures'
            z=-4-(i//2)*8
            for dz in [-.433,.433]:
                box(metal,iron,-.51,5.029,z+dz,.218,.127,.126)
            box(metal,steel,-.51,4.961,z,.436,.141,1.547,.026)
            box(metal,iron,-.51,4.889,z,.393,.054,1.413,.012)
            box(lamp,'ffd28f',-.51,4.846,z,.311,.063,1.312,.023)
            for dz in [-.618,-.204,.204,.618]:
                box(metal,'6f6857',-.51,4.818,z+dz,.361,.013,.017)
            for dx in [-.141,.141]:
                box(metal,copper,-.51+dx,4.843,z,.021,.078,1.285)
            section='Conduit runs'
    # Small junction boxes, duct branches and service isolation cabinets.
    for z in [-1.944,-24.231,-44.197]:
        for k in range(2):
            p=z+k*.136
            pipe(steel if k==0 else iron,[(3.61,5.049,p),(4.324,5.049,p),
                 (4.773,4.735,p),(4.779,2.553,p)],.036,8)
        for y in (4.422,3.124):
            box(metal,copper,4.809,y,z+.065,.154,.062,.334,.006)
        box(metal,'818984',4.833,2.263,z+.07,.163,.734,.512,.021)
        box(metal,'949685',4.749,2.272,z+.07,.032,.687,.462,.011)
        box(metal,iron,4.726,2.205,z+.237,.021,.14,.027)
        box(metal,'b26c27',4.729,2.442,z+.059,.008,.093,.242)
        for i in range(3):
            box(metal,dark,4.724,2.128+i*.041,z+.027,.023,.015,.224)


def artwork():
    global section
    section='Nameplate'
    def decal(bounds,x,y,z,w,h,side):
        a,b,c,d=bounds
        uv=[(u/2048.,1.-v/1024.) for u,v in [(a,d),(c,d),(c,b),(a,b)]]
        dx=w*.5*side
        quad(sign,'ffffff',(x-dx,y-h*.5,z),(x+dx,y-h*.5,z),
             (x+dx,y+h*.5,z),(x-dx,y+h*.5,z),uv)
    for side in [-1,1]:
        q=0 if side==1 else -48
        # Entry and exit carry separate, outward-reading nameplates.
        box(stone,face,0,5.891,q-.093*side,12.333,1.056,.364,.051)
        box(metal,'5b5141',0,5.986,q+.113*side,3.597,.803,.079,.023)
        box(metal,iron,0,5.986,q+.152*side,3.484,.711,.018)
        decal((3,3,2045,401),0,5.986,q+.164*side,3.42,.684,side)
        for x in [-1.687,1.687]:
            for y in (5.697,6.273):
                pipe('d2bf87',[(x,y,q+.156*side),(x,y,q+.184*side)],.026,8)
        for dx in [-1,1]:
            # A cast concrete nose protected by a rubbed chevron plate.
            x=-5.366 if dx<0 else 5.297
            box(stone,cast,x,2.723,q-.189*side,1.03,5.545,.404,.045)
            x+=.036 if dx<0 else -.078
            box(metal,'454643',x,1.575,q+.039*side,.439,1.523,.072,.011)
            atlas=(5,441,308,1011) if dx*side<0 else (344,441,648,1011)
            decal(atlas,x,1.575,q+.08*side,.398,1.488,side)
            for y in [.885,2.263]:
                for k in (-1,1):
                    pipe(steel,[(x+k*.158,y,q+.075*side),(x+k*.158,y,q+.092*side)],.019,6)
        box(metal,iron,5.308,2.717,q+.047*side,.89,.224,.046,.012)
        decal((686,432,2010,691),5.308,2.717,q+.073*side,.847,.168,side)
        # Projecting PCC bearing ends directly under the top drip edge.
        for i in range(-6,7):
            if abs(i)<2:continue
            x=i*.939
            box(stone,edge,x,6.281,q+.138*side,.279,.414,.268,.022)
            box(stone,cast,x,6.402,q+.138*side,.518,.142,.301,.012)



def growth():
    global section
    section='Roof sedge'
    leaves=['656535','465123','777541','585828','66723f','838144','7e6435']
    def clump(x,z,magnitude):
        for j in range(10):
            a=tau*j/10+.11*R.random()
            h=R.uniform(.23,.64)*magnitude
            lean=R.uniform(.078,.229)*magnitude
            width=R.uniform(.015,.052)*magnitude
            points=[]
            for t,k in [(0,.49),(.58,1.)]:
                for sign0 in (-1,1):
                    r=lean*(.27+.66*t)
                    w=width*k*sign0
                    points.append((x+cos(a)*r+sin(a)*w,6.8+t*h,z+sin(a)*r-cos(a)*w))
            points.append((x+cos(a)*lean*1.36,6.81+h*R.uniform(.61,1.03),z+sin(a)*lean*1.36))
            mesh(plant,R.choice(leaves),points,[(0,1,3,2),(2,3,4)],tone=(.33,.43,.79,.91,1.13))
    for k in range(106):
        x=R.uniform(-5.91,5.958)
        z=R.uniform(-47.65,-.342)
        if k<38:
            z=R.uniform(-1.16,-.423) if k%2 else R.uniform(-47.655,-46.576)
        elif k<71:
            x=-5.916+R.random()*.255
        clump(x,z,R.uniform(.7,1.27))
    section='Ivy'
    def vine(a,q,n):
        side=1 if q>-.2 else -1
        for j in range(n):
            x=a+R.uniform(-.436,.436)
            start=6.86+R.uniform(0.,.079)
            drift=R.uniform(-.19,.192)
            length=R.uniform(.269,1.392)
            # Creepers root in the bed behind the cap and curl over its arris.
            top=(x,start,q+.126*side)
            root=(x,6.773,q-.213*side)
            pipe('4d4927',[root,(x,6.936,q-.062*side),top,(x+drift,start-length,q+.167*side)],.009,4,False)
            for i in range(round(length*12)):
                y=start-i*.084
                b=x+(i*.084/length)*drift
                r=R.uniform(.027,.089)
                sign0=-1 if i%2 else 1
                z=q+side*(.154+R.uniform(.012,.051))
                points=[(b,y,z),(b+r*sign0,y-.038,z+r*.26),(b+.46*sign0*r,y-.061,z+.036*side),
                        (b-.32*sign0*r,y-.051,z+r*.377),(b+1.29*sign0*r,y-r*1.701,z-.015)]
                mesh(plant,R.choice(leaves),points,[(0,1,2,3),(3,2,4),(2,1,4)],tone=(.58,.78,.84,1.12,.69))
    for q in (.146,-48.146):
        for x in [-5.417,-3.724,2.722,5.171]:
            vine(x,q,R.randint(3,6))
    # An earth and gravel impact cushion. Keep the top uneven where worn soil
    # and small rocks collect along the hill side and just inside the coping.
    section='Cushion gravel'
    for i in range(146):
        x=R.uniform(-5.68,5.65) if i<63 else R.uniform(3.11,5.641)
        z=R.uniform(-47.508,-.489)
        r=R.uniform(.039,.285)
        points=[(x+.057*r,6.831+r*.407,z-.142*r)]
        for j in range(6):
            a=tau*j/6+.165*R.random()
            points.append((x+cos(a)*r*R.uniform(.72,1.23),6.808,z+sin(a)*r*R.uniform(.72,1.23)))
        mesh(plant,R.choice(['676450','726f61','4f5540','827966','594f42']),
             points,[(0,(j+1)%6+1,j+1) for j in range(6)])


def build():
    envelope()
    controls()
    artwork()
    growth()
    rig=bpy.data.objects.new('KirimineGallery',None)
    rig.empty_display_size=.32
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.scene.view_settings.view_transform='AgX'
    for (name,material),part in pieces.items():
        part.create(rig,material,name+' '+material.name[8:])
    bpy.context.view_layer.update()
    stats={'triangles':sum(len(face)-2 for p in pieces.values() for face in p.faces),
           'vertices':sum(len(p.xyz) for p in pieces.values())}
    print('Native',stats,flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(QA/'quick.blend' if QUICK else BASE/'gallery.blend'),compress=True)
    for ob in rig.children:
        me=ob.data
        bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.meshes.remove(me)
    batches=defaultdict(Part)
    for (_,material),part in pieces.items():
        batches[material].append(part)
    for material,part in batches.items():
        part.create(rig,material,material.name)
    bpy.context.view_layer.update()
    output=QA/'quick.glb' if QUICK else ROOT/'public'/'models'/'gallery.glb'
    bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',export_yup=True,
        export_animations=False,export_normals=True,export_texcoords=True,export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,export_extras=False,export_image_format='AUTO')
    print('Export',output,output.stat().st_size,'bytes')


build()

