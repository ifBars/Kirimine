"""Yamaba Tunnel. Author in the road's unrolled frame and fit in portal.ts."""
import bpy
import bmesh
import sys
from pathlib import Path
from random import Random
from math import sin,cos,pi
from mathutils import Vector

sys.dont_write_bytecode=True
BASE=Path(__file__).resolve().parent
ROOT=BASE.parents[1]
QA=BASE/'.qa'
sys.path.insert(0,str(BASE.parent))
import meshkit as kit
rng=Random(3516)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
bpy.context.scene.unit_settings.system='METRIC'
root=kit.joint('Yamaba')
groups={}
batches={}


def finish(key,rough=.72,metal=.0,pattern=None,lit=False):
    mat=kit.material('Tunnel '+key,'ffffff',rough,metal,emission=('ffb355',5.3) if lit else None)
    tree=mat.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    node=tree.nodes.new('ShaderNodeVertexColor')
    node.location=(-650,-130)
    node.layer_name='Paint'
    value=node.outputs['Color']
    if pattern:
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.location=(-689,289)
        tex.image=bpy.data.images.load(str(QA/(pattern+'.jpg')))
        tex.image.pack()
        m=tree.nodes.new('ShaderNodeMixRGB')
        m.location=(-370,91)
        m.blend_type='MULTIPLY'
        m.inputs[0].default_value=1
        tree.links.new(tex.outputs[0],m.inputs[1])
        tree.links.new(value,m.inputs[2])
        value=m.outputs[0]
    tree.links.new(value,bsdf.inputs['Base Color'])
    batches[mat]=[]
    return mat


masonry=finish('Masonry',.89,pattern='blocks')
lining=finish('Lining',.84,pattern='lining')
hardware=finish('Hardware',.461,.49)
lamp=finish('Halogen',.28,.12,lit=True)
tar=finish('Asphalt',.86)
lettering=finish('Bronze',.48,.21,'heading')
stop=finish('Terminus',1.)

cast='d6d5c9'
trim='c8c8b9'
dark='666755'
grey='a19f8d'
bronze='6c6552'
steel='938f83'
rubber='38362a'
amber='e5a636'


def group(name):
    global part
    part=kit.joint(name,root)
    groups[part.name]=part


def tint(ob,col,factor=1,uvscale=4.81):
    mat=ob.data.materials[0]
    batches[mat].append(ob)
    data=ob.data
    pigment=data.color_attributes.new(name='Paint',domain='CORNER',type='FLOAT_COLOR')
    data.color_attributes.active_color=pigment
    base=kit.color(col)
    u0,v0=(.56,.34) if mat==masonry else (rng.random(),rng.random())
    named=bool(data.uv_layers)
    layer=data.uv_layers[0] if named else data.uv_layers.new(name='Layout')
    for face in data.polygons:
        nx,nz,ny=face.normal
        for j in face.loop_indices:
            x,q,y=data.vertices[data.loops[j].vertex_index].co
            # Cast marks follow the wall from the street and the direction of
            # travel on the flanks. Mortar rows stay aligned across sections.
            if not named:
                u=q if abs(nx)>.81 else x
                v=q if abs(ny)>.81 else y
                layer.data[j].uv=(u/uvscale+u0,v/uvscale+v0)
            lum=factor
            if mat in (masonry,lining):
                lum*=.59+.41*kit.clamp((y+.053)/1.46)
                if ny<-.61:lum*=.76
            pigment.data[j].color=(lum*base[0],lum*base[1],lum*base[2],1.)
    return ob


def box(mat,colour,name,p,size,r=0,angle=(0,0,0),k=1):
    return tint(kit.block(name,part,mat,p,size,r,angle,1),colour,k)


def panel(mat,colour,name,points,faces,bevel=0,k=1,uv=None,smooth=False):
    ob=kit.mesh(name,part,mat,points,faces,smooth,uv)
    if bevel:kit.bevel(ob,bevel,1)
    return tint(ob,colour,k)


def ring_span(mat,colour,name,front,back,r=.0,k=1):
    n=len(front)
    faces=[tuple(range(n)),tuple(reversed(range(n,n*2)))]
    faces.extend((i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n))
    return panel(mat,colour,name,front+back,faces,r,k)


