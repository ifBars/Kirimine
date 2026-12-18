"""Build four original offset-compatible 17 inch rims. No input models."""
from pathlib import Path
import bpy
import sys


HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
sys.dont_write_bytecode=True
sys.path[:0]=[str(HERE),str(HERE.parent)]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.frame_start=scene.frame_end=1

from patterns import kiri,kumo,shiro,raika
from foundry import joint,lacquer,barrel


def assemble():
    for i,(name,build) in enumerate((('Kiri',kiri),('Kumo',kumo),('Shiro',shiro),('Raika',raika))):
        # Offset the origins on the editing bench. The runtime reinstates the
        # existing spindle frame instead of applying a second wheel transform.
        spindle=joint('Spin_'+name,None,(0,.268 if i<2 else -.268,.263 if i%2==0 else -.263))
        barrel(spindle)
        build(spindle,lacquer[name])
    bpy.context.view_layer.update()


def batch():
    groups={}
    for ob in scene.objects:
        if ob.type=='MESH':
            groups.setdefault((ob.parent,ob.data.materials[0]),[]).append(ob)
    for (owner,paint),members in groups.items():
        node=members[0]
        if len(members)>1:
            with bpy.context.temp_override(active_object=node,selected_editable_objects=members,selected_objects=members):
                bpy.ops.object.join()
        node.name=owner.name+'_'+paint.name
    bpy.context.view_layer.update()


def build():
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    proof='--proof' in args
    if proof:
        tag=args[args.index('--proof')+1]
        if not tag.replace('-','').replace('_','').isalnum():
            raise ValueError('Use a simple proof label')
        project=ROOT/'.qa'/'tsuru'/'rims'
        project.mkdir(parents=True,exist_ok=True)
        native=project/(tag+'.blend')
        file=project/(tag+'.glb')
    else:
        native=HERE/'wheels.blend'
        file=ROOT/'public'/'models'/'wheels.glb'
    assemble()
    bpy.ops.wm.save_as_mainfile(filepath=str(native),compress=True)
    batch()
    bpy.ops.export_scene.gltf(filepath=str(file),export_format='GLB',export_yup=True,
                              export_apply=False,export_animations=False,export_extras=False,
                              export_texcoords=True,export_normals=True)
    if not proof:
        from light_transport import bake
        bake('wheels',False,64)


build()
