"""Build the Kaido RZ from a clean Blender process. Pass -- --shape for a proportion study."""
from pathlib import Path
from tempfile import gettempdir
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from coachwork import *


def make_axles():
    for side in SIDES:
        for zi,z in enumerate(AXLES):
            loc=('F' if zi==0 else 'R')+('L' if side<0 else 'R')
            hub=joint('Hub_'+loc,car,(side*(.802+.013*zi),TYRE,z))
            hub.rotation_euler.z=pi if side<0 else 0
            spin=joint('Spin_'+loc,hub)
            if PREVIEW:
                bar('Wheel',spin,tire,(-.118,0,0),(.118,0,0),TYRE,48)
                bar('Alloy',spin,bronze,(.115,0,0),(.12,0,0),.219,48)
            else:
                from detailing import wheel
                wheel(hub,spin)


def export():
    draft='--draft' in sys.argv
    out=ROOT/'.qa' if PREVIEW else ROOT/'public'/'models'
    if draft:out=Path(gettempdir())/'Kirimine_Kaido_review'
    out.mkdir(parents=True,exist_ok=True)
    path=out/'shape.blend' if PREVIEW else (out if draft else HERE)/'kaido.blend'
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    if not PREVIEW:
        batch_for_export()
        bpy.ops.export_scene.gltf(filepath=str(out/'kaido.glb'),export_format='GLB',export_yup=True,
                                 export_apply=True,export_animations=False,export_extras=False,
                                 export_texcoords=True,export_normals=True)


def batch_for_export():
    """Merge only rigid surfaces on the same pivot *after* saving the editable model."""
    graph=bpy.context.evaluated_depsgraph_get()
    batches={}
    converted=[]
    for ob in scene.objects:
        if ob.type!='MESH': continue
        if ob.modifiers:
            converted.append((ob,bpy.data.meshes.new_from_object(ob.evaluated_get(graph),depsgraph=graph)))
        key=(ob.parent,ob.data.materials[0])
        batches.setdefault(key,[]).append(ob)
    for ob,data in converted:
        ob.modifiers.clear()
        ob.data=data
    bpy.context.view_layer.update()
    for (parent,mat),members in batches.items():
        first=members[0]
        if len(members)>1:
            with bpy.context.temp_override(active_object=first, selected_editable_objects=members,selected_objects=members):
                bpy.ops.object.join()
        first.name=parent.name+'_'+mat.name


make_shell()
make_greenhouse()
make_wing()
if not PREVIEW:
    from detailing import exterior, cockpit
    exterior()
    cockpit()
make_axles()
export()