def pipe(name,colour,points,r,n=7,caps=True):
    return tint(kit.tube(name,part,hardware,points,r,n,caps=caps),colour)


# Roadway clear span and the rise above the spring.
span=5.14
rise=4.54
spring=2.74
voussoirs=31


def arc(angle,r=0,z=0):
    return ((span+r)*cos(angle),spring+(rise+r)*sin(angle),z)


def facade():
    group('Portal masonry')
    # The spandrels share one uninterrupted bonded texture from left to right.
    radius=.399
    for sign0 in [-1,1]:
        box(masonry,'bbbeb6','Return pier',(sign0*6.876,3.961,-1.284),(2.738,9.748,2.594),.041)
        box(masonry,'bbbeb6','Jamb backing',(sign0*5.35,.88,-1.311),(.433,3.726,2.58))
        box(lining,cast,'Jamb',(sign0*5.363,1.337,.051),(.475,2.796,.391),.031)
        box(lining,dark,'Jamb foot',(sign0*5.391,.338,.138),(.564,.901,.361),.041)
        box(lining,trim,'Impost',(sign0*5.387,2.741,.157),(.669,.178,.341),.023)
        box(lining,'a3a291','String course',(sign0*6.925,2.73,.051),(2.66,.118,.141),.011)
        box(lining,'9b9c8b','Pilaster',(sign0*7.872,4.355,.082),(.564,9.14,.347),.04)
        box(lining,'747965','Mossy foot',(sign0*7.866,.451,.12),(.676,1.023,.414),.026)
    verts=[]
    faces=[]
    for i in range(voussoirs+1):
        a=i*pi/voussoirs
        x,y,z=arc(a,radius)
        verts.extend([(x,y,z),(x,8.859,0),(x,y,-2.55),(x,8.859,-2.55)])
        if i:
            j=i*4
            faces.extend([(j-4,j-3,j+1,j),(j-1,j-2,j+2,j+3),
                          (j-2,j-4,j,j+2),(j-3,j-1,j+3,j+1)])
    panel(masonry,'bbbeb6','Spandrels',verts,faces)
    for i in range(voussoirs):
        a=i*pi/voussoirs+.00133
        b=(i+1)*pi/voussoirs-.00133
        key=i==voussoirs//2
        thickness=.574 if key else .438
        z=.291 if key else .231
        def edge(t):
            return [arc(a,0,t),arc(a,thickness,t),arc(b,thickness,t),arc(b,0,t)]
        ring_span(lining,'e2d9bc' if key else cast,'Keystone' if key else 'Arch stone',
                  edge(z),edge(-.416),.017,rng.uniform(.87,1.061))
    # A continuous fillet is visible behind the thin expansion joints.
    for i in range(voussoirs):
        a=i*pi/voussoirs
        b=(i+1)*pi/voussoirs
        p=[arc(a,.016,.131),arc(a,.43,.131),arc(b,.43,.131),arc(b,.016,.131)]
        panel(lining,dark,'Recessed mortar',p,[(0,1,2,3)])
    group('Drip coping')
    for i in range(11):
        x=(i-5)*1.517
        box(lining,trim,'Crown',(x,8.971,-.934),(1.509,.312,2.678),.025,k=rng.uniform(.83,1.06))
        box(lining,'858772','Parapet cap',(x,9.219,-.813),(1.512,.232,2.673),.021,k=rng.uniform(.83,1.))
        box(lining,grey,'Drip moulding',(x,8.814,.115),(1.51,.118,.314),.014)
    # Seeded water outlets in the coping and the insulator on each return.
    for x in [-7.783,-4.52,4.52,7.783]:
        box(hardware,bronze,'Outlet',(x,8.965,.419),(.245,.161,.098),.011)
        box(hardware,rubber,'Vent',(x,8.956,.471),(.18,.091,.017))
    group('Yamaba tunnel inscription')
    box(lining,dark,'Seat',(0,8.259,.102),(5.072,1.095,.319),.036)
    box(hardware,'86704a','Gilded frame',(0,8.257,.238),(4.971,1.037,.114),.023)
    box(hardware,'273834','Cast bronze',(0,8.25,.294),(4.92,.994,.069),.011)
    panel(lettering,'ffffff','Yamaba', [(-2.435,7.77,.335),(2.435,7.77,.335),
          (2.435,8.73,.335),(-2.435,8.73,.335)],[(0,1,2,3)],uv=[(0,0),(1,0),(1,1),(0,1)])
    for x in [-2.313,2.313]:
        for y in [7.86,8.643]:
            pipe('Rosette','baab7a',[(x,y,.312),(x,y,.368)],.036,10)
    for side in [-1,1]:
        x=side*2.18
        pipe('Sign light','56584c',[(x,8.955,.209),(x,8.99,.524),(x,8.912,.677)],.028,8)
        box(hardware,'6d705f','Task light',(x,8.889,.675),(.359,.113,.162),.018,(.21,0,0))
        box(lamp,'ffe2ae','Sign lamp',(x,8.829,.666),(.278,.018,.122),.006,(.21,0,0))


