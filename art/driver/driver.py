"""Build the seated helmeted driver in Blender and export the runtime rig."""
from pathlib import Path
import sys
import bpy
from mathutils.bvhtree import BVHTree

HERE=Path(__file__).resolve().parent
PROJECT=HERE.parents[1]
sys.path[:0]=[str(HERE),str(HERE.parent)]
sys.dont_write_bytecode=True
opts=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
study='--study' in opts
label=opts[opts.index('--proof')+1] if '--proof' in opts else ('study' if study else None)
if label and not label.replace('-','').isalnum():
    raise ValueError('Supply a simple proof label.')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.view_settings.view_transform='AgX'
scene.render.engine='CYCLES'
from base import *
from sleeve import sleeves
from glove import glove
from flex import native_controls,clear_controls,build_keys
from lid import make_helmet
from suit import torso,legs,fit_backrest


def fabric_occlusion(ob,reach):
    """Soft, local contact darkening under binding, seams and between fingers.
    Use an unoriented sphere since the cloth inserts have two visible sides.
    This runs once in Blender. There is no runtime occlusion texture.
    """
    mesh=ob.data
    tree=BVHTree.FromPolygons([v.co for v in mesh.vertices],
                             [p.vertices[:] for p in mesh.polygons])
    rays=[]
    for i in range(18):
        z=(i+.5)/9-1
        r=sqrt(1-z*z)
        a=2.39996323*i
        rays.append(Vector((cos(a)*r,sin(a)*r,z)))
    colors=mesh.color_attributes.active_color.data
    for vertex in mesh.vertices:
        point=vertex.co
        blocked=0.
        for ray in rays:
            d=tree.ray_cast(point+.00012*ray,ray,reach)[3]
            if d is not None:
                blocked+=(1.-d/reach)**1.43
        shade=1.-.55*fade(1.25,10.5,blocked)
        datum=colors[vertex.index]
        rgb=datum.color
        datum.color=(shade*rgb[0],shade*rgb[1],shade*rgb[2],rgb[3])


def batch():
    # Preserve native materials in the editable .blend. In the web export
    # combine the dyed fabric and seam pieces into vertex-coloured meshes.
    fabric=material('Textile','ffffff',.84)
    gloves=material('GloveLeather','ffffff',.785)
    details=material('HelmetDetails','ffffff',.42)
    graph=bpy.context.evaluated_depsgraph_get()
    groups={}
    frozen=[]
    for ob in scene.objects:
        if ob.type!='MESH':
            continue
        mat=ob.data.materials[0]
        rig=next((mod.object for mod in ob.modifiers if mod.type=='ARMATURE'),None)
        target=gloves if ob.parent.name.startswith('Grip_') else fabric
        if mat in (helmet,visor,silver):
            target=mat
        elif ob.parent==head:
            target=details
        groups.setdefault((ob.parent,target,rig),[]).append(ob)
        if ob.modifiers and not rig:
            frozen.append((ob,bpy.data.meshes.new_from_object(ob.evaluated_get(graph),depsgraph=graph)))
    for ob,data in frozen:
        ob.modifiers.clear()
        ob.data=data
    for (parent,mat,rig),members in groups.items():
        for ob in members:
            if mat!=ob.data.materials[0]:
                rgba=tuple(ob.data.materials[0].diffuse_color)
                colors=ob.data.color_attributes.new('Color','BYTE_COLOR','POINT')
                colors.data.foreach_set('color',rgba*len(colors.data))
                ob.data.color_attributes.active_color=colors
                ob.data.materials[0]=mat
        main=members[0]
        if len(members)>1:
            with bpy.context.temp_override(active_object=main,selected_editable_objects=members,
                                            selected_objects=members):
                bpy.ops.object.join()
        main.name=('Arms' if rig else parent.name)+'_'+mat.name
        if mat in (fabric,gloves):
            fabric_occlusion(main,.012 if mat==gloves else .032)
        if mat==gloves:
            build_keys(main,-1 if parent.name.endswith('_L') else 1)
        if parent==suit:
            fit_backrest(main)
    bpy.context.view_layer.update()


def build():
    torso(study)
    legs(study)
    make_helmet(study)
    sleeves(study)
    for s in SIDES:
        glove(s,study)
    bpy.context.view_layer.update()
    if label:
        out=HERE/'.qa'
        out.mkdir(exist_ok=True)
        blend,glb=out/(label+'.blend'),out/(label+'.glb')
    else:
        blend,glb=HERE/'driver.blend',PROJECT/'public'/'models'/'driver.glb'
    native_controls()
    for ob in suit.children:
        fit_backrest(ob)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
    clear_controls()
    batch()
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,
        export_skins=True,export_animations=False,export_extras=False,
        export_morph=True,export_morph_normal=True,export_try_sparse_sk=True,
        export_apply=False,export_texcoords=False,export_normals=True,
        export_vertex_color='ACTIVE',export_all_vertex_colors=False)


build()
