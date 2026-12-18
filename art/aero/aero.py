"""Original removable Street and Circuit aero. Build from the project root with
blender -b --factory-startup --disable-autoexec -t 5 -P art/aero/aero.py
"""
from pathlib import Path
import sys
import bpy

HERE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path[:0]=[str(HERE),str(HERE.parent)]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.frame_start=scene.frame_end=1

from meshkit import joint
from panels import chin,rocker,spat,SIDES
from tail import diffuser
from fit import Stock,ROOT,MODELS,finish


def build(stock,circuit):
    label=stock.name.title()+('Circuit' if circuit else 'Street')
    kit=joint(label,None,(1.46 if stock.fastback else -1.46,0,3.05 if circuit else -3.05))
    chin(kit,stock,circuit)
    for sign in SIDES:
        rocker(kit,stock,circuit,sign)
        spat(kit,stock,circuit,sign)
    diffuser(kit,stock,circuit)


def batch():
    batches={}
    for node in scene.objects:
        if node.type=='MESH':
            batches.setdefault((node.parent,node.data.materials[0]),[]).append(node)
    for (owner,mat),nodes in batches.items():
        mesh=nodes[0]
        if len(nodes)>1:
            with bpy.context.temp_override(active_object=mesh,selected_objects=nodes,
                                           selected_editable_objects=nodes):
                bpy.ops.object.join()
        mesh.name=owner.name+'_'+mat.name
    bpy.context.view_layer.update()


def main():
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    qa=ROOT/'.qa'/'aero'
    qa.mkdir(parents=True,exist_ok=True)
    proof='--proof' in args
    if proof:
        title=args[args.index('--proof')+1]
        assert title.replace('-','').replace('_','').isalnum()
        native=qa/(title+'.blend')
        export=qa/(title+'.glb')
    else:
        native=HERE/'aero.blend'
        export=MODELS/'aero.glb'
    cars={name:Stock(name) for name in ('kaido','tsuru')}
    for car in cars.values():
        for circuit in (False,True):
            build(car,circuit)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(native),compress=True)
    batch()
    stage=qa/('pending-'+export.name)
    bpy.ops.export_scene.gltf(filepath=str(stage),export_format='GLB',export_yup=True,export_apply=False,
                               export_normals=True,export_animations=False,export_extras=False)
    finish(stage,export,cars,0 if proof else 64)


main()