def returns():
    group('Flared retaining wings')
    for side in (-1,1):
        # Distinct sloping pours run down to the verge about eleven metres
        # ahead of the arch. The back faces overlap the procedural hillside.
        def p(z,x,h):
            return (side*(7.37+z*.313+x),h,z)
        def top(z):return 7.11-.588*z
        for i in range(8):
            z0=i*1.356-.052
            z1=z0+1.349
            def web(z):
                return [p(z,.03,-1.52),p(z,1.056,-1.52),p(z,1.056,top(z)),p(z,.285,top(z))]
            def cap(z):
                y=top(z)
                return [p(z,.177,y-.078),p(z,1.168,y-.078),p(z,1.168,y+.18),p(z,.177,y+.18)]
            ring_span(masonry,'989982','Retained bank',web(z1),web(z0),.026,rng.uniform(.84,1.076))
            ring_span(lining,'9d9d87','Coping',cap(z1),cap(z0),.024)
            if not i%2:
                x=side*(7.424+z1*.313)
                pipe('Weep hole',rubber,[(x+side*.11,.33,z1-.35),(x-side*.148,.33,z1-.35)],.057,8)
        group('Entry markings')
        x=side*5.918
        # White and amber bands, pitched toward the travel lane.
        box(hardware,'52564c','Delineator backing',(x,1.716,.126),(.379,1.918,.114),.016)
        box(hardware,'edd178','Amber edge',(x,1.709,.178),(.322,1.815,.042),.008)
        for i in range(4):
            y=1.036+.434*i
            panel(hardware,'35372f','Black stripe',
                [(x-.159,y-.083*side,.201),(x+.159,y+.083*side,.201),
                 (x+.159,y+.083*side+.188,.201),(x-.159,y-.083*side+.188,.201)],
                 [(0,1,2,3)])
        for y in [1.036,2.429]:
            pipe('Fixing','c0b896',[(x,y,.201),(x,y,.237)],.023,8)
        x=side*5.175
        box(lining,grey,'End block',(x,.317,.465),(.741,.68,.723),.056)
        pipe('Stem','dad8be',[(x,.59,.62),(x,1.783,.62)],.046,8)
        pipe('Reflector frame','f2edcf',[(x,1.792,.522),(x,1.792,.715)],.154,14)
        pipe('Lens','ef9f26',[(x,1.792,.709),(x,1.792,.742)],.113,14)
        # Wind-blown sediment stains at the foot of the face.
        box(lining,'74765e','Splash strip',(side*6.469,.278,.076),(1.816,.66,.184),.024)
        box(lining,'b4b2a6','Reveal',(side*6.515,.642,.106),(1.798,.091,.185),.018)
        group('Flared retaining wings')


