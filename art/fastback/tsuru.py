"""Blender source of the Tsuru ZX. The shared mesh kit contains geometry helpers."""
from pathlib import Path
import sys
import bpy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(HERE.parent)]
opts = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
study = '--study' in opts
label = opts[opts.index('--proof') + 1] if '--proof' in opts else None
if label and not label.replace('_', '').replace('-', '').isalnum():
    raise ValueError('Use a simple filename for --proof')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.engine = 'CYCLES'
scene.view_settings.view_transform = 'AgX'
scene.frame_start = scene.frame_end = 1
from form import *


def assemble():
    monocoque()
    greenhouse()
    tail_lip()
    if not study:
        from exterior import finish
        from interior import cockpit
        finish()
        cockpit()
    for side in SIDES:
        for zi, z in enumerate(AXLES):
            axle = ('F' if zi == 0 else 'R') + ('L' if side < 0 else 'R')
            hub = joint('Hub_' + axle, car, (side * (.802 + .013 * zi), TYRE, z))
            hub.rotation_euler.z = pi if side < 0 else 0
            spin = joint('Spin_' + axle, hub)
            if study:
                bar('Tyre', spin, tire, (-.114, 0, 0), (.114, 0, 0), TYRE, 48)
                bar('Rim', spin, alloy, (.113, 0, 0), (.118, 0, 0), .212, 44)
            else:
                from rolling import wheel
                wheel(hub, spin)
    bpy.context.view_layer.update()


def optimize():
    """Freeze modifiers on the export copy. Preserve every steering and suspension pivot."""
    graph = bpy.context.evaluated_depsgraph_get()
    groups = {}
    resolved = []
    for obj in scene.objects:
        if obj.type != 'MESH':
            continue
        key = (obj.parent, obj.data.materials[0])
        groups.setdefault(key, []).append(obj)
        if obj.modifiers:
            frozen = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), depsgraph=graph)
            resolved.append((obj, frozen))
    for obj, frozen in resolved:
        obj.modifiers.clear()
        obj.data = frozen
    bpy.context.view_layer.update()
    wheel_parts = {}
    for (parent, material), members in groups.items():
        actual = members[0]
        if len(members) > 1:
            with bpy.context.temp_override(active_object=actual, selected_editable_objects=members,
                                           selected_objects=members):
                bpy.ops.object.join()
        actual.name = parent.name + '_' + material.name
        # The four wheels were built in the same local frame. Reuse the
        # buffers while preserving separate brake carriers and spinning rims.
        role = parent.name.partition('_')[0]
        if role in ('Hub', 'Spin'):
            reference = wheel_parts.setdefault((role, material), actual.data)
            if reference != actual.data:
                vertices = actual.data.vertices
                if (len(vertices) != len(reference.vertices)
                    or any((a.co-b.co).length_squared > 1e-10
                           for a,b in zip(vertices, reference.vertices))):
                    raise ValueError('Wheel geometry differs at ' + actual.name)
                actual.data = reference
    bpy.context.view_layer.update()


def build():
    assemble()
    if study or label:
        out = ROOT / '.qa' / 'tsuru'
        out.mkdir(parents=True, exist_ok=True)
        blend = out / ((label or 'study') + '.blend')
        glb = blend.with_suffix('.glb')
    else:
        blend = HERE / 'tsuru.blend'
        glb = ROOT / 'public' / 'models' / 'tsuru.glb'
        glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
    if study:
        return
    optimize()
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', export_yup=True,
                              export_apply=False, export_animations=False, export_extras=False,
                              export_texcoords=True, export_normals=True)


build()