def bore():
    group('Lining and joints')
    intervals=36
    # Inset barrel formed on a steel traveller. Shallow shadow joints mark
    # the end of a pour and repeat every 3.75 m down the tunnel.
    for i in range(12):
        a=-3.75*i
        b=a-3.75
        positions=[]
        uv=[]
        faces=[]
        size=rng.uniform(.84,1.09)
        for j in range(intervals+1):
            t=pi*j/intervals
            for q in (a,b-.009):
                positions.append(arc(t,.016,q))
                uv.append((3.8*j/intervals,q/4.14))
            if j:faces.append((2*j-2,2*j-1,2*j+1,2*j))
        panel(lining,'a6a89d','Vault',positions,faces,k=size,uv=uv,smooth=True)
        pipe('Compression seal','504e41',[arc(pi*j/intervals,.015,b) for j in range(intervals+1)],.034,5,False)
        for side in (-1,1):
            box(lining,'a9a9a0','Spring wall',(side*5.368,1.138,(a+b)*.5),(.438,3.212,3.751),.011,k=size)
            box(lining,'a6a691','Plinth',(side*4.989,.336,(a+b)*.5),(.426,.803,3.748),.014)
            box(lining,'dadbc8','Shoulder kerb',(side*4.7,.137,(a+b)*.5),(.621,.326,3.748),.019)
            box(lining,'d8d6c2','Ceramic band',(side*5.103,1.397,(a+b)*.5),(.107,1.264,3.745),.019)
            box(hardware,'e2bd64','Reflective band',(side*5.042,1.311,(a+b)*.5),(.025,.146,3.735))
            box(hardware,'a0956c','Cat eye',(side*4.793,.691,b+.519),(.162,.261,.182),.015)
            box(hardware,'ffb13a','Stud',(side*4.793,.728,b+.625),(.123,.127,.038))
    group('Duct and luminaires')
    for side in [-1,1]:
        for x,y,r in [(3.608,5.847,.047),(3.74,5.74,.034),(4.976,3.117,.038)]:
            pipe('Cable run','5a5547',[(side*x,y,-.213-j*7.461) for j in range(7)],r,7,True)
        for i in range(9):
            z=-1.92-i*5.174
            x=3.243*side
            angle=(0,0,-.611*side)
            box(hardware,'575345','Anchor',(x,6.143,z),(.441,.275,.813),.025,angle)
            box(hardware,'918779','Reflector',(x-.057*side,6.002,z),(.596,.186,1.591),.037,angle)
            box(lamp,'ffdf9b','Sodium light',(x-.149*side,5.874,z),(.472,.138,1.505),.028,angle)
            for dz in [-.463,.46]:
                box(hardware,bronze,'Guard',(x-.168*side,5.867,z+dz),(.485,.169,.024),.006,angle)
            pipe('Wall tie','6e614c',[(5.03*side,3.038,z),(4.967*side,3.091,z),
                  (4.958*side,3.19,z),(5.036*side,3.231,z)],.026,7)
    group('Darkened road')
    # The street beneath the barrel is drawn slightly above the game road.
    # All strips follow the centimetre-scale change in crown and grade.
    for x0,x1,y,colour in [(-4.55,4.55,.022,'494949'),(-.077,.077,.031,'eba542'),
          (-3.717,-3.577,.031,'e0e1cd'),(3.577,3.717,.031,'e0e1cd')]:
        p=[]
        faces=[]
        for i in range(47):
            for x in [x0,x1]:p.append((x,y,-.032-i*.991))
            if i:faces.append((i*2-2,i*2-1,i*2+1,i*2))
        panel(tar,colour,'Road marking' if x1-x0<1 else 'Asphalt overlay',p,faces)
    panel(stop,'090909','Optical baffle',[(-5.88,-1,-44.863),(5.88,-1,-44.863),
          (5.88,8.13,-44.863),(-5.88,8.13,-44.863)],[(0,1,2,3)])


def export():
    bpy.context.view_layer.update()
    quick='--quick' in sys.argv
    path=QA/'quick.blend' if quick else BASE/'portal.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    graph=bpy.context.evaluated_depsgraph_get()
    # The native file keeps each chamfer and light editable. Resolve only
    # the export copy, then join rigid elements with the same finish.
    for material,items in batches.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in items:
            if obj.modifiers:
                data=bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
                obj.modifiers.clear()
                obj.data=data
            obj.parent=root
            obj.select_set(True)
        bpy.context.view_layer.objects.active=items[0]
        if len(items)>1:bpy.ops.object.join()
        items[0].name=items[0].data.name=material.name
    for parent in groups.values():
        bpy.data.objects.remove(parent,do_unlink=True)
    bpy.context.view_layer.update()
    out=QA/'quick.glb' if quick else ROOT/'public'/'models'/'portal.glb'
    bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
        export_animations=False,export_normals=True,export_texcoords=True,export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,export_extras=False,export_image_format='AUTO')
    print('Export',out,out.stat().st_size,'bytes')


facade()
returns()
bore()
export()

